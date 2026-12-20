// Report cards: generated from an exam's PUBLISHED results for a class, one
// per student per term (ReportCard, unique student + term). The subject lines
// are frozen on the card; missing marks are listed on it (isComplete false).
// Admins generate, comment and publish; class teachers write their comment;
// parents and students see published cards of their own children / themselves.
import { ROLES, getDocumentBranding, gradeFor, ordinal, studentFullName } from '@smc/shared';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { validation } from '../lib/placement.js';
import { resolveYear, staffName } from './exams.js';
import { getSettings } from './settings.js';
import { classScope, getScope } from './results.js';
import { EXAM_RESULTS_SELECT, bandsFor, computeExam, gradeOut, iso, loadBands, loadResultsData } from './resultsCalc.js';

const userName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') : null);

async function scopeFor(req) {
  if (req.user.role === ROLES.ADMIN || req.user.role === ROLES.TEACHER) return getScope(req);
  return null;
}

export async function getOptions(req, { academicYearId }) {
  const { db } = req;
  const scope = await getScope(req);
  const [years, year] = await Promise.all([
    db.academicYear.findMany({ orderBy: { startDate: 'desc' }, include: { terms: { orderBy: { number: 'asc' } } } }),
    resolveYear(db, academicYearId),
  ]);
  if (!year) return { years: [], yearId: null, classes: [], exams: [], canManage: scope.canManage };
  const [classes, exams] = await Promise.all([
    db.schoolClass.findMany({ where: { AND: [{ academicYearId: year.id }, classScope(scope)] }, orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }], select: { id: true, name: true, classTeacherId: true } }),
    db.exam.findMany({ where: { term: { academicYearId: year.id }, resultsStatus: 'published' }, orderBy: { startDate: 'desc' }, select: { id: true, name: true, termId: true, classes: { select: { classId: true } } } }),
  ]);
  return {
    years: years.map((y) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent, archivedAt: y.archivedAt, terms: y.terms.map((t) => ({ id: t.id, name: t.name, isCurrent: t.isCurrent })) })),
    yearId: year.id,
    canManage: scope.canManage,
    classes: classes.map((c) => ({ id: c.id, name: c.name, isClassTeacher: Boolean(scope.staffId && c.classTeacherId === scope.staffId) })),
    exams: exams.map((e) => ({ id: e.id, name: e.name, termId: e.termId, classIds: e.classes.map((c) => c.classId) })),
  };
}

const CARD_LIST_SELECT = { id: true, studentId: true, average: true, position: true, classSize: true, isComplete: true, isPublished: true, publishedAt: true, generatedAt: true, classTeacherComment: true, headComment: true, exam: { select: { id: true, name: true } } };

export async function listCards(req, { termId, classId }) {
  const { db } = req;
  const scope = await getScope(req);
  const cls = await db.schoolClass.findFirst({ where: { AND: [{ id: classId }, classScope(scope)] }, select: { id: true, name: true, academicYearId: true, classTeacherId: true } });
  if (!cls) throw notFound('Class not found');
  const term = await db.term.findFirst({ where: { id: termId, academicYearId: cls.academicYearId } });
  if (!term) throw validation('termId', 'Choose a term of this class’s academic year');
  const [enrollments, cards] = await Promise.all([
    db.enrollment.findMany({ where: { classId, academicYearId: cls.academicYearId, student: { archivedAt: null } }, select: { student: { select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true } } } }),
    db.reportCard.findMany({ where: { termId, classId }, select: CARD_LIST_SELECT }),
  ]);
  const byStudent = new Map(cards.map((c) => [c.studentId, c]));
  return {
    class: { id: cls.id, name: cls.name },
    term: { id: term.id, name: term.name },
    canManage: scope.canManage,
    isClassTeacher: Boolean(scope.staffId && cls.classTeacherId === scope.staffId),
    students: enrollments
      .map((e) => e.student)
      .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
      .map((s) => {
        const c = byStudent.get(s.id);
        return {
          id: s.id,
          name: studentFullName(s),
          admissionNumber: s.admissionNumber,
          card: c ? { id: c.id, average: c.average == null ? null : Number(c.average), position: c.position, classSize: c.classSize, isComplete: c.isComplete, isPublished: c.isPublished, publishedAt: c.publishedAt, generatedAt: c.generatedAt, exam: c.exam, hasTeacherComment: Boolean(c.classTeacherComment), hasHeadComment: Boolean(c.headComment) } : null,
        };
      }),
  };
}

