// Exam papers (with confidential instructions and documents), the timetable
// (a paper's date and time + its sittings: venue, classes, invigilators),
// conflict checks, venues and invigilators.
//
// Conflicts that block saving: two papers at overlapping times for the same
// class, the same venue or the same invigilator; a slot shorter than the paper;
// a date outside the exam; inactive venues; staff who have left.
// Warnings (saving allowed): venue too small, invigilator on leave or
// suspended, weekend, no invigilator, classes not seated anywhere.
import {
  EXAM_STATUS_LABELS,
  PAPER_STATUS_LABELS,
  PAPER_TEACHER_STATUSES,
  slotMinutes,
  slotsOverlap,
} from '@smc/shared';
import { conflict, forbidden, HttpError, notFound } from '../lib/errors.js';
import { decodeDataUrl } from '../lib/files.js';
import { signFileToken } from '../lib/fileTokens.js';
import { forSchool } from '../lib/tenant.js';
import { getSchoolLevels, validation } from '../lib/placement.js';
import {
  ACTIVE_EXAM,
  PAPER_INCLUDE,
  STAFF_SELECT,
  addDays,
  assertEditable,
  canSeePaper,
  changedOps,
  day,
  examViewer,
  getExam,
  iso,
  loadExam,
  log,
  paperOut,
  resolveYear,
  sessionOut,
  staffName,
  todayIso,
  weekday,
} from './exams.js';

const paperLabel = (p) => `${p.subject.name} Paper ${p.paperNumber} (${p.level.name})`;
const slotText = (p) => `${p.date ? iso(p.date) : ''} ${p.startTime}–${p.endTime}`;

export const documentUrl = (schoolId, paperId, docId) =>
  `/exams/papers/${paperId}/documents/${docId}/file?token=${signFileToken(schoolId, `exampaper:${docId}`)}`;

async function loadPaper(db, id) {
  const paper = await db.examPaper.findFirst({ where: { id }, include: PAPER_INCLUDE });
  if (!paper) throw notFound('Paper not found');
  return paper;
}

// ---------------------------------------------------------------------------
// Conflict checks
// ---------------------------------------------------------------------------

/**
 * Checks a planned slot for one paper.
 * plan: { exam, paperId?, durationMinutes?, date, startTime, endTime, classIds, sessions: [{ venueId, classIds, invigilators }] }
 * @returns {{ conflicts: {type,message}[], warnings: {type,message}[] }}
 */
