// Shared by the Students, Staff and Classes & Subjects modules: class levels
// (with each school's grade settings), the school's current academic year,
// classes created on demand from a placement (refused for archived years,
// archived classes and switched-off grades), class capacity, and sequential
// numbers (admission and staff numbers) in a school-chosen format.
import { DEFAULT_REGISTRATION, DEFAULT_SCHOOL_PHASES, SCHOOL_PHASE_LABELS, formatAdmissionNumber, formatClassName, withDefaults } from '@smc/shared';
import { prisma } from '../db.js';
import { HttpError } from './errors.js';

export const validation = (path, message) =>
  new HttpError(400, 'VALIDATION_ERROR', 'Some fields are invalid', {
    fieldErrors: { [path.split('.')[0]]: [message] },
    paths: { [path]: message },
  });

/** ClassLevel is global reference data that never changes: read it once. */
let levelsPromise = null;
export function getLevels() {
  levelsPromise ??= prisma.classLevel.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, phase: true, sortOrder: true } });
  return levelsPromise.catch((err) => {
    levelsPromise = null;
    throw err;
  });
}

/** The sections (ECD, primary, secondary) the school runs: Settings → Registration. */
export async function schoolPhases(db) {
  const row = await db.schoolSettings.findFirst({ select: { phases: true } });
  return row?.phases?.length ? row.phases : [...DEFAULT_SCHOOL_PHASES];
}

/**
 * The shared levels merged with this school's sections and grade settings
 * (SchoolLevel): offered (its section is run here), enabled (the grade's own
 * switch), isActive (both), description, graduates, promotesToId, and
 * nextLevelId = where students go at promotion (null = they finish school here).
 */
export async function getSchoolLevels(db) {
  const [levels, settings, phases] = await Promise.all([getLevels(), db.schoolLevel.findMany(), schoolPhases(db)]);
  const byId = new Map(settings.map((s) => [s.levelId, s]));
  const merged = levels.map((l) => {
    const s = byId.get(l.id);
    const offered = phases.includes(l.phase);
    const enabled = s?.isActive ?? true;
    return { ...l, offered, enabled, isActive: offered && enabled, description: s?.description ?? null, graduates: s?.graduates ?? false, promotesToId: s?.promotesToId ?? null };
  });
  return merged.map((l) => ({ ...l, nextLevelId: nextLevelOf(merged, l) }));
}

/** Why a level can't be used here, or null if it can. */
export function levelUnavailable(level) {
  if (!level.offered) return `${level.name} belongs to the ${SCHOOL_PHASE_LABELS[level.phase]} section, which this school doesn't run (Settings → Registration → School sections).`;
  if (!level.enabled) return `${level.name} is switched off for this school (Classes & Subjects → Grades & forms).`;
  return null;
}

function nextLevelOf(levels, l) {
  if (l.graduates) return null;
  if (l.promotesToId && levels.find((x) => x.id === l.promotesToId)?.isActive) return l.promotesToId;
  return levels.find((x) => x.sortOrder > l.sortOrder && x.isActive)?.id ?? null;
}

/** Grades the school uses (switched on in Classes & Subjects → Grades & forms). */
export const activeLevels = async (db) => (await getSchoolLevels(db)).filter((l) => l.isActive);

/**
 * A class with a capacity takes no more current (not archived) students.
 * `incoming` students are about to join; `path` is the form field to flag.
 */
export async function assertClassHasRoom(db, cls, { incoming = 1, path = 'placement.levelId', excludeStudentId = null } = {}) {
  if (!cls.capacity) return;
  const enrolled = await db.enrollment.count({
    where: { classId: cls.id, student: { archivedAt: null }, ...(excludeStudentId ? { studentId: { not: excludeStudentId } } : {}) },
  });
  if (enrolled + incoming > cls.capacity) {
    const message = `${cls.name} is full: ${enrolled} of ${cls.capacity} places taken. Choose another stream or raise the capacity in Classes & Subjects.`;
    throw new HttpError(409, 'CLASS_FULL', message, { fieldErrors: { [path.split('.')[0]]: [message] }, paths: { [path]: message } });
  }
}

