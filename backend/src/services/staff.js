// Teachers & Staff: employee records, departments, employment history,
// teaching assignments (subjects, classes, class teachers), photos, documents
// and sign-in accounts. Every function takes the request (req.db is the
// school-scoped client) and data already checked with the zod schemas in
// packages/shared/src/staff.js. Only admins reach these (routes/staff.js).
import {
  COMMON_STREAMS,
  DEFAULT_STAFF_NUMBER_FORMAT,
  EMPLOYMENT_TYPE_LABELS,
  INACTIVE_STAFF_STATUSES,
  STAFF_ACCOUNT_ROLES,
  ACCOUNT_MANAGER_ROLES,
  ROLE_LABELS,
  canGrantRole,
  STAFF_STATUS_LABELS,
  STAFF_TYPE_LABELS,
  SUGGESTED_DEPARTMENTS,
  staffFullName,
  staffSystemRole,
  SCHOOL_PHASE_LABELS,
} from '@smc/shared';
import { accountStatusOps, passwordResetOps, temporaryPassword, toAccount } from '../lib/accounts.js';
import { accountAuditOps, accountResult, accountsByEmail, initialPassword, initialPasswordMode, newAccountPlan } from '../lib/autoAccounts.js';
import { hashPassword } from '../lib/auth.js';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { decodeDataUrl } from '../lib/files.js';
import { signFileToken } from '../lib/fileTokens.js';
import { newId } from '../lib/ids.js';
import { activeLevels, currentAcademicYear, getLevels, nextNumber, registrationSettings, resolvePlacement, validation, yearOf } from '../lib/placement.js';
import { forSchool } from '../lib/tenant.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const toDate = (iso) => (iso ? new Date(`${iso}T00:00:00Z`) : null);
const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const todayIso = () => new Date().toISOString().slice(0, 10);
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const staffNotFound = () => notFound('Staff member not found');
const personName = (p) => (p ? [p.title, p.firstName, p.lastName].filter(Boolean).join(' ') : null);

const log = (db, user, action, staffId, summary) =>
  db.activityLog.create({ data: { actorId: user.id, action, entity: 'staff', entityId: staffId, summary: clip(summary, 255) } });

const historyEntry = (db, user, staffId, action, summary, effectiveDate = todayIso()) =>
  db.staffHistory.create({
    data: { staffId, action, summary: clip(summary, 255), effectiveDate: toDate(effectiveDate), actorId: user.id },
  });

function photoUrl(schoolId, staffId, photo) {
  if (!photo) return null;
  const v = new Date(photo.updatedAt).getTime().toString(36);
  return `/staff/${staffId}/photo?v=${v}&token=${signFileToken(schoolId, `staffphoto:${staffId}`)}`;
}
const documentUrl = (schoolId, staffId, docId) => `/staff/${staffId}/documents/${docId}/file?token=${signFileToken(schoolId, `staffdoc:${docId}`)}`;

async function loadStaff(db, schoolId, id, include) {
  const s = await db.staff.findUnique({ where: { schoolId_id: { schoolId, id } }, ...(include ? { include } : {}) });
  if (!s) throw staffNotFound();
  return s;
}

/** Unique violations -> a field error the form can show. */
function uniqueError(err) {
  if (err?.code !== 'P2002') return null;
  const target = String(err.meta?.target ?? '');
  if (target.includes('staffNumber')) return conflict('ALREADY_EXISTS', 'That staff number is already in use', { fields: ['staffNumber'] });
  if (target.includes('nationalId')) return conflict('ALREADY_EXISTS', 'Another staff member already has that national ID', { fields: ['nationalId'] });
  if (target.includes('email')) return conflict('ALREADY_EXISTS', 'Another account in this school already uses that email', { fields: ['email'] });
  if (target.includes('username')) return conflict('ALREADY_EXISTS', 'Another account in this school already uses that username', { fields: ['username'] });
  if (target.includes('name')) return conflict('ALREADY_EXISTS', 'A department with that name already exists', { fields: ['name'] });
  return null;
}

/** A department may be chosen only if it exists in this school (and is active, unless unchanged). */
async function checkDepartment(db, departmentId, currentId = null) {
  if (!departmentId) return null;
  const dept = await db.department.findFirst({ where: { id: departmentId }, select: { id: true, name: true, isActive: true } });
  if (!dept) throw validation('departmentId', 'Choose a department from the list');
  if (!dept.isActive && dept.id !== currentId) throw validation('departmentId', `${dept.name} is inactive. Activate it first or choose another department.`);
  return dept;
}

// ---------------------------------------------------------------------------
// Shapes returned by the API
// ---------------------------------------------------------------------------

const SUMMARY_INCLUDE = {
  photo: { select: { updatedAt: true } },
  department: { select: { id: true, name: true } },
  user: { select: { id: true, role: true, isActive: true } },
};

function toSummary(schoolId, s) {
  return {
    id: s.id,
    staffNumber: s.staffNumber,
    title: s.title,
    firstName: s.firstName,
    middleName: s.middleName,
    lastName: s.lastName,
    gender: s.gender,
    staffType: s.staffType,
    jobTitle: s.jobTitle,
    department: s.department,
    phone: s.phone,
    email: s.email,
    status: s.status,
    employmentType: s.employmentType,
    employmentDate: isoDay(s.employmentDate),
    contractEnd: isoDay(s.contractEnd),
    archivedAt: s.archivedAt,
    photoUrl: photoUrl(schoolId, s.id, s.photo),
    account: s.user ? { role: s.user.role, isActive: s.user.isActive } : null,
  };
}


// ---------------------------------------------------------------------------
// Overview, options, directory
// ---------------------------------------------------------------------------

