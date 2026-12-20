// Fees & Payments: dashboard, outstanding balances, student statements,
// financial reports, the family view and payment reminders. Everything is
// worked out from the invoice, allocation, payment and adjustment rows (integer
// cents) and kept per currency: amounts in different currencies are never added.
import {
  ADJUSTMENT_KIND_LABELS,
  INVOICE_STATUS_LABELS,
  FEE_PAYMENT_METHOD_LABELS,
  PAYMENT_STATE_LABELS,
  daysOverdue,
  formatMoney,
  getDocumentBranding,
  invoiceBalance,
  invoiceDisplayStatus,
} from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { resolveYear } from './exams.js';
import { getSettings } from './settings.js';
import { invoiceWhere } from './invoices.js';
import {
  INVOICE_SELECT,
  PAYMENT_SELECT,
  addDaysIso,
  assertCanSeeStudent,
  dateOnly,
  familyStudentIds,
  invoiceOut,
  iso,
  loadFeeSettings,
  notifyFamilies,
  paymentOut,
  plural,
  studentOut,
  todayIso,
} from './feeCommon.js';

const money = (c, cur) => formatMoney(c, cur);
const bump = (obj, key, field, n) => {
  obj[key] ??= {};
  obj[key][field] = (obj[key][field] ?? 0) + n;
};
const perCurrency = (obj) => Object.entries(obj).map(([currency, v]) => ({ currency, ...v })).sort((a, b) => a.currency.localeCompare(b.currency));

/** Year / term / class filters for invoices, with the active year when none is given. */
async function scopeFilters(db, f) {
  const year = f.termId ? null : await resolveYear(db, f.academicYearId);
  return { ...f, academicYearId: f.termId ? null : year?.id ?? '__none__', year };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function getDashboard(req, f0) {
  const { db } = req;
  const today = todayIso();
  const f = await scopeFilters(db, f0);
  const base = invoiceWhere({ ...f, status: null, from: null, to: null }, today);
  const live = { AND: [base, { status: { notIn: ['draft', 'cancelled'] } }] };
  const [invoices, drafts, payments, recent, settings] = await Promise.all([
    db.invoice.findMany({ where: live, select: { id: true, studentId: true, currency: true, status: true, totalCents: true, amountPaidCents: true, adjustmentCents: true, dueDate: true, classId: true, class: { select: { name: true } } } }),
    db.invoice.count({ where: { AND: [base, { status: 'draft' }] } }),
    db.paymentAllocation.findMany({
      where: { invoice: base, payment: { voidedAt: null, ...(f.from || f.to ? { paidAt: { ...(f.from ? { gte: dateOnly(f.from) } : {}), ...(f.to ? { lte: dateOnly(f.to) } : {}) } } : {}) } },
      select: { amountCents: true, payment: { select: { currency: true, paidAt: true, method: true } } },
    }),
    db.payment.findMany({ where: { voidedAt: null, allocations: { some: { invoice: base } } }, select: PAYMENT_SELECT, orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }], take: 8 }),
    loadFeeSettings(db),
  ]);

  // Money per currency.
  const totals = {};
  const statusCounts = {};
  for (const i of invoices) {
    const shown = invoiceDisplayStatus(i, today);
    statusCounts[shown] = (statusCounts[shown] ?? 0) + 1;
    bump(totals, i.currency, 'invoicedCents', i.totalCents);
    bump(totals, i.currency, 'adjustedCents', i.adjustmentCents);
    bump(totals, i.currency, 'paidOnInvoicesCents', i.amountPaidCents);
    bump(totals, i.currency, 'outstandingCents', invoiceBalance(i));
    if (shown === 'overdue') {
      bump(totals, i.currency, 'overdueCents', invoiceBalance(i));
      bump(totals, i.currency, 'overdueInvoices', 1);
    }
  }
  for (const a of payments) bump(totals, a.payment.currency, 'receivedCents', a.amountCents);

  // Students by how their invoices stand (all currencies together: "owes anything").
  const students = new Map();
  for (const i of invoices) {
    const s = students.get(i.studentId) ?? { balance: 0, paid: 0, settled: 0 };
    s.balance += invoiceBalance(i) > 0 ? 1 : 0;
    s.paid += i.amountPaidCents > 0 ? 1 : 0;
    s.settled += i.adjustmentCents > 0 ? 1 : 0;
    students.set(i.studentId, s);
  }
  const counts = { paid: 0, partial: 0, unpaid: 0 };
  for (const s of students.values()) {
    if (!s.balance) counts.paid++;
    else if (s.paid || s.settled) counts.partial++;
    else counts.unpaid++;
  }

  // Collections by month (per currency) for the chart.
  const months = {};
  for (const a of payments) {
    const m = iso(a.payment.paidAt).slice(0, 7);
    months[m] ??= {};
    months[m][a.payment.currency] = (months[m][a.payment.currency] ?? 0) + a.amountCents;
  }
  const outstandingOpen = await db.invoice.findMany({
    where: { AND: [base, { status: { in: ['issued', 'partially_paid'] } }] },
    select: INVOICE_SELECT,
    orderBy: [{ dueDate: 'asc' }],
    take: 200,
  });
  const outstanding = outstandingOpen.map((i) => invoiceOut(i, today)).filter((i) => i.balanceCents > 0);
  outstanding.sort((a, b) => b.daysOverdue - a.daysOverdue || b.balanceCents - a.balanceCents);

  return {
    year: f.year ? { id: f.year.id, name: f.year.name } : null,
    currencies: settings.allowedCurrencies,
    totals: perCurrency(totals).map((t) => ({ invoicedCents: 0, adjustedCents: 0, paidOnInvoicesCents: 0, outstandingCents: 0, overdueCents: 0, overdueInvoices: 0, receivedCents: 0, ...t })),
    invoices: { total: invoices.length, drafts, byStatus: Object.entries(statusCounts).map(([status, count]) => ({ status, label: INVOICE_STATUS_LABELS[status], count })) },
    students: {
      invoiced: students.size,
      withBalance: counts.partial + counts.unpaid,
      ...counts,
      labels: PAYMENT_STATE_LABELS,
    },
    collectionsByMonth: Object.keys(months).sort().slice(-12).map((m) => ({ month: m, byCurrency: months[m] })),
    recentPayments: recent.map((p) => paymentOut(p, today)),
    outstanding: f0.paymentState === 'paid' ? [] : outstanding.filter((i) => !f0.paymentState || (f0.paymentState === 'unpaid' ? i.amountPaidCents === 0 : i.amountPaidCents > 0)).filter((i) => !f0.status || i.status === f0.status).slice(0, 10),
  };
}