/** Generates (or regenerates) the class's cards for the exam's term from its published results. */
export async function generateCards(req, { examId, classId }) {
  const { db, user } = req;
  const exam = await db.exam.findFirst({ where: { id: examId }, select: EXAM_RESULTS_SELECT });
  if (!exam) throw notFound('Examination not found');
  if (exam.resultsStatus !== 'published') throw conflict('RESULTS_NOT_PUBLISHED', `The results of ${exam.name} aren't published yet. Report cards use published results only.`);
  if (!exam.classes.some((c) => c.classId === classId)) throw validation('classId', `This class doesn't sit ${exam.name}`);
  const [data, byPhase] = await Promise.all([loadResultsData(db, [exam], { classIds: [classId] }), loadBands(db)]);
  const result = computeExam(exam, data, byPhase).classes[0];
  if (!result || !result.students.length) throw conflict('NO_RESULTS', 'There are no students or papers for this class in this examination.');

  const studentIds = result.students.map((s) => s.student.id);
  const range = { gte: exam.term.startDate, lte: exam.term.endDate };
  const [existing, attendance] = await Promise.all([
    db.reportCard.findMany({ where: { termId: exam.term.id, studentId: { in: studentIds } }, select: { id: true, studentId: true, classTeacherComment: true, headComment: true, createdAt: true } }),
    exam.term.startDate && exam.term.endDate
      ? db.attendanceRecord.groupBy({ by: ['studentId', 'status'], where: { studentId: { in: studentIds }, date: range }, _count: { _all: true } })
      : [],
  ]);
  const old = new Map(existing.map((c) => [c.studentId, c]));
  const days = (sid, statuses) => attendance.filter((a) => a.studentId === sid && statuses.includes(a.status)).reduce((n, a) => n + a._count._all, 0);
  const hasAttendance = attendance.length > 0;

  const rows = result.students.map((s) => {
    const prev = old.get(s.student.id);
    const lines = result.subjects.map((sub, i) => {
      const x = s.subjects[i];
      return { subject: sub.name, code: sub.code, papers: sub.papers.length, maxMark: x.maxMark, score: x.score, percentage: x.percentage, grade: x.grade, remark: x.remark, position: x.position, positionOf: x.positionOf, status: x.state, classAverage: sub.average };
    });
    return {
      studentId: s.student.id,
      termId: exam.term.id,
      classId,
      examId,
      average: s.average,
      position: s.position,
      classSize: result.students.length,
      daysPresent: hasAttendance ? days(s.student.id, ['present', 'late']) : null,
      daysAbsent: hasAttendance ? days(s.student.id, ['absent']) : null,
      classTeacherComment: prev?.classTeacherComment ?? null,
      headComment: prev?.headComment ?? null,
      lines,
      missing: s.missing,
      isComplete: s.complete,
      generatedAt: new Date(),
      generatedById: user.id,
      isPublished: false,
      ...(prev ? { createdAt: prev.createdAt } : {}),
    };
  });
  // Replace in one batch (comments carried over). Regenerated cards must be published again.
  await db.$transaction([
    ...(existing.length ? [db.reportCard.deleteMany({ where: { id: { in: existing.map((c) => c.id) } } })] : []),
    db.reportCard.createMany({ data: rows }),
    db.activityLog.create({ data: { actorId: user.id, action: 'report_cards.generated', entity: 'report_cards', entityId: classId, summary: `Generated ${rows.length} report cards for ${result.className} from ${exam.name} (${rows.filter((r) => !r.isComplete).length} incomplete)`.slice(0, 255) } }),
  ]);
  return { generated: rows.length, incomplete: rows.filter((r) => !r.isComplete).length, replaced: existing.length };
}

async function loadCard(db, id) {
  const card = await db.reportCard.findFirst({
    where: { id },
    include: {
      student: { select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, userId: true, gender: true, dateOfBirth: true } },
      class: { select: { id: true, name: true, classTeacherId: true, classTeacher: { select: { title: true, firstName: true, middleName: true, lastName: true } }, level: { select: { name: true, phase: true } } } },
      term: { select: { id: true, name: true, startDate: true, endDate: true, academicYear: { select: { id: true, name: true } } } },
      exam: { select: { id: true, name: true, type: true } },
      publishedBy: { select: { firstName: true, lastName: true } },
      generatedBy: { select: { firstName: true, lastName: true } },
    },
  });
  if (!card) throw notFound('Report card not found');
  return card;
}

