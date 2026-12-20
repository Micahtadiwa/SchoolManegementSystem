// Teachers & Staff module: constants, permissions and validation shared by the
// API, the web app and (later) the React Native app.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { PASSWORD_MIN_LENGTH, USERNAME_PATTERN, dataUrlBytes } from './schemas.js';
import { blankToNull, idField, isoDate, isoToday, optionalEmail, optionalIsoDate, optionalText, requiredText } from './fields.js';
import { STUDENT_DOCUMENT_MAX_BYTES, STUDENT_DOCUMENT_MIME_TYPES, academicYearField, placementSchema } from './students.js';
import { SCHOOL_PHASES } from './tenancy.js';

const { ADMIN, BURSAR, TEACHER } = ROLES;

// ---------------------------------------------------------------------------
// Permissions (the API enforces them; the web app only hides what can't be used)
// ---------------------------------------------------------------------------

/**
 * Staff records hold private personal and employment details, so only school
 * admins open the module. Teachers and bursars never see other employees' records.
 */
export const STAFF_MANAGE_ROLES = Object.freeze([ADMIN]);
export const canManageStaff = (role) => STAFF_MANAGE_ROLES.includes(role);

/**
 * System roles a staff member's sign-in account may have. Which ones the form
 * offers depends on the employee type (STAFF_ROLES_BY_TYPE in roles.js); the
 * job title never grants access by itself.
 */
export const STAFF_ACCOUNT_ROLES = Object.freeze(['teacher', 'hod', 'admin', 'principal', 'deputy_principal', 'clerk', 'bursar']);

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

/** Postgres enum StaffType. */
export const STAFF_TYPES = Object.freeze(['teaching', 'non_teaching']);
export const STAFF_TYPE_LABELS = Object.freeze({ teaching: 'Teaching', non_teaching: 'Support staff' });

/** Postgres enum StaffStatus. */
export const STAFF_STATUSES = Object.freeze(['active', 'on_leave', 'suspended', 'left']);
export const STAFF_STATUS_LABELS = Object.freeze({ active: 'Active', on_leave: 'On leave', suspended: 'Suspended', left: 'Left' });
/** Statuses that can be set when registering or editing; "left" comes from archiving. */
export const EDITABLE_STAFF_STATUSES = Object.freeze(['active', 'on_leave', 'suspended']);
/** Counted as "inactive employees": still employed but not working now. */
export const INACTIVE_STAFF_STATUSES = Object.freeze(['on_leave', 'suspended']);

/** Postgres enum EmploymentType. */
export const EMPLOYMENT_TYPES = Object.freeze(['permanent', 'contract', 'temporary', 'part_time']);
export const EMPLOYMENT_TYPE_LABELS = Object.freeze({
  permanent: 'Permanent',
  contract: 'Contract',
  temporary: 'Temporary',
  part_time: 'Part-time',
});

/** Why an employee left (archiving). */
export const STAFF_LEAVE_REASONS = Object.freeze([
  'Resigned', 'Retired', 'Contract ended', 'Dismissed', 'Transferred', 'Deceased', 'Other',
]);

/** Postgres enum DepartmentKind. */
export const DEPARTMENT_KINDS = Object.freeze(['academic', 'support']);
export const DEPARTMENT_KIND_LABELS = Object.freeze({ academic: 'Academic', support: 'Support' });

/** Offered once to a school with no departments ("Add suggested departments"). */
export const SUGGESTED_DEPARTMENTS = Object.freeze([
  { name: 'Administration', kind: 'support' },
  { name: 'Finance', kind: 'support' },
  { name: 'Human Resources', kind: 'support' },
  { name: 'ICT', kind: 'support' },
  { name: 'Library', kind: 'support' },
  { name: 'Security', kind: 'support' },
  { name: 'Maintenance', kind: 'support' },
  { name: 'General Services', kind: 'support' },
  { name: 'Infant & Junior School', kind: 'academic' },
  { name: 'Languages', kind: 'academic' },
  { name: 'Mathematics', kind: 'academic' },
  { name: 'Sciences', kind: 'academic' },
  { name: 'Humanities', kind: 'academic' },
  { name: 'Commercials', kind: 'academic' },
  { name: 'Practical Subjects', kind: 'academic' },
]);

