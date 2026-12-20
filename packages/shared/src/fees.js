// Fees & Payments: money a school collects from its students (never the
// platform subscription). Who may do what, labels, balance helpers and the zod
// schemas for every request. All money is whole cents of ONE currency; amounts
// in different currencies are never added together.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { blankToNull, idField, isoDate, optionalIsoDate, optionalText, requiredText } from './fields.js';

const { ADMIN, BURSAR, PARENT, STUDENT } = ROLES;

/** Dashboard, invoices, payments, receipts, statements, balances, reports, adjustment requests. */
export const FEE_STAFF_ROLES = Object.freeze([ADMIN, BURSAR]);
/** Approve / reject / reverse adjustments, reverse payments, cancel issued invoices, fee settings. */
export const FEE_APPROVE_ROLES = Object.freeze([ADMIN]);
/** Read-only own finances: parents (linked children) and students (when the school allows). */
export const FEE_FAMILY_ROLES = Object.freeze([PARENT, STUDENT]);

export const FEE_CATEGORIES = Object.freeze(['tuition', 'registration', 'examination', 'development', 'sports', 'transport', 'boarding', 'computer', 'library', 'uniform', 'other']);
export const FEE_CATEGORY_LABELS = Object.freeze({
  tuition: 'Tuition', registration: 'Registration', examination: 'Examination', development: 'Development levy', sports: 'Sports',
  transport: 'Transport', boarding: 'Boarding', computer: 'Computer', library: 'Library', uniform: 'Uniform', other: 'Other',
});

/** Stored statuses plus "overdue", which is worked out (see invoiceDisplayStatus). */
export const INVOICE_STATUSES = Object.freeze(['draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled']);
export const INVOICE_STATUS_LABELS = Object.freeze({ draft: 'Draft', issued: 'Issued', partially_paid: 'Partially paid', paid: 'Paid', overdue: 'Overdue', cancelled: 'Cancelled' });
export const INVOICE_STATUS_TONES = Object.freeze({ draft: 'neutral', issued: 'primary', partially_paid: 'accent', paid: 'success', overdue: 'error', cancelled: 'neutral' });

/** How a student's invoices stand overall (dashboard "payment status"). */
export const PAYMENT_STATES = Object.freeze(['paid', 'partial', 'unpaid']);
export const PAYMENT_STATE_LABELS = Object.freeze({ paid: 'Fully paid', partial: 'Partially paid', unpaid: 'No payments' });

/** Recording categories only: no payment gateway is connected. */
export const FEE_PAYMENT_METHODS = Object.freeze(['cash', 'bank_transfer', 'mobile_money', 'pos', 'card', 'cheque', 'other']);
export const FEE_PAYMENT_METHOD_LABELS = Object.freeze({ cash: 'Cash', bank_transfer: 'Bank transfer', mobile_money: 'Mobile money', pos: 'POS / swipe', card: 'Card', cheque: 'Cheque', other: 'Other' });

export const ADJUSTMENT_KINDS = Object.freeze(['discount', 'scholarship', 'bursary', 'waiver', 'credit']);
export const ADJUSTMENT_KIND_LABELS = Object.freeze({ discount: 'Discount', scholarship: 'Scholarship', bursary: 'Bursary', waiver: 'Fee waiver', credit: 'Credit adjustment' });
export const ADJUSTMENT_STATUSES = Object.freeze(['pending', 'approved', 'rejected', 'reversed']);
export const ADJUSTMENT_STATUS_LABELS = Object.freeze({ pending: 'Awaiting approval', approved: 'Approved', rejected: 'Rejected', reversed: 'Reversed' });
export const ADJUSTMENT_STATUS_TONES = Object.freeze({ pending: 'accent', approved: 'success', rejected: 'neutral', reversed: 'neutral' });

