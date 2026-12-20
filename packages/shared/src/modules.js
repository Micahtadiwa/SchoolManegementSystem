import { ROLES, ALL_ROLES, PLATFORM_ROLES, ALL_PLATFORM_ROLES, baseRole, roleAllowsModule } from './roles.js';

const { ADMIN, BURSAR, TEACHER, PARENT, STUDENT } = ROLES;

/** Menu sections, in display order. */
export const MODULE_SECTIONS = Object.freeze([
  { key: 'overview', name: 'Overview' },
  { key: 'people', name: 'People' },
  { key: 'academics', name: 'Academics' },
  { key: 'finance', name: 'Finance' },
  { key: 'communication', name: 'Communication' },
  { key: 'admin', name: 'Administration' },
]);

/**
 * The single source of truth for the app's modules / menu items.
 * Web and mobile both build their navigation and route guards from this list.
 *
 * - key:         stable identifier (never change once data depends on it)
 * - name:        short label for menus
 * - title:       page title
 * - description: one line shown on cards and placeholder pages
 * - path:        route path (web) / screen id (mobile)
 * - icon:        icon name; each app maps it to its own icon component
 * - section:     MODULE_SECTIONS key
 * - roles:       roles allowed to open the module
 * - comingSoon:  true until the module is built
 * - guardianOnly: listed only for parents and for other users whose account is
 *                 linked to a guardian record (user.isGuardian)
 */
