// Password Reset Management: an administrator finds a user of their school and
// gives them a temporary password (generated here, or typed and confirmed by
// the admin). The user must choose their own at next sign-in (mustChangePassword,
// enforced by requireAuth). Passwords are only ever stored as bcrypt hashes and
// never written to the history, the activity log or the server log.
// Every function takes the request: req.db is the school-scoped client.
import {
  PASSWORD_RESET_PAGE_SIZE,
  ROLE_LABELS,
  passwordResetStatusOf,
} from '@smc/shared';
import { passwordResetOps, temporaryPassword } from '../lib/accounts.js';
import { hashPassword } from '../lib/auth.js';
import { conflict, notFound } from '../lib/errors.js';

const ci = (value) => ({ contains: value, mode: 'insensitive' });
const fullName = (u) => `${u.firstName} ${u.lastName}`;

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
  staff: { select: { staffNumber: true, jobTitle: true, department: { select: { name: true } } } },
  student: {
    select: {
      admissionNumber: true,
      enrollments: { orderBy: { academicYear: { startDate: 'desc' } }, take: 1, select: { class: { select: { name: true } } } },
    },
  },
  guardian: { select: { _count: { select: { students: true } } } },
};

/** One search result / the selected user. Never the password hash. */
function toUser(u, me) {
  const children = u.guardian?._count.students ?? 0;
  const className = u.student?.enrollments[0]?.class.name ?? null;
  const department = u.staff?.department?.name ?? null;
  return {
    id: u.id,
    fullName: fullName(u),
    firstName: u.firstName,
    lastName: u.lastName,
    username: u.username,
    email: u.email,
    role: u.role,
    roleLabel: ROLE_LABELS[u.role],
    /** Admission number (students) or staff number (staff). */
    reference: u.student?.admissionNumber ?? u.staff?.staffNumber ?? null,
    /** Class (students), department or job title (staff), children (parents). */
    placement: className
      ? `Class ${className}`
      : department ?? u.staff?.jobTitle ?? (u.guardian ? `${children} ${children === 1 ? 'child' : 'children'}` : null),
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    isSelf: u.id === me.id,
  };
}

function toReset(r) {
  return {
    id: r.id,
    user: r.user ? { id: r.user.id, fullName: fullName(r.user), username: r.user.username, email: r.user.email, isActive: r.user.isActive } : null,
    role: r.role,
    roleLabel: ROLE_LABELS[r.role],
    resetBy: r.resetBy ? fullName(r.resetBy) : null,
    method: r.method,
    source: r.source,
    status: passwordResetStatusOf(r),
    createdAt: r.createdAt,
    completedAt: r.completedAt,
    supersededAt: r.supersededAt,
  };
}

/**
 * Users of this school matching every word of `q` in their first name,
 * surname, username, email, admission number or staff number.
 */
export async function searchUsers(req, { q, role, page }) {
  const words = q.split(/\s+/).filter(Boolean).slice(0, 5);
  const where = {
    ...(role ? { role } : {}),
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
  };
  const [total, rows] = await Promise.all([
    req.db.user.count({ where }),
    req.db.user.findMany({
      where,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * PASSWORD_RESET_PAGE_SIZE,
      take: PASSWORD_RESET_PAGE_SIZE,
      select: USER_SELECT,
    }),
  ]);
  return { users: rows.map((u) => toUser(u, req.user)), total, page, pageSize: PASSWORD_RESET_PAGE_SIZE };
}

/** The selected user's account details and their latest resets. */
export async function getUser(req, id) {
  const [u, resets] = await Promise.all([
    req.db.user.findFirst({ where: { id }, select: USER_SELECT }),
    req.db.passwordReset.findMany({
      where: { userId: id },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { resetBy: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  if (!u) throw notFound('User not found');
  return { user: toUser(u, req.user), resets: resets.map(toReset) };
}

/**
 * Gives the user a temporary password and signs them out everywhere
 * (tokenVersion). `generate` returns the new password once so the admin can
 * pass it on; a typed one is never sent back.
 */
export async function resetUserPassword(req, id, data) {
  const { db, schoolId, user: actor } = req;
  const target = await db.user.findFirst({ where: { id }, select: { id: true, firstName: true, lastName: true, role: true } });
  if (!target) throw notFound('User not found');
  if (target.id === actor.id) {
    throw conflict('USE_CHANGE_PASSWORD', 'You can’t reset your own password here. Use “Change password” in your profile menu.');
  }
  const password = data.mode === 'generate' ? temporaryPassword() : data.password;
  const passwordHash = await hashPassword(password);
  await db.$transaction([
    db.user.update({
      where: { schoolId_id: { schoolId, id } },
      data: { passwordHash, mustChangePassword: true, tokenVersion: { increment: 1 } },
    }),
    ...passwordResetOps(db, { actor, target, method: data.mode === 'generate' ? 'generated' : 'typed', source: 'password_resets' }),
    db.activityLog.create({
      data: {
        actorId: actor.id,
        action: 'user.password_reset',
        entity: 'user',
        entityId: id,
        summary: `Reset the password of ${fullName(target)} (${ROLE_LABELS[target.role]}) with a ${data.mode === 'generate' ? 'generated' : 'typed'} temporary password`.slice(0, 255),
      },
    }),
  ]);
  const detail = await getUser(req, id);
  return { ...detail, temporaryPassword: data.mode === 'generate' ? password : null };
}

/** Every recorded reset in this school, newest first, with totals per status. */
export async function listHistory(req, { q, status, page }) {
  const statusWhere = {
    pending: { completedAt: null, supersededAt: null },
    completed: { completedAt: { not: null } },
    superseded: { completedAt: null, supersededAt: { not: null } },
  };
  const words = (q ?? '').split(/\s+/).filter(Boolean).slice(0, 5);
  const where = {
    ...(status ? statusWhere[status] : {}),
    ...(words.length
      ? { AND: words.map((w) => ({ user: { OR: [{ firstName: ci(w) }, { lastName: ci(w) }, { username: ci(w) }, { email: ci(w) }] } })) }
      : {}),
  };
  const [total, rows, pending, completed] = await Promise.all([
    req.db.passwordReset.count({ where }),
    req.db.passwordReset.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * PASSWORD_RESET_PAGE_SIZE,
      take: PASSWORD_RESET_PAGE_SIZE,
      include: {
        user: { select: { id: true, firstName: true, lastName: true, username: true, email: true, isActive: true } },
        resetBy: { select: { firstName: true, lastName: true } },
      },
    }),
    req.db.passwordReset.count({ where: statusWhere.pending }),
    req.db.passwordReset.count({ where: statusWhere.completed }),
  ]);
  return { resets: rows.map(toReset), total, page, pageSize: PASSWORD_RESET_PAGE_SIZE, totals: { pending, completed } };
}