export const STAFF_DOCUMENT_TYPES = Object.freeze([
  { key: 'cv', label: 'CV' },
  { key: 'qualification', label: 'Qualification certificate' },
  { key: 'contract', label: 'Employment contract' },
  { key: 'id_document', label: 'ID document' },
  { key: 'police_clearance', label: 'Police clearance' },
  { key: 'medical', label: 'Medical certificate' },
  { key: 'other', label: 'Other' },
]);
export const STAFF_DOCUMENT_TYPE_KEYS = Object.freeze(STAFF_DOCUMENT_TYPES.map((d) => d.key));
export const STAFF_DOCUMENT_MAX_BYTES = STUDENT_DOCUMENT_MAX_BYTES;
export const STAFF_DOCUMENT_MIME_TYPES = STUDENT_DOCUMENT_MIME_TYPES;
export const STAFF_PHOTO = Object.freeze({ maxPx: 480, maxBytes: 200 * 1024 });

/** Staff numbers the API gives when none is typed: {CODE}, {YEAR} (employment year), {SEQ:n}. */
export const DEFAULT_STAFF_NUMBER_FORMAT = '{CODE}-STF-{SEQ:4}';

export const STAFF_TITLES = Object.freeze(['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Prof', 'Rev', 'Sr']);
export const EMERGENCY_RELATIONSHIPS = Object.freeze(['Spouse', 'Parent', 'Brother', 'Sister', 'Son', 'Daughter', 'Relative', 'Friend', 'Other']);

/** Subjects offered for a quick start; the Classes & Subjects module will manage the list later. */
export const SUGGESTED_SUBJECTS = Object.freeze([
  { name: 'English', code: 'ENG', phase: null },
  { name: 'Mathematics', code: 'MATH', phase: null },
  { name: 'Shona', code: 'SHO', phase: null },
  { name: 'Ndebele', code: 'NDE', phase: null },
  { name: 'Agriculture', code: 'AGR', phase: null },
  { name: 'Physical Education', code: 'PE', phase: null },
  { name: 'Science & Technology', code: 'SCT', phase: 'primary' },
  { name: 'Social Science', code: 'SOC', phase: 'primary' },
  { name: 'Visual & Performing Arts', code: 'VPA', phase: 'primary' },
  { name: 'Combined Science', code: 'CSC', phase: 'secondary' },
  { name: 'Biology', code: 'BIO', phase: 'secondary' },
  { name: 'Chemistry', code: 'CHE', phase: 'secondary' },
  { name: 'Physics', code: 'PHY', phase: 'secondary' },
  { name: 'Geography', code: 'GEO', phase: 'secondary' },
  { name: 'History', code: 'HIS', phase: 'secondary' },
  { name: 'Heritage Studies', code: 'HER', phase: 'secondary' },
  { name: 'Literature in English', code: 'LIT', phase: 'secondary' },
  { name: 'Accounting', code: 'ACC', phase: 'secondary' },
  { name: 'Commerce', code: 'COM', phase: 'secondary' },
  { name: 'Business Studies', code: 'BUS', phase: 'secondary' },
  { name: 'Computer Science', code: 'CS', phase: 'secondary' },
  { name: 'Food & Nutrition', code: 'FN', phase: 'secondary' },
  { name: 'Religious Studies', code: 'RS', phase: 'secondary' },
]);
/** A subject is taught in one section, or in all of them (phase null, shown as 'both'). */
export const SUBJECT_PHASES = SCHOOL_PHASES;
export const SUBJECT_PHASE_LABELS = Object.freeze({ ecd: 'ECD', primary: 'Primary', secondary: 'Secondary', both: 'All sections' });

export function staffFullName(s) {
  return [s?.firstName, s?.middleName, s?.lastName].filter(Boolean).join(' ');
}

