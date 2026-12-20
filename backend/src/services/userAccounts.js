// User Account Management: every sign-in account of the school, with summary
// figures, filters and activation / deactivation. The account status is
// User.isActive (the same field the staff, parent and student pages switch);
// sign-in activity is User.lastLoginAt and is never used to decide the status.
// Deactivating only stops sign-in (and ends sessions through tokenVersion):
// no school records are touched. Never returns password hashes or tokens.
// Every function takes the request: req.db is the school-scoped client.
import { ACCOUNT_MANAGER_ROLES, USER_ACCOUNT_PAGE_SIZE, ROLE_LABELS, passwordResetStatusOf } from '@smc/shared';
import { accountStatusOps } from '../lib/accounts.js';
import { conflict, notFound } from '../lib/errors.js';

const ci = (value) => ({ contains: value, mode: 'insensitive' });
const fullName = (u) => (u ? `${u.firstName} ${u.lastName}` : null);
const NAME = { select: { firstName: true, lastName: true } };

const USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  username: true,
  email: true,
  role: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
  staff: { select: { id: true, staffNumber: true, phone: true, jobTitle: true, archivedAt: true, department: { select: { name: true } } } },
  student: {
    select: {
      id: true,
      admissionNumber: true,
      archivedAt: true,
      enrollments: { orderBy: { academicYear: { startDate: 'desc' } }, take: 1, select: { class: { select: { name: true } } } },
    },
  },
  guardian: { select: { id: true, phone: true, _count: { select: { students: true } } } },
  statusChanges: { orderBy: { createdAt: 'desc' }, take: 1, select: { isActive: true, createdAt: true, source: true, changedBy: NAME } },
};

/** The person record behind the account, for a link to their profile page. */
function ownerOf(u) {
  if (u.staff) return { kind: 'staff', id: u.staff.id, path: `/teachers/${u.staff.id}`, archived: Boolean(u.staff.archivedAt) };
  if (u.student) return { kind: 'student', id: u.student.id, path: `/students/${u.student.id}`, archived: Boolean(u.student.archivedAt) };
  if (u.guardian) return { kind: 'guardian', id: u.guardian.id, path: `/parents/${u.guardian.id}`, archived: false };
  return null;
}

function toAccountRow(u, me) {
  const children = u.guardian?._count.students ?? 0;
  const className = u.student?.enrollments[0]?.class.name ?? null;
  const last = u.statusChanges[0];
  return {
    id: u.id,
    fullName: fullName(u),
    firstName: u.firstName,
    lastName: u.lastName,
    username: u.username,
    email: u.email,
    phone: u.staff?.phone ?? u.guardian?.phone ?? null,
    role: u.role,
    roleLabel: ROLE_LABELS[u.role],
    /** Admission number (students) or staff number (staff). */
    reference: u.student?.admissionNumber ?? u.staff?.staffNumber ?? null,
    /** Class (students), department or job title (staff), children (parents). */
    placement: className
      ? `Class ${className}`
      : u.staff?.department?.name ?? u.staff?.jobTitle ?? (u.guardian ? `${children} ${children === 1 ? 'child' : 'children'}` : null),
    isActive: u.isActive,
    neverLoggedIn: !u.lastLoginAt,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    lastStatusChange: last ? { isActive: last.isActive, at: last.createdAt, by: fullName(last.changedBy), source: last.source } : null,
    owner: ownerOf(u),
    isSelf: u.id === me.id,
  };
}

const TAB_WHERE = {
  all: {},
  active: { isActive: true },
  inactive: { isActive: false },
  never: { lastLoginAt: null },
};

const SORTS = {
  name: [{ lastName: 'asc' }, { firstName: 'asc' }],
  last_login_desc: [{ lastLoginAt: { sort: 'desc', nulls: 'last' } }, { lastName: 'asc' }],
  last_login_asc: [{ lastLoginAt: { sort: 'asc', nulls: 'first' } }, { lastName: 'asc' }],
  registered_desc: [{ createdAt: 'desc' }],
  registered_asc: [{ createdAt: 'asc' }],
};

const dayStart = (iso) => new Date(`${iso}T00:00:00Z`);
const nextDay = (iso) => new Date(dayStart(iso).getTime() + 86400000);

/** Summary figures for the whole school (never filtered), from the database. */
async function stats(db) {
  const [total, active, inactive, neverLoggedIn] = await Promise.all([
    db.user.count(),
    db.user.count({ where: TAB_WHERE.active }),
    db.user.count({ where: TAB_WHERE.inactive }),
    db.user.count({ where: TAB_WHERE.never }),
  ]);
  return { total, active, inactive, neverLoggedIn };
}