export async function checkSlot(db, plan) {
  const conflicts = [];
  const warnings = [];
  const { exam, date, startTime, endTime } = plan;
  const sessions = plan.sessions ?? [];
  if (!date || !startTime || !endTime) return { conflicts, warnings };

  const mins = slotMinutes(startTime, endTime);
  if (mins <= 0) conflicts.push({ type: 'duration', message: 'The end time must be after the start time.' });
  if (plan.durationMinutes && mins > 0 && mins < plan.durationMinutes) {
    conflicts.push({ type: 'duration', message: `The slot is ${mins} minutes but the paper lasts ${plan.durationMinutes} minutes.` });
  } else if (plan.durationMinutes && mins > plan.durationMinutes) {
    warnings.push({ type: 'duration', message: `The slot (${mins} min) is longer than the paper (${plan.durationMinutes} min).` });
  }
  if (date < iso(exam.startDate) || date > iso(exam.endDate)) {
    conflicts.push({ type: 'date', message: `${date} is outside ${exam.name} (${iso(exam.startDate)} to ${iso(exam.endDate)}).` });
  }
  if ([0, 6].includes(day(date).getUTCDay())) warnings.push({ type: 'date', message: `${date} is a ${weekday(date)}.` });

  const venueIds = [...new Set(sessions.map((s) => s.venueId).filter(Boolean))];
  const staffIds = [...new Set(sessions.flatMap((s) => s.invigilators?.map((i) => i.staffId) ?? []))];
  const seated = sessions.flatMap((s) => s.classIds);
  const [others, venues, staff, enrolled] = await Promise.all([
    db.examPaper.findMany({
      where: { date: day(date), startTime: { not: null }, endTime: { not: null }, exam: ACTIVE_EXAM, ...(plan.paperId ? { id: { not: plan.paperId } } : {}) },
      select: {
        id: true,
        date: true,
        startTime: true,
        endTime: true,
        paperNumber: true,
        subject: { select: { name: true } },
        level: { select: { name: true } },
        exam: { select: { name: true } },
        classes: { select: { classId: true, class: { select: { name: true } } } },
        sessions: { select: { venueId: true, venue: { select: { name: true } }, invigilators: { select: { staffId: true, staff: { select: STAFF_SELECT } } } } },
      },
    }),
    venueIds.length ? db.examVenue.findMany({ where: { id: { in: venueIds } } }) : [],
    staffIds.length ? db.staff.findMany({ where: { id: { in: staffIds } }, select: STAFF_SELECT }) : [],
    seated.length ? db.enrollment.groupBy({ by: ['classId'], where: { classId: { in: seated }, student: { archivedAt: null } }, _count: { _all: true } }) : [],
  ]);

  // Against every other paper at an overlapping time.
  const slot = { date, startTime, endTime };
  for (const o of others) {
    const os = { date: iso(o.date), startTime: o.startTime, endTime: o.endTime };
    if (!slotsOverlap(slot, os)) continue;
    const label = `${o.subject.name} Paper ${o.paperNumber} (${o.level.name}, ${o.exam.name}, ${o.startTime}–${o.endTime})`;
    const clash = o.classes.filter((c) => plan.classIds.includes(c.classId));
    if (clash.length) conflicts.push({ type: 'class', message: `${clash.map((c) => c.class.name).join(', ')} already sit ${label}.` });
    for (const s of o.sessions) {
      if (s.venueId && venueIds.includes(s.venueId)) conflicts.push({ type: 'venue', message: `${s.venue.name} is already booked for ${label}.` });
      for (const i of s.invigilators) {
        if (staffIds.includes(i.staffId)) conflicts.push({ type: 'invigilator', message: `${staffName(i.staff)} already invigilates ${label}.` });
      }
    }
  }

  // Within this paper's own sittings.
  const seen = new Map();
  sessions.forEach((s, n) => {
    for (const i of s.invigilators ?? []) {
      if (seen.has(i.staffId) && seen.get(i.staffId) !== n) {
        const st = staff.find((x) => x.id === i.staffId);
        conflicts.push({ type: 'invigilator', message: `${staffName(st) ?? 'An invigilator'} can't be in two venues at once.` });
      }
      seen.set(i.staffId, n);
    }
    const bad = s.classIds.filter((c) => !plan.classIds.includes(c));
    if (bad.length) conflicts.push({ type: 'class', message: 'A sitting can only seat classes that sit this paper.' });
  });
  const venueUse = new Map();
  sessions.forEach((s) => s.venueId && venueUse.set(s.venueId, (venueUse.get(s.venueId) ?? 0) + 1));
  for (const [vid, n] of venueUse) if (n > 1) conflicts.push({ type: 'venue', message: `${venues.find((v) => v.id === vid)?.name ?? 'A venue'} is used by two sittings of this paper; put those classes in one sitting.` });

  // Venues, staff, seats.
  const counts = new Map(enrolled.map((e) => [e.classId, e._count._all]));
  for (const s of sessions) {
    const candidates = s.classIds.reduce((n, c) => n + (counts.get(c) ?? 0), 0);
    if (!s.venueId) warnings.push({ type: 'venue', message: 'A sitting has no venue yet.' });
    else {
      const v = venues.find((x) => x.id === s.venueId);
      if (!v) conflicts.push({ type: 'venue', message: 'Choose a venue from the list.' });
      else {
        if (!v.isActive) conflicts.push({ type: 'venue', message: `${v.name} is not in use.` });
        if (candidates > v.capacity) warnings.push({ type: 'capacity', message: `${v.name} seats ${v.capacity} but ${candidates} candidates are placed there.` });
      }
    }
    if (!s.invigilators?.length) warnings.push({ type: 'invigilator', message: `${venues.find((v) => v.id === s.venueId)?.name ?? 'A sitting'} has no invigilator yet.` });
  }
  for (const id of staffIds) {
    const st = staff.find((x) => x.id === id);
    if (!st || st.archivedAt) conflicts.push({ type: 'invigilator', message: `${staffName(st) ?? 'A staff member'} has left the school.` });
    else if (st.status !== 'active') warnings.push({ type: 'invigilator', message: `${staffName(st)} is ${st.status.replace('_', ' ')}.` });
  }
  if (sessions.length) {
    const unseated = plan.classIds.filter((c) => !seated.includes(c));
    if (unseated.length) warnings.push({ type: 'class', message: `${unseated.length} class${unseated.length === 1 ? ' has' : 'es have'} no venue for this paper yet.` });
  }
  return { conflicts: dedupe(conflicts), warnings: dedupe(warnings) };
}

