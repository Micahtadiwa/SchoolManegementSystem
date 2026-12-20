// Fees & Payments: options, fee settings, fee items and fee structures.
// Structures are locked (amounts, currency, term and target) once an invoice
// that isn't cancelled was made from them: invoices keep frozen copies, and a
// change for later terms is made by copying the structure.
import { FEE_CATEGORY_LABELS, feeSettingsSchema } from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { getSchoolLevels, validation } from '../lib/placement.js';
import { resolveYear } from './exams.js';
import {
  access,
  assertConfigure,
  assertCurrency,
  dateOnly,
  feeItemOut,
  iso,
  loadFeeSettings,
  log,
  userName,
} from './feeCommon.js';

// ---------------------------------------------------------------------------
// Options and settings
// ---------------------------------------------------------------------------

export async function getOptions(req, { academicYearId }) {
  const { db, user } = req;
  const [settings, years, year, levels, feeItems, school] = await Promise.all([
    loadFeeSettings(db),
    db.academicYear.findMany({ orderBy: { startDate: 'desc' }, include: { terms: { orderBy: { number: 'asc' } } } }),
    resolveYear(db, academicYearId),
    getSchoolLevels(db),
    db.feeItem.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }),
    db.school.findFirst({ select: { name: true } }),
  ]);
  const [classes, structures] = year
    ? await Promise.all([
        db.schoolClass.findMany({ where: { academicYearId: year.id }, orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }], select: { id: true, name: true, levelId: true, archivedAt: true, level: { select: { name: true } } } }),
        db.feeStructure.findMany({ where: { term: { academicYearId: year.id } }, orderBy: [{ term: { number: 'asc' } }, { name: 'asc' }], select: { id: true, name: true, termId: true, levelId: true, classId: true, currency: true, isActive: true, dueDate: true } }),
      ])
    : [[], []];
  return {
    access: access(user, settings),
    settings,
    school: { name: school?.name ?? '', currency: settings.mainCurrency },
    currencies: settings.allowedCurrencies,
    yearId: year?.id ?? null,
    years: years.map((y) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent, archivedAt: y.archivedAt, terms: y.terms.map((t) => ({ id: t.id, name: t.name, number: t.number, isCurrent: t.isCurrent, startDate: iso(t.startDate), endDate: iso(t.endDate) })) })),
    levels: levels.filter((l) => l.isActive).map((l) => ({ id: l.id, name: l.name, phase: l.phase })),
    classes: classes.map((c) => ({ id: c.id, name: c.name, levelId: c.levelId, levelName: c.level.name, archived: Boolean(c.archivedAt) })),
    feeItems: feeItems.map(feeItemOut),
    structures: structures.map((s) => ({ ...s, dueDate: iso(s.dueDate) })),
  };
}

export async function getFeeSettings(req) {
  const settings = await loadFeeSettings(req.db);
  return { settings, access: access(req.user, settings) };
}

/** Admins. A currency still owed on (unpaid invoices) can't be removed. */
/** Who sees fee balances, for the activity log. */
const visibleTo = (s) => [s.guardiansSeeFees && 'parents', s.studentsSeeFees && 'students'].filter(Boolean).join(' and ') || 'staff only';

export async function saveFeeSettings(req, data) {
  const { db, user } = req;
  const before = await loadFeeSettings(db);
  const next = feeSettingsSchema.parse(data);
  const nowAllowed = next.currencies.length ? next.currencies : [before.mainCurrency];
  const dropped = before.allowedCurrencies.filter((c) => !nowAllowed.includes(c));
  if (dropped.length) {
    const open = await db.invoice.count({ where: { currency: { in: dropped }, status: { in: ['draft', 'issued', 'partially_paid'] } } });
    if (open) throw conflict('CURRENCY_IN_USE', `${dropped.join(', ')} still has ${open} unpaid or draft invoice${open === 1 ? '' : 's'}. Settle or cancel them before removing it.`);
  }
  await db.$transaction([
    db.schoolSettings.updateMany({ data: { fees: next } }),
    log(db, user, 'fees.settings_updated', 'fee_settings', null, `Updated fee settings (currencies: ${nowAllowed.join(', ')}; balances shown to ${visibleTo(next)})`),
  ]);
  return getFeeSettings(req);
}

// ---------------------------------------------------------------------------
// Fee items
// ---------------------------------------------------------------------------

export async function listFeeItems(req) {
  const { db } = req;
  const items = await db.feeItem.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }], include: { _count: { select: { structureItems: true, invoiceItems: true } } } });
  return { items: items.map((f) => ({ ...feeItemOut(f), structures: f._count.structureItems, invoiceLines: f._count.invoiceItems })) };
}

