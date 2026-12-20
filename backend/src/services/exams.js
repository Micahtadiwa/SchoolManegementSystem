// Examinations: options, dashboard, the exam list / archive, and creating,
// editing, submitting, cancelling and archiving exams. Papers, the timetable,
// venues and invigilators are in examTimetable.js; publishing in examPublish.js.
//
// Who: admins manage everything (EXAM_MANAGE_ROLES). Teachers see exams, the
// timetable and venues, and the confidential parts (instructions, documents)
// only of papers for subjects they teach in that paper's classes.
// Everything goes through req.db (this school only).
import { EXAM_PUBLISHED, EXAM_STATUS_LABELS, EXAM_TYPE_LABELS, ROLES, canManageExams, staffFullName } from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { getSchoolLevels, validation } from '../lib/placement.js';
import { yearSummary } from './academics.js';
import { teachingPairs } from '../lib/teaching.js';

// ---------------------------------------------------------------------------
// Small helpers shared by the exam services
// ---------------------------------------------------------------------------

export const DAY_MS = 86400000;
export const day = (isoDay) => new Date(`${isoDay}T00:00:00Z`);
export const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const pad = (n) => String(n).padStart(2, '0');
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const addDays = (isoDay, n) => iso(day(isoDay).getTime() + n * DAY_MS);
export const weekday = (isoDay) => day(isoDay).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
export const formatDay = (isoDay) => day(isoDay).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const staffName = (s) => (s ? [s.title, staffFullName(s)].filter(Boolean).join(' ') : null);
export const userName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') : null);
export const STAFF_SELECT = { id: true, title: true, firstName: true, middleName: true, lastName: true, staffNumber: true, status: true, staffType: true, archivedAt: true };
export const USER_NAME = { select: { firstName: true, lastName: true } };
/** Exams that still count for clashes and the calendar. */
export const ACTIVE_EXAM = { status: { not: 'cancelled' }, archivedAt: null };

export function log(db, user, action, examId, summary) {
  return db.activityLog.create({ data: { actorId: user.id, action, entity: 'exam', entityId: examId, summary: summary.slice(0, 255) } });
}

/** A published timetable that changes waits for republishing. */
export function changedOps(db, exam) {
  return EXAM_PUBLISHED.includes(exam.status) && !exam.hasUnpublishedChanges
    ? [db.exam.update({ where: { id: exam.id }, data: { hasUnpublishedChanges: true } })]
    : [];
}

export function phaseOf(exam, today = todayIso()) {
  if (exam.status === 'cancelled') return 'cancelled';
  const start = iso(exam.startDate);
  const end = iso(exam.endDate);
  if (today < start) return 'upcoming';
  if (today > end) return 'completed';
  return 'ongoing';
}

/** Refuses changes to archived or cancelled exams and exams of archived years. */
export function assertEditable(exam) {
  if (exam.archivedAt) throw conflict('EXAM_ARCHIVED', `${exam.name} is archived. Restore it before changing it.`);
  if (exam.status === 'cancelled') throw conflict('EXAM_CANCELLED', `${exam.name} was cancelled and can't be changed.`);
  if (exam.term?.academicYear?.archivedAt) throw conflict('YEAR_ARCHIVED', `${exam.term.academicYear.name} is archived, so its exams can't be changed.`);
}

/**
 * Who is asking: admins see everything; a teacher's (subjectId|classId) pairs
 * decide which papers' confidential parts they see and may prepare.
 */
export async function examViewer(req) {
  const { db, user } = req;
  if (canManageExams(user.role)) return { isAdmin: true, staffId: null, pairs: null };
  const staff = await db.staff.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true } });
  const pairs = new Set();
  if (staff) {
    const rows = await teachingPairs(db, staff.id);
    for (const r of rows) pairs.add(`${r.subjectId}|${r.classId}`);
  }
  return { isAdmin: false, staffId: staff?.id ?? null, pairs };
}

