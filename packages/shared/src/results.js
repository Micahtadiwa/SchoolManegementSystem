// Results and report cards: who may do what, the results workflow, grading,
// ranking and percentage maths shared by the API and the web app, and the zod
// schemas for every request. The API is the authority: it grades and ranks.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { SCHOOL_PHASES } from './tenancy.js';
import { blankToNull, idField, isoDate, optionalText, requiredText } from './fields.js';
import { EXAM_TYPES } from './exams.js';

const { ADMIN, TEACHER } = ROLES;

/** Results dashboard, marks sheets, analysis: admins (all classes) and teachers (their classes). */
export const RESULTS_VIEW_ROLES = Object.freeze([ADMIN, TEACHER]);
/** Grading scale, opening / finalising / publishing / reopening results, quick assessments. */
export const RESULTS_MANAGE_ROLES = Object.freeze([ADMIN]);
export const REPORT_CARD_VIEW_ROLES = Object.freeze([ADMIN, TEACHER]);
export const REPORT_CARD_MANAGE_ROLES = Object.freeze([ADMIN]);

/** Postgres enum ExamResultsStatus. Marks are entered only while open. */
export const RESULTS_STATUSES = Object.freeze(['draft', 'open', 'completed', 'published']);
export const RESULTS_STATUS_LABELS = Object.freeze({ draft: 'Draft', open: 'Open for marks', completed: 'Completed', published: 'Published' });
export const RESULTS_STATUS_TONES = Object.freeze({ draft: 'neutral', open: 'primary', completed: 'accent', published: 'success' });
/** Workflow actions: draft → open → completed → published; reopen goes back to open. */
export const RESULTS_ACTIONS = Object.freeze(['open', 'complete', 'publish', 'reopen']);

/** A student's mark on a paper. "missing" = nothing entered yet (no row), never a zero. */
export const MARK_STATES = Object.freeze(['scored', 'absent', 'exempt', 'missing']);
export const MARK_STATE_LABELS = Object.freeze({ scored: 'Marked', absent: 'Absent', exempt: 'Exempt', missing: 'Not entered' });

export const round2 = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n * 100) / 100);
export const round1 = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n * 10) / 10);
/** Score as a percentage of the maximum (2 decimals). */
export const percentOf = (score, max) => (score == null || !max ? null : round2((Number(score) / max) * 100));
export const mean = (list) => {
  const xs = list.filter((x) => x != null);
  return xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
};

/**
 * The band a percentage falls in: the band with the highest minScore not above it
 * (so 79.5 is a B when A starts at 80). bands: [{ grade, minScore, maxScore, remark, isPass, points }].
 */
export function gradeFor(percentage, bands) {
  if (percentage == null || !bands?.length) return null;
  const sorted = [...bands].sort((a, b) => b.minScore - a.minScore);
  return sorted.find((b) => percentage >= b.minScore) ?? sorted[sorted.length - 1];
}

/**
 * Competition ranking ("1, 2, 2, 4"): equal values share a position; ties are
 * never broken by name or number. items: objects; value(item) → number or null
 * (null = not ranked). Returns Map(item → position).
 */
export function competitionRank(items, value) {
  const ranked = items.filter((i) => value(i) != null).sort((a, b) => value(b) - value(a));
  const out = new Map();
  ranked.forEach((item, i) => {
    const prev = ranked[i - 1];
    out.set(item, prev && value(prev) === value(item) ? out.get(prev) : i + 1);
  });
  return out;
}

