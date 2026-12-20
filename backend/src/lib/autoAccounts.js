// Automatic sign-in accounts: when an admin registers a person (staff member,
// student, guardian) their User account is planned here and created in the
// SAME transaction as the person, so a registration never leaves half a record.
//
// - An account needs an email (it is the sign-in). With none, nothing is
//   invented: the result says "missing_email" and the admin can create the
//   account later from the profile's account card.
// - The first password follows Settings → Registration → initialPassword:
//   a secure generated one by default, or the surname if the school chose it.
//   It is temporary either way (mustChangePassword) and returned only once.
// - One email = one account per school. A guardian whose email already has an
//   account that can belong to a guardian (a parent account, or a staff member
//   who is also a parent) is linked to it instead of getting a second one.
import { ALL_ROLES, ROLE_LABELS } from '@smc/shared';
import { hashPassword } from './auth.js';
import { surnamePassword, temporaryPassword } from './accounts.js';
import { newId } from './ids.js';
import { registrationSettings } from './placement.js';

/** Roles whose accounts may belong to a guardian (students' can't). */
const GUARDIAN_LINKABLE_ROLES = ALL_ROLES.filter((r) => r !== 'student');

export async function initialPasswordMode(db, schoolId) {
  return (await registrationSettings(db, schoolId)).initialPassword === 'surname' ? 'surname' : 'generated';
}

/** A first password in the school's chosen way. */
export const initialPassword = (mode, lastName) => (mode === 'surname' ? surnamePassword(lastName) : temporaryPassword());

/** The result line shown to the admin after registration (the password only when one was just made). */
export function accountResult({ person, personId, name, role, email = null, status, userId = null, temporaryPassword: password = null, message = null }) {
  return { person, personId, name, role, roleLabel: role ? ROLE_LABELS[role] : null, email, status, userId, temporaryPassword: password, message };
}

/**
 * A new account to create. Returns { userId, password, create(db) } where
 * create(db) is the user.create operation to put FIRST in the transaction
 * (the person row then refers to userId).
 */
export async function newAccountPlan({ email, firstName, lastName, role, mode, isActive = true }) {
  const password = initialPassword(mode, lastName);
  const passwordHash = await hashPassword(password);
  const userId = newId();
  return {
    userId,
    password,
    create: (db) => db.user.create({ data: { id: userId, email, firstName, lastName, role, passwordHash, isActive, mustChangePassword: true } }),
  };
}

/** Accounts of this school with these emails, keyed by email. */
export async function accountsByEmail(db, emails) {
  const list = [...new Set(emails.filter(Boolean))];
  if (!list.length) return new Map();
  const rows = await db.user.findMany({
    where: { email: { in: list } },
    select: { id: true, email: true, firstName: true, lastName: true, role: true, guardian: { select: { id: true } } },
  });
  return new Map(rows.map((u) => [u.email, u]));
}

/**
 * Plans parent accounts for guardians being registered (new guardian records
 * only). guardians: [{ key, firstName, lastName, email, createAccount }].
 * Returns { byKey: Map(key -> { userId, op?, result }) } where op is the
 * user.create to run before the guardian rows.
 */
export async function planGuardianAccounts(db, guardians, mode) {
  const existing = await accountsByEmail(db, guardians.map((g) => g.email));
  const claimed = new Set(); // emails / existing accounts already used in this form
  const byKey = new Map();
  for (const g of guardians) {
    const name = `${g.firstName} ${g.lastName}`;
    const base = { person: 'guardian', personId: g.key, name, email: g.email ?? null };
    if (g.createAccount === false) {
      byKey.set(g.key, { userId: null, result: accountResult({ ...base, role: 'parent', status: 'not_requested', message: 'No account requested.' }) });
      continue;
    }
    if (!g.email) {
      byKey.set(g.key, { userId: null, result: accountResult({ ...base, role: 'parent', status: 'missing_email', message: 'No email: add one on the guardian profile to create their account.' }) });
      continue;
    }
    if (claimed.has(g.email)) {
      byKey.set(g.key, { userId: null, result: accountResult({ ...base, role: 'parent', status: 'email_in_use', message: 'Another guardian in this form uses the same email.' }) });
      continue;
    }
    claimed.add(g.email);
    const found = existing.get(g.email);
    if (found) {
      if (!found.guardian && GUARDIAN_LINKABLE_ROLES.includes(found.role)) {
        byKey.set(g.key, {
          userId: found.id,
          result: accountResult({ ...base, role: found.role, status: 'linked', userId: found.id, message: `Linked to their existing ${ROLE_LABELS[found.role]} account (same password as before).` }),
        });
      } else {
        byKey.set(g.key, {
          userId: null,
          result: accountResult({ ...base, role: 'parent', status: 'email_in_use', message: `That email already belongs to ${found.firstName} ${found.lastName}'s account.` }),
        });
      }
      continue;
    }
    const plan = await newAccountPlan({ email: g.email, firstName: g.firstName, lastName: g.lastName, role: 'parent', mode });
    byKey.set(g.key, {
      userId: plan.userId,
      op: plan.create,
      result: accountResult({ ...base, role: 'parent', status: 'created', userId: plan.userId, temporaryPassword: plan.password }),
    });
  }
  return byKey;
}

/** Audit rows for accounts created or linked at registration (never the password). */
export function accountAuditOps(db, actor, results, where) {
  return results
    .filter((r) => r.status === 'created' || r.status === 'linked')
    .map((r) =>
      db.activityLog.create({
        data: {
          actorId: actor.id,
          action: r.status === 'created' ? 'user.created' : 'user.linked',
          entity: 'user',
          entityId: r.userId,
          summary: `${r.status === 'created' ? 'Created' : 'Linked'} the ${r.roleLabel} account of ${r.name} (${r.email}) automatically when registering ${where}`.slice(0, 255),
        },
      }),
    );
}
