// Students: registration, profiles, guardians, class placement and history,
// archiving, photos and documents. Every function takes the request (req.db
// is the school-scoped client, so all reads and writes stay in the user's own
// school) and data already checked with the zod schemas in packages/shared.
import {
  COMMON_STREAMS,
  STUDENT_MEDICAL_FIELDS,
  WITHDRAWN_STATUSES,
  canSeeStudentDocuments,
  canManageStudentAccounts,
  canSeeStudentMedical,
  studentFullName,
} from '@smc/shared';
import { accountStatusOps, passwordResetOps, temporaryPassword, toAccount } from '../lib/accounts.js';
import { accountAuditOps, accountResult, accountsByEmail, initialPassword, initialPasswordMode, newAccountPlan, planGuardianAccounts } from '../lib/autoAccounts.js';
import { hashPassword } from '../lib/auth.js';
import { conflict, notFound } from '../lib/errors.js';
import { decodeDataUrl } from '../lib/files.js';
import { signFileToken } from '../lib/fileTokens.js';
import { newId } from '../lib/ids.js';
import { forSchool } from '../lib/tenant.js';
import { activeLevels, assertClassHasRoom, currentAcademicYear, getLevels, nextNumber, registrationSettings, resolvePlacement, validation, yearOf } from '../lib/placement.js';

export { currentAcademicYear, getLevels };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const toDate = (iso) => (iso ? new Date(`${iso}T00:00:00Z`) : null);
const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const studentNotFound = () => notFound('Student not found');
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The next admission number in the school's format, e.g. "DE01-2027-0043". */
export const nextAdmissionNumber = (db, opts) => nextNumber(db.student, 'admissionNumber', opts);

// ---------------------------------------------------------------------------
// Shapes returned by the API
// ---------------------------------------------------------------------------

export function photoUrl(schoolId, studentId, photo) {
  if (!photo) return null;
  const v = new Date(photo.updatedAt).getTime().toString(36);
  return `/students/${studentId}/photo?v=${v}&token=${signFileToken(schoolId, `photo:${studentId}`)}`;
}

export function classInfo(enrollment) {
  if (!enrollment) return null;
  return {
    id: enrollment.class.id,
    name: enrollment.class.name,
    levelId: enrollment.class.levelId,
    stream: enrollment.class.stream,
    academicYear: enrollment.academicYear.name,
  };
}

const guardianName = (g) => [g.title, g.firstName, g.lastName].filter(Boolean).join(' ');

function toSummary(schoolId, s) {
  const link = s.guardians[0];
  return {
    id: s.id,
    admissionNumber: s.admissionNumber,
    firstName: s.firstName,
    middleName: s.middleName,
    lastName: s.lastName,
    gender: s.gender,
    status: s.status,
    admissionDate: isoDay(s.admissionDate),
    archivedAt: s.archivedAt,
    photoUrl: photoUrl(schoolId, s.id, s.photo),
    currentClass: classInfo(s.enrollments[0]),
    primaryGuardian: link
      ? { id: link.guardian.id, name: guardianName(link.guardian), phone: link.guardian.phone, relationship: link.relationship }
      : null,
  };
}

