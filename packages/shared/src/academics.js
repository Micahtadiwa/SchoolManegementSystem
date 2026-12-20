// Classes & Subjects module: permissions, values and validation shared by the
// API, the web app and (later) the React Native app. Academic years and
// terms, per-school grade settings, classes, subject offerings, teacher
// allocations and end-of-year promotion.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { blankToNull, idField, isoDate, optionalText, requiredText } from './fields.js';
import { academicYearField } from './students.js';

const { ADMIN, TEACHER } = ROLES;

// ---------------------------------------------------------------------------
// Permissions (the API enforces them; the web app only hides what can't be used)
// ---------------------------------------------------------------------------

/** May open the module (teachers read-only). */
export const ACADEMIC_VIEW_ROLES = Object.freeze([ADMIN, TEACHER]);
/** May create and change years, grades, classes, subjects, allocations and promote students. */
export const ACADEMIC_MANAGE_ROLES = Object.freeze([ADMIN]);
export const canManageAcademics = (role) => ACADEMIC_MANAGE_ROLES.includes(role);

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

export const CLASS_CAPACITY_MAX = 500;
export const DEFAULT_CLASS_CAPACITY = 40;
/** A class at or above this share of its capacity is "nearly full". */
export const NEAR_CAPACITY_RATIO = 0.9;
/** More class-subject allocations than this flags a teacher's workload. */
export const HEAVY_WORKLOAD_LESSONS = 12;
export const TERM_NUMBERS = Object.freeze([1, 2, 3]);

export const PROMOTION_OUTCOMES = Object.freeze(['promoted', 'repeated', 'graduated', 'transferred', 'withdrawn']);
export const PROMOTION_OUTCOME_LABELS = Object.freeze({
  promoted: 'Promoted',
  repeated: 'Repeating',
  graduated: 'Graduated / completed',
  transferred: 'Transferred out',
  withdrawn: 'Withdrawn',
});
/** Outcomes that place the student in a class of the next year. */
export const PROMOTION_STAYING = Object.freeze(['promoted', 'repeated']);
/** Outcomes that archive the student (they leave the school); value = student status. */
export const PROMOTION_LEAVING = Object.freeze({ graduated: 'graduated', transferred: 'transferred', withdrawn: 'withdrawn' });

/** Enrolled / capacity -> 'none' (no capacity set), 'ok', 'near' or 'full'. */
export function capacityState(enrolled, capacity) {
  if (!capacity) return 'none';
  if (enrolled >= capacity) return 'full';
  return enrolled / capacity >= NEAR_CAPACITY_RATIO ? 'near' : 'ok';
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const termSchema = z.object({
  number: z.coerce.number().int().refine((n) => TERM_NUMBERS.includes(n), 'Term must be 1, 2 or 3'),
  name: requiredText('Term name', 50),
  startDate: isoDate('Start date'),
  endDate: isoDate('End date'),
});

/**
 * POST / PUT /academics/years. Terms (up to 3) must fall inside the year, in
 * order and without overlapping. `currentTerm` marks the term in progress.
 */
export const academicYearSchema = z
  .object({
    name: academicYearField,
    startDate: isoDate('Start date'),
    endDate: isoDate('End date'),
    terms: z.array(termSchema).max(3, 'At most 3 terms').default([]),
    currentTerm: z.preprocess(blankToNull, z.coerce.number().int().min(1).max(3).nullable()).optional().default(null),
  })
  .superRefine((y, ctx) => {
    if (y.endDate <= y.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'The year must end after it starts' });
    const sorted = [...y.terms].sort((a, b) => a.number - b.number);
    const seen = new Set();
    sorted.forEach((t) => {
      const i = y.terms.indexOf(t);
      if (seen.has(t.number)) ctx.addIssue({ code: 'custom', path: ['terms', i, 'number'], message: 'Each term number once' });
      seen.add(t.number);
      if (t.endDate <= t.startDate) ctx.addIssue({ code: 'custom', path: ['terms', i, 'endDate'], message: 'The term must end after it starts' });
      if (t.startDate < y.startDate || t.endDate > y.endDate) ctx.addIssue({ code: 'custom', path: ['terms', i, 'startDate'], message: 'The term must be inside the academic year' });
    });
    for (let k = 1; k < sorted.length; k += 1) {
      if (sorted[k].startDate <= sorted[k - 1].endDate) {
        ctx.addIssue({ code: 'custom', path: ['terms', y.terms.indexOf(sorted[k]), 'startDate'], message: `Term ${sorted[k].number} must start after term ${sorted[k - 1].number} ends` });
      }
    }
    if (y.currentTerm && !seen.has(y.currentTerm)) ctx.addIssue({ code: 'custom', path: ['currentTerm'], message: 'Add that term first' });
  });