/** May this viewer see / prepare the paper's confidential parts? */
export const canSeePaper = (viewer, paper) =>
  viewer.isAdmin || paper.classes.some((c) => viewer.pairs.has(`${paper.subjectId}|${c.classId ?? c.class?.id}`));

const EXAM_INCLUDE = {
  term: { select: { id: true, name: true, number: true, startDate: true, endDate: true, academicYear: { select: { id: true, name: true, archivedAt: true, isCurrent: true } } } },
  classes: { select: { class: { select: { id: true, name: true, levelId: true, level: { select: { id: true, name: true, sortOrder: true } } } } } },
  createdBy: USER_NAME,
  publications: { orderBy: { version: 'desc' }, take: 1, select: { version: true, createdAt: true } },
};

export async function loadExam(db, id) {
  const exam = await db.exam.findFirst({ where: { id }, include: EXAM_INCLUDE });
  if (!exam) throw notFound('Examination not found');
  return exam;
}

export function examOut(e) {
  const classes = e.classes
    .map((c) => c.class)
    .sort((a, b) => a.level.sortOrder - b.level.sortOrder || a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name, levelId: c.levelId, levelName: c.level.name }));
  const levels = [...new Map(classes.map((c) => [c.levelId, { id: c.levelId, name: c.levelName }])).values()];
  const last = e.publications?.[0];
  return {
    id: e.id,
    name: e.name,
    type: e.type,
    typeLabel: EXAM_TYPE_LABELS[e.type],
    description: e.description,
    startDate: iso(e.startDate),
    endDate: iso(e.endDate),
    status: e.status,
    statusLabel: EXAM_STATUS_LABELS[e.status],
    phase: phaseOf(e),
    hasUnpublishedChanges: e.hasUnpublishedChanges,
    cancelReason: e.cancelReason,
    cancelledAt: e.cancelledAt,
    archivedAt: e.archivedAt,
    term: { id: e.term.id, name: e.term.name, number: e.term.number },
    academicYear: { id: e.term.academicYear.id, name: e.term.academicYear.name, archived: Boolean(e.term.academicYear.archivedAt) },
    classes,
    levels,
    papers: e._count?.papers,
    createdBy: userName(e.createdBy),
    createdAt: e.createdAt,
    lastPublished: last ? { version: last.version, at: last.createdAt } : null,
  };
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

const YEAR_INCLUDE = { terms: { orderBy: { number: 'asc' }, select: { id: true, number: true, name: true, startDate: true, endDate: true, isCurrent: true } } };
const yearOut = (y) => ({ ...yearSummary(y), terms: y.terms.map((t) => ({ id: t.id, number: t.number, name: t.name, startDate: iso(t.startDate), endDate: iso(t.endDate), isCurrent: t.isCurrent })) });

export async function resolveYear(db, yearId) {
  if (yearId) {
    const y = await db.academicYear.findFirst({ where: { id: yearId }, include: YEAR_INCLUDE });
    if (!y) throw notFound('Academic year not found');
    return y;
  }
  return (
    (await db.academicYear.findFirst({ where: { isCurrent: true }, include: YEAR_INCLUDE })) ??
    db.academicYear.findFirst({ where: { archivedAt: null }, orderBy: { startDate: 'desc' }, include: YEAR_INCLUDE })
  );
}

