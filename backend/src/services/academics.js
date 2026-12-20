// Classes & Subjects: academic years and terms, the school's grade settings,
// the module's choices (options) and its dashboard. Every function takes the
// request (req.db is the school-scoped client) and data already checked with
// the zod schemas in packages/shared/src/academics.js.
//
// The ACTIVE year (AcademicYear.isCurrent, at most one per school by a partial
// unique index) is also written to Settings → registration.academicYear, so
// Students and Staff keep using it as "the current year" unchanged.
import {
  COMMON_STREAMS,
  NEAR_CAPACITY_RATIO,
  SCHOOL_PHASE_LABELS,
  SCHOOL_TERMS,
  canManageAcademics,
  roleAllowsModule,
  capacityState,
  staffFullName,
} from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { currentAcademicYear, getSchoolLevels, registrationSettings, schoolPhases, validation } from '../lib/placement.js';
import { loadTeachingSettings } from '../lib/teaching.js';

// ---------------------------------------------------------------------------
// Helpers shared by the module's services
// ---------------------------------------------------------------------------

export const toDate = (iso) => (iso ? new Date(`${iso}T00:00:00Z`) : null);
export const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const log = (db, user, action, entity, entityId, summary) =>
  db.activityLog.create({ data: { actorId: user.id, action, entity, entityId, summary: clip(summary, 255) } });

/** The school's active year: isCurrent, else the Settings label, else none. */
export async function getActiveYear(db, schoolId) {
  const current = await db.academicYear.findFirst({ where: { isCurrent: true } });
  if (current) return current;
  const name = currentAcademicYear(await registrationSettings(db, schoolId)).replace(/\s+/g, '');
  return db.academicYear.findFirst({ where: { name } });
}

/** The year asked for, or the active one, or the latest open one. null if the school has none. */
export async function resolveYear(db, schoolId, yearId) {
  if (yearId) {
    const y = await db.academicYear.findFirst({ where: { id: yearId } });
    if (!y) throw notFound('Academic year not found');
    return y;
  }
  return (await getActiveYear(db, schoolId)) ?? db.academicYear.findFirst({ where: { archivedAt: null }, orderBy: { startDate: 'desc' } });
}

export function assertYearOpen(year) {
  if (year.archivedAt) throw conflict('YEAR_ARCHIVED', `${year.name} is archived: its classes, subjects and students can't change. Restore it first.`);
}

export const yearSummary = (y) => y && { id: y.id, name: y.name, isCurrent: y.isCurrent, archivedAt: y.archivedAt, startDate: isoDay(y.startDate), endDate: isoDay(y.endDate) };
export const staffName = (s) => (s ? [s.title, staffFullName(s)].filter(Boolean).join(' ') : null);
export const teacherSummary = (s) => s && { id: s.id, name: staffName(s), staffNumber: s.staffNumber };
export const TEACHER_SELECT = { id: true, title: true, firstName: true, middleName: true, lastName: true, staffNumber: true };

function yearStatus(y, today = new Date().toISOString().slice(0, 10)) {
  if (y.archivedAt) return 'archived';
  if (y.isCurrent) return 'active';
  if (isoDay(y.startDate) > today) return 'upcoming';
  if (isoDay(y.endDate) < today) return 'ended';
  return 'open';
}

function toYear(y) {
  return {
    ...yearSummary(y),
    status: yearStatus(y),
    terms: (y.terms ?? []).map((t) => ({ id: t.id, number: t.number, name: t.name, startDate: isoDay(t.startDate), endDate: isoDay(t.endDate), isCurrent: t.isCurrent })),
    counts: y._count ? { classes: y._count.classes, students: y._count.enrollments, offerings: y._count.offerings, terms: y._count.terms } : undefined,
  };
}

const YEAR_INCLUDE = {
  terms: { orderBy: { number: 'asc' } },
  _count: { select: { classes: { where: { archivedAt: null } }, enrollments: { where: { student: { archivedAt: null } } }, offerings: true, terms: true } },
};

// ---------------------------------------------------------------------------
// Academic years and terms
// ---------------------------------------------------------------------------

export async function listYears(req) {
  const rows = await req.db.academicYear.findMany({ orderBy: { startDate: 'desc' }, include: YEAR_INCLUDE });
  return rows.map(toYear);
}

