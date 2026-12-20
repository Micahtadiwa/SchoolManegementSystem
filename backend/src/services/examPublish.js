// Publishing exam timetables: a preview with a checklist and every clash, then
// a new ExamPublication (a frozen copy of the timetable + what changed since
// the last one). Parents and students only ever see published copies, filtered
// to their own classes, and get an in-app notification for each publication.
import { EXAM_PUBLISHED, EXAM_STATUS_LABELS, EXAM_TYPE_LABELS, ROLES, slotsOverlap, studentFullName } from '@smc/shared';
import { conflict, HttpError } from '../lib/errors.js';
import { ACTIVE_EXAM, PAPER_INCLUDE, STAFF_SELECT, USER_NAME, day, examViewer, formatDay, iso, loadExam, log, paperOut, resolveYear, staffName, userName, weekday } from './exams.js';

const label = (e) => `${e.subject} Paper ${e.paperNumber} (${e.level})`;

/** What parents and students see: no instructions, documents or staff. */
function snapshotOf(exam, papers) {
  return {
    exam: {
      id: exam.id,
      name: exam.name,
      type: exam.type,
      typeLabel: EXAM_TYPE_LABELS[exam.type],
      description: exam.description,
      term: exam.term.name,
      academicYear: exam.term.academicYear.name,
      startDate: iso(exam.startDate),
      endDate: iso(exam.endDate),
    },
    entries: papers
      .filter((p) => p.date)
      .map((p) => ({
        paperId: p.id,
        subject: p.subject.name,
        subjectCode: p.subject.code,
        level: p.level.name,
        paperNumber: p.paperNumber,
        maxMark: p.maxMark,
        durationMinutes: p.durationMinutes,
        date: iso(p.date),
        day: weekday(iso(p.date)),
        startTime: p.startTime,
        endTime: p.endTime,
        classIds: p.classes.map((c) => c.classId),
        classes: p.classes.map((c) => c.class.name),
        venues: p.sessions.map((s) => ({ name: s.venue?.name ?? null, code: s.venue?.code ?? null, classIds: s.classes.map((c) => c.class.id) })),
      }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.level.localeCompare(b.level)),
  };
}

/** Added / removed / moved papers between two snapshots. */
function diff(prev, next) {
  if (!prev) return null;
  const before = new Map(prev.entries.map((e) => [e.paperId, e]));
  const after = new Map(next.entries.map((e) => [e.paperId, e]));
  const where = (e) => `${e.date} ${e.startTime}–${e.endTime}${e.venues.some((v) => v.name) ? `, ${e.venues.map((v) => v.name).filter(Boolean).join(' / ')}` : ''}`;
  const added = next.entries.filter((e) => !before.has(e.paperId)).map((e) => `${label(e)}: ${where(e)}`);
  const removed = prev.entries.filter((e) => !after.has(e.paperId)).map(label);
  const moved = next.entries
    .filter((e) => before.has(e.paperId) && where(before.get(e.paperId)) !== where(e))
    .map((e) => ({ paper: label(e), from: where(before.get(e.paperId)), to: where(e) }));
  return { added, removed, moved, count: added.length + removed.length + moved.length };
}

async function examPapers(db, examId) {
  return db.examPaper.findMany({ where: { examId }, orderBy: [{ date: 'asc' }, { startTime: 'asc' }], include: PAPER_INCLUDE });
}

/** Clashes between this exam's papers and any paper at the same time (this or another exam). */
async function examClashes(db, exam, papers) {
  const scheduled = papers.filter((p) => p.date);
  if (!scheduled.length) return [];
  const dates = [...new Set(scheduled.map((p) => iso(p.date)))].map(day);
  const others = await db.examPaper.findMany({
    where: { date: { in: dates }, examId: { not: exam.id }, startTime: { not: null }, exam: ACTIVE_EXAM },
    include: { ...PAPER_INCLUDE, exam: { select: { name: true } } },
  });
  const all = [...scheduled.map((p) => ({ ...p, exam: { name: exam.name } })), ...others];
  const out = [];
  const slot = (p) => ({ date: iso(p.date), startTime: p.startTime, endTime: p.endTime });
  const name = (p) => `${p.subject.name} P${p.paperNumber} (${p.level.name}${p.examId !== exam.id ? `, ${p.exam.name}` : ''})`;
  for (const a of scheduled) {
    for (const b of all) {
      if (a.id === b.id || (b.examId === exam.id && b.id < a.id) || !slotsOverlap(slot(a), slot(b))) continue;
      const when = `${iso(a.date)} ${a.startTime}–${a.endTime}`;
      const classes = a.classes.filter((c) => b.classes.some((x) => x.classId === c.classId)).map((c) => c.class.name);
      if (classes.length) out.push({ type: 'class', message: `${classes.join(', ')}: ${name(a)} and ${name(b)} overlap (${when}).` });
      const venues = a.sessions.filter((s) => s.venue && b.sessions.some((x) => x.venue?.id === s.venue.id)).map((s) => s.venue.name);
      if (venues.length) out.push({ type: 'venue', message: `${[...new Set(venues)].join(', ')} is booked for both ${name(a)} and ${name(b)} (${when}).` });
      const staffA = a.sessions.flatMap((s) => s.invigilators.map((i) => i.staff));
      const staffB = new Set(b.sessions.flatMap((s) => s.invigilators.map((i) => i.staff.id)));
      for (const st of staffA.filter((s) => staffB.has(s.id))) out.push({ type: 'invigilator', message: `${staffName(st)} invigilates both ${name(a)} and ${name(b)} (${when}).` });
    }
  }
  return [...new Map(out.map((x) => [x.message, x])).values()];
}

/** GET /exams/:id/publication: checklist, clashes, the timetable as it would be published, changes and history. */
export async function getPublicationPreview(req, examId) {
  const { db } = req;
  const exam = await loadExam(db, examId);
  const [papers, last, viewer] = await Promise.all([
    examPapers(db, examId),
    db.examPublication.findFirst({ where: { examId }, orderBy: { version: 'desc' }, select: { version: true, snapshot: true, createdAt: true } }),
    examViewer(req),
  ]);
  const clashes = await examClashes(db, exam, papers);
  const snapshot = snapshotOf(exam, papers);

  const blocking = [];
  const warnings = [];
  if (exam.archivedAt) blocking.push('The exam is archived.');
  if (exam.status === 'cancelled') blocking.push('The exam is cancelled.');
  if (!papers.length) blocking.push('The exam has no papers yet.');
  const unscheduled = papers.filter((p) => !p.date);
  if (unscheduled.length) blocking.push(`${unscheduled.length} paper${unscheduled.length === 1 ? ' has' : 's have'} no date and time: ${unscheduled.slice(0, 5).map((p) => `${p.subject.name} P${p.paperNumber} (${p.level.name})`).join(', ')}${unscheduled.length > 5 ? '…' : ''}.`);
  if (clashes.length) blocking.push(`${clashes.length} timetable clash${clashes.length === 1 ? '' : 'es'} to resolve.`);
  const notApproved = papers.filter((p) => p.status !== 'approved' && p.status !== 'archived');
  if (notApproved.length) warnings.push(`${notApproved.length} paper${notApproved.length === 1 ? ' is' : 's are'} not approved yet.`);
  const noVenue = papers.filter((p) => p.date && (!p.sessions.length || p.sessions.some((s) => !s.venue)));
  if (noVenue.length) warnings.push(`${noVenue.length} paper${noVenue.length === 1 ? ' has' : 's have'} classes without a venue.`);
  const noStaff = papers.filter((p) => p.sessions.some((s) => !s.invigilators.length));
  if (noStaff.length) warnings.push(`${noStaff.length} paper${noStaff.length === 1 ? ' has' : 's have'} a sitting without an invigilator.`);
  const examClassIds = exam.classes.map((c) => c.class.id);
  const withoutPapers = exam.classes.filter((c) => !papers.some((p) => p.classes.some((x) => x.classId === c.class.id)));
  if (withoutPapers.length) warnings.push(`${withoutPapers.map((c) => c.class.name).join(', ')} ${withoutPapers.length === 1 ? 'has' : 'have'} no papers.`);
  const changes = diff(last?.snapshot, snapshot);
  const recipients = await familyRecipients(db, exam, examClassIds);

  const isRepublish = Boolean(last);
  let readyReason = null;
  if (isRepublish && !exam.hasUnpublishedChanges && EXAM_PUBLISHED.includes(exam.status)) readyReason = 'Nothing has changed since the last publication.';
  return {
    exam: { id: exam.id, name: exam.name, status: exam.status, statusLabel: EXAM_STATUS_LABELS[exam.status], hasUnpublishedChanges: exam.hasUnpublishedChanges },
    canManage: viewer.isAdmin,
    blocking,
    warnings,
    clashes,
    snapshot,
    papers: papers.map((p) => paperOut(p, viewer)),
    changes,
    lastPublished: last ? { version: last.version, at: last.createdAt } : null,
    nextVersion: (last?.version ?? 0) + 1,
    recipients: recipients.size,
    canPublish: viewer.isAdmin && !blocking.length && !readyReason,
    notReadyReason: blocking[0] ?? readyReason,
  };
}

export async function publishExam(req, examId, { note, notify }) {
  const { db, user } = req;
  const preview = await getPublicationPreview(req, examId);
  if (!preview.canPublish) {
    throw new HttpError(409, 'PUBLISH_BLOCKED', preview.notReadyReason ?? 'The timetable is not ready to publish.', { blocking: preview.blocking, clashes: preview.clashes });
  }
  const exam = await loadExam(db, examId);
  const version = preview.nextVersion;
  const status = version === 1 ? 'published' : 'updated';
  try {
    await db.$transaction([
      db.examPublication.create({ data: { examId, version, snapshot: preview.snapshot, changes: preview.changes ?? undefined, note, publishedById: user.id } }),
      db.exam.update({ where: { id: examId }, data: { status, hasUnpublishedChanges: false } }),
      log(db, user, version === 1 ? 'exam.published' : 'exam.republished', examId, `${version === 1 ? 'Published' : 'Republished'} the timetable of ${exam.name} (version ${version}${preview.changes ? `, ${preview.changes.count} change${preview.changes.count === 1 ? '' : 's'}` : ''})`),
    ]);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('PUBLISH_CHANGED', 'Someone else published this timetable at the same moment. Reload and check it.');
    throw err;
  }

  // After the commit: notifications (a failure never undoes the publication).
  let notified = 0;
  if (notify) {
    try {
      const what = version === 1 ? 'published' : 'updated';
      const changed = preview.changes?.count ? ` ${preview.changes.count} change${preview.changes.count === 1 ? '' : 's'} since the last version.` : '';
      notified = await notifyFamilies(req, exam, {
        key: `exam:${examId}:v${version}`,
        title: `Exam timetable ${what}: ${exam.name}`,
        body: `${exam.term.name}, ${formatDay(iso(exam.startDate))} to ${formatDay(iso(exam.endDate))}.${changed}${note ? ` ${note}` : ''}`,
      });
      if (notified) await db.examPublication.updateMany({ where: { examId, version }, data: { notified } });
    } catch (err) {
      console.error('Exam timetable notifications failed:', err?.message);
    }
  }
  return { version, status, notified };
}

/** User ids of the students (with accounts) in the exam's classes and their guardians' accounts. */
async function familyRecipients(db, exam, classIds) {
  const rows = await db.enrollment.findMany({
    where: { classId: { in: classIds }, academicYearId: exam.term.academicYear.id, student: { archivedAt: null } },
    select: {
      student: {
        select: {
          userId: true,
          user: { select: { isActive: true } },
          guardians: { select: { guardian: { select: { userId: true, user: { select: { isActive: true } } } } } },
        },
      },
    },
  });
  const ids = new Set();
  for (const { student } of rows) {
    if (student.userId && student.user?.isActive) ids.add(student.userId);
    for (const g of student.guardians) if (g.guardian.userId && g.guardian.user?.isActive) ids.add(g.guardian.userId);
  }
  return ids;
}

/** In-app notifications to parents and students of the exam's classes (once per key and user). */
export async function notifyFamilies(req, exam, { key, title, body }) {
  const ids = await familyRecipients(req.db, exam, exam.classes.map((c) => c.class.id));
  if (!ids.size) return 0;
  const res = await req.db.notification.createMany({
    data: [...ids].map((userId) => ({ userId, key, title: title.slice(0, 150), body: body.slice(0, 500), link: '/examinations' })),
    skipDuplicates: true,
  });
  return res.count;
}

// ---------------------------------------------------------------------------
// Parents and students
// ---------------------------------------------------------------------------

/**
 * GET /exams/published: the latest published timetable of each exam their
 * children (or they themselves) sit, only the papers of their own class.
 */
export async function getPublishedForFamily(req) {
  const { db, user } = req;
  const year = await resolveYear(db, null);
  const [guardian, self] = await Promise.all([
    db.guardian.findFirst({ where: { userId: user.id }, select: { students: { select: { studentId: true } } } }),
    user.role === ROLES.STUDENT ? db.student.findFirst({ where: { userId: user.id }, select: { id: true } }) : null,
  ]);
  const studentIds = [...new Set([...(self ? [self.id] : []), ...(guardian?.students.map((s) => s.studentId) ?? [])])];
  if (!studentIds.length || !year) return { year: year ? { id: year.id, name: year.name } : null, children: [], exams: [], isStudent: Boolean(self) };

  const students = await db.student.findMany({
    where: { id: { in: studentIds }, archivedAt: null },
    select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, enrollments: { where: { academicYearId: year.id }, select: { classId: true, class: { select: { name: true } } } } },
  });
  const classIds = [...new Set(students.flatMap((s) => s.enrollments.map((e) => e.classId)))];
  const exams = classIds.length
    ? await db.exam.findMany({
        where: { archivedAt: null, term: { academicYearId: year.id }, classes: { some: { classId: { in: classIds } } }, publications: { some: {} } },
        orderBy: { startDate: 'asc' },
        select: {
          id: true,
          name: true,
          status: true,
          cancelReason: true,
          publications: { orderBy: { version: 'desc' }, take: 1, select: { version: true, snapshot: true, changes: true, note: true, createdAt: true } },
        },
      })
    : [];

  return {
    year: { id: year.id, name: year.name },
    isStudent: Boolean(self),
    children: students.map((s) => ({ id: s.id, name: studentFullName(s), admissionNumber: s.admissionNumber, className: s.enrollments[0]?.class.name ?? null, isSelf: s.id === self?.id })),
    exams: exams.map((e) => {
      const pub = e.publications[0];
      const snap = pub.snapshot;
      return {
        id: e.id,
        status: e.status,
        cancelled: e.status === 'cancelled',
        cancelReason: e.status === 'cancelled' ? e.cancelReason : null,
        version: pub.version,
        publishedAt: pub.createdAt,
        note: pub.note,
        changes: pub.version > 1 ? pub.changes : null,
        ...snap.exam,
        children: students
          .filter((s) => s.enrollments[0])
          .map((s) => {
            const classId = s.enrollments[0].classId;
            return {
              studentId: s.id,
              entries: snap.entries
                .filter((x) => x.classIds.includes(classId))
                .map(({ classIds, venues, ...x }) => ({ ...x, venue: venues.find((v) => v.classIds.includes(classId))?.name ?? null })),
            };
          })
          .filter((c) => c.entries.length),
      };
    }).filter((e) => e.children.length),
  };
}

export { STAFF_SELECT, USER_NAME, userName };
