// Fees & Payments: invoices. Made from a fee structure for the students it
// applies to (whole structure, a class, a grade or picked students), or by hand
// for one student. Lines are frozen copies of the fees. One invoice per student
// per structure (a partial unique index holds this even for simultaneous
// requests) unless an additional invoice is asked for. Drafts can be edited or
// deleted; issued invoices are only ever cancelled (with a reason, and only
// while no payment stands against them).
import { randomBytes } from 'node:crypto';
import { getDocumentBranding, formatMoney } from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { validation } from '../lib/placement.js';
import { getSettings } from './settings.js';
import {
  ADJUSTMENT_SELECT,
  INVOICE_SELECT,
  access,
  addDaysIso,
  adjustmentOut,
  assertCanSeeStudent,
  assertCurrency,
  dateOnly,
  invoiceOut,
  iso,
  loadFeeSettings,
  log,
  nextNumbers,
  notifyFamilies,
  plural,
  studentOut,
  todayIso,
  userName,
  withNumberRetry,
} from './feeCommon.js';

const newId = () => `c${randomBytes(12).toString('hex')}`;
const money = (c, cur) => formatMoney(c, cur);

// ---------------------------------------------------------------------------
// Generation from a fee structure
// ---------------------------------------------------------------------------

async function loadStructureForInvoicing(db, id) {
  const s = await db.feeStructure.findFirst({
    where: { id },
    include: {
      items: { orderBy: { sortOrder: 'asc' }, include: { feeItem: { select: { name: true } } } },
      term: { select: { id: true, name: true, academicYearId: true, academicYear: { select: { name: true, archivedAt: true } } } },
      class: { select: { id: true, name: true } },
      level: { select: { id: true, name: true } },
    },
  });
  if (!s) throw validation('structureId', 'Choose a fee structure from the list');
  if (s.term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', `${s.term.academicYear.name} is archived`);
  if (!s.isActive) throw conflict('FEE_STRUCTURE_INACTIVE', `${s.name} is inactive. Make it active to invoice from it.`);
  return s;
}

/**
 * Who would be invoiced and who is skipped (with why), plus the lines and dates.
 * Pure reads; generateInvoices saves it.
 */
async function planInvoices(req, data, settings) {
  const { db } = req;
  const s = await loadStructureForInvoicing(db, data.structureId);
  assertCurrency(settings, s.currency, 'structureId');
  const optional = new Set(data.optionalFeeItemIds);
  for (const id of optional) {
    if (!s.items.some((i) => i.isOptional && i.feeItemId === id)) throw validation('optionalFeeItemIds', 'Optional charges must be optional fees of this structure');
  }
  const lines = s.items.filter((i) => !i.isOptional || optional.has(i.feeItemId)).map((i, n) => ({ feeItemId: i.feeItemId, description: i.feeItem.name, amountCents: i.amountCents, isOptional: i.isOptional, sortOrder: n }));
  const totalCents = lines.reduce((sum, l) => sum + l.amountCents, 0);
  if (!lines.length) throw validation('optionalFeeItemIds', 'This structure has only optional fees: choose at least one');

  const issueDate = data.issueDate ?? todayIso();
  const dueDate = data.dueDate ?? iso(s.dueDate) ?? addDaysIso(issueDate, settings.defaultDueDays);
  if (dueDate < issueDate) throw validation('dueDate', 'The due date must be on or after the issue date');

  // Students the structure applies to: enrolled in its year, in its class / grade.
  const targetWhere = { academicYearId: s.term.academicYearId, student: { archivedAt: null } };
  if (s.classId) targetWhere.classId = s.classId;
  else if (s.levelId) targetWhere.class = { levelId: s.levelId };
  if (data.scope === 'class') targetWhere.classId = s.classId && s.classId !== data.classId ? '__none__' : data.classId;
  if (data.scope === 'level') targetWhere.class = { ...(targetWhere.class ?? {}), levelId: data.levelId };
  if (data.scope === 'students') targetWhere.studentId = { in: data.studentIds };
  const enrolled = await db.enrollment.findMany({
    where: targetWhere,
    select: { studentId: true, classId: true, class: { select: { name: true, levelId: true } }, student: { select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, archivedAt: true } } },
    orderBy: [{ class: { name: 'asc' } }, { student: { lastName: 'asc' } }, { student: { firstName: 'asc' } }],
  });
  const existing = enrolled.length
    ? await db.invoice.findMany({ where: { structureId: s.id, studentId: { in: enrolled.map((e) => e.studentId) }, status: { not: 'cancelled' } }, select: { studentId: true, invoiceNumber: true } })
    : [];
  const has = new Map();
  for (const e of existing) has.set(e.studentId, [...(has.get(e.studentId) ?? []), e.invoiceNumber]);

  const rows = enrolled.map((e) => {
    const already = has.get(e.studentId);
    const base = { student: studentOut(e.student), studentId: e.studentId, classId: e.classId, className: e.class.name };
    if (!already) return { ...base, action: 'create' };
    if (data.allowAdditional) return { ...base, action: 'additional', existing: already };
    return { ...base, action: 'skip', existing: already, reason: `Already invoiced (${already.join(', ')})` };
  });
  // Picked students who aren't in this structure's class / grade or not enrolled this year.
  if (data.scope === 'students') {
    const found = new Set(enrolled.map((e) => e.studentId));
    const missing = data.studentIds.filter((id) => !found.has(id));
    if (missing.length) {
      const students = await db.student.findMany({ where: { id: { in: missing } }, select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, archivedAt: true } });
      for (const st of students) rows.push({ student: studentOut(st), studentId: st.id, classId: null, className: null, action: 'skip', reason: st.archivedAt ? 'Archived student' : `Not in ${s.class?.name ?? s.level?.name ?? 'a class'} in ${s.term.academicYear.name}` });
      if (students.length < missing.length) throw validation('studentIds', 'Some students were not found');
    }
  }
  return { structure: s, lines, totalCents, issueDate, dueDate, rows };
}