const SUMMARY_INCLUDE = {
  photo: { select: { updatedAt: true } },
  enrollments: {
    orderBy: { academicYear: { startDate: 'desc' } },
    take: 1,
    include: { class: { select: { id: true, name: true, levelId: true, stream: true } }, academicYear: { select: { name: true } } },
  },
  guardians: {
    orderBy: [{ isPrimary: 'desc' }, { isEmergencyContact: 'desc' }],
    take: 1,
    include: { guardian: { select: { id: true, title: true, firstName: true, lastName: true, phone: true } } },
  },
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** Figures for the Students dashboard cards. */
export async function getStudentStats(req) {
  const { db } = req;
  const startOfYear = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const [byStatus, withdrawn, newAdmissions] = await Promise.all([
    db.student.groupBy({ by: ['status'], where: { archivedAt: null }, _count: { _all: true } }),
    db.student.count({ where: { status: { in: [...WITHDRAWN_STATUSES] } } }),
    db.student.count({ where: { archivedAt: null, admissionDate: { gte: startOfYear } } }),
  ]);
  const count = (status) => byStatus.find((r) => r.status === status)?._count._all ?? 0;
  return {
    total: byStatus.reduce((n, r) => n + r._count._all, 0),
    active: count('active'),
    newAdmissions,
    newAdmissionsSince: isoDay(startOfYear),
    withdrawn,
  };
}

/** Choices for the student forms and filters. */
export async function getStudentOptions(req) {
  const { db, schoolId, school } = req;
  const [levels, registration, years, classes] = await Promise.all([
    activeLevels(db),
    registrationSettings(db, schoolId),
    db.academicYear.findMany({ where: { archivedAt: null }, orderBy: { startDate: 'desc' }, select: { id: true, name: true } }),
    db.schoolClass.findMany({ select: { stream: true }, distinct: ['stream'] }),
  ]);
  const current = currentAcademicYear(registration);
  const yearNames = [...new Set([current, ...years.map((y) => y.name)])];
  const streams = [...new Set([...COMMON_STREAMS, ...classes.map((c) => c.stream).filter(Boolean)])];
  return {
    levels,
    academicYears: yearNames,
    currentAcademicYear: current,
    streams,
    admissionNumberFormat: registration.admissionNumberFormat,
    registrationOpen: registration.studentRegistrationOpen,
    schoolCode: school.code,
  };
}

export async function previewAdmissionNumber(req, academicYear) {
  const { db, schoolId, school } = req;
  const registration = await registrationSettings(db, schoolId);
  const year = yearOf(academicYear ?? currentAcademicYear(registration), new Date().toISOString());
  return nextAdmissionNumber(db, { format: registration.admissionNumberFormat, code: school.code, year });
}

function searchFilter(q) {
  const words = q.split(/\s+/).filter(Boolean).slice(0, 5);
  return words.map((w) => ({
    OR: [
      { firstName: { contains: w, mode: 'insensitive' } },
      { middleName: { contains: w, mode: 'insensitive' } },
      { lastName: { contains: w, mode: 'insensitive' } },
      { admissionNumber: { contains: w, mode: 'insensitive' } },
      { nationalId: { contains: w, mode: 'insensitive' } },
      { guardians: { some: { guardian: { OR: [{ phone: { contains: w } }, { lastName: { contains: w, mode: 'insensitive' } }] } } } },
    ],
  }));
}

const SORTS = {
  name: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
  admissionNumber: [{ admissionNumber: 'asc' }],
  recent: [{ admissionDate: 'desc' }, { createdAt: 'desc' }],
};

/** The student directory: search, filters, sort and pages. */
export async function listStudents(req, query) {
  const { db, schoolId } = req;
  const where = {
    ...(query.archived === 'false' ? { archivedAt: null } : query.archived === 'true' ? { archivedAt: { not: null } } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.gender ? { gender: query.gender } : {}),
  };
  const and = [];
  if (query.q) and.push(...searchFilter(query.q));
  if (query.levelId || query.stream) {
    const year = query.academicYear ?? currentAcademicYear(await registrationSettings(db, schoolId));
    and.push({
      enrollments: {
        some: {
          academicYear: { name: year.replace(/\s+/g, '') },
          class: {
            ...(query.levelId ? { levelId: query.levelId } : {}),
            ...(query.stream ? { stream: { equals: query.stream, mode: 'insensitive' } } : {}),
          },
        },
      },
    });
  } else if (query.academicYear) {
    and.push({ enrollments: { some: { academicYear: { name: query.academicYear.replace(/\s+/g, '') } } } });
  }
  if (and.length) where.AND = and;

  const [total, rows] = await Promise.all([
    db.student.count({ where }),
    db.student.findMany({
      where,
      orderBy: SORTS[query.sort],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      include: SUMMARY_INCLUDE,
    }),
  ]);
  return { students: rows.map((s) => toSummary(schoolId, s)), page: query.page, pageSize: query.pageSize, total };
}

/** A full student profile. Medical information and documents only for roles that may see them. */
export async function getStudent(req, id) {
  const { db, schoolId, user } = req;
  const medical = canSeeStudentMedical(user.role);
  const documents = canSeeStudentDocuments(user.role);

  const s = await db.student.findUnique({
    where: { schoolId_id: { schoolId, id } },
    include: {
      photo: { select: { updatedAt: true } },
      user: { select: { id: true, email: true, username: true, role: true, isActive: true, mustChangePassword: true, lastLoginAt: true, createdAt: true } },
      guardians: { orderBy: [{ isPrimary: 'desc' }, { isEmergencyContact: 'desc' }], include: { guardian: true } },
      enrollments: {
        orderBy: { academicYear: { startDate: 'desc' } },
        include: { class: { select: { id: true, name: true, levelId: true, stream: true } }, academicYear: { select: { name: true } } },
      },
      transfers: {
        orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          academicYear: { select: { name: true } },
          fromClass: { select: { name: true } },
          toClass: { select: { name: true } },
          transferredBy: { select: { firstName: true, lastName: true } },
        },
      },
      ...(documents
        ? { documents: { orderBy: { createdAt: 'desc' }, select: { id: true, type: true, title: true, fileName: true, mimeType: true, byteSize: true, createdAt: true, uploadedBy: { select: { firstName: true, lastName: true } } } } }
        : {}),
    },
  });
  if (!s) throw studentNotFound();

  return {
    id: s.id,
    admissionNumber: s.admissionNumber,
    firstName: s.firstName,
    middleName: s.middleName,
    lastName: s.lastName,
    gender: s.gender,
    dateOfBirth: isoDay(s.dateOfBirth),
    nationality: s.nationality,
    nationalId: s.nationalId,
    birthCertNumber: s.birthCertNumber,
    address: s.address,
    admissionDate: isoDay(s.admissionDate),
    previousSchool: s.previousSchool,
    status: s.status,
    archivedAt: s.archivedAt,
    archiveReason: s.archiveReason,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    photoUrl: photoUrl(schoolId, s.id, s.photo),
    currentClass: classInfo(s.enrollments[0]),
    /** One row per academic year: the class the student is in (or ended the year in). */
    enrollments: s.enrollments.map(classInfo),
    /** Every placement: admission, transfers and moves to a new year. Newest first. */
    classHistory: s.transfers.map((t) => ({
      id: t.id,
      academicYear: t.academicYear.name,
      fromClass: t.fromClass?.name ?? null,
      toClass: t.toClass.name,
      reason: t.reason,
      effectiveDate: isoDay(t.effectiveDate),
      by: t.transferredBy ? `${t.transferredBy.firstName} ${t.transferredBy.lastName}` : null,
      createdAt: t.createdAt,
    })),
    guardians: s.guardians.map(({ guardian: g, relationship, isPrimary, isEmergencyContact }) => ({
      id: g.id,
      title: g.title,
      firstName: g.firstName,
      lastName: g.lastName,
      relationship,
      phone: g.phone,
      altPhone: g.altPhone,
      email: g.email,
      address: g.address,
      occupation: g.occupation,
      isPrimary,
      isEmergencyContact,
      hasAccount: Boolean(g.userId),
    })),
    /** The student's own sign-in account: full details for admins, only whether it is on for other staff, null when none. */
    account: s.user ? (canManageStudentAccounts(user.role) ? toAccount(s.user) : { isActive: s.user.isActive }) : null,
    /** null when the signed-in role may not see medical information. */
    medical: medical ? Object.fromEntries(STUDENT_MEDICAL_FIELDS.map((k) => [k, s[k]])) : null,
    /** null when the signed-in role may not see documents. */
    documents: documents
      ? s.documents.map((d) => ({
          id: d.id,
          type: d.type,
          title: d.title,
          fileName: d.fileName,
          mimeType: d.mimeType,
          byteSize: d.byteSize,
          createdAt: d.createdAt,
          uploadedBy: d.uploadedBy ? `${d.uploadedBy.firstName} ${d.uploadedBy.lastName}` : null,
          url: `/students/${s.id}/documents/${d.id}/file?token=${signFileToken(schoolId, `doc:${d.id}`)}`,
        }))
      : null,
  };
}

