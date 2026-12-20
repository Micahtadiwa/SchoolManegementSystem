// Results Management: marks entry, the results workflow (draft → open →
// completed → published, reopen), grading scales, analysis, dashboard,
// trends and student results. Reuses Exam / ExamPaper (Examinations module),
// Mark and GradeBand. The maths is in resultsCalc.js.
//
// Who: admins see and manage everything. Teachers see the classes they teach
// (class teacher or a subject in the class) and enter marks only for subjects
// they teach in that class, only while the exam's results are open. Parents
// and students see published results of their own children / themselves.
import {
  EXAM_TYPE_LABELS,
  RESULTS_STATUS_LABELS,
  ROLES,
  SCHOOL_PHASE_LABELS,
  gradeFor,
  mean,
  percentOf,
  round2,
  studentFullName,
} from '@smc/shared';
import { randomBytes } from 'node:crypto';
import { conflict, forbidden, HttpError, notFound } from '../lib/errors.js';
import { getSchoolLevels, validation } from '../lib/placement.js';
import { resolveYear } from './exams.js';
import { EXAM_RESULTS_SELECT, bandsFor, computeExam, gradeOut, iso, loadBands, loadResultsData, markState } from './resultsCalc.js';
import { subjectTaughtBy, teachingPairs } from '../lib/teaching.js';

/** A collision-safe id that fits idField (≤ 30 chars). */
const newId = () => `c${randomBytes(12).toString('hex')}`;
const day = (isoDay) => new Date(`${isoDay}T00:00:00Z`);
const examOut = (e) => ({
  id: e.id,
  name: e.name,
  type: e.type,
  typeLabel: EXAM_TYPE_LABELS[e.type],
  startDate: iso(e.startDate),
  endDate: iso(e.endDate),
  resultsStatus: e.resultsStatus,
  resultsStatusLabel: RESULTS_STATUS_LABELS[e.resultsStatus],
  publishedAt: e.publishedAt ?? null,
  cancelled: e.status === 'cancelled',
  archived: Boolean(e.archivedAt),
  term: { id: e.term.id, name: e.term.name, number: e.term.number },
  academicYear: { id: e.term.academicYear.id, name: e.term.academicYear.name },
});

function log(db, user, action, entity, entityId, summary) {
  return db.activityLog.create({ data: { actorId: user.id, action, entity, entityId, summary: summary.slice(0, 255) } });
}

// ---------------------------------------------------------------------------
// Scope
// ---------------------------------------------------------------------------

export async function getScope(req) {
  const { db, user } = req;
  if (user.role === ROLES.ADMIN) return { all: true, canManage: true, staffId: null, pairs: null };
  if (user.role === ROLES.TEACHER) {
    const staff = await db.staff.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true } });
    if (!staff) return { all: false, canManage: false, staffId: null, pairs: new Set(), classTeacherOf: new Set() };
    const [subjects, classes, deptStaffIds] = await Promise.all([
      teachingPairs(db, staff.id),
      db.schoolClass.findMany({ where: { classTeacherId: staff.id }, select: { id: true } }),
      user.accountRole === ROLES.HEAD_OF_DEPARTMENT ? departmentStaffIds(db, staff.id) : [],
    ]);
    // Head of department: also sees (never enters) the results of classes their department's staff teach.
    const deptClasses = deptStaffIds.length
      ? await db.classSubject.findMany({ where: subjectTaughtBy(deptStaffIds), select: { classId: true } })
      : [];
    return {
      all: false,
      canManage: false,
      staffId: staff.id,
      deptStaffIds,
      pairs: new Set(subjects.map((s) => `${s.subjectId}|${s.classId}`)),
      classTeacherOf: new Set(classes.map((c) => c.id)),
      teaches: new Set([...subjects.map((s) => s.classId), ...deptClasses.map((c) => c.classId)]),
    };
  }
  throw forbidden('Only administrators and teachers can open results');
}
/** Prisma filter for classes this user may see. */
export function classScope(scope) {
  if (scope.all) return {};
  if (!scope.staffId) return { id: { in: [] } };
  const teachers = scope.deptStaffIds?.length ? [scope.staffId, ...scope.deptStaffIds] : scope.staffId;
  return { OR: [{ classTeacherId: scope.staffId }, { subjects: { some: subjectTaughtBy(teachers) } }] };
}

/** Current staff of the active departments this staff member heads. */
async function departmentStaffIds(db, staffId) {
  const rows = await db.staff.findMany({ where: { archivedAt: null, department: { headId: staffId, isActive: true } }, select: { id: true } });
  return rows.map((r) => r.id).filter((id) => id !== staffId);
}
const canSeeClass = (scope, classId) => scope.all || scope.classTeacherOf?.has(classId) || scope.teaches?.has(classId);
const canEnter = (scope, subjectId, classId) => scope.all || scope.pairs?.has(`${subjectId}|${classId}`);

