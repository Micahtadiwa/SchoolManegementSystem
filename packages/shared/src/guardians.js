// Parents & Guardians module: permissions, values and validation shared by the
// API, the web app and (later) the React Native app.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { blankToNull, idField, optionalEmail, optionalText, requiredText } from './fields.js';
import { staffAccountLinkSchema, staffPasswordResetSchema } from './staff.js';
import { PASSWORD_MIN_LENGTH, USERNAME_PATTERN } from './schemas.js';

const { ADMIN, BURSAR, TEACHER } = ROLES;

// ---------------------------------------------------------------------------
// Permissions (the API enforces them; the web app only hides what can't be used)
// ---------------------------------------------------------------------------

/** May open the module: list, profiles and contacts. */
export const GUARDIAN_VIEW_ROLES = Object.freeze([ADMIN, BURSAR, TEACHER]);
/** May add, edit and delete guardians, link them to students and manage parent accounts. */
export const GUARDIAN_MANAGE_ROLES = Object.freeze([ADMIN]);
export const canManageGuardians = (role) => GUARDIAN_MANAGE_ROLES.includes(role);

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

export const GUARDIAN_TITLES = Object.freeze(['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Prof', 'Rev', 'Pastor']);
/** At most this many students can be linked in one request. */
export const GUARDIAN_LINK_MAX = 20;

/** Account filter on the list: everyone, with a parent account, without one. */
export const GUARDIAN_ACCOUNT_FILTERS = Object.freeze(['all', 'with', 'without']);
export const GUARDIAN_ACCOUNT_FILTER_LABELS = Object.freeze({ all: 'All guardians', with: 'With accounts', without: 'Without accounts' });
export const GUARDIAN_SORTS = Object.freeze(['name', 'recent', 'children']);

export const guardianFullName = (g) => (g ? [g.firstName, g.lastName].filter(Boolean).join(' ') : '');
export const guardianDisplayName = (g) => (g ? [g.title, g.firstName, g.lastName].filter(Boolean).join(' ') : '');

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

/** POST /guardians and PUT /guardians/:id. No account is needed to save a guardian. */
export const guardianSchema = z.object({
  title: optionalText(20),
  firstName: requiredText('First name', 100),
  lastName: requiredText('Surname', 100),
  phone: requiredText('Phone number', 50).refine((v) => /^[+\d][\d\s()-]{5,}$/.test(v), 'Enter a valid phone number'),
  altPhone: optionalText(50).refine((v) => v == null || /^[+\d][\d\s()-]{5,}$/.test(v), 'Enter a valid phone number'),
  email: optionalEmail,
  nationalId: optionalText(50).transform((v) => (v ? v.toUpperCase() : v)),
  occupation: optionalText(100),
  address: optionalText(500),
});

/** POST /guardians: with an email, a parent account is made automatically unless createAccount is false. */
export const guardianCreateSchema = guardianSchema.extend({ createAccount: z.boolean().default(true) });

/** GET /guardians query string. */
export const guardianListQuerySchema = z.object({
  /** Name, phone, email or national ID (several words narrow the search). */
  q: z.preprocess(blankToNull, z.string().trim().max(100).nullable()).optional().default(null),
  account: z.enum(GUARDIAN_ACCOUNT_FILTERS).catch('all').default('all'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(GUARDIAN_SORTS).catch('name').default('name'),
});

const relationshipField = requiredText('Relationship', 30);

/**
 * POST /guardians/:id/students: link the guardian to one or more students of
 * the school. `isPrimary` makes them that student's primary contact (the
 * previous one stays linked as an ordinary guardian). A student's first
 * guardian is always the primary contact.
 */
export const guardianLinkSchema = z.object({
  students: z
    .array(
      z.object({
        studentId: idField,
        relationship: relationshipField,
        isPrimary: z.boolean().default(false),
        isEmergencyContact: z.boolean().default(false),
      }),
    )
    .min(1, 'Choose at least one student')
    .max(GUARDIAN_LINK_MAX, `Link at most ${GUARDIAN_LINK_MAX} students at a time`)
    .refine((rows) => new Set(rows.map((r) => r.studentId)).size === rows.length, 'The same student is chosen twice'),
});

/** PATCH /guardians/:id/students/:studentId */
export const guardianLinkUpdateSchema = z.object({
  relationship: relationshipField.optional(),
  /** true: becomes the primary contact. false: only allowed if another guardian takes over. */
  isPrimary: z.boolean().optional(),
  isEmergencyContact: z.boolean().optional(),
});

// ---- Parent sign-in accounts (role parent, never billed) ----

const usernameField = z.preprocess(
  blankToNull,
  z.string().trim().toLowerCase().regex(USERNAME_PATTERN, 'Username must be 3–30 characters: letters, numbers, dot, underscore or hyphen').nullable(),
).optional().default(null);

/**
 * POST /guardians/:id/account: a parent account for the guardian. Leave
 * `password` empty and the API makes a temporary one (returned once). The
 * parent must choose their own password at first sign-in either way.
 */
export const parentAccountCreateSchema = z.object({
  email: z.string({ error: 'Email is required' }).trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' })),
  username: usernameField,
  password: z.preprocess(
    blankToNull,
    z.string().min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`).max(200).nullable(),
  ).optional().default(null),
});

/** PATCH /guardians/:id/account */
export const parentAccountUpdateSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' })).optional(),
  username: usernameField.optional(),
  isActive: z.boolean().optional(),
});

/** POST /guardians/:id/account/reset-password (same rules as staff). */
export const parentPasswordResetSchema = staffPasswordResetSchema;
/** POST /guardians/:id/account/link: an existing parent account not linked to a guardian. */
export const parentAccountLinkSchema = staffAccountLinkSchema;