const dedupe = (list) => [...new Map(list.map((x) => [x.message, x])).values()];

function refuseConflicts(result) {
  if (result.conflicts.length) {
    throw new HttpError(409, 'EXAM_CONFLICT', result.conflicts.map((c) => c.message).join(' '), result);
  }
}

/** POST /exams/:id/check: check a slot (from the paper or timetable form) without saving. */
export async function checkPlan(req, examId, data) {
  const exam = await loadExam(req.db, examId);
  let paper = null;
  if (data.paperId) {
    paper = await loadPaper(req.db, data.paperId);
    if (paper.examId !== examId) throw notFound('Paper not found');
  }
  return checkSlot(req.db, {
    exam,
    paperId: data.paperId,
    durationMinutes: data.durationMinutes ?? paper?.durationMinutes ?? null,
    date: data.date,
    startTime: data.startTime,
    endTime: data.endTime,
    classIds: data.classIds?.length ? data.classIds : paper?.classes.map((c) => c.classId) ?? [],
    sessions: data.sessions ?? paper?.sessions.map((s) => ({ venueId: s.venue?.id ?? null, classIds: s.classes.map((c) => c.class.id), invigilators: s.invigilators.map((i) => ({ staffId: i.staff.id })) })) ?? [],
  });
}

// ---------------------------------------------------------------------------
// Papers
// ---------------------------------------------------------------------------

async function checkPaperInput(db, exam, data) {
  const examClasses = new Map(exam.classes.map((c) => [c.class.id, c.class]));
  const [subject, levels] = await Promise.all([db.subject.findFirst({ where: { id: data.subjectId } }), getSchoolLevels(db)]);
  const level = levels.find((l) => l.id === data.levelId);
  if (!subject) throw validation('subjectId', 'Choose a subject from the list');
  if (!subject.isActive) throw validation('subjectId', `${subject.name} is inactive`);
  if (!level?.isActive) throw validation('levelId', 'Choose a grade or form this school uses');
  if (subject.phase && subject.phase !== level.phase) throw validation('subjectId', `${subject.name} isn't taught in ${level.name}`);
  for (const id of data.classIds) {
    const c = examClasses.get(id);
    if (!c) throw validation('classIds', 'Choose classes that sit this exam');
    if (c.levelId !== level.id) throw validation('classIds', `${c.name} is not a ${level.name} class`);
  }
  return { subject, level };
}

export async function createPaper(req, examId, data) {
  const { db, user } = req;
  const exam = await loadExam(db, examId);
  assertEditable(exam);
  const { subject, level } = await checkPaperInput(db, exam, data);
  refuseConflicts(await checkSlot(db, { exam, durationMinutes: data.durationMinutes, date: data.date, startTime: data.startTime, endTime: data.endTime, classIds: data.classIds, sessions: [] }));
  try {
    const [paper] = await db.$transaction([
      db.examPaper.create({
        data: {
          examId,
          subjectId: subject.id,
          levelId: level.id,
          paperNumber: data.paperNumber,
          title: data.title,
          maxMark: data.maxMark,
          durationMinutes: data.durationMinutes,
          date: data.date ? day(data.date) : null,
          startTime: data.startTime,
          endTime: data.endTime,
          instructions: data.instructions,
          createdById: user.id,
          classes: { createMany: { data: data.classIds.map((classId) => ({ classId })) } },
        },
      }),
      ...changedOps(db, exam),
      log(db, user, 'exam.paper_added', examId, `Added ${subject.name} Paper ${data.paperNumber} (${level.name}) to ${exam.name}`),
    ]);
    return getPaper(req, paper.id);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('PAPER_EXISTS', `${subject.name} Paper ${data.paperNumber} for ${level.name} already exists in this exam.`);
    throw err;
  }
}