/** Suggestions for the currency picker; schools may add any ISO 4217 code. ZiG's code is ZWG. */
export const FEE_CURRENCY_SUGGESTIONS = Object.freeze([
  { code: 'USD', label: 'US dollar (USD)' },
  { code: 'ZWG', label: 'Zimbabwe Gold (ZiG, ZWG)' },
  { code: 'ZAR', label: 'South African rand (ZAR)' },
  { code: 'BWP', label: 'Botswana pula (BWP)' },
  { code: 'ZMW', label: 'Zambian kwacha (ZMW)' },
  { code: 'GBP', label: 'Pound sterling (GBP)' },
  { code: 'EUR', label: 'Euro (EUR)' },
]);

export const FEE_REMINDER_KINDS = Object.freeze(['due_soon', 'overdue']);
export const FEE_REMINDER_LABELS = Object.freeze({ due_soon: 'Due soon', overdue: 'Overdue (incl. part-paid)' });

/** Defaults of SchoolSettings.fees (stored JSON is merged over these). */
export const DEFAULT_FEE_SETTINGS = Object.freeze({
  /** Currencies fees may be charged in. Empty = only the school's main currency (Settings). */
  currencies: Object.freeze([]),
  /** Bursars may create and edit fee items and fee structures. */
  bursarManagesFees: true,
  /** Parents / guardians see their children's balances, invoices, receipts and statements. */
  guardiansSeeFees: true,
  /** Students see their own balance, invoices, receipts and statement. */
  studentsSeeFees: false,
  /** Default days from issue to due date for invoices without one. */
  defaultDueDays: 14,
  remindersEnabled: true,
  /** Run reminders by themselves once a day (otherwise only "Send reminders now"). */
  autoReminders: false,
  /** "Due soon" reminder this many days before the due date. */
  dueSoonDays: 3,
  /** Repeat the overdue reminder every this many days. */
  overdueRepeatDays: 7,
  invoicePrefix: 'INV',
  receiptPrefix: 'RCT',
});

/** Largest single amount accepted (10 million in the currency's units). */
export const FEE_AMOUNT_MAX_CENTS = 1_000_000_000;
export const FEE_STRUCTURE_ITEMS_MAX = 40;
export const INVOICE_BATCH_MAX = 1000;

// ---------------------------------------------------------------------------
// Helpers (shared by the API and the web app)
// ---------------------------------------------------------------------------

/** Balance still owed on an invoice, in its own currency's cents. */
export const invoiceBalance = (inv) => (inv.status === 'cancelled' || inv.status === 'draft' ? 0 : inv.totalCents - inv.amountPaidCents - (inv.adjustmentCents ?? 0));

