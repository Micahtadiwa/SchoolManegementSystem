// Attendance: statuses, who may do what, the attendance rate, and the zod
// schemas the API checks every request with (the web app uses them too).
import { z } from 'zod';
import { ROLES } from './roles.js';
import { blankToNull, idField, isoDate } from './fields.js';

const { ADMIN, BURSAR, TEACHER, PARENT, STUDENT } = ROLES;

/** Postgres enum AttendanceStatus. */
export const ATTENDANCE_STATUSES = Object.freeze(['present', 'absent', 'late', 'excused']);
export const ATTENDANCE_STATUS_LABELS = Object.freeze({ present: 'Present', absent: 'Absent', late: 'Late', excused: 'Excused' });
/** Badge tones in the web app. */
export const ATTENDANCE_STATUS_TONES = Object.freeze({ present: 'success', absent: 'error', late: 'accent', excused: 'primary' });

/** Dashboard and reports: the whole school for admins (and bursars, read-only), own classes for teachers. */
export const ATTENDANCE_STAFF_ROLES = Object.freeze([ADMIN, TEACHER, BURSAR]);
/** Take and change registers: admins for any class, teachers for classes they teach. */
export const ATTENDANCE_MANAGE_ROLES = Object.freeze([ADMIN, TEACHER]);
/** Parents see their linked children, students themselves. */
export const ATTENDANCE_FAMILY_ROLES = Object.freeze([PARENT, STUDENT]);
export const canTakeAttendance = (role) => ATTENDANCE_MANAGE_ROLES.includes(role);

/** A student is flagged at this many absences / late arrivals in the period. */
export const FREQUENT_ABSENCE_DAYS = 3;
export const REPEATED_LATE_DAYS = 3;
/** Longest period one report covers. */
export const ATTENDANCE_REPORT_MAX_DAYS = 400;

/** Empty counts object. */
export const emptyAttendanceCounts = () => ({ present: 0, absent: 0, late: 0, excused: 0, total: 0 });

/** Adds one status (n times) to a counts object. */
export function addAttendance(counts, status, n = 1) {
  counts[status] += n;
  counts.total += n;
  return counts;
}

/**
 * Attendance rate in % (one decimal): students who came (present + late)
 * out of every mark taken. null when nothing was recorded.
 */
export function attendanceRate(counts) {
  if (!counts?.total) return null;
  return Math.round(((counts.present + counts.late) / counts.total) * 1000) / 10;
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const optionalId = z.preprocess(blankToNull, idField.nullable()).optional().default(null);
const optionalDate = (label) => z.preprocess(blankToNull, isoDate(label).nullable()).optional().default(null);
const statusField = z.enum(ATTENDANCE_STATUSES, { error: 'Choose present, absent, late or excused' });

export const attendanceRecordSchema = z
  .object({
    studentId: idField,
    /** null = clear this student's mark for the day. */
    status: statusField.nullable(),
    arrivalTime: z.preprocess(blankToNull, z.string().trim().regex(TIME, 'Enter the time as HH:MM').nullable()).optional().default(null),
    remark: z.preprocess(blankToNull, z.string().trim().max(255, 'Keep the reason under 255 characters').nullable()).optional().default(null),
  })
  // Arrival time belongs to late arrivals only.
  .transform((r) => ({ ...r, arrivalTime: r.status === 'late' ? r.arrivalTime : null, remark: r.status ? r.remark : null }));

export const registerQuerySchema = z.object({ classId: idField, date: isoDate('Date') });

export const registerSaveSchema = z
  .object({
    classId: idField,
    date: isoDate('Date'),
    records: z.array(attendanceRecordSchema).min(1, 'Mark at least one student').max(500),
  })
  .superRefine((v, ctx) => {
    const seen = new Set();
    v.records.forEach((r, i) => {
      if (seen.has(r.studentId)) ctx.addIssue({ code: 'custom', path: ['records', i, 'studentId'], message: 'This student is listed twice' });
      seen.add(r.studentId);
    });
  });

const periodFields = {
  academicYearId: optionalId,
  termId: optionalId,
  from: optionalDate('From date'),
  to: optionalDate('To date'),
};
const periodCheck = (v, ctx) => {
  if (v.from && v.to && v.from > v.to) ctx.addIssue({ code: 'custom', path: ['to'], message: 'The end date must be on or after the start date' });
};

export const attendanceOptionsQuerySchema = z.object({ academicYearId: optionalId });

export const attendanceDashboardQuerySchema = z.object({
  academicYearId: optionalId,
  termId: optionalId,
  date: optionalDate('Date'),
  classId: optionalId,
  status: z.preprocess(blankToNull, statusField.nullable()).optional().default(null),
});

export const attendanceHistoryQuerySchema = z.object(periodFields).superRefine(periodCheck);

export const attendanceReportQuerySchema = z.object({ ...periodFields, classId: optionalId }).superRefine(periodCheck);