export async function updatePaper(req, id, data) {
  const { db, user } = req;
  const paper = await loadPaper(db, id);
  const exam = await loadExam(db, paper.examId);
  assertEditable(exam);
  const { subject, level } = await checkPaperInput(db, exam, data);
  if (paper._count.marks && (paper.subjectId !== subject.id || paper.levelId !== level.id || paper.maxMark !== data.maxMark)) {
    throw conflict('PAPER_HAS_MARKS', 'Marks have been entered for this paper, so its subject, grade and maximum marks can no longer change.');
  }
  const removed = paper.classes.map((c) => c.classId).filter((c) => !data.classIds.includes(c));
  const added = data.classIds.filter((c) => !paper.classes.some((x) => x.classId === c));
  // Sittings keep their venue and staff; classes taken off the paper leave them.
  const sessions = paper.sessions.map((s) => ({ venueId: s.venue?.id ?? null, classIds: s.classes.map((c) => c.class.id).filter((c) => !removed.includes(c)), invigilators: s.invigilators.map((i) => ({ staffId: i.staff.id })) }));
  if (data.date) refuseConflicts(await checkSlot(db, { exam, paperId: id, durationMinutes: data.durationMinutes, date: data.date, startTime: data.startTime, endTime: data.endTime, classIds: data.classIds, sessions: sessions.filter((s) => s.classIds.length) }));
  try {
    await db.$transaction([
      db.examPaper.update({
        where: { id },
        data: {
          subjectId: subject.id,
          levelId: level.id,
          paperNumber: data.paperNumber,
          title: data.title,
          maxMark: data.maxMark,
          durationMinutes: data.durationMinutes,
          date: data.date ? day(data.date) : null,
          startTime: data.startTime,
          endTime: data.endTime,
          instructions: data.instructions,
        },
      }),
      ...(removed.length
        ? [db.examSessionClass.deleteMany({ where: { classId: { in: removed }, session: { paperId: id } } }), db.examPaperClass.deleteMany({ where: { paperId: id, classId: { in: removed } } })]
        : []),
      ...(added.length ? [db.examPaperClass.createMany({ data: added.map((classId) => ({ paperId: id, classId })) })] : []),
      // No date = no sittings.
      ...(!data.date ? [db.examSession.deleteMany({ where: { paperId: id } })] : []),
      ...changedOps(db, exam),
      log(db, user, 'exam.paper_updated', exam.id, `Updated ${subject.name} Paper ${data.paperNumber} (${level.name})${paper.date && iso(paper.date) !== data.date ? `: moved from ${slotText(paper)} to ${data.date ?? 'unscheduled'} ${data.startTime ?? ''}` : ''}`),
    ]);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('PAPER_EXISTS', `${subject.name} Paper ${data.paperNumber} for ${level.name} already exists in this exam.`);
    throw err;
  }
  return getPaper(req, id);
}

export async function deletePaper(req, id) {
  const { db, user } = req;
  const paper = await loadPaper(db, id);
  const exam = await loadExam(db, paper.examId);
  assertEditable(exam);
  if (paper._count.marks) throw conflict('PAPER_HAS_MARKS', 'Marks have been entered for this paper. Archive it instead.');
  await db.$transaction([
    db.examPaper.delete({ where: { id } }),
    ...changedOps(db, exam),
    log(db, user, 'exam.paper_removed', exam.id, `Removed ${paperLabel(paper)} from ${exam.name}`),
  ]);
}

export async function getPaper(req, id) {
  const [paper, viewer] = await Promise.all([loadPaper(req.db, id), examViewer(req)]);
  return paperOut(paper, viewer, { documentUrl: (p, d) => documentUrl(req.schoolId, p, d) });
}