// ---------------------------------------------------------------------------
// Outstanding balances
// ---------------------------------------------------------------------------

export async function getBalances(req, f0) {
  const { db } = req;
  const today = todayIso();
  const f = await scopeFilters(db, f0);
  const where = { AND: [invoiceWhere({ ...f, status: null, from: null, to: null, q: f.q }, today), { status: { in: ['issued', 'partially_paid'] } }] };
  const invoices = await db.invoice.findMany({ where, select: { ...INVOICE_SELECT }, orderBy: [{ dueDate: 'asc' }] });
  const rows = new Map();
  for (const inv of invoices) {
    const balance = invoiceBalance(inv);
    if (balance <= 0) continue;
    const key = `${inv.studentId}|${inv.currency}`;
    const r = rows.get(key) ?? { key, student: studentOut(inv.student), className: inv.class?.name ?? null, currency: inv.currency, invoices: 0, totalCents: 0, paidCents: 0, adjustedCents: 0, balanceCents: 0, overdueCents: 0, oldestDue: null, maxDaysOverdue: 0, anyPaid: false };
    r.invoices++;
    r.totalCents += inv.totalCents;
    r.paidCents += inv.amountPaidCents;
    r.adjustedCents += inv.adjustmentCents;
    r.balanceCents += balance;
    const late = daysOverdue(inv, today);
    if (late) r.overdueCents += balance;
    r.maxDaysOverdue = Math.max(r.maxDaysOverdue, late);
    if (inv.dueDate && (!r.oldestDue || iso(inv.dueDate) < r.oldestDue)) r.oldestDue = iso(inv.dueDate);
    if (inv.amountPaidCents > 0) r.anyPaid = true;
    rows.set(key, r);
  }
  let list = [...rows.values()].map((r) => ({ ...r, state: r.maxDaysOverdue > 0 ? 'overdue' : r.anyPaid ? 'partial' : 'unpaid' }));
  if (f.state && f.state !== 'all') list = list.filter((r) => (f.state === 'overdue' ? r.maxDaysOverdue > 0 : f.state === 'partial' ? r.anyPaid : !r.anyPaid));
  if (f.minDaysOverdue) list = list.filter((r) => r.maxDaysOverdue >= f.minDaysOverdue);
  list.sort((a, b) => b.maxDaysOverdue - a.maxDaysOverdue || b.balanceCents - a.balanceCents);
  const totals = {};
  for (const r of list) {
    bump(totals, r.currency, 'balanceCents', r.balanceCents);
    bump(totals, r.currency, 'overdueCents', r.overdueCents);
    bump(totals, r.currency, 'students', 1);
  }
  return { rows: list.slice((f.page - 1) * f.pageSize, f.page * f.pageSize), total: list.length, page: f.page, pageSize: f.pageSize, totals: perCurrency(totals) };
}

