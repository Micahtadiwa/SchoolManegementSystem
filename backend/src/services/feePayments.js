// Fees & Payments: payments (with receipts), reversals and adjustments.
//
// A payment is money actually received (recorded by a bursar or admin; there
// is no payment gateway, so nothing is "pending verification"). It is split
// over the student's open invoices in the SAME currency by allocations, never
// more than an invoice still owes (no credit balances). Recording it, its
// allocations, the invoices' paid amounts and statuses and the receipt number
// happen in one transaction; the Invoice_balance_check CHECK makes racing
// payments fail instead of over-paying. Receipts are never edited: a wrong
// payment is reversed by an admin with a reason, which keeps the receipt (marked
// reversed) and takes its allocations off the invoices.
import { randomBytes } from 'node:crypto';
import { ADJUSTMENT_KIND_LABELS, formatMoney, getDocumentBranding, settledStatus } from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { validation } from '../lib/placement.js';
import { getSettings } from './settings.js';
import {
  ADJUSTMENT_SELECT,
  PAYMENT_SELECT,
  access,
  adjustmentOut,
  assertCanSeeStudent,
  assertCurrency,
  balanceRace,
  dateOnly,
  INVOICE_SELECT,
  iso,
  loadFeeSettings,
  log,
  nextNumbers,
  notifyFamilies,
  paymentOut,
  studentOut,
  todayIso,
  withNumberRetry,
} from './feeCommon.js';

const newId = () => `c${randomBytes(12).toString('hex')}`;
const money = (c, cur) => formatMoney(c, cur);
const OPEN = ['issued', 'partially_paid'];