export async function generateInvoices(req, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const plan = await planInvoices(req, data, settings);
  const { structure: s, lines, totalCents, issueDate, dueDate, rows } = plan;
  const toMake = rows.filter((r) => r.action !== 'skip');
  const summary = {
    structure: { id: s.id, name: s.name, appliesTo: s.class?.name ?? s.level?.name ?? 'Whole school', term: s.term.name, academicYear: s.term.academicYear.name },
    currency: s.currency,
    lines: lines.map(({ feeItemId, description, amountCents, isOptional }) => ({ feeItemId, description, amountCents, isOptional })),
    totalCents,
    issueDate,
    dueDate,
    students: rows.map(({ studentId, classId, ...r }) => r),
    counts: { create: rows.filter((r) => r.action === 'create').length, additional: rows.filter((r) => r.action === 'additional').length, skip: rows.filter((r) => r.action === 'skip').length },
    /** Everything that would be invoiced, in the structure's currency. */
    grandTotalCents: totalCents * toMake.length,
  };
  if (data.dryRun) return { preview: summary };
  if (!toMake.length) throw conflict('NOTHING_TO_INVOICE', 'Every student here already has an invoice from this structure (or none is enrolled).');

  const issued = data.issue;
  const now = new Date();
  const created = await withNumberRetry(async () => {
    const numbers = await nextNumbers(db.invoice, 'invoiceNumber', settings.invoicePrefix, issueDate.slice(0, 4), toMake.length);
    const invoices = toMake.map((r, i) => ({
      id: newId(),
      invoiceNumber: numbers[i],
      studentId: r.studentId,
      termId: s.termId,
      structureId: s.id,
      classId: r.classId,
      currency: s.currency,
      issueDate: dateOnly(issueDate),
      dueDate: dateOnly(dueDate),
      status: issued ? 'issued' : 'draft',
      isAdditional: r.action === 'additional',
      totalCents,
      note: data.note,
      createdById: user.id,
      ...(issued ? { issuedAt: now, issuedById: user.id } : {}),
    }));
    try {
      await db.$transaction([
        db.invoice.createMany({ data: invoices }),
        db.invoiceItem.createMany({ data: invoices.flatMap((inv) => lines.map((l) => ({ ...l, invoiceId: inv.id }))) }),
        log(db, user, issued ? 'fees.invoices_issued' : 'fees.invoices_drafted', 'fee_structure', s.id, `${issued ? 'Issued' : 'Drafted'} ${plural(invoices.length, 'invoice')} from ${s.name} (${s.term.name}, ${s.term.academicYear.name}), ${money(totalCents, s.currency)} each`),
      ]);
    } catch (err) {
      if (err?.code === 'P2002' && !String(err?.meta?.target ?? '').includes('invoiceNumber')) {
        throw conflict('INVOICE_EXISTS', 'Some of these students were invoiced from this structure a moment ago. Preview again.');
      }
      throw err;
    }
    return invoices;
  }, 'invoiceNumber');

  const notified = issued ? await notifyIssued(db, settings, created.map((c) => ({ ...c, termName: s.term.name }))) : 0;
  return { created: created.length, issued: issued ? created.length : 0, skipped: summary.counts.skip, notified, invoiceIds: created.map((c) => c.id), preview: summary };
}

