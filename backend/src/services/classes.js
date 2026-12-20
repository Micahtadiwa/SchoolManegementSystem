// Classes & Subjects: classes and streams, a class's students, subjects and
// teachers, the subject curriculum per grade and year (SubjectOffering), and
// teacher allocations. Allocations are the existing ClassSubject.teacherId and
// SchoolClass.classTeacherId columns (shared with the Staff module), never copies.
import { HEAVY_WORKLOAD_LESSONS, SCHOOL_PHASE_LABELS, TEACHING_MODEL_SHORT, capacityState, canManageAcademics, effectiveTeachingModel, roleAllowsModule, formatClassName, studentFullName } from '@smc/shared';
import { conflict, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { getSchoolLevels, levelUnavailable, validation } from '../lib/placement.js';
import { loadTeachingSettings } from '../lib/teaching.js';

const ph = (p) => SCHOOL_PHASE_LABELS[p] ?? p;
import { TEACHER_SELECT, assertYearOpen, log, resolveYear, staffName, teacherSummary, yearSummary } from './academics.js';
import { photoUrl } from './students.js';

const ACTIVE_STUDENTS = { student: { archivedAt: null } };

/** A teacher who can be given classes and subjects (teaching staff, not archived). */
async function loadTeacher(db, id) {
  const t = await db.staff.findFirst({ where: { id }, select: { ...TEACHER_SELECT, staffType: true, archivedAt: true, status: true } });
  if (!t) throw validation('teacherId', 'That teacher no longer exists');
  if (t.archivedAt) throw conflict('STAFF_ARCHIVED', `${staffName(t)} has left the school. Restore them in Teachers & Staff first.`);
  if (t.staffType !== 'teaching') throw conflict('NOT_A_TEACHER', `${staffName(t)} is non-teaching staff. Only teaching staff can be given classes and subjects.`);
  return t;
}

async function loadClass(db, id, include = {}) {
  const c = await db.schoolClass.findFirst({ where: { id }, include: { academicYear: true, level: true, ...include } });
  if (!c) throw notFound('Class not found');
  return c;
}

function assertClassOpen(cls) {
  assertYearOpen(cls.academicYear);
  if (cls.archivedAt) throw conflict('CLASS_ARCHIVED', `${cls.name} is archived. Restore it before changing it.`);
}

const classUnique = (err) =>
  err?.code === 'P2002' ? conflict('ALREADY_EXISTS', 'A class with that name already exists in this academic year.', { fields: ['name'] }) : null;

function toClassRow(c) {
  const enrolled = c._count?.enrollments ?? 0;
  return {
    id: c.id,
    name: c.name,
    level: { id: c.level.id, name: c.level.name, phase: c.level.phase, sortOrder: c.level.sortOrder },
    stream: c.stream,
    room: c.room,
    capacity: c.capacity,
    enrolled,
    available: c.capacity ? Math.max(c.capacity - enrolled, 0) : null,
    state: capacityState(enrolled, c.capacity),
    classTeacher: teacherSummary(c.classTeacher),
    teachingModel: c.teachingModel ?? null,
    subjects: c._count?.subjects,
    academicYear: yearSummary(c.academicYear),
    archivedAt: c.archivedAt,
    status: c.archivedAt ? 'archived' : 'active',
  };
}

const ROW_INCLUDE = {
  academicYear: true,
  level: true,
  classTeacher: { select: TEACHER_SELECT },
  _count: { select: { enrollments: { where: ACTIVE_STUDENTS }, subjects: true } },
};

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

export async function listClasses(req, query) {
  const { db, schoolId } = req;
  const year = await resolveYear(db, schoolId, query.academicYearId);
  if (!year) return { year: null, classes: [] };
  const where = {
    academicYearId: year.id,
    ...(query.status === 'active' ? { archivedAt: null } : query.status === 'archived' ? { archivedAt: { not: null } } : {}),
    ...(query.levelId ? { levelId: query.levelId } : {}),
    ...(query.noTeacher === 'true' ? { classTeacherId: null } : {}),
    ...(query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { stream: { contains: query.q, mode: 'insensitive' } }, { room: { contains: query.q, mode: 'insensitive' } }] } : {}),
  };
  const rows = await db.schoolClass.findMany({ where, include: ROW_INCLUDE });
  rows.sort((a, b) => a.level.sortOrder - b.level.sortOrder || a.name.localeCompare(b.name));
  return { year: yearSummary(year), classes: rows.map(toClassRow) };
}

