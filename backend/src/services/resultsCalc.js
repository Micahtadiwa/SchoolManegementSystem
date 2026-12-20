// Results maths: loads an exam's papers, students and marks and works out
// subject results, overall averages, grades, positions and statistics.
//
// Rules (documented in CLAUDE.md):
// - A mark is scored, absent or exempt; no row = missing (never a zero).
// - A subject's result = its papers' scores ÷ their maximums as a percentage
//   (papers a student is exempt from are left out). It counts only when every
//   paper the student sits is scored; absent / missing make it incomplete.
// - Overall average = mean of the student's complete subject percentages
//   (every subject weighs the same, whatever its maximum marks).
// - Positions use competition ranking (1, 2, 2, 4) within the class: subject
//   positions among students with that subject complete, overall positions
//   among students with every subject complete. Nothing breaks real ties.
// - Grades and pass / fail come from the school's grading scale (GradeBand)
//   for the grade's section, else the school-wide scale.
import { competitionRank, gradeFor, mean, percentOf, round2, studentFullName } from '@smc/shared';

export const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

// ---------------------------------------------------------------------------
// Grading scale
// ---------------------------------------------------------------------------

export async function loadBands(db) {
  const rows = await db.gradeBand.findMany({ orderBy: { minScore: 'desc' } });
  const byPhase = new Map();
  for (const b of rows) {
    const key = b.phase ?? 'all';
    if (!byPhase.has(key)) byPhase.set(key, []);
    byPhase.get(key).push({ id: b.id, grade: b.grade, minScore: b.minScore, maxScore: b.maxScore, points: b.points, remark: b.remark, isPass: b.isPass, phase: b.phase });
  }
  return byPhase;
}
/** The scale for a grade's section, else the school-wide one ([] = no scale yet). */
export const bandsFor = (byPhase, phase) => byPhase.get(phase) ?? byPhase.get('all') ?? [];
export const gradeOut = (band) => (band ? { grade: band.grade, remark: band.remark, isPass: band.isPass, points: band.points } : null);

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

export const EXAM_RESULTS_SELECT = {
  id: true,
  name: true,
  type: true,
  startDate: true,
  endDate: true,
  status: true,
  archivedAt: true,
  resultsStatus: true,
  publishedAt: true,
  term: { select: { id: true, name: true, number: true, startDate: true, endDate: true, academicYear: { select: { id: true, name: true, archivedAt: true, startDate: true } } } },
  classes: { select: { classId: true } },
};

const PAPER_SELECT = {
  id: true,
  examId: true,
  subjectId: true,
  levelId: true,
  paperNumber: true,
  maxMark: true,
  subject: { select: { id: true, name: true, code: true } },
  level: { select: { id: true, name: true, phase: true, sortOrder: true } },
  classes: { select: { classId: true } },
};

/**
 * Everything needed to compute results for some exams (optionally only some
 * classes / one subject): papers, enrolled students of the exams' classes and marks.
 */
export async function loadResultsData(db, exams, { classIds = null, subjectId = null } = {}) {
  if (!exams.length) return { papers: [], enrollments: [], marks: [], classes: [] };
  const examIds = exams.map((e) => e.id);
  const yearIds = [...new Set(exams.map((e) => e.term.academicYear.id))];
  const examClassIds = [...new Set(exams.flatMap((e) => e.classes.map((c) => c.classId)))].filter((c) => !classIds || classIds.includes(c));
  const [papers, enrollments, classes] = await Promise.all([
    db.examPaper.findMany({ where: { examId: { in: examIds }, ...(subjectId ? { subjectId } : {}) }, select: PAPER_SELECT }),
    db.enrollment.findMany({
      where: { classId: { in: examClassIds }, academicYearId: { in: yearIds }, student: { archivedAt: null } },
      select: { classId: true, academicYearId: true, student: { select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, userId: true } } },
    }),
    db.schoolClass.findMany({ where: { id: { in: examClassIds } }, select: { id: true, name: true, levelId: true, academicYearId: true, classTeacherId: true, level: { select: { name: true, phase: true, sortOrder: true } } } }),
  ]);
  const marks = papers.length
    ? await db.mark.findMany({ where: { paperId: { in: papers.map((p) => p.id) } }, select: { id: true, paperId: true, studentId: true, score: true, isAbsent: true, isExempt: true, grade: true, comment: true, updatedAt: true } })
    : [];
  return { papers, enrollments, marks, classes };
}

