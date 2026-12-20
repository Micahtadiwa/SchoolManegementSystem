// User Account Management: an administrator monitors every sign-in account of
// their school and activates / deactivates them. Account status (User.isActive)
// and sign-in activity (User.lastLoginAt) are separate: an account that hasn't
// signed in for a while is still active. Rules, labels and zod schemas shared
// by the API and the apps; the API is the permission check.
import { z } from 'zod';
import { ROLES } from './roles.js';

/** Only administrators open the page and change account status. */
export const USER_ACCOUNT_ROLES = Object.freeze([ROLES.ADMIN]);
export const canManageUserAccounts = (role) => USER_ACCOUNT_ROLES.includes(role);

/** Tabs / status filter. `never` = created but no recorded successful sign-in. */
export const USER_ACCOUNT_TABS = Object.freeze(['all', 'active', 'inactive', 'never']);
export const USER_ACCOUNT_TAB_LABELS = Object.freeze({
  all: 'All users',
  active: 'Active',
  inactive: 'Inactive',
  never: 'Never logged in',
});

export const USER_ACCOUNT_SORTS = Object.freeze(['name', 'last_login_desc', 'last_login_asc', 'registered_desc', 'registered_asc']);
export const USER_ACCOUNT_SORT_LABELS = Object.freeze({
  name: 'Name (A–Z)',
  last_login_desc: 'Last login (newest first)',
  last_login_asc: 'Last login (oldest first)',
  registered_desc: 'Registered (newest first)',
  registered_asc: 'Registered (oldest first)',
});

/** Where a status change was made. */
export const ACCOUNT_STATUS_SOURCE_LABELS = Object.freeze({
  user_accounts: 'User Account Management',
  staff: 'Staff profile',
  guardian: 'Guardian profile',
  student: 'Student profile',
});

export const USER_ACCOUNT_PAGE_SIZE = 20;

const blank = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const isoDay = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-01-31').optional());

/** GET /user-accounts?tab=&q=&role=&registeredFrom=&registeredTo=&sort=&page= */
export const userAccountListSchema = z
  .object({
    tab: z.preprocess(blank, z.enum(USER_ACCOUNT_TABS).catch('all').default('all')),
    q: z.preprocess(blank, z.string().trim().max(100).optional()),
    role: z.preprocess(blank, z.enum(Object.values(ROLES)).optional()),
    registeredFrom: isoDay,
    registeredTo: isoDay,
    sort: z.preprocess(blank, z.enum(USER_ACCOUNT_SORTS).catch('name').default('name')),
    page: z.coerce.number().int().min(1).max(10000).catch(1).default(1),
  })
  .refine((d) => !d.registeredFrom || !d.registeredTo || d.registeredFrom <= d.registeredTo, {
    path: ['registeredTo'],
    message: 'The end date must be on or after the start date',
  });

/** POST /user-accounts/:id/status */
export const userAccountStatusSchema = z.object({
  isActive: z.boolean({ error: 'Choose activate or deactivate' }),
  reason: z.preprocess(blank, z.string().trim().max(255).optional()),
});