async function loadExam(db, id) {
  const exam = await db.exam.findFirst({ where: { id }, select: EXAM_RESULTS_SELECT });
  if (!exam) throw notFound('Examination not found');
  return exam;
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export async function getOptions(req, { academicYearId }) {
  const { db } = req;
  const scope = await getScope(req);
  const [years, year, levels, bands] = await Promise.all([
    db.academicYear.findMany({ orderBy: { startDate: 'desc' }, include: { terms: { orderBy: { number: 'asc' } } } }),
    resolveYear(db, academicYearId),
    getSchoolLevels(db),
    loadBands(db),
  ]);
  if (!year) return { years: [], yearId: null, exams: [], classes: [], subjects: [], levels: [], canManage: scope.canManage, hasScale: bands.size > 0 };
  const [classes, exams, subjects] = await Promise.all([
    db.schoolClass.findMany({ where: { AND: [{ academicYearId: year.id }, classScope(scope)] }, orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }], select: { id: true, name: true, levelId: true, archivedAt: true, level: { select: { name: true, phase: true } } } }),
    db.exam.findMany({
      where: { term: { academicYearId: year.id }, status: { not: 'cancelled' } },
      orderBy: [{ startDate: 'desc' }, { name: 'asc' }],
      select: { ...EXAM_RESULTS_SELECT, papers: { orderBy: [{ subject: { name: 'asc' } }, { paperNumber: 'asc' }], select: { id: true, subjectId: true, levelId: true, paperNumber: true, maxMark: true, subject: { select: { name: true, code: true } }, classes: { select: { classId: true } } } } },
    }),
    db.subject.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, code: true, phase: true, isActive: true } }),
  ]);
  const classIds = new Set(classes.map((c) => c.id));
  return {
    years: years.map((y) => ({ id: y.id, name: y.name, isCurrent: y.isCurrent, archivedAt: y.archivedAt, terms: y.terms.map((t) => ({ id: t.id, name: t.name, number: t.number, startDate: iso(t.startDate), endDate: iso(t.endDate), isCurrent: t.isCurrent })) })),
    yearId: year.id,
    canManage: scope.canManage,
    hasScale: bands.size > 0,
    levels: levels.filter((l) => l.isActive).map((l) => ({ id: l.id, name: l.name, phase: l.phase })),
    classes: classes.map((c) => ({ id: c.id, name: c.name, levelId: c.levelId, levelName: c.level.name, phase: c.level.phase, archived: Boolean(c.archivedAt) })),
    subjects,
    exams: exams
      .map((e) => ({
        ...examOut(e),
        classIds: e.classes.map((c) => c.classId).filter((c) => classIds.has(c)),
        papers: e.papers
          .map((p) => ({
            id: p.id,
            subjectId: p.subjectId,
            subjectName: p.subject.name,
            subjectCode: p.subject.code,
            levelId: p.levelId,
            paperNumber: p.paperNumber,
            maxMark: p.maxMark,
            classIds: p.classes.map((c) => c.classId).filter((c) => classIds.has(c)),
            canEnterClassIds: p.classes.map((c) => c.classId).filter((c) => classIds.has(c) && canEnter(scope, p.subjectId, c)),
          }))
          .filter((p) => p.classIds.length),
      }))
      .filter((e) => scope.all || e.classIds.length),
  };
}

// ---------------------------------------------------------------------------
// Marks sheet
// ---------------------------------------------------------------------------

async function loadSheetContext(req, paperId, classId) {
  const { db } = req;
  const paper = await db.examPaper.findFirst({
    where: { id: paperId },
    select: { id: true, examId: true, subjectId: true, paperNumber: true, maxMark: true, title: false, subject: { select: { name: true, code: true } }, level: { select: { id: true, name: true, phase: true } }, classes: { select: { classId: true } }, exam: { select: EXAM_RESULTS_SELECT } },
  });
  if (!paper) throw notFound('Paper not found');
  if (!paper.classes.some((c) => c.classId === classId)) throw validation('classId', 'This class does not sit this paper');
  const scope = await getScope(req);
  if (!canSeeClass(scope, classId)) throw forbidden('You can only open the classes you teach');
  const cls = await db.schoolClass.findFirst({ where: { id: classId }, select: { id: true, name: true, academicYearId: true, archivedAt: true } });
  if (!cls) throw notFound('Class not found');
  return { paper, exam: paper.exam, scope, cls };
}

function readOnlyReason(exam, scope, paper, classId) {
  if (exam.status === 'cancelled') return 'This examination was cancelled.';
  if (exam.archivedAt) return 'This examination is archived.';
  if (exam.term.academicYear.archivedAt) return 'This academic year is archived.';
  if (!canEnter(scope, paper.subjectId, classId)) return `Only administrators and the ${paper.subject.name} teacher of this class can enter these marks.`;
  if (exam.resultsStatus === 'draft') return 'Marks entry has not been opened for this examination yet.';
  if (exam.resultsStatus === 'completed') return 'The results have been finalised. An administrator must reopen them for changes.';
  if (exam.resultsStatus === 'published') return 'The results are published. An administrator must reopen them for corrections.';
  return null;
}

export async function getMarksSheet(req, { paperId, classId }) {
  const { db } = req;
  const { paper, exam, scope, cls } = await loadSheetContext(req, paperId, classId);
  const [enrollments, marks, byPhase] = await Promise.all([
    db.enrollment.findMany({ where: { classId, academicYearId: cls.academicYearId }, select: { student: { select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, archivedAt: true } } } }),
    db.mark.findMany({ where: { paperId }, select: { studentId: true, score: true, isAbsent: true, isExempt: true, grade: true, comment: true, updatedAt: true, updatedBy: { select: { firstName: true, lastName: true } }, enteredBy: { select: { firstName: true, lastName: true } } } }),
    loadBands(db),
  ]);
  const byStudent = new Map(marks.map((m) => [m.studentId, m]));
  // Current students, plus archived ones who already have a mark here.
  const students = enrollments.map((e) => e.student).filter((s) => !s.archivedAt || byStudent.has(s.id)).sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
  const bands = bandsFor(byPhase, paper.level.phase);
  const rows = students.map((s) => {
    const m = byStudent.get(s.id);
    const state = markState(m);
    const score = state === 'scored' ? Number(m.score) : null;
    const pct = percentOf(score, paper.maxMark);
    const band = gradeFor(pct, bands);
    const by = m?.updatedBy ?? m?.enteredBy;
    return {
      id: s.id,
      name: studentFullName(s),
      admissionNumber: s.admissionNumber,
      archived: Boolean(s.archivedAt),
      state,
      score,
      percentage: pct,
      grade: m?.grade ?? band?.grade ?? null,
      gradeRemark: band?.remark ?? null,
      isPass: band ? band.isPass : null,
      comment: m?.comment ?? null,
      updatedAt: m?.updatedAt ?? null,
      updatedBy: by ? [by.firstName, by.lastName].filter(Boolean).join(' ') : null,
    };
  });
  const scored = rows.filter((r) => r.state === 'scored');
  const reason = readOnlyReason(exam, scope, paper, classId);
  return {
    exam: examOut(exam),
    paper: { id: paper.id, subject: paper.subject, paperNumber: paper.paperNumber, maxMark: paper.maxMark, level: paper.level },
    class: { id: cls.id, name: cls.name },
    scale: bands.map((b) => ({ ...gradeOut(b), minScore: b.minScore, maxScore: b.maxScore })),
    hasScale: bands.length > 0,
    editable: !reason,
    readOnlyReason: reason,
    canManage: scope.canManage,
    students: rows,
    summary: {
      students: rows.length,
      scored: scored.length,
      absent: rows.filter((r) => r.state === 'absent').length,
      exempt: rows.filter((r) => r.state === 'exempt').length,
      missing: rows.filter((r) => r.state === 'missing').length,
      average: mean(scored.map((r) => r.percentage)),
      highest: scored.length ? Math.max(...scored.map((r) => r.score)) : null,
      lowest: scored.length ? Math.min(...scored.map((r) => r.score)) : null,
    },
  };
}