/** "1st", "2nd", "23rd" */
export function ordinal(n) {
  if (n == null) return '—';
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const optionalId = z.preprocess(blankToNull, idField.nullable()).optional().default(null);

export const marksQuerySchema = z.object({ paperId: idField, classId: idField });

const markEntry = z
  .object({
    studentId: idField,
    /** scored | absent | exempt | missing (missing removes the mark). */
    state: z.enum(MARK_STATES, { error: 'Choose a status' }),
    score: z.preprocess((v) => (v === '' || v == null ? null : v), z.coerce.number({ error: 'Enter a number' }).min(0, 'Marks can’t be negative').max(1000).nullable()).optional().default(null),
    comment: optionalText(255),
  })
  .superRefine((v, ctx) => {
    if (v.state === 'scored' && v.score == null) ctx.addIssue({ code: 'custom', path: ['score'], message: 'Enter the marks, or choose Absent / Exempt' });
    if (v.state !== 'scored' && v.score != null) ctx.addIssue({ code: 'custom', path: ['score'], message: 'Leave the marks empty for absent or exempt students' });
    if (v.score != null && Math.round(v.score * 100) !== v.score * 100) ctx.addIssue({ code: 'custom', path: ['score'], message: 'Use at most 2 decimal places' });
  });

/** PUT /results/marks: only the students sent change. The API checks scores against the paper's maximum. */
export const marksSaveSchema = z
  .object({ paperId: idField, classId: idField, entries: z.array(markEntry).min(1, 'Nothing to save').max(300) })
  .superRefine((v, ctx) => {
    const seen = new Set();
    v.entries.forEach((e, i) => {
      if (seen.has(e.studentId)) ctx.addIssue({ code: 'custom', path: ['entries', i, 'studentId'], message: 'This student is listed twice' });
      seen.add(e.studentId);
    });
  });

export const resultsActionSchema = z
  .object({
    action: z.enum(RESULTS_ACTIONS),
    reason: optionalText(500),
    /** Publishing with marks still missing must be confirmed. */
    acknowledgeIncomplete: z.boolean().optional().default(false),
    notify: z.boolean().optional().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.action === 'reopen' && !v.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Say why the results are being reopened' });
  });

const band = z.object({
  grade: requiredText('Grade', 5),
  minScore: z.coerce.number({ error: 'Enter a number' }).int('Whole numbers only').min(0).max(100),
  maxScore: z.coerce.number({ error: 'Enter a number' }).int('Whole numbers only').min(0).max(100),
  points: z.preprocess(blankToNull, z.coerce.number().int().min(0).max(100).nullable()).optional().default(null),
  remark: optionalText(100),
  isPass: z.boolean().optional().default(true),
});

/** PUT /results/grading: the whole scale for one section (null = all sections without their own scale). */
export const gradingScaleSchema = z
  .object({
    phase: z.preprocess(blankToNull, z.enum(SCHOOL_PHASES).nullable()).optional().default(null),
    bands: z.array(band).max(20),
  })
  .superRefine((v, ctx) => {
    if (!v.bands.length) return;
    const grades = new Set();
    v.bands.forEach((b, i) => {
      const g = b.grade.toUpperCase();
      if (grades.has(g)) ctx.addIssue({ code: 'custom', path: ['bands', i, 'grade'], message: 'Each grade once' });
      grades.add(g);
      if (b.minScore > b.maxScore) ctx.addIssue({ code: 'custom', path: ['bands', i, 'maxScore'], message: 'Must be at least the minimum' });
    });
    const sorted = v.bands.map((b, i) => ({ ...b, i })).sort((a, b) => a.minScore - b.minScore);
    if (sorted[0].minScore !== 0) ctx.addIssue({ code: 'custom', path: ['bands', sorted[0].i, 'minScore'], message: 'The lowest band must start at 0' });
    if (sorted[sorted.length - 1].maxScore !== 100) ctx.addIssue({ code: 'custom', path: ['bands', sorted[sorted.length - 1].i, 'maxScore'], message: 'The highest band must end at 100' });
    for (let k = 1; k < sorted.length; k++) {
      if (sorted[k].minScore !== sorted[k - 1].maxScore + 1) {
        ctx.addIssue({ code: 'custom', path: ['bands', sorted[k].i, 'minScore'], message: `Must be ${sorted[k - 1].maxScore + 1} (no gaps or overlaps)` });
      }
    }
  });

/** Results-only assessment (a test without a timetable): an exam + one paper per subject and grade. */
export const assessmentSchema = z.object({
  name: requiredText('Name', 100),
  type: z.enum(EXAM_TYPES, { error: 'Choose a type' }),
  termId: z.string({ error: 'Choose a term' }).trim().min(1, 'Choose a term').max(30),
  date: isoDate('Date'),
  endDate: z.preprocess(blankToNull, isoDate('End date').nullable()).optional().default(null),
  classIds: z.array(idField).min(1, 'Choose at least one class').max(200),
  subjects: z
    .array(z.object({ subjectId: idField, maxMark: z.coerce.number({ error: 'Enter the maximum marks' }).int().min(1, 'At least 1').max(1000, 'At most 1000') }))
    .min(1, 'Choose at least one subject')
    .max(40),
}).superRefine((v, ctx) => {
  if (v.endDate && v.endDate < v.date) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'The end date must be on or after the date' });
});

export const resultsFilterSchema = z.object({
  academicYearId: optionalId,
  termId: optionalId,
  examId: optionalId,
  classId: optionalId,
  subjectId: optionalId,
});

export const resultsTrendSchema = z.object({
  scope: z.enum(['class', 'level', 'student', 'subject']).optional().default('class'),
  classId: optionalId,
  levelId: z.preprocess(blankToNull, z.coerce.number().int().min(1).nullable()).optional().default(null),
  studentId: optionalId,
  subjectId: optionalId,
  examType: z.preprocess(blankToNull, z.enum(EXAM_TYPES).nullable()).optional().default(null),
});

export const studentResultsQuerySchema = z.object({ academicYearId: optionalId, termId: optionalId, examId: optionalId });

export const reportCardGenerateSchema = z.object({ examId: idField, classId: idField });
export const reportCardCommentsSchema = z.object({
  classTeacherComment: optionalText(1000),
  headComment: optionalText(1000),
});
export const reportCardPublishSchema = z.object({
  cardIds: z.array(idField).min(1, 'Choose at least one report card').max(500),
  acknowledgeIncomplete: z.boolean().optional().default(false),
  notify: z.boolean().optional().default(true),
});
export const reportCardListSchema = z.object({ termId: idField, classId: idField });