/** Whole days an invoice is past its due date (0 when not overdue). Dates are "YYYY-MM-DD". */
export function daysOverdue(inv, todayIso) {
  if (!inv.dueDate || invoiceBalance(inv) <= 0 || !['issued', 'partially_paid'].includes(inv.status)) return 0;
  const due = typeof inv.dueDate === 'string' ? inv.dueDate.slice(0, 10) : inv.dueDate.toISOString().slice(0, 10);
  if (due >= todayIso) return 0;
  return Math.round((Date.parse(`${todayIso}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000);
}

/** Status to show: the stored one, or "overdue" for an unpaid invoice past its due date. */
export const invoiceDisplayStatus = (inv, todayIso) => (daysOverdue(inv, todayIso) > 0 ? 'overdue' : inv.status);

/** Status an invoice should have after its paid / adjusted amounts change (drafts and cancelled stay). */
export function settledStatus({ status, totalCents, amountPaidCents, adjustmentCents }) {
  if (status === 'draft' || status === 'cancelled') return status;
  if (amountPaidCents + adjustmentCents >= totalCents) return 'paid';
  return amountPaidCents > 0 ? 'partially_paid' : 'issued';
}

/** Adds cents per currency: { USD: 1200, ZWG: 500 }. */
export function sumByCurrency(rows, amount = (r) => r.amountCents, currency = (r) => r.currency) {
  const out = {};
  for (const r of rows) {
    const c = currency(r);
    out[c] = (out[c] ?? 0) + amount(r);
  }
  return out;
}

/** The school's fee currencies: the configured list, else its main currency. */
export const feeCurrencies = (feeSettings, mainCurrency = 'USD') => (feeSettings?.currencies?.length ? [...feeSettings.currencies] : [mainCurrency]);

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const intId = z.coerce.number().int().positive();
const optionalId = z.preprocess(blankToNull, idField.nullable()).optional().default(null);
const optionalIntId = z.preprocess(blankToNull, intId.nullable()).optional().default(null);
export const currencyCode = z.string({ error: 'Choose a currency' }).trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code, e.g. USD or ZWG');
const cents = (label, { min = 0 } = {}) =>
  z
    .number({ error: `Enter the ${label}` })
    .int(`The ${label} must be in whole cents`)
    .min(min, min > 0 ? `The ${label} must be more than zero` : `The ${label} can't be negative`)
    .max(FEE_AMOUNT_MAX_CENTS, `The ${label} is too large`);
const reason = (label = 'Reason') => requiredText(label, 255);
const page = {
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional().default(50),
};
const optionalQuery = (schema) => z.preprocess(blankToNull, schema.nullable()).optional().default(null);
const queryDate = optionalQuery(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date'));

export const feeSettingsSchema = z.object({
  currencies: z.array(currencyCode).max(5, 'Up to 5 currencies').refine((a) => new Set(a).size === a.length, 'Each currency once').optional().default([]),
  bursarManagesFees: z.boolean().optional().default(true),
  guardiansSeeFees: z.boolean().optional().default(true),
  studentsSeeFees: z.boolean().optional().default(false),
  defaultDueDays: z.coerce.number().int().min(0).max(365).optional().default(14),
  remindersEnabled: z.boolean().optional().default(true),
  autoReminders: z.boolean().optional().default(false),
  dueSoonDays: z.coerce.number().int().min(1).max(60).optional().default(3),
  overdueRepeatDays: z.coerce.number().int().min(1).max(90).optional().default(7),
  invoicePrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,8}$/, 'Letters and numbers only, up to 8').optional().default('INV'),
  receiptPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,8}$/, 'Letters and numbers only, up to 8').optional().default('RCT'),
}).refine((v) => v.invoicePrefix !== v.receiptPrefix, { message: 'Use different prefixes for invoices and receipts', path: ['receiptPrefix'] });

export const feeItemSchema = z.object({
  name: requiredText('Fee name', 100),
  description: optionalText(255),
  category: z.enum(FEE_CATEGORIES, { error: 'Choose a category' }).optional().default('other'),
  defaultAmountCents: z.preprocess((v) => (v === '' || v === undefined ? null : v), cents('default amount').nullable()).optional().default(null),
  currency: currencyCode,
  isActive: z.boolean().optional().default(true),
});

const structureItem = z.object({
  feeItemId: idField,
  amountCents: cents('amount'),
  isOptional: z.boolean().optional().default(false),
});
export const feeStructureSchema = z
  .object({
    name: requiredText('Name', 100),
    termId: idField,
    levelId: optionalIntId,
    classId: optionalId,
    currency: currencyCode,
    dueDate: optionalIsoDate('Due date'),
    effectiveFrom: optionalIsoDate('Effective from'),
    effectiveTo: optionalIsoDate('Effective to'),
    notes: optionalText(500),
    isActive: z.boolean().optional().default(true),
    items: z.array(structureItem).min(1, 'Add at least one fee').max(FEE_STRUCTURE_ITEMS_MAX, `Up to ${FEE_STRUCTURE_ITEMS_MAX} fees`),
  })
  .superRefine((v, ctx) => {
    if (v.levelId && v.classId) ctx.addIssue({ code: 'custom', path: ['classId'], message: 'Choose a grade or a class, not both' });
    if (v.effectiveFrom && v.effectiveTo && v.effectiveTo < v.effectiveFrom) ctx.addIssue({ code: 'custom', path: ['effectiveTo'], message: 'Must be on or after the start date' });
    const seen = new Set();
    v.items.forEach((it, i) => {
      if (seen.has(it.feeItemId)) ctx.addIssue({ code: 'custom', path: ['items', i, 'feeItemId'], message: 'Each fee item only once' });
      seen.add(it.feeItemId);
    });
  });

export const feeStructureCopySchema = z.object({
  termId: idField,
  name: z.preprocess(blankToNull, requiredText('Name', 100).nullable()).optional().default(null),
  /** Only when copying to another academic year: the class / grade there (grades keep their id). */
  classId: optionalId,
  dueDate: optionalIsoDate('Due date'),
});

export const INVOICE_SCOPES = Object.freeze(['structure', 'class', 'level', 'students']);
export const invoiceGenerateSchema = z
  .object({
    structureId: idField,
    /** structure = everyone the structure applies to; class / level narrow it; students = picked students. */
    scope: z.enum(INVOICE_SCOPES).optional().default('structure'),
    classId: optionalId,
    levelId: optionalIntId,
    studentIds: z.array(idField).max(INVOICE_BATCH_MAX).optional().default([]),
    /** Fee items of the structure's optional charges to include. */
    optionalFeeItemIds: z.array(idField).max(FEE_STRUCTURE_ITEMS_MAX).optional().default([]),
    issueDate: optionalIsoDate('Issue date'),
    dueDate: optionalIsoDate('Due date'),
    note: optionalText(500),
    /** false = save as drafts to check first. */
    issue: z.boolean().optional().default(false),
    /** Make a second invoice for students who already have one from this structure. */
    allowAdditional: z.boolean().optional().default(false),
    dryRun: z.boolean().optional().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.scope === 'class' && !v.classId) ctx.addIssue({ code: 'custom', path: ['classId'], message: 'Choose a class' });
    if (v.scope === 'level' && !v.levelId) ctx.addIssue({ code: 'custom', path: ['levelId'], message: 'Choose a grade' });
    if (v.scope === 'students' && !v.studentIds.length) ctx.addIssue({ code: 'custom', path: ['studentIds'], message: 'Choose at least one student' });
    if (v.issueDate && v.dueDate && v.dueDate < v.issueDate) ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Due date must be on or after the issue date' });
  });