function notifyIssued(db, settings, invoices) {
  return notifyFamilies(
    db,
    settings,
    invoices.map((inv) => ({
      studentId: inv.studentId,
      key: `fee:invoice:${inv.id}:issued`,
      title: `New invoice ${inv.invoiceNumber}: ${money(inv.totalCents, inv.currency)}`,
      body: `${inv.studentName ? `${inv.studentName}: ` : ''}${inv.termName ? `${inv.termName} fees. ` : ''}Amount due ${money(inv.totalCents - (inv.amountPaidCents ?? 0) - (inv.adjustmentCents ?? 0), inv.currency)}${inv.dueDate ? `, due ${iso(inv.dueDate)}` : ''}.`,
      link: `/fees/invoices/${inv.id}`,
    })),
  );
}

// ---------------------------------------------------------------------------
// Manual invoices, drafts and issuing
// ---------------------------------------------------------------------------

async function checkLines(db, items) {
  const ids = [...new Set(items.map((i) => i.feeItemId).filter(Boolean))];
  if (!ids.length) return;
  const found = await db.feeItem.findMany({ where: { id: { in: ids } }, select: { id: true } });
  const ok = new Set(found.map((f) => f.id));
  items.forEach((it, i) => {
    if (it.feeItemId && !ok.has(it.feeItemId)) throw validation(`items.${i}.feeItemId`, 'Choose a fee item from the list');
  });
}