/** The teacher (or admin) preparing the paper: title and instructions. */
export async function updatePaperDetails(req, id, data) {
  const { db, user } = req;
  const [paper, viewer] = await Promise.all([loadPaper(db, id), examViewer(req)]);
  if (!canSeePaper(viewer, paper)) throw forbidden('Only administrators and teachers of this subject can prepare this paper');
  const exam = await loadExam(db, paper.examId);
  assertEditable(exam);
  await db.$transaction([
    db.examPaper.update({ where: { id }, data: { title: data.title, instructions: data.instructions } }),
    log(db, user, 'exam.paper_prepared', exam.id, `Updated the details of ${paperLabel(paper)}`),
  ]);
  return getPaper(req, id);
}

export async function setPaperStatus(req, id, { status }) {
  const { db, user } = req;
  const [paper, viewer] = await Promise.all([loadPaper(db, id), examViewer(req)]);
  if (!canSeePaper(viewer, paper)) throw forbidden('Only administrators and teachers of this subject can change this paper');
  if (!viewer.isAdmin && (!PAPER_TEACHER_STATUSES.includes(status) || !PAPER_TEACHER_STATUSES.includes(paper.status))) {
    throw forbidden('Teachers mark their papers Draft or Ready; an administrator approves or archives them');
  }
  const exam = await loadExam(db, paper.examId);
  if (status !== 'archived') assertEditable(exam);
  await db.$transaction([
    db.examPaper.update({ where: { id }, data: { status } }),
    log(db, user, 'exam.paper_status', exam.id, `${paperLabel(paper)}: ${PAPER_STATUS_LABELS[paper.status]} → ${PAPER_STATUS_LABELS[status]}`),
  ]);
  return getPaper(req, id);
}

export async function addPaperDocument(req, id, data) {
  const { db, user } = req;
  const [paper, viewer] = await Promise.all([loadPaper(db, id), examViewer(req)]);
  if (!canSeePaper(viewer, paper)) throw forbidden('Only administrators and teachers of this subject can upload this paper');
  const exam = await loadExam(db, paper.examId);
  assertEditable(exam);
  const file = decodeDataUrl(data.file, 'file');
  await db.$transaction([
    db.examPaperDocument.create({ data: { paperId: id, title: data.title, fileName: data.fileName, mimeType: file.mimeType, byteSize: file.byteSize, data: file.data, uploadedById: user.id } }),
    log(db, user, 'exam.paper_document', exam.id, `Uploaded "${data.title}" for ${paperLabel(paper)}`),
  ]);
  return getPaper(req, id);
}

export async function deletePaperDocument(req, id, docId) {
  const { db, user } = req;
  const [paper, viewer] = await Promise.all([loadPaper(db, id), examViewer(req)]);
  if (!canSeePaper(viewer, paper)) throw forbidden('Only administrators and teachers of this subject can change this paper');
  const doc = paper.documents.find((d) => d.id === docId);
  if (!doc) throw notFound('Document not found');
  await db.$transaction([
    db.examPaperDocument.deleteMany({ where: { id: docId, paperId: id } }),
    log(db, user, 'exam.paper_document_removed', paper.examId, `Removed "${doc.title}" from ${paperLabel(paper)}`),
  ]);
  return getPaper(req, id);
}

/** For the signed file link (the token was only given to people who may see the paper). */
export function getPaperDocumentFile(schoolId, paperId, docId) {
  return forSchool(schoolId).examPaperDocument.findFirst({ where: { id: docId, paperId }, select: { fileName: true, mimeType: true, data: true } });
}

// ---------------------------------------------------------------------------
// Timetable entries (a paper's slot + sittings)
// ---------------------------------------------------------------------------