/** Existing guardians of this school (to link a sibling's parent). */
export async function searchGuardians(req, q) {
  const { db } = req;
  const words = (q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 4);
  if (!words.length) return [];
  const rows = await db.guardian.findMany({
    where: {
      AND: words.map((w) => ({
        OR: [
          { firstName: { contains: w, mode: 'insensitive' } },
          { lastName: { contains: w, mode: 'insensitive' } },
          { phone: { contains: w } },
          { email: { contains: w, mode: 'insensitive' } },
        ],
      })),
    },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    take: 10,
    include: { students: { take: 3, include: { student: { select: { firstName: true, lastName: true } } } } },
  });
  return rows.map((g) => ({
    id: g.id,
    title: g.title,
    firstName: g.firstName,
    lastName: g.lastName,
    phone: g.phone,
    altPhone: g.altPhone,
    email: g.email,
    address: g.address,
    occupation: g.occupation,
    children: g.students.map((l) => `${l.student.firstName} ${l.student.lastName}`),
  }));
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

const GUARDIAN_FIELDS = ['firstName', 'lastName', 'phone', 'altPhone', 'email', 'address', 'occupation'];
const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));

/**
 * Guardian writes for a student: updates for existing guardians, one
 * createMany for new ones, and the links. Existing ids must be this school's.
 */