/** POST /academics/years/:id/copy: set a new year up from an earlier one. */
export const copyYearSchema = z.object({
  fromYearId: idField,
  classes: z.boolean().default(true),
  offerings: z.boolean().default(true),
  classTeachers: z.boolean().default(false),
});

/** PUT /academics/levels/:levelId: the school's settings for one grade/form. */
export const schoolLevelSchema = z.object({
  isActive: z.boolean(),
  description: optionalText(300),
  /** Students finish school at this grade (no promotion beyond it). */
  graduates: z.boolean().default(false),
  /** Promote into this level instead of the next by order; null = next by order. */
  promotesToId: z.preprocess(blankToNull, z.coerce.number().int().min(1).nullable()).optional().default(null),
});

const streamField = z
  .preprocess(blankToNull, z.string().trim().max(30, 'Stream must be at most 30 characters').nullable())
  .transform((v) => (v && v.length <= 2 ? v.toUpperCase() : v));
const capacityField = z.coerce
  .number({ error: 'Enter the maximum number of students' })
  .int('Use a whole number')
  .min(1, 'Capacity must be at least 1')
  .max(CLASS_CAPACITY_MAX, `Capacity can be at most ${CLASS_CAPACITY_MAX}`);
const optionalId = z.preprocess(blankToNull, idField.nullable()).optional().default(null);

/** POST /academics/classes. Leave `name` empty to build it from the grade and stream ("Form 1A"). */
export const classSchema = z.object({
  academicYearId: idField,
  levelId: z.coerce.number({ error: 'Choose a grade or form' }).int().min(1, 'Choose a grade or form'),
  stream: streamField.optional().default(null),
  name: optionalText(60),
  capacity: capacityField,
  room: optionalText(50),
  classTeacherId: optionalId,
});

/** PUT /academics/classes/:id. The year never changes; the grade only while the class is empty. */
export const classUpdateSchema = classSchema.omit({ academicYearId: true });

/** GET /academics/classes */
export const classListQuerySchema = z.object({
  academicYearId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  levelId: z.preprocess(blankToNull, z.coerce.number().int().min(1).nullable()).optional().default(null),
  status: z.enum(['active', 'archived', 'all']).catch('active').default('active'),
  q: z.preprocess(blankToNull, z.string().trim().max(60).nullable()).optional().default(null),
  /** 'true' = only classes with no class teacher. */
  noTeacher: z.enum(['true', 'false']).catch('false').default('false'),
});

/** GET /academics/classes/:id/students */
export const classStudentsQuerySchema = z.object({
  q: z.preprocess(blankToNull, z.string().trim().max(100).nullable()).optional().default(null),
  gender: z.preprocess(blankToNull, z.enum(['male', 'female']).nullable()).optional().default(null),
  status: z.preprocess(blankToNull, z.string().trim().max(20).nullable()).optional().default(null),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  /** Up to 500 so a whole class can be exported at once. */
  pageSize: z.coerce.number().int().min(1).max(500).default(25),
});

/** PUT /academics/classes/:id/class-teacher */
export const setClassTeacherSchema = z.object({
  staffId: optionalId,
  /** Needed to take over from another class teacher. */
  replace: z.boolean().default(false),
});

/** PUT /academics/classes/:id/subjects/:subjectId: the subject's teacher in this class (null = none). */
export const classSubjectTeacherSchema = z.object({
  teacherId: optionalId,
  replace: z.boolean().default(false),
});