export async function getExamOptions(req, { academicYearId }) {
  const { db } = req;
  const viewer = await examViewer(req);
  const [years, year, levels, subjects, staff, venues] = await Promise.all([
    db.academicYear.findMany({ orderBy: { startDate: 'desc' }, include: YEAR_INCLUDE }),
    resolveYear(db, academicYearId),
    getSchoolLevels(db),
    db.subject.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true, code: true, phase: true } }),
    db.staff.findMany({ where: { archivedAt: null }, orderBy: [{ staffType: 'asc' }, { lastName: 'asc' }, { firstName: 'asc' }], select: STAFF_SELECT }),
    db.examVenue.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }),
  ]);
  const classes = year
    ? await db.schoolClass.findMany({
        where: { academicYearId: year.id, archivedAt: null },
        orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }],
        select: { id: true, name: true, stream: true, levelId: true, level: { select: { name: true, phase: true } }, _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } } },
      })
    : [];
  return {
    years: years.map(yearOut),
    activeYearId: years.find((y) => y.isCurrent)?.id ?? null,
    yearId: year?.id ?? null,
    today: todayIso(),
    classes: classes.map((c) => ({ id: c.id, name: c.name, stream: c.stream, levelId: c.levelId, levelName: c.level.name, phase: c.level.phase, students: c._count.enrollments })),
    levels: levels.filter((l) => l.isActive).map((l) => ({ id: l.id, name: l.name, phase: l.phase })),
    subjects,
    staff: staff.map((s) => ({ id: s.id, name: staffName(s), staffNumber: s.staffNumber, status: s.status, staffType: s.staffType })),
    venues: venues.map((v) => ({ id: v.id, name: v.name, code: v.code, capacity: v.capacity, isActive: v.isActive })),
    canManage: viewer.isAdmin,
    myStaffId: viewer.staffId,
  };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function getExamDashboard(req, { academicYearId }) {
  const { db } = req;
  const year = await resolveYear(db, academicYearId);
  if (!year) return { year: null, canManage: canManageExams(req.user.role) };
  const today = todayIso();
  const inYear = { term: { academicYearId: year.id }, archivedAt: null };
  const current = { ...inYear, status: { not: 'cancelled' }, endDate: { gte: day(today) } };

  const [byStatus, upcoming, ongoing, papers, candidates, calendar, recent, activity] = await Promise.all([
    db.exam.groupBy({ by: ['status'], where: inYear, _count: { _all: true } }),
    db.exam.count({ where: { ...inYear, status: { not: 'cancelled' }, startDate: { gt: day(today) } } }),
    db.exam.count({ where: { ...inYear, status: { not: 'cancelled' }, startDate: { lte: day(today) }, endDate: { gte: day(today) } } }),
    db.examPaper.count({ where: { exam: inYear } }),
    // Students in the classes of exams that are still to come or running.
    db.enrollment.count({ where: { academicYearId: year.id, student: { archivedAt: null }, class: { examClasses: { some: { exam: current } } } } }),
    db.examPaper.findMany({
      where: { date: { gte: day(today), lte: day(addDays(today, 45)) }, exam: { ...ACTIVE_EXAM } },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
      take: 60,
      select: {
        id: true,
        date: true,
        startTime: true,
        endTime: true,
        paperNumber: true,
        subject: { select: { name: true } },
        level: { select: { name: true } },
        exam: { select: { id: true, name: true, status: true } },
        sessions: { select: { venue: { select: { name: true } } } },
      },
    }),
    db.exam.findMany({ where: inYear, orderBy: { createdAt: 'desc' }, take: 6, include: { ...EXAM_INCLUDE, _count: { select: { papers: true } } } }),
    db.activityLog.findMany({ where: { entity: 'exam' }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, summary: true, createdAt: true, entityId: true, actor: USER_NAME } }),
  ]);

  const counts = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all]));
  const total = byStatus.reduce((n, r) => n + r._count._all, 0);
  return {
    year: yearOut(year),
    canManage: canManageExams(req.user.role),
    stats: {
      total,
      upcoming,
      ongoing,
      published: (counts.published ?? 0) + (counts.updated ?? 0),
      draft: (counts.draft ?? 0) + (counts.pending_approval ?? 0),
      papers,
      candidates,
    },
    statusOverview: Object.keys(EXAM_STATUS_LABELS).map((s) => ({ status: s, label: EXAM_STATUS_LABELS[s], count: counts[s] ?? 0 })),
    calendar: calendar.map((p) => ({
      id: p.id,
      date: iso(p.date),
      startTime: p.startTime,
      endTime: p.endTime,
      label: `${p.subject.name} P${p.paperNumber}`,
      level: p.level.name,
      exam: p.exam,
      venues: [...new Set(p.sessions.map((s) => s.venue?.name).filter(Boolean))],
    })),
    recent: recent.map(examOut),
    activity: activity.map((a) => ({ id: a.id, summary: a.summary, at: a.createdAt, examId: a.entityId, by: userName(a.actor) })),
  };
}