async function guardianOps(db, studentId, guardians, userIds = []) {
  const existingIds = guardians.filter((g) => g.id).map((g) => g.id);
  if (existingIds.length) {
    const found = await db.guardian.findMany({ where: { id: { in: existingIds } }, select: { id: true } });
    if (found.length !== existingIds.length) throw validation('guardians', 'A selected guardian no longer exists. Remove it and add them again.');
  }
  const withIds = guardians.map((g) => ({ ...g, id: g.id ?? newId(), isNew: !g.id }));
  // Exactly one main contact: the one chosen, else the first.
  const primaryIndex = Math.max(0, withIds.findIndex((g) => g.isPrimary));

  const ops = withIds.filter((g) => !g.isNew).map((g) => db.guardian.update({ where: { id: g.id }, data: pick(g, GUARDIAN_FIELDS) }));
  const created = withIds.filter((g) => g.isNew);
  if (created.length) {
    ops.push(db.guardian.createMany({ data: created.map((g) => ({ id: g.id, ...pick(g, GUARDIAN_FIELDS), userId: userIds[withIds.indexOf(g)] ?? null })) }));
  }
  const links = withIds.map((g, i) => ({
    studentId,
    guardianId: g.id,
    relationship: g.relationship,
    isPrimary: i === primaryIndex,
    isEmergencyContact: g.isEmergencyContact,
  }));
  return { ops, links, guardianIds: withIds.map((g) => g.id) };
}

function personalData(data) {
  return {
    firstName: data.firstName,
    middleName: data.middleName,
    lastName: data.lastName,
    gender: data.gender,
    dateOfBirth: toDate(data.dateOfBirth),
    nationality: data.nationality,
    nationalId: data.nationalId,
    birthCertNumber: data.birthCertNumber,
    address: data.address,
    admissionDate: toDate(data.admissionDate),
    previousSchool: data.previousSchool,
  };
}

const medicalData = (data) => Object.fromEntries(STUDENT_MEDICAL_FIELDS.map((k) => [k, data[k]]));

const log = (db, user, action, studentId, summary) =>
  db.activityLog.create({ data: { actorId: user.id, action, entity: 'student', entityId: studentId, summary: clip(summary, 255) } });