/** Changes an invoice's paid / adjusted amount by delta and sets its status, inside a transaction. */
async function moveInvoice(tx, invoiceId, { paid = 0, adjusted = 0, requireOpen = true }) {
  let row;
  try {
    row = await tx.invoice.update({
      where: { id: invoiceId, ...(requireOpen ? { status: { in: OPEN } } : { status: { not: 'cancelled' } }) },
      data: { ...(paid ? { amountPaidCents: { increment: paid } } : {}), ...(adjusted ? { adjustmentCents: { increment: adjusted } } : {}) },
      select: { id: true, status: true, totalCents: true, amountPaidCents: true, adjustmentCents: true },
    });
  } catch (err) {
    if (err?.code === 'P2025') throw conflict('INVOICE_CHANGED', 'An invoice was cancelled, paid or changed while you were saving. Refresh and try again.');
    throw balanceRace(err) ?? err;
  }
  const status = settledStatus(row);
  if (status !== row.status) await tx.invoice.update({ where: { id: invoiceId }, data: { status }, select: { id: true } });
  return { ...row, status };
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export async function recordPayment(req, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertCurrency(settings, data.currency);
  if (data.paidAt > todayIso()) throw validation('paidAt', "The payment date can't be in the future");

  const student = await db.student.findFirst({ where: { id: data.studentId }, select: { id: true, firstName: true, lastName: true } });
  if (!student) throw validation('studentId', 'Choose a student from the list');
  if (data.reference) {
    const dup = await db.payment.findFirst({ where: { reference: { equals: data.reference, mode: 'insensitive' }, voidedAt: null }, select: { receiptNumber: true, amountCents: true, currency: true, paidAt: true } });
    if (dup) throw conflict('DUPLICATE_REFERENCE', `Reference ${data.reference} was already recorded on receipt ${dup.receiptNumber} (${money(dup.amountCents, dup.currency)}, ${iso(dup.paidAt)}).`, { fieldErrors: { reference: ['Already recorded'] }, receiptNumber: dup.receiptNumber });
  }

  // Open invoices of this student in this currency, oldest due first.
  const open = await db.invoice.findMany({
    where: { studentId: student.id, currency: data.currency, status: { in: OPEN } },
    select: { id: true, invoiceNumber: true, totalCents: true, amountPaidCents: true, adjustmentCents: true },
    orderBy: [{ dueDate: 'asc' }, { issueDate: 'asc' }, { invoiceNumber: 'asc' }],
  });
  const owed = new Map(open.map((i) => [i.id, i.totalCents - i.amountPaidCents - i.adjustmentCents]));
  const totalOwed = [...owed.values()].reduce((s, v) => s + v, 0);
  if (!totalOwed) throw conflict('NOTHING_OWED', `${student.firstName} ${student.lastName} has no unpaid invoice in ${data.currency}. Issue an invoice first.`);

  let allocations;
  if (data.allocations) {
    allocations = data.allocations.map((a, i) => {
      if (!owed.has(a.invoiceId)) throw validation(`allocations.${i}.invoiceId`, `Not an unpaid ${data.currency} invoice of this student`);
      if (a.amountCents > owed.get(a.invoiceId)) {
        const inv = open.find((x) => x.id === a.invoiceId);
        throw conflict('OVERPAYMENT', `${inv.invoiceNumber} only has ${money(owed.get(a.invoiceId), data.currency)} left to pay.`, { fieldErrors: { [`allocations.${i}.amountCents`]: ['More than is owed'] } });
      }
      return a;
    });
  } else {
    if (data.amountCents > totalOwed) throw conflict('OVERPAYMENT', `${money(data.amountCents, data.currency)} is more than the ${money(totalOwed, data.currency)} owed in ${data.currency}. Record only what pays the invoices (there are no credit balances).`, { fieldErrors: { amountCents: ['More than is owed'] } });
    let left = data.amountCents;
    allocations = [];
    for (const inv of open) {
      if (!left) break;
      const take = Math.min(left, owed.get(inv.id));
      if (take > 0) allocations.push({ invoiceId: inv.id, amountCents: take });
      left -= take;
    }
  }

  const id = newId();
  let receiptNumber;
  try {
    await withNumberRetry(async () => {
      [receiptNumber] = await nextNumbers(db.payment, 'receiptNumber', settings.receiptPrefix, data.paidAt.slice(0, 4));
      await db.$transaction(async (tx) => {
        await tx.payment.create({
          data: { id, receiptNumber, studentId: student.id, currency: data.currency, amountCents: data.amountCents, method: data.method, reference: data.reference, paidAt: dateOnly(data.paidAt), note: data.note, receivedById: user.id },
          select: { id: true },
        });
        await tx.paymentAllocation.createMany({ data: allocations.map((a) => ({ paymentId: id, invoiceId: a.invoiceId, studentId: student.id, amountCents: a.amountCents })) });
        for (const a of allocations) await moveInvoice(tx, a.invoiceId, { paid: a.amountCents });
        await log(tx, user, 'fees.payment_recorded', 'payment', id, `Recorded ${money(data.amountCents, data.currency)} from ${student.firstName} ${student.lastName} (receipt ${receiptNumber})`);
      });
    }, 'receiptNumber');
  } catch (err) {
    if (err?.code === 'P2002' && !String(err?.meta?.target ?? '').includes('receiptNumber')) {
      throw conflict('DUPLICATE_REFERENCE', `Reference ${data.reference} was recorded a moment ago.`, { fieldErrors: { reference: ['Already recorded'] } });
    }
    throw err;
  }

  const receipt = await getPayment(req, id);
  const balance = receipt.studentBalances.find((b) => b.currency === data.currency)?.balanceCents ?? 0;
  const notified = await notifyFamilies(db, settings, [{
    studentId: student.id,
    key: `fee:payment:${id}`,
    title: `Payment received: ${money(data.amountCents, data.currency)}`,
    body: `${student.firstName} ${student.lastName}: receipt ${receiptNumber}. Balance now ${money(balance, data.currency)}.`,
    link: `/fees/receipts/${id}`,
  }]);
  return { ...receipt, notified };
}

/** Admins. Keeps the receipt (marked reversed) and takes its allocations off the invoices. */
export async function reversePayment(req, id, { reason }) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const p = await db.payment.findFirst({ where: { id }, select: { id: true, receiptNumber: true, studentId: true, amountCents: true, currency: true, voidedAt: true, allocations: { select: { invoiceId: true, amountCents: true } } } });
  if (!p) throw notFound('Payment not found');
  if (p.voidedAt) throw conflict('PAYMENT_REVERSED', 'This payment was already reversed');
  await db.$transaction(async (tx) => {
    const res = await tx.payment.updateMany({ where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidedById: user.id, voidReason: reason } });
    if (!res.count) throw conflict('PAYMENT_REVERSED', 'This payment was already reversed');
    for (const a of p.allocations) await moveInvoice(tx, a.invoiceId, { paid: -a.amountCents, requireOpen: false });
    await log(tx, user, 'fees.payment_reversed', 'payment', id, `Reversed receipt ${p.receiptNumber} (${money(p.amountCents, p.currency)}): ${reason}`);
  });
  await notifyFamilies(db, settings, [{ studentId: p.studentId, key: `fee:payment:${id}:reversed`, title: `Payment reversed: receipt ${p.receiptNumber}`, body: `${money(p.amountCents, p.currency)} was reversed: ${reason}. The invoice balance has been updated.`, link: `/fees/receipts/${id}` }]);
  return getPayment(req, id);
}