// ---------------------------------------------------------------------------
// List / archive search
// ---------------------------------------------------------------------------

export async function listExams(req, q) {
  const { db } = req;
  const where = {
    ...(q.archived === 'active' ? { archivedAt: null } : q.archived === 'archived' ? { archivedAt: { not: null } } : {}),
    ...(q.academicYearId ? { term: { academicYearId: q.academicYearId } } : {}),
    ...(q.termId ? { termId: q.termId } : {}),
    ...(q.type ? { type: q.type } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}),
    AND: [
      q.levelId ? { OR: [{ papers: { some: { levelId: q.levelId } } }, { classes: { some: { class: { levelId: q.levelId } } } }] } : {},
      q.subjectId ? { papers: { some: { subjectId: q.subjectId } } } : {},
    ],
  };
  const [total, rows] = await db.$transaction([
    db.exam.count({ where }),
    db.exam.findMany({
      where,
      orderBy: [{ startDate: 'desc' }, { name: 'asc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: { ...EXAM_INCLUDE, _count: { select: { papers: true } } },
    }),
  ]);
  return { exams: rows.map(examOut), total, page: q.page, pageSize: q.pageSize, canManage: canManageExams(req.user.role) };
}

// ---------------------------------------------------------------------------
// Create / edit
// ---------------------------------------------------------------------------

async function checkExamInput(db, data) {
  const term = await db.term.findFirst({ where: { id: data.termId }, include: { academicYear: true } });
  if (!term) throw validation('termId', 'Choose a term from the list');
  const year = term.academicYear;
  if (year.archivedAt) throw conflict('YEAR_ARCHIVED', `${year.name} is archived, so exams can't be added to it.`);
  if (data.startDate < iso(year.startDate) || data.endDate > iso(year.endDate)) {
    throw validation('startDate', `The dates must fall within ${year.name} (${iso(year.startDate)} to ${iso(year.endDate)})`);
  }
  const classes = await db.schoolClass.findMany({ where: { id: { in: data.classIds }, academicYearId: year.id, archivedAt: null }, select: { id: true, name: true } });
  if (classes.length !== data.classIds.length) throw validation('classIds', `Choose open classes of ${year.name}`);
  return { term, year, classes };
}

export async function createExam(req, data) {
  const { db, user } = req;
  const { term } = await checkExamInput(db, data);
  const exam = await db.exam.create({
    data: {
      termId: term.id,
      name: data.name,
      type: data.type,
      description: data.description,
      startDate: day(data.startDate),
      endDate: day(data.endDate),
      createdById: user.id,
      classes: { createMany: { data: data.classIds.map((classId) => ({ classId })) } },
    },
  });
  await log(db, user, 'exam.created', exam.id, `Created ${data.name} (${EXAM_TYPE_LABELS[data.type]}, ${term.name})`);
  return getExam(req, exam.id);
}

export async function updateExam(req, id, data) {
  const { db, user } = req;
  const exam = await loadExam(db, id);
  assertEditable(exam);
  await checkExamInput(db, data);

  const before = new Set(exam.classes.map((c) => c.class.id));
  const removed = [...before].filter((c) => !data.classIds.includes(c));
  const added = data.classIds.filter((c) => !before.has(c));
  const [usedClasses, outside] = await Promise.all([
    removed.length ? db.examPaperClass.findMany({ where: { classId: { in: removed }, paper: { examId: id } }, select: { class: { select: { name: true } } }, distinct: ['classId'] }) : [],
    db.examPaper.count({ where: { examId: id, date: { not: null }, OR: [{ date: { lt: day(data.startDate) } }, { date: { gt: day(data.endDate) } }] } }),
  ]);
  if (usedClasses.length) {
    throw conflict('CLASS_IN_USE', `${usedClasses.map((c) => c.class.name).join(', ')} still sit papers in this exam. Take them off those papers first.`);
  }
  if (outside) throw conflict('PAPERS_OUTSIDE_DATES', `${outside} paper${outside === 1 ? ' is' : 's are'} scheduled outside the new dates. Move them first.`);

  await db.$transaction([
    db.exam.update({
      where: { id },
      data: { name: data.name, type: data.type, termId: data.termId, description: data.description, startDate: day(data.startDate), endDate: day(data.endDate) },
    }),
    ...(removed.length ? [db.examClass.deleteMany({ where: { examId: id, classId: { in: removed } } })] : []),
    ...(added.length ? [db.examClass.createMany({ data: added.map((classId) => ({ examId: id, classId })) })] : []),
    ...changedOps(db, exam),
    log(db, user, 'exam.updated', id, `Updated ${data.name}`),
  ]);
  return getExam(req, id);
}

export async function submitExam(req, id) {
  const { db, user } = req;
  const exam = await loadExam(db, id);
  assertEditable(exam);
  if (exam.status !== 'draft') throw conflict('EXAM_NOT_DRAFT', 'Only a draft can be sent for approval.');
  await db.$transaction([
    db.exam.update({ where: { id }, data: { status: 'pending_approval' } }),
    log(db, user, 'exam.submitted', id, `${exam.name} sent for approval`),
  ]);
  return getExam(req, id);
}

export async function cancelExam(req, id, { reason }) {
  const { db, user } = req;
  const exam = await loadExam(db, id);
  if (exam.archivedAt) throw conflict('EXAM_ARCHIVED', `${exam.name} is archived.`);
  if (exam.status === 'cancelled') throw conflict('EXAM_CANCELLED', `${exam.name} is already cancelled.`);
  const wasPublished = EXAM_PUBLISHED.includes(exam.status);
  await db.$transaction([
    db.exam.update({ where: { id }, data: { status: 'cancelled', cancelReason: reason, cancelledAt: new Date(), hasUnpublishedChanges: false } }),
    log(db, user, 'exam.cancelled', id, `Cancelled ${exam.name}: ${reason}`),
  ]);
  let notified = 0;
  if (wasPublished) {
    const { notifyFamilies } = await import('./examPublish.js');
    try {
      notified = await notifyFamilies(req, exam, {
        key: `exam:cancelled:${id}`,
        title: `Cancelled: ${exam.name}`,
        body: `${exam.name} (${exam.term.name}) has been cancelled. Reason: ${reason}`,
      });
    } catch (err) {
      console.error('Exam cancellation notifications failed:', err?.message);
    }
  }
  return { exam: await getExam(req, id), notified };
}

export async function archiveExam(req, id) {
  const { db, user } = req;
  const exam = await loadExam(db, id);
  if (exam.archivedAt) throw conflict('EXAM_ARCHIVED', `${exam.name} is already archived.`);
  if (exam.status !== 'cancelled' && exam.status !== 'draft' && iso(exam.endDate) >= todayIso()) {
    throw conflict('EXAM_NOT_FINISHED', `${exam.name} hasn't finished yet. Archive it after ${iso(exam.endDate)}, or cancel it.`);
  }
  await db.$transaction([db.exam.update({ where: { id }, data: { archivedAt: new Date() } }), log(db, user, 'exam.archived', id, `Archived ${exam.name}`)]);
  return getExam(req, id);
}

export async function restoreExam(req, id) {
  const { db, user } = req;
  const exam = await loadExam(db, id);
  if (!exam.archivedAt) return getExam(req, id);
  await db.$transaction([db.exam.update({ where: { id }, data: { archivedAt: null } }), log(db, user, 'exam.restored', id, `Restored ${exam.name}`)]);
  return getExam(req, id);
}

// ---------------------------------------------------------------------------
// Details
// ---------------------------------------------------------------------------

export const PAPER_INCLUDE = {
  subject: { select: { id: true, name: true, code: true, phase: true } },
  level: { select: { id: true, name: true, sortOrder: true } },
  classes: { select: { classId: true, class: { select: { id: true, name: true } } } },
  sessions: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      notes: true,
      venue: { select: { id: true, name: true, code: true, capacity: true } },
      classes: { select: { class: { select: { id: true, name: true } } } },
      invigilators: { orderBy: { isChief: 'desc' }, select: { isChief: true, staff: { select: STAFF_SELECT } } },
    },
  },
  documents: { orderBy: { createdAt: 'desc' }, select: { id: true, title: true, fileName: true, mimeType: true, byteSize: true, createdAt: true, uploadedBy: USER_NAME } },
  _count: { select: { marks: true } },
};