/** Unique-violation on admissionNumber / nationalId -> a field error the form can show. */
function uniqueError(err) {
  if (err?.code !== 'P2002') return null;
  const target = String(err.meta?.target ?? '');
  if (target.includes('admissionNumber')) return conflict('ALREADY_EXISTS', 'That admission number is already in use', { fields: ['admissionNumber'] });
  if (target.includes('nationalId')) return conflict('ALREADY_EXISTS', 'Another student already has that national ID', { fields: ['nationalId'] });
  // A sign-in email taken a moment ago by someone else (checked just before).
  if (target.includes('email')) return conflict('ALREADY_EXISTS', 'One of the sign-in emails was just taken by another account. Check the emails and try again.');
  return null;
}

/** Registers a student: details, guardians, class placement, history entry and photo, all or nothing. */
export async function createStudent(req, data) {
  const { db, schoolId, school, user } = req;
  const registration = await registrationSettings(db, schoolId);
  if (!registration.studentRegistrationOpen) {
    throw conflict('REGISTRATION_CLOSED', 'Student registration is closed. An admin can open it in Settings → Registration.');
  }
  const placement = await resolvePlacement(db, schoolId, data.placement);
  await assertClassHasRoom(db, placement.cls);

  const id = newId();
  const name = studentFullName(data);

  // Sign-in accounts made with the registration (lib/autoAccounts.js): the
  // student's own (with a login email) and new guardians' parent accounts.
  const mode = await initialPasswordMode(db, schoolId);
  let studentAccount = null;
  if (data.accountEmail) {
    const taken = (await accountsByEmail(db, [data.accountEmail])).get(data.accountEmail);
    if (taken) {
      throw conflict('ALREADY_EXISTS', `That login email already belongs to ${taken.firstName} ${taken.lastName}'s account. Use the student's own email, or leave it empty.`, { fields: ['accountEmail'] });
    }
    studentAccount = await newAccountPlan({ email: data.accountEmail, firstName: data.firstName, lastName: data.lastName, role: 'student', mode });
  }
  const newGuardians = data.guardians.map((g, i) => ({ ...g, key: `new-${i}` })).filter((g) => !g.id);
  const guardianPlans = await planGuardianAccounts(db, newGuardians, mode);
  const guardianUserIds = data.guardians.map((g, i) => (g.id ? null : guardianPlans.get(`new-${i}`)?.userId ?? null));
  const accountResults = [
    studentAccount
      ? accountResult({ person: 'student', personId: id, name, role: 'student', email: data.accountEmail, status: 'created', userId: studentAccount.userId, temporaryPassword: studentAccount.password })
      : accountResult({ person: 'student', personId: id, name, role: 'student', status: 'missing_email', message: 'No login email: add one on the student profile (Sign-in account) to create their account.' }),
    ...newGuardians.map((g) => guardianPlans.get(g.key).result),
  ];
  const accountOps = [
    ...(studentAccount ? [studentAccount.create(db)] : []),
    ...newGuardians.map((g) => guardianPlans.get(g.key).op?.(db)).filter(Boolean),
  ];

  const { ops: gOps, links, guardianIds } = await guardianOps(db, id, data.guardians, guardianUserIds);
  // Guardian results carry the real guardian ids (for links to their profiles).
  data.guardians.forEach((g, i) => {
    if (!g.id) guardianPlans.get(`new-${i}`).result.personId = guardianIds[i];
  });
  const photo = data.photo ? decodeDataUrl(data.photo, 'photo') : null;
  const year = yearOf(data.placement.academicYear, data.admissionDate);

  // An automatic number may collide with one taken a moment ago: try again.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const admissionNumber =
      data.admissionNumber ?? (await nextAdmissionNumber(db, { format: registration.admissionNumberFormat, code: school.code, year }));
    try {
      await db.$transaction([
        ...accountOps,
        ...gOps,
        db.student.create({
          data: {
            id,
            admissionNumber,
            userId: studentAccount?.userId ?? null,
            ...personalData(data),
            status: data.status,
            ...(canSeeStudentMedical(user.role) ? medicalData(data) : {}),
          },
        }),
        db.studentGuardian.createMany({ data: links }),
        db.enrollment.create({ data: { studentId: id, classId: placement.cls.id, academicYearId: placement.year.id } }),
        db.classTransfer.create({
          data: {
            studentId: id,
            academicYearId: placement.year.id,
            toClassId: placement.cls.id,
            reason: 'Admitted',
            effectiveDate: toDate(data.admissionDate),
            transferredById: user.id,
          },
        }),
        ...(photo ? [db.studentPhoto.create({ data: { studentId: id, ...photo } })] : []),
        log(db, user, 'student.created', id, `Registered ${name} (${admissionNumber}) in ${placement.cls.name}`),
        ...accountAuditOps(db, user, accountResults, `${name} (${admissionNumber})`),
      ]);
      return { id, admissionNumber, accounts: accountResults, schoolCode: school.code.toUpperCase() };
    } catch (err) {
      const autoNumberTaken = !data.admissionNumber && err?.code === 'P2002' && String(err.meta?.target ?? '').includes('admissionNumber');
      if (autoNumberTaken && attempt < 3) continue;
      throw uniqueError(err) ?? err;
    }
  }
  throw conflict('ALREADY_EXISTS', 'Could not number the student. Please try again.');
}