async function loadYear(db, id) {
  const y = await db.academicYear.findFirst({ where: { id }, include: YEAR_INCLUDE });
  if (!y) throw notFound('Academic year not found');
  return y;
}

/** Another open year whose dates overlap -> 409 (the same days can't be in two years). */
async function assertNoOverlap(db, { startDate, endDate }, exceptId = null) {
  const clash = await db.academicYear.findFirst({
    where: { archivedAt: null, startDate: { lte: toDate(endDate) }, endDate: { gte: toDate(startDate) }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { name: true },
  });
  if (clash) throw conflict('YEAR_OVERLAP', `These dates overlap the academic year ${clash.name}. Change the dates, or archive ${clash.name} first.`, { fields: ['startDate'] });
}

function uniqueYearError(err) {
  if (err?.code === 'P2002' && String(err.meta?.target ?? '').includes('name')) {
    return conflict('ALREADY_EXISTS', 'An academic year with that name already exists. Edit it instead.', { fields: ['name'] });
  }
  return null;
}

const termRows = (data) => data.terms.map((t) => ({ number: t.number, name: t.name, startDate: toDate(t.startDate), endDate: toDate(t.endDate), isCurrent: t.number === data.currentTerm }));

/** Writes the active year (and its current term) into Settings → registration, used by Students and Staff. */
async function syncSettingsOps(db, schoolId, year, currentTerm) {
  const row = await db.schoolSettings.findUnique({ where: { schoolId }, select: { registration: true } });
  const registration = { ...(row?.registration ?? {}), academicYear: year.name };
  if (currentTerm && SCHOOL_TERMS[currentTerm - 1]) registration.defaultTerm = SCHOOL_TERMS[currentTerm - 1];
  return [db.schoolSettings.upsert({ where: { schoolId }, update: { registration }, create: { registration } })];
}

export async function createYear(req, data) {
  const { db, user } = req;
  await assertNoOverlap(db, data);
  const id = newId();
  try {
    await db.$transaction([
      db.academicYear.create({ data: { id, name: data.name.replace(/\s+/g, ''), startDate: toDate(data.startDate), endDate: toDate(data.endDate) } }),
      ...(data.terms.length ? [db.term.createMany({ data: termRows(data).map((t) => ({ ...t, academicYearId: id })) })] : []),
      log(db, user, 'academic_year.created', 'academic_year', id, `Created the academic year ${data.name}`),
    ]);
  } catch (err) {
    throw uniqueYearError(err) ?? err;
  }
  return toYear(await loadYear(db, id));
}

/** Dates, name and terms. Archived years are read-only; a term used by exams or fees can't be removed. */
export async function updateYear(req, id, data) {
  const { db, schoolId, user } = req;
  const year = await loadYear(db, id);
  assertYearOpen(year);
  await assertNoOverlap(db, data, id);
  const name = data.name.replace(/\s+/g, '');
  const numbers = data.terms.map((t) => t.number);
  try {
    await db.$transaction([
      db.academicYear.update({ where: { schoolId_id: { schoolId, id } }, data: { name, startDate: toDate(data.startDate), endDate: toDate(data.endDate) } }),
      db.term.deleteMany({ where: { academicYearId: id, number: { notIn: numbers } } }),
      ...termRows(data).map((t) =>
        db.term.upsert({ where: { academicYearId_number: { academicYearId: id, number: t.number } }, update: t, create: { ...t, academicYearId: id } }),
      ),
      ...(year.isCurrent ? await syncSettingsOps(db, schoolId, { name }, data.currentTerm) : []),
      log(db, user, 'academic_year.updated', 'academic_year', id, `Updated the academic year ${name}`),
    ]);
  } catch (err) {
    if (err?.code === 'P2003') throw conflict('TERM_IN_USE', 'A term you removed is already used by exams, report cards or fees. Keep it.');
    throw uniqueYearError(err) ?? err;
  }
  return toYear(await loadYear(db, id));
}

/** Makes the year the active one (the only one), and the year Students and Staff use. */
export async function activateYear(req, id) {
  const { db, schoolId, user } = req;
  const year = await loadYear(db, id);
  assertYearOpen(year);
  const currentTerm = year.terms.find((t) => t.isCurrent)?.number ?? null;
  await db.$transaction([
    db.academicYear.updateMany({ where: { isCurrent: true, id: { not: id } }, data: { isCurrent: false } }),
    db.term.updateMany({ where: { isCurrent: true, academicYearId: { not: id } }, data: { isCurrent: false } }),
    db.academicYear.update({ where: { schoolId_id: { schoolId, id } }, data: { isCurrent: true } }),
    ...(await syncSettingsOps(db, schoolId, year, currentTerm)),
    log(db, user, 'academic_year.activated', 'academic_year', id, `Made ${year.name} the active academic year`),
  ]);
  return toYear(await loadYear(db, id));
}

/** A completed year becomes read-only. Its classes, enrolments and history are kept. */
export async function archiveYear(req, id) {
  const { db, schoolId, user } = req;
  const year = await loadYear(db, id);
  if (year.archivedAt) return toYear(year);
  if (year.isCurrent) throw conflict('YEAR_ACTIVE', `${year.name} is the active year. Make another year active before archiving it.`);
  await db.$transaction([
    db.academicYear.update({ where: { schoolId_id: { schoolId, id } }, data: { archivedAt: new Date() } }),
    log(db, user, 'academic_year.archived', 'academic_year', id, `Archived the academic year ${year.name}`),
  ]);
  return toYear(await loadYear(db, id));
}

export async function restoreYear(req, id) {
  const { db, schoolId, user } = req;
  const year = await loadYear(db, id);
  if (!year.archivedAt) return toYear(year);
  await assertNoOverlap(db, { startDate: isoDay(year.startDate), endDate: isoDay(year.endDate) }, id);
  await db.$transaction([
    db.academicYear.update({ where: { schoolId_id: { schoolId, id } }, data: { archivedAt: null } }),
    log(db, user, 'academic_year.restored', 'academic_year', id, `Restored the academic year ${year.name}`),
  ]);
  return toYear(await loadYear(db, id));
}

/**
 * Sets a year up from an earlier one: its classes (same grade, stream, name,
 * capacity, room; optionally class teachers still employed) and its subject
 * offerings. Existing classes / offerings in the target are kept (skipped).
 */
export async function copyYear(req, id, data) {
  const { db, user } = req;
  const [target, source, levels] = await Promise.all([loadYear(db, id), loadYear(db, data.fromYearId), getSchoolLevels(db)]);
  assertYearOpen(target);
  if (target.id === source.id) throw validation('fromYearId', 'Choose a different year to copy from');
  const active = new Set(levels.filter((l) => l.isActive).map((l) => l.id));
  const [classes, offerings, teachers] = await Promise.all([
    data.classes ? db.schoolClass.findMany({ where: { academicYearId: source.id, archivedAt: null } }) : [],
    data.offerings ? db.subjectOffering.findMany({ where: { academicYearId: source.id, subject: { isActive: true } } }) : [],
    data.classTeachers ? db.staff.findMany({ where: { archivedAt: null, staffType: 'teaching' }, select: { id: true } }) : [],
  ]);
  const okTeacher = new Set(teachers.map((t) => t.id));
  const classRows = classes
    .filter((c) => active.has(c.levelId))
    .map((c) => ({
      id: newId(),
      academicYearId: target.id,
      levelId: c.levelId,
      stream: c.stream,
      name: c.name,
      capacity: c.capacity,
      room: c.room,
      teachingModel: c.teachingModel,
      classTeacherId: data.classTeachers && okTeacher.has(c.classTeacherId) ? c.classTeacherId : null,
    }));
  const offeringRows = offerings
    .filter((o) => active.has(o.levelId))
    .map((o) => ({ id: newId(), academicYearId: target.id, levelId: o.levelId, subjectId: o.subjectId, isCompulsory: o.isCompulsory }));
  const [c, o] = await db.$transaction([
    db.schoolClass.createMany({ data: classRows, skipDuplicates: true }),
    db.subjectOffering.createMany({ data: offeringRows, skipDuplicates: true }),
    log(db, user, 'academic_year.copied', 'academic_year', target.id, `Copied classes and subjects from ${source.name} into ${target.name}`),
  ]);
  return { classes: c.count, offerings: o.count, year: toYear(await loadYear(db, id)) };
}

// ---------------------------------------------------------------------------
// Grades and forms (shared ClassLevel + this school's SchoolLevel settings)
// ---------------------------------------------------------------------------

/** All 13 grades/forms with this school's settings and, for the year, classes / students / subjects. */
export async function listLevels(req, yearId) {
  const { db, schoolId } = req;
  const [levels, year] = await Promise.all([getSchoolLevels(db), resolveYear(db, schoolId, yearId)]);
  const [classes, offerings] = year
    ? await Promise.all([
        db.schoolClass.findMany({
          where: { academicYearId: year.id, archivedAt: null },
          select: { levelId: true, capacity: true, _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } } },
        }),
        db.subjectOffering.groupBy({ by: ['levelId'], where: { academicYearId: year.id }, _count: { _all: true } }),
      ])
    : [[], []];
  const nameOf = new Map(levels.map((l) => [l.id, l.name]));
  return {
    year: yearSummary(year),
    phases: [...new Set(levels.filter((l) => l.offered).map((l) => l.phase))],
    levels: levels.map((l) => {
      const mine = classes.filter((c) => c.levelId === l.id);
      return {
        ...l,
        nextLevel: l.nextLevelId ? { id: l.nextLevelId, name: nameOf.get(l.nextLevelId) } : null,
        classes: mine.length,
        students: mine.reduce((n, c) => n + c._count.enrollments, 0),
        capacity: mine.reduce((n, c) => n + (c.capacity ?? 0), 0),
        subjects: offerings.find((o) => o.levelId === l.id)?._count._all ?? 0,
      };
    }),
  };
}

