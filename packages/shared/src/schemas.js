import { z } from 'zod';
import { ALL_PLATFORM_ROLES } from './roles.js';
import { PAYMENT_METHODS, SCHOOL_CODE_PATTERN, SCHOOL_PHASES, SCHOOL_TYPES } from './tenancy.js';
import { MAX_TRIAL_MONTHS } from './billing.js';
import { teachingSettingsSchema } from './teaching.js';
import {
  BRANDING_IMAGES,
  DEFAULT_ADMISSION_FORMAT,
  DOCUMENT_TYPE_KEYS,
  INITIAL_PASSWORD_MODES,
  FONT_KEYS,
  HEX_COLOR_PATTERN,
  REGISTRATION_REQUIREMENT_KEYS,
  SCHOOL_TERMS,
  SOCIAL_NETWORKS,
  THEME_MODES,
} from './branding.js';

const emailField = z.string().trim().toLowerCase().pipe(z.email({ message: 'Enter a valid email address' }));

/** Turns '' / whitespace into null so optional text fields can be cleared. */
const blankToNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v);

const optionalText = (max) =>
  z.preprocess(blankToNull, z.string().trim().max(max).nullable()).optional().default(null);

export const PASSWORD_MIN_LENGTH = 8;

/**
 * First password of a new staff / parent account when the admin doesn't type
 * one: the surname in lower case, letters and digits only ("Van der Merwe" →
 * "vandermerwe", "O'Brien" → "obrien", "Ndlovú" → "ndlovu"). '' when nothing
 * usable is left (the API then makes a random one). The user must change it at
 * first sign-in.
 */
export function surnameToPassword(lastName) {
  return String(lastName ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Usernames: 3–30 chars, lower-case letters, digits, dot, underscore, hyphen. */
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_PATTERN, 'Username must be 3–30 characters: letters, numbers, dot, underscore or hyphen');

/** School sign-in code, e.g. "hi01" (see schoolCodePrefix). */
export const schoolCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(SCHOOL_CODE_PATTERN, 'School code must be 3–30 characters: letters, numbers and dashes (not at the ends)');

const passwordField = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(200);

/**
 * School user sign-in. `schoolCode` says which school; `username` may be a
 * username or an email address within that school.
 */
export const loginSchema = z.object({
  schoolCode: z.string().trim().toLowerCase().min(1, 'Enter your school code').max(30),
  /** Email address (or username, for accounts that have one). */
  username: z.string().trim().toLowerCase().min(1, 'Enter your email address').max(254),
  password: z.string().min(1, 'Enter your password').max(200),
});

/** Platform administrator sign-in (separate from school sign-in). */
export const platformLoginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Enter your email').max(254),
  password: z.string().min(1, 'Enter your password').max(200),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(200),
    newPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `New password must be at least ${PASSWORD_MIN_LENGTH} characters`)
      .max(200),
  })
  .refine((d) => d.currentPassword !== d.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different from the current password',
  });

const optionalHttpUrl = z
  .preprocess(
    blankToNull,
    z
      .string()
      .trim()
      .max(2000)
      .pipe(z.url({ protocol: /^https?$/, message: 'Enter a full web address starting with https://' }))
      .nullable(),
  )
  .optional()
  .default(null);

const currencyField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code, e.g. USD');

// ---------------------------------------------------------------------------
// School settings and branding
// ---------------------------------------------------------------------------

const hexColor = z.string().trim().toLowerCase().regex(HEX_COLOR_PATTERN, 'Use a colour like #475BFF');

const neutralsSchema = z.object({
  surface: hexColor,
  sidebar: hexColor,
  header: hexColor,
  background: hexColor,
  text: hexColor,
});

export const appearanceSchema = z.object({
  preset: z.string().trim().max(30).nullable().default(null),
  primary: hexColor,
  accent: hexColor,
  theme: z.enum(THEME_MODES, { error: 'Choose light, dark or system' }),
  font: z.enum(FONT_KEYS, { error: 'Choose a font from the list' }),
  light: neutralsSchema,
  dark: neutralsSchema,
});

export const loginPageSchema = z.object({
  displayName: optionalText(150),
  welcomeMessage: optionalText(120),
  description: optionalText(300),
  backgroundColor: z.preprocess(blankToNull, hexColor.nullable()).optional().default(null),
  showMotto: z.boolean().default(true),
});

export const contactSchema = z.object({
  altPhone: optionalText(50),
  website: optionalHttpUrl,
  whatsapp: optionalText(30),
  social: z
    .object(Object.fromEntries(SOCIAL_NETWORKS.map((s) => [s.key, optionalHttpUrl])))
    .default({}),
});

const isoDate = z.preprocess(
  blankToNull,
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-01-15').nullable(),
).optional().default(null);