export async function createManualInvoice(req, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertCurrency(settings, data.currency);
  const [student, term] = await Promise.all([
    db.student.findFirst({ where: { id: data.studentId }, select: { id: true, archivedAt: true, firstName: true, lastName: true } }),
    db.term.findFirst({ where: { id: data.termId }, select: { id: true, name: true, academicYearId: true, academicYear: { select: { name: true, archivedAt: true } } } }),
  ]);
  if (!student) throw validation('studentId', 'Choose a student from the list');
  if (student.archivedAt) throw validation('studentId', 'This student is archived');
  if (!term) throw validation('termId', 'Choose a term from the list');
  if (term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', `${term.academicYear.name} is archived`);
  await checkLines(db, data.items);
  const enrolment = await db.enrollment.findFirst({ where: { studentId: student.id, academicYearId: term.academicYearId }, select: { classId: true } });
  const issueDate = data.issueDate ?? todayIso();
  const dueDate = data.dueDate ?? addDaysIso(issueDate, settings.defaultDueDays);
  const totalCents = data.items.reduce((s, i) => s + i.amountCents, 0);
  const id = newId();
  const now = new Date();
  const inv = await withNumberRetry(async () => {
    const [number] = await nextNumbers(db.invoice, 'invoiceNumber', settings.invoicePrefix, issueDate.slice(0, 4));
    const row = {
      id, invoiceNumber: number, studentId: student.id, termId: term.id, classId: enrolment?.classId ?? null, currency: data.currency,
      issueDate: dateOnly(issueDate), dueDate: dateOnly(dueDate), status: data.issue ? 'issued' : 'draft', totalCents, note: data.note, createdById: user.id,
      ...(data.issue ? { issuedAt: now, issuedById: user.id } : {}),
    };
    await db.$transaction([
      db.invoice.create({ data: row }),
      db.invoiceItem.createMany({ data: data.items.map((l, i) => ({ invoiceId: id, feeItemId: l.feeItemId, description: l.description, amountCents: l.amountCents, sortOrder: i })) }),
      log(db, user, data.issue ? 'fees.invoice_issued' : 'fees.invoice_drafted', 'invoice', id, `${data.issue ? 'Issued' : 'Drafted'} invoice ${number} for ${student.firstName} ${student.lastName}: ${money(totalCents, data.currency)}`),
    ]);
    return row;
  }, 'invoiceNumber');
  if (data.issue) await notifyIssued(db, settings, [{ ...inv, termName: term.name, studentName: `${student.firstName} ${student.lastName}` }]);
  return getInvoice(req, id);
}

export async function updateDraft(req, id, data) {
  const { db, user } = req;
  const inv = await db.invoice.findFirst({ where: { id }, select: { id: true, status: true, invoiceNumber: true, issueDate: true, dueDate: true, currency: true } });
  if (!inv) throw notFound('Invoice not found');
  if (inv.status !== 'draft') throw conflict('INVOICE_NOT_DRAFT', 'Only draft invoices can be changed. Cancel an issued invoice and make a new one instead.');
  const issueDate = data.issueDate ?? iso(inv.issueDate);
  const dueDate = data.dueDate ?? iso(inv.dueDate);
  if (dueDate && dueDate < issueDate) throw validation('dueDate', 'The due date must be on or after the issue date');
  if (data.items) await checkLines(db, data.items);
  const ops = [
    db.invoice.updateMany({
      where: { id, status: 'draft' },
      data: { issueDate: dateOnly(issueDate), dueDate: dateOnly(dueDate), note: data.note, ...(data.items ? { totalCents: data.items.reduce((s, i) => s + i.amountCents, 0) } : {}) },
    }),
  ];
  if (data.items) {
    ops.push(db.invoiceItem.deleteMany({ where: { invoiceId: id } }));
    ops.push(db.invoiceItem.createMany({ data: data.items.map((l, i) => ({ invoiceId: id, feeItemId: l.feeItemId, description: l.description, amountCents: l.amountCents, sortOrder: i })) }));
  }
  ops.push(log(db, user, 'fees.invoice_updated', 'invoice', id, `Changed draft invoice ${inv.invoiceNumber}`));
  await db.$transaction(ops);
  return getInvoice(req, id);
}

export async function issueInvoices(req, { invoiceIds, notify }) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const drafts = await db.invoice.findMany({ where: { id: { in: invoiceIds }, status: 'draft' }, select: { id: true, invoiceNumber: true, studentId: true, totalCents: true, currency: true, dueDate: true, issueDate: true, term: { select: { name: true } }, student: { select: { firstName: true, lastName: true } } } });
  if (!drafts.length) throw conflict('NOTHING_TO_ISSUE', 'None of these invoices is a draft');
  const today = todayIso();
  const late = drafts.find((d) => d.dueDate && iso(d.dueDate) < today);
  const now = new Date();
  const ids = drafts.map((d) => d.id);
  const [res] = await db.$transaction([
    db.invoice.updateMany({ where: { id: { in: ids }, status: 'draft' }, data: { status: 'issued', issuedAt: now, issuedById: user.id } }),
    log(db, user, 'fees.invoices_issued', 'invoice', ids.length === 1 ? ids[0] : null, ids.length === 1 ? `Issued invoice ${drafts[0].invoiceNumber}` : `Issued ${plural(ids.length, 'invoice')}`),
  ]);
  const notified = notify ? await notifyIssued(db, settings, drafts.map((d) => ({ ...d, termName: d.term.name, studentName: `${d.student.firstName} ${d.student.lastName}` }))) : 0;
  return { issued: res.count, notified, warning: late ? `Some invoices were already past their due date (${iso(late.dueDate)}) and show as overdue.` : null };
}

export async function deleteDraft(req, id) {
  const { db, user } = req;
  const inv = await db.invoice.findFirst({ where: { id }, select: { status: true, invoiceNumber: true, amountPaidCents: true } });
  if (!inv) throw notFound('Invoice not found');
  if (inv.status !== 'draft' || inv.amountPaidCents) throw conflict('INVOICE_NOT_DRAFT', 'Only drafts can be deleted. Issued invoices are kept and cancelled instead.');
  await db.$transaction([
    db.invoiceItem.deleteMany({ where: { invoiceId: id } }),
    db.invoice.deleteMany({ where: { id, status: 'draft' } }),
    log(db, user, 'fees.invoice_deleted', 'invoice', id, `Deleted draft invoice ${inv.invoiceNumber}`),
  ]);
}

