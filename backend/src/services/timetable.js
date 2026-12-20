// Timetable: one weekly lesson timetable per term (draft → published →
// archived), the school day (periods + school days), rooms (shared with the
// Examinations module's venues), clash checks, class / teacher / family views.
//
// Clash rules: in one timetable a class, a teacher and a room are each in at
// most one lesson per day + period. Periods never overlap, so "same slot" is
// "overlapping". The service checks first (to explain the clash) and the
// database's unique indexes hold the rule when two saves race.
import {
  PERIOD_KIND_LABELS,
  ROLES,
  ROOM_TYPE_LABELS,
  TIMETABLE_HEAVY_LOAD,
  TIMETABLE_STATUS_LABELS,
  WEEKDAYS,
  WEEKDAY_LABELS,
  studentFullName,
  timeToMinutes,
} from '@smc/shared';
import { conflict, forbidden, HttpError, notFound } from '../lib/errors.js';
import { validation } from '../lib/placement.js';
import { resolveYear, staffName } from './exams.js';
import { getSettings } from './settings.js';
import { loadTeachingSettings } from '../lib/teaching.js';

const iso = (d) => (d ? d.toISOString().slice(0, 10) : null);
const todayIso = () => new Date().toISOString().slice(0, 10);
const userName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') : null);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------------------
// Shared loading
// ---------------------------------------------------------------------------

/** Admins: everything. Teachers: published timetables; their own staff record. */
async function viewer(req) {
  const { db, user } = req;
  const isAdmin = user.role === ROLES.ADMIN;
  const staff = await db.staff.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true } });
  return { isAdmin, staffId: staff?.id ?? null };
}

async function loadPeriods(db) {
  const periods = await db.period.findMany({ select: { id: true, name: true, number: true, kind: true, startTime: true, endTime: true } });
  return periods.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
}

async function loadDayConfig(db) {
  const s = await db.schoolSettings.findFirst({ select: { schoolDays: true, timetableRoomRequired: true } });
  return { schoolDays: WEEKDAYS.filter((d) => (s?.schoolDays ?? ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']).includes(d)), roomRequired: Boolean(s?.timetableRoomRequired) };
}

const periodOut = (p) => ({ id: p.id, name: p.name, number: p.number, kind: p.kind, kindLabel: PERIOD_KIND_LABELS[p.kind], startTime: p.startTime, endTime: p.endTime });
const roomOut = (r) => (r ? { id: r.id, name: r.name, code: r.code, capacity: r.capacity, roomType: r.roomType, roomTypeLabel: ROOM_TYPE_LABELS[r.roomType], location: r.location, notes: r.notes, isActive: r.isActive } : null);

const TT_SELECT = {
  id: true, termId: true, status: true, notes: true, publishedAt: true, changedSincePublish: true, lastChangedAt: true, archivedAt: true, createdAt: true,
  term: { select: { id: true, name: true, number: true, startDate: true, endDate: true, isCurrent: true, academicYear: { select: { id: true, name: true, archivedAt: true, isCurrent: true } } } },
  publishedBy: { select: { firstName: true, lastName: true } },
  lastChangedBy: { select: { firstName: true, lastName: true } },
  archivedBy: { select: { firstName: true, lastName: true } },
  _count: { select: { entries: true } },
};
const ttOut = (t) => ({
  id: t.id,
  status: t.status,
  statusLabel: TIMETABLE_STATUS_LABELS[t.status],
  notes: t.notes,
  term: { id: t.term.id, name: t.term.name, number: t.term.number, startDate: iso(t.term.startDate), endDate: iso(t.term.endDate), isCurrent: t.term.isCurrent },
  academicYear: { id: t.term.academicYear.id, name: t.term.academicYear.name, archived: Boolean(t.term.academicYear.archivedAt) },
  lessons: t._count?.entries ?? 0,
  publishedAt: t.publishedAt,
  publishedBy: userName(t.publishedBy),
  changedSincePublish: t.changedSincePublish,
  lastChangedAt: t.lastChangedAt,
  lastChangedBy: userName(t.lastChangedBy),
  archivedAt: t.archivedAt,
  archivedBy: userName(t.archivedBy),
  readOnly: t.status === 'archived' || Boolean(t.term.academicYear.archivedAt),
});

async function loadTimetable(req, id, { forEdit = false } = {}) {
  const t = await req.db.timetable.findFirst({ where: { id }, select: TT_SELECT });
  if (!t) throw notFound('Timetable not found');
  if (forEdit) {
    if (t.status === 'archived') throw conflict('TIMETABLE_ARCHIVED', `The ${t.term.name} timetable is archived. Restore it to change it.`);
    if (t.term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', `${t.term.academicYear.name} is archived, so its timetables are read-only.`);
  }
  return t;
}

/** Drafts and archived timetables are for admins only; teachers see published ones. */
function assertCanView(v, t) {
  if (v.isAdmin) return;
  if (t.status !== 'published') throw notFound('Timetable not found');
}

const ENTRY_SELECT = {
  id: true, classId: true, day: true, periodId: true, subjectId: true, teacherId: true, roomId: true, updatedAt: true,
  class: { select: { id: true, name: true, levelId: true, archivedAt: true, level: { select: { name: true, sortOrder: true } } } },
  subject: { select: { id: true, name: true, code: true } },
  teacher: { select: { id: true, title: true, firstName: true, middleName: true, lastName: true, status: true, archivedAt: true } },
  room: { select: { id: true, name: true, code: true, capacity: true, isActive: true } },
  period: { select: { id: true, name: true, startTime: true, endTime: true, kind: true } },
};
const lessonOut = (e) => ({
  id: e.id,
  day: e.day,
  periodId: e.periodId,
  classId: e.classId,
  className: e.class.name,
  subject: e.subject,
  teacher: e.teacher ? { id: e.teacher.id, name: staffName(e.teacher) } : null,
  room: e.room ? { id: e.room.id, name: e.room.name, code: e.room.code } : null,
});
const slotText = (dayKey, p) => `${WEEKDAY_LABELS[dayKey]}, ${p.name} (${p.startTime}–${p.endTime})`;

function touch(db, t, user) {
  return db.timetable.update({ where: { id: t.id }, data: { lastChangedAt: new Date(), lastChangedById: user.id, ...(t.status === 'published' ? { changedSincePublish: true } : {}) } });
}
function log(db, user, action, entityId, summary) {
  return db.activityLog.create({ data: { actorId: user.id, action, entity: 'timetable', entityId, summary: summary.slice(0, 255) } });
}

/** The timetable families and teachers follow: published, in the active year, the term running today (else the current term, else the latest). */
async function currentPublished(db) {
  const list = await db.timetable.findMany({ where: { status: 'published', term: { academicYear: { isCurrent: true } } }, select: TT_SELECT, orderBy: { term: { startDate: 'desc' } } });
  const today = todayIso();
  return list.find((t) => iso(t.term.startDate) <= today && iso(t.term.endDate) >= today) ?? list.find((t) => t.term.isCurrent) ?? list[0] ?? null;
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export async function getOptions(req, { academicYearId }) {
  const { db } = req;
  const v = await viewer(req);
  const [years, year, periods, dayConfig, settings] = await Promise.all([
    db.academicYear.findMany({ orderBy: { startDate: 'desc' }, include: { terms: { orderBy: { number: 'asc' } } } }),
    resolveYear(db, academicYearId),
    loadPeriods(db),
    loadDayConfig(db),
    getSettings(db, req.schoolId),
  ]);
  const base = {
    canManage: v.isAdmin,
    myStaffId: v.staffId,
    periods: periods.map(periodOut),
    ...dayConfig,
    school: { name: settings.name, logo: settings.images?.logo ?? settings.logoUrl ?? null, motto: settings.motto ?? null },
    years: years.map((y) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent, archivedAt: y.archivedAt, terms: y.terms.map((t) => ({ id: t.id, name: t.name, number: t.number, isCurrent: t.isCurrent, startDate: iso(t.startDate), endDate: iso(t.endDate) })) })),
  };
  if (!year) return { ...base, yearId: null, timetables: [], classes: [], subjects: [], staff: [], rooms: [], assignments: [], offerings: [] };
  const [timetables, classes, subjects, staff, rooms, assignments, offerings] = await Promise.all([
    db.timetable.findMany({ where: { term: { academicYearId: year.id }, ...(v.isAdmin ? {} : { status: 'published' }) }, select: TT_SELECT, orderBy: { term: { number: 'asc' } } }),
    db.schoolClass.findMany({
      where: { academicYearId: year.id },
      orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }],
      select: { id: true, name: true, levelId: true, capacity: true, archivedAt: true, classTeacherId: true, level: { select: { name: true, phase: true } }, _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } } },
    }),
    db.subject.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true, code: true, phase: true } }),
    // Teachers only see themselves in the staff list (staff records are private).
    db.staff.findMany({
      where: { archivedAt: null, ...(v.isAdmin ? {} : { id: v.staffId ?? '__none__' }) },
      orderBy: [{ staffType: 'asc' }, { lastName: 'asc' }, { firstName: 'asc' }],
      select: { id: true, title: true, firstName: true, middleName: true, lastName: true, staffType: true, status: true },
    }),
    v.isAdmin ? db.examVenue.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }) : [],
    db.classSubject.findMany({ where: { class: { academicYearId: year.id } }, select: { classId: true, subjectId: true, teacherId: true, coTeachers: { select: { staffId: true } } } }),
    db.subjectOffering.findMany({ where: { academicYearId: year.id }, select: { levelId: true, subjectId: true } }),
  ]);
  return {
    ...base,
    yearId: year.id,
    timetables: timetables.map(ttOut),
    classes: classes.map((c) => ({ id: c.id, name: c.name, levelId: c.levelId, levelName: c.level.name, phase: c.level.phase, students: c._count.enrollments, archived: Boolean(c.archivedAt), classTeacherId: c.classTeacherId })),
    subjects,
    staff: staff.map((s) => ({ id: s.id, name: staffName(s), staffType: s.staffType, status: s.status })),
    rooms: rooms.map(roomOut),
    assignments,
    offerings,
  };
}

