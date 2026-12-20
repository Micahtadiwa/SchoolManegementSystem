// Which dashboard widgets each role sees. The API (services/dashboard.js,
// DASHBOARD_SECTIONS) sends only the data a role may see; keep the two in step.
import { ROLES, roleAllowsModule } from '@smc/shared';

const { ADMIN, BURSAR, TEACHER, PARENT, STUDENT } = ROLES;

export const STAT_CARDS = [
  { key: 'totalStudents', label: 'Total Students', icon: 'graduation-cap', module: 'students', tone: 'primary', roles: [ADMIN, BURSAR, TEACHER] },
  { key: 'teachingStaff', label: 'Teaching Staff', icon: 'users', module: 'staff', tone: 'neutral', roles: [ADMIN] },
  { key: 'nonTeachingStaff', label: 'Non-teaching Staff', icon: 'contact', module: 'staff', tone: 'neutral', roles: [ADMIN] },
  { key: 'totalClasses', label: 'Classes', icon: 'school', module: 'classes', tone: 'success', roles: [ADMIN, TEACHER] },
];

export const SECTIONS = {
  fees: [ADMIN, BURSAR],
  registrations: [ADMIN, BURSAR],
  activities: [ADMIN],
  attendance: [ADMIN, BURSAR, TEACHER, PARENT, STUDENT],
  exams: [ADMIN, TEACHER, PARENT, STUDENT],
  payments: [ADMIN, BURSAR],
  announcements: [ADMIN, BURSAR, TEACHER, PARENT, STUDENT],
  teaching: [TEACHER],
};

export const ROLE_INTROS = {
  admin: "Here's what's happening across the school today.",
  bursar: 'Here is the latest on fees and payments.',
  teacher: 'Here are your classes, attendance and upcoming exams.',
  parent: "Here's the latest from school for your family.",
  student: "Here's what's coming up at school.",
};

/** Module of each section (staff positions such as clerk see only their modules' sections; matches DASHBOARD_SECTION_MODULES in the API). */
export const SECTION_MODULES = {
  fees: 'fees', registrations: 'students', activities: 'staff', attendance: 'attendance', exams: 'exams', payments: 'fees', announcements: 'notices', teaching: 'classes',
};

/** Base role in `roles`, and the account's position allows the module. */
export const canSee = (user, roles, moduleKey) => roles.includes(user.role) && (!moduleKey || roleAllowsModule(user.accountRole ?? user.role, moduleKey));