export const MODULES = Object.freeze([
  {
    key: 'dashboard', name: 'Dashboard', title: 'Dashboard', path: '/', icon: 'layout-dashboard',
    section: 'overview', roles: ALL_ROLES, comingSoon: false,
    description: 'Your overview of the school.',
  },
  {
    key: 'children', name: 'My Children', title: 'My Children', path: '/my-children', icon: 'graduation-cap',
    section: 'overview', roles: [ADMIN, BURSAR, TEACHER, PARENT], comingSoon: false, guardianOnly: true,
    description: 'Your children at this school: class, class teacher, guardians and medical notes.',
  },
  {
    key: 'students', name: 'Students', title: 'Students Management', path: '/students', icon: 'graduation-cap',
    section: 'people', roles: [ADMIN, BURSAR, TEACHER], comingSoon: false,
    description: 'Register students, keep their records, guardians and medical notes, and place them in classes.',
  },
  {
    key: 'staff', name: 'Teachers & Staff', title: 'Teachers & Staff Management', path: '/teachers', icon: 'users',
    section: 'people', roles: [ADMIN], comingSoon: false,
    description: 'Employee records, departments, teaching assignments and staff sign-in accounts.',
  },
  {
    key: 'guardians', name: 'Parents & Guardians', title: 'Parents & Guardians', path: '/parents', icon: 'contact',
    section: 'people', roles: [ADMIN, BURSAR, TEACHER], comingSoon: false,
    description: "Parents' and guardians' contacts, their children, primary contacts and parent sign-in accounts.",
  },
  {
    key: 'classes', name: 'Classes & Subjects', title: 'Classes & Subjects', path: '/classes', icon: 'school',
    section: 'academics', roles: [ADMIN, TEACHER], comingSoon: false,
    description: 'Set up grades, classes and streams, and assign subjects and class teachers.',
  },
  {
    key: 'attendance', name: 'Attendance', title: 'Attendance Management', path: '/attendance', icon: 'clipboard-check',
    section: 'academics', roles: [ADMIN, TEACHER, BURSAR, PARENT, STUDENT], comingSoon: false,
    description: 'Take the daily register and track absences and late arrivals.',
  },
  {
    key: 'exams', name: 'Examinations', title: 'Examinations', path: '/examinations', icon: 'file-pen-line',
    section: 'academics', roles: [ADMIN, TEACHER, PARENT, STUDENT], comingSoon: false,
    description: 'Plan tests and exams, set papers and publish the exam timetable.',
  },
  {
    key: 'results', name: 'Results', title: 'Results Management', path: '/results', icon: 'chart-no-axes-combined',
    section: 'academics', roles: [ADMIN, TEACHER, PARENT, STUDENT], comingSoon: false,
    description: 'Enter marks, calculate grades and positions, and review performance.',
  },
  {
    key: 'report-cards', name: 'Report Cards', title: 'Report Cards', path: '/report-cards', icon: 'award',
    section: 'academics', roles: [ADMIN, TEACHER, PARENT, STUDENT], comingSoon: false,
    description: 'Produce end-of-term report cards with marks, grades and comments.',
  },
  {
    key: 'timetable', name: 'Timetable', title: 'Timetable', path: '/timetable', icon: 'calendar-days',
    section: 'academics', roles: [ADMIN, TEACHER, PARENT, STUDENT], comingSoon: false,
    description: 'Build the weekly lesson timetable for every class and teacher.',
  },
  {
    key: 'fees', name: 'Fees & Payments', title: 'Fees & Payments', path: '/fees', icon: 'wallet',
    section: 'finance', roles: [ADMIN, BURSAR, PARENT, STUDENT], comingSoon: false,
    description: 'Set fee structures, issue invoices and record payments.',
  },
  {
    key: 'financial-reports', name: 'Financial Reports', title: 'Financial Reports', path: '/finance', icon: 'chart-column',
    section: 'finance', roles: [ADMIN, BURSAR], comingSoon: false,
    description: 'See fee collection, outstanding balances and income summaries.',
  },
  {
    key: 'notices', name: 'Notices & Announcements', title: 'Notices & Announcements', path: '/notices', icon: 'megaphone',
    section: 'communication', roles: ALL_ROLES, comingSoon: false,
    description: 'Publish school notices and announcements to staff, parents and students.',
  },
  {
    key: 'settings', name: 'Settings', title: 'School Settings', path: '/settings', icon: 'settings',
    section: 'admin', roles: [ADMIN], comingSoon: false,
    description: "Your school's identity, branding, colours and theme, sign-in page, contacts, registration and document settings.",
  },
  {
    key: 'user-accounts', name: 'User Accounts', title: 'User Account Management', path: '/user-accounts', icon: 'user-cog',
    section: 'admin', roles: [ADMIN], comingSoon: false,
    description: 'Every sign-in account in your school: who is active, inactive or has never signed in, and switching accounts on or off.',
  },
  {
    key: 'password-resets', name: 'Password Resets', title: 'Password Reset Management', path: '/password-resets', icon: 'key-round',
    section: 'admin', roles: [ADMIN], comingSoon: false,
    description: 'Help users who forgot their password: find their account, give a temporary password and see past resets.',
  },
  {
    key: 'subscription', name: 'Subscription', title: 'Subscription & Billing', path: '/account', icon: 'credit-card',
    section: 'admin', roles: [ADMIN], comingSoon: false, availableWhenBlocked: true,
    description: "Your school's platform registration, subscription and payments.",
  },
].map((m) => Object.freeze({ ...m, roles: Object.freeze([...m.roles]) })));

/**
 * Modules a user may still open while their school can't use the system
 * (pending approval, suspended, subscription expired): only the platform
 * account page, so an admin can pay and see the status.
 */
export function getMenuForBlockedSchool(role, options) {
  return getMenuForRole(role, options)
    .map((g) => ({ ...g, modules: g.modules.filter((m) => m.availableWhenBlocked) }))
    .filter((g) => g.modules.length > 0);
}

export function getModule(key) {
  return MODULES.find((m) => m.key === key) ?? null;
}

export function getModuleByPath(path) {
  return MODULES.find((m) => m.path === path) ?? null;
}

/**
 * Whether an account may open a module. `role` may be the account's own role
 * (principal, clerk…) or a base role: the module's role list is checked
 * against the base role, then the position's module limits (ROLE_ACCESS).
 */
export function canAccess(role, moduleOrKey) {
  const mod = typeof moduleOrKey === 'string' ? getModule(moduleOrKey) : moduleOrKey;
  return Boolean(mod && mod.roles.includes(baseRole(role)) && roleAllowsModule(role, mod.key));
}

/**
 * Modules the user may open. `isGuardian` (from the signed-in user) adds
 * guardian-only modules such as My Children for staff who are also parents.
 */