async function countStats(db) {
  const in60Days = new Date(Date.now() + 60 * 86400000);
  const [byTypeStatus, left, contractsEnding] = await Promise.all([
    db.staff.groupBy({ by: ['staffType', 'status'], where: { archivedAt: null }, _count: { _all: true } }),
    db.staff.count({ where: { archivedAt: { not: null } } }),
    db.staff.count({ where: { archivedAt: null, contractEnd: { gte: toDate(todayIso()), lte: in60Days } } }),
  ]);
  const sum = (pred) => byTypeStatus.filter(pred).reduce((n, r) => n + r._count._all, 0);
  return {
    total: sum(() => true),
    teaching: sum((r) => r.staffType === 'teaching'),
    support: sum((r) => r.staffType === 'non_teaching'),
    active: sum((r) => r.status === 'active'),
    inactive: sum((r) => INACTIVE_STAFF_STATUSES.includes(r.status)),
    onLeave: sum((r) => r.status === 'on_leave'),
    suspended: sum((r) => r.status === 'suspended'),
    left,
    contractsEndingSoon: contractsEnding,
  };
}

/** Everything the staff dashboard shows, in one request. */
export async function getStaffOverview(req) {
  const { db, schoolId } = req;
  const [stats, recent, departments, byEmployment, byGender, activity] = await Promise.all([
    countStats(db),
    db.staff.findMany({ where: { archivedAt: null }, orderBy: { createdAt: 'desc' }, take: 5, include: SUMMARY_INCLUDE }),
    db.department.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true, name: true, kind: true, isActive: true,
        head: { select: { id: true, title: true, firstName: true, lastName: true } },
        _count: { select: { staff: { where: { archivedAt: null } } } },
      },
    }),
    db.staff.groupBy({ by: ['employmentType'], where: { archivedAt: null }, _count: { _all: true } }),
    db.staff.groupBy({ by: ['gender'], where: { archivedAt: null }, _count: { _all: true } }),
    db.staffHistory.findMany({
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { id: true, action: true, summary: true, effectiveDate: true, createdAt: true, staff: { select: { id: true, firstName: true, lastName: true } } },
    }),
  ]);
  const noDepartment = stats.total - departments.reduce((n, d) => n + d._count.staff, 0);
  return {
    stats,
    recent: recent.map((s) => toSummary(schoolId, s)),
    departments: departments.map((d) => ({ id: d.id, name: d.name, kind: d.kind, isActive: d.isActive, head: d.head && { id: d.head.id, name: personName(d.head) }, staffCount: d._count.staff })),
    noDepartment,
    distribution: {
      byType: [
        { key: 'teaching', label: STAFF_TYPE_LABELS.teaching, count: stats.teaching },
        { key: 'non_teaching', label: STAFF_TYPE_LABELS.non_teaching, count: stats.support },
      ],
      byEmploymentType: byEmployment.map((r) => ({ key: r.employmentType, label: EMPLOYMENT_TYPE_LABELS[r.employmentType], count: r._count._all })),
      byGender: byGender.map((r) => ({ key: r.gender ?? 'unknown', label: r.gender ? r.gender[0].toUpperCase() + r.gender.slice(1) : 'Not recorded', count: r._count._all })),
    },
    activity: activity.map((a) => ({
      id: a.id,
      action: a.action,
      summary: a.summary,
      effectiveDate: isoDay(a.effectiveDate),
      createdAt: a.createdAt,
      staff: { id: a.staff.id, name: `${a.staff.firstName} ${a.staff.lastName}` },
    })),
  };
}

/** Choices for the staff forms, filters and assignment screens. */
export async function getStaffOptions(req) {
  const { db, schoolId, school } = req;
  const [departments, subjects, levels, registration, years, classes] = await Promise.all([
    db.department.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, kind: true, isActive: true } }),
    db.subject.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, code: true, phase: true, isActive: true } }),
    activeLevels(db),
    registrationSettings(db, schoolId),
    db.academicYear.findMany({ where: { archivedAt: null }, orderBy: { startDate: 'desc' }, select: { name: true } }),
    db.schoolClass.findMany({ select: { stream: true }, distinct: ['stream'] }),
  ]);
  const current = currentAcademicYear(registration);
  return {
    departments,
    subjects,
    levels,
    academicYears: [...new Set([current, ...years.map((y) => y.name)])],
    currentAcademicYear: current,
    streams: [...new Set([...COMMON_STREAMS, ...classes.map((c) => c.stream).filter(Boolean)])],
    staffNumberFormat: DEFAULT_STAFF_NUMBER_FORMAT,
    accountRoles: STAFF_ACCOUNT_ROLES,
    schoolCode: school.code,
  };
}

const nextStaffNumber = (db, code, employmentDate) =>
  nextNumber(db.staff, 'staffNumber', { format: DEFAULT_STAFF_NUMBER_FORMAT, code, year: yearOf(null, employmentDate ?? todayIso()) });

export function previewStaffNumber(req, employmentDate) {
  return nextStaffNumber(req.db, req.school.code, employmentDate);
}

function searchFilter(q) {
  return q
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((w) => ({
      OR: [
        { firstName: { contains: w, mode: 'insensitive' } },
        { middleName: { contains: w, mode: 'insensitive' } },
        { lastName: { contains: w, mode: 'insensitive' } },
        { staffNumber: { contains: w, mode: 'insensitive' } },
        { jobTitle: { contains: w, mode: 'insensitive' } },
        { email: { contains: w, mode: 'insensitive' } },
        { phone: { contains: w } },
        { nationalId: { contains: w, mode: 'insensitive' } },
      ],
    }));
}

const SORTS = {
  name: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
  staffNumber: [{ staffNumber: 'asc' }],
  recent: [{ createdAt: 'desc' }],
};

export async function listStaff(req, query) {
  const { db, schoolId } = req;
  const where = {
    ...(query.archived === 'false' ? { archivedAt: null } : query.archived === 'true' ? { archivedAt: { not: null } } : {}),
    ...(query.staffType ? { staffType: query.staffType } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.employmentType ? { employmentType: query.employmentType } : {}),
    ...(query.departmentId ? { departmentId: query.departmentId === 'none' ? null : query.departmentId } : {}),
    ...(query.q ? { AND: searchFilter(query.q) } : {}),
  };
  const [total, rows] = await Promise.all([
    db.staff.count({ where }),
    db.staff.findMany({ where, orderBy: SORTS[query.sort], skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: SUMMARY_INCLUDE }),
  ]);
  return { staff: rows.map((s) => toSummary(schoolId, s)), page: query.page, pageSize: query.pageSize, total };
}