// ---------------------------------------------------------------------------
// Student statement
// ---------------------------------------------------------------------------

export async function getStatement(req, studentId, f) {
  const { db } = req;
  const settings = await loadFeeSettings(db);
  const missing = notFound('Student not found');
  await assertCanSeeStudent(req, settings, studentId, missing);
  const student = await db.student.findFirst({
    where: { id: studentId },
    select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, archivedAt: true, enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1, select: { class: { select: { name: true } }, academicYear: { select: { name: true } } } } },
  });
  if (!student) throw missing;
  const schoolSettings = await getSettings(db, req.schoolId);
  const invWhere = { studentId, status: { not: 'draft' } };
  if (f.termId) invWhere.termId = f.termId;
  else if (f.academicYearId) invWhere.term = { academicYearId: f.academicYearId };
  if (f.currency) invWhere.currency = f.currency;
  const invoices = await db.invoice.findMany({
    where: invWhere,
    select: {
      id: true, invoiceNumber: true, currency: true, issueDate: true, dueDate: true, status: true, totalCents: true, amountPaidCents: true, adjustmentCents: true, cancelledAt: true, cancelReason: true,
      term: { select: { name: true, academicYear: { select: { name: true } } } },
      allocations: { select: { amountCents: true, payment: { select: { id: true, receiptNumber: true, method: true, reference: true, paidAt: true, voidedAt: true, voidReason: true } } } },
      adjustments: { where: { status: { in: ['approved', 'reversed'] } }, select: { id: true, kind: true, amountCents: true, reason: true, decidedAt: true, reversedAt: true, reverseReason: true } },
    },
  });

  // Ledger: charges (+) and credits (−), per currency.
  const entries = [];
  const add = (e) => entries.push(e);
  for (const inv of invoices) {
    const term = `${inv.term.name}, ${inv.term.academicYear.name}`;
    add({ date: iso(inv.issueDate), type: 'invoice', label: `Invoice ${inv.invoiceNumber} (${term})`, reference: inv.invoiceNumber, invoiceId: inv.id, currency: inv.currency, chargeCents: inv.totalCents, creditCents: 0 });
    if (inv.cancelledAt) add({ date: iso(inv.cancelledAt), type: 'cancellation', label: `Invoice ${inv.invoiceNumber} cancelled: ${inv.cancelReason}`, reference: inv.invoiceNumber, invoiceId: inv.id, currency: inv.currency, chargeCents: 0, creditCents: inv.totalCents });
    for (const al of inv.allocations) {
      const p = al.payment;
      add({ date: iso(p.paidAt), type: 'payment', label: `Payment ${p.receiptNumber} (${FEE_PAYMENT_METHOD_LABELS[p.method]}) for ${inv.invoiceNumber}`, reference: p.reference ?? p.receiptNumber, paymentId: p.id, invoiceId: inv.id, currency: inv.currency, chargeCents: 0, creditCents: al.amountCents });
      if (p.voidedAt) add({ date: iso(p.voidedAt), type: 'reversal', label: `Payment ${p.receiptNumber} reversed: ${p.voidReason}`, reference: p.receiptNumber, paymentId: p.id, invoiceId: inv.id, currency: inv.currency, chargeCents: al.amountCents, creditCents: 0 });
    }
    for (const ad of inv.adjustments) {
      add({ date: iso(ad.decidedAt), type: 'adjustment', label: `${ADJUSTMENT_KIND_LABELS[ad.kind]} on ${inv.invoiceNumber}: ${ad.reason}`, reference: inv.invoiceNumber, invoiceId: inv.id, currency: inv.currency, chargeCents: 0, creditCents: ad.amountCents });
      if (ad.reversedAt) add({ date: iso(ad.reversedAt), type: 'adjustment_reversal', label: `${ADJUSTMENT_KIND_LABELS[ad.kind]} reversed on ${inv.invoiceNumber}: ${ad.reverseReason}`, reference: inv.invoiceNumber, invoiceId: inv.id, currency: inv.currency, chargeCents: ad.amountCents, creditCents: 0 });
    }
  }
  const order = { invoice: 0, payment: 1, adjustment: 2, reversal: 3, adjustment_reversal: 4, cancellation: 5 };
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : order[a.type] - order[b.type]));

  const currencies = {};
  for (const e of entries) {
    const c = (currencies[e.currency] ??= { currency: e.currency, openingCents: 0, chargesCents: 0, paymentsCents: 0, adjustmentsCents: 0, reversalsCents: 0, closingCents: 0, entries: [] });
    const delta = e.chargeCents - e.creditCents;
    if (f.from && e.date < f.from) {
      c.openingCents += delta;
      c.closingCents += delta;
      continue;
    }
    if (f.to && e.date > f.to) continue;
    c.closingCents += delta;
    if (e.type === 'invoice') c.chargesCents += e.chargeCents;
    else if (e.type === 'payment') c.paymentsCents += e.creditCents;
    else if (e.type === 'adjustment' || e.type === 'cancellation') c.adjustmentsCents += e.creditCents;
    else c.reversalsCents += e.chargeCents;
    c.entries.push({ ...e, balanceCents: c.closingCents });
  }
  return {
    student: { ...studentOut(student), class: student.enrollments[0]?.class.name ?? null, academicYear: student.enrollments[0]?.academicYear.name ?? null },
    filters: f,
    accounts: Object.values(currencies).sort((a, b) => a.currency.localeCompare(b.currency)),
    invoices: invoices.map((i) => ({ id: i.id, invoiceNumber: i.invoiceNumber, currency: i.currency, term: `${i.term.name}, ${i.term.academicYear.name}`, issueDate: iso(i.issueDate), dueDate: iso(i.dueDate), status: invoiceDisplayStatus(i, todayIso()), statusLabel: INVOICE_STATUS_LABELS[invoiceDisplayStatus(i, todayIso())], totalCents: i.totalCents, paidCents: i.amountPaidCents, adjustedCents: i.adjustmentCents, balanceCents: invoiceBalance(i) })),
    generatedAt: new Date().toISOString(),
    branding: { ...getDocumentBranding(schoolSettings, 'fee_receipt'), title: 'Statement of account' },
    school: { address: schoolSettings.address, phone: schoolSettings.phone, email: schoolSettings.email, registrationNumber: schoolSettings.registrationNumber },
  };
}

