// Constants for the multi-school platform. Must match the enums in
// backend/prisma/schema.prisma.

/** Who runs the school. Every school can use Grade 1–7 and Form 1–6. */
export const SCHOOL_TYPES = Object.freeze(['public', 'private', 'mission']);

export const SCHOOL_TYPE_LABELS = Object.freeze({
  public: 'Public',
  private: 'Private',
  mission: 'Mission',
});

/** Whether the school may operate right now. */
export const SCHOOL_STATUSES = Object.freeze(['pending', 'active', 'suspended', 'inactive']);

/** The platform's decision on the registration. */
export const APPROVAL_STATUSES = Object.freeze(['pending', 'approved', 'rejected']);

export const SUBSCRIPTION_STATUSES = Object.freeze(['pending_payment', 'active', 'expired', 'cancelled']);

export const PAYMENT_VERIFICATION_STATUSES = Object.freeze(['pending', 'verified', 'rejected']);

export const PAYMENT_METHODS = Object.freeze(['cash', 'bank_transfer', 'mobile_money', 'card', 'cheque', 'other']);

/**
 * Codes the API returns (with HTTP 403) when a signed-in school user's school
 * can't use the system right now. Clients should show the message, not sign out.
 */
export const SCHOOL_ACCESS_CODES = Object.freeze({
  PENDING_APPROVAL: 'SCHOOL_PENDING_APPROVAL',
  REJECTED: 'SCHOOL_REJECTED',
  SUSPENDED: 'SCHOOL_SUSPENDED',
  INACTIVE: 'SCHOOL_INACTIVE',
  NOT_ACTIVE: 'SCHOOL_NOT_ACTIVE',
  SUBSCRIPTION_EXPIRED: 'SUBSCRIPTION_EXPIRED',
});

/** School sign-in codes: 3–30 chars, lower-case letters, digits and inner dashes. */
export const SCHOOL_CODE_PATTERN = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

/*
 * New schools get a generated code: the first two letters of the school name
 * plus a two-digit number counting up per prefix, e.g. "Hillview High" -> "hi01",
 * the next "Hi…" school -> "hi02". Codes are stored lower-case; sign-in ignores
 * case, so users may type "HI01". (After 99 the number simply grows: "hi100".)
 */

/** "Hillview High" -> "hi". Letters only; padded with "x" if the name has fewer than two. */
export function schoolCodePrefix(name) {
  // Accents are dropped first, so "École" counts as "ec".
  const letters = String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  return (letters + 'xx').slice(0, 2);
}

/** ("hi", 1) -> "hi01". */
export function formatSchoolCode(prefix, number) {
  return `${prefix}${String(number).padStart(2, '0')}`;
}

/** The number part of a generated code with this prefix ("hi07" -> 7), or null. */
export function schoolCodeNumber(code, prefix) {
  const m = /^([a-z]{2})(\d{2,})$/.exec(code ?? '');
  return m && m[1] === prefix ? Number(m[2]) : null;
}

// ---------------------------------------------------------------------------
// School sections (Postgres enum SchoolPhase). A school runs one or more; only
// the grades of its sections are used (Settings → Registration → School sections).
// ---------------------------------------------------------------------------

export const SCHOOL_PHASES = Object.freeze(['ecd', 'primary', 'secondary']);
export const SCHOOL_PHASE_LABELS = Object.freeze({ ecd: 'ECD', primary: 'Primary', secondary: 'Secondary' });
export const SCHOOL_PHASE_DESCRIPTIONS = Object.freeze({
  ecd: 'Early childhood development: ECD A and ECD B',
  primary: 'Grade 1 to Grade 7',
  secondary: 'Form 1 to Form 6 (O and A Level)',
});
/** Sections of a school created before ECD existed / when nothing is saved. */
export const DEFAULT_SCHOOL_PHASES = Object.freeze(['ecd', 'primary', 'secondary']);