/** A full staff profile: details, department, account, history, documents and (teachers) this year's workload. */
export async function getStaff(req, id) {
  const { db, schoolId } = req;
  const s = await db.staff.findUnique({
    where: { schoolId_id: { schoolId, id } },
    include: {
      photo: { select: { updatedAt: true } },
      department: { select: { id: true, name: true, kind: true, isActive: true } },
      departmentsHeaded: { select: { id: true, name: true } },
      user: true,
      history: {
        orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
        include: { actor: { select: { firstName: true, lastName: true } } },
      },
      documents: {
        orderBy: { createdAt: 'desc' },
        select: { id: true, type: true, title: true, fileName: true, mimeType: true, byteSize: true, createdAt: true, uploadedBy: { select: { firstName: true, lastName: true } } },
      },
    },
  });
  if (!s) throw staffNotFound();
  const teaching = s.staffType === 'teaching' ? await getAssignments(req, id, null, s) : null;

  return {
    id: s.id,
    staffNumber: s.staffNumber,
    title: s.title,
    firstName: s.firstName,
    middleName: s.middleName,
    lastName: s.lastName,
    gender: s.gender,
    dateOfBirth: isoDay(s.dateOfBirth),
    nationalId: s.nationalId,
    phone: s.phone,
    altPhone: s.altPhone,
    email: s.email,
    address: s.address,
    emergencyContactName: s.emergencyContactName,
    emergencyContactRelationship: s.emergencyContactRelationship,
    emergencyContactPhone: s.emergencyContactPhone,
    staffType: s.staffType,
    department: s.department,
    departmentsHeaded: s.departmentsHeaded,
    jobTitle: s.jobTitle,
    qualifications: s.qualifications,
    employmentDate: isoDay(s.employmentDate),
    employmentType: s.employmentType,
    contractStart: isoDay(s.contractStart),
    contractEnd: isoDay(s.contractEnd),
    status: s.status,
    archivedAt: s.archivedAt,
    archiveReason: s.archiveReason,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    photoUrl: photoUrl(schoolId, s.id, s.photo),
    account: toAccount(s.user),
    isSelf: s.userId === req.user.id,
    history: s.history.map((h) => ({
      id: h.id,
      action: h.action,
      summary: h.summary,
      effectiveDate: isoDay(h.effectiveDate),
      createdAt: h.createdAt,
      by: h.actor ? `${h.actor.firstName} ${h.actor.lastName}` : null,
    })),
    documents: s.documents.map((d) => ({
      id: d.id,
      type: d.type,
      title: d.title,
      fileName: d.fileName,
      mimeType: d.mimeType,
      byteSize: d.byteSize,
      createdAt: d.createdAt,
      uploadedBy: d.uploadedBy ? `${d.uploadedBy.firstName} ${d.uploadedBy.lastName}` : null,
      url: documentUrl(schoolId, s.id, d.id),
    })),
    /** Teachers only: this academic year's subjects, classes and workload. */
    teaching,
  };
}

// ---------------------------------------------------------------------------
// Register, edit, archive
// ---------------------------------------------------------------------------

function staffData(data) {
  return {
    title: data.title,
    firstName: data.firstName,
    middleName: data.middleName,
    lastName: data.lastName,
    gender: data.gender,
    dateOfBirth: toDate(data.dateOfBirth),
    nationalId: data.nationalId,
    phone: data.phone,
    altPhone: data.altPhone,
    email: data.email,
    address: data.address,
    emergencyContactName: data.emergencyContactName,
    emergencyContactRelationship: data.emergencyContactRelationship,
    emergencyContactPhone: data.emergencyContactPhone,
    staffType: data.staffType,
    departmentId: data.departmentId,
    jobTitle: data.jobTitle,
    qualifications: data.qualifications,
    employmentDate: toDate(data.employmentDate),
    employmentType: data.employmentType,
    contractStart: toDate(data.contractStart),
    contractEnd: toDate(data.contractEnd),
  };
}

/**
 * Registers an employee and, in the same transaction, their sign-in account
 * (role from systemAccess / staff type; needs the staff email). The result's
 * `accounts` line says what happened and carries the first password once.
 */
export async function createStaff(req, data) {
  const { db, schoolId, school, user } = req;
  const dept = await checkDepartment(db, data.departmentId);
  const photo = data.photo ? decodeDataUrl(data.photo, 'photo') : null;
  const id = newId();
  const name = staffFullName(data);

  const role = staffSystemRole(data);
  if (role) assertMayGrant(user, role);
  let plan = null;
  let account;
  if (!role) {
    account = accountResult({ person: 'staff', personId: id, name, role: null, status: 'not_requested', message: 'No sign-in account: this employee has no system access.' });
  } else if (!data.email) {
    account = accountResult({ person: 'staff', personId: id, name, role, status: 'missing_email', message: 'No email: add one on the staff profile, then create the account under Sign-in account.' });
  } else {
    const taken = (await accountsByEmail(db, [data.email])).get(data.email);
    if (taken) {
      throw conflict('EMAIL_HAS_ACCOUNT', `That email already belongs to ${taken.firstName} ${taken.lastName}'s account. Use another email, or choose "No sign-in account" and link the existing account on the staff profile.`, { fields: ['email'] });
    }
    plan = await newAccountPlan({ email: data.email, firstName: data.firstName, lastName: data.lastName, role, isActive: data.accountActive, mode: await initialPasswordMode(db, schoolId) });
    account = accountResult({ person: 'staff', personId: id, name, role, email: data.email, status: 'created', userId: plan.userId, temporaryPassword: plan.password, message: data.accountActive ? null : 'Created switched off: activate it in User Accounts or on the staff profile when they may sign in.' });
  }
  const { systemAccess, accountActive, ...staffInput } = data;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const staffNumber = data.staffNumber ?? (await nextStaffNumber(db, school.code, data.employmentDate));
    try {
      await db.$transaction([
        ...(plan ? [plan.create(db)] : []),
        db.staff.create({ data: { id, staffNumber, ...staffData(staffInput), status: data.status, userId: plan?.userId ?? null } }),
        ...(photo ? [db.staffPhoto.create({ data: { staffId: id, ...photo } })] : []),
        historyEntry(db, user, id, 'staff.hired', `Joined as ${data.jobTitle}${dept ? `, ${dept.name}` : ''} (${EMPLOYMENT_TYPE_LABELS[data.employmentType].toLowerCase()})`, data.employmentDate),
        log(db, user, 'staff.created', id, `Registered ${name} (${staffNumber}) as ${data.jobTitle}`),
        ...accountAuditOps(db, user, [account], `${name} (${staffNumber})`),
      ]);
      return { id, staffNumber, accounts: [account], schoolCode: school.code.toUpperCase() };
    } catch (err) {
      const autoTaken = !data.staffNumber && err?.code === 'P2002' && String(err.meta?.target ?? '').includes('staffNumber');
      if (autoTaken && attempt < 3) continue;
      throw uniqueError(err) ?? err;
    }
  }
  throw conflict('ALREADY_EXISTS', 'Could not number the staff member. Please try again.');
}