export function sessionOut(s) {
  return {
    id: s.id,
    notes: s.notes,
    venue: s.venue,
    classes: s.classes.map((c) => c.class),
    invigilators: s.invigilators.map((i) => ({ staffId: i.staff.id, name: staffName(i.staff), isChief: i.isChief, status: i.staff.status })),
  };
}

/** A paper; confidential parts (instructions, documents) only if the viewer may see them. */
export function paperOut(p, viewer, { documentUrl } = {}) {
  const confidential = canSeePaper(viewer, p);
  return {
    id: p.id,
    examId: p.examId,
    subject: p.subject,
    level: { id: p.level.id, name: p.level.name },
    paperNumber: p.paperNumber,
    title: confidential ? p.title : null,
    maxMark: p.maxMark,
    durationMinutes: p.durationMinutes,
    date: iso(p.date),
    day: p.date ? weekday(iso(p.date)) : null,
    startTime: p.startTime,
    endTime: p.endTime,
    status: p.status,
    classes: p.classes.map((c) => c.class),
    sessions: p.sessions.map(sessionOut),
    canSeeConfidential: confidential,
    canPrepare: confidential,
    instructions: confidential ? p.instructions : null,
    documents: confidential ? p.documents.map((d) => ({ id: d.id, title: d.title, fileName: d.fileName, mimeType: d.mimeType, byteSize: d.byteSize, createdAt: d.createdAt, uploadedBy: userName(d.uploadedBy), url: documentUrl?.(p.id, d.id) ?? null })) : null,
    documentCount: p.documents.length,
    hasMarks: p._count.marks > 0,
  };
}