async function loadStudent(db, schoolId, id, include) {
  const s = await db.student.findUnique({ where: { schoolId_id: { schoolId, id } }, ...(include ? { include } : {}) });
  if (!s) throw studentNotFound();
  return s;
}

/** Updates details, guardians, medical (if allowed) and photo. The class changes with transferStudent. */
export async function updateStudent(req, id, data) {
  const { db, schoolId, user } = req;
  const current = await loadStudent(db, schoolId, id);
  const { ops: gOps, links } = await guardianOps(db, id, data.guardians);

  let photoOps = [];
  if (data.photo === null) photoOps = [db.studentPhoto.deleteMany({ where: { studentId: id } })];
  else if (data.photo) {
    const photo = decodeDataUrl(data.photo, 'photo');
    photoOps = [db.studentPhoto.upsert({ where: { schoolId_studentId: { schoolId, studentId: id } }, update: photo, create: { studentId: id, ...photo }, select: { updatedAt: true } })];
  }

  try {
    await db.$transaction([
      db.student.update({
        where: { schoolId_id: { schoolId, id } },
        data: {
          admissionNumber: data.admissionNumber,
          ...personalData(data),
          // Archived students keep their archive status until restored.
          ...(current.archivedAt ? {} : { status: data.status }),
          ...(canSeeStudentMedical(user.role) ? medicalData(data) : {}),
        },
      }),
      ...gOps,
      db.studentGuardian.deleteMany({ where: { studentId: id } }),
      db.studentGuardian.createMany({ data: links }),
      // A guardian taken off this student is kept: they are a record of their
      // own (Parents & Guardians) and may have other children or an account.
      ...photoOps,
      log(db, user, 'student.updated', id, `Updated ${studentFullName(data)} (${data.admissionNumber})`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return getStudent(req, id);
}

/** Admins and teachers: medical information only. */
export async function updateStudentMedical(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStudent(db, schoolId, id);
  await db.$transaction([
    db.student.update({ where: { schoolId_id: { schoolId, id } }, data: medicalData(data) }),
    log(db, user, 'student.medical_updated', id, `Updated medical information for ${studentFullName(s)}`),
  ]);
  return Object.fromEntries(STUDENT_MEDICAL_FIELDS.map((k) => [k, data[k]]));
}

/** Moves a student to another class (this year or another year) and records it in the history. */
export async function transferStudent(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStudent(db, schoolId, id);
  if (s.archivedAt) throw conflict('STUDENT_ARCHIVED', 'Restore this student before moving them to a class.');

  const { year, cls } = await resolvePlacement(db, schoolId, data, '');
  const existing = await db.enrollment.findUnique({ where: { studentId_academicYearId: { studentId: id, academicYearId: year.id } } });
  if (existing?.classId === cls.id) throw validation('levelId', `${studentFullName(s)} is already in ${cls.name} for ${year.name}.`);
  await assertClassHasRoom(db, cls, { path: 'levelId', excludeStudentId: id });

  await db.$transaction([
    existing
      ? db.enrollment.update({ where: { id: existing.id }, data: { classId: cls.id, academicYearId: year.id } })
      : db.enrollment.create({ data: { studentId: id, classId: cls.id, academicYearId: year.id } }),
    db.classTransfer.create({
      data: {
        studentId: id,
        academicYearId: year.id,
        fromClassId: existing?.classId ?? null,
        toClassId: cls.id,
        reason: data.reason,
        effectiveDate: toDate(data.effectiveDate ?? new Date().toISOString().slice(0, 10)),
        transferredById: user.id,
      },
    }),
    log(db, user, 'student.transferred', id, `Moved ${studentFullName(s)} to ${cls.name} (${year.name})`),
  ]);
  return getStudent(req, id);
}

export async function archiveStudent(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStudent(db, schoolId, id);
  if (s.archivedAt) throw conflict('STUDENT_ARCHIVED', 'This student is already archived.');
  await db.$transaction([
    db.student.update({ where: { schoolId_id: { schoolId, id } }, data: { status: data.status, archivedAt: new Date(), archiveReason: data.reason } }),
    log(db, user, 'student.archived', id, `Archived ${studentFullName(s)} (${data.status})`),
  ]);
  return getStudent(req, id);
}

export async function restoreStudent(req, id) {
  const { db, schoolId, user } = req;
  const s = await loadStudent(db, schoolId, id);
  if (!s.archivedAt) throw conflict('STUDENT_NOT_ARCHIVED', 'This student is not archived.');
  await db.$transaction([
    db.student.update({ where: { schoolId_id: { schoolId, id } }, data: { status: 'active', archivedAt: null, archiveReason: null } }),
    log(db, user, 'student.restored', id, `Restored ${studentFullName(s)}`),
  ]);
  return getStudent(req, id);
}

// ---------------------------------------------------------------------------
// Student sign-in accounts (role student, linked by Student.userId; admins only)
// ---------------------------------------------------------------------------

/** Email / username clashes -> a field error the account form can show. */
function accountUniqueError(err) {
  if (err?.code !== 'P2002') return null;
  const target = String(err.meta?.target ?? '');
  if (target.includes('email')) return conflict('ALREADY_EXISTS', 'Another account in this school already uses that email', { fields: ['email'] });
  if (target.includes('username')) return conflict('ALREADY_EXISTS', 'Another account in this school already uses that username', { fields: ['username'] });
  if (target.includes('userId')) return conflict('ACCOUNT_EXISTS', 'This student already has a sign-in account.');
  return null;
}

async function loadStudentAccount(db, schoolId, id) {
  const s = await loadStudent(db, schoolId, id, { user: true });
  if (!s.user) throw notFound('This student has no sign-in account');
  return s;
}

/**
 * Creates the student's own sign-in account (role student, this school). With
 * no password typed, the first password is their surname in small letters; it
 * is stored only as a hash and must be changed at first sign-in.
 */
export async function createStudentAccount(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStudent(db, schoolId, id);
  if (s.archivedAt) throw conflict('STUDENT_ARCHIVED', 'Restore this student before giving them an account.');
  if (s.userId) throw conflict('ACCOUNT_EXISTS', 'This student already has a sign-in account.');
  const generated = data.password ? null : initialPassword(await initialPasswordMode(db, schoolId), s.lastName);
  const passwordHash = await hashPassword(data.password ?? generated);
  const userId = newId();
  try {
    await db.$transaction([
      db.user.create({
        data: { id: userId, email: data.email, username: data.username, firstName: s.firstName, lastName: s.lastName, role: 'student', passwordHash, mustChangePassword: true },
      }),
      db.student.update({ where: { schoolId_id: { schoolId, id } }, data: { userId } }),
      log(db, user, 'student.account_created', id, `Created a student account for ${studentFullName(s)} (${data.email})`),
    ]);
  } catch (err) {
    throw accountUniqueError(err) ?? err;
  }
  const account = await db.user.findFirst({ where: { id: userId } });
  return { account: toAccount(account), temporaryPassword: generated };
}

/** Email, username, and switching the account on or off (off signs it out everywhere). */
export async function updateStudentAccount(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStudentAccount(db, schoolId, id);
  const account = s.user;
  if (data.isActive === true && s.archivedAt) throw conflict('STUDENT_ARCHIVED', 'Restore this student before switching their account on.');
  const changes = [];
  if (data.isActive !== undefined && data.isActive !== account.isActive) changes.push(data.isActive ? 'activated' : 'deactivated');
  if (data.email && data.email !== account.email) changes.push('email changed');
  if (data.username !== undefined && data.username !== account.username) changes.push('username changed');
  try {
    await db.$transaction([
      db.user.update({
        where: { schoolId_id: { schoolId, id: account.id } },
        data: {
          ...(data.email ? { email: data.email } : {}),
          ...(data.username !== undefined ? { username: data.username } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(data.isActive === false && account.isActive ? { tokenVersion: { increment: 1 } } : {}),
        },
      }),
      ...accountStatusOps(db, { actor: user, target: account, isActive: data.isActive, source: 'student' }),
      log(db, user, 'student.account_updated', id, `Student account of ${studentFullName(s)}: ${changes.join(', ') || 'no changes'}`),
    ]);
  } catch (err) {
    throw accountUniqueError(err) ?? err;
  }
  const updated = await db.user.findFirst({ where: { id: account.id } });
  return { account: toAccount(updated) };
}

/** Password back to the surname (or a typed one): signs the student out everywhere; they choose their own at next sign-in. */
export async function resetStudentPassword(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStudentAccount(db, schoolId, id);
  const generated = data.password ? null : temporaryPassword();
  await db.$transaction([
    db.user.update({
      where: { schoolId_id: { schoolId, id: s.user.id } },
      data: { passwordHash: await hashPassword(data.password ?? generated), mustChangePassword: true, tokenVersion: { increment: 1 } },
    }),
    ...passwordResetOps(db, { actor: user, target: s.user, method: data.password ? 'typed' : 'generated', source: 'student' }),
    log(db, user, 'student.password_reset', id, `Reset the account password of ${studentFullName(s)}`),
  ]);
  return { temporaryPassword: generated };
}

// ---------------------------------------------------------------------------
// Photos and documents
// ---------------------------------------------------------------------------

export async function addStudentDocument(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStudent(db, schoolId, id);
  const file = decodeDataUrl(data.file, 'file');
  const docId = newId();
  const [doc] = await db.$transaction([
    db.studentDocument.create({
      data: { id: docId, studentId: id, type: data.type, title: data.title, fileName: data.fileName, uploadedById: user.id, ...file },
      select: { id: true, type: true, title: true, fileName: true, mimeType: true, byteSize: true, createdAt: true },
    }),
    log(db, user, 'student.document_added', id, `Added "${data.title}" to ${studentFullName(s)}'s documents`),
  ]);
  return {
    ...doc,
    uploadedBy: `${user.firstName} ${user.lastName}`,
    url: `/students/${id}/documents/${docId}/file?token=${signFileToken(schoolId, `doc:${docId}`)}`,
  };
}

export async function deleteStudentDocument(req, id, docId) {
  const { db, schoolId, user } = req;
  const doc = await db.studentDocument.findFirst({ where: { id: docId, studentId: id }, select: { id: true, title: true } });
  if (!doc) throw notFound('Document not found');
  await db.$transaction([
    db.studentDocument.delete({ where: { schoolId_id: { schoolId, id: docId } } }),
    log(db, user, 'student.document_deleted', id, `Deleted "${doc.title}" from a student's documents`),
  ]);
}

/** For the signed photo URL: the school id comes from the verified token, never the URL. */
export function getStudentPhoto(schoolId, studentId) {
  return forSchool(schoolId).studentPhoto.findUnique({
    where: { schoolId_studentId: { schoolId, studentId } },
    select: { mimeType: true, data: true, updatedAt: true },
  });
}

export function getStudentDocumentFile(schoolId, studentId, docId) {
  return forSchool(schoolId).studentDocument.findFirst({
    where: { studentId, id: docId },
    select: { mimeType: true, data: true, fileName: true },
  });
}