export async function updateLevel(req, levelId, data) {
  const { db, schoolId, user } = req;
  const levels = await getSchoolLevels(db);
  const level = levels.find((l) => l.id === levelId);
  if (!level) throw notFound('Grade or form not found');
  if (!level.offered) {
    throw conflict('PHASE_NOT_OFFERED', `${level.name} belongs to the ${SCHOOL_PHASE_LABELS[level.phase]} section, which this school doesn't run. Add the section in Settings → Registration first.`);
  }
  let promotesToId = data.graduates ? null : data.promotesToId;
  if (promotesToId) {
    const target = levels.find((l) => l.id === promotesToId);
    if (!target || target.sortOrder <= level.sortOrder) throw validation('promotesToId', 'Students can only be promoted to a later grade or form');
  }
  if (!data.isActive) {
    const active = await getActiveYear(db, schoolId);
    const inUse = active
      ? await db.enrollment.count({ where: { academicYearId: active.id, class: { levelId, archivedAt: null }, student: { archivedAt: null } } })
      : 0;
    if (inUse) throw conflict('LEVEL_IN_USE', `${inUse} student${inUse === 1 ? ' is' : 's are'} in ${level.name} classes this year. Move them before switching ${level.name} off.`);
  }
  if (promotesToId === null && !data.graduates) promotesToId = null;
  const row = { isActive: data.isActive, description: data.description, graduates: data.graduates, promotesToId };
  await db.$transaction([
    db.schoolLevel.upsert({ where: { schoolId_levelId: { schoolId, levelId } }, update: row, create: { levelId, ...row } }),
    log(db, user, 'level.updated', 'level', String(levelId), `Updated ${level.name}: ${data.isActive ? 'on' : 'off'}${data.graduates ? ', students graduate here' : ''}`),
  ]);
  return listLevels(req);
}

