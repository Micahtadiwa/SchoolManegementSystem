// End-of-year student promotion. Nothing moves until an admin confirms:
// GET /academics/promotion lists the students of a year by class with
// suggestions, POST with dryRun previews, POST with dryRun false saves.
//
// History is never overwritten: the old year's Enrollment stays as it is; a
// student staying at school gets a NEW Enrollment in the next year plus a
// ClassTransfer row; every decision is a Promotion row (one per student per
// year, unique). Leavers (graduated / transferred / withdrawn) are archived
// like the Students module does it.
import {
  PROMOTION_LEAVING,
  PROMOTION_OUTCOME_LABELS,
  PROMOTION_STAYING,
  capacityState,
  studentFullName,
} from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { getSchoolLevels, levelUnavailable } from '../lib/placement.js';
import { log, toDate, yearSummary } from './academics.js';
import { photoUrl } from './students.js';

const ACTIVE = { archivedAt: null };

async function loadYears(db, fromYearId, toYearId) {
  const [from, to] = await Promise.all([
    db.academicYear.findFirst({ where: { id: fromYearId } }),
    db.academicYear.findFirst({ where: { id: toYearId } }),
  ]);
  if (!from) throw notFound('The current academic year was not found');
  if (!to) throw notFound('The next academic year was not found');
  if (to.archivedAt) throw conflict('YEAR_ARCHIVED', `${to.name} is archived. Restore it, or create the next academic year, before promoting into it.`);
  if (to.startDate <= from.startDate) throw conflict('YEAR_ORDER', `${to.name} starts before ${from.name}. Promote into a later academic year.`);
  return { from, to };
}