/** Staff in scope; guardians and the student only once published. Anyone else: 404. */
async function access(req, card) {
  const { db, user } = req;
  const scope = await scopeFor(req);
  if (scope?.all) return { scope, family: false };
  if (scope?.staffId && (await db.schoolClass.count({ where: { AND: [{ id: card.classId }, classScope(scope)] } }))) return { scope, family: false };
  const own = (user.role === ROLES.STUDENT && card.student.userId === user.id) || (await db.studentGuardian.count({ where: { studentId: card.studentId, guardian: { userId: user.id } } })) > 0;
  if (own && card.isPublished) return { scope: null, family: true };
  throw notFound('Report card not found');
}

export async function getCard(req, id) {
  const { db } = req;
  const card = await loadCard(db, id);
  const { scope, family } = await access(req, card);
  const [settings, byPhase] = await Promise.all([getSettings(db, req.schoolId), loadBands(db)]);
  const isClassTeacher = Boolean(scope?.staffId && card.class.classTeacherId === scope.staffId);
  return {
    id: card.id,
    branding: getDocumentBranding(settings, 'report_card'),
    student: { id: card.student.id, name: studentFullName(card.student), admissionNumber: card.student.admissionNumber, gender: card.student.gender, dateOfBirth: iso(card.student.dateOfBirth) },
    class: { id: card.class.id, name: card.class.name, level: card.class.level.name, classTeacher: staffName(card.class.classTeacher) },
    term: { id: card.term.id, name: card.term.name, startDate: iso(card.term.startDate), endDate: iso(card.term.endDate) },
    academicYear: card.term.academicYear,
    exam: card.exam,
    lines: card.lines,
    missing: card.missing,
    isComplete: card.isComplete,
    average: card.average == null ? null : Number(card.average),
    grade: gradeOut(card.average == null ? null : gradeFor(Number(card.average), bandsFor(byPhase, card.class.level.phase))),
    position: card.position,
    positionText: card.position ? `${ordinal(card.position)} of ${card.classSize}` : null,
    classSize: card.classSize,
    daysPresent: card.daysPresent,
    daysAbsent: card.daysAbsent,
    classTeacherComment: card.classTeacherComment,
    headComment: card.headComment,
    isPublished: card.isPublished,
    publishedAt: card.publishedAt,
    publishedBy: userName(card.publishedBy),
    generatedAt: card.generatedAt,
    generatedBy: userName(card.generatedBy),
    scale: bandsFor(byPhase, card.class.level.phase).map((b) => ({ grade: b.grade, minScore: b.minScore, maxScore: b.maxScore, remark: b.remark })),
    canManage: Boolean(scope?.canManage),
    canEditTeacherComment: !family && (Boolean(scope?.canManage) || (isClassTeacher && !card.isPublished)),
    canEditHeadComment: Boolean(scope?.canManage),
    family,
  };
}

export async function saveComments(req, id, data) {
  const { db, user } = req;
  const card = await loadCard(db, id);
  const { scope, family } = await access(req, card);
  if (family || !scope) throw notFound('Report card not found');
  const isClassTeacher = Boolean(scope.staffId && card.class.classTeacherId === scope.staffId);
  const update = {};
  if (scope.canManage) Object.assign(update, { classTeacherComment: data.classTeacherComment, headComment: data.headComment });
  else if (isClassTeacher) {
    if (card.isPublished) throw conflict('REPORT_CARD_PUBLISHED', 'This report card is published. An administrator must unpublish it before comments change.');
    if ((data.headComment ?? null) !== (card.headComment ?? null)) throw forbidden("Only administrators write the head's comment");
    update.classTeacherComment = data.classTeacherComment;
  } else throw forbidden("Only administrators and the class teacher can write comments");
  await db.$transaction([
    db.reportCard.update({ where: { id }, data: update }),
    db.activityLog.create({ data: { actorId: user.id, action: 'report_cards.comment', entity: 'report_card', entityId: id, summary: `Updated comments on ${studentFullName(card.student)}'s ${card.term.name} report card` } }),
  ]);
  return getCard(req, id);
}