/** True when a contract ends within `days` days (and hasn't ended yet). */
export function contractEndsSoon(contractEnd, days = 60, today = isoToday()) {
  if (!contractEnd) return false;
  const end = Date.parse(`${contractEnd}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  return end >= now && end - now <= days * 86400000;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const PHOTO_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const photoField = z
  .string()
  .max(Math.ceil((STAFF_PHOTO.maxBytes * 4) / 3) + 40, `The photo is too large (max ${STAFF_PHOTO.maxBytes / 1024} KB)`)
  .regex(PHOTO_DATA_URL, 'The photo must be a PNG, JPEG or WebP image')
  .refine((v) => dataUrlBytes(v) <= STAFF_PHOTO.maxBytes, `The photo is too large (max ${STAFF_PHOTO.maxBytes / 1024} KB)`)
  .nullable()
  .optional();

const staffShape = {
  /** Leave empty to have the API number the employee ({CODE}-STF-0001). */
  staffNumber: optionalText(30),
  title: optionalText(20),
  firstName: requiredText('First name', 100),
  middleName: optionalText(100),
  lastName: requiredText('Surname', 100),
  gender: z.enum(['male', 'female'], { error: 'Choose a gender' }),
  dateOfBirth: optionalIsoDate('Date of birth').refine((v) => !v || (v <= isoToday() && v >= '1900-01-01'), 'Enter a date of birth in the past'),
  nationalId: optionalText(50),
  phone: requiredText('Phone number', 50),
  altPhone: optionalText(50),
  email: optionalEmail,
  address: optionalText(500),
  emergencyContactName: optionalText(150),
  emergencyContactRelationship: optionalText(30),
  emergencyContactPhone: optionalText(50),

  staffType: z.enum(STAFF_TYPES, { error: 'Choose teaching or support staff' }),
  departmentId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  jobTitle: requiredText('Job title', 100),
  qualifications: optionalText(500),
  employmentDate: isoDate('Employment date'),
  employmentType: z.enum(EMPLOYMENT_TYPES, { error: 'Choose the employment type' }).default('permanent'),
  contractStart: optionalIsoDate('Contract start date'),
  contractEnd: optionalIsoDate('Contract end date'),
  status: z.enum(EDITABLE_STAFF_STATUSES, { error: 'Choose a status' }).default('active'),
  photo: photoField,
};

function checkStaff(v, ctx) {
  if (v.contractStart && v.contractEnd && v.contractEnd < v.contractStart) {
    ctx.addIssue({ code: 'custom', path: ['contractEnd'], message: 'The contract must end after it starts' });
  }
  if (v.employmentType === 'contract' && !v.contractEnd) {
    ctx.addIssue({ code: 'custom', path: ['contractEnd'], message: 'Enter when the contract ends' });
  }
  if (v.emergencyContactName && !v.emergencyContactPhone) {
    ctx.addIssue({ code: 'custom', path: ['emergencyContactPhone'], message: "Enter the emergency contact's phone number" });
  }
}

/** POST /staff. photo: data URL. */
/**
 * Sign-in account made automatically with the record (needs the staff email):
 * a system role, or 'none'. Left out: teaching staff get a Teacher account,
 * non-teaching staff none (the web form asks for a role). accountActive:
 * whether the new account may sign in straight away (default yes).
 */
export const STAFF_SYSTEM_ACCESS = Object.freeze([...STAFF_ACCOUNT_ROLES, 'none']);
export const staffCreateSchema = z
  .object({
    ...staffShape,
    systemAccess: z.enum(STAFF_SYSTEM_ACCESS, { error: 'Choose the system role' }).optional(),
    accountActive: z.boolean().optional().default(true),
  })
  .superRefine(checkStaff);
/** The role a new staff member's automatic account gets, or null for none. */
export const staffSystemRole = (data) => {
  const access = data.systemAccess ?? (data.staffType === 'teaching' ? 'teacher' : 'none');
  return access === 'none' ? null : access;
};

/** PUT /staff/:id. photo: data URL replaces, null removes, left out keeps. */
export const staffUpdateSchema = z
  .object({ ...staffShape, staffNumber: requiredText('Staff number', 30) })
  .superRefine(checkStaff);

/** POST /staff/:id/archive: the employee has left. */
export const staffArchiveSchema = z.object({
  reason: z.enum(STAFF_LEAVE_REASONS, { error: 'Choose why the employee left' }),
  leftOn: isoDate('Leaving date').optional(),
  notes: optionalText(400),
});

const DOCUMENT_DATA_URL = /^data:(application\/pdf|image\/jpeg|image\/png);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_DOC_MB = STAFF_DOCUMENT_MAX_BYTES / 1024 / 1024;

/** POST /staff/:id/documents */
export const staffDocumentSchema = z.object({
  type: z.enum(STAFF_DOCUMENT_TYPE_KEYS, { error: 'Choose a document type' }),
  title: requiredText('Title', 150),
  fileName: requiredText('File name', 255),
  file: z
    .string({ error: 'Choose a file' })
    .max(Math.ceil((STAFF_DOCUMENT_MAX_BYTES * 4) / 3) + 60, `The file is too large (max ${MAX_DOC_MB} MB)`)
    .regex(DOCUMENT_DATA_URL, 'The file must be a PDF, JPEG or PNG')
    .refine((v) => dataUrlBytes(v) <= STAFF_DOCUMENT_MAX_BYTES, `The file is too large (max ${MAX_DOC_MB} MB)`),
});

export const STAFF_SORTS = Object.freeze(['name', 'staffNumber', 'recent']);

/** GET /staff query string. */
export const staffListQuerySchema = z.object({
  q: z.preprocess(blankToNull, z.string().trim().max(100).nullable()).optional().default(null),
  staffType: z.preprocess(blankToNull, z.enum(STAFF_TYPES).nullable()).optional().default(null),
  status: z.preprocess(blankToNull, z.enum(STAFF_STATUSES).nullable()).optional().default(null),
  employmentType: z.preprocess(blankToNull, z.enum(EMPLOYMENT_TYPES).nullable()).optional().default(null),
  /** A department id, or "none" for staff with no department. */
  departmentId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  /** 'false' (default) = current staff, 'true' = former staff only, 'all'. */
  archived: z.enum(['false', 'true', 'all']).default('false'),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(STAFF_SORTS).default('name'),
});

// ---- Departments ----

/** POST /staff/departments and PUT /staff/departments/:id */
export const departmentSchema = z.object({
  name: requiredText('Department name', 100),
  kind: z.enum(DEPARTMENT_KINDS, { error: 'Choose academic or support' }).default('support'),
  description: optionalText(300),
  headId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  isActive: z.boolean().default(true),
});

// ---- Subjects (used by Classes & Subjects and the Staff subject card) ----

export const subjectSchema = z.object({
  name: requiredText('Subject name', 100),
  code: requiredText('Code', 20)
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9-]+$/, 'Use letters, numbers and hyphens only')),
  /** null = taught in both primary and secondary. */
  phase: z.preprocess((v) => (v === '' || v === 'both' ? null : v), z.enum(SUBJECT_PHASES).nullable()).optional().default(null),
  isActive: z.boolean().default(true),
});

// ---- Teaching assignments ----

/** POST /staff/:id/assignments: teach one or more subjects in one class. */
export const teachingAssignmentSchema = placementSchema.extend({
  subjectIds: z.array(idField).min(1, 'Choose at least one subject').max(30),
  /** Take the subject over from another teacher who teaches it in that class. */
  replace: z.boolean().default(false),
});

/** POST /staff/:id/class-teacher: make the teacher the class teacher of a class. */
export const classTeacherSchema = placementSchema.extend({
  replace: z.boolean().default(false),
});

export const assignmentQuerySchema = z.object({
  academicYear: z.preprocess(blankToNull, academicYearField.nullable()).optional().default(null),
});

// ---- Sign-in accounts ----

const accountPassword = z.preprocess(
  blankToNull,
  z.string().min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`).max(200).nullable(),
).optional().default(null);
const usernameField = z.preprocess(
  blankToNull,
  z.string().trim().toLowerCase().regex(USERNAME_PATTERN, 'Username must be 3–30 characters: letters, numbers, dot, underscore or hyphen').nullable(),
).optional().default(null);

/**
 * POST /staff/:id/account: a new sign-in account for the employee.
 * Leave `password` empty and the API makes a temporary one (returned once).
 * Either way the employee must choose their own password at first sign-in.
 */
export const staffAccountCreateSchema = z.object({
  email: z.string({ error: 'Email is required' }).trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' })),
  username: usernameField,
  role: z.enum(STAFF_ACCOUNT_ROLES, { error: 'Choose a system role' }),
  password: accountPassword,
});

/** PATCH /staff/:id/account */
export const staffAccountUpdateSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' })).optional(),
  username: usernameField.optional(),
  role: z.enum(STAFF_ACCOUNT_ROLES, { error: 'Choose a system role' }).optional(),
  isActive: z.boolean().optional(),
});

/** POST /staff/:id/account/reset-password. Empty password = make a temporary one. */
export const staffPasswordResetSchema = z.object({ password: accountPassword });

/** POST /staff/:id/account/link: link an existing sign-in account (e.g. the school's first admin). */
export const staffAccountLinkSchema = z.object({ userId: idField });
