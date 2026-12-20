// Examinations: types, statuses, who may do what, time maths shared by the
// API's conflict checks and the web app, and the zod schemas for every request.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { blankToNull, idField, isoDate, optionalText, requiredText } from './fields.js';
import { dataUrlBytes } from './schemas.js';
import { STUDENT_DOCUMENT_MAX_BYTES } from './students.js';

const { ADMIN, TEACHER, PARENT, STUDENT } = ROLES;

/** Exams, papers (without confidential parts), timetable, venues: admins and teachers. */
export const EXAM_VIEW_ROLES = Object.freeze([ADMIN, TEACHER]);
/** Create, schedule, approve and publish: admins. Teachers prepare their own subjects' papers. */
export const EXAM_MANAGE_ROLES = Object.freeze([ADMIN]);
/** Published timetables of their own children / themselves. */
export const EXAM_FAMILY_ROLES = Object.freeze([PARENT, STUDENT]);
export const canManageExams = (role) => EXAM_MANAGE_ROLES.includes(role);

export const EXAM_TYPES = Object.freeze(['weekly_test', 'monthly_test', 'topic_test', 'midterm', 'end_of_term', 'mock', 'final']);
export const EXAM_TYPE_LABELS = Object.freeze({
  weekly_test: 'Weekly test',
  monthly_test: 'Monthly test',
  topic_test: 'End-of-topic test',
  midterm: 'Mid-term examination',
  end_of_term: 'End-of-term examination',
  mock: 'Mock examination',
  final: 'Final examination',
});

/** Postgres enum ExamStatus: where the timetable stands. */
export const EXAM_STATUSES = Object.freeze(['draft', 'pending_approval', 'published', 'updated', 'cancelled']);
export const EXAM_STATUS_LABELS = Object.freeze({ draft: 'Draft', pending_approval: 'Pending approval', published: 'Published', updated: 'Updated', cancelled: 'Cancelled' });
export const EXAM_STATUS_TONES = Object.freeze({ draft: 'neutral', pending_approval: 'accent', published: 'success', updated: 'primary', cancelled: 'error' });
export const EXAM_PUBLISHED = Object.freeze(['published', 'updated']);

export const PAPER_STATUSES = Object.freeze(['draft', 'ready', 'approved', 'archived']);
export const PAPER_STATUS_LABELS = Object.freeze({ draft: 'Draft', ready: 'Ready', approved: 'Approved', archived: 'Archived' });
export const PAPER_STATUS_TONES = Object.freeze({ draft: 'neutral', ready: 'accent', approved: 'success', archived: 'neutral' });
/** Teachers move their own papers between these; approving and archiving is for admins. */
export const PAPER_TEACHER_STATUSES = Object.freeze(['draft', 'ready']);

export const EXAM_PAPER_MAX = 9;
export const EXAM_DURATION_MIN = 5;
export const EXAM_DURATION_MAX = 600;
export const VENUE_CAPACITY_MAX = 2000;