const manualLine = z.object({
  feeItemId: optionalId,
  description: requiredText('Description', 150),
  amountCents: cents('amount'),
});
export const manualInvoiceSchema = z
  .object({
    studentId: idField,
    termId: idField,
    currency: currencyCode,
    items: z.array(manualLine).min(1, 'Add at least one line').max(FEE_STRUCTURE_ITEMS_MAX),
    issueDate: optionalIsoDate('Issue date'),
    dueDate: optionalIsoDate('Due date'),
    note: optionalText(500),
    issue: z.boolean().optional().default(false),
  })
  .refine((v) => !v.issueDate || !v.dueDate || v.dueDate >= v.issueDate, { path: ['dueDate'], message: 'Due date must be on or after the issue date' });

export const invoiceUpdateSchema = z.object({
  issueDate: optionalIsoDate('Issue date'),
  dueDate: optionalIsoDate('Due date'),
  note: optionalText(500),
  items: z.array(manualLine).min(1, 'Add at least one line').max(FEE_STRUCTURE_ITEMS_MAX).optional(),
});

export const invoiceIssueSchema = z.object({ invoiceIds: z.array(idField).min(1, 'Choose invoices').max(INVOICE_BATCH_MAX), notify: z.boolean().optional().default(true) });
export const feeReasonSchema = z.object({ reason: reason() });

export const invoiceQuerySchema = z.object({
  academicYearId: optionalQuery(idField),
  termId: optionalQuery(idField),
  classId: optionalQuery(idField),
  levelId: optionalQuery(intId),
  structureId: optionalQuery(idField),
  studentId: optionalQuery(idField),
  status: optionalQuery(z.enum(INVOICE_STATUSES)),
  currency: optionalQuery(currencyCode),
  q: optionalQuery(z.string().trim().max(100)),
  from: queryDate,
  to: queryDate,
  ...page,
});