export async function saveSchedule(req, paperId, data) {
  const { db, user } = req;
  const paper = await loadPaper(db, paperId);
  const exam = await loadExam(db, paper.examId);
  assertEditable(exam);
  const classIds = paper.classes.map((c) => c.classId);
  const result = await checkSlot(db, { exam, paperId, durationMinutes: paper.durationMinutes, date: data.date, startTime: data.startTime, endTime: data.endTime, classIds, sessions: data.sessions });
  refuseConflicts(result);

  const moved = paper.date && (iso(paper.date) !== data.date || paper.startTime !== data.startTime || paper.endTime !== data.endTime);
  await db.$transaction([
    db.examPaper.update({ where: { id: paperId }, data: { date: day(data.date), startTime: data.startTime, endTime: data.endTime } }),
    db.examSession.deleteMany({ where: { paperId } }),
    ...data.sessions.map((s) =>
      db.examSession.create({
        data: {
          paperId,
          venueId: s.venueId,
          notes: s.notes,
          classes: { createMany: { data: s.classIds.map((classId) => ({ classId })) } },
          invigilators: { createMany: { data: s.invigilators.map((i) => ({ staffId: i.staffId, isChief: i.isChief })) } },
        },
      }),
    ),
    ...changedOps(db, exam),
    log(db, user, 'exam.scheduled', exam.id, moved ? `Moved ${paperLabel(paper)} from ${slotText(paper)} to ${data.date} ${data.startTime}–${data.endTime}` : `Scheduled ${paperLabel(paper)} on ${data.date} ${data.startTime}–${data.endTime}`),
  ]);
  return { paper: await getPaper(req, paperId), warnings: result.warnings };
}

export async function clearSchedule(req, paperId) {
  const { db, user } = req;
  const paper = await loadPaper(db, paperId);
  const exam = await loadExam(db, paper.examId);
  assertEditable(exam);
  await db.$transaction([
    db.examPaper.update({ where: { id: paperId }, data: { date: null, startTime: null, endTime: null } }),
    db.examSession.deleteMany({ where: { paperId } }),
    ...changedOps(db, exam),
    log(db, user, 'exam.unscheduled', exam.id, `Removed ${paperLabel(paper)} from the timetable`),
  ]);
  return getPaper(req, paperId);
}

export async function setSessionInvigilators(req, sessionId, { invigilators }) {
  const { db, user } = req;
  const session = await db.examSession.findFirst({ where: { id: sessionId }, select: { id: true, paperId: true } });
  if (!session) throw notFound('Timetable entry not found');
  const paper = await loadPaper(db, session.paperId);
  const exam = await loadExam(db, paper.examId);
  assertEditable(exam);
  const sessions = paper.sessions.map((s) => ({
    venueId: s.venue?.id ?? null,
    classIds: s.classes.map((c) => c.class.id),
    invigilators: s.id === sessionId ? invigilators : s.invigilators.map((i) => ({ staffId: i.staff.id })),
  }));
  const result = await checkSlot(db, { exam, paperId: paper.id, durationMinutes: paper.durationMinutes, date: iso(paper.date), startTime: paper.startTime, endTime: paper.endTime, classIds: paper.classes.map((c) => c.classId), sessions });
  refuseConflicts(result);
  await db.$transaction([
    db.examInvigilator.deleteMany({ where: { sessionId } }),
    ...(invigilators.length ? [db.examInvigilator.createMany({ data: invigilators.map((i) => ({ sessionId, staffId: i.staffId, isChief: i.isChief })) })] : []),
    ...changedOps(db, exam),
    log(db, user, 'exam.invigilators', exam.id, `Invigilators for ${paperLabel(paper)}${paper.sessions.find((s) => s.id === sessionId)?.venue ? ` in ${paper.sessions.find((s) => s.id === sessionId).venue.name}` : ''}: ${invigilators.length}`),
  ]);
  return { paper: await getPaper(req, paper.id), warnings: result.warnings };
}