/** PUT /results/marks: only the students sent change; "missing" removes a mark. Graded on the server. */
export async function saveMarks(req, data) {
  const { db, user } = req;
  const { paper, exam, scope, cls } = await loadSheetContext(req, data.paperId, data.classId);
  const reason = readOnlyReason(exam, scope, paper, data.classId);
  if (reason) throw (reason.startsWith('Only') ? forbidden(reason) : conflict('RESULTS_NOT_OPEN', reason));

  const ids = data.entries.map((e) => e.studentId);
  const [enrolled, existing, byPhase] = await Promise.all([
    db.enrollment.findMany({ where: { classId: data.classId, academicYearId: cls.academicYearId, studentId: { in: ids } }, select: { studentId: true, student: { select: { firstName: true, middleName: true, lastName: true } } } }),
    db.mark.findMany({ where: { paperId: paper.id, studentId: { in: ids } } }),
    loadBands(db),
  ]);
  const names = new Map(enrolled.map((e) => [e.studentId, studentFullName(e.student)]));
  const fieldErrors = {};
  data.entries.forEach((e, i) => {
    if (!names.has(e.studentId)) fieldErrors[`entries.${i}.studentId`] = 'This student is not in the class';
    else if (e.score != null && e.score > paper.maxMark) fieldErrors[`entries.${i}.score`] = `At most ${paper.maxMark} marks`;
  });
  if (Object.keys(fieldErrors).length) {
    throw new HttpError(400, 'VALIDATION_ERROR', Object.values(fieldErrors)[0], { paths: fieldErrors, fieldErrors: Object.fromEntries(Object.entries(fieldErrors).map(([k, v]) => [k, [v]])) });
  }

  const bands = bandsFor(byPhase, paper.level.phase);
  const old = new Map(existing.map((m) => [m.studentId, m]));
  const toDelete = [];
  const toCreate = [];
  const changes = [];
  let created = 0;
  let updated = 0;
  let cleared = 0;
  const describe = (m) => (!m ? 'not entered' : m.isExempt ? 'exempt' : m.isAbsent ? 'absent' : `${Number(m.score)}`);
  for (const e of data.entries) {
    const m = old.get(e.studentId);
    if (e.state === 'missing') {
      if (m) {
        toDelete.push(m.id);
        cleared++;
        changes.push(`${names.get(e.studentId)}: ${describe(m)} → not entered`);
      }
      continue;
    }
    const next = {
      score: e.state === 'scored' ? e.score : null,
      isAbsent: e.state === 'absent',
      isExempt: e.state === 'exempt',
      comment: e.comment,
    };
    next.grade = e.state === 'scored' ? gradeFor(percentOf(e.score, paper.maxMark), bands)?.grade ?? null : null;
    if (m) {
      const same = (m.score == null ? null : Number(m.score)) === next.score && m.isAbsent === next.isAbsent && m.isExempt === next.isExempt && (m.comment ?? null) === (next.comment ?? null) && (m.grade ?? null) === next.grade;
      if (same) continue;
      toDelete.push(m.id);
      toCreate.push({ paperId: paper.id, studentId: e.studentId, ...next, enteredById: m.enteredById, updatedById: user.id, createdAt: m.createdAt });
      updated++;
      if (describe(m) !== describe({ ...next, score: next.score })) changes.push(`${names.get(e.studentId)}: ${describe(m)} → ${describe(next)}`);
    } else {
      toCreate.push({ paperId: paper.id, studentId: e.studentId, ...next, enteredById: user.id, updatedById: user.id });
      created++;
    }
  }

  if (toDelete.length || toCreate.length) {
    const label = `${paper.subject.name} P${paper.paperNumber}, ${cls.name} (${exam.name})`;
    try {
      await db.$transaction([
        ...(toDelete.length ? [db.mark.deleteMany({ where: { id: { in: toDelete } } })] : []),
        ...(toCreate.length ? [db.mark.createMany({ data: toCreate })] : []),
        log(db, user, 'results.marks_saved', 'exam', exam.id, `Marks for ${label}: ${created} new, ${updated} changed, ${cleared} cleared`),
        ...(changes.length && (updated || cleared)
          ? [db.activityLog.createMany({ data: changes.slice(0, 100).map((c) => ({ actorId: user.id, action: 'results.mark_changed', entity: 'exam_paper', entityId: paper.id, summary: `${label}: ${c}`.slice(0, 255) })) })]
          : []),
      ]);
    } catch (err) {
      if (err?.code === 'P2002') throw conflict('MARKS_CHANGED', 'Someone else saved marks for this paper at the same time. Reload and check them.');
      throw err;
    }
  }
  return { saved: { created, updated, cleared }, sheet: await getMarksSheet(req, { paperId: paper.id, classId: data.classId }) };
}