// ---------------------------------------------------------------------------
// Financial reports
// ---------------------------------------------------------------------------

export async function getReports(req, f0) {
  const { db } = req;
  const today = todayIso();
  const f = await scopeFilters(db, f0);
  const base = invoiceWhere({ ...f, status: null, from: null, to: null }, today);
  const [invoices, allocations] = await Promise.all([
    db.invoice.findMany({
      where: { AND: [base, { status: { notIn: ['draft', 'cancelled'] } }, ...(f.from ? [{ issueDate: { gte: dateOnly(f.from) } }] : []), ...(f.to ? [{ issueDate: { lte: dateOnly(f.to) } }] : [])] },
      select: { currency: true, status: true, totalCents: true, amountPaidCents: true, adjustmentCents: true, dueDate: true, classId: true, class: { select: { name: true, level: { select: { id: true, name: true, sortOrder: true } } } }, term: { select: { id: true, name: true, number: true } } },
    }),
    db.paymentAllocation.findMany({
      where: { invoice: base, payment: { voidedAt: null, ...(f.from || f.to ? { paidAt: { ...(f.from ? { gte: dateOnly(f.from) } : {}), ...(f.to ? { lte: dateOnly(f.to) } : {}) } } : {}) } },
      select: { amountCents: true, payment: { select: { currency: true, method: true, paidAt: true } }, invoice: { select: { classId: true, class: { select: { name: true, level: { select: { id: true, name: true, sortOrder: true } } } }, term: { select: { id: true, name: true, number: true } } } } },
    }),
  ]);
  const summary = {};
  const group = () => ({});
  const byClass = group();
  const byGrade = group();
  const byTerm = group();
  const byMethod = group();
  const byDate = group();
  const row = (map, key, label, currency, sort = 0) => {
    const k = `${key}|${currency}`;
    return (map[k] ??= { key, label, currency, sort, invoicedCents: 0, collectedCents: 0, outstandingCents: 0, overdueCents: 0 });
  };
  for (const i of invoices) {
    const bal = invoiceBalance(i);
    const late = daysOverdue(i, today) > 0;
    const s = (summary[i.currency] ??= { currency: i.currency, invoicedCents: 0, adjustedCents: 0, collectedCents: 0, outstandingCents: 0, overdueCents: 0, invoices: 0 });
    s.invoicedCents += i.totalCents;
    s.adjustedCents += i.adjustmentCents;
    s.outstandingCents += bal;
    s.invoices++;
    if (late) s.overdueCents += bal;
    for (const [map, key, label, sort] of [
      [byClass, i.classId ?? 'none', i.class?.name ?? 'No class', 0],
      [byGrade, i.class?.level?.id ?? 'none', i.class?.level?.name ?? 'No grade', i.class?.level?.sortOrder ?? 99],
      [byTerm, i.term.id, i.term.name, i.term.number],
    ]) {
      const r = row(map, key, label, i.currency, sort);
      r.invoicedCents += i.totalCents;
      r.outstandingCents += bal;
      if (late) r.overdueCents += bal;
    }
  }
  for (const a of allocations) {
    const cur = a.payment.currency;
    (summary[cur] ??= { currency: cur, invoicedCents: 0, adjustedCents: 0, collectedCents: 0, outstandingCents: 0, overdueCents: 0, invoices: 0 }).collectedCents += a.amountCents;
    const inv = a.invoice;
    row(byClass, inv.classId ?? 'none', inv.class?.name ?? 'No class', cur).collectedCents += a.amountCents;
    row(byGrade, inv.class?.level?.id ?? 'none', inv.class?.level?.name ?? 'No grade', cur, inv.class?.level?.sortOrder ?? 99).collectedCents += a.amountCents;
    row(byTerm, inv.term.id, inv.term.name, cur, inv.term.number).collectedCents += a.amountCents;
    row(byMethod, a.payment.method, FEE_PAYMENT_METHOD_LABELS[a.payment.method], cur).collectedCents += a.amountCents;
    const day = iso(a.payment.paidAt);
    row(byDate, day, day, cur).collectedCents += a.amountCents;
  }
  const list = (map, by = (a, b) => a.sort - b.sort || a.label.localeCompare(b.label)) => Object.values(map).sort((a, b) => a.currency.localeCompare(b.currency) || by(a, b));
  return {
    year: f.year ? { id: f.year.id, name: f.year.name } : null,
    filters: f0,
    summary: Object.values(summary).sort((a, b) => a.currency.localeCompare(b.currency)),
    byClass: list(byClass),
    byGrade: list(byGrade),
    byTerm: list(byTerm),
    byMethod: list(byMethod, (a, b) => b.collectedCents - a.collectedCents),
    byDate: list(byDate, (a, b) => a.key.localeCompare(b.key)),
  };
}