// ---------------------------------------------------------------------------
// Lesson checks
// ---------------------------------------------------------------------------

/**
 * Everything wrong with a lesson (conflicts block saving) and worth knowing
 * (warnings don't). data = { classId, day, periodId, subjectId, teacherId, roomId }.
 */
async function checkLesson(db, t, data, entryId = null) {
  const [cls, period, subject, teacher, room, dayConfig, sameSlot, assignment, offering, load, teaching] = await Promise.all([
    db.schoolClass.findFirst({ where: { id: data.classId }, select: { id: true, name: true, academicYearId: true, archivedAt: true, levelId: true, level: { select: { name: true, phase: true } }, _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } } } }),
    db.period.findFirst({ where: { id: data.periodId } }),
    db.subject.findFirst({ where: { id: data.subjectId } }),
    data.teacherId ? db.staff.findFirst({ where: { id: data.teacherId }, select: { id: true, title: true, firstName: true, middleName: true, lastName: true, status: true, archivedAt: true, staffType: true } }) : null,
    data.roomId ? db.examVenue.findFirst({ where: { id: data.roomId } }) : null,
    loadDayConfig(db),
    db.timetableEntry.findMany({
      where: {
        timetableId: t.id, day: data.day, periodId: data.periodId,
        ...(entryId ? { id: { not: entryId } } : {}),
        OR: [{ classId: data.classId }, ...(data.teacherId ? [{ teacherId: data.teacherId }] : []), ...(data.roomId ? [{ roomId: data.roomId }] : [])],
      },
      select: ENTRY_SELECT,
    }),
    db.classSubject.findFirst({ where: { classId: data.classId, subjectId: data.subjectId }, select: { teacherId: true, coTeachers: { select: { staffId: true } } } }),
    db.schoolClass.findFirst({ where: { id: data.classId } }).then((c) => (c ? db.subjectOffering.findFirst({ where: { academicYearId: c.academicYearId, levelId: c.levelId, subjectId: data.subjectId } }) : null)),
    data.teacherId ? db.timetableEntry.count({ where: { timetableId: t.id, teacherId: data.teacherId, ...(entryId ? { id: { not: entryId } } : {}) } }) : 0,
    loadTeachingSettings(db),
  ]);

  const conflicts = [];
  const warnings = [];
  if (!cls) throw validation('classId', 'Choose a class from the list');
  if (!period) throw validation('periodId', 'Choose a period from the list');
  if (!subject) throw validation('subjectId', 'Choose a subject from the list');
  if (data.teacherId && !teacher) throw validation('teacherId', 'Choose a teacher from the list');
  if (data.roomId && !room) throw validation('roomId', 'Choose a room from the list');
  const where = { day: data.day, dayLabel: WEEKDAY_LABELS[data.day], period: periodOut(period) };
  const add = (type, message, existing = null) => conflicts.push({ type, message, ...where, existing });

  if (cls.academicYearId !== t.term.academicYear.id) add('class', `${cls.name} belongs to another academic year than this timetable (${t.term.academicYear.name}).`);
  if (cls.archivedAt) add('class', `${cls.name} is archived.`);
  if (!dayConfig.schoolDays.includes(data.day)) add('period', `${WEEKDAY_LABELS[data.day]} is not a school day. Add it under Periods & settings first.`);
  if (period.kind !== 'lesson') add('period', `${period.name} (${period.startTime}–${period.endTime}) is a ${PERIOD_KIND_LABELS[period.kind].toLowerCase()} period, so it can't take a lesson.`);
  if (!subject.isActive) add('subject', `${subject.name} is no longer active.`);
  if (subject.phase && subject.phase !== cls.level.phase) add('subject', `${subject.name} is a ${subject.phase} subject and ${cls.name} is ${cls.level.phase}.`);
  if (teacher && (teacher.archivedAt || teacher.status === 'left')) add('teacher', `${staffName(teacher)} has left the school.`);
  if (room && !room.isActive) add('room', `${room.name} is out of use.`);
  if (!data.roomId && dayConfig.roomRequired) add('room', 'Your school requires a room for every lesson.');

  for (const e of sameSlot) {
    const existing = lessonOut(e);
    const what = `${e.subject.name} for ${e.class.name}${e.teacher ? ` with ${staffName(e.teacher)}` : ''}${e.room ? ` in ${e.room.name}` : ''}`;
    if (e.classId === data.classId) add('class', `${cls.name} already has ${e.subject.name} on ${slotText(data.day, period)}.`, existing);
    if (data.teacherId && e.teacherId === data.teacherId) add('teacher', `${staffName(teacher)} already teaches ${what} on ${slotText(data.day, period)}.`, existing);
    if (data.roomId && e.roomId === data.roomId) add('room', `${room.name} is already booked for ${what} on ${slotText(data.day, period)}.`, existing);
  }

  if (!offering) warnings.push(`${subject.name} isn't offered for ${cls.level.name} in this year (Classes & Subjects).`);
  if (!data.teacherId) warnings.push('No teacher assigned yet.');
  else {
    // Teaching assignments (Classes → Teaching structure): main teacher or a co-teacher of the subject in the class.
    const assigned = assignment && (assignment.teacherId === data.teacherId || assignment.coTeachers.some((c) => c.staffId === data.teacherId));
    if (!assigned) {
      const message = assignment?.teacherId
        ? `${staffName(teacher)} isn't assigned to teach ${subject.name} in ${cls.name}.`
        : `${cls.name} has no ${subject.name} teacher assigned yet, so ${staffName(teacher)} isn't assigned to it.`;
      // Settings → Academic Structure: lessons must follow the assignments (default), or only warn.
      if (teaching.timetableUsesAssignments) add('teacher', `${message} Assign them under Classes → Teaching structure first.`);
      else warnings.push(message);
    }
    if (teacher.status === 'on_leave' || teacher.status === 'suspended') warnings.push(`${staffName(teacher)} is ${teacher.status === 'on_leave' ? 'on leave' : 'suspended'}.`);
    if (teacher.staffType === 'non_teaching') warnings.push(`${staffName(teacher)} is non-teaching staff.`);
    if (load + 1 > TIMETABLE_HEAVY_LOAD) warnings.push(`${staffName(teacher)} would have ${load + 1} lessons a week.`);
  }
  if (room && cls._count.enrollments > room.capacity) warnings.push(`${cls.name} has ${cls._count.enrollments} students and ${room.name} seats ${room.capacity}.`);
  if (!data.roomId && !dayConfig.roomRequired) warnings.push('No room assigned.');
  return { conflicts, warnings, cls, period, subject, teacher, room };
}