export function markState(m) {
  if (!m) return 'missing';
  if (m.isExempt) return 'exempt';
  if (m.isAbsent) return 'absent';
  return 'scored';
}

// ---------------------------------------------------------------------------
// Computing
// ---------------------------------------------------------------------------

/**
 * Results of one exam, class by class.
 * @returns {{ classes: Array<{ classId, className, levelName, phase, subjects, students, summary }> }}
 */
export function computeExam(exam, data, byPhase) {
  const marksByKey = new Map(data.marks.map((m) => [`${m.paperId}|${m.studentId}`, m]));
  const papers = data.papers.filter((p) => p.examId === exam.id);
  const classIds = exam.classes.map((c) => c.classId);
  const out = [];
  for (const cls of data.classes.filter((c) => classIds.includes(c.id) && c.academicYearId === exam.term.academicYear.id)) {
    const classPapers = papers.filter((p) => p.classes.some((c) => c.classId === cls.id));
    if (!classPapers.length) continue;
    const bands = bandsFor(byPhase, cls.level.phase);
    const subjectsMap = new Map();
    for (const p of classPapers.sort((a, b) => a.subject.name.localeCompare(b.subject.name) || a.paperNumber - b.paperNumber)) {
      if (!subjectsMap.has(p.subjectId)) subjectsMap.set(p.subjectId, { id: p.subjectId, name: p.subject.name, code: p.subject.code, papers: [] });
      subjectsMap.get(p.subjectId).papers.push({ id: p.id, paperNumber: p.paperNumber, maxMark: p.maxMark });
    }
    const subjects = [...subjectsMap.values()];
    const students = data.enrollments
      .filter((e) => e.classId === cls.id)
      .map((e) => e.student)
      .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));

    const rows = students.map((s) => {
      const subjectResults = subjects.map((sub) => {
        const papersOut = sub.papers.map((p) => {
          const m = marksByKey.get(`${p.id}|${s.id}`);
          const state = markState(m);
          const score = state === 'scored' ? Number(m.score) : null;
          return { paperId: p.id, paperNumber: p.paperNumber, maxMark: p.maxMark, state, score, percentage: percentOf(score, p.maxMark), grade: m?.grade ?? null, comment: m?.comment ?? null };
        });
        const sitting = papersOut.filter((p) => p.state !== 'exempt');
        let state = 'scored';
        if (!sitting.length) state = 'exempt';
        else if (sitting.some((p) => p.state === 'missing')) state = 'missing';
        else if (sitting.some((p) => p.state === 'absent')) state = 'absent';
        const total = state === 'scored' ? sitting.reduce((n, p) => n + p.score, 0) : null;
        const max = sitting.reduce((n, p) => n + p.maxMark, 0);
        const percentage = state === 'scored' ? percentOf(total, max) : null;
        const band = gradeFor(percentage, bands);
        return { subjectId: sub.id, state, score: total == null ? null : round2(total), maxMark: max, percentage, grade: band?.grade ?? null, remark: band?.remark ?? null, isPass: band ? band.isPass : null, papers: papersOut, position: null };
      });
      const counted = subjectResults.filter((r) => r.state === 'scored');
      const incomplete = subjectResults.filter((r) => r.state === 'missing' || r.state === 'absent');
      const average = mean(counted.map((r) => r.percentage));
      const band = gradeFor(average, bands);
      return {
        student: { id: s.id, name: studentFullName(s), admissionNumber: s.admissionNumber, userId: s.userId },
        subjects: subjectResults,
        average,
        grade: band?.grade ?? null,
        remark: band?.remark ?? null,
        isPass: band && average != null ? band.isPass : null,
        complete: counted.length > 0 && incomplete.length === 0,
        hasAny: counted.length > 0,
        missing: incomplete.map((r) => ({ subject: subjectsMap.get(r.subjectId).name, reason: r.state })),
        subjectsCounted: counted.length,
        position: null,
        positionOf: 0,
      };
    });

    // Positions
    subjects.forEach((sub, i) => {
      const ranks = competitionRank(rows, (r) => (r.subjects[i].state === 'scored' ? r.subjects[i].percentage : null));
      const of = ranks.size;
      for (const r of rows) {
        r.subjects[i].position = ranks.get(r) ?? null;
        r.subjects[i].positionOf = of;
      }
    });
    const ranks = competitionRank(rows, (r) => (r.complete ? r.average : null));
    for (const r of rows) {
      r.position = ranks.get(r) ?? null;
      r.positionOf = ranks.size;
    }

    // Subject statistics
    const subjectStats = subjects.map((sub, i) => {
      const res = rows.map((r) => r.subjects[i]);
      const scored = res.filter((x) => x.state === 'scored');
      const pcts = scored.map((x) => x.percentage);
      const passed = scored.filter((x) => x.isPass === true).length;
      const graded = scored.filter((x) => x.isPass != null).length;
      const best = scored.length ? Math.max(...pcts) : null;
      const worst = scored.length ? Math.min(...pcts) : null;
      return {
        id: sub.id,
        name: sub.name,
        code: sub.code,
        papers: sub.papers,
        maxMark: sub.papers.reduce((n, p) => n + p.maxMark, 0),
        average: mean(pcts),
        highest: best,
        lowest: worst,
        sat: scored.length,
        absent: res.filter((x) => x.state === 'absent').length,
        exempt: res.filter((x) => x.state === 'exempt').length,
        missing: res.filter((x) => x.state === 'missing').length,
        passed: graded ? passed : null,
        failed: graded ? graded - passed : null,
        passRate: graded ? round2((passed / graded) * 100) : null,
      };
    });

    const complete = rows.filter((r) => r.complete);
    const graded = complete.filter((r) => r.isPass != null);
    const ranked = complete.filter((r) => r.position != null).sort((a, b) => a.position - b.position);
    out.push({
      classId: cls.id,
      className: cls.name,
      levelId: cls.levelId,
      levelName: cls.level.name,
      phase: cls.level.phase,
      sortOrder: cls.level.sortOrder,
      classTeacherId: cls.classTeacherId,
      hasScale: bands.length > 0,
      subjects: subjectStats,
      students: rows,
      summary: {
        students: rows.length,
        complete: complete.length,
        incomplete: rows.filter((r) => !r.complete).length,
        withResults: rows.filter((r) => r.hasAny).length,
        average: mean(complete.map((r) => r.average)),
        highest: ranked[0] ? { name: ranked[0].student.name, studentId: ranked[0].student.id, average: ranked[0].average } : null,
        lowest: ranked.length ? { name: ranked[ranked.length - 1].student.name, studentId: ranked[ranked.length - 1].student.id, average: ranked[ranked.length - 1].average } : null,
        passed: graded.length ? graded.filter((r) => r.isPass).length : null,
        passRate: graded.length ? round2((graded.filter((r) => r.isPass).length / graded.length) * 100) : null,
        marksEntered: data.marks.filter((m) => classPapers.some((p) => p.id === m.paperId) && rows.some((r) => r.student.id === m.studentId)).length,
        marksExpected: classPapers.length * rows.length,
      },
    });
  }
  out.sort((a, b) => a.sortOrder - b.sortOrder || a.className.localeCompare(b.className));
  return { classes: out };
}
