// Shared pieces of the Fees & Payments services: settings, who may do what,
// number sequences, output shapes, family scope, activity log and notifications.
// Money is integer cents throughout; nothing here adds amounts of different currencies.
import {
  DEFAULT_FEE_SETTINGS,
  FEE_CATEGORY_LABELS,
  INVOICE_STATUS_LABELS,
  FEE_PAYMENT_METHOD_LABELS,
  ROLES,
  ADJUSTMENT_KIND_LABELS,
  ADJUSTMENT_STATUS_LABELS,
  daysOverdue,
  feeCurrencies,
  feeSettingsSchema,
  invoiceBalance,
  invoiceDisplayStatus,
  studentFullName,
} from '@smc/shared';
import { conflict, forbidden } from '../lib/errors.js';
import { validation } from '../lib/placement.js';

export const iso = (d) => (d ? (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10)) : null);
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const dateOnly = (s) => (s ? new Date(`${s}T00:00:00Z`) : null);
export const addDaysIso = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const userName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || null : null);
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------------------
// Settings and permissions
// ---------------------------------------------------------------------------

/** The school's fee settings merged over the defaults, plus its main and allowed currencies. */
export async function loadFeeSettings(db) {
  const row = await db.schoolSettings.findFirst({ select: { fees: true, currency: true } });
  const parsed = feeSettingsSchema.safeParse({ ...DEFAULT_FEE_SETTINGS, ...(row?.fees && typeof row.fees === 'object' ? row.fees : {}) });
  const settings = parsed.success ? parsed.data : { ...DEFAULT_FEE_SETTINGS };
  const mainCurrency = row?.currency ?? 'USD';
  return { ...settings, mainCurrency, allowedCurrencies: feeCurrencies(settings, mainCurrency) };
}

/** What the signed-in user may do in Fees (the API is the check; the web app only hides buttons). */
export function access(user, settings) {
  const isAdmin = user.role === ROLES.ADMIN;
  const isBursar = user.role === ROLES.BURSAR;
  return {
    isAdmin,
    isBursar,
    isStaff: isAdmin || isBursar,
    /** Fee items and fee structures. */
    canConfigure: isAdmin || (isBursar && settings.bursarManagesFees),
    /** Approve adjustments, reverse payments, cancel issued invoices, change fee settings. */
    canApprove: isAdmin,
  };
}

export function assertConfigure(req, settings) {
  if (!access(req.user, settings).canConfigure) throw forbidden('Only administrators can change fee items and fee structures in this school');
}

/** A currency the school charges fees in (409 otherwise). */
export function assertCurrency(settings, currency, path = 'currency') {
  if (!settings.allowedCurrencies.includes(currency)) {
    throw validation(path, `${currency} isn't one of this school's fee currencies (${settings.allowedCurrencies.join(', ')}). Add it under Fees → Settings first.`);
  }
}

// ---------------------------------------------------------------------------
// Numbers (per school): PREFIX-YEAR-00001
// ---------------------------------------------------------------------------

/**
 * The next `count` free numbers of a sequence. Padding keeps them in text order,
 * so the highest is one indexed lookup. The unique index catches a race; callers retry.
 */
export async function nextNumbers(delegate, field, prefix, year, count = 1) {
  const start = `${prefix}-${year}-`;
  const last = await delegate.findFirst({ where: { [field]: { startsWith: start } }, orderBy: { [field]: 'desc' }, select: { [field]: true } });
  const n = last ? Number(last[field].slice(start.length)) || 0 : 0;
  return Array.from({ length: count }, (_, i) => `${start}${String(n + 1 + i).padStart(5, '0')}`);
}