/** PUT /subjects/:id/offerings: the grades/forms that take the subject in a year. */
export const subjectOfferingsSchema = z.object({
  academicYearId: idField,
  levels: z
    .array(z.object({ levelId: z.coerce.number().int().min(1), isCompulsory: z.boolean().default(true) }))
    .max(30)
    .refine((l) => new Set(l.map((x) => x.levelId)).size === l.length, 'Each grade once'),
});

/** POST /academics/allocations: one teacher, one or more subjects, in one or more classes. */
export const allocationSchema = z
  .object({
    teacherId: idField,
    classIds: z.array(idField).min(1, 'Choose at least one class').max(30),
    /** May be empty when only the class-teacher duty is given. */
    subjectIds: z.array(idField).max(30).default([]),
    /** Take subjects from their current teacher. */
    replace: z.boolean().default(false),
    /** Teach alongside the current teacher instead (needs Settings → Academic Structure → shared subjects). */
    coTeach: z.boolean().default(false),
    /** Also make the teacher class teacher of the (single) chosen class. */
    classTeacher: z.boolean().default(false),
  })
  .refine((d) => d.subjectIds.length || d.classTeacher, { path: ['subjectIds'], message: 'Choose at least one subject' })
  .refine((d) => !d.classTeacher || d.classIds.length === 1, { path: ['classIds'], message: 'Choose one class to be its class teacher' })
  .refine((d) => !(d.replace && d.coTeach), { path: ['coTeach'], message: 'Choose either take over or teach alongside' });

/** POST /academics/classes/:id/subjects/:subjectId/co-teachers */
export const coTeacherSchema = z.object({ staffId: idField });

/** PUT /academics/teaching-models: several classes' teaching models at once (null = school default). */
export const classTeachingModelsSchema = z.object({
  classes: z
    .array(z.object({ classId: idField, teachingModel: z.enum(['class_teacher', 'subject_teacher', 'hybrid']).nullable() }))
    .min(1)
    .max(300),
});

/** GET /academics/teaching-structure */
export const teachingStructureQuerySchema = z.object({
  academicYearId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
});

/** GET /academics/allocations */
export const allocationQuerySchema = z.object({
  academicYearId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  teacherId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  classId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  subjectId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  levelId: z.preprocess(blankToNull, z.coerce.number().int().min(1).nullable()).optional().default(null),
  q: z.preprocess(blankToNull, z.string().trim().max(100).nullable()).optional().default(null),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

/** GET /academics/promotion */
export const promotionQuerySchema = z.object({ fromYearId: idField, toYearId: idField });

/**
 * POST /academics/promotion. `dryRun: true` checks everything and returns the
 * preview without saving; nothing is promoted until it is sent with false.
 */
export const promotionSchema = z
  .object({
    fromYearId: idField,
    toYearId: idField,
    decisions: z
      .array(
        z.object({
          studentId: idField,
          outcome: z.enum(PROMOTION_OUTCOMES, { error: 'Choose what happens to the student' }),
          toClassId: optionalId,
          note: optionalText(300),
        }),
      )
      .min(1, 'Choose at least one student')
      .max(1500)
      .refine((d) => new Set(d.map((x) => x.studentId)).size === d.length, 'A student is listed twice'),
    dryRun: z.boolean().default(true),
  })
  .refine((p) => p.fromYearId !== p.toYearId, { path: ['toYearId'], message: 'Choose a different year to promote into' });

/** GET /academics/promotion/history */
export const promotionHistoryQuerySchema = z.object({
  fromYearId: z.preprocess(blankToNull, idField.nullable()).optional().default(null),
  outcome: z.preprocess(blankToNull, z.enum(PROMOTION_OUTCOMES).nullable()).optional().default(null),
  q: z.preprocess(blankToNull, z.string().trim().max(100).nullable()).optional().default(null),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

/** Normalises a stream label the way classes store it. */
export const normaliseStream = (s) => streamField.parse(s ?? null);
