// School roles: what a user can do INSIDE one school. Must match the Postgres
// enum Role in backend/prisma/schema.prisma.
//
// The five original roles are the BASE roles every module checks (admin,
// bursar, teacher, parent, student). The staff positions added later
// (principal, deputy principal, clerk, head of department) each work as one
// base role, with module limits on top (ROLE_ACCESS below). The API sets
// req.user.role to the base role and keeps the account's own role in
// req.user.accountRole, so every existing permission check applies to them.
export const ROLES = Object.freeze({
  ADMIN: 'admin',
  BURSAR: 'bursar',
  TEACHER: 'teacher',
  PARENT: 'parent',
  STUDENT: 'student',
  PRINCIPAL: 'principal',
  DEPUTY_PRINCIPAL: 'deputy_principal',
  CLERK: 'clerk',
  HEAD_OF_DEPARTMENT: 'hod',
});

export const ALL_ROLES = Object.freeze(Object.values(ROLES));

/** The roles permission checks are written against. */
export const BASE_ROLES = Object.freeze(['admin', 'bursar', 'teacher', 'parent', 'student']);

export const ROLE_LABELS = Object.freeze({
  admin: 'School Administrator',
  bursar: 'Bursar',
  teacher: 'Teacher',
  parent: 'Parent',
  student: 'Student',
  principal: 'Principal',
  deputy_principal: 'Deputy Principal',
  clerk: 'Clerk',
  hod: 'Head of Department',
});

/**
 * Access of the staff positions: `base` = the role whose permissions they get;
 * `allowModules` = only these modules (others refused); `denyModules` = these
 * modules refused; `readOnlyModules` = these modules may be read, not changed;
 * `departmentOversight` = also sees (read-only) the results of classes taught
 * by the staff of the departments they head. Module keys are MODULES keys.
 * The API enforces this (middleware/auth.js); the web app only hides menus.
 */
export const ROLE_ACCESS = Object.freeze({
  principal: Object.freeze({ base: 'admin' }),
  deputy_principal: Object.freeze({
    base: 'admin',
    denyModules: Object.freeze(['settings', 'subscription', 'user-accounts', 'password-resets', 'fees', 'financial-reports']),
  }),
  clerk: Object.freeze({
    base: 'admin',
    allowModules: Object.freeze(['dashboard', 'children', 'students', 'guardians', 'classes', 'attendance', 'notices']),
    readOnlyModules: Object.freeze(['classes', 'attendance']),
  }),
  hod: Object.freeze({ base: 'teacher', departmentOversight: true }),
});

/** What each role is for, shown when choosing a role. */
export const ROLE_DESCRIPTIONS = Object.freeze({
  principal: 'Overall school management: everything, including settings, billing and user accounts.',
  deputy_principal: 'Academic and operational management: students, staff, classes, exams, results, timetable, attendance and notices. No fees, settings, billing or user accounts.',
  admin: 'General school administration and user management: everything.',
  clerk: 'Student records and office work: students, parents and notices; classes and attendance read-only.',
  bursar: 'Fees, payments and financial reports; looks up students and parents.',
  teacher: 'Their own classes: attendance, marks, timetable and notices.',
  hod: 'A teacher who also sees the results of the classes taught in the departments they head.',
  parent: 'Their own children only.',
  student: 'Their own records only.',
});

/** Roles a staff member's account may have, by employee type (first = default). */
export const STAFF_ROLES_BY_TYPE = Object.freeze({
  teaching: Object.freeze(['teacher', 'hod']),
  non_teaching: Object.freeze(['admin', 'principal', 'deputy_principal', 'clerk', 'bursar']),
});

/** Roles that may manage sign-in accounts and keep the school administrable (never fewer than one active). */
export const ACCOUNT_MANAGER_ROLES = Object.freeze(['admin', 'principal']);

/** Senior roles: only account managers may give them or change those accounts. */
export const SENIOR_ROLES = Object.freeze(['admin', 'principal', 'deputy_principal']);

/**
 * Whether an account (its own role) may give `role` to someone, or reset /
 * switch off / change an account that has it. Administrators and principals
 * may do anything; others (a deputy principal managing staff) never touch
 * senior accounts, so nobody can raise their own access.
 */
export function canGrantRole(actorRole, role) {
  return ACCOUNT_MANAGER_ROLES.includes(actorRole) || !SENIOR_ROLES.includes(role);
}

/** The base role an account works as. */
export function baseRole(role) {
  return ROLE_ACCESS[role]?.base ?? role;
}

/**
 * Whether an account role may use a module at all (`write` = change things in
 * it). Only the module limits of ROLE_ACCESS; the module's own role list is
 * checked separately against the base role.
 */
export function roleAllowsModule(role, moduleKey, { write = false } = {}) {
  const a = ROLE_ACCESS[role];
  if (!a) return true;
  if (a.allowModules && !a.allowModules.includes(moduleKey)) return false;
  if (a.denyModules?.includes(moduleKey)) return false;
  if (write && a.readOnlyModules?.includes(moduleKey)) return false;
  return true;
}

export function isRole(value) {
  return ALL_ROLES.includes(value);
}

// Platform roles: the SaaS owner's staff. Kept separate from school roles on
// purpose — a platform admin is never a school user, and the API uses a
// different sign-in, token audience and middleware for them.
// Must match the PlatformRole enum in backend/prisma/schema.prisma.
export const PLATFORM_ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
});

export const ALL_PLATFORM_ROLES = Object.freeze(Object.values(PLATFORM_ROLES));

export const PLATFORM_ROLE_LABELS = Object.freeze({
  super_admin: 'Super administrator',
  admin: 'Platform administrator',
});

export function isPlatformRole(value) {
  return ALL_PLATFORM_ROLES.includes(value);
}
