// Academic structure: how a school's classes are taught (Settings → Academic
// Structure, Classes → Teaching structure). Each school has its own settings
// (SchoolSettings.teaching JSON) and each class may use its own model
// (SchoolClass.teachingModel, null = the school's default).
//
// The model is guidance, never a lock: the assignments themselves are the
// same tables for every model (SchoolClass.classTeacherId = class teacher,
// ClassSubject.teacherId (+ ClassSubjectTeacher co-teachers) = subject
// teachers, both per class and so per academic year). Permissions come from
// those assignments, not from the model.
import { z } from 'zod';

export const TEACHING_MODELS = Object.freeze(['class_teacher', 'subject_teacher', 'hybrid']);
export const TEACHING_MODEL_LABELS = Object.freeze({
  class_teacher: 'Class teacher model',
  subject_teacher: 'Subject teacher model',
  hybrid: 'Hybrid model',
});
export const TEACHING_MODEL_SHORT = Object.freeze({ class_teacher: 'Class teacher', subject_teacher: 'Subject teachers', hybrid: 'Hybrid' });
export const TEACHING_MODEL_DESCRIPTIONS = Object.freeze({
  class_teacher: 'One teacher takes the class for all or most subjects and is its class teacher. Common in primary schools.',
  subject_teacher: 'Each subject has its own specialist teacher, who may teach it in several classes. A form teacher looks after the class.',
  hybrid: 'A mix: the class teacher teaches some subjects and specialists teach others. Classes may differ.',
});

/** Who may mark a class's attendance register (admins always may). */
export const ATTENDANCE_TAKERS = Object.freeze(['class_teacher', 'class_and_subject_teachers']);
export const ATTENDANCE_TAKER_LABELS = Object.freeze({
  class_teacher: 'Class teachers only',
  class_and_subject_teachers: 'Class teachers and the subject teachers of the class',
});

export const DEFAULT_TEACHING_SETTINGS = Object.freeze({
  /** Default model of classes that don't set their own. */
  model: 'hybrid',
  /** Several teachers may share one subject in a class (co-teaching). */
  allowCoTeachers: false,
  attendanceTakers: 'class_and_subject_teachers',
  /** Timetable lessons must be taught by a teacher assigned to that subject in that class. */
  timetableUsesAssignments: true,
});

export const teachingSettingsSchema = z.object({
  model: z.enum(TEACHING_MODELS, { error: 'Choose a teaching model' }).default('hybrid'),
  allowCoTeachers: z.boolean().default(false),
  attendanceTakers: z.enum(ATTENDANCE_TAKERS, { error: 'Choose who takes attendance' }).default('class_and_subject_teachers'),
  timetableUsesAssignments: z.boolean().default(true),
});

/** PUT /academics/classes/:id/teaching-model: null = follow the school's default. */
export const classTeachingModelSchema = z.object({
  teachingModel: z.enum(TEACHING_MODELS, { error: 'Choose a teaching model' }).nullable(),
});

/** The model a class uses. */
export const effectiveTeachingModel = (cls, settings) => cls?.teachingModel ?? settings?.model ?? DEFAULT_TEACHING_SETTINGS.model;