async function assertNameFree(db, name, exceptId = null) {
  const clash = await db.feeItem.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (clash) throw conflict('FEE_ITEM_EXISTS', `There is already a fee item called "${name}"`, { fieldErrors: { name: ['Already used'] } });
}

export async function createFeeItem(req, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertConfigure(req, settings);
  assertCurrency(settings, data.currency);
  await assertNameFree(db, data.name);
  const item = await db.feeItem.create({ data });
  await log(db, user, 'fees.item_created', 'fee_item', item.id, `Added fee item ${item.name} (${FEE_CATEGORY_LABELS[item.category]})`);
  return { item: feeItemOut(item) };
}

export async function updateFeeItem(req, id, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertConfigure(req, settings);
  const old = await db.feeItem.findFirst({ where: { id } });
  if (!old) throw notFound('Fee item not found');
  if (data.currency !== old.currency) assertCurrency(settings, data.currency);
  if (data.name.toLowerCase() !== old.name.toLowerCase()) await assertNameFree(db, data.name, id);
  // Invoices keep their own copy of the name and amount, so editing an item never changes them.
  const item = await db.feeItem.update({ where: { id }, data });
  const what = old.isActive !== item.isActive ? (item.isActive ? 'Reactivated' : 'Deactivated') : 'Updated';
  await log(db, user, 'fees.item_updated', 'fee_item', id, `${what} fee item ${item.name}`);
  return { item: feeItemOut(item) };
}

export async function deleteFeeItem(req, id) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertConfigure(req, settings);
  const item = await db.feeItem.findFirst({ where: { id }, include: { _count: { select: { structureItems: true, invoiceItems: true } } } });
  if (!item) throw notFound('Fee item not found');
  if (item._count.structureItems || item._count.invoiceItems) throw conflict('FEE_ITEM_IN_USE', `${item.name} is used in fee structures or invoices. Deactivate it instead.`);
  await db.$transaction([db.feeItem.delete({ where: { id } }), log(db, user, 'fees.item_deleted', 'fee_item', id, `Deleted fee item ${item.name}`)]);
}

// ---------------------------------------------------------------------------
// Fee structures
// ---------------------------------------------------------------------------

const STRUCTURE_INCLUDE = {
  term: { select: { id: true, name: true, number: true, academicYearId: true, academicYear: { select: { id: true, name: true, archivedAt: true } } } },
  level: { select: { id: true, name: true } },
  class: { select: { id: true, name: true, levelId: true } },
  createdBy: { select: { firstName: true, lastName: true, username: true } },
  items: { orderBy: { sortOrder: 'asc' }, include: { feeItem: { select: { id: true, name: true, category: true, isActive: true } } } },
};

async function invoiceCounts(db, ids) {
  if (!ids.length) return new Map();
  const rows = await db.invoice.groupBy({ by: ['structureId', 'status'], where: { structureId: { in: ids } }, _count: { _all: true } });
  const out = new Map();
  for (const r of rows) {
    const c = out.get(r.structureId) ?? { active: 0, cancelled: 0 };
    if (r.status === 'cancelled') c.cancelled += r._count._all;
    else c.active += r._count._all;
    out.set(r.structureId, c);
  }
  return out;
}

function structureOut(s, counts) {
  const c = counts?.get(s.id) ?? { active: 0, cancelled: 0 };
  const total = s.items.filter((i) => !i.isOptional).reduce((sum, i) => sum + i.amountCents, 0);
  return {
    id: s.id,
    name: s.name,
    term: { id: s.term.id, name: s.term.name },
    academicYear: { id: s.term.academicYear.id, name: s.term.academicYear.name, archived: Boolean(s.term.academicYear.archivedAt) },
    level: s.level,
    class: s.class ? { id: s.class.id, name: s.class.name } : null,
    appliesTo: s.class ? s.class.name : s.level ? s.level.name : 'Whole school',
    currency: s.currency,
    dueDate: iso(s.dueDate),
    effectiveFrom: iso(s.effectiveFrom),
    effectiveTo: iso(s.effectiveTo),
    notes: s.notes,
    isActive: s.isActive,
    createdBy: userName(s.createdBy),
    createdAt: s.createdAt,
    items: s.items.map((i) => ({ id: i.id, feeItemId: i.feeItemId, name: i.feeItem.name, category: i.feeItem.category, categoryLabel: FEE_CATEGORY_LABELS[i.feeItem.category], feeItemActive: i.feeItem.isActive, amountCents: i.amountCents, isOptional: i.isOptional })),
    /** Compulsory charges only. */
    totalCents: total,
    optionalCents: s.items.filter((i) => i.isOptional).reduce((sum, i) => sum + i.amountCents, 0),
    invoices: c.active,
    cancelledInvoices: c.cancelled,
    /** Amounts, currency, term and target can't change once invoiced. */
    locked: c.active > 0,
  };
}