// ---------------------------------------------------------------------------
// Choices for the module's forms, and the dashboard
// ---------------------------------------------------------------------------

export async function getAcademicOptions(req) {
  const { db, schoolId, user } = req;
  const [years, levels, subjects, teachers, streams, active, phases, teaching] = await Promise.all([
    db.academicYear.findMany({ orderBy: { startDate: 'desc' } }),
    getSchoolLevels(db),
    db.subject.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, code: true, phase: true, isActive: true } }),
    db.staff.findMany({ where: { staffType: 'teaching', archivedAt: null }, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }], select: { ...TEACHER_SELECT, status: true } }),
    db.schoolClass.findMany({ where: { stream: { not: null } }, select: { stream: true }, distinct: ['stream'] }),
    getActiveYear(db, schoolId),
    schoolPhases(db),
    loadTeachingSettings(db),
  ]);
  return {
    years: years.map(yearSummary),
    /** Settings → Academic Structure (default model, shared subjects…). */
    teaching,
    phases,
    activeYearId: active?.id ?? null,
    levels,
    subjects,
    teachers: teachers.map((t) => ({ ...teacherSummary(t), status: t.status })),
    streams: [...new Set([...COMMON_STREAMS, ...streams.map((s) => s.stream)])],
    canManage: canManageAcademics(user.role) && roleAllowsModule(user.accountRole, 'classes', { write: true }),
  };
}

