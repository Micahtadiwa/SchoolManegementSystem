// Teaching assignments as permission scope (Settings → Academic Structure).
// A teacher's classes come from their ASSIGNMENTS, never from the teaching
// model: class teacher (SchoolClass.classTeacherId) and subject teacher
// (ClassSubject.teacherId, or a ClassSubjectTeacher co-teacher row). These
// helpers keep every module's "classes this teacher teaches" the same.
import { DEFAULT_TEACHING_SETTINGS, teachingSettingsSchema, withDefaults } from '@smc/shared';

/** The school's teaching settings, defaults filled in (db = req.db). */
export async function loadTeachingSettings(db) {
  const row = await db.schoolSettings.findFirst({ select: { teaching: true } });
  const parsed = teachingSettingsSchema.safeParse(withDefaults(DEFAULT_TEACHING_SETTINGS, row?.teaching ?? undefined));
  return parsed.success ? parsed.data : { ...DEFAULT_TEACHING_SETTINGS };
}

const ids = (staffIds) => (Array.isArray(staffIds) ? { in: staffIds } : staffIds);

/** ClassSubject filter: taught by one of these staff (main or co-teacher). */
export const subjectTaughtBy = (staffIds) => ({ OR: [{ teacherId: ids(staffIds) }, { coTeachers: { some: { staffId: ids(staffIds) } } }] });

/** SchoolClass filter: the class teacher, or teaches a subject in it. */
export const classOfTeacher = (staffId) => ({ OR: [{ classTeacherId: staffId }, { subjects: { some: subjectTaughtBy(staffId) } }] });

/** { classId, subjectId } pairs a teacher may enter marks / teach lessons for. */
export function teachingPairs(db, staffId) {
  return db.classSubject.findMany({ where: subjectTaughtBy(staffId), select: { classId: true, subjectId: true } });
}

/** Whether a staff member is assigned to a subject in a class (main or co-teacher). */
export async function isAssignedTeacher(db, { classId, subjectId, staffId }) {
  return (await db.classSubject.count({ where: { classId, subjectId, ...subjectTaughtBy(staffId) } })) > 0;
}