function refuse(check) {
  const first = check.conflicts[0];
  throw new HttpError(409, 'TIMETABLE_CONFLICT', check.conflicts.length === 1 ? first.message : `${first.message} (and ${plural(check.conflicts.length - 1, 'more problem')})`, { conflicts: check.conflicts, warnings: check.warnings });
}

/** A unique index stopped a racing save: explain it from a fresh check. */
async function raced(db, t, data, entryId) {
  const again = await checkLesson(db, t, data, entryId);
  if (again.conflicts.length) refuse(again);
  return conflict('TIMETABLE_CHANGED', 'Someone else changed this slot at the same moment. Reload the timetable and try again.');
}

export async function checkEntry(req, data) {
  const t = await loadTimetable(req, data.timetableId);
  const c = await checkLesson(req.db, t, data, data.entryId);
  return { ok: !c.conflicts.length, conflicts: c.conflicts, warnings: c.warnings };
}

export async function createEntry(req, data) {
  const { db, user } = req;
  const t = await loadTimetable(req, data.timetableId, { forEdit: true });
  const c = await checkLesson(db, t, data);
  if (c.conflicts.length) refuse(c);
  try {
    const [entry] = await db.$transaction([
      db.timetableEntry.create({ data: { timetableId: t.id, classId: data.classId, day: data.day, periodId: data.periodId, subjectId: data.subjectId, teacherId: data.teacherId, roomId: data.roomId, updatedById: user.id }, select: ENTRY_SELECT }),
      touch(db, t, user),
      log(db, user, 'timetable.lesson_added', t.id, `Added ${c.subject.name} for ${c.cls.name} on ${slotText(data.day, c.period)}${c.teacher ? ` (${staffName(c.teacher)})` : ''}${c.room ? ` in ${c.room.name}` : ''}`),
    ]);
    return { lesson: lessonOut(entry), warnings: c.warnings };
  } catch (err) {
    if (err?.code === 'P2002') throw await raced(db, t, data, null);
    throw err;
  }
}

