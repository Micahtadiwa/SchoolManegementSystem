// Timetable: weekly lesson timetables per term, the school day (periods and
// school days), rooms, who may do what, and the zod schemas for every request.
import { z } from 'zod';
import { ROLES } from './roles.js';
import { blankToNull, idField, optionalText, requiredText } from './fields.js';
import { VENUE_CAPACITY_MAX, timeToMinutes } from './exams.js';

const { ADMIN, TEACHER, PARENT, STUDENT } = ROLES;

/** Dashboard, builder, periods, rooms, drafts, publishing: admins. */
export const TIMETABLE_MANAGE_ROLES = Object.freeze([ADMIN]);
/** Class and teacher timetables: admins (any status) and teachers (published only). */
export const TIMETABLE_VIEW_ROLES = Object.freeze([ADMIN, TEACHER]);
/** Their own children's / their own class's published timetable. */
export const TIMETABLE_FAMILY_ROLES = Object.freeze([PARENT, STUDENT]);

export const WEEKDAYS = Object.freeze(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']);
export const WEEKDAY_LABELS = Object.freeze({ monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday' });
export const WEEKDAY_SHORT = Object.freeze({ monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri', saturday: 'Sat' });
export const DEFAULT_SCHOOL_DAYS = Object.freeze(['monday', 'tuesday', 'wednesday', 'thursday', 'friday']);

/** Only "lesson" periods take lessons; the others are fixed parts of the day. */
export const PERIOD_KINDS = Object.freeze(['lesson', 'break', 'lunch', 'assembly', 'other']);
export const PERIOD_KIND_LABELS = Object.freeze({ lesson: 'Lesson', break: 'Break', lunch: 'Lunch', assembly: 'Assembly', other: 'Other (no lessons)' });
export const isTeachingPeriod = (p) => p?.kind === 'lesson';

export const ROOM_TYPES = Object.freeze(['classroom', 'science_lab', 'computer_lab', 'library', 'sports', 'hall', 'other']);
export const ROOM_TYPE_LABELS = Object.freeze({
  classroom: 'Classroom', science_lab: 'Science laboratory', computer_lab: 'Computer laboratory', library: 'Library', sports: 'Sports facility', hall: 'Hall', other: 'Other',
});

export const TIMETABLE_STATUSES = Object.freeze(['draft', 'published', 'archived']);
export const TIMETABLE_STATUS_LABELS = Object.freeze({ draft: 'Draft', published: 'Published', archived: 'Archived' });
export const TIMETABLE_STATUS_TONES = Object.freeze({ draft: 'neutral', published: 'success', archived: 'neutral' });

/** Teaching lessons in a week above which a teacher's load is reported as heavy. */
export const TIMETABLE_HEAVY_LOAD = 35;
export const PERIODS_MAX = 20;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = (label) => z.string({ error: `Enter the ${label}` }).trim().regex(TIME, `Enter the ${label} as HH:MM`);
const optionalId = z.preprocess(blankToNull, idField.nullable()).optional().default(null);
const day = z.enum(WEEKDAYS, { error: 'Choose a day' });

export const periodSchema = z.object({
  id: optionalId,
  name: requiredText('Name', 30),
  number: z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.number().int('Whole numbers only').min(1, 'At least 1').max(99, 'At most 99').nullable()).default(null),
  kind: z.enum(PERIOD_KINDS, { error: 'Choose a kind' }).default('lesson'),
  startTime: time('start time'),
  endTime: time('end time'),
});

/** The whole school day at once: starts before ends, no overlaps, unique names and numbers. */
export const periodsSaveSchema = z
  .object({ periods: z.array(periodSchema).max(PERIODS_MAX, `At most ${PERIODS_MAX} periods`) })
  .superRefine((v, ctx) => {
    const names = new Map();
    const numbers = new Map();
    v.periods.forEach((p, i) => {
      if (timeToMinutes(p.endTime) <= timeToMinutes(p.startTime)) ctx.addIssue({ code: 'custom', path: ['periods', i, 'endTime'], message: 'Must be after the start time' });
      const n = p.name.toLowerCase();
      if (names.has(n)) ctx.addIssue({ code: 'custom', path: ['periods', i, 'name'], message: 'Each name once' });
      names.set(n, i);
      if (p.number != null) {
        if (numbers.has(p.number)) ctx.addIssue({ code: 'custom', path: ['periods', i, 'number'], message: 'Each number once' });
        numbers.set(p.number, i);
      }
    });
    const sorted = v.periods.map((p, i) => ({ ...p, i })).sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    for (let k = 1; k < sorted.length; k++) {
      const prev = sorted[k - 1];
      if (timeToMinutes(sorted[k].startTime) < timeToMinutes(prev.endTime)) {
        ctx.addIssue({ code: 'custom', path: ['periods', sorted[k].i, 'startTime'], message: `Overlaps ${prev.name} (${prev.startTime}–${prev.endTime})` });
      }
    }
  });

export const timetableSettingsSchema = z.object({
  schoolDays: z.array(day).min(1, 'Choose at least one school day').max(6).transform((list) => WEEKDAYS.filter((d) => list.includes(d))),
  roomRequired: z.boolean().default(false),
});

/** A room (the same rooms are exam venues). */
export const roomSchema = z.object({
  name: requiredText('Name', 100),
  code: requiredText('Code', 20)
    .transform((v) => v.toUpperCase())
    .refine((v) => /^[A-Z0-9][A-Z0-9-]*$/.test(v), 'Use letters, numbers and dashes'),
  capacity: z.coerce.number({ error: 'Enter the capacity' }).int().min(1, 'At least 1 seat').max(VENUE_CAPACITY_MAX, `At most ${VENUE_CAPACITY_MAX}`),
  roomType: z.enum(ROOM_TYPES, { error: 'Choose a room type' }).default('classroom'),
  location: optionalText(150),
  notes: optionalText(500),
  isActive: z.boolean().optional().default(true),
});

export const timetableCreateSchema = z.object({
  termId: z.string({ error: 'Choose a term' }).trim().min(1, 'Choose a term').max(30),
  /** Copy the lessons of another timetable (e.g. last term's). */
  copyFromId: optionalId,
  notes: optionalText(500),
});

const lessonFields = {
  classId: z.string({ error: 'Choose a class' }).trim().min(1, 'Choose a class').max(30),
  day,
  periodId: z.string({ error: 'Choose a period' }).trim().min(1, 'Choose a period').max(30),
  subjectId: z.string({ error: 'Choose a subject' }).trim().min(1, 'Choose a subject').max(30),
  teacherId: optionalId,
  roomId: optionalId,
};
export const entryCreateSchema = z.object({ timetableId: idField, ...lessonFields });
/** Edit or move a lesson (send the whole lesson; a move changes day / periodId). */
export const entryUpdateSchema = z.object(lessonFields);
/** Check a lesson without saving it (entryId = the lesson being edited, if any). */
export const entryCheckSchema = z.object({ timetableId: idField, entryId: optionalId, ...lessonFields });

export const timetablePublishSchema = z.object({ notify: z.boolean().optional().default(true), note: optionalText(300) });
export const timetableQuerySchema = z.object({ academicYearId: optionalId, termId: optionalId });
export const timetableDashboardSchema = z.object({ academicYearId: optionalId, termId: optionalId, classId: optionalId, teacherId: optionalId, day: z.preprocess(blankToNull, day.nullable()).optional().default(null) });

/** "08:00–08:40" */
export const periodTimes = (p) => (p ? `${p.startTime}–${p.endTime}` : '');
/** "Period 3 (09:40–10:20)" */
export const periodLabel = (p) => (p ? `${p.name} (${periodTimes(p)})` : '');