/** Admins. Only without payments standing against it; pending adjustments are rejected with it. */
export async function cancelInvoice(req, id, { reason }) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const inv = await db.invoice.findFirst({ where: { id }, select: { id: true, status: true, invoiceNumber: true, amountPaidCents: true, studentId: true, totalCents: true, currency: true } });
  if (!inv) throw notFound('Invoice not found');
  if (inv.status === 'cancelled') throw conflict('INVOICE_CANCELLED', 'This invoice is already cancelled');
  if (inv.status === 'draft') throw conflict('INVOICE_NOT_ISSUED', 'Drafts are deleted, not cancelled');
  if (inv.amountPaidCents > 0) throw conflict('INVOICE_HAS_PAYMENTS', `Payments of ${money(inv.amountPaidCents, inv.currency)} stand against ${inv.invoiceNumber}. Reverse them first if they were recorded by mistake.`);
  const now = new Date();
  const [res] = await db.$transaction([
    db.invoice.updateMany({ where: { id, status: { in: ['issued', 'partially_paid', 'paid'] }, amountPaidCents: 0 }, data: { status: 'cancelled', cancelledAt: now, cancelledById: user.id, cancelReason: reason } }),
    db.feeAdjustment.updateMany({ where: { invoiceId: id, status: 'pending' }, data: { status: 'rejected', decidedAt: now, decidedById: user.id, decisionNote: 'Invoice cancelled' } }),
    log(db, user, 'fees.invoice_cancelled', 'invoice', id, `Cancelled invoice ${inv.invoiceNumber}: ${reason}`),
  ]);
  if (!res.count) throw conflict('INVOICE_CHANGED', 'The invoice changed while you were cancelling it. Refresh and try again.');
  await notifyFamilies(db, settings, [{ studentId: inv.studentId, key: `fee:invoice:${id}:cancelled`, title: `Invoice ${inv.invoiceNumber} cancelled`, body: `Invoice ${inv.invoiceNumber} (${money(inv.totalCents, inv.currency)}) was cancelled: ${reason}`, link: '/fees' }]);
  return getInvoice(req, id);
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** Prisma filter for invoice list filters (status "overdue" is worked out). */
export function invoiceWhere(f, today = todayIso()) {
  const where = {};
  const and = [];
  if (f.termId) where.termId = f.termId;
  else if (f.academicYearId) where.term = { academicYearId: f.academicYearId };
  if (f.classId) where.classId = f.classId;
  if (f.levelId) where.class = { levelId: f.levelId };
  if (f.structureId) where.structureId = f.structureId;
  if (f.studentId) where.studentId = f.studentId;
  if (f.currency) where.currency = f.currency;
  if (f.from) and.push({ issueDate: { gte: dateOnly(f.from) } });
  if (f.to) and.push({ issueDate: { lte: dateOnly(f.to) } });
  const past = { dueDate: { lt: dateOnly(today) } };
  const notPast = { OR: [{ dueDate: null }, { dueDate: { gte: dateOnly(today) } }] };
  if (f.status === 'overdue') and.push({ status: { in: ['issued', 'partially_paid'] } }, past);
  else if (f.status === 'issued' || f.status === 'partially_paid') and.push({ status: f.status }, notPast);
  else if (f.status) where.status = f.status;
  if (f.q) {
    const q = f.q;
    and.push({
      OR: [
        { invoiceNumber: { contains: q, mode: 'insensitive' } },
        { student: { admissionNumber: { contains: q, mode: 'insensitive' } } },
        { student: { firstName: { contains: q, mode: 'insensitive' } } },
        { student: { lastName: { contains: q, mode: 'insensitive' } } },
      ],
    });
  }
  if (and.length) where.AND = and;
  return where;
}