/** A class with its subjects (curriculum for its grade + who teaches each), teachers and a gender count. */
export async function getClass(req, id) {
  const { db, user } = req;
  const c = await loadClass(db, id, {
    classTeacher: { select: { ...TEACHER_SELECT, phone: true, email: true } },
    subjects: { include: { subject: true, teacher: { select: TEACHER_SELECT }, coTeachers: { include: { staff: { select: TEACHER_SELECT } }, orderBy: { createdAt: 'asc' } } } },
    _count: { select: { enrollments: { where: ACTIVE_STUDENTS }, subjects: true } },
  });
  const [offerings, genders, archived, teaching] = await Promise.all([
    db.subjectOffering.findMany({ where: { academicYearId: c.academicYearId, levelId: c.levelId }, include: { subject: true } }),
    db.student.groupBy({ by: ['gender'], where: { archivedAt: null, enrollments: { some: { classId: id } } }, _count: { _all: true } }),
    db.enrollment.count({ where: { classId: id, student: { archivedAt: { not: null } } } }),
    loadTeachingSettings(db),
  ]);

  // Subjects = the grade's offerings for the year, plus any subject this class
  // was given directly (e.g. by an older Staff assignment).
  const byId = new Map();
  for (const o of offerings) byId.set(o.subjectId, { subject: o.subject, isCompulsory: o.isCompulsory, offered: true, teacher: null, coTeachers: [], classSubjectId: null });
  for (const cs of c.subjects) {
    const row = byId.get(cs.subjectId) ?? { subject: cs.subject, isCompulsory: null, offered: false };
    byId.set(cs.subjectId, { ...row, teacher: teacherSummary(cs.teacher), coTeachers: cs.coTeachers.map((x) => teacherSummary(x.staff)), classSubjectId: cs.id });
  }
  const subjects = [...byId.values()]
    .map((s) => ({
      id: s.subject.id,
      name: s.subject.name,
      code: s.subject.code,
      isActive: s.subject.isActive,
      isCompulsory: s.isCompulsory,
      offered: s.offered,
      teacher: s.teacher,
      coTeachers: s.coTeachers ?? [],
      classSubjectId: s.classSubjectId,
    }))
    .sort((a, b) => Number(b.isCompulsory ?? 0) - Number(a.isCompulsory ?? 0) || a.name.localeCompare(b.name));

  const teachers = new Map();
  if (c.classTeacher) teachers.set(c.classTeacher.id, { ...teacherSummary(c.classTeacher), classTeacher: true, subjects: [] });
  for (const s of subjects) {
    for (const who of [s.teacher, ...s.coTeachers].filter(Boolean)) {
      const t = teachers.get(who.id) ?? { ...who, classTeacher: false, subjects: [] };
      t.subjects.push(s.name);
      teachers.set(who.id, t);
    }
  }

  return {
    ...toClassRow(c),
    classTeacher: c.classTeacher ? { ...teacherSummary(c.classTeacher), phone: c.classTeacher.phone, email: c.classTeacher.email } : null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    gender: { male: genders.find((g) => g.gender === 'male')?._count._all ?? 0, female: genders.find((g) => g.gender === 'female')?._count._all ?? 0 },
    formerStudents: archived,
    subjects,
    teachers: [...teachers.values()],
    unassignedSubjects: subjects.filter((s) => !s.teacher && s.isActive).length,
    /** Own model (null = the school's default) and the one in use. */
    teachingModel: c.teachingModel,
    effectiveTeachingModel: effectiveTeachingModel(c, teaching),
    allowCoTeachers: teaching.allowCoTeachers,
    canManage: canManageAcademics(user.role) && roleAllowsModule(user.accountRole, 'classes', { write: true }) && !c.archivedAt && !c.academicYear.archivedAt,
  };
}

async function checkLevel(db, levelId) {
  const level = (await getSchoolLevels(db)).find((l) => l.id === levelId);
  if (!level) throw validation('levelId', 'Choose a grade or form');
  const why = levelUnavailable(level);
  if (why) throw validation('levelId', why);
  return level;
}

export async function createClass(req, data) {
  const { db, schoolId, user } = req;
  const year = await resolveYear(db, schoolId, data.academicYearId);
  assertYearOpen(year);
  const [level] = await Promise.all([checkLevel(db, data.levelId), data.classTeacherId ? loadTeacher(db, data.classTeacherId) : null]);
  const name = data.name ?? formatClassName(level.name, data.stream);
  const id = newId();
  try {
    await db.$transaction([
      db.schoolClass.create({
        data: { id, academicYearId: year.id, levelId: level.id, stream: data.stream, name, capacity: data.capacity, room: data.room, classTeacherId: data.classTeacherId },
      }),
      log(db, user, 'class.created', 'class', id, `Created the class ${name} (${year.name}), capacity ${data.capacity}`),
    ]);
  } catch (err) {
    throw classUnique(err) ?? err;
  }
  return getClass(req, id);
}

/** Name, stream, room, capacity, class teacher; the grade only while the class has no students. */
export async function updateClass(req, id, data) {
  const { db, schoolId, user } = req;
  const c = await loadClass(db, id, { _count: { select: { enrollments: { where: ACTIVE_STUDENTS } } } });
  assertClassOpen(c);
  const enrolled = c._count.enrollments;
  const level = data.levelId === c.levelId ? c.level : await checkLevel(db, data.levelId);
  if (level.id !== c.levelId && enrolled) {
    throw validation('levelId', `${c.name} has ${enrolled} student${enrolled === 1 ? '' : 's'}. Move them before changing its grade.`);
  }
  if (data.capacity < enrolled) {
    throw validation('capacity', `${c.name} already has ${enrolled} students: the capacity can't be lower than that.`);
  }
  if (data.classTeacherId && data.classTeacherId !== c.classTeacherId) await loadTeacher(db, data.classTeacherId);
  const name = data.name ?? formatClassName(level.name, data.stream);
  try {
    await db.$transaction([
      db.schoolClass.update({
        where: { schoolId_id: { schoolId, id } },
        data: { levelId: level.id, stream: data.stream, name, capacity: data.capacity, room: data.room, classTeacherId: data.classTeacherId },
      }),
      log(db, user, 'class.updated', 'class', id, `Updated the class ${name} (${c.academicYear.name})`),
    ]);
  } catch (err) {
    throw classUnique(err) ?? err;
  }
  return getClass(req, id);
}

/** Archived classes keep their history but take no new students. A class with current students can't be archived. */
export async function archiveClass(req, id) {
  const { db, schoolId, user } = req;
  const c = await loadClass(db, id, { _count: { select: { enrollments: { where: ACTIVE_STUDENTS } } } });
  if (c.archivedAt) return getClass(req, id);
  assertYearOpen(c.academicYear);
  if (c._count.enrollments) {
    throw conflict('CLASS_NOT_EMPTY', `${c.name} still has ${c._count.enrollments} student${c._count.enrollments === 1 ? '' : 's'}. Move them to another class first.`);
  }
  await db.$transaction([
    db.schoolClass.update({ where: { schoolId_id: { schoolId, id } }, data: { archivedAt: new Date() } }),
    log(db, user, 'class.archived', 'class', id, `Archived the class ${c.name} (${c.academicYear.name})`),
  ]);
  return getClass(req, id);
}

export async function restoreClass(req, id) {
  const { db, schoolId, user } = req;
  const c = await loadClass(db, id);
  if (!c.archivedAt) return getClass(req, id);
  assertYearOpen(c.academicYear);
  await checkLevel(db, c.levelId);
  await db.$transaction([
    db.schoolClass.update({ where: { schoolId_id: { schoolId, id } }, data: { archivedAt: null } }),
    log(db, user, 'class.restored', 'class', id, `Restored the class ${c.name} (${c.academicYear.name})`),
  ]);
  return getClass(req, id);
}

