// Students module: constants, permissions and validation shared by the API,
// the web app and (later) the React Native app.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { PASSWORD_MIN_LENGTH, USERNAME_PATTERN, dataUrlBytes } from './schemas.js';
import { blankToNull, isoDate, isoToday, optionalEmail, optionalText, requiredText } from './fields.js';

const { ADMIN, BURSAR, TEACHER } = ROLES;

// ---------------------------------------------------------------------------
// Permissions (the API enforces them; the web app only hides what can't be used)
// ---------------------------------------------------------------------------

/** May open the Students module: list, profiles, guardians' contacts. */
export const STUDENT_VIEW_ROLES = Object.freeze([ADMIN, BURSAR, TEACHER]);
/** May register, edit, transfer and archive students. */
export const STUDENT_MANAGE_ROLES = Object.freeze([ADMIN]);
/** May see and change medical information. */
export const STUDENT_MEDICAL_ROLES = Object.freeze([ADMIN, TEACHER]);
/** May see, upload and delete student documents. */
export const STUDENT_DOCUMENT_ROLES = Object.freeze([ADMIN]);

export const canManageStudents = (role) => STUDENT_MANAGE_ROLES.includes(role);
export const canSeeStudentMedical = (role) => STUDENT_MEDICAL_ROLES.includes(role);
export const canSeeStudentDocuments = (role) => STUDENT_DOCUMENT_ROLES.includes(role);

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

export const GENDERS = Object.freeze(['male', 'female']);
export const GENDER_LABELS = Object.freeze({ male: 'Male', female: 'Female' });

/** Postgres enum StudentStatus. */
export const STUDENT_STATUSES = Object.freeze(['active', 'suspended', 'graduated', 'transferred', 'left', 'withdrawn']);
export const STUDENT_STATUS_LABELS = Object.freeze({
  active: 'Active',
  suspended: 'Suspended',
  graduated: 'Graduated',
  transferred: 'Transferred out',
  left: 'Left',
  withdrawn: 'Withdrawn',
});
/** Statuses a student can be given when registered or edited (the rest come from archiving). */
export const EDITABLE_STUDENT_STATUSES = Object.freeze(['active', 'suspended']);
/** Why a student is archived. */
export const ARCHIVE_STATUSES = Object.freeze(['withdrawn', 'transferred', 'graduated', 'left']);
/** Counted as "withdrawn" on the Students dashboard. */
export const WITHDRAWN_STATUSES = Object.freeze(['withdrawn', 'transferred', 'left']);

/** A guardian's relationship to a student (stored as text, so older values stay valid). */
export const GUARDIAN_RELATIONSHIPS = Object.freeze([
  'Mother', 'Father', 'Grandparent', 'Uncle', 'Aunt', 'Brother', 'Sister', 'Legal Guardian', 'Other',
]);

export const STUDENT_DOCUMENT_TYPES = Object.freeze([
  { key: 'birth_certificate', label: 'Birth certificate' },
  { key: 'previous_report', label: 'Previous school report' },
  { key: 'transfer_letter', label: 'Transfer letter' },
  { key: 'medical_record', label: 'Medical record' },
  { key: 'id_document', label: 'ID document' },
  { key: 'other', label: 'Other' },
]);
export const STUDENT_DOCUMENT_TYPE_KEYS = Object.freeze(STUDENT_DOCUMENT_TYPES.map((d) => d.key));

/** Photos are shrunk to this in the browser before upload; the API checks the size. */
export const STUDENT_PHOTO = Object.freeze({ maxPx: 480, maxBytes: 200 * 1024 });
export const STUDENT_DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;
export const STUDENT_DOCUMENT_MIME_TYPES = Object.freeze(['application/pdf', 'image/jpeg', 'image/png']);

/** Common streams offered in the forms; any label up to 30 characters is allowed. */
export const COMMON_STREAMS = Object.freeze(['A', 'B', 'C', 'D', 'E']);

/**
 * "Form 1" + "A" -> "Form 1A"; "Grade 3" + "Blue" -> "Grade 3 Blue"; no stream -> "Form 1".
 * A level ending in a letter keeps a space: "ECD A" + "B" -> "ECD A B".
 */
export function formatClassName(levelName, stream) {
  const s = (stream ?? '').trim();
  if (!s) return levelName;
  return s.length <= 2 && /\d$/.test(levelName) ? `${levelName}${s}` : `${levelName} ${s}`;
}