export const registrationSettingsSchema = z.object({
  studentRegistrationOpen: z.boolean().default(true),
  initialPassword: z.enum(INITIAL_PASSWORD_MODES, { error: 'Choose how first passwords are made' }).default('generated'),
  admissionNumberFormat: z
    .string()
    .trim()
    .min(1, 'Enter an admission number format')
    .max(40)
    .regex(/\{SEQ(:\d)?\}/, 'The format must include {SEQ} (the running number)')
    .refine((v) => !/\{(?!CODE\}|YEAR\}|YY\}|SEQ\}|SEQ:\d\})[^}]*\}/.test(v), 'Unknown {…} code: use {CODE}, {YEAR}, {YY}, {SEQ} or {SEQ:4}')
    .default(DEFAULT_ADMISSION_FORMAT),
  academicYear: optionalText(20),
  defaultTerm: z.enum(SCHOOL_TERMS, { error: 'Choose a term' }).default('term_1'),
  requirements: z
    .array(z.enum(REGISTRATION_REQUIREMENT_KEYS))
    .max(REGISTRATION_REQUIREMENT_KEYS.length)
    .transform((v) => [...new Set(v)])
    .default([]),
  otherRequirements: optionalText(500),
  applications: z
    .object({
      acceptOnline: z.boolean().default(false),
      opensOn: isoDate,
      closesOn: isoDate,
      instructions: optionalText(1000),
      autoAcknowledge: z.boolean().default(true),
    })
    .refine((a) => !a.opensOn || !a.closesOn || a.closesOn >= a.opensOn, {
      path: ['closesOn'],
      message: 'The closing date must be on or after the opening date',
    })
    .default({}),
});

const documentOptionsSchema = z.object({
  showLogo: z.boolean().default(true),
  showMotto: z.boolean().default(true),
  showContacts: z.boolean().default(true),
  useBrandColours: z.boolean().default(true),
  headerTitle: optionalText(100),
  footerText: optionalText(300),
});

export const documentBrandingSchema = z.object({
  signatoryName: optionalText(150),
  signatoryTitle: optionalText(100),
  types: z.object(Object.fromEntries(DOCUMENT_TYPE_KEYS.map((k) => [k, documentOptionsSchema.default({})]))).default({}),
});

/** Base64 data URL of a PNG, JPEG or WebP image (no SVG: it can carry scripts). */
const DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Bytes a base64 data URL decodes to. */
export function dataUrlBytes(dataUrl) {
  const b64 = String(dataUrl).slice(String(dataUrl).indexOf(',') + 1);
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

const imageUpload = ({ label, maxBytes }) =>
  z
    .string()
    .max(Math.ceil((maxBytes * 4) / 3) + 40, `${label} is too large (max ${Math.round(maxBytes / 1024)} KB)`)
    .regex(DATA_URL_PATTERN, `${label} must be a PNG, JPEG or WebP image`)
    .refine((v) => dataUrlBytes(v) <= maxBytes, `${label} is too large (max ${Math.round(maxBytes / 1024)} KB)`)
    .nullable()
    .optional();

/**
 * Images to change: a data URL replaces the image, null removes it, a missing
 * key leaves it as it is.
 */
export const brandingImagesSchema = z.object(Object.fromEntries(BRANDING_IMAGES.map((i) => [i.key, imageUpload(i)])));

/**
 * PUT /settings. The branding sections (appearance … images) are optional:
 * a section that is left out keeps its saved value.
 */
export const schoolSettingsSchema = z.object({
  name: z.string().trim().min(1, 'School name is required').max(150),
  motto: optionalText(200),
  description: optionalText(1000),
  registrationNumber: optionalText(50),
  address: optionalText(500),
  phone: optionalText(50),
  email: z.preprocess(blankToNull, emailField.nullable()).optional().default(null),
  logoUrl: optionalHttpUrl,
  headName: optionalText(150),
  currency: currencyField,
  appearance: appearanceSchema.optional(),
  loginPage: loginPageSchema.optional(),
  contact: contactSchema.optional(),
  registration: registrationSettingsSchema.optional(),
  /** Academic structure (teaching models); left out keeps the saved value. */
  teaching: teachingSettingsSchema.optional(),
  documents: documentBrandingSchema.optional(),
  images: brandingImagesSchema.optional(),
  /** Sections the school runs (ECD, primary, secondary); only their grades are used. */
  phases: z
    .array(z.enum(SCHOOL_PHASES, { error: 'Choose ECD, primary or secondary' }))
    .min(1, 'Choose at least one section')
    .transform((list) => SCHOOL_PHASES.filter((p) => list.includes(p)))
    .optional(),
});

/** Largest amount a Postgres integer column can hold, in cents. */
export const MAX_CENTS = 2_000_000_000;
const centsField = z.number({ error: 'Enter an amount in cents' }).int('Amount must be whole cents').max(MAX_CENTS);

// ---------------------------------------------------------------------------
// Platform: school registration, subscriptions and payments
// ---------------------------------------------------------------------------

/** Public self-registration of a new school and its first administrator. */
export const schoolRegistrationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'School name is required')
    .max(150),
  // No `code`: the API generates it from the name (see schoolCodePrefix).
  type: z.enum(SCHOOL_TYPES, { error: 'Choose public, private or mission' }),
  address: z.string().trim().min(1, 'Address is required').max(500),
  phone: z.string().trim().min(1, 'Phone is required').max(50),
  email: emailField,
  adminFirstName: z.string().trim().min(1, 'First name is required').max(100),
  adminLastName: z.string().trim().min(1, 'Last name is required').max(100),
  adminEmail: emailField,
  adminUsername: z.preprocess(blankToNull, usernameSchema.nullable()).optional().default(null),
  adminPassword: passwordField,
  /**
   * How the school starts: true = the plan's free trial (starts at approval),
   * false = pay the first month now (verified before approval).
   * Ignored (always pay) when the plan offers no trial.
   */
  startWithTrial: z.boolean({ error: 'Choose a free trial or to pay now' }).optional().default(true),
  /** Optional: defaults to the platform's standard (oldest active) plan. */
  planCode: z.preprocess(blankToNull, z.string().trim().toLowerCase().min(1).max(30).nullable()).optional().default(null),
});