// ---------------------------------------------------------------------------
// Workflow
// ---------------------------------------------------------------------------

/** Who should be told about published results: active student and guardian accounts of the exam's classes. */
async function familyRecipients(db, exam) {
  const rows = await db.enrollment.findMany({
    where: { classId: { in: exam.classes.map((c) => c.classId) }, academicYearId: exam.term.academicYear.id, student: { archivedAt: null } },
    select: { student: { select: { userId: true, user: { select: { isActive: true } }, guardians: { select: { guardian: { select: { userId: true, user: { select: { isActive: true } } } } } } } } },
  });
  const ids = new Set();
  for (const { student } of rows) {
    if (student.userId && student.user?.isActive) ids.add(student.userId);
    for (const g of student.guardians) if (g.guardian.userId && g.guardian.user?.isActive) ids.add(g.guardian.userId);
  }
  return ids;
}

export async function getReview(req, examId) {
  const { db } = req;
  const scope = await getScope(req);
  const exam = await loadExam(db, examId);
  const classIds = exam.classes.map((c) => c.classId).filter((c) => canSeeClass(scope, c));
  const [data, byPhase] = await Promise.all([loadResultsData(db, [exam], { classIds }), loadBands(db)]);
  const result = computeExam(exam, data, byPhase);
  const byKey = new Map();
  for (const m of data.marks) byKey.set(`${m.paperId}|${m.studentId}`, m);
  const papers = data.papers
    .sort((a, b) => a.level.sortOrder - b.level.sortOrder || a.subject.name.localeCompare(b.subject.name) || a.paperNumber - b.paperNumber)
    .flatMap((p) =>
      p.classes
        .filter((c) => classIds.includes(c.classId))
        .map((c) => {
          const students = data.enrollments.filter((e) => e.classId === c.classId);
          const states = students.map((e) => markState(byKey.get(`${p.id}|${e.student.id}`)));
          const cls = data.classes.find((x) => x.id === c.classId);
          return {
            paperId: p.id,
            classId: c.classId,
            className: cls?.name,
            subject: p.subject.name,
            paperNumber: p.paperNumber,
            level: p.level.name,
            maxMark: p.maxMark,
            students: students.length,
            scored: states.filter((s) => s === 'scored').length,
            absent: states.filter((s) => s === 'absent').length,
            exempt: states.filter((s) => s === 'exempt').length,
            missing: states.filter((s) => s === 'missing').length,
            canEnter: canEnter(scope, p.subjectId, c.classId),
          };
        }),
    );
  const missing = papers.reduce((n, p) => n + p.missing, 0);
  const [history, recipients] = await Promise.all([
    db.activityLog.findMany({ where: { entity: 'exam', entityId: examId, action: { startsWith: 'results.' } }, orderBy: { createdAt: 'desc' }, take: 40, select: { id: true, action: true, summary: true, createdAt: true, actor: { select: { firstName: true, lastName: true } } } }),
    scope.canManage ? familyRecipients(db, exam) : new Set(),
  ]);
  return {
    exam: { ...examOut(exam), reopenReason: null },
    canManage: scope.canManage,
    papers,
    classes: result.classes.map((c) => ({ classId: c.classId, className: c.className, levelName: c.levelName, summary: c.summary, hasScale: c.hasScale })),
    totals: { papers: papers.length, missing, absent: papers.reduce((n, p) => n + p.absent, 0), scored: papers.reduce((n, p) => n + p.scored, 0) },
    hasScale: result.classes.every((c) => c.hasScale),
    recipients: recipients.size,
    history: history.map((h) => ({ id: h.id, action: h.action, summary: h.summary, at: h.createdAt, by: [h.actor?.firstName, h.actor?.lastName].filter(Boolean).join(' ') || null })),
  };
}