export async function updateEntry(req, id, data) {
  const { db, user } = req;
  const old = await db.timetableEntry.findFirst({ where: { id }, select: { ...ENTRY_SELECT, timetableId: true } });
  if (!old) throw notFound('Lesson not found');
  const t = await loadTimetable(req, old.timetableId, { forEdit: true });
  const c = await checkLesson(db, t, data, id);
  if (c.conflicts.length) refuse(c);
  const moved = old.day !== data.day || old.periodId !== data.periodId;
  const changes = [];
  if (moved) changes.push(`moved from ${slotText(old.day, old.period)} to ${slotText(data.day, c.period)}`);
  if (old.subjectId !== data.subjectId) changes.push(`subject ${old.subject.name} → ${c.subject.name}`);
  if (old.classId !== data.classId) changes.push(`class ${old.class.name} → ${c.cls.name}`);
  if ((old.teacherId ?? null) !== (data.teacherId ?? null)) changes.push(`teacher ${old.teacher ? staffName(old.teacher) : 'none'} → ${c.teacher ? staffName(c.teacher) : 'none'}`);
  if ((old.roomId ?? null) !== (data.roomId ?? null)) changes.push(`room ${old.room?.name ?? 'none'} → ${c.room?.name ?? 'none'}`);
  if (!changes.length) return { lesson: lessonOut(old), warnings: c.warnings };
  try {
    const [entry] = await db.$transaction([
      db.timetableEntry.update({ where: { id }, data: { classId: data.classId, day: data.day, periodId: data.periodId, subjectId: data.subjectId, teacherId: data.teacherId, roomId: data.roomId, updatedById: user.id }, select: ENTRY_SELECT }),
      touch(db, t, user),
      log(db, user, moved ? 'timetable.lesson_moved' : 'timetable.lesson_changed', t.id, `${old.subject.name} for ${old.class.name}: ${changes.join('; ')}`),
    ]);
    return { lesson: lessonOut(entry), warnings: c.warnings };
  } catch (err) {
    if (err?.code === 'P2002') throw await raced(db, t, data, id);
    throw err;
  }
}

export async function deleteEntry(req, id) {
  const { db, user } = req;
  const old = await db.timetableEntry.findFirst({ where: { id }, select: { ...ENTRY_SELECT, timetableId: true } });
  if (!old) throw notFound('Lesson not found');
  const t = await loadTimetable(req, old.timetableId, { forEdit: true });
  await db.$transaction([
    db.timetableEntry.delete({ where: { id } }),
    touch(db, t, user),
    log(db, user, 'timetable.lesson_removed', t.id, `Removed ${old.subject.name} for ${old.class.name} on ${slotText(old.day, old.period)}`),
  ]);
}

// ---------------------------------------------------------------------------
// Timetables
// ---------------------------------------------------------------------------

/** Problems that block publishing, and warnings, for a whole timetable. */
async function validateTimetable(db, t) {
  const [entries, dayConfig, classes] = await Promise.all([
    db.timetableEntry.findMany({ where: { timetableId: t.id }, select: ENTRY_SELECT }),
    loadDayConfig(db),
    db.schoolClass.findMany({ where: { academicYearId: t.term.academicYear.id, archivedAt: null }, select: { id: true, name: true, _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } } } }),
  ]);
  const problems = [];
  const warnings = [];
  const at = (e) => `${e.subject.name} for ${e.class.name} on ${slotText(e.day, e.period)}`;
  if (!entries.length) problems.push({ code: 'NO_LESSONS', message: 'The timetable has no lessons yet.' });
  for (const e of entries) {
    if (e.period.kind !== 'lesson') problems.push({ code: 'PERIOD', message: `${at(e)}: ${e.period.name} is no longer a lesson period.`, lessonId: e.id });
    if (!dayConfig.schoolDays.includes(e.day)) problems.push({ code: 'DAY', message: `${at(e)}: ${WEEKDAY_LABELS[e.day]} is no longer a school day.`, lessonId: e.id });
    if (e.class.archivedAt) problems.push({ code: 'CLASS', message: `${at(e)}: ${e.class.name} is archived.`, lessonId: e.id });
    if (e.teacher && (e.teacher.archivedAt || e.teacher.status === 'left')) problems.push({ code: 'TEACHER', message: `${at(e)}: ${staffName(e.teacher)} has left the school.`, lessonId: e.id });
    if (e.room && !e.room.isActive) problems.push({ code: 'ROOM', message: `${at(e)}: ${e.room.name} is out of use.`, lessonId: e.id });
    if (!e.room && dayConfig.roomRequired) problems.push({ code: 'ROOM_REQUIRED', message: `${at(e)} has no room.`, lessonId: e.id });
  }
  const withLessons = new Set(entries.map((e) => e.classId));
  const without = classes.filter((c) => !withLessons.has(c.id));
  if (without.length) warnings.push(`${plural(without.length, 'class')} without lessons: ${without.slice(0, 8).map((c) => c.name).join(', ')}${without.length > 8 ? ' …' : ''}.`);
  const noTeacher = entries.filter((e) => !e.teacherId).length;
  if (noTeacher) warnings.push(`${plural(noTeacher, 'lesson')} without a teacher.`);
  const noRoom = entries.filter((e) => !e.roomId).length;
  if (noRoom && !dayConfig.roomRequired) warnings.push(`${plural(noRoom, 'lesson')} without a room.`);
  const size = new Map(classes.map((c) => [c.id, c._count.enrollments]));
  const tooSmall = entries.filter((e) => e.room && (size.get(e.classId) ?? 0) > e.room.capacity).length;
  if (tooSmall) warnings.push(`${plural(tooSmall, 'lesson')} in a room smaller than the class.`);
  const loads = new Map();
  for (const e of entries) if (e.teacherId) loads.set(e.teacherId, { name: staffName(e.teacher), n: (loads.get(e.teacherId)?.n ?? 0) + 1, away: ['on_leave', 'suspended'].includes(e.teacher.status) });
  for (const l of loads.values()) {
    if (l.n > TIMETABLE_HEAVY_LOAD) warnings.push(`${l.name} has ${l.n} lessons a week.`);
    if (l.away) warnings.push(`${l.name} is on leave or suspended but has lessons.`);
  }
  return { problems, warnings, entries, classes, dayConfig };
}