/** A school telling the platform it has paid. Never activates anything by itself. */
export const subscriptionPaymentSchema = z.object({
  /** Defaults to the school's subscription that is waiting for payment. */
  subscriptionId: z.string().trim().min(1).max(30).optional(),
  amountCents: centsField.positive('Amount must be more than zero'),
  method: z.enum(PAYMENT_METHODS, { error: 'Choose a payment method' }),
  reference: z.string().trim().min(1, 'Enter the payment reference').max(100),
  paidAt: z.iso
    .date({ error: 'Enter the payment date as YYYY-MM-DD' })
    .refine((d) => d <= new Date().toISOString().slice(0, 10), 'Payment date cannot be in the future'),
  proofUrl: optionalHttpUrl,
  note: optionalText(500),
});

/**
 * A school asks for its next monthly invoice. The amount is worked out by the
 * API from the school's current billable users; the client never sends it.
 */
export const renewalSchema = z.object({
  /** Defaults to the plan of the school's latest subscription. */
  planCode: z.string().trim().toLowerCase().min(1).max(30).optional(),
});

/** Reason for rejecting / suspending. */
export const reasonSchema = z.object({
  reason: z.string().trim().min(1, 'Give a reason').max(500),
});

const trialMonthsField = z
  .number({ error: 'Enter the trial length in months' })
  .int('Whole months only')
  .min(0, 'Use 0 for no trial')
  .max(MAX_TRIAL_MONTHS, `At most ${MAX_TRIAL_MONTHS} months`);

/** Per-user pricing (see billing.js). Prices are cents per billable user per month. */
export const subscriptionPlanSchema = z.object({
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,30}$/, 'Code must be 2–30 letters, numbers or dashes'),
  name: z.string().trim().min(1, 'Name is required').max(100),
  description: optionalText(500),
  newUserPriceCents: centsField.nonnegative(),
  monthlyUserPriceCents: centsField.nonnegative(),
  trialMonths: trialMonthsField,
  currency: currencyField,
  isActive: z.boolean().optional().default(true),
});

/** Plan edits. Existing invoices keep the prices they were created with. */
export const subscriptionPlanUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.preprocess(blankToNull, z.string().trim().max(500).nullable()),
    newUserPriceCents: centsField.nonnegative(),
    monthlyUserPriceCents: centsField.nonnegative(),
    trialMonths: trialMonthsField,
    currency: currencyField,
    isActive: z.boolean(),
  })
  .partial();

export const platformAdminCreateSchema = z.object({
  email: emailField,
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  role: z.enum(ALL_PLATFORM_ROLES),
  password: passwordField,
});

export const platformAdminUpdateSchema = z
  .object({ role: z.enum(ALL_PLATFORM_ROLES), isActive: z.boolean() })
  .partial();

export const COMMON_CURRENCIES = Object.freeze([
  'USD', 'EUR', 'GBP', 'ZAR', 'ZWG', 'BWP', 'ZMW', 'MWK', 'MZN', 'NAD',
  'KES', 'UGX', 'TZS', 'RWF', 'NGN', 'GHS', 'EGP', 'INR', 'AUD', 'CAD',
]);

/** Flattens a ZodError into { formErrors: string[], fieldErrors: { field: string[] } }. */
export function flattenZodError(error) {
  return { ...z.flattenError(error), paths: zodErrorPaths(error) };
}

/** { 'appearance.primary': 'Use a colour like #475BFF', … }: the first message for each nested field. */
export function zodErrorPaths(error) {
  const out = {};
  for (const issue of error?.issues ?? []) {
    const key = issue.path.join('.');
    if (key && !(key in out)) out[key] = issue.message;
  }
  return out;
}
