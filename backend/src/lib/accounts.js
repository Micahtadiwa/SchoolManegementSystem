// Sign-in account helpers shared by the modules that create school accounts
// (Teachers & Staff, Parents & Guardians). Passwords are only ever stored as
// bcrypt hashes (lib/auth.js); a generated temporary password is returned once.
import { randomInt } from 'node:crypto';
import { surnameToPassword } from '@smc/shared';

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** 12 random characters (no look-alikes such as 0/O, 1/l), always with a digit and both cases. */
export function temporaryPassword() {
  for (;;) {
    const p = Array.from({ length: 12 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join('');
    if (/\d/.test(p) && /[a-z]/.test(p) && /[A-Z]/.test(p)) return p;
  }
}

/**
 * The starting password of a new account when the admin leaves the password
 * empty: the person's surname in lower case, letters and digits only
 * ("Van der Merwe" → "vandermerwe", "O'Brien" → "obrien", "Ndlovú" → "ndlovu"),
 * so it is easy to hand over. It is only a first password: the account is
 * created with mustChangePassword, so the user must choose their own (at least
 * PASSWORD_MIN_LENGTH characters, different from this one) at first sign-in.
 * Falls back to a random temporary password if the surname has no usable letters.
 */
export function surnamePassword(lastName) {
  return surnameToPassword(lastName) || temporaryPassword();
}

/**
 * Prisma operations that record a password reset in the history (never the
 * password): earlier resets still waiting for the user become "superseded",
 * and a new row is added. Add them to the same $transaction as the password
 * change. db = req.db (school-scoped).
 * method: generated | typed | surname; source: password_resets | staff | guardian | student.
 */
export function passwordResetOps(db, { actor, target, method, source }) {
  return [
    db.passwordReset.updateMany({ where: { userId: target.id, completedAt: null, supersededAt: null }, data: { supersededAt: new Date() } }),
    db.passwordReset.create({ data: { userId: target.id, resetById: actor.id, role: target.role, method, source } }),
  ];
}

/**
 * Prisma operations recording an account activation / deactivation (User
 * Account Management history). Empty when the status doesn't change. Add them
 * to the same $transaction as the User.isActive update. db = req.db.
 * source: user_accounts | staff | guardian | student.
 */
export function accountStatusOps(db, { actor, target, isActive, source, reason = null }) {
  if (isActive === undefined || isActive === target.isActive) return [];
  return [db.accountStatusChange.create({ data: { userId: target.id, changedById: actor.id, isActive, source, reason } })];
}

/** What the API shows of an account: never the password hash. */
export const toAccount = (u) =>
  u && {
    id: u.id,
    email: u.email,
    username: u.username,
    role: u.role,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  };