/** Runs fn again (fresh numbers) when it lost a race for a number. */
export async function withNumberRetry(fn, field, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const target = err?.meta?.target;
      const isNumber = err?.code === 'P2002' && (Array.isArray(target) ? target.includes(field) : String(target ?? '').includes(field));
      if (!isNumber || i >= tries) throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// Output shapes
// ---------------------------------------------------------------------------

export const STUDENT_BRIEF = { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, archivedAt: true };
export const studentOut = (s) => (s ? { id: s.id, name: studentFullName(s), admissionNumber: s.admissionNumber, archived: Boolean(s.archivedAt) } : null);
const PERSON = { select: { firstName: true, lastName: true, username: true } };

export const INVOICE_SELECT = {
  id: true, invoiceNumber: true, studentId: true, termId: true, structureId: true, classId: true, currency: true,
  issueDate: true, dueDate: true, status: true, isAdditional: true, totalCents: true, amountPaidCents: true, adjustmentCents: true,
  note: true, issuedAt: true, cancelledAt: true, cancelReason: true, createdAt: true,
  student: { select: STUDENT_BRIEF },
  term: { select: { id: true, name: true, academicYear: { select: { id: true, name: true } } } },
  class: { select: { id: true, name: true, level: { select: { id: true, name: true } } } },
  structure: { select: { id: true, name: true } },
};
export function invoiceOut(inv, today = todayIso()) {
  const shown = invoiceDisplayStatus(inv, today);
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    student: studentOut(inv.student),
    class: inv.class ? { id: inv.class.id, name: inv.class.name, level: inv.class.level?.name ?? null, levelId: inv.class.level?.id ?? null } : null,
    term: inv.term ? { id: inv.term.id, name: inv.term.name } : null,
    academicYear: inv.term?.academicYear ? { id: inv.term.academicYear.id, name: inv.term.academicYear.name } : null,
    structure: inv.structure ?? null,
    currency: inv.currency,
    issueDate: iso(inv.issueDate),
    dueDate: iso(inv.dueDate),
    status: shown,
    storedStatus: inv.status,
    statusLabel: INVOICE_STATUS_LABELS[shown],
    isAdditional: inv.isAdditional,
    totalCents: inv.totalCents,
    amountPaidCents: inv.amountPaidCents,
    adjustmentCents: inv.adjustmentCents,
    balanceCents: invoiceBalance(inv),
    daysOverdue: daysOverdue(inv, today),
    note: inv.note,
    issuedAt: inv.issuedAt,
    cancelledAt: inv.cancelledAt,
    cancelReason: inv.cancelReason,
    createdAt: inv.createdAt,
  };
}

export const PAYMENT_SELECT = {
  id: true, receiptNumber: true, studentId: true, currency: true, amountCents: true, method: true, reference: true, paidAt: true, note: true,
  voidedAt: true, voidReason: true, createdAt: true,
  student: { select: STUDENT_BRIEF },
  receivedBy: PERSON,
  voidedBy: PERSON,
  allocations: { select: { invoiceId: true, amountCents: true, invoice: { select: { id: true, invoiceNumber: true, status: true, totalCents: true, amountPaidCents: true, adjustmentCents: true, dueDate: true, currency: true, term: { select: { name: true, academicYear: { select: { name: true } } } } } } } },
};
export function paymentOut(p, today = todayIso()) {
  return {
    id: p.id,
    receiptNumber: p.receiptNumber,
    student: studentOut(p.student),
    currency: p.currency,
    amountCents: p.amountCents,
    method: p.method,
    methodLabel: FEE_PAYMENT_METHOD_LABELS[p.method],
    reference: p.reference,
    paidAt: iso(p.paidAt),
    note: p.note,
    receivedBy: userName(p.receivedBy),
    recordedAt: p.createdAt,
    voided: Boolean(p.voidedAt),
    voidedAt: p.voidedAt,
    voidReason: p.voidReason,
    voidedBy: userName(p.voidedBy),
    allocations: (p.allocations ?? []).map((a) => ({
      invoiceId: a.invoiceId,
      invoiceNumber: a.invoice?.invoiceNumber,
      term: a.invoice?.term ? `${a.invoice.term.name}, ${a.invoice.term.academicYear.name}` : null,
      amountCents: a.amountCents,
      /** What is still owed on that invoice now. */
      invoiceBalanceCents: a.invoice ? invoiceBalance(a.invoice) : null,
      invoiceStatus: a.invoice ? invoiceDisplayStatus(a.invoice, today) : null,
    })),
  };
}

export const ADJUSTMENT_SELECT = {
  id: true, studentId: true, invoiceId: true, invoiceItemId: true, kind: true, status: true, currency: true, amountCents: true, reason: true,
  decidedAt: true, decisionNote: true, reversedAt: true, reverseReason: true, createdAt: true,
  student: { select: STUDENT_BRIEF },
  invoice: { select: { id: true, invoiceNumber: true } },
  invoiceItem: { select: { id: true, description: true } },
  requestedBy: PERSON,
  decidedBy: PERSON,
  reversedBy: PERSON,
};
export const adjustmentOut = (a) => ({
  id: a.id,
  student: studentOut(a.student),
  invoice: a.invoice,
  invoiceItem: a.invoiceItem ?? null,
  kind: a.kind,
  kindLabel: ADJUSTMENT_KIND_LABELS[a.kind],
  status: a.status,
  statusLabel: ADJUSTMENT_STATUS_LABELS[a.status],
  currency: a.currency,
  amountCents: a.amountCents,
  reason: a.reason,
  requestedBy: userName(a.requestedBy),
  requestedAt: a.createdAt,
  decidedBy: userName(a.decidedBy),
  decidedAt: a.decidedAt,
  decisionNote: a.decisionNote,
  reversedBy: userName(a.reversedBy),
  reversedAt: a.reversedAt,
  reverseReason: a.reverseReason,
});