export async function createTimetable(req, data) {
  const { db, user } = req;
  const term = await db.term.findFirst({ where: { id: data.termId }, include: { academicYear: true } });
  if (!term) throw validation('termId', 'Choose a term from the list');
  if (term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', `${term.academicYear.name} is archived.`);
  const exists = await db.timetable.findFirst({ where: { termId: term.id }, select: { id: true } });
  if (exists) throw conflict('TIMETABLE_EXISTS', `${term.name} of ${term.academicYear.name} already has a timetable.`, { timetableId: exists.id });

  let copy = [];
  let skipped = 0;
  if (data.copyFromId) {
    const source = await db.timetable.findFirst({ where: { id: data.copyFromId }, select: { id: true, term: { select: { academicYearId: true } } } });
    if (!source) throw validation('copyFromId', 'Choose a timetable to copy from the list');
    const [entries, targetClasses, dayConfig] = await Promise.all([
      db.timetableEntry.findMany({ where: { timetableId: source.id }, select: { classId: true, day: true, periodId: true, subjectId: true, teacherId: true, roomId: true, class: { select: { name: true, levelId: true } }, period: { select: { kind: true } }, teacher: { select: { archivedAt: true, status: true } }, room: { select: { isActive: true } } } }),
      db.schoolClass.findMany({ where: { academicYearId: term.academicYearId, archivedAt: null }, select: { id: true, name: true, levelId: true } }),
      loadDayConfig(db),
    ]);
    // Another year has other classes: match them by grade and name.
    const sameYear = source.term.academicYearId === term.academicYearId;
    const target = new Map(targetClasses.map((c) => [sameYear ? c.id : `${c.levelId}|${c.name.toLowerCase()}`, c.id]));
    for (const e of entries) {
      const classId = target.get(sameYear ? e.classId : `${e.class.levelId}|${e.class.name.toLowerCase()}`);
      if (!classId || e.period.kind !== 'lesson' || !dayConfig.schoolDays.includes(e.day)) { skipped++; continue; }
      const teacherId = e.teacher && !e.teacher.archivedAt && e.teacher.status !== 'left' ? e.teacherId : null;
      const roomId = e.room?.isActive ? e.roomId : null;
      copy.push({ classId, day: e.day, periodId: e.periodId, subjectId: e.subjectId, teacherId, roomId, updatedById: user.id });
    }
  }
  const id = await db.$transaction(async (tx) => {
    const t = await tx.timetable.create({ data: { termId: term.id, notes: data.notes, lastChangedAt: new Date(), lastChangedById: user.id } });
    if (copy.length) await tx.timetableEntry.createMany({ data: copy.map((e) => ({ ...e, timetableId: t.id })), skipDuplicates: true });
    await tx.activityLog.create({ data: { actorId: user.id, action: 'timetable.created', entity: 'timetable', entityId: t.id, summary: `Created the ${term.name} ${term.academicYear.name} timetable${data.copyFromId ? ` (copied ${plural(copy.length, 'lesson')}${skipped ? `, ${skipped} skipped` : ''})` : ''}` } });
    return t.id;
  });
  return { timetable: ttOut(await loadTimetable(req, id)), copied: copy.length, skipped };
}

export async function getTimetable(req, id) {
  const { db } = req;
  const v = await viewer(req);
  const t = await loadTimetable(req, id);
  assertCanView(v, t);
  const out = { timetable: ttOut(t), canManage: v.isAdmin };
  if (!v.isAdmin) return out;
  const [check, history, recipients] = await Promise.all([
    validateTimetable(db, t),
    db.activityLog.findMany({ where: { entity: 'timetable', entityId: id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, action: true, summary: true, createdAt: true, actor: { select: { firstName: true, lastName: true } } } }),
    recipientIds(db, id),
  ]);
  return { ...out, problems: check.problems, warnings: check.warnings, recipients: recipients.size, history: history.map((h) => ({ id: h.id, action: h.action, summary: h.summary, at: h.createdAt, by: userName(h.actor) })) };
}

/** Accounts told about a published timetable: teachers with lessons, students and guardians of classes with lessons. */
async function recipientIds(db, timetableId) {
  const entries = await db.timetableEntry.findMany({ where: { timetableId }, select: { classId: true, teacher: { select: { userId: true, user: { select: { isActive: true } } } } } });
  const ids = new Set();
  for (const e of entries) if (e.teacher?.userId && e.teacher.user?.isActive) ids.add(e.teacher.userId);
  const classIds = [...new Set(entries.map((e) => e.classId))];
  if (classIds.length) {
    const enrolled = await db.enrollment.findMany({
      where: { classId: { in: classIds }, student: { archivedAt: null } },
      select: { student: { select: { userId: true, user: { select: { isActive: true } }, guardians: { select: { guardian: { select: { userId: true, user: { select: { isActive: true } } } } } } } } },
    });
    for (const { student } of enrolled) {
      if (student.userId && student.user?.isActive) ids.add(student.userId);
      for (const g of student.guardians) if (g.guardian.userId && g.guardian.user?.isActive) ids.add(g.guardian.userId);
    }
  }
  return ids;
}

export async function publishTimetable(req, id, { notify, note }) {
  const { db, user } = req;
  const t = await loadTimetable(req, id, { forEdit: true });
  const check = await validateTimetable(db, t);
  if (check.problems.length) {
    throw new HttpError(409, 'TIMETABLE_INVALID', `Fix ${plural(check.problems.length, 'problem')} before publishing: ${check.problems[0].message}`, { problems: check.problems, warnings: check.warnings });
  }
  const update = t.status === 'published';
  const at = new Date();
  await db.$transaction([
    db.timetable.update({ where: { id }, data: { status: 'published', publishedAt: at, publishedById: user.id, changedSincePublish: false } }),
    log(db, user, update ? 'timetable.republished' : 'timetable.published', id, `${update ? 'Published changes to' : 'Published'} the ${t.term.name} ${t.term.academicYear.name} timetable${note ? `: ${note}` : ''}`),
  ]);
  let notified = 0;
  if (notify) {
    try {
      const ids = await recipientIds(db, id);
      if (ids.size) {
        const res = await db.notification.createMany({
          data: [...ids].map((userId) => ({
            userId,
            key: `timetable:${id}:${at.getTime()}`,
            title: update ? `Timetable updated: ${t.term.name}` : `Timetable published: ${t.term.name}`,
            body: `${update ? 'The lesson timetable has changed' : 'The lesson timetable is available'} (${t.term.name}, ${t.term.academicYear.name}).${note ? ` ${note}` : ''}`.slice(0, 500),
            link: '/timetable',
          })),
          skipDuplicates: true,
        });
        notified = res.count;
      }
    } catch (err) {
      console.error('Timetable notifications failed:', err?.message);
    }
  }
  return { timetable: ttOut(await loadTimetable(req, id)), notified };
}

export async function archiveTimetable(req, id) {
  const { db, user } = req;
  const t = await loadTimetable(req, id);
  if (t.status === 'archived') return { timetable: ttOut(t) };
  await db.$transaction([
    db.timetable.update({ where: { id }, data: { status: 'archived', archivedAt: new Date(), archivedById: user.id } }),
    log(db, user, 'timetable.archived', id, `Archived the ${t.term.name} ${t.term.academicYear.name} timetable`),
  ]);
  return { timetable: ttOut(await loadTimetable(req, id)) };
}

/** Archived → draft (families stop seeing it until it is published again). */
export async function restoreTimetable(req, id) {
  const { db, user } = req;
  const t = await loadTimetable(req, id);
  if (t.status !== 'archived') throw conflict('TIMETABLE_NOT_ARCHIVED', 'Only archived timetables can be restored.');
  if (t.term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', `${t.term.academicYear.name} is archived.`);
  await db.$transaction([
    db.timetable.update({ where: { id }, data: { status: 'draft', archivedAt: null, archivedById: null } }),
    log(db, user, 'timetable.restored', id, `Restored the ${t.term.name} ${t.term.academicYear.name} timetable as a draft`),
  ]);
  return { timetable: ttOut(await loadTimetable(req, id)) };
}

/** Drafts only: published timetables are archived, never deleted. */
export async function deleteTimetable(req, id) {
  const { db, user } = req;
  const t = await loadTimetable(req, id);
  if (t.status !== 'draft' || t.publishedAt) throw conflict('TIMETABLE_PUBLISHED', 'This timetable has been published. Archive it instead.');
  await db.$transaction([
    db.timetable.delete({ where: { id } }),
    log(db, user, 'timetable.deleted', id, `Deleted the draft ${t.term.name} ${t.term.academicYear.name} timetable (${plural(t._count.entries, 'lesson')})`),
  ]);
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

async function gridBase(db, t) {
  const [periods, dayConfig] = await Promise.all([loadPeriods(db), loadDayConfig(db)]);
  return { timetable: ttOut(t), periods: periods.map(periodOut), days: dayConfig.schoolDays };
}

export async function getClassTimetable(req, id, classId) {
  const { db } = req;
  const v = await viewer(req);
  const t = await loadTimetable(req, id);
  assertCanView(v, t);
  const cls = await db.schoolClass.findFirst({ where: { id: classId }, select: { id: true, name: true, academicYearId: true, _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } }, classTeacher: { select: { title: true, firstName: true, middleName: true, lastName: true } }, level: { select: { name: true } } } });
  if (!cls) throw notFound('Class not found');
  const [base, entries] = await Promise.all([gridBase(db, t), db.timetableEntry.findMany({ where: { timetableId: id, classId }, select: ENTRY_SELECT })]);
  return { ...base, owner: { kind: 'class', id: cls.id, name: cls.name, level: cls.level.name, students: cls._count.enrollments, classTeacher: staffName(cls.classTeacher) }, lessons: entries.map(lessonOut) };
}

export async function getTeacherTimetable(req, id, staffId) {
  const { db } = req;
  const v = await viewer(req);
  if (!v.isAdmin && v.staffId !== staffId) throw forbidden('Teachers can open their own timetable only');
  const t = await loadTimetable(req, id);
  assertCanView(v, t);
  const staff = await db.staff.findFirst({ where: { id: staffId }, select: { id: true, title: true, firstName: true, middleName: true, lastName: true, jobTitle: true } });
  if (!staff) throw notFound('Teacher not found');
  const [base, entries] = await Promise.all([gridBase(db, t), db.timetableEntry.findMany({ where: { timetableId: id, teacherId: staffId }, select: ENTRY_SELECT })]);
  return { ...base, owner: { kind: 'teacher', id: staff.id, name: staffName(staff), jobTitle: staff.jobTitle }, lessons: entries.map(lessonOut) };
}

export async function getRoomTimetable(req, id, roomId) {
  const { db } = req;
  const t = await loadTimetable(req, id);
  const room = await db.examVenue.findFirst({ where: { id: roomId } });
  if (!room) throw notFound('Room not found');
  const [base, entries] = await Promise.all([gridBase(db, t), db.timetableEntry.findMany({ where: { timetableId: id, roomId }, select: ENTRY_SELECT })]);
  return { ...base, owner: { kind: 'room', id: room.id, name: room.name, code: room.code, capacity: room.capacity }, lessons: entries.map(lessonOut) };
}

/** The whole school: every class's lessons (admins; teachers for published timetables). */
export async function getOverview(req, id) {
  const { db } = req;
  const v = await viewer(req);
  const t = await loadTimetable(req, id);
  assertCanView(v, t);
  const [base, entries, classes] = await Promise.all([
    gridBase(db, t),
    db.timetableEntry.findMany({ where: { timetableId: id }, select: ENTRY_SELECT }),
    db.schoolClass.findMany({ where: { academicYearId: t.term.academicYear.id, archivedAt: null }, orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }], select: { id: true, name: true } }),
  ]);
  return { ...base, classes, lessons: entries.map(lessonOut) };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function getDashboard(req, f) {
  const { db } = req;
  const year = await resolveYear(db, f.academicYearId);
  if (!year) return { year: null };
  const timetables = await db.timetable.findMany({ where: { term: { academicYearId: year.id } }, select: TT_SELECT, orderBy: { term: { number: 'asc' } } });
  const today = todayIso();
  const t = f.termId
    ? timetables.find((x) => x.termId === f.termId) ?? null
    : timetables.find((x) => iso(x.term.startDate) <= today && iso(x.term.endDate) >= today) ?? timetables.find((x) => x.term.isCurrent) ?? timetables[timetables.length - 1] ?? null;
  const term = f.termId ? year.terms.find((x) => x.id === f.termId) : t?.term ?? year.terms.find((x) => x.isCurrent) ?? year.terms[0];
  const [periods, classes] = await Promise.all([
    loadPeriods(db),
    db.schoolClass.findMany({ where: { academicYearId: year.id, archivedAt: null, ...(f.classId ? { id: f.classId } : {}) }, orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }], select: { id: true, name: true } }),
  ]);
  const base = { year: { id: year.id, name: year.name }, term: term ? { id: term.id, name: term.name } : null, timetables: timetables.map(ttOut), periodsSet: periods.length > 0, teachingPeriods: periods.filter((p) => p.kind === 'lesson').length };
  if (!t) {
    return { ...base, timetable: null, stats: { classes: classes.length, complete: 0, partial: 0, empty: classes.length, lessons: 0, teachers: 0, rooms: 0, problems: 0 }, classes: classes.map((c) => ({ ...c, lessons: 0, state: 'empty' })), teachers: [], days: [], problems: [], warnings: [] };
  }
  const check = await validateTimetable(db, t);
  const slots = periods.filter((p) => p.kind === 'lesson').length * check.dayConfig.schoolDays.length;
  let entries = check.entries;
  if (f.teacherId) entries = entries.filter((e) => e.teacherId === f.teacherId);
  if (f.day) entries = entries.filter((e) => e.day === f.day);
  const classIds = new Set(classes.map((c) => c.id));
  entries = entries.filter((e) => classIds.has(e.classId));
  const perClass = new Map();
  for (const e of check.entries) if (classIds.has(e.classId)) perClass.set(e.classId, (perClass.get(e.classId) ?? 0) + 1);
  const classRows = classes.map((c) => {
    const n = perClass.get(c.id) ?? 0;
    return { ...c, lessons: n, slots, state: !n ? 'empty' : n >= slots ? 'complete' : 'partial' };
  });
  const teachers = new Map();
  for (const e of entries) if (e.teacherId) {
    const row = teachers.get(e.teacherId) ?? { id: e.teacherId, name: staffName(e.teacher), lessons: 0, classes: new Set() };
    row.lessons++;
    row.classes.add(e.class.name);
    teachers.set(e.teacherId, row);
  }
  const lessonsPerDay = check.dayConfig.schoolDays.map((d) => ({ day: d, label: WEEKDAY_LABELS[d], lessons: entries.filter((e) => e.day === d).length }));
  return {
    ...base,
    timetable: ttOut(t),
    stats: {
      classes: classRows.length,
      complete: classRows.filter((c) => c.state === 'complete').length,
      partial: classRows.filter((c) => c.state === 'partial').length,
      empty: classRows.filter((c) => c.state === 'empty').length,
      lessons: entries.length,
      teachers: new Set(entries.map((e) => e.teacherId).filter(Boolean)).size,
      rooms: new Set(entries.map((e) => e.roomId).filter(Boolean)).size,
      problems: check.problems.filter((p) => p.code !== 'NO_LESSONS').length,
    },
    classes: classRows,
    teachers: [...teachers.values()].map((r) => ({ ...r, classes: [...r.classes].sort(), heavy: r.lessons > TIMETABLE_HEAVY_LOAD })).sort((a, b) => b.lessons - a.lessons),
    days: lessonsPerDay,
    problems: check.problems,
    warnings: check.warnings,
  };
}