export async function getExam(req, id) {
  const { db } = req;
  const { documentUrl } = await import('./examTimetable.js');
  const [exam, viewer, papers, publications, history] = await Promise.all([
    db.exam.findFirst({ where: { id }, include: { ...EXAM_INCLUDE, _count: { select: { papers: true } } } }),
    examViewer(req),
    db.examPaper.findMany({ where: { examId: id }, orderBy: [{ date: 'asc' }, { startTime: 'asc' }, { paperNumber: 'asc' }], include: PAPER_INCLUDE }),
    db.examPublication.findMany({ where: { examId: id }, orderBy: { version: 'desc' }, select: { id: true, version: true, note: true, notified: true, changes: true, createdAt: true, publishedBy: USER_NAME } }),
    db.activityLog.findMany({ where: { entity: 'exam', entityId: id }, orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, action: true, summary: true, createdAt: true, actor: USER_NAME } }),
  ]);
  if (!exam) throw notFound('Examination not found');
  const url = (paperId, docId) => documentUrl(req.schoolId, paperId, docId);
  return {
    ...examOut(exam),
    canManage: viewer.isAdmin,
    papers: papers.sort((a, b) => a.level.sortOrder - b.level.sortOrder || (iso(a.date) ?? '9').localeCompare(iso(b.date) ?? '9') || a.subject.name.localeCompare(b.subject.name) || a.paperNumber - b.paperNumber).map((p) => paperOut(p, viewer, { documentUrl: url })),
    publications: publications.map((p) => ({ id: p.id, version: p.version, note: p.note, notified: p.notified, changes: p.changes, at: p.createdAt, by: userName(p.publishedBy) })),
    history: history.map((h) => ({ id: h.id, action: h.action, summary: h.summary, at: h.createdAt, by: userName(h.actor) })),
    isAdminView: req.user.role === ROLES.ADMIN,
  };
}