// ---------------------------------------------------------------------------
// Family view (parents; students when the school allows)
// ---------------------------------------------------------------------------

export async function getMine(req) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const { ids, selfId } = await familyStudentIds(req, settings);
  // Why the list is empty, when the school's settings hide fees from this user.
  const hidden = user.role === 'student' && !settings.studentsSeeFees;
  const guardiansHidden = user.role !== 'student' && settings.guardiansSeeFees === false;
  if (!ids.length) return { people: [], studentsHidden: hidden, guardiansHidden };
  const today = todayIso();
  const [students, invoices, payments] = await Promise.all([
    db.student.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, archivedAt: true, enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1, select: { class: { select: { name: true } } } } } }),
    db.invoice.findMany({ where: { studentId: { in: ids }, status: { not: 'draft' } }, select: INVOICE_SELECT, orderBy: [{ issueDate: 'desc' }] }),
    db.payment.findMany({ where: { studentId: { in: ids } }, select: PAYMENT_SELECT, orderBy: [{ paidAt: 'desc' }] }),
  ]);
  const people = students
    .sort((a, b) => (a.id === selfId ? -1 : b.id === selfId ? 1 : a.firstName.localeCompare(b.firstName)))
    .map((s) => {
      const inv = invoices.filter((i) => i.studentId === s.id).map((i) => invoiceOut(i, today));
      const balances = {};
      for (const i of inv) if (i.balanceCents > 0) {
        const b = (balances[i.currency] ??= { currency: i.currency, balanceCents: 0, overdueCents: 0, nextDue: null });
        b.balanceCents += i.balanceCents;
        if (i.daysOverdue) b.overdueCents += i.balanceCents;
        if (i.dueDate && (!b.nextDue || i.dueDate < b.nextDue)) b.nextDue = i.dueDate;
      }
      return {
        ...studentOut(s),
        isSelf: s.id === selfId,
        className: s.enrollments[0]?.class.name ?? null,
        balances: Object.values(balances),
        invoices: inv,
        payments: payments.filter((p) => p.studentId === s.id).map((p) => paymentOut(p, today)),
      };
    });
  return { people, studentsHidden: false };
}