export async function publishCards(req, { cardIds, acknowledgeIncomplete, notify }) {
  const { db, user } = req;
  const cards = await db.reportCard.findMany({
    where: { id: { in: cardIds } },
    select: { id: true, studentId: true, isComplete: true, isPublished: true, term: { select: { name: true, academicYear: { select: { name: true } } } }, student: { select: { firstName: true, middleName: true, lastName: true, userId: true, user: { select: { isActive: true } }, guardians: { select: { guardian: { select: { userId: true, user: { select: { isActive: true } } } } } } } } },
  });
  if (cards.length !== new Set(cardIds).size) throw notFound('Report card not found');
  const incomplete = cards.filter((c) => !c.isComplete);
  if (incomplete.length && !acknowledgeIncomplete) {
    throw conflict('REPORT_CARDS_INCOMPLETE', `${incomplete.length} report card${incomplete.length === 1 ? ' has' : 's have'} missing results. They show the missing subjects; confirm to publish anyway.`, { students: incomplete.map((c) => studentFullName(c.student)) });
  }
  const toPublish = cards.filter((c) => !c.isPublished);
  const at = new Date();
  if (toPublish.length) {
    await db.$transaction([
      db.reportCard.updateMany({ where: { id: { in: toPublish.map((c) => c.id) } }, data: { isPublished: true, publishedAt: at, publishedById: user.id } }),
      db.activityLog.create({ data: { actorId: user.id, action: 'report_cards.published', entity: 'report_cards', entityId: toPublish[0].id, summary: `Published ${toPublish.length} report card${toPublish.length === 1 ? '' : 's'} (${toPublish[0].term.name}, ${toPublish[0].term.academicYear.name})${incomplete.length ? `, ${incomplete.length} incomplete` : ''}` } }),
    ]);
  }
  let notified = 0;
  if (notify && toPublish.length) {
    try {
      const data = [];
      for (const c of toPublish) {
        const ids = new Set();
        if (c.student.userId && c.student.user?.isActive) ids.add(c.student.userId);
        for (const g of c.student.guardians) if (g.guardian.userId && g.guardian.user?.isActive) ids.add(g.guardian.userId);
        const name = studentFullName(c.student);
        for (const userId of ids) data.push({ userId, key: `report-card:${c.id}:${at.getTime()}`, title: `Report card: ${name}`, body: `${name}'s ${c.term.name} ${c.term.academicYear.name} report card is available.`, link: `/report-cards/${c.id}` });
      }
      if (data.length) notified = (await db.notification.createMany({ data, skipDuplicates: true })).count;
    } catch (err) {
      console.error('Report card notifications failed:', err?.message);
    }
  }
  return { published: toPublish.length, notified };
}

export async function unpublishCard(req, id) {
  const { db, user } = req;
  const card = await loadCard(db, id);
  if (!card.isPublished) return getCard(req, id);
  await db.$transaction([
    db.reportCard.update({ where: { id }, data: { isPublished: false } }),
    db.activityLog.create({ data: { actorId: user.id, action: 'report_cards.unpublished', entity: 'report_card', entityId: id, summary: `Unpublished ${studentFullName(card.student)}'s ${card.term.name} report card` } }),
  ]);
  return getCard(req, id);
}

/** Parents: their children's published cards; students: their own. */
export async function getMine(req) {
  const { db, user } = req;
  const [guardian, self] = await Promise.all([
    db.guardian.findFirst({ where: { userId: user.id }, select: { students: { select: { studentId: true } } } }),
    user.role === ROLES.STUDENT ? db.student.findFirst({ where: { userId: user.id }, select: { id: true } }) : null,
  ]);
  const ids = [...new Set([...(self ? [self.id] : []), ...(guardian?.students.map((s) => s.studentId) ?? [])])];
  if (!ids.length) return { isStudent: Boolean(self), cards: [] };
  const cards = await db.reportCard.findMany({
    where: { studentId: { in: ids }, isPublished: true },
    orderBy: { publishedAt: 'desc' },
    select: { id: true, average: true, position: true, classSize: true, isComplete: true, publishedAt: true, student: { select: { id: true, firstName: true, middleName: true, lastName: true } }, class: { select: { name: true } }, term: { select: { name: true, academicYear: { select: { name: true } } } } },
  });
  return {
    isStudent: Boolean(self),
    cards: cards.map((c) => ({ id: c.id, student: { id: c.student.id, name: studentFullName(c.student) }, className: c.class.name, term: c.term.name, academicYear: c.term.academicYear.name, average: c.average == null ? null : Number(c.average), position: c.position, classSize: c.classSize, isComplete: c.isComplete, publishedAt: c.publishedAt })),
  };
}