/** History lines for what changed in an edit (job, department, type, status, contract). */
function changeEntries(current, data, deptName, currentDeptName) {
  const out = [];
  if (current.jobTitle !== data.jobTitle) out.push(['staff.job_changed', `Job title changed from ${current.jobTitle} to ${data.jobTitle}`]);
  if ((current.departmentId ?? null) !== (data.departmentId ?? null)) {
    out.push(['staff.department_changed', deptName ? `Moved to ${deptName}${currentDeptName ? ` from ${currentDeptName}` : ''}` : `Removed from ${currentDeptName}`]);
  }
  if (current.staffType !== data.staffType) out.push(['staff.type_changed', `Now ${STAFF_TYPE_LABELS[data.staffType].toLowerCase()} (was ${STAFF_TYPE_LABELS[current.staffType].toLowerCase()})`]);
  if (!current.archivedAt && current.status !== data.status) out.push(['staff.status_changed', `Status changed from ${STAFF_STATUS_LABELS[current.status]} to ${STAFF_STATUS_LABELS[data.status]}`]);
  const contractChanged =
    current.employmentType !== data.employmentType ||
    isoDay(current.contractStart) !== data.contractStart ||
    isoDay(current.contractEnd) !== data.contractEnd;
  if (contractChanged) {
    const end = data.contractEnd ? ` until ${data.contractEnd}` : '';
    out.push(['staff.contract_changed', `Employment: ${EMPLOYMENT_TYPE_LABELS[data.employmentType]}${end}`]);
  }
  return out;
}

export async function updateStaff(req, id, data) {
  const { db, schoolId, user } = req;
  const current = await loadStaff(db, schoolId, id, { department: { select: { name: true } } });
  const dept = await checkDepartment(db, data.departmentId, current.departmentId);
  if (current.staffType === 'teaching' && data.staffType !== 'teaching') {
    const [subjects, classes] = await Promise.all([
      db.classSubject.count({ where: { teacherId: id } }),
      db.schoolClass.count({ where: { classTeacherId: id } }),
    ]);
    if (subjects + classes > 0) {
      throw validation('staffType', 'Remove their subjects and class-teacher duties before changing them to support staff.');
    }
  }

  let photoOps = [];
  if (data.photo === null) photoOps = [db.staffPhoto.deleteMany({ where: { staffId: id } })];
  else if (data.photo) {
    const photo = decodeDataUrl(data.photo, 'photo');
    photoOps = [db.staffPhoto.upsert({ where: { schoolId_staffId: { schoolId, staffId: id } }, update: photo, create: { staffId: id, ...photo }, select: { updatedAt: true } })];
  }

  const changes = changeEntries(current, data, dept?.name, current.department?.name);
  try {
    await db.$transaction([
      db.staff.update({
        where: { schoolId_id: { schoolId, id } },
        data: { staffNumber: data.staffNumber, ...staffData(data), ...(current.archivedAt ? {} : { status: data.status }) },
      }),
      ...photoOps,
      ...changes.map(([action, summary]) => historyEntry(db, user, id, action, summary)),
      log(db, user, 'staff.updated', id, `Updated ${staffFullName(data)} (${data.staffNumber})`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return getStaff(req, id);
}

/**
 * The employee has left: status "left", hidden from the current directory,
 * removed as department head and from this and future years' classes, and
 * their sign-in account (if any) is switched off.
 */
export async function archiveStaff(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStaff(db, schoolId, id);
  if (s.archivedAt) throw conflict('STAFF_ARCHIVED', 'This staff member is already archived.');
  if (s.userId && s.userId === user.id) throw conflict('CANNOT_ARCHIVE_SELF', "You can't archive your own staff record.");
  if (s.userId) await assertAdminRemains(db, s.userId, { deactivating: true });

  const leftOn = data.leftOn ?? todayIso();
  const reason = data.notes ? `${data.reason}: ${data.notes}` : data.reason;
  const openYears = { academicYear: { endDate: { gte: toDate(todayIso()) } } };
  await db.$transaction([
    db.staff.update({ where: { schoolId_id: { schoolId, id } }, data: { status: 'left', archivedAt: new Date(), archiveReason: clip(reason, 500) } }),
    db.department.updateMany({ where: { headId: id }, data: { headId: null } }),
    db.classSubject.updateMany({ where: { teacherId: id, class: openYears }, data: { teacherId: null } }),
    db.classSubjectTeacher.deleteMany({ where: { staffId: id, classSubject: { class: openYears } } }),
    db.schoolClass.updateMany({ where: { classTeacherId: id, ...openYears }, data: { classTeacherId: null } }),
    ...(s.userId ? [db.user.update({ where: { schoolId_id: { schoolId, id: s.userId } }, data: { isActive: false, tokenVersion: { increment: 1 } } })] : []),
    historyEntry(db, user, id, 'staff.archived', `Left the school: ${reason}`, leftOn),
    log(db, user, 'staff.archived', id, `Archived ${staffFullName(s)} (${data.reason})`),
  ]);
  return getStaff(req, id);
}

/** Rejoined: active again. The sign-in account stays off until an admin switches it on. */
export async function restoreStaff(req, id) {
  const { db, schoolId, user } = req;
  const s = await loadStaff(db, schoolId, id);
  if (!s.archivedAt) throw conflict('STAFF_NOT_ARCHIVED', 'This staff member is not archived.');
  await db.$transaction([
    db.staff.update({ where: { schoolId_id: { schoolId, id } }, data: { status: 'active', archivedAt: null, archiveReason: null } }),
    historyEntry(db, user, id, 'staff.restored', 'Rejoined the school'),
    log(db, user, 'staff.restored', id, `Restored ${staffFullName(s)}`),
  ]);
  return getStaff(req, id);
}

// ---------------------------------------------------------------------------
// Departments
// ---------------------------------------------------------------------------

const DEPARTMENT_SELECT = {
  id: true, name: true, kind: true, description: true, isActive: true, createdAt: true,
  head: { select: { id: true, title: true, firstName: true, lastName: true, jobTitle: true } },
  _count: { select: { staff: { where: { archivedAt: null } } } },
};
const toDepartment = (d) => ({
  id: d.id,
  name: d.name,
  kind: d.kind,
  description: d.description,
  isActive: d.isActive,
  createdAt: d.createdAt,
  head: d.head && { id: d.head.id, name: personName(d.head), jobTitle: d.head.jobTitle },
  staffCount: d._count.staff,
});

export async function listDepartments(req) {
  const rows = await req.db.department.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }], select: DEPARTMENT_SELECT });
  return rows.map(toDepartment);
}