export function studentFullName(s) {
  return [s?.firstName, s?.middleName, s?.lastName].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const emailField = optionalEmail;
const todayIso = isoToday;

/** "2027" or "2027/28" or "2027-2028". */
export const ACADEMIC_YEAR_PATTERN = /^\d{4}(\s*[-/]\s*\d{2,4})?$/;
export const academicYearField = z
  .string({ error: 'Choose the academic year' })
  .trim()
  .regex(ACADEMIC_YEAR_PATTERN, 'Use a year like 2027 or 2027/28')
  .max(50);

const streamField = z
  .preprocess(blankToNull, z.string().trim().max(30, 'Stream must be at most 30 characters').nullable())
  .transform((v) => (v && v.length <= 2 ? v.toUpperCase() : v))
  .optional()
  .default(null);

/** Where a student is placed: academic year + class level (Grade 1 … Form 6) + stream. */
export const placementSchema = z.object({
  academicYear: academicYearField,
  levelId: z.coerce.number({ error: 'Choose a class' }).int().min(1, 'Choose a class'),
  stream: streamField,
});

export const guardianInputSchema = z.object({
  /** An existing guardian of this school (e.g. a sibling's parent); their details are updated too. */
  id: z.string().trim().min(1).max(30).optional(),
  firstName: requiredText('First name', 100),
  lastName: requiredText('Surname', 100),
  relationship: requiredText('Relationship', 30),
  phone: requiredText('Phone number', 50),
  altPhone: optionalText(50),
  email: emailField,
  address: optionalText(500),
  occupation: optionalText(100),
  isPrimary: z.boolean().default(false),
  isEmergencyContact: z.boolean().default(false),
  /** New guardians with an email get a parent account automatically unless this is false. */
  createAccount: z.boolean().default(true),
});

export const studentMedicalSchema = z.object({
  medicalConditions: optionalText(1000),
  allergies: optionalText(500),
  medication: optionalText(500),
  medicalNotes: optionalText(1000),
});
export const STUDENT_MEDICAL_FIELDS = Object.freeze(['medicalConditions', 'allergies', 'medication', 'medicalNotes']);

const PHOTO_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const photoField = z
  .string()
  .max(Math.ceil((STUDENT_PHOTO.maxBytes * 4) / 3) + 40, `The photo is too large (max ${STUDENT_PHOTO.maxBytes / 1024} KB)`)
  .regex(PHOTO_DATA_URL, 'The photo must be a PNG, JPEG or WebP image')
  .refine((v) => dataUrlBytes(v) <= STUDENT_PHOTO.maxBytes, `The photo is too large (max ${STUDENT_PHOTO.maxBytes / 1024} KB)`)
  .nullable()
  .optional();

const personalShape = {
  firstName: requiredText('First name', 100),
  middleName: optionalText(100),
  lastName: requiredText('Surname', 100),
  gender: z.enum(GENDERS, { error: 'Choose a gender' }),
  dateOfBirth: isoDate('Date of birth').refine((v) => v <= todayIso() && v >= '1900-01-01', 'Enter a date of birth in the past'),
  nationality: optionalText(60),
  nationalId: optionalText(50),
  birthCertNumber: optionalText(50),
  address: optionalText(500),
};

const admissionShape = {
  /** Leave empty to have the API number the student (Settings → Registration → admission number format). */
  admissionNumber: optionalText(30),
  admissionDate: isoDate('Admission date'),
  previousSchool: optionalText(150),
  status: z.enum(EDITABLE_STUDENT_STATUSES, { error: 'Choose active or suspended' }).default('active'),
};

const guardiansField = z
  .array(guardianInputSchema)
  .min(1, 'Add at least one parent or guardian')
  .max(6, 'At most 6 parents or guardians')
  .refine((g) => g.filter((x) => x.isPrimary).length <= 1, 'Only one guardian can be the main contact')
  .refine((g) => new Set(g.map((x) => x.id).filter(Boolean)).size === g.filter((x) => x.id).length, 'The same guardian is listed twice');

/**
 * POST /students. Medical fields are ignored for roles that may not set them
 * (see STUDENT_MEDICAL_ROLES). photo: data URL.
 */
export const studentCreateSchema = z.object({
  ...personalShape,
  ...admissionShape,
  /** The student's own sign-in email: with one, their account is made automatically. */
  accountEmail: optionalEmail,
  ...studentMedicalSchema.shape,
  placement: placementSchema,
  guardians: guardiansField,
  photo: photoField,
});

/**
 * PUT /students/:id. The class is changed with a transfer, not here.
 * photo: data URL replaces, null removes, left out keeps.
 */
export const studentUpdateSchema = z.object({
  ...personalShape,
  ...admissionShape,
  admissionNumber: requiredText('Admission number', 30),
  ...studentMedicalSchema.shape,
  guardians: guardiansField,
  photo: photoField,
});

/** POST /students/:id/transfer: a new class (this year or another). */
export const studentTransferSchema = placementSchema.extend({
  reason: optionalText(300),
  effectiveDate: isoDate('Effective date').optional(),
});

/** POST /students/:id/archive */
export const studentArchiveSchema = z.object({
  status: z.enum(ARCHIVE_STATUSES, { error: 'Choose why the student is leaving' }),
  reason: optionalText(500),
});

const DOCUMENT_DATA_URL = /^data:(application\/pdf|image\/jpeg|image\/png);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_DOC_MB = STUDENT_DOCUMENT_MAX_BYTES / 1024 / 1024;

/** POST /students/:id/documents */
export const studentDocumentSchema = z.object({
  type: z.enum(STUDENT_DOCUMENT_TYPE_KEYS, { error: 'Choose a document type' }),
  title: requiredText('Title', 150),
  fileName: requiredText('File name', 255),
  file: z
    .string({ error: 'Choose a file' })
    .max(Math.ceil((STUDENT_DOCUMENT_MAX_BYTES * 4) / 3) + 60, `The file is too large (max ${MAX_DOC_MB} MB)`)
    .regex(DOCUMENT_DATA_URL, 'The file must be a PDF, JPEG or PNG')
    .refine((v) => dataUrlBytes(v) <= STUDENT_DOCUMENT_MAX_BYTES, `The file is too large (max ${MAX_DOC_MB} MB)`),
});

export const STUDENT_SORTS = Object.freeze(['name', 'admissionNumber', 'recent']);

/** GET /students query string. */
export const studentListQuerySchema = z.object({
  q: z.preprocess(blankToNull, z.string().trim().max(100).nullable()).optional().default(null),
  status: z.preprocess(blankToNull, z.enum(STUDENT_STATUSES).nullable()).optional().default(null),
  gender: z.preprocess(blankToNull, z.enum(GENDERS).nullable()).optional().default(null),
  levelId: z.preprocess(blankToNull, z.coerce.number().int().min(1).nullable()).optional().default(null),
  stream: z.preprocess(blankToNull, z.string().trim().max(30).nullable()).optional().default(null),
  /** Class filters (level, stream) apply to this year's class; default the current year. */
  academicYear: z.preprocess(blankToNull, academicYearField.nullable()).optional().default(null),
  /** 'false' (default) = current students, 'true' = archived only, 'all'. */
  archived: z.enum(['false', 'true', 'all']).default('false'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(STUDENT_SORTS).default('name'),
});

// ---------------------------------------------------------------------------
// Student sign-in accounts (role student; admins only). Students are billed
// like other users (only parents are free).
// ---------------------------------------------------------------------------

/** May create, edit, switch off and reset students' sign-in accounts. */
export const STUDENT_ACCOUNT_ROLES = Object.freeze([ADMIN]);
export const canManageStudentAccounts = (role) => STUDENT_ACCOUNT_ROLES.includes(role);

const studentUsernameField = z.preprocess(
  blankToNull,
  z.string().trim().toLowerCase().regex(USERNAME_PATTERN, 'Username must be 3–30 characters: letters, numbers, dot, underscore or hyphen').nullable(),
).optional().default(null);
const studentAccountPassword = z.preprocess(
  blankToNull,
  z.string().min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`).max(200).nullable(),
).optional().default(null);
const studentAccountEmail = z.string({ error: 'Email is required' }).trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' }));

/**
 * POST /students/:id/account. Leave `password` empty and the first password is
 * the student's surname in small letters (surnameToPassword); either way they
 * must choose their own at first sign-in.
 */
export const studentAccountCreateSchema = z.object({
  email: studentAccountEmail,
  username: studentUsernameField,
  password: studentAccountPassword,
});

/** PATCH /students/:id/account */
export const studentAccountUpdateSchema = z.object({
  email: studentAccountEmail.optional(),
  username: studentUsernameField.optional(),
  isActive: z.boolean().optional(),
});

/** POST /students/:id/account/reset-password. Empty = back to the surname. */
export const studentPasswordResetSchema = z.object({ password: studentAccountPassword });

/** A suggested username from the admission number ("DE01-2026-0004" → "de01-2026-0004"), or '' if it doesn't fit. */
export function suggestStudentUsername(admissionNumber) {
  const u = String(admissionNumber ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  return USERNAME_PATTERN.test(u) ? u : '';
}