export async function listInvoices(req, f) {
  const { db } = req;
  const today = todayIso();
  const where = invoiceWhere(f, today);
  const [rows, total, sums] = await Promise.all([
    db.invoice.findMany({ where, select: INVOICE_SELECT, orderBy: [{ issueDate: 'desc' }, { invoiceNumber: 'desc' }], skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    db.invoice.count({ where }),
    db.invoice.groupBy({ by: ['currency'], where: { AND: [where, { status: { notIn: ['draft', 'cancelled'] } }] }, _sum: { totalCents: true, amountPaidCents: true, adjustmentCents: true } }),
  ]);
  return {
    invoices: rows.map((r) => invoiceOut(r, today)),
    total,
    page: f.page,
    pageSize: f.pageSize,
    /** Per currency, never added across currencies. Drafts and cancelled left out. */
    totals: sums.map((s) => ({ currency: s.currency, invoicedCents: s._sum.totalCents ?? 0, paidCents: s._sum.amountPaidCents ?? 0, adjustedCents: s._sum.adjustmentCents ?? 0, balanceCents: (s._sum.totalCents ?? 0) - (s._sum.amountPaidCents ?? 0) - (s._sum.adjustmentCents ?? 0) })),
  };
}

export async function getInvoice(req, id) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  const a = access(user, settings);
  const inv = await db.invoice.findFirst({
    where: { id },
    select: {
      ...INVOICE_SELECT,
      createdBy: { select: { firstName: true, lastName: true, username: true } },
      issuedBy: { select: { firstName: true, lastName: true, username: true } },
      cancelledBy: { select: { firstName: true, lastName: true, username: true } },
      items: { orderBy: { sortOrder: 'asc' }, select: { id: true, feeItemId: true, description: true, amountCents: true, isOptional: true } },
      allocations: { select: { amountCents: true, payment: { select: { id: true, receiptNumber: true, paidAt: true, method: true, reference: true, voidedAt: true, createdAt: true } } } },
      adjustments: { select: ADJUSTMENT_SELECT, orderBy: { createdAt: 'asc' } },
    },
  });
  const missing = notFound('Invoice not found');
  if (!inv) throw missing;
  // Families: issued invoices of their own children only (drafts never).
  await assertCanSeeStudent(req, settings, inv.studentId, missing);
  if (!a.isStaff && inv.status === 'draft') throw missing;

  const [school, history] = await Promise.all([
    getSettings(db, req.schoolId),
    a.isStaff ? db.activityLog.findMany({ where: { entity: 'invoice', entityId: id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, summary: true, createdAt: true, actor: { select: { firstName: true, lastName: true, username: true } } } }) : [],
  ]);
  const branding = getDocumentBranding(school, 'fee_receipt');
  return {
    invoice: {
      ...invoiceOut(inv),
      items: inv.items,
      payments: inv.allocations
        .map((al) => ({ id: al.payment.id, receiptNumber: al.payment.receiptNumber, paidAt: iso(al.payment.paidAt), method: al.payment.method, reference: al.payment.reference, amountCents: al.amountCents, voided: Boolean(al.payment.voidedAt) }))
        .sort((x, y) => (x.paidAt < y.paidAt ? -1 : 1)),
      adjustments: inv.adjustments.map(adjustmentOut).filter((ad) => a.isStaff || ad.status === 'approved' || ad.status === 'reversed'),
      createdBy: userName(inv.createdBy),
      issuedBy: userName(inv.issuedBy),
      cancelledBy: userName(inv.cancelledBy),
    },
    branding: { ...branding, title: 'Invoice' },
    school: { address: school.address, phone: school.phone, email: school.email, registrationNumber: school.registrationNumber },
    history: history.map((h) => ({ id: h.id, summary: h.summary, at: h.createdAt, by: userName(h.actor) })),
    access: a,
  };
}

/** Open invoices of one student (record payment / adjustments), per currency, oldest first. */
export async function studentAccount(req, studentId) {
  const { db } = req;
  const settings = await loadFeeSettings(db);
  const student = await db.student.findFirst({
    where: { id: studentId },
    select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, archivedAt: true, enrollments: { orderBy: { enrolledAt: 'desc' }, take: 1, select: { class: { select: { name: true } }, academicYear: { select: { name: true } } } } },
  });
  if (!student) throw notFound('Student not found');
  const invoices = await db.invoice.findMany({ where: { studentId, status: { in: ['issued', 'partially_paid'] } }, select: INVOICE_SELECT, orderBy: [{ dueDate: 'asc' }, { issueDate: 'asc' }] });
  const today = todayIso();
  const open = invoices.map((i) => invoiceOut(i, today)).filter((i) => i.balanceCents > 0);
  const balances = {};
  for (const i of open) balances[i.currency] = (balances[i.currency] ?? 0) + i.balanceCents;
  return {
    student: { ...studentOut(student), class: student.enrollments[0]?.class.name ?? null, academicYear: student.enrollments[0]?.academicYear.name ?? null },
    openInvoices: open,
    balances: Object.entries(balances).map(([currency, balanceCents]) => ({ currency, balanceCents })),
    currencies: settings.allowedCurrencies,
  };
}