// ---------------------------------------------------------------------------
// Families and the signed-in teacher
// ---------------------------------------------------------------------------

/**
 * Parents: each linked child's class timetable. Students: their own class's.
 * Teachers (and admins with a staff record): their own lessons. Published only.
 */
export async function getMine(req) {
  const { db, user } = req;
  const t = await currentPublished(db);
  const [periods, dayConfig, settings] = await Promise.all([loadPeriods(db), loadDayConfig(db), getSettings(db, req.schoolId)]);
  const base = {
    timetable: t ? ttOut(t) : null,
    periods: periods.map(periodOut),
    days: dayConfig.schoolDays,
    school: { name: settings.name, logo: settings.images?.logo ?? settings.logoUrl ?? null },
  };
  const people = [];

  const staff = await db.staff.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true, title: true, firstName: true, middleName: true, lastName: true } });
  if (staff) {
    const lessons = t ? await db.timetableEntry.findMany({ where: { timetableId: t.id, teacherId: staff.id }, select: ENTRY_SELECT }) : [];
    people.push({ key: `staff:${staff.id}`, kind: 'teacher', name: staffName(staff), subtitle: 'My teaching timetable', lessons: lessons.map(lessonOut) });
  }

  const [guardian, self] = await Promise.all([
    db.guardian.findFirst({ where: { userId: user.id }, select: { students: { select: { studentId: true } } } }),
    user.role === ROLES.STUDENT ? db.student.findFirst({ where: { userId: user.id }, select: { id: true } }) : null,
  ]);
  const ids = [...new Set([...(self ? [self.id] : []), ...(guardian?.students.map((s) => s.studentId) ?? [])])];
  if (ids.length) {
    const students = await db.student.findMany({
      where: { id: { in: ids }, archivedAt: null },
      select: { id: true, firstName: true, middleName: true, lastName: true, enrollments: { where: { academicYear: { isCurrent: true } }, select: { class: { select: { id: true, name: true } } } } },
    });
    const classIds = [...new Set(students.map((s) => s.enrollments[0]?.class.id).filter(Boolean))];
    const entries = t && classIds.length ? await db.timetableEntry.findMany({ where: { timetableId: t.id, classId: { in: classIds } }, select: ENTRY_SELECT }) : [];
    for (const s of students.sort((a, b) => (a.id === self?.id ? -1 : b.id === self?.id ? 1 : a.firstName.localeCompare(b.firstName)))) {
      const cls = s.enrollments[0]?.class ?? null;
      people.push({
        key: `student:${s.id}`,
        kind: s.id === self?.id ? 'self' : 'child',
        name: studentFullName(s),
        subtitle: cls ? cls.name : 'Not in a class this year',
        classId: cls?.id ?? null,
        lessons: cls ? entries.filter((e) => e.classId === cls.id).map(lessonOut) : [],
      });
    }
  }
  return { ...base, people };
}