/** Timetable entries for the filters (any exam of the year that isn't archived; cancelled only when asked for one exam). */
export async function getTimetable(req, q) {
  const { db } = req;
  const year = q.examId ? null : await resolveYear(db, q.academicYearId);
  const viewer = await examViewer(req);
  const where = {
    date: { not: null, ...(q.from ? { gte: day(q.from) } : {}), ...(q.to ? { lte: day(q.to) } : {}) },
    ...(q.examId ? { examId: q.examId } : { exam: { ...ACTIVE_EXAM, ...(year ? { term: { academicYearId: year.id } } : {}) } }),
    ...(q.classId ? { classes: { some: { classId: q.classId } } } : {}),
    ...(q.venueId ? { sessions: { some: { venueId: q.venueId } } } : {}),
    ...(q.staffId ? { sessions: { some: { invigilators: { some: { staffId: q.staffId } } } } } : {}),
  };
  const papers = await db.examPaper.findMany({
    where,
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    take: 1000,
    include: { ...PAPER_INCLUDE, exam: { select: { id: true, name: true, type: true, status: true, startDate: true, endDate: true, archivedAt: true } } },
  });
  return {
    year: year ? { id: year.id, name: year.name } : null,
    entries: papers.map((p) => ({
      ...paperOut(p, viewer),
      exam: { id: p.exam.id, name: p.exam.name, type: p.exam.type, status: p.exam.status, statusLabel: EXAM_STATUS_LABELS[p.exam.status], startDate: iso(p.exam.startDate), endDate: iso(p.exam.endDate), locked: Boolean(p.exam.archivedAt) || p.exam.status === 'cancelled' },
    })),
  };
}

// ---------------------------------------------------------------------------
// Venues
// ---------------------------------------------------------------------------

const venueOut = (v) => ({ id: v.id, name: v.name, code: v.code, capacity: v.capacity, roomType: v.roomType, location: v.location, notes: v.notes, isActive: v.isActive, upcoming: v._count?.sessions });

export async function listVenues(req, { date }) {
  const { db } = req;
  const today = todayIso();
  const upcomingWhere = { paper: { date: { gte: day(today) }, exam: ACTIVE_EXAM } };
  const [venues, bookings] = await Promise.all([
    db.examVenue.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }], include: { _count: { select: { sessions: { where: upcomingWhere } } } } }),
    date
      ? db.examSession.findMany({
          where: { venueId: { not: null }, paper: { date: day(date), exam: ACTIVE_EXAM } },
          select: { venueId: true, paper: { select: { id: true, startTime: true, endTime: true, paperNumber: true, subject: { select: { name: true } }, level: { select: { name: true } }, exam: { select: { name: true } } } } },
        })
      : [],
  ]);
  return {
    date: date ?? null,
    venues: venues.map((v) => ({
      ...venueOut(v),
      bookings: bookings
        .filter((b) => b.venueId === v.id)
        .map((b) => ({ paperId: b.paper.id, startTime: b.paper.startTime, endTime: b.paper.endTime, label: `${b.paper.subject.name} P${b.paper.paperNumber} · ${b.paper.level.name}`, exam: b.paper.exam.name }))
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    })),
    canManage: req.user.role === 'admin',
  };
}

export async function createVenue(req, data) {
  const { db, user } = req;
  try {
    const v = await db.examVenue.create({ data });
    await db.activityLog.create({ data: { actorId: user.id, action: 'exam.venue_added', entity: 'exam_venue', entityId: v.id, summary: `Added venue ${data.name} (${data.code})` } });
    return venueOut(v);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('VENUE_CODE_TAKEN', `Another venue already uses the code ${data.code}.`);
    throw err;
  }
}

export async function updateVenue(req, id, data) {
  const { db, user } = req;
  const v = await db.examVenue.findFirst({ where: { id } });
  if (!v) throw notFound('Venue not found');
  if (!data.isActive && v.isActive) {
    const upcoming = await db.examSession.count({ where: { venueId: id, paper: { date: { gte: day(todayIso()) }, exam: ACTIVE_EXAM } } });
    if (upcoming) throw conflict('VENUE_IN_USE', `${v.name} has ${upcoming} upcoming sitting${upcoming === 1 ? '' : 's'}. Move them before taking it out of use.`);
  }
  try {
    const [saved] = await db.$transaction([
      db.examVenue.update({ where: { id }, data }),
      db.activityLog.create({ data: { actorId: user.id, action: 'exam.venue_updated', entity: 'exam_venue', entityId: id, summary: `Updated venue ${data.name}` } }),
    ]);
    return venueOut(saved);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('VENUE_CODE_TAKEN', `Another venue already uses the code ${data.code}.`);
    throw err;
  }
}