export function getModulesForRole(role, { isGuardian = false } = {}) {
  return MODULES.filter((m) => canAccess(role, m) && (!m.guardianOnly || role === PARENT || isGuardian));
}

/** [{ section, modules: [...] }] for the role, skipping empty sections. */
export function getMenuForRole(role, options) {
  const mine = getModulesForRole(role, options);
  return MODULE_SECTIONS.map((section) => ({
    section,
    modules: mine.filter((m) => m.section === section.key),
  })).filter((g) => g.modules.length > 0);
}

// ---------------------------------------------------------------------------
// Platform administration (the SaaS owner's console). Separate from school
// modules: different users, sign-in, token and API routes.
// ---------------------------------------------------------------------------

const { SUPER_ADMIN } = PLATFORM_ROLES;

export const PLATFORM_MODULE_SECTIONS = Object.freeze([
  { key: 'overview', name: 'Overview' },
  { key: 'schools', name: 'Schools' },
  { key: 'billing', name: 'Billing' },
  { key: 'platform', name: 'Platform' },
]);

/**
 * Same fields as MODULES. `roles` are platform roles. These only decide what
 * the console shows: the API checks every request itself.
 */
export const PLATFORM_MODULES = Object.freeze([
  {
    key: 'platform-dashboard', name: 'Dashboard', title: 'Platform Dashboard', path: '/platform', icon: 'layout-dashboard',
    section: 'overview', roles: ALL_PLATFORM_ROLES, comingSoon: false,
    description: 'Schools, approvals, payments and revenue across the platform.',
  },
  {
    key: 'platform-schools', name: 'Schools', title: 'School Management', path: '/platform/schools', icon: 'building',
    section: 'schools', roles: ALL_PLATFORM_ROLES, comingSoon: false,
    description: 'Every registered school: profiles, status, subscriptions and activity.',
  },
  {
    key: 'platform-registrations', name: 'Registration Requests', title: 'School Registration Requests', path: '/platform/registrations', icon: 'file-check',
    section: 'schools', roles: ALL_PLATFORM_ROLES, comingSoon: false,
    description: 'New schools waiting for payment verification and approval.',
  },
  {
    key: 'platform-subscriptions', name: 'Subscriptions', title: 'Subscription Management', path: '/platform/subscriptions', icon: 'layers',
    section: 'billing', roles: ALL_PLATFORM_ROLES, comingSoon: false,
    description: 'Subscription plans, prices and durations, and every school\'s current subscription.',
  },
  {
    key: 'platform-payments', name: 'Payment Verification', title: 'Payment Verification', path: '/platform/payments', icon: 'receipt',
    section: 'billing', roles: ALL_PLATFORM_ROLES, comingSoon: false,
    description: 'Check subscription payments submitted by schools and verify or reject them.',
  },
  {
    key: 'platform-admins', name: 'Administrators', title: 'Platform Administrators', path: '/platform/admins', icon: 'shield',
    section: 'platform', roles: [SUPER_ADMIN], comingSoon: false,
    description: 'People who can sign in to this console, their roles and whether they are active.',
  },
  {
    key: 'platform-settings', name: 'Platform Settings', title: 'Platform Settings', path: '/platform/settings', icon: 'settings',
    section: 'platform', roles: [SUPER_ADMIN], comingSoon: true,
    description: 'Platform name, branding, contact details, and registration and subscription rules.',
  },
].map((m) => Object.freeze({ ...m, roles: Object.freeze([...m.roles]) })));

export function getPlatformModule(key) {
  return PLATFORM_MODULES.find((m) => m.key === key) ?? null;
}

export function canAccessPlatform(role, moduleOrKey) {
  const mod = typeof moduleOrKey === 'string' ? getPlatformModule(moduleOrKey) : moduleOrKey;
  return Boolean(mod && mod.roles.includes(role));
}

export function getPlatformModulesForRole(role) {
  return PLATFORM_MODULES.filter((m) => m.roles.includes(role));
}

export function getPlatformMenuForRole(role) {
  const mine = getPlatformModulesForRole(role);
  return PLATFORM_MODULE_SECTIONS.map((section) => ({
    section,
    modules: mine.filter((m) => m.section === section.key),
  })).filter((g) => g.modules.length > 0);
}