// ---------------------------------------------------------------------------
// School day: periods and school days
// ---------------------------------------------------------------------------

export async function getPeriods(req) {
  const { db } = req;
  const [periods, dayConfig, usage] = await Promise.all([
    loadPeriods(db),
    loadDayConfig(db),
    db.timetableEntry.groupBy({ by: ['periodId'], _count: { _all: true } }),
  ]);
  const used = new Map(usage.map((u) => [u.periodId, u._count._all]));
  return { periods: periods.map((p) => ({ ...periodOut(p), lessons: used.get(p.id) ?? 0 })), ...dayConfig, canManage: req.user.role === ROLES.ADMIN };
}

/** Replaces the school day: periods with an id are updated, new ones created, missing ones deleted. */
export async function savePeriods(req, { periods }) {
  const { db, user } = req;
  const existing = await db.period.findMany({ include: { _count: { select: { entries: true } } } });
  const byId = new Map(existing.map((p) => [p.id, p]));
  for (const p of periods) if (p.id && !byId.has(p.id)) throw validation('periods', 'A period was removed by someone else. Reload and try again.');
  const keep = new Set(periods.filter((p) => p.id).map((p) => p.id));
  const removed = existing.filter((p) => !keep.has(p.id));
  const inUse = removed.filter((p) => p._count.entries);
  if (inUse.length) throw conflict('PERIOD_IN_USE', `${inUse.map((p) => p.name).join(', ')} ${inUse.length === 1 ? 'has' : 'have'} lessons. Move or remove those lessons first.`);
  const demoted = periods.filter((p) => p.id && p.kind !== 'lesson' && byId.get(p.id).kind === 'lesson' && byId.get(p.id)._count.entries);
  if (demoted.length) throw conflict('PERIOD_IN_USE', `${demoted.map((p) => byId.get(p.id).name).join(', ')} ${demoted.length === 1 ? 'has' : 'have'} lessons, so ${demoted.length === 1 ? 'it' : 'they'} can't become a break or other non-teaching period.`);
  // Two steps so names / numbers can be swapped without hitting the unique indexes half-way.
  const kept = periods.filter((p) => p.id);
  await db.$transaction([
    ...(removed.length ? [db.period.deleteMany({ where: { id: { in: removed.map((p) => p.id) } } })] : []),
    ...kept.map((p) => db.period.update({ where: { id: p.id }, data: { name: `~${p.id}`.slice(0, 30), number: null } })),
    ...kept.map((p) => db.period.update({ where: { id: p.id }, data: { name: p.name, number: p.number, kind: p.kind, startTime: p.startTime, endTime: p.endTime } })),
    ...(periods.some((p) => !p.id) ? [db.period.createMany({ data: periods.filter((p) => !p.id).map((p) => ({ name: p.name, number: p.number, kind: p.kind, startTime: p.startTime, endTime: p.endTime })) })] : []),
    log(db, user, 'timetable.periods_saved', 'periods', `Saved the school day: ${plural(periods.length, 'period')} (${periods.filter((p) => p.kind === 'lesson').length} for lessons)${removed.length ? `, removed ${removed.map((p) => p.name).join(', ')}` : ''}`),
  ]);
  return getPeriods(req);
}