export async function deleteVenue(req, id) {
  const { db, user } = req;
  const v = await db.examVenue.findFirst({ where: { id }, include: { _count: { select: { sessions: true, lessons: true } } } });
  if (!v) throw notFound('Venue not found');
  if (v._count.sessions) throw conflict('VENUE_IN_USE', `${v.name} has been used in the exam timetable. Take it out of use instead.`);
  // Rooms are shared with the lesson timetable.
  if (v._count.lessons) throw conflict('VENUE_IN_USE', `${v.name} is booked for ${v._count.lessons} lesson${v._count.lessons === 1 ? '' : 's'} in the lesson timetable. Take it out of use instead.`);
  await db.$transaction([
    db.examVenue.delete({ where: { id } }),
    db.activityLog.create({ data: { actorId: user.id, action: 'exam.venue_removed', entity: 'exam_venue', entityId: id, summary: `Removed venue ${v.name}` } }),
  ]);
}

// ---------------------------------------------------------------------------
// Invigilators
// ---------------------------------------------------------------------------

/**
 * Staff and their invigilation duties between from and to (default: today + 60 days).
 * With date / startTime / endTime, each person also shows whether they are busy then.
 * Teachers only see themselves.
 */
export async function listInvigilators(req, q) {
  const { db } = req;
  const viewer = await examViewer(req);
  const from = q.from ?? todayIso();
  const to = q.to ?? addDays(from, 60);
  const staffWhere = { archivedAt: null, ...(viewer.isAdmin ? {} : { id: viewer.staffId ?? '__none__' }) };
  const [staff, duties] = await Promise.all([
    db.staff.findMany({ where: staffWhere, orderBy: [{ staffType: 'asc' }, { lastName: 'asc' }], select: STAFF_SELECT }),
    db.examInvigilator.findMany({
      where: { staff: staffWhere, session: { paper: { date: { gte: day(from), lte: day(to) }, exam: ACTIVE_EXAM } } },
      select: {
        staffId: true,
        isChief: true,
        session: {
          select: {
            id: true,
            venue: { select: { name: true } },
            classes: { select: { class: { select: { name: true } } } },
            paper: { select: { id: true, date: true, startTime: true, endTime: true, paperNumber: true, subject: { select: { name: true } }, level: { select: { name: true } }, exam: { select: { id: true, name: true } } } },
          },
        },
      },
    }),
  ]);
  const slot = q.date && q.startTime && q.endTime ? { date: q.date, startTime: q.startTime, endTime: q.endTime } : null;
  const busy = slot
    ? await db.examInvigilator.findMany({
        where: { session: { paper: { date: day(q.date), exam: ACTIVE_EXAM, ...(q.paperId ? { id: { not: q.paperId } } : {}) } } },
        select: { staffId: true, session: { select: { paper: { select: { date: true, startTime: true, endTime: true, paperNumber: true, subject: { select: { name: true } } } } } } },
      })
    : [];
  return {
    from,
    to,
    staff: staff.map((s) => {
      const mine = duties
        .filter((d) => d.staffId === s.id)
        .map((d) => ({
          sessionId: d.session.id,
          isChief: d.isChief,
          paperId: d.session.paper.id,
          date: iso(d.session.paper.date),
          day: weekday(iso(d.session.paper.date)),
          startTime: d.session.paper.startTime,
          endTime: d.session.paper.endTime,
          label: `${d.session.paper.subject.name} Paper ${d.session.paper.paperNumber} (${d.session.paper.level.name})`,
          exam: d.session.paper.exam,
          venue: d.session.venue?.name ?? null,
          classes: d.session.classes.map((c) => c.class.name),
        }))
        .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? ''));
      const clashes = slot
        ? busy
            .filter((b) => b.staffId === s.id && slotsOverlap(slot, { date: iso(b.session.paper.date), startTime: b.session.paper.startTime, endTime: b.session.paper.endTime }))
            .map((b) => `${b.session.paper.subject.name} P${b.session.paper.paperNumber} ${b.session.paper.startTime}–${b.session.paper.endTime}`)
        : [];
      return { id: s.id, name: staffName(s), staffNumber: s.staffNumber, staffType: s.staffType, status: s.status, duties: mine, busyWith: clashes, available: s.status === 'active' && !clashes.length };
    }),
    canManage: viewer.isAdmin,
  };
}

export { sessionOut };