export async function listStructures(req, { academicYearId, termId }) {
  const { db } = req;
  const year = termId ? null : await resolveYear(db, academicYearId);
  const rows = await db.feeStructure.findMany({
    where: termId ? { termId } : year ? { term: { academicYearId: year.id } } : { id: '__none__' },
    orderBy: [{ term: { number: 'asc' } }, { name: 'asc' }],
    include: STRUCTURE_INCLUDE,
  });
  const counts = await invoiceCounts(db, rows.map((r) => r.id));
  return { structures: rows.map((r) => structureOut(r, counts)) };
}

export async function getStructure(req, id) {
  const { db } = req;
  const s = await db.feeStructure.findFirst({ where: { id }, include: STRUCTURE_INCLUDE });
  if (!s) throw notFound('Fee structure not found');
  return { structure: structureOut(s, await invoiceCounts(db, [id])) };
}

/** Checks the term, grade / class and fee items of a structure; returns the term. */
async function checkStructure(db, data) {
  const [term, levels, cls, items] = await Promise.all([
    db.term.findFirst({ where: { id: data.termId }, select: { id: true, name: true, academicYearId: true, academicYear: { select: { name: true, archivedAt: true } } } }),
    data.levelId ? getSchoolLevels(db) : null,
    data.classId ? db.schoolClass.findFirst({ where: { id: data.classId }, select: { id: true, academicYearId: true, archivedAt: true, name: true } }) : null,
    db.feeItem.findMany({ where: { id: { in: data.items.map((i) => i.feeItemId) } }, select: { id: true, name: true, isActive: true } }),
  ]);
  if (!term) throw validation('termId', 'Choose a term from the list');
  if (term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', `${term.academicYear.name} is archived`);
  if (data.levelId) {
    const level = levels.find((l) => l.id === data.levelId);
    if (!level?.isActive) throw validation('levelId', 'Choose a grade your school runs');
  }
  if (data.classId) {
    if (!cls || cls.academicYearId !== term.academicYearId) throw validation('classId', `Choose a class of ${term.academicYear.name}`);
    if (cls.archivedAt) throw validation('classId', `${cls.name} is archived`);
  }
  const byId = new Map(items.map((i) => [i.id, i]));
  data.items.forEach((it, i) => {
    const f = byId.get(it.feeItemId);
    if (!f) throw validation(`items.${i}.feeItemId`, 'Choose a fee item from the list');
    if (!f.isActive) throw validation(`items.${i}.feeItemId`, `${f.name} is deactivated`);
  });
  return term;
}

const structureData = (data) => ({
  name: data.name,
  termId: data.termId,
  levelId: data.levelId,
  classId: data.classId,
  currency: data.currency,
  dueDate: dateOnly(data.dueDate),
  effectiveFrom: dateOnly(data.effectiveFrom),
  effectiveTo: dateOnly(data.effectiveTo),
  notes: data.notes,
  isActive: data.isActive,
});
const itemRows = (items) => items.map((it, i) => ({ feeItemId: it.feeItemId, amountCents: it.amountCents, isOptional: it.isOptional, sortOrder: i }));

async function assertStructureNameFree(db, termId, name, exceptId = null) {
  const clash = await db.feeStructure.findFirst({ where: { termId, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (clash) throw conflict('FEE_STRUCTURE_EXISTS', `That term already has a fee structure called "${name}"`, { fieldErrors: { name: ['Already used in this term'] } });
}

export async function createStructure(req, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertConfigure(req, settings);
  assertCurrency(settings, data.currency);
  const term = await checkStructure(db, data);
  await assertStructureNameFree(db, data.termId, data.name);
  const s = await db.feeStructure.create({ data: { ...structureData(data), createdById: user.id, items: { create: itemRows(data.items) } }, select: { id: true } });
  await log(db, user, 'fees.structure_created', 'fee_structure', s.id, `Created fee structure ${data.name} (${term.name}, ${term.academicYear.name})`);
  return getStructure(req, s.id);
}

const sameItems = (a, b) =>
  a.length === b.length && a.every((x, i) => x.feeItemId === b[i].feeItemId && x.amountCents === b[i].amountCents && x.isOptional === b[i].isOptional);

export async function updateStructure(req, id, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertConfigure(req, settings);
  const old = await db.feeStructure.findFirst({ where: { id }, include: { items: { orderBy: { sortOrder: 'asc' } }, term: { select: { academicYear: { select: { archivedAt: true } } } } } });
  if (!old) throw notFound('Fee structure not found');
  if (old.term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', 'This fee structure belongs to an archived year');
  if (data.currency !== old.currency) assertCurrency(settings, data.currency);
  const term = await checkStructure(db, data);
  if (data.name.toLowerCase() !== old.name.toLowerCase() || data.termId !== old.termId) await assertStructureNameFree(db, data.termId, data.name, id);

  const invoiced = await db.invoice.count({ where: { structureId: id, status: { not: 'cancelled' } } });
  const feesChanged = !sameItems(old.items, data.items) || data.currency !== old.currency || data.termId !== old.termId || (data.levelId ?? null) !== old.levelId || (data.classId ?? null) !== old.classId;
  if (invoiced && feesChanged) {
    throw conflict('FEE_STRUCTURE_LOCKED', `${invoiced} invoice${invoiced === 1 ? ' was' : 's were'} made from this structure, so its fees, currency, term and class or grade can't change. Copy it to make a new structure, or cancel those invoices first.`);
  }
  await db.$transaction([
    db.feeStructure.update({ where: { id }, data: structureData(data) }),
    ...(feesChanged ? [db.feeStructureItem.deleteMany({ where: { structureId: id } }), db.feeStructureItem.createMany({ data: itemRows(data.items).map((r) => ({ ...r, structureId: id })) })] : []),
    log(db, user, 'fees.structure_updated', 'fee_structure', id, `Updated fee structure ${data.name} (${term.name})${feesChanged ? ': fees changed' : ''}`),
  ]);
  return getStructure(req, id);
}

export async function deleteStructure(req, id) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertConfigure(req, settings);
  const s = await db.feeStructure.findFirst({ where: { id }, select: { id: true, name: true, _count: { select: { invoices: true } } } });
  if (!s) throw notFound('Fee structure not found');
  if (s._count.invoices) throw conflict('FEE_STRUCTURE_IN_USE', `Invoices were made from ${s.name}, so it stays for the records. Make it inactive instead.`);
  await db.$transaction([db.feeStructure.delete({ where: { id } }), log(db, user, 'fees.structure_deleted', 'fee_structure', id, `Deleted fee structure ${s.name}`)]);
}

/**
 * Copy to another term (same or another year). A class target is matched in the
 * new year by grade + name unless a class is given; a grade target stays.
 */
export async function copyStructure(req, id, data) {
  const { db, user } = req;
  const settings = await loadFeeSettings(db);
  assertConfigure(req, settings);
  const src = await db.feeStructure.findFirst({ where: { id }, include: { items: { orderBy: { sortOrder: 'asc' }, include: { feeItem: { select: { isActive: true, name: true } } } }, class: { select: { name: true, levelId: true } }, term: { select: { academicYearId: true } } } });
  if (!src) throw notFound('Fee structure not found');
  const target = await db.term.findFirst({ where: { id: data.termId }, select: { id: true, name: true, academicYearId: true } });
  if (!target) throw validation('termId', 'Choose a term from the list');
  let classId = data.classId ?? null;
  if (src.classId && !classId) {
    if (target.academicYearId === src.term.academicYearId) classId = src.classId;
    else {
      const match = await db.schoolClass.findFirst({ where: { academicYearId: target.academicYearId, levelId: src.class.levelId, name: { equals: src.class.name, mode: 'insensitive' }, archivedAt: null }, select: { id: true } });
      if (!match) throw validation('classId', `There is no ${src.class.name} in that year. Choose the class to copy it to.`);
      classId = match.id;
    }
  }
  const items = src.items.filter((i) => i.feeItem.isActive).map((i) => ({ feeItemId: i.feeItemId, amountCents: i.amountCents, isOptional: i.isOptional }));
  if (!items.length) throw conflict('FEE_STRUCTURE_EMPTY', 'All fee items of this structure are deactivated');
  const name = data.name ?? (target.id === src.termId ? `${src.name} (copy)` : src.name);
  return createStructure(req, {
    name,
    termId: target.id,
    levelId: classId ? null : src.levelId,
    classId,
    currency: src.currency,
    dueDate: data.dueDate,
    effectiveFrom: null,
    effectiveTo: null,
    notes: src.notes,
    isActive: true,
    items,
  }).then(async (res) => {
    await log(db, user, 'fees.structure_copied', 'fee_structure', res.structure.id, `Copied fee structure ${src.name} to ${target.name}${items.length < src.items.length ? ` (${src.items.length - items.length} deactivated fee items left out)` : ''}`);
    return res;
  });
}