const allocation = z.object({ invoiceId: idField, amountCents: cents('amount', { min: 1 }) });
export const paymentSchema = z
  .object({
    studentId: idField,
    currency: currencyCode,
    amountCents: cents('amount', { min: 1 }),
    method: z.enum(FEE_PAYMENT_METHODS, { error: 'Choose how it was paid' }),
    reference: z.preprocess(blankToNull, z.string().trim().max(100).nullable()).optional().default(null),
    paidAt: isoDate('Payment date'),
    note: optionalText(500),
    /** How it pays the invoices. Left out = oldest invoices in that currency first. */
    allocations: z.array(allocation).max(50).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.allocations) {
      const sum = v.allocations.reduce((s, a) => s + a.amountCents, 0);
      if (sum !== v.amountCents) ctx.addIssue({ code: 'custom', path: ['allocations'], message: 'The amounts for each invoice must add up to the amount received' });
      if (new Set(v.allocations.map((a) => a.invoiceId)).size !== v.allocations.length) ctx.addIssue({ code: 'custom', path: ['allocations'], message: 'Each invoice only once' });
    }
    if (['bank_transfer', 'mobile_money', 'pos', 'card'].includes(v.method) && !v.reference) ctx.addIssue({ code: 'custom', path: ['reference'], message: 'Enter the transaction reference' });
  });

export const paymentQuerySchema = z.object({
  q: optionalQuery(z.string().trim().max(100)),
  studentId: optionalQuery(idField),
  method: optionalQuery(z.enum(FEE_PAYMENT_METHODS)),
  currency: optionalQuery(currencyCode),
  academicYearId: optionalQuery(idField),
  termId: optionalQuery(idField),
  classId: optionalQuery(idField),
  from: queryDate,
  to: queryDate,
  includeVoided: z.preprocess((v) => v === 'true' || v === true, z.boolean()).optional().default(true),
  ...page,
});

export const statementQuerySchema = z.object({
  academicYearId: optionalQuery(idField),
  termId: optionalQuery(idField),
  currency: optionalQuery(currencyCode),
  from: queryDate,
  to: queryDate,
});

export const BALANCE_STATES = Object.freeze(['all', 'unpaid', 'partial', 'overdue']);
export const balancesQuerySchema = z.object({
  academicYearId: optionalQuery(idField),
  termId: optionalQuery(idField),
  classId: optionalQuery(idField),
  levelId: optionalQuery(intId),
  currency: optionalQuery(currencyCode),
  state: z.preprocess(blankToNull, z.enum(BALANCE_STATES).nullable()).optional().default(null),
  minDaysOverdue: optionalQuery(z.coerce.number().int().min(1).max(3650)),
  q: optionalQuery(z.string().trim().max(100)),
  ...page,
});

export const feeDashboardSchema = z.object({
  academicYearId: optionalQuery(idField),
  termId: optionalQuery(idField),
  classId: optionalQuery(idField),
  levelId: optionalQuery(intId),
  status: optionalQuery(z.enum(INVOICE_STATUSES)),
  paymentState: optionalQuery(z.enum(PAYMENT_STATES)),
  from: queryDate,
  to: queryDate,
});

export const feeReportSchema = z.object({
  academicYearId: optionalQuery(idField),
  termId: optionalQuery(idField),
  classId: optionalQuery(idField),
  currency: optionalQuery(currencyCode),
  from: queryDate,
  to: queryDate,
});

export const adjustmentSchema = z.object({
  invoiceId: idField,
  invoiceItemId: optionalId,
  kind: z.enum(ADJUSTMENT_KINDS, { error: 'Choose the kind of adjustment' }),
  amountCents: cents('amount', { min: 1 }),
  reason: reason(),
});
export const adjustmentDecisionSchema = z.object({ note: optionalText(255) });
export const adjustmentQuerySchema = z.object({
  status: optionalQuery(z.enum(ADJUSTMENT_STATUSES)),
  studentId: optionalQuery(idField),
  q: optionalQuery(z.string().trim().max(100)),
  ...page,
});

export const remindersRunSchema = z.object({
  kinds: z.array(z.enum(FEE_REMINDER_KINDS)).min(1, 'Choose at least one kind').optional().default(['due_soon', 'overdue']),
  dryRun: z.boolean().optional().default(true),
});

export const feeOptionsSchema = z.object({ academicYearId: optionalQuery(idField) });