/** One page of accounts for the tab and filters, plus the summary figures. */
export async function listAccounts(req, query) {
  const { tab, q, role, registeredFrom, registeredTo, sort, page } = query;
  const words = (q ?? '').split(/\s+/).filter(Boolean).slice(0, 5);
  const where = {
    ...TAB_WHERE[tab],
    ...(role ? { role } : {}),
    ...(registeredFrom || registeredTo
      ? { createdAt: { ...(registeredFrom ? { gte: dayStart(registeredFrom) } : {}), ...(registeredTo ? { lt: nextDay(registeredTo) } : {}) } }
      : {}),
    ...(words.length
      ? {
          AND: words.map((w) => ({
            OR: [
              { firstName: ci(w) },
              { lastName: ci(w) },
              { username: ci(w) },
              { email: ci(w) },
              { student: { admissionNumber: ci(w) } },
              { staff: { staffNumber: ci(w) } },
            ],
          })),
        }
      : {}),
  };
  const [total, rows, summary] = await Promise.all([
    req.db.user.count({ where }),
    req.db.user.findMany({
      where,
      orderBy: [...SORTS[sort], { id: 'asc' }],
      skip: (page - 1) * USER_ACCOUNT_PAGE_SIZE,
      take: USER_ACCOUNT_PAGE_SIZE,
      select: USER_SELECT,
    }),
    stats(req.db),
  ]);
  return { accounts: rows.map((u) => toAccountRow(u, req.user)), total, page, pageSize: USER_ACCOUNT_PAGE_SIZE, stats: summary };
}

/** One account with its activity: status changes and password resets, newest first. */
export async function getAccount(req, id) {
  const [u, changes, resets] = await Promise.all([
    req.db.user.findFirst({ where: { id }, select: USER_SELECT }),
    req.db.accountStatusChange.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 30, include: { changedBy: NAME } }),
    req.db.passwordReset.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 10, include: { resetBy: NAME } }),
  ]);
  if (!u) throw notFound('User account not found');
  const activity = [
    ...changes.map((c) => ({ id: `s:${c.id}`, type: c.isActive ? 'activated' : 'deactivated', at: c.createdAt, by: fullName(c.changedBy), source: c.source, reason: c.reason })),
    ...resets.map((r) => ({ id: `p:${r.id}`, type: 'password_reset', at: r.createdAt, by: fullName(r.resetBy), source: r.source, status: passwordResetStatusOf(r) })),
    { id: 'created', type: 'created', at: u.createdAt, by: null, source: null },
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  return { account: toAccountRow(u, req.user), activity };
}

/**
 * Activates or deactivates an account. Deactivating signs the user out
 * everywhere (tokenVersion) and stops sign-in; activating lets them sign in
 * again with their existing password. Nothing else about the person changes.
 */
export async function setAccountStatus(req, id, { isActive, reason }) {
  const { db, schoolId, user: actor } = req;
  const target = await db.user.findFirst({
    where: { id },
    select: { id: true, firstName: true, lastName: true, role: true, isActive: true, staff: { select: { archivedAt: true } }, student: { select: { archivedAt: true } } },
  });
  if (!target) throw notFound('User account not found');
  const name = fullName(target);
  if (target.isActive === isActive) {
    throw conflict('STATUS_UNCHANGED', `${name}'s account is already ${isActive ? 'active' : 'inactive'}. Reload to see the latest status.`);
  }
  if (!isActive && target.id === actor.id) {
    throw conflict('CANNOT_DEACTIVATE_SELF', "You can't deactivate your own account.");
  }
  if (isActive && target.staff?.archivedAt) {
    throw conflict('STAFF_ARCHIVED', `${name} has left the school. Restore them in Teachers & Staff before switching their account on.`);
  }
  if (isActive && target.student?.archivedAt) {
    throw conflict('STUDENT_ARCHIVED', `${name} is an archived student. Restore them in Students before switching their account on.`);
  }

  const steps = (tx) => [
    tx.user.update({
      where: { schoolId_id: { schoolId, id } },
      data: { isActive, ...(isActive ? {} : { tokenVersion: { increment: 1 } }) },
    }),
    ...accountStatusOps(tx, { actor, target, isActive, source: 'user_accounts', reason: reason ?? null }),
    tx.activityLog.create({
      data: {
        actorId: actor.id,
        action: isActive ? 'user.activated' : 'user.deactivated',
        entity: 'user',
        entityId: id,
        summary: `${isActive ? 'Activated' : 'Deactivated'} the ${ROLE_LABELS[target.role]} account of ${name}${reason ? `: ${reason}` : ''}`.slice(0, 255),
      },
    }),
  ];

  if (!isActive && ACCOUNT_MANAGER_ROLES.includes(target.role)) {
    // The school must keep an active administrator. Serializable, so two admins
    // deactivating each other at the same moment can't both succeed.
    try {
      await db.$transaction(
        async (tx) => {
          for (const step of steps(tx)) await step;
          const left = await tx.user.count({ where: { role: { in: [...ACCOUNT_MANAGER_ROLES] }, isActive: true } });
          if (left === 0) throw conflict('LAST_ADMIN', 'The school must keep at least one active administrator.');
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (err) {
      if (err?.code === 'P2034') throw conflict('ACCOUNT_CHANGED', 'Another change was made at the same time. Reload and try again.');
      throw err;
    }
  } else {
    await db.$transaction(steps(db));
  }
  return getAccount(req, id);
}