export async function saveDaySettings(req, { schoolDays, roomRequired }) {
  const { db, user } = req;
  const current = await loadDayConfig(db);
  const dropped = current.schoolDays.filter((d) => !schoolDays.includes(d));
  if (dropped.length) {
    const used = await db.timetableEntry.groupBy({ by: ['day'], where: { day: { in: dropped }, timetable: { status: { not: 'archived' } } }, _count: { _all: true } });
    if (used.length) throw conflict('DAY_IN_USE', `${used.map((u) => `${WEEKDAY_LABELS[u.day]} (${plural(u._count._all, 'lesson')})`).join(', ')} still ${used.length === 1 ? 'has' : 'have'} lessons in a current timetable. Move them first.`);
  }
  await db.$transaction([
    db.schoolSettings.upsert({ where: { schoolId: req.schoolId }, update: { schoolDays, timetableRoomRequired: roomRequired }, create: { schoolDays, timetableRoomRequired: roomRequired } }),
    log(db, user, 'timetable.days_saved', 'settings', `School days: ${schoolDays.map((d) => WEEKDAY_LABELS[d]).join(', ')}; room ${roomRequired ? 'required' : 'optional'} for lessons`),
  ]);
  return getPeriods(req);
}

// ---------------------------------------------------------------------------
// Rooms (the same rows as exam venues)
// ---------------------------------------------------------------------------

export async function listRooms(req, { timetableId }) {
  const { db } = req;
  const [rooms, lessons, current] = await Promise.all([
    db.examVenue.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }], include: { _count: { select: { sessions: true, lessons: true } } } }),
    timetableId ? db.timetableEntry.groupBy({ by: ['roomId'], where: { timetableId, roomId: { not: null } }, _count: { _all: true } }) : [],
    timetableId ? null : currentPublished(db),
  ]);
  let counts = lessons;
  if (!timetableId && current) counts = await db.timetableEntry.groupBy({ by: ['roomId'], where: { timetableId: current.id, roomId: { not: null } }, _count: { _all: true } });
  const inTimetable = new Map(counts.map((c) => [c.roomId, c._count._all]));
  return {
    rooms: rooms.map((r) => ({ ...roomOut(r), lessons: inTimetable.get(r.id) ?? 0, totalLessons: r._count.lessons, examSittings: r._count.sessions })),
    canManage: req.user.role === ROLES.ADMIN,
  };
}

export async function createRoom(req, data) {
  const { db, user } = req;
  try {
    const room = await db.examVenue.create({ data });
    await db.activityLog.create({ data: { actorId: user.id, action: 'timetable.room_added', entity: 'exam_venue', entityId: room.id, summary: `Added room ${data.name} (${data.code})` } });
    return roomOut(room);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('ROOM_CODE_TAKEN', `Another room already uses the code ${data.code}.`, { fields: ['code'] });
    throw err;
  }
}

export async function updateRoom(req, id, data) {
  const { db, user } = req;
  const r = await db.examVenue.findFirst({ where: { id } });
  if (!r) throw notFound('Room not found');
  if (!data.isActive && r.isActive) {
    const current = await db.timetableEntry.count({ where: { roomId: id, timetable: { status: { not: 'archived' } } } });
    if (current) throw conflict('ROOM_IN_USE', `${r.name} has ${plural(current, 'lesson')} in a current timetable. Move them to another room before taking it out of use.`);
  }
  try {
    const [room] = await db.$transaction([
      db.examVenue.update({ where: { id }, data }),
      db.activityLog.create({ data: { actorId: user.id, action: 'timetable.room_updated', entity: 'exam_venue', entityId: id, summary: `Updated room ${data.name}` } }),
    ]);
    return roomOut(room);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('ROOM_CODE_TAKEN', `Another room already uses the code ${data.code}.`, { fields: ['code'] });
    throw err;
  }
}

export async function deleteRoom(req, id) {
  const { db, user } = req;
  const r = await db.examVenue.findFirst({ where: { id }, include: { _count: { select: { sessions: true, lessons: true } } } });
  if (!r) throw notFound('Room not found');
  if (r._count.lessons || r._count.sessions) {
    throw conflict('ROOM_IN_USE', `${r.name} is used by ${[r._count.lessons && plural(r._count.lessons, 'lesson'), r._count.sessions && plural(r._count.sessions, 'exam sitting')].filter(Boolean).join(' and ')}. Take it out of use instead.`);
  }
  await db.$transaction([
    db.examVenue.delete({ where: { id } }),
    db.activityLog.create({ data: { actorId: user.id, action: 'timetable.room_removed', entity: 'exam_venue', entityId: id, summary: `Removed room ${r.name}` } }),
  ]);
}