export async function changeStatus(req, examId, { action, reason, acknowledgeIncomplete, notify }) {
  const { db, user } = req;
  const exam = await loadExam(db, examId);
  if (exam.status === 'cancelled') throw conflict('EXAM_CANCELLED', `${exam.name} was cancelled.`);
  if (exam.archivedAt) throw conflict('EXAM_ARCHIVED', `${exam.name} is archived. Restore it first.`);
  if (exam.term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', `${exam.term.academicYear.name} is archived.`);
  const from = exam.resultsStatus;
  const allowed = { open: ['draft'], complete: ['open'], publish: ['completed'], reopen: ['completed', 'published'] };
  if (!allowed[action].includes(from)) {
    const msg = {
      open: 'Marks entry is already open or past that stage.',
      complete: 'Only results that are open for marks can be finalised.',
      publish: 'Finalise the results (mark them Completed) before publishing.',
      reopen: 'Only completed or published results can be reopened.',
    }[action];
    throw conflict('RESULTS_STATUS', msg);
  }

  if (action === 'open') {
    const papers = await db.examPaper.count({ where: { examId } });
    if (!papers) throw conflict('NO_PAPERS', `${exam.name} has no papers yet. Add papers (subjects and maximum marks) first.`);
    await db.$transaction([db.exam.update({ where: { id: examId }, data: { resultsStatus: 'open' } }), log(db, user, 'results.opened', 'exam', examId, `Opened marks entry for ${exam.name}`)]);
    return { status: 'open' };
  }
  if (action === 'complete') {
    await db.$transaction([db.exam.update({ where: { id: examId }, data: { resultsStatus: 'completed' } }), log(db, user, 'results.completed', 'exam', examId, `Finalised the results of ${exam.name}`)]);
    return { status: 'completed' };
  }
  if (action === 'reopen') {
    await db.$transaction([
      db.exam.update({ where: { id: examId }, data: { resultsStatus: 'open', isPublished: false, resultsReopenedAt: new Date(), resultsReopenedById: user.id, resultsReopenReason: reason } }),
      log(db, user, 'results.reopened', 'exam', examId, `Reopened the results of ${exam.name}${from === 'published' ? ' (hidden from families until published again)' : ''}: ${reason}`),
    ]);
    return { status: 'open' };
  }

  // publish
  const review = await getReview(req, examId);
  if (review.totals.missing && !acknowledgeIncomplete) {
    throw conflict('RESULTS_INCOMPLETE', `${review.totals.missing} mark${review.totals.missing === 1 ? ' is' : 's are'} still not entered. Confirm to publish anyway; those students show as incomplete.`, {
      missing: review.papers.filter((p) => p.missing).map((p) => ({ paper: `${p.subject} P${p.paperNumber}`, className: p.className, missing: p.missing })),
    });
  }
  const at = new Date();
  await db.$transaction([
    db.exam.update({ where: { id: examId }, data: { resultsStatus: 'published', isPublished: true, publishedAt: at, resultsPublishedById: user.id } }),
    log(db, user, 'results.published', 'exam', examId, `Published the results of ${exam.name}${review.totals.missing ? ` with ${review.totals.missing} marks not entered` : ''}`),
  ]);
  let notified = 0;
  if (notify) {
    try {
      const ids = await familyRecipients(db, exam);
      if (ids.size) {
        const res = await db.notification.createMany({
          data: [...ids].map((userId) => ({ userId, key: `results:${examId}:${at.getTime()}`, title: `Results published: ${exam.name}`, body: `${exam.name} (${exam.term.name}, ${exam.term.academicYear.name}) results are now available.`, link: '/results' })),
          skipDuplicates: true,
        });
        notified = res.count;
      }
    } catch (err) {
      console.error('Results notifications failed:', err?.message);
    }
  }
  return { status: 'published', notified };
}

// ---------------------------------------------------------------------------
// Analysis (class results sheet)
// ---------------------------------------------------------------------------

export async function getAnalysis(req, examId, { classId }) {
  const { db } = req;
  const scope = await getScope(req);
  const exam = await loadExam(db, examId);
  const classIds = exam.classes.map((c) => c.classId).filter((c) => canSeeClass(scope, c) && (!classId || c === classId));
  if (classId && !classIds.length) throw forbidden('You can only open the classes you teach');
  const [data, byPhase] = await Promise.all([loadResultsData(db, [exam], { classIds }), loadBands(db)]);
  const result = computeExam(exam, data, byPhase);
  return { exam: examOut(exam), provisional: exam.resultsStatus !== 'published', classes: result.classes };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function getDashboard(req, f) {
  const { db } = req;
  const scope = await getScope(req);
  const year = await resolveYear(db, f.academicYearId);
  if (!year) return { year: null, canManage: scope.canManage };
  const exams = await db.exam.findMany({
    where: { term: { academicYearId: year.id }, status: { not: 'cancelled' }, ...(f.termId ? { termId: f.termId } : {}), ...(f.examId ? { id: f.examId } : {}), papers: { some: { marks: { some: {} } } } },
    orderBy: { startDate: 'asc' },
    take: 30,
    select: EXAM_RESULTS_SELECT,
  });
  const visibleClasses = await db.schoolClass.findMany({ where: { AND: [{ academicYearId: year.id }, classScope(scope), f.classId ? { id: f.classId } : {}] }, select: { id: true } });
  const classIds = visibleClasses.map((c) => c.id);
  const [data, byPhase] = await Promise.all([loadResultsData(db, exams, { classIds, subjectId: f.subjectId }), loadBands(db)]);

  const examResults = exams.map((e) => ({ exam: e, ...computeExam(e, data, byPhase) })).filter((r) => r.classes.length);
  const allRows = examResults.flatMap((r) => r.classes.flatMap((c) => c.students.map((s) => ({ ...s, exam: r.exam, className: c.className }))));
  const complete = allRows.filter((r) => r.complete);
  const withResults = new Set(allRows.filter((r) => r.hasAny).map((r) => r.student.id));
  const incomplete = new Set(allRows.filter((r) => !r.complete).map((r) => r.student.id));
  // Per student: mean of their complete exam averages in the filter.
  const perStudent = new Map();
  for (const r of complete) {
    if (!perStudent.has(r.student.id)) perStudent.set(r.student.id, { student: r.student, className: r.className, averages: [] });
    perStudent.get(r.student.id).averages.push(r.average);
  }
  const ranked = [...perStudent.values()].map((s) => ({ ...s, average: mean(s.averages) })).sort((a, b) => b.average - a.average);
  const graded = complete.filter((r) => r.isPass != null);

  // Subjects across the filter (mean of complete subject percentages).
  const subjectAgg = new Map();
  for (const r of examResults) {
    for (const c of r.classes) {
      c.subjects.forEach((sub, i) => {
        if (!subjectAgg.has(sub.id)) subjectAgg.set(sub.id, { id: sub.id, name: sub.name, pcts: [], passed: 0, graded: 0, missing: 0, absent: 0 });
        const a = subjectAgg.get(sub.id);
        for (const s of c.students) {
          const x = s.subjects[i];
          if (x.state === 'scored') {
            a.pcts.push(x.percentage);
            if (x.isPass != null) {
              a.graded++;
              if (x.isPass) a.passed++;
            }
          } else if (x.state === 'missing') a.missing++;
          else if (x.state === 'absent') a.absent++;
        }
      });
    }
  }
  const gradeCounts = new Map();
  for (const r of complete) if (r.grade) gradeCounts.set(r.grade, (gradeCounts.get(r.grade) ?? 0) + 1);
  const scale = [...new Map([...byPhase.values()].flat().map((b) => [b.grade, b])).values()].sort((a, b) => b.minScore - a.minScore);

  const studentOut = (s) => (s ? { id: s.student.id, name: s.student.name, className: s.className, average: s.average } : null);
  return {
    year: { id: year.id, name: year.name },
    canManage: scope.canManage,
    hasScale: byPhase.size > 0,
    provisional: examResults.some((r) => r.exam.resultsStatus !== 'published'),
    stats: {
      studentsWithResults: withResults.size,
      examsConducted: examResults.length,
      average: mean(complete.map((r) => r.average)),
      highest: studentOut(ranked[0]),
      lowest: studentOut(ranked.length > 1 ? ranked[ranked.length - 1] : null),
      passRate: graded.length ? round2((graded.filter((r) => r.isPass).length / graded.length) * 100) : null,
      incomplete: incomplete.size,
    },
    subjects: [...subjectAgg.values()]
      .map((a) => ({ id: a.id, name: a.name, average: mean(a.pcts), highest: a.pcts.length ? Math.max(...a.pcts) : null, lowest: a.pcts.length ? Math.min(...a.pcts) : null, sat: a.pcts.length, missing: a.missing, absent: a.absent, passRate: a.graded ? round2((a.passed / a.graded) * 100) : null }))
      .sort((a, b) => (b.average ?? -1) - (a.average ?? -1)),
    classes: examResults.flatMap((r) => r.classes.map((c) => ({ id: `${r.exam.id}-${c.classId}`, examId: r.exam.id, exam: r.exam.name, resultsStatus: r.exam.resultsStatus, classId: c.classId, className: c.className, ...c.summary }))),
    grades: scale.map((b) => ({ grade: b.grade, remark: b.remark, isPass: b.isPass, count: gradeCounts.get(b.grade) ?? 0 })),
    top: ranked.slice(0, 5).map(studentOut),
    bottom: ranked.length > 5 ? ranked.slice(-5).reverse().map(studentOut) : [],
    exams: examResults.map((r) => ({ ...examOut(r.exam), average: mean(r.classes.flatMap((c) => c.students.filter((s) => s.complete).map((s) => s.average))), marksEntered: r.classes.reduce((n, c) => n + c.summary.marksEntered, 0), marksExpected: r.classes.reduce((n, c) => n + c.summary.marksExpected, 0) })),
  };
}

// ---------------------------------------------------------------------------
// Trends (published results only)
// ---------------------------------------------------------------------------

export async function getTrends(req, q) {
  const { db } = req;
  const scope = await getScope(req);
  let classIds = null;
  let studentId = null;
  if (q.scope === 'student') {
    if (!q.studentId) throw validation('studentId', 'Choose a student');
    await assertCanSeeStudent(req, q.studentId, scope);
    studentId = q.studentId;
    classIds = (await db.enrollment.findMany({ where: { studentId }, select: { classId: true } })).map((e) => e.classId);
  } else if (q.scope === 'class' || (q.scope === 'subject' && q.classId)) {
    if (!q.classId) throw validation('classId', 'Choose a class');
    if (!canSeeClass(scope, q.classId)) throw forbidden('You can only open the classes you teach');
    classIds = [q.classId];
  } else {
    if (!q.levelId) throw validation('levelId', 'Choose a grade');
    const classes = await db.schoolClass.findMany({ where: { AND: [{ levelId: q.levelId }, classScope(scope)] }, select: { id: true } });
    classIds = classes.map((c) => c.id);
  }
  if (q.scope === 'subject' && !q.subjectId) throw validation('subjectId', 'Choose a subject');

  const exams = await db.exam.findMany({
    where: { resultsStatus: 'published', classes: { some: { classId: { in: classIds } } }, ...(q.examType ? { type: q.examType } : {}) },
    orderBy: { startDate: 'asc' },
    take: 24,
    select: EXAM_RESULTS_SELECT,
  });
  const [data, byPhase] = await Promise.all([loadResultsData(db, exams, { classIds, subjectId: q.scope === 'subject' ? q.subjectId : null }), loadBands(db)]);

  const points = [];
  const subjectSeries = new Map();
  for (const exam of exams) {
    const { classes } = computeExam(exam, data, byPhase);
    let rows = classes.flatMap((c) => c.students.map((s) => ({ ...s, subjectsMeta: c.subjects })));
    if (studentId) rows = rows.filter((r) => r.student.id === studentId);
    if (!rows.length) continue;
    const subjects = new Map();
    for (const r of rows) {
      r.subjects.forEach((x, i) => {
        if (x.state !== 'scored') return;
        const meta = r.subjectsMeta[i];
        if (!subjects.has(meta.id)) subjects.set(meta.id, { id: meta.id, name: meta.name, pcts: [] });
        subjects.get(meta.id).pcts.push(x.percentage);
      });
    }
    const complete = rows.filter((r) => r.complete);
    const average = q.scope === 'subject' ? mean([...subjects.values()].flatMap((s) => s.pcts)) : studentId ? rows[0].average : mean(complete.map((r) => r.average));
    if (average == null) continue;
    const self = studentId ? rows[0] : null;
    points.push({
      examId: exam.id,
      exam: exam.name,
      type: exam.type,
      typeLabel: EXAM_TYPE_LABELS[exam.type],
      date: iso(exam.startDate),
      term: exam.term.name,
      year: exam.term.academicYear.name,
      average,
      position: self?.position ?? null,
      positionOf: self?.positionOf ?? null,
      students: rows.length,
    });
    for (const s of subjects.values()) {
      if (!subjectSeries.has(s.id)) subjectSeries.set(s.id, { id: s.id, name: s.name, points: [] });
      subjectSeries.get(s.id).points.push({ examId: exam.id, average: mean(s.pcts) });
    }
  }
  const subjects = [...subjectSeries.values()].map((s) => {
    const avg = mean(s.points.map((p) => p.average));
    const last = s.points[s.points.length - 1]?.average ?? null;
    const prev = s.points.length > 1 ? s.points[s.points.length - 2].average : null;
    return { ...s, average: avg, latest: last, change: last != null && prev != null ? round2(last - prev) : null };
  });
  const ordered = [...subjects].filter((s) => s.average != null).sort((a, b) => b.average - a.average);
  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  return {
    scope: q.scope,
    points,
    subjects: ordered,
    strong: ordered.slice(0, 3),
    support: ordered.length > 3 ? ordered.slice(-3).reverse() : [],
    change: last && prev ? round2(last.average - prev.average) : null,
    mixedTypes: new Set(points.map((p) => p.type)).size > 1,
  };
}

// ---------------------------------------------------------------------------
// Student results
// ---------------------------------------------------------------------------

/** Staff in scope, a guardian of the student, or the student themselves; others get 404. */
async function assertCanSeeStudent(req, studentId, scope = null) {
  const { db, user } = req;
  const student = await db.student.findFirst({ where: { id: studentId }, select: { id: true, userId: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, archivedAt: true } });
  if (!student) throw notFound('Student not found');
  if (user.role === ROLES.ADMIN) return { student, family: false };
  if (user.role === ROLES.STUDENT && student.userId === user.id) return { student, family: true };
  if (user.role === ROLES.TEACHER) {
    const s = scope ?? (await getScope(req));
    if (s.staffId && (await db.enrollment.count({ where: { studentId, class: classScope(s) } }))) return { student, family: false };
  }
  if (await db.studentGuardian.count({ where: { studentId, guardian: { userId: user.id } } })) return { student, family: true };
  throw notFound('Student not found');
}

async function studentResults(req, student, family, q) {
  const { db } = req;
  const enrollments = await db.enrollment.findMany({ where: { studentId: student.id }, select: { classId: true, academicYearId: true, class: { select: { name: true } }, academicYear: { select: { name: true } } } });
  const classIds = enrollments.map((e) => e.classId);
  if (!classIds.length) return { exams: [] };
  const exams = await db.exam.findMany({
    where: {
      classes: { some: { classId: { in: classIds } } },
      status: { not: 'cancelled' },
      ...(family ? { resultsStatus: 'published' } : { resultsStatus: { not: 'draft' } }),
      ...(q.academicYearId ? { term: { academicYearId: q.academicYearId } } : {}),
      ...(q.termId ? { termId: q.termId } : {}),
      ...(q.examId ? { id: q.examId } : {}),
    },
    orderBy: { startDate: 'desc' },
    take: 40,
    select: EXAM_RESULTS_SELECT,
  });
  const [data, byPhase] = await Promise.all([loadResultsData(db, exams, { classIds }), loadBands(db)]);
  const out = [];
  for (const exam of exams) {
    const { classes } = computeExam(exam, data, byPhase);
    for (const c of classes) {
      const row = c.students.find((s) => s.student.id === student.id);
      if (!row) continue;
      out.push({
        ...examOut(exam),
        provisional: exam.resultsStatus !== 'published',
        className: c.className,
        average: row.average,
        grade: row.grade,
        remark: row.remark,
        isPass: row.isPass,
        complete: row.complete,
        missing: row.missing,
        position: row.position,
        positionOf: row.positionOf,
        classSize: c.students.length,
        classAverage: c.summary.average,
        subjects: c.subjects.map((sub, i) => ({ id: sub.id, name: sub.name, code: sub.code, ...row.subjects[i], classAverage: sub.average })),
      });
    }
  }
  return { exams: out };
}

export async function getStudentResults(req, studentId, q) {
  const { student, family } = await assertCanSeeStudent(req, studentId);
  const res = await studentResults(req, student, family, q);
  return { student: { id: student.id, name: studentFullName(student), admissionNumber: student.admissionNumber, archived: Boolean(student.archivedAt) }, family, ...res };
}

/** Parents: their children; students: themselves. Published results only. */
export async function getMine(req) {
  const { db, user } = req;
  const [guardian, self] = await Promise.all([
    db.guardian.findFirst({ where: { userId: user.id }, select: { students: { select: { studentId: true } } } }),
    user.role === ROLES.STUDENT ? db.student.findFirst({ where: { userId: user.id }, select: { id: true } }) : null,
  ]);
  const ids = [...new Set([...(self ? [self.id] : []), ...(guardian?.students.map((s) => s.studentId) ?? [])])];
  const students = ids.length ? await db.student.findMany({ where: { id: { in: ids }, archivedAt: null }, select: { id: true, userId: true, firstName: true, middleName: true, lastName: true, admissionNumber: true } }) : [];
  const children = [];
  for (const s of students) {
    const res = await studentResults(req, s, true, {});
    children.push({ student: { id: s.id, name: studentFullName(s), admissionNumber: s.admissionNumber, isSelf: s.id === self?.id }, ...res });
  }
  return { isStudent: Boolean(self), children };
}

// ---------------------------------------------------------------------------
// Grading scales
// ---------------------------------------------------------------------------

export async function getGrading(req) {
  const { db } = req;
  const [byPhase, settings] = await Promise.all([loadBands(db), db.schoolSettings.findFirst({ select: { phases: true } })]);
  const phases = settings?.phases ?? [];
  const scales = [null, ...phases].map((phase) => ({
    phase,
    label: phase ? `${SCHOOL_PHASE_LABELS[phase] ?? phase} only` : 'Whole school',
    bands: (byPhase.get(phase ?? 'all') ?? []).map((b) => ({ grade: b.grade, minScore: b.minScore, maxScore: b.maxScore, points: b.points, remark: b.remark, isPass: b.isPass })),
  }));
  return { scales, canManage: req.user.role === ROLES.ADMIN };
}

/** Replaces one section's scale, then regrades marks of exams whose results aren't published yet. */
export async function saveGrading(req, { phase, bands }) {
  const { db, user } = req;
  await db.$transaction([
    db.gradeBand.deleteMany({ where: { phase } }),
    ...(bands.length ? [db.gradeBand.createMany({ data: bands.map((b) => ({ phase, grade: b.grade.toUpperCase(), minScore: b.minScore, maxScore: b.maxScore, points: b.points, remark: b.remark, isPass: b.isPass })) })] : []),
    log(db, user, 'results.grading_saved', 'grading_scale', phase ?? 'all', `${bands.length ? 'Saved' : 'Removed'} the ${phase ? `${SCHOOL_PHASE_LABELS[phase] ?? phase} ` : 'school-wide '}grading scale${bands.length ? ` (${bands.map((b) => b.grade.toUpperCase()).join(', ')})` : ''}`),
  ]);
  const regraded = await regrade(db);
  return { ...(await getGrading(req)), regraded };
}

async function regrade(db) {
  const byPhase = await loadBands(db);
  const marks = await db.mark.findMany({
    where: { score: { not: null }, paper: { exam: { resultsStatus: { not: 'published' } } } },
    select: { id: true, score: true, grade: true, paper: { select: { maxMark: true, level: { select: { phase: true } } } } },
  });
  const groups = new Map();
  for (const m of marks) {
    const g = gradeFor(percentOf(Number(m.score), m.paper.maxMark), bandsFor(byPhase, m.paper.level.phase))?.grade ?? null;
    if (g === (m.grade ?? null)) continue;
    const key = g ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m.id);
  }
  if (groups.size) await db.$transaction([...groups.entries()].map(([g, ids]) => db.mark.updateMany({ where: { id: { in: ids } }, data: { grade: g || null } })));
  return [...groups.values()].reduce((n, ids) => n + ids.length, 0);
}

// ---------------------------------------------------------------------------
// Results-only assessments (an exam + papers, open for marks at once)
// ---------------------------------------------------------------------------

export async function createAssessment(req, data) {
  const { db, user } = req;
  const term = await db.term.findFirst({ where: { id: data.termId }, include: { academicYear: true } });
  if (!term) throw validation('termId', 'Choose a term from the list');
  if (term.academicYear.archivedAt) throw conflict('YEAR_ARCHIVED', `${term.academicYear.name} is archived.`);
  const end = data.endDate ?? data.date;
  if (data.date < iso(term.academicYear.startDate) || end > iso(term.academicYear.endDate)) throw validation('date', `Choose a date within ${term.academicYear.name}`);
  const [classes, subjects] = await Promise.all([
    db.schoolClass.findMany({ where: { id: { in: data.classIds }, academicYearId: term.academicYearId, archivedAt: null }, select: { id: true, name: true, levelId: true, level: { select: { phase: true, name: true } } } }),
    db.subject.findMany({ where: { id: { in: data.subjects.map((s) => s.subjectId) } } }),
  ]);
  if (classes.length !== new Set(data.classIds).size) throw validation('classIds', `Choose open classes of ${term.academicYear.name}`);
  const levels = new Map();
  for (const c of classes) {
    if (!levels.has(c.levelId)) levels.set(c.levelId, { phase: c.level.phase, name: c.level.name, classIds: [] });
    levels.get(c.levelId).classIds.push(c.id);
  }
  const papers = [];
  for (const s of data.subjects) {
    const subject = subjects.find((x) => x.id === s.subjectId);
    if (!subject || !subject.isActive) throw validation('subjects', 'Choose active subjects');
    const fits = [...levels.entries()].filter(([, l]) => !subject.phase || subject.phase === l.phase);
    if (!fits.length) throw validation('subjects', `${subject.name} isn't taught in the chosen classes`);
    for (const [levelId, l] of fits) papers.push({ subjectId: subject.id, levelId, maxMark: s.maxMark, classIds: l.classIds });
  }
  // One batch: ids are made here so the papers' classes can be written with createMany.
  const examId = newId();
  const rows = papers.map((p) => ({ ...p, id: newId() }));
  try {
    await db.$transaction([
      db.exam.create({
        data: {
          id: examId,
          termId: term.id,
          name: data.name,
          type: data.type,
          startDate: day(data.date),
          endDate: day(end),
          createdById: user.id,
          resultsStatus: 'open',
          classes: { createMany: { data: classes.map((c) => ({ classId: c.id })) } },
        },
      }),
      db.examPaper.createMany({ data: rows.map((p) => ({ id: p.id, examId, subjectId: p.subjectId, levelId: p.levelId, maxMark: p.maxMark, status: 'approved', createdById: user.id })) }),
      db.examPaperClass.createMany({ data: rows.flatMap((p) => p.classIds.map((classId) => ({ paperId: p.id, classId }))) }),
      log(db, user, 'results.assessment_created', 'exam', examId, `Created assessment ${data.name} with ${rows.length} paper${rows.length === 1 ? '' : 's'}, open for marks`),
    ]);
    return { examId, papers: rows.length };
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('ALREADY_EXISTS', `${term.name} already has an examination called ${data.name}.`, { fields: ['name'] });
    throw err;
  }
}