/** Target-year classes with how many current students they already have. */
async function targetClasses(db, toYearId) {
  const rows = await db.schoolClass.findMany({
    where: { academicYearId: toYearId, archivedAt: null },
    include: { level: true, _count: { select: { enrollments: { where: { student: ACTIVE } } } } },
  });
  return rows
    .map((c) => ({ id: c.id, name: c.name, levelId: c.levelId, levelName: c.level.name, sortOrder: c.level.sortOrder, stream: c.stream, capacity: c.capacity, enrolled: c._count.enrollments }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/** Where a student of `cls` would go: same stream in the next grade, else the next grade's emptiest class. */
function suggest(cls, levels, targets) {
  const level = levels.find((l) => l.id === cls.levelId);
  if (!level?.nextLevelId) return { outcome: 'graduated', toClassId: null };
  const options = targets.filter((t) => t.levelId === level.nextLevelId);
  const same = options.find((t) => t.stream && t.stream === cls.stream);
  const roomiest = [...options].sort((a, b) => (a.capacity ? a.enrolled / a.capacity : 0) - (b.capacity ? b.enrolled / b.capacity : 0))[0];
  return { outcome: 'promoted', toClassId: (same ?? roomiest)?.id ?? null };
}

/** The year's students grouped by class, with what has already happened and a suggestion for the rest. */
export async function getPromotionCandidates(req, { fromYearId, toYearId }) {
  const { db, schoolId } = req;
  const { from, to } = await loadYears(db, fromYearId, toYearId);
  const [levels, targets, enrollments, done, inTarget] = await Promise.all([
    getSchoolLevels(db),
    targetClasses(db, to.id),
    db.enrollment.findMany({
      where: { academicYearId: from.id, student: ACTIVE },
      select: {
        class: { select: { id: true, name: true, levelId: true, stream: true, archivedAt: true } },
        student: { select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true, gender: true, status: true, photo: { select: { updatedAt: true } } } },
      },
    }),
    db.promotion.count({ where: { fromYearId: from.id } }),
    db.enrollment.findMany({ where: { academicYearId: to.id }, select: { studentId: true, class: { select: { name: true } } } }),
  ]);
  const already = new Map(inTarget.map((e) => [e.studentId, e.class.name]));
  const processed = new Map(
    (await db.promotion.findMany({ where: { fromYearId: from.id, studentId: { in: enrollments.map((e) => e.student.id) } }, select: { studentId: true, outcome: true, toClass: { select: { name: true } } } })).map((p) => [p.studentId, p]),
  );
  const groups = new Map();
  for (const e of enrollments) {
    const level = levels.find((l) => l.id === e.class.levelId);
    const g = groups.get(e.class.id) ?? {
      class: { id: e.class.id, name: e.class.name, levelId: e.class.levelId, levelName: level?.name, sortOrder: level?.sortOrder ?? 0, stream: e.class.stream },
      nextLevel: level?.nextLevelId ? { id: level.nextLevelId, name: levels.find((l) => l.id === level.nextLevelId)?.name } : null,
      suggestion: suggest(e.class, levels, targets),
      students: [],
    };
    const p = processed.get(e.student.id);
    g.students.push({
      id: e.student.id,
      admissionNumber: e.student.admissionNumber,
      name: studentFullName(e.student),
      lastName: e.student.lastName,
      gender: e.student.gender,
      status: e.student.status,
      photoUrl: photoUrl(schoolId, e.student.id, e.student.photo),
      processed: p ? { outcome: p.outcome, toClass: p.toClass?.name ?? null } : null,
      alreadyIn: p ? null : already.get(e.student.id) ?? null,
    });
    groups.set(e.class.id, g);
  }
  const list = [...groups.values()].sort((a, b) => a.class.sortOrder - b.class.sortOrder || a.class.name.localeCompare(b.class.name));
  for (const g of list) g.students.sort((a, b) => a.lastName.localeCompare(b.lastName) || a.name.localeCompare(b.name));
  const pending = list.reduce((n, g) => n + g.students.filter((s) => !s.processed && !s.alreadyIn).length, 0);
  return {
    fromYear: yearSummary(from),
    toYear: yearSummary(to),
    groups: list,
    targetClasses: targets.map((t) => ({ ...t, state: capacityState(t.enrolled, t.capacity) })),
    totals: { students: enrollments.length, processed: done, pending, classes: list.length },
  };
}

/**
 * Checks every decision; with dryRun returns the preview (problems included),
 * otherwise saves everything in one transaction or nothing (409 PROMOTION_INVALID).
 */
export async function promoteStudents(req, data) {
  const { db, user } = req;
  const { from, to } = await loadYears(db, data.fromYearId, data.toYearId);
  const ids = data.decisions.map((d) => d.studentId);
  const [levels, targets, enrollments, processed, inTarget] = await Promise.all([
    getSchoolLevels(db),
    targetClasses(db, to.id),
    db.enrollment.findMany({
      where: { academicYearId: from.id, studentId: { in: ids } },
      select: {
        classId: true,
        class: { select: { id: true, name: true, levelId: true } },
        student: { select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true, archivedAt: true } },
      },
    }),
    db.promotion.findMany({ where: { fromYearId: from.id, studentId: { in: ids } }, select: { studentId: true } }),
    db.enrollment.findMany({ where: { academicYearId: to.id, studentId: { in: ids } }, select: { studentId: true, class: { select: { name: true } } } }),
  ]);
  const enrolmentOf = new Map(enrollments.map((e) => [e.student.id, e]));
  const done = new Set(processed.map((p) => p.studentId));
  const already = new Map(inTarget.map((e) => [e.studentId, e.class.name]));
  const targetOf = new Map(targets.map((t) => [t.id, t]));
  const levelOf = new Map(levels.map((l) => [l.id, l]));
  const incoming = new Map();
  const problems = [];
  const rows = [];

  for (const d of data.decisions) {
    const e = enrolmentOf.get(d.studentId);
    const problem = (message) => problems.push({ studentId: d.studentId, name: e ? studentFullName(e.student) : d.studentId, message });
    if (!e) { problem(`Not in a class in ${from.name}`); continue; }
    if (e.student.archivedAt) { problem('Archived: restore the student first'); continue; }
    if (done.has(d.studentId)) { problem(`Already promoted from ${from.name} (see promotion history)`); continue; }
    const fromLevel = levelOf.get(e.class.levelId);
    let target = null;
    if (PROMOTION_STAYING.includes(d.outcome)) {
      if (already.has(d.studentId)) { problem(`Already in ${already.get(d.studentId)} for ${to.name}`); continue; }
      if (!d.toClassId) { problem(`Choose a ${to.name} class`); continue; }
      target = targetOf.get(d.toClassId);
      if (!target) { problem(`The chosen class isn't an open ${to.name} class`); continue; }
      const toLevel = levelOf.get(target.levelId);
      if (!toLevel?.isActive) { problem(toLevel ? levelUnavailable(toLevel) : 'Unknown grade'); continue; }
      if (d.outcome === 'repeated' && target.levelId !== e.class.levelId) { problem(`A repeating student stays in ${fromLevel.name}: choose a ${fromLevel.name} class`); continue; }
      if (d.outcome === 'promoted') {
        if (!fromLevel.nextLevelId) { problem(`${fromLevel.name} is the last grade here: choose “graduated” instead`); continue; }
        if (toLevel.sortOrder <= fromLevel.sortOrder) { problem(`Promotion must go to a later grade than ${fromLevel.name}`); continue; }
      }
      incoming.set(target.id, (incoming.get(target.id) ?? 0) + 1);
    }
    rows.push({ d, e, target, fromLevel });
  }

  const classLoad = [...incoming.entries()].map(([id, n]) => {
    const t = targetOf.get(id);
    const after = t.enrolled + n;
    return { classId: id, name: t.name, capacity: t.capacity, enrolled: t.enrolled, incoming: n, after, state: capacityState(after, t.capacity), overBy: t.capacity && after > t.capacity ? after - t.capacity : 0 };
  });
  for (const c of classLoad.filter((x) => x.overBy)) {
    problems.push({ studentId: null, name: c.name, message: `${c.name} would have ${c.after} students but its capacity is ${c.capacity} (${c.overBy} too many). Choose another stream or raise the capacity.` });
  }

  const counts = Object.fromEntries(Object.keys(PROMOTION_OUTCOME_LABELS).map((k) => [k, rows.filter((r) => r.d.outcome === k).length]));
  const preview = {
    fromYear: yearSummary(from),
    toYear: yearSummary(to),
    ok: problems.length === 0,
    problems,
    counts,
    classLoad: classLoad.sort((a, b) => a.name.localeCompare(b.name)),
    rows: rows.map(({ d, e, target }) => ({
      studentId: d.studentId,
      name: studentFullName(e.student),
      admissionNumber: e.student.admissionNumber,
      fromClass: e.class.name,
      outcome: d.outcome,
      toClass: target?.name ?? null,
      note: d.note,
    })),
  };
  if (data.dryRun) return preview;
  if (problems.length) throw conflict('PROMOTION_INVALID', `Nothing was saved: ${problems.length} problem${problems.length === 1 ? '' : 's'} to fix first.`, { problems });

  const batchId = newId();
  const today = new Date().toISOString().slice(0, 10);
  const staying = rows.filter((r) => r.target);
  const leaving = rows.filter((r) => !r.target);
  const now = new Date();
  try {
    await db.$transaction([
      db.promotion.createMany({
        data: rows.map(({ d, e, target }) => ({
          id: newId(), batchId, studentId: d.studentId, fromYearId: from.id, fromClassId: e.classId,
          toYearId: target ? to.id : null, toClassId: target?.id ?? null, outcome: d.outcome, note: d.note, createdById: user.id,
        })),
      }),
      ...(staying.length
        ? [
            db.enrollment.createMany({ data: staying.map(({ d, target }) => ({ id: newId(), studentId: d.studentId, classId: target.id, academicYearId: to.id })) }),
            db.classTransfer.createMany({
              data: staying.map(({ d, e, target }) => ({
                id: newId(), studentId: d.studentId, academicYearId: to.id, fromClassId: e.classId, toClassId: target.id,
                reason: `${d.outcome === 'repeated' ? 'Repeating' : 'Promoted'} from ${e.class.name} (${from.name})`.slice(0, 300),
                effectiveDate: toDate(today), transferredById: user.id,
              })),
            }),
          ]
        : []),
      ...Object.entries(PROMOTION_LEAVING).flatMap(([outcome, status]) => {
        const mine = leaving.filter((r) => r.d.outcome === outcome).map((r) => r.d.studentId);
        return mine.length
          ? [db.student.updateMany({ where: { id: { in: mine }, archivedAt: null }, data: { status, archivedAt: now, archiveReason: `${PROMOTION_OUTCOME_LABELS[outcome]} at the end of ${from.name}` } })]
          : [];
      }),
      log(db, user, 'promotion.confirmed', 'promotion', batchId,
        `${from.name} → ${to.name}: ${Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${n} ${PROMOTION_OUTCOME_LABELS[k].toLowerCase()}`).join(', ')}`),
    ]);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('ALREADY_PROMOTED', 'Some of these students were promoted a moment ago. Reload the list and try again.');
    throw err;
  }
  return { ...preview, batchId, saved: rows.length };
}

/** Past promotion decisions, newest first. */
export async function listPromotionHistory(req, query) {
  const { db } = req;
  const where = {
    ...(query.fromYearId ? { fromYearId: query.fromYearId } : {}),
    ...(query.outcome ? { outcome: query.outcome } : {}),
    ...(query.q
      ? { student: { OR: [{ firstName: { contains: query.q, mode: 'insensitive' } }, { lastName: { contains: query.q, mode: 'insensitive' } }, { admissionNumber: { contains: query.q, mode: 'insensitive' } }] } }
      : {}),
  };
  const [total, rows, batches] = await db.$transaction([
    db.promotion.count({ where }),
    db.promotion.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true, batchId: true, outcome: true, note: true, createdAt: true,
        student: { select: { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true } },
        fromYear: { select: { id: true, name: true } },
        toYear: { select: { id: true, name: true } },
        fromClass: { select: { id: true, name: true } },
        toClass: { select: { id: true, name: true } },
        createdBy: { select: { firstName: true, lastName: true } },
      },
    }),
    db.promotion.groupBy({ by: ['batchId', 'fromYearId', 'outcome'], where: query.fromYearId ? { fromYearId: query.fromYearId } : {}, _count: { _all: true }, _min: { createdAt: true }, orderBy: { batchId: 'asc' } }),
  ]);
  const byBatch = new Map();
  for (const b of batches) {
    const x = byBatch.get(b.batchId) ?? { batchId: b.batchId, fromYearId: b.fromYearId, createdAt: b._min.createdAt, total: 0, counts: {} };
    x.total += b._count._all;
    x.counts[b.outcome] = b._count._all;
    if (b._min.createdAt < x.createdAt) x.createdAt = b._min.createdAt;
    byBatch.set(b.batchId, x);
  }
  return {
    total,
    page: query.page,
    pageSize: query.pageSize,
    rows: rows.map((r) => ({
      id: r.id,
      batchId: r.batchId,
      outcome: r.outcome,
      note: r.note,
      createdAt: r.createdAt,
      createdBy: r.createdBy ? `${r.createdBy.firstName} ${r.createdBy.lastName}` : null,
      student: { id: r.student.id, admissionNumber: r.student.admissionNumber, name: studentFullName(r.student) },
      fromYear: r.fromYear,
      toYear: r.toYear,
      fromClass: r.fromClass,
      toClass: r.toClass,
    })),
    batches: [...byBatch.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 20),
  };
}