// ---------------------------------------------------------------------------
// Time maths ("HH:MM" strings, "YYYY-MM-DD" dates)
// ---------------------------------------------------------------------------

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const timeToMinutes = (t) => (TIME.test(t ?? '') ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
export const minutesToTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Minutes between two times (null if either is missing). */
export const slotMinutes = (start, end) => {
  const a = timeToMinutes(start);
  const b = timeToMinutes(end);
  return a == null || b == null ? null : b - a;
};
/** Two scheduled slots on the same day overlap (touching end-to-start doesn't count). */
export function slotsOverlap(a, b) {
  if (!a?.date || !b?.date || a.date !== b.date) return false;
  const [as, ae, bs, be] = [a.startTime, a.endTime, b.startTime, b.endTime].map(timeToMinutes);
  if ([as, ae, bs, be].some((v) => v == null)) return false;
  return as < be && bs < ae;
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const optionalId = z.preprocess(blankToNull, idField.nullable()).optional().default(null);
const optionalDate = (label) => z.preprocess(blankToNull, isoDate(label).nullable()).optional().default(null);
const optionalTime = (label) => z.preprocess(blankToNull, z.string().trim().regex(TIME, `Enter ${label} as HH:MM`).nullable()).optional().default(null);
const ids = (label) => z.array(idField).min(1, `Choose at least one ${label}`).max(200).transform((list) => [...new Set(list)]);

export const examSchema = z
  .object({
    name: requiredText('Name', 100),
    type: z.enum(EXAM_TYPES, { error: 'Choose an examination type' }),
    termId: z.string({ error: 'Choose a term' }).trim().min(1, 'Choose a term').max(30),
    description: optionalText(1000),
    startDate: isoDate('Start date'),
    endDate: isoDate('End date'),
    classIds: ids('class'),
  })
  .superRefine((v, ctx) => {
    if (v.endDate < v.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'The end date must be on or after the start date' });
  });

export const examListQuerySchema = z.object({
  academicYearId: optionalId,
  termId: optionalId,
  type: z.preprocess(blankToNull, z.enum(EXAM_TYPES).nullable()).optional().default(null),
  status: z.preprocess(blankToNull, z.enum(EXAM_STATUSES).nullable()).optional().default(null),
  levelId: z.preprocess(blankToNull, z.coerce.number().int().min(1).nullable()).optional().default(null),
  subjectId: optionalId,
  /** active (default) | archived | all */
  archived: z.preprocess(blankToNull, z.enum(['active', 'archived', 'all']).nullable()).optional().transform((v) => v ?? 'active'),
  q: z.preprocess(blankToNull, z.string().trim().max(100).nullable()).optional().default(null),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const examCancelSchema = z.object({ reason: requiredText('Reason', 500) });

const scheduleFields = {
  date: optionalDate('Date'),
  startTime: optionalTime('the start time'),
  endTime: optionalTime('the end time'),
};
/** Date and times: all three or none; end after start. */
function checkSlot(v, ctx) {
  const set = [v.date, v.startTime, v.endTime].filter(Boolean).length;
  if (set && set < 3) {
    for (const k of ['date', 'startTime', 'endTime']) if (!v[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'Enter the date, start time and end time together' });
    return;
  }
  const mins = slotMinutes(v.startTime, v.endTime);
  if (mins != null && mins <= 0) ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'The end time must be after the start time' });
}

export const paperSchema = z
  .object({
    subjectId: z.string({ error: 'Choose a subject' }).trim().min(1, 'Choose a subject').max(30),
    levelId: z.coerce.number({ error: 'Choose a grade or form' }).int().min(1, 'Choose a grade or form'),
    paperNumber: z.coerce.number().int().min(1).max(EXAM_PAPER_MAX, `Paper numbers go up to ${EXAM_PAPER_MAX}`).default(1),
    title: optionalText(150),
    maxMark: z.coerce.number({ error: 'Enter the maximum marks' }).int().min(1, 'At least 1 mark').max(1000, 'At most 1000 marks'),
    durationMinutes: z.preprocess(blankToNull, z.coerce.number().int().min(EXAM_DURATION_MIN, `At least ${EXAM_DURATION_MIN} minutes`).max(EXAM_DURATION_MAX, `At most ${EXAM_DURATION_MAX} minutes`).nullable()).optional().default(null),
    classIds: ids('class'),
    instructions: optionalText(2000),
    ...scheduleFields,
  })
  .superRefine(checkSlot);

/** Teachers: the confidential parts of their own subject's paper. */
export const paperDetailsSchema = z.object({ title: optionalText(150), instructions: optionalText(2000) });
export const paperStatusSchema = z.object({ status: z.enum(PAPER_STATUSES, { error: 'Choose a status' }) });

const DOCUMENT_DATA_URL = /^data:(application\/pdf|image\/jpeg|image\/png);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_DOC_MB = STUDENT_DOCUMENT_MAX_BYTES / 1024 / 1024;
export const paperDocumentSchema = z.object({
  title: requiredText('Title', 150),
  fileName: requiredText('File name', 255),
  file: z
    .string({ error: 'Choose a file' })
    .max(Math.ceil((STUDENT_DOCUMENT_MAX_BYTES * 4) / 3) + 60, `The file is too large (max ${MAX_DOC_MB} MB)`)
    .regex(DOCUMENT_DATA_URL, 'The file must be a PDF, JPEG or PNG')
    .refine((v) => dataUrlBytes(v) <= STUDENT_DOCUMENT_MAX_BYTES, `The file is too large (max ${MAX_DOC_MB} MB)`),
});

const invigilatorsField = z
  .array(z.object({ staffId: idField, isChief: z.boolean().optional().default(false) }))
  .max(20)
  .optional()
  .default([])
  .superRefine((list, ctx) => {
    const seen = new Set();
    list.forEach((i, n) => {
      if (seen.has(i.staffId)) ctx.addIssue({ code: 'custom', path: [n, 'staffId'], message: 'This person is listed twice' });
      seen.add(i.staffId);
    });
    if (list.filter((i) => i.isChief).length > 1) ctx.addIssue({ code: 'custom', path: [], message: 'Choose one chief invigilator' });
  });

export const sessionSchema = z.object({
  id: optionalId,
  venueId: optionalId,
  classIds: ids('class'),
  invigilators: invigilatorsField,
  notes: optionalText(300),
});

/** PUT /exams/papers/:id/schedule: a timetable entry = the paper's date and time + its sittings. */
export const scheduleSchema = z
  .object({ ...scheduleFields, sessions: z.array(sessionSchema).max(30).optional().default([]) })
  .superRefine((v, ctx) => {
    checkSlot(v, ctx);
    if (!v.date) ctx.addIssue({ code: 'custom', path: ['date'], message: 'Choose the date' });
    const seen = new Set();
    v.sessions.forEach((s, i) =>
      s.classIds.forEach((c) => {
        if (seen.has(c)) ctx.addIssue({ code: 'custom', path: ['sessions', i, 'classIds'], message: 'A class can only sit in one venue' });
        seen.add(c);
      }),
    );
  });

export const sessionInvigilatorsSchema = z.object({ invigilators: invigilatorsField });

export const venueSchema = z.object({
  name: requiredText('Name', 100),
  code: requiredText('Code', 20)
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z0-9][A-Z0-9-]*$/.test(v), 'Use letters, numbers and dashes'),
  capacity: z.coerce.number({ error: 'Enter the capacity' }).int().min(1, 'At least 1 seat').max(VENUE_CAPACITY_MAX, `At most ${VENUE_CAPACITY_MAX}`),
  location: optionalText(150),
  notes: optionalText(500),
  isActive: z.boolean().optional().default(true),
  /** Left out = unchanged (rooms are shared with the Timetable module, which sets the type). */
  roomType: z.enum(['classroom', 'science_lab', 'computer_lab', 'library', 'sports', 'hall', 'other']).optional(),
});

export const examTimetableQuerySchema = z
  .object({
    academicYearId: optionalId,
    examId: optionalId,
    classId: optionalId,
    venueId: optionalId,
    staffId: optionalId,
    from: optionalDate('From date'),
    to: optionalDate('To date'),
  })
  .superRefine((v, ctx) => {
    if (v.from && v.to && v.from > v.to) ctx.addIssue({ code: 'custom', path: ['to'], message: 'The end date must be on or after the start date' });
  });

export const examYearQuerySchema = z.object({ academicYearId: optionalId, date: optionalDate('Date') });

export const publishSchema = z.object({
  note: optionalText(500),
  notify: z.boolean().optional().default(true),
});