// ---------------------------------------------------------------------------
// Reminders (in-app notifications to guardians; once per event via the key)
// ---------------------------------------------------------------------------

/**
 * Due-soon: once per invoice and due date, within settings.dueSoonDays.
 * Overdue (incl. part-paid): again every settings.overdueRepeatDays.
 */
export async function runReminders(db, settings, { kinds, dryRun }, actor = null) {
  const today = todayIso();
  const open = await db.invoice.findMany({
    where: { status: { in: ['issued', 'partially_paid'] }, dueDate: { not: null, lte: dateOnly(addDaysIso(today, settings.dueSoonDays)) } },
    select: { id: true, invoiceNumber: true, studentId: true, currency: true, status: true, totalCents: true, amountPaidCents: true, adjustmentCents: true, dueDate: true, student: { select: { firstName: true, lastName: true } } },
  });
  const rows = [];
  for (const inv of open) {
    const balance = invoiceBalance(inv);
    if (balance <= 0) continue;
    const due = iso(inv.dueDate);
    const late = daysOverdue(inv, today);
    const who = `${inv.student.firstName} ${inv.student.lastName}`;
    const part = inv.amountPaidCents > 0 ? ` (part-paid: ${money(inv.amountPaidCents, inv.currency)} received)` : '';
    if (late && kinds.includes('overdue')) {
      const bucket = Math.floor((late - 1) / settings.overdueRepeatDays);
      rows.push({ kind: 'overdue', invoiceId: inv.id, studentId: inv.studentId, key: `fee:overdue:${inv.id}:${bucket}`, title: `Overdue: ${money(balance, inv.currency)} for ${who}`, body: `Invoice ${inv.invoiceNumber} was due ${due}${part}. Amount due: ${money(balance, inv.currency)}.`, link: `/fees/invoices/${inv.id}` });
    } else if (!late && due >= today && kinds.includes('due_soon')) {
      rows.push({ kind: 'due_soon', invoiceId: inv.id, studentId: inv.studentId, key: `fee:due:${inv.id}:${due}`, title: `Fees due ${due}: ${money(balance, inv.currency)} for ${who}`, body: `Invoice ${inv.invoiceNumber}${part}. Amount due: ${money(balance, inv.currency)} by ${due}.`, link: `/fees/invoices/${inv.id}` });
    }
  }
  const already = rows.length ? await db.notification.findMany({ where: { key: { in: rows.map((r) => r.key) } }, select: { key: true } }) : [];
  const sent = new Set(already.map((a) => a.key));
  const fresh = rows.filter((r) => !sent.has(r.key));
  const result = {
    dueSoon: fresh.filter((r) => r.kind === 'due_soon').length,
    overdue: fresh.filter((r) => r.kind === 'overdue').length,
    alreadySent: rows.length - fresh.length,
    notified: 0,
  };
  if (dryRun || !fresh.length) return result;
  result.notified = await notifyFamilies(db, settings, fresh);
  const ids = [...new Set(fresh.map((r) => r.invoiceId))];
  await db.$transaction([
    db.invoice.updateMany({ where: { id: { in: ids } }, data: { lastReminderAt: new Date() } }),
    db.activityLog.create({ data: { actorId: actor?.id ?? null, action: 'fees.reminders_sent', entity: 'fee_reminders', entityId: null, summary: `Sent fee reminders for ${plural(ids.length, 'invoice')} (${result.notified} notifications)${actor ? '' : ' automatically'}` } }),
  ]);
  return result;
}

export async function reminders(req, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  if (!data.dryRun && !settings.remindersEnabled) throw conflict('REMINDERS_OFF', 'Payment reminders are switched off in fee settings');
  return { ...(await runReminders(db, settings, data, user)), settings: { remindersEnabled: settings.remindersEnabled, autoReminders: settings.autoReminders, dueSoonDays: settings.dueSoonDays, overdueRepeatDays: settings.overdueRepeatDays } };
}