/** The class's students (current and former), with photo and the primary guardian's contact. */
export async function listClassStudents(req, id, query) {
  const { db, schoolId } = req;
  await loadClass(db, id);
  const student = {
    ...(query.gender ? { gender: query.gender } : {}),
    ...(query.status === 'current' ? { archivedAt: null } : query.status === 'former' ? { archivedAt: { not: null } } : query.status ? { status: query.status } : {}),
    ...(query.q
      ? {
          OR: [
            { firstName: { contains: query.q, mode: 'insensitive' } },
            { lastName: { contains: query.q, mode: 'insensitive' } },
            { middleName: { contains: query.q, mode: 'insensitive' } },
            { admissionNumber: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const where = { classId: id, student };
  const [total, rows] = await db.$transaction([
    db.enrollment.count({ where }),
    db.enrollment.findMany({
      where,
      orderBy: [{ student: { lastName: 'asc' } }, { student: { firstName: 'asc' } }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        enrolledAt: true,
        student: {
          select: {
            id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true, gender: true, status: true, archivedAt: true,
            photo: { select: { updatedAt: true } },
            guardians: {
              orderBy: [{ isPrimary: 'desc' }],
              take: 1,
              select: { relationship: true, guardian: { select: { id: true, title: true, firstName: true, lastName: true, phone: true, email: true } } },
            },
          },
        },
      },
    }),
  ]);
  return {
    total,
    page: query.page,
    pageSize: query.pageSize,
    students: rows.map(({ student: s, enrolledAt }) => {
      const g = s.guardians[0];
      return {
        id: s.id,
        admissionNumber: s.admissionNumber,
        name: studentFullName(s),
        firstName: s.firstName,
        lastName: s.lastName,
        gender: s.gender,
        status: s.status,
        archived: Boolean(s.archivedAt),
        enrolledAt,
        photoUrl: photoUrl(schoolId, s.id, s.photo),
        guardian: g
          ? { id: g.guardian.id, name: [g.guardian.title, g.guardian.firstName, g.guardian.lastName].filter(Boolean).join(' '), relationship: g.relationship, phone: g.guardian.phone, email: g.guardian.email }
          : null,
      };
    }),
  };
}

/** Sets or clears the class teacher. Taking over from another teacher needs `replace`. */
export async function setClassTeacher(req, id, { staffId, replace }) {
  const { db, schoolId, user } = req;
  const c = await loadClass(db, id, { classTeacher: { select: TEACHER_SELECT } });
  assertClassOpen(c);
  if (staffId === c.classTeacherId) return getClass(req, id);
  const teacher = staffId ? await loadTeacher(db, staffId) : null;
  if (teacher && c.classTeacherId && !replace) {
    throw conflict('CLASS_TEACHER_TAKEN', `${staffName(c.classTeacher)} is already the class teacher of ${c.name}. Choose “take over” to replace them.`);
  }
  await db.$transaction([
    db.schoolClass.update({ where: { schoolId_id: { schoolId, id } }, data: { classTeacherId: staffId } }),
    log(db, user, teacher ? 'class.class_teacher_set' : 'class.class_teacher_removed', 'class', id,
      teacher ? `${staffName(teacher)} is now class teacher of ${c.name} (${c.academicYear.name})` : `${c.name} (${c.academicYear.name}) no longer has a class teacher`),
  ]);
  return getClass(req, id);
}

/** Who teaches one subject in one class (null = nobody). Taking it from another teacher needs `replace`. */
export async function setClassSubjectTeacher(req, id, subjectId, { teacherId, replace }) {
  const { db, user } = req;
  const c = await loadClass(db, id);
  assertClassOpen(c);
  const [subject, current] = await Promise.all([
    db.subject.findFirst({ where: { id: subjectId } }),
    db.classSubject.findFirst({ where: { classId: id, subjectId }, include: { teacher: { select: TEACHER_SELECT } } }),
  ]);
  if (!subject) throw notFound('Subject not found');
  if (!teacherId) {
    if (current?.teacherId) await dropMainTeacher(db, user, current, `${staffName(current.teacher)} no longer teaches ${subject.name} in ${c.name} (${c.academicYear.name})`, 'class', id);
    return getClass(req, id);
  }
  if (!subject.isActive) throw validation('subjectId', `${subject.name} is inactive`);
  if (subject.phase && subject.phase !== c.level.phase) throw validation('subjectId', `${subject.name} is a ${ph(subject.phase)} subject and ${c.name} is a ${ph(c.level.phase)} class`);
  const teacher = await loadTeacher(db, teacherId);
  if (current?.teacherId === teacherId) return getClass(req, id);
  const wasCo = current ? await db.classSubjectTeacher.findFirst({ where: { classSubjectId: current.id, staffId: teacherId }, select: { id: true } }) : null;
  if (current?.teacherId && !replace) {
    throw conflict('ASSIGNMENT_TAKEN', `${staffName(current.teacher)} already teaches ${subject.name} in ${c.name}. Choose “take over” to reassign it.`);
  }
  await db.$transaction([
    // A co-teacher who becomes the main teacher isn't listed twice.
    ...(wasCo ? [db.classSubjectTeacher.deleteMany({ where: { id: wasCo.id } })] : []),
    db.classSubject.upsert({ where: { classId_subjectId: { classId: id, subjectId } }, update: { teacherId }, create: { classId: id, subjectId, teacherId }, select: { id: true } }),
    log(db, user, 'allocation.added', 'class', id, `${staffName(teacher)} now teaches ${subject.name} in ${c.name} (${c.academicYear.name})`),
  ]);
  return getClass(req, id);
}

/**
 * Takes the main teacher off a class subject. If co-teachers share it, the
 * longest-serving one becomes the main teacher, so the subject keeps a teacher.
 */
async function dropMainTeacher(db, user, cs, message, entity, entityId) {
  const next = await db.classSubjectTeacher.findFirst({ where: { classSubjectId: cs.id }, orderBy: { createdAt: 'asc' }, select: { id: true, staffId: true } });
  await db.$transaction([
    db.classSubject.updateMany({ where: { id: cs.id }, data: { teacherId: next?.staffId ?? null } }),
    ...(next ? [db.classSubjectTeacher.deleteMany({ where: { id: next.id } })] : []),
    log(db, user, 'allocation.removed', entity, entityId, message),
  ]);
}

// ---------------------------------------------------------------------------
// Co-teachers (several teachers share one subject in one class)
// ---------------------------------------------------------------------------

/** Adds a teacher alongside a subject's main teacher. Needs Settings → Academic Structure → shared subjects. */
export async function addCoTeacher(req, id, subjectId, { staffId }) {
  const { db, user } = req;
  const [c, teaching] = await Promise.all([loadClass(db, id), loadTeachingSettings(db)]);
  assertClassOpen(c);
  if (!teaching.allowCoTeachers) throw conflict('CO_TEACHING_OFF', 'Your school gives each subject in a class one teacher. Turn on shared subjects under Settings → Academic Structure first.');
  const [subject, cs, teacher] = await Promise.all([
    db.subject.findFirst({ where: { id: subjectId } }),
    db.classSubject.findFirst({ where: { classId: id, subjectId }, include: { coTeachers: { select: { staffId: true } } } }),
    loadTeacher(db, staffId),
  ]);
  if (!subject) throw notFound('Subject not found');
  if (!cs?.teacherId) throw conflict('NO_MAIN_TEACHER', `${subject.name} in ${c.name} has no teacher yet. Assign its teacher first.`);
  if (cs.teacherId === staffId || cs.coTeachers.some((x) => x.staffId === staffId)) {
    throw conflict('ALREADY_ASSIGNED', `${staffName(teacher)} already teaches ${subject.name} in ${c.name}.`);
  }
  await db.$transaction([
    db.classSubjectTeacher.create({ data: { classSubjectId: cs.id, staffId }, select: { id: true } }),
    log(db, user, 'allocation.co_teacher_added', 'class', id, `${staffName(teacher)} now also teaches ${subject.name} in ${c.name} (${c.academicYear.name})`),
  ]);
  return getClass(req, id);
}

export async function removeCoTeacher(req, id, subjectId, staffId) {
  const { db, user } = req;
  const c = await loadClass(db, id);
  assertClassOpen(c);
  const row = await db.classSubjectTeacher.findFirst({
    where: { staffId, classSubject: { classId: id, subjectId } },
    include: { staff: { select: TEACHER_SELECT }, classSubject: { select: { subject: { select: { name: true } } } } },
  });
  if (!row) throw notFound('That teacher doesn’t share this subject');
  await db.$transaction([
    db.classSubjectTeacher.deleteMany({ where: { id: row.id } }),
    log(db, user, 'allocation.co_teacher_removed', 'class', id, `${staffName(row.staff)} no longer teaches ${row.classSubject.subject.name} in ${c.name} (${c.academicYear.name})`),
  ]);
  return getClass(req, id);
}

// ---------------------------------------------------------------------------
// Teaching models and the whole-year teaching structure
// ---------------------------------------------------------------------------

/** Sets several classes' teaching models at once (null = follow the school's default). */
export async function setTeachingModels(req, { classes }) {
  const { db, user } = req;
  const ids = [...new Set(classes.map((c) => c.classId))];
  const rows = await db.schoolClass.findMany({ where: { id: { in: ids } }, include: { academicYear: true } });
  if (rows.length !== ids.length) throw validation('classes', 'A chosen class no longer exists');
  const byId = new Map(rows.map((r) => [r.id, r]));
  const changes = classes.filter((x) => (byId.get(x.classId).teachingModel ?? null) !== x.teachingModel);
  for (const x of changes) assertClassOpen(byId.get(x.classId));
  if (changes.length) {
    const groups = new Map();
    for (const x of changes) groups.set(x.teachingModel, [...(groups.get(x.teachingModel) ?? []), x.classId]);
    await db.$transaction([
      ...[...groups].map(([teachingModel, classIds]) => db.schoolClass.updateMany({ where: { id: { in: classIds } }, data: { teachingModel } })),
      log(db, user, 'class.teaching_model_changed', 'teaching_structure', null,
        changes.map((x) => `${byId.get(x.classId).name}: ${x.teachingModel ? TEACHING_MODEL_SHORT[x.teachingModel] : 'school default'}`).join(', ')),
    ]);
  }
  return { changed: changes.length };
}

/**
 * A year's teaching arrangement, class by class: model, class teacher and
 * every subject (the grade's offerings plus subjects given directly) with its
 * teachers; plus teacher workloads, unassigned subjects and classes without a
 * class teacher. One response for Settings → Academic Structure and Classes →
 * Teaching structure.
 */
export async function getTeachingStructure(req, query) {
  const { db, schoolId, user } = req;
  const [year, teaching] = await Promise.all([resolveYear(db, schoolId, query.academicYearId), loadTeachingSettings(db)]);
  const base = { settings: teaching, canManage: canManageAcademics(user.role) && roleAllowsModule(user.accountRole, 'classes', { write: true }) };
  if (!year) return { ...base, year: null, classes: [], teachers: [], summary: { classes: 0, withoutClassTeacher: 0, unassignedSubjects: 0, teachers: 0 } };
  const [classes, offerings] = await Promise.all([
    db.schoolClass.findMany({
      where: { academicYearId: year.id, archivedAt: null },
      orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }],
      select: {
        id: true, name: true, stream: true, teachingModel: true, levelId: true,
        level: { select: { id: true, name: true, phase: true, sortOrder: true } },
        classTeacher: { select: { ...TEACHER_SELECT, status: true } },
        _count: { select: { enrollments: { where: ACTIVE_STUDENTS } } },
        subjects: {
          select: {
            id: true, subjectId: true,
            subject: { select: { id: true, name: true, code: true, isActive: true } },
            teacher: { select: { ...TEACHER_SELECT, status: true } },
            coTeachers: { orderBy: { createdAt: 'asc' }, select: { staff: { select: { ...TEACHER_SELECT, status: true } } } },
          },
        },
      },
    }),
    db.subjectOffering.findMany({ where: { academicYearId: year.id, subject: { isActive: true } }, select: { levelId: true, isCompulsory: true, subject: { select: { id: true, name: true, code: true, isActive: true } } } }),
  ]);

  const teachers = new Map();
  const duty = (t) => {
    const row = teachers.get(t.id) ?? { ...teacherSummary(t), status: t.status, classTeacherOf: [], lessons: 0, classes: new Set(), subjects: new Set() };
    teachers.set(t.id, row);
    return row;
  };
  let unassigned = 0;
  const out = classes.map((c) => {
    const rows = new Map();
    for (const o of offerings.filter((x) => x.levelId === c.levelId)) rows.set(o.subject.id, { subject: o.subject, isCompulsory: o.isCompulsory, offered: true, teacher: null, coTeachers: [] });
    for (const cs of c.subjects) {
      if (!cs.subject.isActive && !cs.teacher) continue;
      const r = rows.get(cs.subjectId) ?? { subject: cs.subject, isCompulsory: null, offered: false };
      rows.set(cs.subjectId, { ...r, classSubjectId: cs.id, teacher: cs.teacher ? teacherSummary(cs.teacher) : null, coTeachers: cs.coTeachers.map((x) => teacherSummary(x.staff)) });
      for (const t of [cs.teacher, ...cs.coTeachers.map((x) => x.staff)].filter(Boolean)) {
        const d = duty(t);
        d.lessons += 1;
        d.classes.add(c.id);
        d.subjects.add(cs.subjectId);
      }
    }
    if (c.classTeacher) duty(c.classTeacher).classTeacherOf.push({ id: c.id, name: c.name });
    const subjects = [...rows.values()]
      .map((r) => ({ id: r.subject.id, name: r.subject.name, code: r.subject.code, isCompulsory: r.isCompulsory, offered: r.offered, classSubjectId: r.classSubjectId ?? null, teacher: r.teacher, coTeachers: r.coTeachers }))
      .sort((a, b) => Number(b.isCompulsory ?? 0) - Number(a.isCompulsory ?? 0) || a.name.localeCompare(b.name));
    const missing = subjects.filter((x) => !x.teacher).length;
    unassigned += missing;
    // Who carries the class: one teacher for most subjects suggests the class-teacher model.
    const counts = new Map();
    for (const x of subjects) if (x.teacher) counts.set(x.teacher.id, (counts.get(x.teacher.id) ?? 0) + 1);
    const classTeacherSubjects = c.classTeacher ? counts.get(c.classTeacher.id) ?? 0 : 0;
    return {
      id: c.id,
      name: c.name,
      stream: c.stream,
      level: c.level,
      students: c._count.enrollments,
      teachingModel: c.teachingModel,
      effectiveTeachingModel: effectiveTeachingModel(c, teaching),
      classTeacher: c.classTeacher ? teacherSummary(c.classTeacher) : null,
      classTeacherSubjects,
      subjectTeachers: counts.size,
      unassigned: missing,
      subjects,
    };
  });
  const teacherRows = [...teachers.values()]
    .map((t) => ({ ...t, classes: t.classes.size, subjects: t.subjects.size, heavy: t.lessons > HEAVY_WORKLOAD_LESSONS }))
    .sort((a, b) => b.lessons - a.lessons || a.name.localeCompare(b.name));
  return {
    ...base,
    year: yearSummary(year),
    canManage: base.canManage && !year.archivedAt,
    classes: out,
    teachers: teacherRows,
    summary: {
      classes: out.length,
      withoutClassTeacher: out.filter((c) => !c.classTeacher).length,
      unassignedSubjects: unassigned,
      teachers: teacherRows.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Subjects: list with the year's curriculum, offerings, delete
// ---------------------------------------------------------------------------

/** The school's subjects with, for one year, the grades that take each and how many classes have a teacher. */
export async function listSubjectsForYear(req, yearId) {
  const { db, schoolId } = req;
  const year = await resolveYear(db, schoolId, yearId);
  const [subjects, offerings, allocations, levels] = await Promise.all([
    db.subject.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }], include: { _count: { select: { classSubjects: { where: { teacherId: { not: null } } } } } } }),
    year ? db.subjectOffering.findMany({ where: { academicYearId: year.id }, select: { subjectId: true, levelId: true, isCompulsory: true } }) : [],
    year ? db.classSubject.findMany({ where: { class: { academicYearId: year.id, archivedAt: null } }, select: { subjectId: true, teacherId: true } }) : [],
    getSchoolLevels(db),
  ]);
  const levelName = new Map(levels.map((l) => [l.id, { name: l.name, sortOrder: l.sortOrder }]));
  return {
    year: yearSummary(year),
    subjects: subjects.map((s) => {
      const mine = offerings.filter((o) => o.subjectId === s.id).sort((a, b) => levelName.get(a.levelId).sortOrder - levelName.get(b.levelId).sortOrder);
      const taught = allocations.filter((a) => a.subjectId === s.id && a.teacherId);
      return {
        id: s.id,
        name: s.name,
        code: s.code,
        phase: s.phase,
        isActive: s.isActive,
        assignedCount: s._count.classSubjects,
        levels: mine.map((o) => ({ levelId: o.levelId, name: levelName.get(o.levelId).name, isCompulsory: o.isCompulsory })),
        classesTaught: taught.length,
        teachers: new Set(taught.map((t) => t.teacherId)).size,
      };
    }),
  };
}

/**
 * Replaces the grades that take a subject in one year. Removing a grade is
 * refused while a teacher still teaches the subject in one of its classes.
 */
export async function setSubjectOfferings(req, subjectId, data) {
  const { db, schoolId, user } = req;
  const [subject, year, levels] = await Promise.all([db.subject.findFirst({ where: { id: subjectId } }), resolveYear(db, schoolId, data.academicYearId), getSchoolLevels(db)]);
  if (!subject) throw notFound('Subject not found');
  assertYearOpen(year);
  for (const [i, l] of data.levels.entries()) {
    const level = levels.find((x) => x.id === l.levelId);
    if (!level) throw validation(`levels.${i}.levelId`, 'Choose a grade or form');
    if (!level.isActive) throw validation(`levels.${i}.levelId`, levelUnavailable(level));
    if (subject.phase && subject.phase !== level.phase) throw validation(`levels.${i}.levelId`, `${subject.name} is a ${ph(subject.phase)} subject: ${level.name} is ${ph(level.phase)}`);
  }
  if (data.levels.length && !subject.isActive) throw conflict('SUBJECT_INACTIVE', `${subject.name} is inactive. Make it active before adding it to grades.`);
  const keep = data.levels.map((l) => l.levelId);
  const inUse = await db.classSubject.findFirst({
    where: { subjectId, teacherId: { not: null }, class: { academicYearId: year.id, archivedAt: null, levelId: { notIn: keep } } },
    select: { class: { select: { name: true } } },
  });
  if (inUse) throw conflict('OFFERING_IN_USE', `A teacher still teaches ${subject.name} in ${inUse.class.name}. Remove that allocation before taking the subject off its grade.`);
  await db.$transaction([
    db.subjectOffering.deleteMany({ where: { academicYearId: year.id, subjectId, levelId: { notIn: keep } } }),
    ...data.levels.map((l) =>
      db.subjectOffering.upsert({
        where: { academicYearId_levelId_subjectId: { academicYearId: year.id, levelId: l.levelId, subjectId } },
        update: { isCompulsory: l.isCompulsory },
        create: { id: newId(), academicYearId: year.id, levelId: l.levelId, subjectId, isCompulsory: l.isCompulsory },
      }),
    ),
    log(db, user, 'subject.offerings_set', 'subject', subjectId, `${subject.name} in ${year.name}: ${data.levels.length ? `${data.levels.length} grade${data.levels.length === 1 ? '' : 's'}` : 'no grades'}`),
  ]);
  return listSubjectsForYear(req, year.id);
}

/** Deletes a subject never used anywhere; otherwise deactivate it (history stays). */
export async function deleteSubject(req, id) {
  const { db, schoolId, user } = req;
  const subject = await db.subject.findFirst({ where: { id }, include: { _count: { select: { classSubjects: true, offerings: true } } } });
  if (!subject) throw notFound('Subject not found');
  if (subject._count.classSubjects || subject._count.offerings) {
    throw conflict('SUBJECT_IN_USE', `${subject.name} is used by classes or grades. Make it inactive instead, so its history stays.`);
  }
  try {
    await db.$transaction([
      db.subject.delete({ where: { schoolId_id: { schoolId, id } } }),
      log(db, user, 'subject.deleted', 'subject', id, `Deleted the subject ${subject.name} (${subject.code})`),
    ]);
  } catch (err) {
    if (err?.code === 'P2003') throw conflict('SUBJECT_IN_USE', `${subject.name} is used elsewhere (exams or the timetable). Make it inactive instead.`);
    throw err;
  }
  return { id };
}

// ---------------------------------------------------------------------------
// Teacher allocations
// ---------------------------------------------------------------------------

/**
 * The allocation table for a year (teacher, staff number, subject, grade,
 * class, stream), per-teacher workload, and warnings: heavy workloads,
 * teachers away (on leave / suspended), and offered subjects nobody teaches.
 */
export async function listAllocations(req, query) {
  const { db, schoolId } = req;
  const year = await resolveYear(db, schoolId, query.academicYearId);
  if (!year) return { year: null, total: 0, rows: [], teachers: [], warnings: [], gaps: [] };
  const classWhere = { academicYearId: year.id, archivedAt: null, ...(query.levelId ? { levelId: query.levelId } : {}), ...(query.classId ? { id: query.classId } : {}) };
  const where = {
    teacherId: query.teacherId ?? { not: null },
    class: classWhere,
    ...(query.subjectId ? { subjectId: query.subjectId } : {}),
    ...(query.q
      ? {
          OR: [
            { subject: { name: { contains: query.q, mode: 'insensitive' } } },
            { class: { name: { contains: query.q, mode: 'insensitive' } } },
            { teacher: { OR: [{ firstName: { contains: query.q, mode: 'insensitive' } }, { lastName: { contains: query.q, mode: 'insensitive' } }, { staffNumber: { contains: query.q, mode: 'insensitive' } }] } },
          ],
        }
      : {}),
  };
  // Co-teachers appear as rows of their own (coTeacher: true), filtered the same way.
  const coWhere = {
    ...(query.teacherId ? { staffId: query.teacherId } : {}),
    classSubject: { class: classWhere, ...(query.subjectId ? { subjectId: query.subjectId } : {}) },
    ...(query.q
      ? {
          OR: [
            { classSubject: { subject: { name: { contains: query.q, mode: 'insensitive' } } } },
            { classSubject: { class: { name: { contains: query.q, mode: 'insensitive' } } } },
            { staff: { OR: [{ firstName: { contains: query.q, mode: 'insensitive' } }, { lastName: { contains: query.q, mode: 'insensitive' } }, { staffNumber: { contains: query.q, mode: 'insensitive' } }] } },
          ],
        }
      : {}),
  };
  const [main, co, classes, offerings, teachers] = await Promise.all([
    db.classSubject.findMany({
      where,
      select: {
        id: true,
        subject: { select: { id: true, name: true, code: true } },
        teacher: { select: { ...TEACHER_SELECT, status: true } },
        class: { select: { id: true, name: true, stream: true, level: { select: { id: true, name: true, sortOrder: true } } } },
      },
    }),
    db.classSubjectTeacher.findMany({
      where: coWhere,
      select: {
        id: true,
        staff: { select: { ...TEACHER_SELECT, status: true } },
        classSubject: { select: { subject: { select: { id: true, name: true, code: true } }, class: { select: { id: true, name: true, stream: true, level: { select: { id: true, name: true, sortOrder: true } } } } } },
      },
    }),
    db.schoolClass.findMany({ where: { academicYearId: year.id, archivedAt: null }, select: { id: true, name: true, levelId: true, classTeacherId: true, subjects: { select: { subjectId: true, teacherId: true } } } }),
    db.subjectOffering.findMany({ where: { academicYearId: year.id, subject: { isActive: true } }, select: { levelId: true, subject: { select: { id: true, name: true } } } }),
    db.classSubject.groupBy({ by: ['teacherId'], where: { teacherId: { not: null }, class: { academicYearId: year.id, archivedAt: null } }, _count: { _all: true } }),
  ]);
  const all = [
    ...main,
    ...co.map((r) => ({ id: r.id, coTeacher: true, teacher: r.staff, subject: r.classSubject.subject, class: r.classSubject.class })),
  ];
  all.sort((a, b) => staffName(a.teacher).localeCompare(staffName(b.teacher)) || a.class.level.sortOrder - b.class.level.sortOrder || a.class.name.localeCompare(b.class.name) || a.subject.name.localeCompare(b.subject.name));
  const start = (query.page - 1) * query.pageSize;

  // Per teacher: lessons (class-subject pairs), classes, class-teacher duties.
  const perTeacher = new Map();
  for (const r of all) {
    const t = perTeacher.get(r.teacher.id) ?? { ...teacherSummary(r.teacher), status: r.teacher.status, lessons: 0, classes: new Set(), subjects: new Set(), classTeacherOf: [] };
    t.lessons += 1;
    t.classes.add(r.class.id);
    t.subjects.add(r.subject.id);
    perTeacher.set(r.teacher.id, t);
  }
  for (const c of classes) {
    const t = perTeacher.get(c.classTeacherId);
    if (t) t.classTeacherOf.push(c.name);
  }
  const teacherRows = [...perTeacher.values()].map((t) => ({ ...t, classes: t.classes.size, subjects: t.subjects.size }));

  const warnings = [];
  for (const t of teachers) {
    if (t._count._all > HEAVY_WORKLOAD_LESSONS) {
      const row = teacherRows.find((x) => x.id === t.teacherId);
      if (row) warnings.push({ type: 'heavy_workload', teacherId: t.teacherId, message: `${row.name} teaches ${t._count._all} class-subjects this year (more than ${HEAVY_WORKLOAD_LESSONS}).` });
    }
  }
  for (const t of teacherRows) {
    if (t.status !== 'active') warnings.push({ type: 'teacher_unavailable', teacherId: t.id, message: `${t.name} is ${t.status.replace('_', ' ')} but still has ${t.lessons} class-subject${t.lessons === 1 ? '' : 's'}.` });
  }
  const gaps = [];
  if (!query.teacherId) {
    for (const c of classes) {
      if (query.classId && c.id !== query.classId) continue;
      if (query.levelId && c.levelId !== query.levelId) continue;
      for (const o of offerings.filter((x) => x.levelId === c.levelId)) {
        if (query.subjectId && o.subject.id !== query.subjectId) continue;
        if (!c.subjects.some((cs) => cs.subjectId === o.subject.id && cs.teacherId)) gaps.push({ classId: c.id, className: c.name, subjectId: o.subject.id, subjectName: o.subject.name });
      }
    }
  }

  return {
    year: yearSummary(year),
    total: all.length,
    page: query.page,
    pageSize: query.pageSize,
    rows: all.slice(start, start + query.pageSize).map((r) => ({
      id: r.id,
      coTeacher: Boolean(r.coTeacher),
      teacher: { ...teacherSummary(r.teacher), status: r.teacher.status },
      subject: r.subject,
      level: { id: r.class.level.id, name: r.class.level.name },
      class: { id: r.class.id, name: r.class.name },
      stream: r.class.stream,
    })),
    teachers: teacherRows,
    warnings,
    gaps: gaps.slice(0, 200),
    gapCount: gaps.length,
  };
}

/**
 * One teacher teaches the chosen subjects in the chosen classes (every
 * combination). Pairs the teacher already has are skipped; pairs another
 * teacher has need `replace`. A subject not yet in a class's grade for that
 * year is added to the grade (compulsory) so the curriculum stays complete.
 * Real period clashes need the Timetable module; until then the response
 * carries workload warnings instead.
 */
export async function addAllocations(req, data) {
  const { db, user } = req;
  const [teacher, classes, subjects, teaching] = await Promise.all([
    loadTeacher(db, data.teacherId),
    db.schoolClass.findMany({ where: { id: { in: data.classIds } }, include: { academicYear: true, level: true, classTeacher: { select: TEACHER_SELECT } } }),
    db.subject.findMany({ where: { id: { in: data.subjectIds } } }),
    loadTeachingSettings(db),
  ]);
  if (data.coTeach && !teaching.allowCoTeachers) throw conflict('CO_TEACHING_OFF', 'Your school gives each subject in a class one teacher. Turn on shared subjects under Settings → Academic Structure first.');
  if (classes.length !== new Set(data.classIds).size) throw validation('classIds', 'A chosen class no longer exists');
  if (subjects.length !== new Set(data.subjectIds).size) throw validation('subjectIds', 'A chosen subject no longer exists');
  for (const c of classes) {
    if (c.academicYear.archivedAt) throw validation('classIds', `${c.name} belongs to the archived year ${c.academicYear.name}`);
    if (c.archivedAt) throw validation('classIds', `${c.name} is archived`);
  }
  const inactive = subjects.find((s) => !s.isActive);
  if (inactive) throw validation('subjectIds', `${inactive.name} is inactive`);
  const pairs = [];
  for (const c of classes) {
    for (const s of subjects) {
      if (s.phase && s.phase !== c.level.phase) throw validation('subjectIds', `${s.name} is a ${ph(s.phase)} subject and ${c.name} is a ${ph(c.level.phase)} class`);
      pairs.push({ c, s });
    }
  }
  // Class-teacher duty (one class): taking it from another teacher needs `replace`.
  const ctClass = data.classTeacher ? classes[0] : null;
  const setClassTeacherToo = ctClass && ctClass.classTeacherId !== teacher.id;
  if (setClassTeacherToo && ctClass.classTeacherId && !data.replace) {
    throw conflict('CLASS_TEACHER_TAKEN', `${staffName(ctClass.classTeacher)} is already the class teacher of ${ctClass.name}. Choose “take over” to replace them.`);
  }
  const [existing, offerings] = await Promise.all([
    db.classSubject.findMany({ where: { classId: { in: data.classIds }, subjectId: { in: data.subjectIds } }, include: { teacher: { select: TEACHER_SELECT }, coTeachers: { select: { staffId: true } } } }),
    db.subjectOffering.findMany({ where: { academicYearId: { in: [...new Set(classes.map((c) => c.academicYearId))] }, subjectId: { in: data.subjectIds } } }),
  ]);
  const found = (c, s) => existing.find((e) => e.classId === c.id && e.subjectId === s.id);
  // Already teaching it (as main or co-teacher) = duplicate, skipped: never two rows for one teacher.
  const duplicates = pairs.filter(({ c, s }) => found(c, s)?.teacherId === teacher.id || found(c, s)?.coTeachers.some((x) => x.staffId === teacher.id));
  const taken = pairs.filter((p) => !duplicates.includes(p) && found(p.c, p.s)?.teacherId);
  if (taken.length && !data.replace && !data.coTeach) {
    const list = taken.map(({ c, s }) => `${s.name} in ${c.name} (${staffName(found(c, s).teacher)})`);
    throw conflict('ASSIGNMENT_TAKEN', `Already taught by another teacher: ${list.slice(0, 6).join(', ')}${list.length > 6 ? ` and ${list.length - 6} more` : ''}. Choose “take over” to reassign.`, {
      conflicts: taken.map(({ c, s }) => ({ classId: c.id, subjectId: s.id, teacher: staffName(found(c, s).teacher) })),
    });
  }
  const shared = data.coTeach ? taken : [];
  const todo = pairs.filter((p) => !duplicates.includes(p) && !shared.includes(p));
  const missingOfferings = new Map();
  for (const { c, s } of todo) {
    const key = `${c.academicYearId}:${c.levelId}:${s.id}`;
    if (!offerings.some((o) => o.academicYearId === c.academicYearId && o.levelId === c.levelId && o.subjectId === s.id)) {
      missingOfferings.set(key, { id: newId(), academicYearId: c.academicYearId, levelId: c.levelId, subjectId: s.id, isCompulsory: true });
    }
  }
  if (todo.length || shared.length || setClassTeacherToo) {
    const what = [
      ...(todo.length ? [`now teaches ${[...new Set(todo.map((p) => p.s.name))].join(', ')} in ${[...new Set(todo.map((p) => p.c.name))].join(', ')}`] : []),
      ...(shared.length ? [`shares ${shared.map(({ c, s }) => `${s.name} in ${c.name}`).join(', ')}`] : []),
      ...(setClassTeacherToo ? [`is class teacher of ${ctClass.name}`] : []),
    ];
    await db.$transaction([
      ...(missingOfferings.size ? [db.subjectOffering.createMany({ data: [...missingOfferings.values()], skipDuplicates: true })] : []),
      ...todo.map(({ c, s }) =>
        db.classSubject.upsert({
          where: { classId_subjectId: { classId: c.id, subjectId: s.id } },
          update: { teacherId: teacher.id },
          create: { classId: c.id, subjectId: s.id, teacherId: teacher.id },
          select: { id: true },
        }),
      ),
      ...(shared.length ? [db.classSubjectTeacher.createMany({ data: shared.map(({ c, s }) => ({ classSubjectId: found(c, s).id, staffId: teacher.id })), skipDuplicates: true })] : []),
      ...(setClassTeacherToo ? [db.schoolClass.updateMany({ where: { id: ctClass.id }, data: { classTeacherId: teacher.id } })] : []),
      log(db, user, 'allocation.added', 'staff', teacher.id, `${staffName(teacher)} ${what.join('; ')}`),
    ]);
  }
  const lessons = await db.classSubject.count({ where: { OR: [{ teacherId: teacher.id }, { coTeachers: { some: { staffId: teacher.id } } }], class: { academicYearId: { in: [...new Set(classes.map((c) => c.academicYearId))] }, archivedAt: null } } });
  const warnings = [];
  if (lessons > HEAVY_WORKLOAD_LESSONS) warnings.push(`${staffName(teacher)} now teaches ${lessons} class-subjects (more than ${HEAVY_WORKLOAD_LESSONS}).`);
  if (teacher.status !== 'active') warnings.push(`${staffName(teacher)} is ${teacher.status.replace('_', ' ')}.`);
  return { added: todo.length, skipped: duplicates.length, replaced: data.coTeach ? 0 : taken.length, shared: shared.length, classTeacherSet: Boolean(setClassTeacherToo), offeringsAdded: missingOfferings.size, lessons, warnings };
}

/** The teacher stops teaching that subject in that class; the class keeps the subject. */
export async function removeAllocation(req, classSubjectId) {
  const { db, user } = req;
  // A co-teacher row (ClassSubjectTeacher id, listed with coTeacher: true) comes off on its own.
  const co = await db.classSubjectTeacher.findFirst({
    where: { id: classSubjectId },
    include: { staff: { select: TEACHER_SELECT }, classSubject: { include: { subject: true, class: { include: { academicYear: true } } } } },
  });
  if (co) {
    const { subject, class: cls } = co.classSubject;
    assertYearOpen(cls.academicYear);
    await db.$transaction([
      db.classSubjectTeacher.deleteMany({ where: { id: co.id } }),
      log(db, user, 'allocation.co_teacher_removed', 'staff', co.staffId, `${staffName(co.staff)} no longer teaches ${subject.name} in ${cls.name} (${cls.academicYear.name})`),
    ]);
    return { id: co.id };
  }
  const a = await db.classSubject.findFirst({
    where: { id: classSubjectId, teacherId: { not: null } },
    include: { teacher: { select: TEACHER_SELECT }, subject: true, class: { include: { academicYear: true } } },
  });
  if (!a) throw notFound('Allocation not found');
  assertYearOpen(a.class.academicYear);
  await dropMainTeacher(db, user, a, `${staffName(a.teacher)} no longer teaches ${a.subject.name} in ${a.class.name} (${a.class.academicYear.name})`, 'staff', a.teacher.id);
  return { id: a.id };
}