/** A department with its current staff. */
export async function getDepartment(req, id) {
  const { db, schoolId } = req;
  const [dept, members] = await Promise.all([
    db.department.findFirst({ where: { id }, select: DEPARTMENT_SELECT }),
    db.staff.findMany({ where: { departmentId: id, archivedAt: null }, orderBy: SORTS.name, include: SUMMARY_INCLUDE }),
  ]);
  if (!dept) throw notFound('Department not found');
  return { ...toDepartment(dept), members: members.map((s) => toSummary(schoolId, s)) };
}

/** Names are unique per school regardless of case ("Finance" = "finance"). */
async function checkDepartmentName(db, name, exceptId = null) {
  const clash = await db.department.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw conflict('ALREADY_EXISTS', 'A department with that name already exists', { fields: ['name'] });
}

async function checkHead(db, headId) {
  if (!headId) return null;
  const head = await db.staff.findFirst({ where: { id: headId }, select: { id: true, firstName: true, lastName: true, archivedAt: true } });
  if (!head || head.archivedAt) throw validation('headId', 'Choose a current staff member as head of department');
  return head;
}

export async function createDepartment(req, data) {
  const { db, user } = req;
  await Promise.all([checkHead(db, data.headId), checkDepartmentName(db, data.name)]);
  const id = newId();
  try {
    await db.$transaction([
      db.department.create({ data: { id, name: data.name, kind: data.kind, description: data.description, headId: data.headId, isActive: data.isActive } }),
      log(db, user, 'department.created', id, `Created the ${data.name} department`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return getDepartment(req, id);
}

export async function updateDepartment(req, id, data) {
  const { db, schoolId, user } = req;
  const current = await db.department.findFirst({ where: { id }, select: { id: true, name: true, headId: true, isActive: true } });
  if (!current) throw notFound('Department not found');
  await Promise.all([data.headId !== current.headId ? checkHead(db, data.headId) : null, checkDepartmentName(db, data.name, id)]);
  const what = current.isActive !== data.isActive ? (data.isActive ? 'Activated' : 'Deactivated') : 'Updated';
  try {
    await db.$transaction([
      db.department.update({
        where: { schoolId_id: { schoolId, id } },
        data: { name: data.name, kind: data.kind, description: data.description, headId: data.headId, isActive: data.isActive },
      }),
      log(db, user, 'department.updated', id, `${what} the ${data.name} department`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return getDepartment(req, id);
}

/** Adds the suggested departments the school doesn't have yet. */
export async function addSuggestedDepartments(req) {
  const { db, user } = req;
  const have = new Set((await db.department.findMany({ select: { name: true } })).map((d) => d.name.toLowerCase()));
  const result = await db.department.createMany({
    data: SUGGESTED_DEPARTMENTS.filter((d) => !have.has(d.name.toLowerCase())).map((d) => ({ id: newId(), name: d.name, kind: d.kind })),
    skipDuplicates: true,
  });
  if (result.count) await log(db, user, 'department.created', user.id, `Added ${result.count} suggested departments`);
  return listDepartments(req);
}

// ---------------------------------------------------------------------------
// Teaching assignments (subjects in classes, class teachers)
// ---------------------------------------------------------------------------

async function loadTeacher(db, schoolId, id) {
  const s = await loadStaff(db, schoolId, id);
  if (s.archivedAt) throw conflict('STAFF_ARCHIVED', 'Restore this staff member before giving them classes.');
  if (s.staffType !== 'teaching') throw conflict('NOT_A_TEACHER', 'Only teaching staff can be given subjects and classes.');
  return s;
}

/**
 * A teacher's subjects, classes and class-teacher duties for one academic
 * year (default: the current year), with their workload.
 */
export async function getAssignments(req, staffId, academicYear, loaded = null) {
  const { db, schoolId } = req;
  if (!loaded) await loadStaff(db, schoolId, staffId);
  const name = (academicYear ?? currentAcademicYear(await registrationSettings(db, schoolId))).replace(/\s+/g, '');
  const classFields = { id: true, name: true, levelId: true, stream: true };
  const [subjects, classTeacherOf] = await Promise.all([
    // Main subject teacher, or sharing the subject (co-teacher, listed with shared: true).
    db.classSubject.findMany({
      where: { OR: [{ teacherId: staffId }, { coTeachers: { some: { staffId } } }], class: { academicYear: { name } } },
      select: { id: true, teacherId: true, coTeachers: { where: { staffId }, select: { id: true } }, class: { select: classFields }, subject: { select: { id: true, name: true, code: true } } },
    }),
    db.schoolClass.findMany({ where: { classTeacherId: staffId, academicYear: { name } }, select: classFields, orderBy: { name: 'asc' } }),
  ]);
  const levels = await getLevels();
  const rank = (levelId) => levels.find((l) => l.id === levelId)?.sortOrder ?? 0;
  const rows = subjects
    .map((a) => ({
      // A shared subject is removed by its co-teacher row id.
      id: a.teacherId === staffId ? a.id : a.coTeachers[0]?.id ?? a.id,
      shared: a.teacherId !== staffId,
      classId: a.class.id,
      className: a.class.name,
      levelId: a.class.levelId,
      stream: a.class.stream,
      subjectId: a.subject.id,
      subjectName: a.subject.name,
      subjectCode: a.subject.code,
    }))
    .sort((a, b) => rank(a.levelId) - rank(b.levelId) || a.className.localeCompare(b.className) || a.subjectName.localeCompare(b.subjectName));
  const classIds = new Set([...rows.map((r) => r.classId), ...classTeacherOf.map((c) => c.id)]);
  return {
    academicYear: name,
    subjects: rows,
    classTeacherOf: classTeacherOf.map((c) => ({ classId: c.id, className: c.name, levelId: c.levelId, stream: c.stream })),
    workload: {
      lessons: rows.length,
      classes: classIds.size,
      subjects: new Set(rows.map((r) => r.subjectId)).size,
      classTeacher: classTeacherOf.length,
    },
  };
}

/** Teach one or more subjects in one class. Taking a subject from another teacher needs `replace`. */
export async function addAssignments(req, staffId, data) {
  const { db, schoolId, user } = req;
  const teacher = await loadTeacher(db, schoolId, staffId);
  const { year, cls, level } = await resolvePlacement(db, schoolId, data, '');
  const subjects = await db.subject.findMany({ where: { id: { in: data.subjectIds } }, select: { id: true, name: true, phase: true, isActive: true } });
  if (subjects.length !== new Set(data.subjectIds).size) throw validation('subjectIds', 'A chosen subject no longer exists');
  const wrong = subjects.find((s) => !s.isActive || (s.phase && s.phase !== level.phase));
  if (wrong) {
    throw validation('subjectIds', wrong.isActive ? `${wrong.name} is a ${SCHOOL_PHASE_LABELS[wrong.phase]} subject and ${cls.name} is a ${SCHOOL_PHASE_LABELS[level.phase]} class` : `${wrong.name} is inactive`);
  }

  const existing = await db.classSubject.findMany({
    where: { classId: cls.id, subjectId: { in: data.subjectIds } },
    select: { subjectId: true, teacherId: true, teacher: { select: { firstName: true, lastName: true } } },
  });
  const taken = existing.filter((e) => e.teacherId && e.teacherId !== staffId);
  if (taken.length && !data.replace) {
    const names = taken.map((t) => `${subjects.find((s) => s.id === t.subjectId).name} (${t.teacher.firstName} ${t.teacher.lastName})`);
    throw conflict('ASSIGNMENT_TAKEN', `Already taught in ${cls.name} by another teacher: ${names.join(', ')}. Choose “take over” to reassign.`, {
      conflicts: taken.map((t) => ({ subjectId: t.subjectId, teacher: `${t.teacher.firstName} ${t.teacher.lastName}` })),
    });
  }

  const names = subjects.map((s) => s.name).join(', ');
  await db.$transaction([
    // Sharing a subject and then taking it over: no second row for the same teacher.
    db.classSubjectTeacher.deleteMany({ where: { staffId, classSubject: { classId: cls.id, subjectId: { in: data.subjectIds } } } }),
    ...subjects.map((s) =>
      db.classSubject.upsert({
        where: { classId_subjectId: { classId: cls.id, subjectId: s.id } },
        update: { teacherId: staffId },
        create: { classId: cls.id, subjectId: s.id, teacherId: staffId },
        select: { id: true },
      }),
    ),
    log(db, user, 'staff.assignment_added', staffId, `${staffFullName(teacher)} now teaches ${names} in ${cls.name} (${year.name})`),
  ]);
  return getAssignments(req, staffId, year.name);
}

/** Stops the teacher teaching a subject in a class (the class keeps the subject). */
export async function removeAssignment(req, staffId, classSubjectId) {
  const { db, user } = req;
  const select = { id: true, class: { select: { name: true, academicYear: { select: { name: true } } } }, subject: { select: { name: true } } };
  const shared = await db.classSubjectTeacher.findFirst({ where: { id: classSubjectId, staffId }, select: { id: true, classSubject: { select } } });
  if (shared) {
    const a = shared.classSubject;
    await db.$transaction([
      db.classSubjectTeacher.deleteMany({ where: { id: shared.id } }),
      log(db, user, 'staff.assignment_removed', staffId, `No longer shares ${a.subject.name} in ${a.class.name} (${a.class.academicYear.name})`),
    ]);
    return getAssignments(req, staffId, a.class.academicYear.name);
  }
  const a = await db.classSubject.findFirst({ where: { id: classSubjectId, teacherId: staffId }, select });
  if (!a) throw notFound('Assignment not found');
  // A co-teacher, if any, becomes the subject's teacher.
  const next = await db.classSubjectTeacher.findFirst({ where: { classSubjectId: a.id }, orderBy: { createdAt: 'asc' }, select: { id: true, staffId: true } });
  await db.$transaction([
    db.classSubject.updateMany({ where: { id: a.id }, data: { teacherId: next?.staffId ?? null } }),
    ...(next ? [db.classSubjectTeacher.deleteMany({ where: { id: next.id } })] : []),
    log(db, user, 'staff.assignment_removed', staffId, `Removed from ${a.subject.name} in ${a.class.name} (${a.class.academicYear.name})`),
  ]);
  return getAssignments(req, staffId, a.class.academicYear.name);
}

export async function setClassTeacher(req, staffId, data) {
  const { db, schoolId, user } = req;
  const teacher = await loadTeacher(db, schoolId, staffId);
  const { year, cls } = await resolvePlacement(db, schoolId, data, '');
  if (cls.classTeacherId && cls.classTeacherId !== staffId && !data.replace) {
    const other = await db.staff.findFirst({ where: { id: cls.classTeacherId }, select: { firstName: true, lastName: true } });
    throw conflict('CLASS_TEACHER_TAKEN', `${other ? `${other.firstName} ${other.lastName}` : 'Another teacher'} is already the class teacher of ${cls.name}. Choose “take over” to replace them.`);
  }
  await db.$transaction([
    db.schoolClass.updateMany({ where: { id: cls.id }, data: { classTeacherId: staffId } }),
    log(db, user, 'staff.class_teacher_set', staffId, `${staffFullName(teacher)} is now class teacher of ${cls.name} (${year.name})`),
  ]);
  return getAssignments(req, staffId, year.name);
}

export async function removeClassTeacher(req, staffId, classId) {
  const { db, user } = req;
  const cls = await db.schoolClass.findFirst({ where: { id: classId, classTeacherId: staffId }, select: { id: true, name: true, academicYear: { select: { name: true } } } });
  if (!cls) throw notFound('Class-teacher duty not found');
  await db.$transaction([
    db.schoolClass.updateMany({ where: { id: cls.id }, data: { classTeacherId: null } }),
    log(db, user, 'staff.class_teacher_removed', staffId, `No longer class teacher of ${cls.name} (${cls.academicYear.name})`),
  ]);
  return getAssignments(req, staffId, cls.academicYear.name);
}

/** Every current teacher with their workload for one academic year. */
export async function getWorkload(req, academicYear) {
  const { db, schoolId } = req;
  const name = (academicYear ?? currentAcademicYear(await registrationSettings(db, schoolId))).replace(/\s+/g, '');
  const [teachers, lessons, classTeachers] = await Promise.all([
    db.staff.findMany({ where: { staffType: 'teaching', archivedAt: null }, orderBy: SORTS.name, include: SUMMARY_INCLUDE }),
    db.classSubject.findMany({ where: { teacherId: { not: null }, class: { academicYear: { name } } }, select: { teacherId: true, classId: true, subjectId: true } }),
    db.schoolClass.findMany({ where: { classTeacherId: { not: null }, academicYear: { name } }, select: { classTeacherId: true, id: true, name: true } }),
  ]);
  return {
    academicYear: name,
    teachers: teachers.map((t) => {
      const mine = lessons.filter((l) => l.teacherId === t.id);
      const ct = classTeachers.filter((c) => c.classTeacherId === t.id);
      return {
        ...toSummary(schoolId, t),
        workload: {
          lessons: mine.length,
          classes: new Set([...mine.map((l) => l.classId), ...ct.map((c) => c.id)]).size,
          subjects: new Set(mine.map((l) => l.subjectId)).size,
          classTeacher: ct.length,
          classTeacherOf: ct.map((c) => c.name),
        },
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Sign-in accounts
// ---------------------------------------------------------------------------

export { temporaryPassword };

/** A school must always keep at least one active account manager (administrator or principal). */
async function assertAdminRemains(db, userId, { deactivating = false, newRole = null } = {}) {
  const target = await db.user.findFirst({ where: { id: userId }, select: { role: true, isActive: true } });
  if (!target || !ACCOUNT_MANAGER_ROLES.includes(target.role) || !target.isActive) return;
  const losingAdmin = deactivating || (newRole && !ACCOUNT_MANAGER_ROLES.includes(newRole));
  if (!losingAdmin) return;
  const others = await db.user.count({ where: { role: { in: [...ACCOUNT_MANAGER_ROLES] }, isActive: true, id: { not: userId } } });
  if (others === 0) throw conflict('LAST_ADMIN', 'The school must keep at least one active administrator.');
}

/** Only administrators and principals give senior roles or change senior accounts (403 otherwise). */
function assertMayGrant(user, role) {
  if (!canGrantRole(user.accountRole, role)) {
    throw forbidden(`Only an administrator or the principal can give or change a ${ROLE_LABELS[role]} account.`);
  }
}

async function loadAccount(db, schoolId, staffId) {
  const s = await loadStaff(db, schoolId, staffId, { user: true });
  if (!s.user) throw notFound('This staff member has no sign-in account');
  return s;
}

/**
 * Creates a sign-in account for the employee. The password (typed by the
 * admin, or made here) is temporary: the employee must change it at first
 * sign-in. A made-up password is returned once and never stored in plain text.
 */
export async function createAccount(req, staffId, data) {
  const { db, schoolId, user } = req;
  const s = await loadStaff(db, schoolId, staffId);
  if (s.archivedAt) throw conflict('STAFF_ARCHIVED', 'Restore this staff member before giving them an account.');
  if (s.userId) throw conflict('ACCOUNT_EXISTS', 'This staff member already has a sign-in account.');
  assertMayGrant(user, data.role);
  // No password typed: the surname is the first password (they must change it at first sign-in).
  const generated = data.password ? null : initialPassword(await initialPasswordMode(db, schoolId), s.lastName);
  const passwordHash = await hashPassword(data.password ?? generated);
  const userId = newId();
  try {
    await db.$transaction([
      db.user.create({
        data: { id: userId, email: data.email, username: data.username, firstName: s.firstName, lastName: s.lastName, role: data.role, passwordHash, mustChangePassword: true },
      }),
      db.staff.update({ where: { schoolId_id: { schoolId, id: staffId } }, data: { userId } }),
      log(db, user, 'staff.account_created', staffId, `Created a ${data.role} account for ${staffFullName(s)} (${data.email})`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  const account = await db.user.findFirst({ where: { id: userId } });
  return { account: toAccount(account), temporaryPassword: generated };
}

/** Links an existing account (e.g. the school's first admin) that isn't linked to anyone. */
export async function linkAccount(req, staffId, { userId }) {
  const { db, schoolId, user } = req;
  const s = await loadStaff(db, schoolId, staffId);
  if (s.userId) throw conflict('ACCOUNT_EXISTS', 'This staff member already has a sign-in account.');
  const target = await db.user.findFirst({ where: { id: userId }, include: { staff: { select: { id: true } } } });
  if (!target || !STAFF_ACCOUNT_ROLES.includes(target.role)) throw validation('userId', 'Choose an account from the list');
  if (target.staff) throw conflict('ACCOUNT_LINKED', 'That account already belongs to another staff member.');
  assertMayGrant(user, target.role);
  await db.$transaction([
    db.staff.update({ where: { schoolId_id: { schoolId, id: staffId } }, data: { userId } }),
    log(db, user, 'staff.account_linked', staffId, `Linked the account ${target.email} to ${staffFullName(s)}`),
  ]);
  return { account: toAccount(target) };
}

/** Accounts of staff roles not yet linked to a staff record. */
export async function listLinkableAccounts(req) {
  const rows = await req.db.user.findMany({
    where: { role: { in: [...STAFF_ACCOUNT_ROLES] }, staff: null },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    select: { id: true, email: true, username: true, firstName: true, lastName: true, role: true, isActive: true },
  });
  return rows;
}

export async function updateAccount(req, staffId, data) {
  const { db, schoolId, user } = req;
  const s = await loadAccount(db, schoolId, staffId);
  const account = s.user;
  const self = account.id === user.id;
  if (self && data.role && data.role !== account.role) throw conflict('CANNOT_CHANGE_OWN_ROLE', "You can't change your own system role.");
  if (self && data.isActive === false) throw conflict('CANNOT_DEACTIVATE_SELF', "You can't deactivate your own account.");
  assertMayGrant(user, account.role);
  if (data.role) assertMayGrant(user, data.role);
  if (data.isActive === true && s.archivedAt) throw conflict('STAFF_ARCHIVED', 'Restore this staff member before switching their account on.');
  await assertAdminRemains(db, account.id, { deactivating: data.isActive === false, newRole: data.role });

  const changes = [];
  if (data.role && data.role !== account.role) changes.push(`role ${account.role} → ${data.role}`);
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
          ...(data.role ? { role: data.role } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          // Switching an account off signs it out everywhere.
          ...(data.isActive === false && account.isActive ? { tokenVersion: { increment: 1 } } : {}),
        },
      }),
      ...accountStatusOps(db, { actor: user, target: account, isActive: data.isActive, source: 'staff' }),
      log(db, user, 'staff.account_updated', staffId, `Account of ${staffFullName(s)}: ${changes.join(', ') || 'no changes'}`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  const updated = await db.user.findFirst({ where: { id: account.id } });
  return { account: toAccount(updated) };
}

/** A new temporary password: signs the employee out everywhere; they must choose a new one at sign-in. */
export async function resetAccountPassword(req, staffId, data) {
  const { db, schoolId, user } = req;
  const s = await loadAccount(db, schoolId, staffId);
  if (s.user.id === user.id) throw conflict('USE_CHANGE_PASSWORD', 'Use “Change password” in your profile menu to change your own password.');
  assertMayGrant(user, s.user.role);
  const generated = data.password ? null : temporaryPassword();
  await db.$transaction([
    db.user.update({
      where: { schoolId_id: { schoolId, id: s.user.id } },
      data: { passwordHash: await hashPassword(data.password ?? generated), mustChangePassword: true, tokenVersion: { increment: 1 } },
    }),
    ...passwordResetOps(db, { actor: user, target: s.user, method: data.password ? 'typed' : 'generated', source: 'staff' }),
    log(db, user, 'staff.password_reset', staffId, `Reset the password of ${staffFullName(s)}`),
  ]);
  return { temporaryPassword: generated };
}

// ---------------------------------------------------------------------------
// Photos and documents
// ---------------------------------------------------------------------------

export async function addStaffDocument(req, id, data) {
  const { db, schoolId, user } = req;
  const s = await loadStaff(db, schoolId, id);
  const file = decodeDataUrl(data.file, 'file');
  const docId = newId();
  const [doc] = await db.$transaction([
    db.staffDocument.create({
      data: { id: docId, staffId: id, type: data.type, title: data.title, fileName: data.fileName, uploadedById: user.id, ...file },
      select: { id: true, type: true, title: true, fileName: true, mimeType: true, byteSize: true, createdAt: true },
    }),
    log(db, user, 'staff.document_added', id, `Added "${data.title}" to ${staffFullName(s)}'s documents`),
  ]);
  return { ...doc, uploadedBy: `${user.firstName} ${user.lastName}`, url: documentUrl(schoolId, id, docId) };
}

export async function deleteStaffDocument(req, id, docId) {
  const { db, schoolId, user } = req;
  const doc = await db.staffDocument.findFirst({ where: { id: docId, staffId: id }, select: { id: true, title: true } });
  if (!doc) throw notFound('Document not found');
  await db.$transaction([
    db.staffDocument.delete({ where: { schoolId_id: { schoolId, id: docId } } }),
    log(db, user, 'staff.document_deleted', id, `Deleted "${doc.title}" from a staff member's documents`),
  ]);
}

/** For the signed photo URL: the school id comes from the verified token, never the URL. */
export function getStaffPhoto(schoolId, staffId) {
  return forSchool(schoolId).staffPhoto.findUnique({
    where: { schoolId_staffId: { schoolId, staffId } },
    select: { mimeType: true, data: true, updatedAt: true },
  });
}

export function getStaffDocumentFile(schoolId, staffId, docId) {
  return forSchool(schoolId).staffDocument.findFirst({ where: { staffId, id: docId }, select: { mimeType: true, data: true, fileName: true } });
}
