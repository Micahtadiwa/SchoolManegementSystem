// Password Reset Management: an administrator helps a school user who forgot
// their password. Rules, labels and zod schemas shared by the API and the apps.
// The API is the permission check; the web app only hides what can't be used.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { PASSWORD_MIN_LENGTH } from './schemas.js';

/** Only administrators open the page and reset passwords. */
export const PASSWORD_RESET_ROLES = Object.freeze([ROLES.ADMIN]);
export const canManagePasswordResets = (role) => PASSWORD_RESET_ROLES.includes(role);

/** Reset options on the page: a generated random password, or one the admin types twice. */
export const PASSWORD_RESET_MODES = Object.freeze(['generate', 'set']);

/** How a recorded reset was done (stored as enum PasswordResetMethod). */
export const PASSWORD_RESET_METHOD_LABELS = Object.freeze({
  generated: 'Generated password',
  typed: 'Typed by administrator',
  surname: 'Surname (from profile page)',
});

/** Where a recorded reset was done. */
export const PASSWORD_RESET_SOURCE_LABELS = Object.freeze({
  password_resets: 'Password Reset Management',
  staff: 'Staff profile',
  guardian: 'Guardian profile',
  student: 'Student profile',
});

/** Status of one reset: worked out from completedAt / supersededAt on the row. */
export const PASSWORD_RESET_STATUSES = Object.freeze(['pending', 'completed', 'superseded']);
export const PASSWORD_RESET_STATUS_LABELS = Object.freeze({
  pending: 'Waiting for user',
  completed: 'Password changed',
  superseded: 'Replaced by a later reset',
});
export const PASSWORD_RESET_STATUS_TONES = Object.freeze({ pending: 'accent', completed: 'success', superseded: 'neutral' });

export const passwordResetStatusOf = (r) => (r.completedAt ? 'completed' : r.supersededAt ? 'superseded' : 'pending');

const blank = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const page = z.coerce.number().int().min(1).max(10000).catch(1).default(1);

/** GET /password-resets/users?q=&role=&page= : name, surname, username, email, admission number or staff number. */
export const passwordResetSearchSchema = z.object({
  q: z.preprocess(blank, z.string().trim().min(2, 'Type at least 2 characters').max(100)),
  role: z.preprocess(blank, z.enum(Object.values(ROLES)).optional()),
  page,
});

/**
 * POST /password-resets/users/:id/reset. `generate` = the API makes a random
 * temporary password and returns it once; `set` = the admin types one and
 * confirms it. Either way the user must choose their own at next sign-in.
 */
export const passwordResetSchema = z
  .object({
    mode: z.enum(PASSWORD_RESET_MODES, { error: 'Choose how to reset the password' }),
    password: z.string().max(200).optional(),
    confirmPassword: z.string().max(200).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.mode !== 'set') return;
    if (!d.password || d.password.length < PASSWORD_MIN_LENGTH) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters` });
    } else if (d.password !== d.confirmPassword) {
      ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'The passwords do not match' });
    }
  })
  .transform((d) => (d.mode === 'set' ? { mode: 'set', password: d.password } : { mode: 'generate' }));

/** GET /password-resets/history?q=&status=&page= */
export const passwordResetHistorySchema = z.object({
  q: z.preprocess(blank, z.string().trim().max(100).optional()),
  status: z.preprocess(blank, z.enum(PASSWORD_RESET_STATUSES).optional()),
  page,
});

export const PASSWORD_RESET_PAGE_SIZE = 20;