/** Figures for the module dashboard, for one year (default: the active year). */
export async function getAcademicOverview(req, yearId) {
  const { db, schoolId } = req;
  const year = await resolveYear(db, schoolId, yearId);
  const [levels, subjectsActive] = await Promise.all([getSchoolLevels(db), db.subject.count({ where: { isActive: true } })]);
  if (!year) {
    return { year: null, totals: { grades: levels.filter((l) => l.isActive).length, classes: 0, streams: 0, subjects: subjectsActive, students: 0, teachers: 0 } };
  }
  const [classes, offerings, classSubjects] = await Promise.all([
    db.schoolClass.findMany({
      where: { academicYearId: year.id, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { level: true, classTeacher: { select: TEACHER_SELECT }, _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } } },
    }),
    db.subjectOffering.findMany({ where: { academicYearId: year.id }, select: { levelId: true, subjectId: true, subject: { select: { name: true, code: true } } } }),
    db.classSubject.findMany({ where: { class: { academicYearId: year.id, archivedAt: null } }, select: { subjectId: true, teacherId: true, classId: true } }),
  ]);

  const rows = classes.map((c) => ({
    id: c.id,
    name: c.name,
    level: { id: c.level.id, name: c.level.name, sortOrder: c.level.sortOrder },
    stream: c.stream,
    capacity: c.capacity,
    enrolled: c._count.enrollments,
    classTeacher: teacherSummary(c.classTeacher),
    createdAt: c.createdAt,
    state: capacityState(c._count.enrollments, c.capacity),
  }));
  const teacherIds = new Set([...classSubjects.filter((x) => x.teacherId).map((x) => x.teacherId), ...classes.filter((c) => c.classTeacherId).map((c) => c.classTeacherId)]);

  const byLevel = levels
    .filter((l) => l.isActive || rows.some((r) => r.level.id === l.id))
    .map((l) => {
      const mine = rows.filter((r) => r.level.id === l.id);
      return { levelId: l.id, name: l.name, phase: l.phase, classes: mine.length, students: mine.reduce((n, r) => n + r.enrolled, 0), capacity: mine.reduce((n, r) => n + (r.capacity ?? 0), 0) };
    });

  const subjects = new Map();
  for (const o of offerings) {
    const s = subjects.get(o.subjectId) ?? { subjectId: o.subjectId, name: o.subject.name, code: o.subject.code, levels: 0, classes: 0, taught: 0 };
    s.levels += 1;
    s.classes += rows.filter((r) => r.level.id === o.levelId).length;
    subjects.set(o.subjectId, s);
  }
  const offeredAt = new Set(offerings.map((o) => `${o.levelId}:${o.subjectId}`));
  const levelOfClass = new Map(rows.map((r) => [r.id, r.level.id]));
  for (const cs of classSubjects) {
    if (cs.teacherId && offeredAt.has(`${levelOfClass.get(cs.classId)}:${cs.subjectId}`)) subjects.get(cs.subjectId).taught += 1;
  }

  return {
    year: yearSummary(year),
    totals: {
      grades: levels.filter((l) => l.isActive).length,
      classes: rows.length,
      streams: new Set(rows.map((r) => r.stream).filter(Boolean)).size,
      subjects: subjectsActive,
      students: rows.reduce((n, r) => n + r.enrolled, 0),
      teachers: teacherIds.size,
    },
    classDistribution: byLevel,
    subjectDistribution: [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name)),
    recentClasses: rows.slice(0, 5),
    withoutClassTeacher: rows.filter((r) => !r.classTeacher).sort((a, b) => a.level.sortOrder - b.level.sortOrder || a.name.localeCompare(b.name)),
    nearCapacity: rows
      .filter((r) => r.state === 'near' || r.state === 'full')
      .sort((a, b) => b.enrolled / b.capacity - a.enrolled / a.capacity),
    noCapacity: rows.filter((r) => !r.capacity).length,
    nearCapacityRatio: NEAR_CAPACITY_RATIO,
  };
}