/** The school's registration settings (admission number format, current academic year label). */
export async function registrationSettings(db, schoolId) {
  const row = await db.schoolSettings.findUnique({ where: { schoolId }, select: { registration: true } });
  return withDefaults(DEFAULT_REGISTRATION, row?.registration ?? undefined);
}

export function currentAcademicYear(registration) {
  return registration.academicYear?.trim() || String(new Date().getUTCFullYear());
}

/** "2027" -> 2027-01-01 … 2027-12-31; "2027/28" -> 2027-01-01 … 2028-12-31. */
function yearDates(name) {
  const [first, second] = name.split(/\s*[-/]\s*/);
  const start = Number(first);
  let end = start;
  if (second) end = second.length === 2 ? Math.floor(start / 100) * 100 + Number(second) : Number(second);
  if (end < start) end = start;
  return { startDate: new Date(Date.UTC(start, 0, 1)), endDate: new Date(Date.UTC(end, 11, 31)) };
}

/**
 * The academic year and class for a placement, created if this school
 * doesn't have them yet (the Classes module will manage them later).
 */
export async function resolvePlacement(db, schoolId, { academicYear, levelId, stream }, path = 'placement') {
  const at = (field) => (path ? `${path}.${field}` : field);
  const level = (await getSchoolLevels(db)).find((l) => l.id === levelId);
  if (!level) throw validation(at('levelId'), 'Choose a class from the list');
  const why = levelUnavailable(level);
  if (why) throw validation(at('levelId'), why);
  const name = academicYear.replace(/\s+/g, '');

  const upsertBoth = async () => {
    const year = await db.academicYear.upsert({
      where: { schoolId_name: { schoolId, name } },
      update: {},
      create: { name, ...yearDates(name) },
    });
    // A class set up in Classes & Subjects may have its own name ("1 Alpha"):
    // reuse the year's class with this grade and stream before making one.
    const existing = await db.schoolClass.findFirst({
      where: { academicYearId: year.id, levelId, stream: stream ? { equals: stream, mode: 'insensitive' } : null },
      orderBy: [{ archivedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
    });
    if (existing) return { year, cls: existing, level };
    const className = formatClassName(level.name, stream);
    const cls = await db.schoolClass.upsert({
      where: { academicYearId_name: { academicYearId: year.id, name: className } },
      update: {},
      create: { academicYearId: year.id, levelId, stream, name: className },
    });
    return { year, cls, level };
  };
  let result;
  try {
    result = await upsertBoth();
  } catch (err) {
    // Two requests created the same year/class at once: the second just reads it.
    if (err?.code !== 'P2002') throw err;
    result = await upsertBoth();
  }
  if (result.year.archivedAt) throw validation(at('academicYear'), `${result.year.name} is archived: its classes can't change.`);
  if (result.cls.archivedAt) throw validation(at('levelId'), `${result.cls.name} (${result.year.name}) is archived. Restore it in Classes & Subjects first.`);
  return result;
}

/** The next admission number in the school's format, e.g. "DE01-2027-0043". */
export async function nextNumber(delegate, field, { format, code, year }) {
  const fmt = format || DEFAULT_REGISTRATION.admissionNumberFormat;
  const m = /\{SEQ(?::(\d))?\}/.exec(fmt);
  const pad = m?.[1] ? Number(m[1]) : 0;
  const fill = (part) => formatAdmissionNumber(part, { code, year, seq: 0 });
  const prefix = fill(fmt.slice(0, m.index));
  const suffix = fill(fmt.slice(m.index + m[0].length));

  const rows = await delegate.findMany({ where: { [field]: { startsWith: prefix } }, select: { [field]: true } });
  let max = 0;
  for (const { [field]: n } of rows) {
    if (suffix && !n.endsWith(suffix)) continue;
    const middle = n.slice(prefix.length, suffix ? n.length - suffix.length : undefined);
    if (/^\d+$/.test(middle)) max = Math.max(max, Number(middle));
  }
  return `${prefix}${String(max + 1).padStart(pad, '0')}${suffix}`;
}

export const yearOf = (academicYear, fallbackIso) => Number(/\d{4}/.exec(academicYear ?? '')?.[0] ?? fallbackIso.slice(0, 4));