export const feeItemOut = (f) => ({
  id: f.id,
  name: f.name,
  description: f.description,
  category: f.category,
  categoryLabel: FEE_CATEGORY_LABELS[f.category],
  defaultAmountCents: f.defaultAmountCents,
  currency: f.currency,
  isActive: f.isActive,
});

// ---------------------------------------------------------------------------
// Family scope
// ---------------------------------------------------------------------------

/**
 * Student ids the signed-in user may see the finances of, as the school
 * allows (Fees → Settings → Who can see fee balances): a guardian's linked
 * children (guardiansSeeFees, on by default) and a student's own record
 * (studentsSeeFees, off by default).
 */
export async function familyStudentIds(req, settings) {
  const { db, user } = req;
  const [guardian, self] = await Promise.all([
    settings.guardiansSeeFees !== false ? db.guardian.findFirst({ where: { userId: user.id }, select: { students: { select: { studentId: true } } } }) : null,
    user.role === ROLES.STUDENT && settings.studentsSeeFees ? db.student.findFirst({ where: { userId: user.id }, select: { id: true } }) : null,
  ]);
  return { ids: [...new Set([...(self ? [self.id] : []), ...(guardian?.students.map((s) => s.studentId) ?? [])])], selfId: self?.id ?? null };
}

/** Staff may see any student of the school; families only their own (404 otherwise, never 403). */
export async function assertCanSeeStudent(req, settings, studentId, notFoundError) {
  if (access(req.user, settings).isStaff) return;
  const { ids } = await familyStudentIds(req, settings);
  if (!ids.includes(studentId)) throw notFoundError;
}

// ---------------------------------------------------------------------------
// Activity log and notifications
// ---------------------------------------------------------------------------

export const log = (db, user, action, entity, entityId, summary) =>
  db.activityLog.create({ data: { actorId: user.id, action, entity, entityId, summary: summary.slice(0, 255) } });

/** Active accounts of the guardians and the student, each when the school allows them to see fees: { studentId: [userId] }. */
export async function familyAccounts(db, studentIds, settings) {
  if (!studentIds.length) return new Map();
  const students = await db.student.findMany({
    where: { id: { in: [...new Set(studentIds)] } },
    select: { id: true, userId: true, user: { select: { isActive: true } }, guardians: { select: { guardian: { select: { userId: true, user: { select: { isActive: true } } } } } } },
  });
  const out = new Map();
  for (const s of students) {
    const ids = new Set();
    if (settings.guardiansSeeFees !== false) for (const g of s.guardians) if (g.guardian.userId && g.guardian.user?.isActive) ids.add(g.guardian.userId);
    if (settings.studentsSeeFees && s.userId && s.user?.isActive) ids.add(s.userId);
    out.set(s.id, [...ids]);
  }
  return out;
}

/**
 * In-app notifications, once per key per user (skipDuplicates on the unique
 * key). Sent after the money has been saved; a failure never undoes a payment.
 * rows: [{ studentId, key, title, body, link }]
 */
export async function notifyFamilies(db, settings, rows) {
  try {
    if (!rows.length) return 0;
    const accounts = await familyAccounts(db, rows.map((r) => r.studentId), settings);
    const data = [];
    for (const r of rows) for (const userId of accounts.get(r.studentId) ?? []) data.push({ userId, key: r.key, title: r.title.slice(0, 150), body: r.body?.slice(0, 500) ?? null, link: r.link ?? '/fees' });
    if (!data.length) return 0;
    return (await db.notification.createMany({ data, skipDuplicates: true })).count;
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') console.error('Fee notification failed', err?.code ?? err?.message);
    return 0;
  }
}

/** Throws a clear 409 when a database CHECK on invoice amounts refused a racing change. */
export function balanceRace(err) {
  const msg = String(err?.message ?? '');
  if (msg.includes('Invoice_balance_check')) return conflict('INVOICE_CHANGED', 'The invoice changed while you were saving (another payment or adjustment). Refresh and try again.');
  return null;
}