export async function listPayments(req, f) {
  const { db } = req;
  const where = {};
  const and = [];
  if (f.studentId) where.studentId = f.studentId;
  if (f.method) where.method = f.method;
  if (f.currency) where.currency = f.currency;
  if (!f.includeVoided) where.voidedAt = null;
  if (f.from) and.push({ paidAt: { gte: dateOnly(f.from) } });
  if (f.to) and.push({ paidAt: { lte: dateOnly(f.to) } });
  const inv = {};
  if (f.termId) inv.termId = f.termId;
  else if (f.academicYearId) inv.term = { academicYearId: f.academicYearId };
  if (f.classId) inv.classId = f.classId;
  if (Object.keys(inv).length) where.allocations = { some: { invoice: inv } };
  if (f.q) {
    and.push({
      OR: [
        { receiptNumber: { contains: f.q, mode: 'insensitive' } },
        { reference: { contains: f.q, mode: 'insensitive' } },
        { student: { admissionNumber: { contains: f.q, mode: 'insensitive' } } },
        { student: { firstName: { contains: f.q, mode: 'insensitive' } } },
        { student: { lastName: { contains: f.q, mode: 'insensitive' } } },
      ],
    });
  }
  if (and.length) where.AND = and;
  const today = todayIso();
  const [rows, total, sums] = await Promise.all([
    db.payment.findMany({ where, select: PAYMENT_SELECT, orderBy: [{ paidAt: 'desc' }, { receiptNumber: 'desc' }], skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    db.payment.count({ where }),
    db.payment.groupBy({ by: ['currency'], where: { AND: [where, { voidedAt: null }] }, _sum: { amountCents: true }, _count: { _all: true } }),
  ]);
  return {
    payments: rows.map((p) => paymentOut(p, today)),
    total,
    page: f.page,
    pageSize: f.pageSize,
    totals: sums.map((s) => ({ currency: s.currency, receivedCents: s._sum.amountCents ?? 0, count: s._count._all })),
  };
}

/** A receipt: staff, or the student's own family (404 for anyone else). */
export async function getPayment(req, id) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const p = await db.payment.findFirst({ where: { id }, select: PAYMENT_SELECT });
  const missing = notFound('Receipt not found');
  if (!p) throw missing;
  await assertCanSeeStudent(req, settings, p.studentId, missing);
  const [school, enrolment, open] = await Promise.all([
    getSettings(db, req.schoolId),
    db.enrollment.findFirst({ where: { studentId: p.studentId }, orderBy: { enrolledAt: 'desc' }, select: { class: { select: { name: true } } } }),
    db.invoice.groupBy({ by: ['currency'], where: { studentId: p.studentId, status: { in: OPEN } }, _sum: { totalCents: true, amountPaidCents: true, adjustmentCents: true } }),
  ]);
  return {
    receipt: { ...paymentOut(p), studentClass: enrolment?.class.name ?? null },
    /** What the student still owes overall, per currency, right now. */
    studentBalances: open.map((s) => ({ currency: s.currency, balanceCents: (s._sum.totalCents ?? 0) - (s._sum.amountPaidCents ?? 0) - (s._sum.adjustmentCents ?? 0) })),
    branding: getDocumentBranding(school, 'fee_receipt'),
    school: { address: school.address, phone: school.phone, email: school.email },
    access: access(user, settings),
  };
}

// ---------------------------------------------------------------------------
// Adjustments (discounts, scholarships, bursaries, waivers, credits)
// ---------------------------------------------------------------------------

export async function listAdjustments(req, f) {
  const { db } = req;
  const where = {};
  if (f.status) where.status = f.status;
  if (f.studentId) where.studentId = f.studentId;
  if (f.q) {
    where.OR = [
      { invoice: { invoiceNumber: { contains: f.q, mode: 'insensitive' } } },
      { student: { firstName: { contains: f.q, mode: 'insensitive' } } },
      { student: { lastName: { contains: f.q, mode: 'insensitive' } } },
      { student: { admissionNumber: { contains: f.q, mode: 'insensitive' } } },
    ];
  }
  const [rows, total, pending] = await Promise.all([
    db.feeAdjustment.findMany({ where, select: ADJUSTMENT_SELECT, orderBy: { createdAt: 'desc' }, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    db.feeAdjustment.count({ where }),
    db.feeAdjustment.count({ where: { status: 'pending' } }),
  ]);
  return { adjustments: rows.map(adjustmentOut), total, pending, page: f.page, pageSize: f.pageSize };
}

async function applyAdjustment(tx, adj, user) {
  await moveInvoice(tx, adj.invoiceId, { adjusted: adj.amountCents });
  const res = await tx.feeAdjustment.updateMany({ where: { id: adj.id, status: 'pending' }, data: { status: 'approved', decidedAt: new Date(), decidedById: user.id, decisionNote: adj.note ?? null } });
  if (!res.count) throw conflict('ADJUSTMENT_CHANGED', 'This adjustment was decided by someone else a moment ago');
}

function adjustmentTooLarge(err) {
  if (err?.code === 'INVOICE_CHANGED' || String(err?.message ?? '').includes('Invoice_balance_check')) {
    return conflict('ADJUSTMENT_TOO_LARGE', 'The adjustment is more than the invoice still owes. Lower the amount.');
  }
  return null;
}

/** Bursars request (pending); an admin's own adjustment is approved at once. */
export async function createAdjustment(req, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const a = access(user, settings);
  const inv = await db.invoice.findFirst({ where: { id: data.invoiceId }, select: { ...INVOICE_SELECT, items: { select: { id: true } } } });
  if (!inv) throw validation('invoiceId', 'Choose an invoice from the list');
  if (!OPEN.includes(inv.status)) throw conflict('INVOICE_NOT_OPEN', `Adjustments apply to unpaid issued invoices; ${inv.invoiceNumber} is ${inv.status.replace('_', ' ')}.`);
  if (data.invoiceItemId && !inv.items.some((i) => i.id === data.invoiceItemId)) throw validation('invoiceItemId', 'Choose a line of this invoice');
  const balance = inv.totalCents - inv.amountPaidCents - inv.adjustmentCents;
  if (data.amountCents > balance) throw conflict('ADJUSTMENT_TOO_LARGE', `${inv.invoiceNumber} only has ${money(balance, inv.currency)} left to pay.`, { fieldErrors: { amountCents: ['More than the balance'] } });
  const id = newId();
  const label = ADJUSTMENT_KIND_LABELS[data.kind];
  const studentName = studentOut(inv.student).name;
  try {
    await db.$transaction(async (tx) => {
      await tx.feeAdjustment.create({ data: { id, studentId: inv.studentId, invoiceId: inv.id, invoiceItemId: data.invoiceItemId, kind: data.kind, currency: inv.currency, amountCents: data.amountCents, reason: data.reason, requestedById: user.id }, select: { id: true } });
      if (a.canApprove) await applyAdjustment(tx, { id, invoiceId: inv.id, amountCents: data.amountCents }, user);
      await log(tx, user, a.canApprove ? 'fees.adjustment_approved' : 'fees.adjustment_requested', 'invoice', inv.id, `${a.canApprove ? 'Applied' : 'Requested'} ${label.toLowerCase()} of ${money(data.amountCents, inv.currency)} on ${inv.invoiceNumber} (${studentName}): ${data.reason}`);
    });
  } catch (err) {
    throw adjustmentTooLarge(err) ?? err;
  }
  if (a.canApprove) await notifyAdjusted(db, settings, { id, studentId: inv.studentId, kind: data.kind, amountCents: data.amountCents, currency: inv.currency, invoiceNumber: inv.invoiceNumber });
  return { adjustment: adjustmentOut(await db.feeAdjustment.findFirst({ where: { id }, select: ADJUSTMENT_SELECT })) };
}

function notifyAdjusted(db, settings, adj) {
  return notifyFamilies(db, settings, [{ studentId: adj.studentId, key: `fee:adjustment:${adj.id}`, title: `${ADJUSTMENT_KIND_LABELS[adj.kind]} applied: ${money(adj.amountCents, adj.currency)}`, body: `Invoice ${adj.invoiceNumber} was reduced by ${money(adj.amountCents, adj.currency)}.`, link: '/fees' }]);
}

async function loadAdjustment(db, id) {
  const adj = await db.feeAdjustment.findFirst({ where: { id }, select: { ...ADJUSTMENT_SELECT, invoice: { select: { id: true, invoiceNumber: true, status: true } } } });
  if (!adj) throw notFound('Adjustment not found');
  return adj;
}

export async function decideAdjustment(req, id, approve, { note }) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const adj = await loadAdjustment(db, id);
  if (adj.status !== 'pending') throw conflict('ADJUSTMENT_CHANGED', `This adjustment is already ${adj.status}`);
  const summary = `${approve ? 'Approved' : 'Rejected'} ${ADJUSTMENT_KIND_LABELS[adj.kind].toLowerCase()} of ${money(adj.amountCents, adj.currency)} on ${adj.invoice.invoiceNumber}${note ? `: ${note}` : ''}`;
  try {
    await db.$transaction(async (tx) => {
      if (approve) await applyAdjustment(tx, { id, invoiceId: adj.invoiceId, amountCents: adj.amountCents, note }, user);
      else {
        const res = await tx.feeAdjustment.updateMany({ where: { id, status: 'pending' }, data: { status: 'rejected', decidedAt: new Date(), decidedById: user.id, decisionNote: note } });
        if (!res.count) throw conflict('ADJUSTMENT_CHANGED', 'This adjustment was decided by someone else a moment ago');
      }
      await log(tx, user, approve ? 'fees.adjustment_approved' : 'fees.adjustment_rejected', 'invoice', adj.invoiceId, summary);
    });
  } catch (err) {
    throw (approve && adjustmentTooLarge(err)) || err;
  }
  if (approve) await notifyAdjusted(db, settings, { id, studentId: adj.studentId, kind: adj.kind, amountCents: adj.amountCents, currency: adj.currency, invoiceNumber: adj.invoice.invoiceNumber });
  return { adjustment: adjustmentOut(await db.feeAdjustment.findFirst({ where: { id }, select: ADJUSTMENT_SELECT })) };
}

/** Admins: undo an approved adjustment (the balance goes back up). */
export async function reverseAdjustment(req, id, { reason }) {
  const { db, user } = req;
  const adj = await loadAdjustment(db, id);
  if (adj.status !== 'approved') throw conflict('ADJUSTMENT_CHANGED', 'Only approved adjustments can be reversed');
  if (adj.invoice.status === 'cancelled') throw conflict('INVOICE_CANCELLED', 'The invoice is cancelled');
  await db.$transaction(async (tx) => {
    const res = await tx.feeAdjustment.updateMany({ where: { id, status: 'approved' }, data: { status: 'reversed', reversedAt: new Date(), reversedById: user.id, reverseReason: reason } });
    if (!res.count) throw conflict('ADJUSTMENT_CHANGED', 'This adjustment changed a moment ago');
    await moveInvoice(tx, adj.invoiceId, { adjusted: -adj.amountCents, requireOpen: false });
    await log(tx, user, 'fees.adjustment_reversed', 'invoice', adj.invoiceId, `Reversed ${ADJUSTMENT_KIND_LABELS[adj.kind].toLowerCase()} of ${money(adj.amountCents, adj.currency)} on ${adj.invoice.invoiceNumber}: ${reason}`);
  });
  return { adjustment: adjustmentOut(await db.feeAdjustment.findFirst({ where: { id }, select: ADJUSTMENT_SELECT })) };
}

