// Parents & Guardians: guardian records, their links to students (relationship,
// primary contact, emergency contact) and parent sign-in accounts. Every
// function takes the request (req.db is the school-scoped client, so reads and
// writes stay in the user's own school) and data already checked with the zod
// schemas in packages/shared/src/guardians.js.
//
// Rules kept here (and in the database):
// - A student with guardians has exactly one primary contact. A partial unique
//   index (StudentGuardian_one_primary_per_student) stops two; these functions
//   make sure there is always one: a student's first guardian becomes primary,
//   and removing the primary hands it to another guardian.
// - A student keeps at least one guardian (the Students module requires one).
// - Students and guardians are found through req.db, so ids from another
//   school are simply "not found"; the compound foreign keys refuse them too.
import { ALL_ROLES, ROLE_LABELS, canManageGuardians, guardianFullName, studentFullName } from '@smc/shared';
import { accountStatusOps, passwordResetOps, temporaryPassword, toAccount } from '../lib/accounts.js';
import { accountAuditOps, initialPassword, initialPasswordMode, planGuardianAccounts } from '../lib/autoAccounts.js';
import { hashPassword } from '../lib/auth.js';
import { conflict, notFound } from '../lib/errors.js';
import { newId } from '../lib/ids.js';
import { validation } from '../lib/placement.js';
import { classInfo, photoUrl } from './students.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const guardianNotFound = () => notFound('Guardian not found');

const log = (db, user, action, guardianId, summary) =>
  db.activityLog.create({ data: { actorId: user.id, action, entity: 'guardian', entityId: guardianId, summary: clip(summary, 255) } });

/** Unique violations -> a 409 the form can show next to the field. */
function uniqueError(err) {
  if (err?.code !== 'P2002') return null;
  const target = String(err.meta?.target ?? '');
  if (target.includes('nationalId')) return conflict('ALREADY_EXISTS', 'Another guardian in this school already has that national ID', { fields: ['nationalId'] });
  if (target.includes('email')) return conflict('ALREADY_EXISTS', 'Another account in this school already uses that email', { fields: ['email'] });
  if (target.includes('username')) return conflict('ALREADY_EXISTS', 'Another account in this school already uses that username', { fields: ['username'] });
  if (target.includes('studentId') || target.includes('one_primary')) {
    return conflict('PRIMARY_CONTACT_CHANGED', 'Someone else changed this student’s primary contact at the same time. Reload and try again.');
  }
  return null;
}

async function loadGuardian(db, id, include) {
  const g = await db.guardian.findFirst({ where: { id }, ...(include ? { include } : {}) });
  if (!g) throw guardianNotFound();
  return g;
}

const ACCOUNT_SELECT = { id: true, email: true, username: true, role: true, isActive: true, mustChangePassword: true, lastLoginAt: true, createdAt: true };

/** Admins see the account; others only whether there is one and if it is on. */
const accountFor = (role, user) => {
  if (!user) return null;
  return canManageGuardians(role) ? toAccount(user) : { isActive: user.isActive };
};

function toSummary(role, g) {
  return {
    id: g.id,
    title: g.title,
    firstName: g.firstName,
    lastName: g.lastName,
    phone: g.phone,
    altPhone: g.altPhone,
    email: g.email,
    occupation: g.occupation,
    nationalId: g.nationalId,
    createdAt: g.createdAt,
    children: g.students.map((l) => ({
      id: l.student.id,
      name: studentFullName(l.student),
      relationship: l.relationship,
      isPrimary: l.isPrimary,
      archived: Boolean(l.student.archivedAt),
    })),
    account: accountFor(role, g.user),
  };
}

const SUMMARY_INCLUDE = {
  students: {
    orderBy: { student: { firstName: 'asc' } },
    include: { student: { select: { id: true, firstName: true, lastName: true, archivedAt: true } } },
  },
  user: { select: ACCOUNT_SELECT },
};

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/** Figures for the module's summary cards. */
export async function getGuardianStats(req) {
  const { db } = req;
  const [total, withAccounts, activeAccounts, linkedStudents, studentsWithoutGuardian] = await Promise.all([
    db.guardian.count(),
    db.guardian.count({ where: { userId: { not: null } } }),
    db.guardian.count({ where: { user: { isActive: true } } }),
    db.student.count({ where: { archivedAt: null, guardians: { some: {} } } }),
    db.student.count({ where: { archivedAt: null, guardians: { none: {} } } }),
  ]);
  return { total, withAccounts, withoutAccounts: total - withAccounts, activeAccounts, linkedStudents, studentsWithoutGuardian };
}

/** Search (name, phone, email, national ID), account filter, sort and pages. */
export async function listGuardians(req, query) {
  const { db, user } = req;
  const and = [];
  const words = (query.q ?? '').split(/\s+/).filter(Boolean).slice(0, 5);
  for (const w of words) {
    and.push({
      OR: [
        { firstName: { contains: w, mode: 'insensitive' } },
        { lastName: { contains: w, mode: 'insensitive' } },
        { phone: { contains: w } },
        { altPhone: { contains: w } },
        { email: { contains: w, mode: 'insensitive' } },
        { nationalId: { contains: w, mode: 'insensitive' } },
      ],
    });
  }
  if (query.account === 'with') and.push({ userId: { not: null } });
  if (query.account === 'without') and.push({ userId: null });
  const where = and.length ? { AND: and } : {};
  const orderBy = {
    name: [{ lastName: 'asc' }, { firstName: 'asc' }],
    recent: [{ createdAt: 'desc' }],
    children: [{ students: { _count: 'desc' } }, { lastName: 'asc' }],
  }[query.sort];

  const [total, rows] = await Promise.all([
    db.guardian.count({ where }),
    db.guardian.findMany({ where, orderBy, skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: SUMMARY_INCLUDE }),
  ]);
  return { guardians: rows.map((g) => toSummary(user.role, g)), page: query.page, pageSize: query.pageSize, total };
}

/** One guardian with their children (relationship, primary / emergency contact, class) and account. */
export async function getGuardian(req, id) {
  const { db, schoolId, user } = req;
  const g = await loadGuardian(db, id, {
    user: { select: ACCOUNT_SELECT },
    students: {
      orderBy: { student: { firstName: 'asc' } },
      include: {
        student: {
          select: {
            id: true,
            admissionNumber: true,
            firstName: true,
            middleName: true,
            lastName: true,
            status: true,
            archivedAt: true,
            photo: { select: { updatedAt: true } },
            enrollments: {
              orderBy: { academicYear: { startDate: 'desc' } },
              take: 1,
              include: { class: { select: { id: true, name: true, levelId: true, stream: true } }, academicYear: { select: { name: true } } },
            },
            guardians: {
              select: { guardianId: true, isPrimary: true, guardian: { select: { title: true, firstName: true, lastName: true } } },
            },
          },
        },
      },
    },
  });
  const manage = canManageGuardians(user.role);
  return {
    id: g.id,
    title: g.title,
    firstName: g.firstName,
    lastName: g.lastName,
    phone: g.phone,
    altPhone: g.altPhone,
    email: g.email,
    nationalId: g.nationalId,
    occupation: g.occupation,
    address: g.address,
    createdAt: g.createdAt,
    updatedAt: g.updatedAt,
    account: accountFor(user.role, g.user),
    canManage: manage,
    children: g.students.map((l) => {
      const s = l.student;
      const primary = s.guardians.find((x) => x.isPrimary);
      return {
        id: s.id,
        admissionNumber: s.admissionNumber,
        firstName: s.firstName,
        middleName: s.middleName,
        lastName: s.lastName,
        status: s.status,
        archivedAt: s.archivedAt,
        photoUrl: photoUrl(schoolId, s.id, s.photo),
        currentClass: classInfo(s.enrollments[0]),
        relationship: l.relationship,
        isPrimary: l.isPrimary,
        isEmergencyContact: l.isEmergencyContact,
        guardianCount: s.guardians.length,
        primaryContact: primary && primary.guardianId !== g.id ? { id: primary.guardianId, name: guardianFullName(primary.guardian) } : null,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Guardian records
// ---------------------------------------------------------------------------

/** Saves a guardian. No account or child is needed; both can be added later. */
/**
 * Adds a guardian and, in the same transaction, their parent account when they
 * have an email (or links an existing account with that email: one person, one
 * account). Returns the guardian plus `accounts` (first password shown once).
 */
export async function createGuardian(req, data) {
  const { db, schoolId, school, user } = req;
  const { createAccount, ...fields } = data;
  const id = newId();
  const plans = await planGuardianAccounts(db, [{ key: id, ...fields, createAccount }], await initialPasswordMode(db, schoolId));
  const plan = plans.get(id);
  plan.result.personId = id;
  try {
    await db.$transaction([
      ...(plan.op ? [plan.op(db)] : []),
      db.guardian.create({ data: { id, ...fields, userId: plan.userId } }),
      log(db, user, 'guardian.created', id, `Added guardian ${guardianFullName(fields)}`),
      ...accountAuditOps(db, user, [plan.result], `guardian ${guardianFullName(fields)}`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return { guardian: await getGuardian(req, id), accounts: [plan.result], schoolCode: school.code.toUpperCase() };
}

/** Updates the details. A linked parent account gets the new name too (not the email: that's the sign-in). */
export async function updateGuardian(req, id, data) {
  const { db, schoolId, user } = req;
  const g = await loadGuardian(db, id);
  try {
    await db.$transaction([
      db.guardian.update({ where: { schoolId_id: { schoolId, id } }, data }),
      ...(g.userId ? [db.user.update({ where: { schoolId_id: { schoolId, id: g.userId } }, data: { firstName: data.firstName, lastName: data.lastName } })] : []),
      log(db, user, 'guardian.updated', id, `Updated guardian ${guardianFullName(data)}`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return getGuardian(req, id);
}

/** Only a guardian with no linked students and no account can be deleted. */
export async function deleteGuardian(req, id) {
  const { db, schoolId, user } = req;
  const g = await loadGuardian(db, id, { _count: { select: { students: true } } });
  if (g._count.students) throw conflict('GUARDIAN_IN_USE', 'Remove this guardian from their children before deleting them.');
  if (g.userId) throw conflict('GUARDIAN_IN_USE', 'This guardian has a parent account. Deactivate it instead of deleting the guardian.');
  await db.$transaction([
    db.guardian.delete({ where: { schoolId_id: { schoolId, id } } }),
    log(db, user, 'guardian.deleted', id, `Deleted guardian ${guardianFullName(g)}`),
  ]);
}

// ---------------------------------------------------------------------------
// Links to students
// ---------------------------------------------------------------------------

/**
 * Links the guardian to students of this school in one transaction. For each
 * student, `isPrimary` moves the primary contact to this guardian; a student
 * with no guardian yet gets this one as primary whatever was chosen.
 */
export async function linkStudents(req, id, { students: rows }) {
  const { db, user } = req;
  const g = await loadGuardian(db, id);
  const ids = rows.map((r) => r.studentId);
  const found = await db.student.findMany({
    where: { id: { in: ids } },
    select: { id: true, firstName: true, lastName: true, guardians: { select: { guardianId: true, isPrimary: true } } },
  });
  if (found.length !== ids.length) throw validation('students', 'A chosen student was not found in this school. Search again and choose from the list.');
  const byId = new Map(found.map((s) => [s.id, s]));
  const already = found.filter((s) => s.guardians.some((x) => x.guardianId === id));
  if (already.length) {
    throw conflict('ALREADY_LINKED', `${already.map(studentFullName).join(', ')} ${already.length === 1 ? 'is' : 'are'} already linked to this guardian. Change the existing link instead.`);
  }

  const clearPrimary = [];
  const links = rows.map((r) => {
    const s = byId.get(r.studentId);
    const isPrimary = r.isPrimary || s.guardians.length === 0;
    if (isPrimary && s.guardians.some((x) => x.isPrimary)) clearPrimary.push(s.id);
    return { studentId: s.id, guardianId: id, relationship: r.relationship, isPrimary, isEmergencyContact: r.isEmergencyContact };
  });
  const names = rows.map((r) => studentFullName(byId.get(r.studentId))).join(', ');
  try {
    await db.$transaction([
      ...(clearPrimary.length ? [db.studentGuardian.updateMany({ where: { studentId: { in: clearPrimary }, isPrimary: true }, data: { isPrimary: false } })] : []),
      db.studentGuardian.createMany({ data: links }),
      log(db, user, 'guardian.linked', id, `Linked ${guardianFullName(g)} to ${names}`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return getGuardian(req, id);
}

async function loadLink(db, guardianId, studentId) {
  const link = await db.studentGuardian.findFirst({
    where: { guardianId, studentId },
    include: {
      guardian: { select: { firstName: true, lastName: true } },
      student: { select: { firstName: true, lastName: true, guardians: { select: { guardianId: true, isPrimary: true, isEmergencyContact: true } } } },
    },
  });
  if (!link) throw notFound('This guardian is not linked to that student');
  return link;
}

/** Changes the relationship, emergency-contact flag or primary contact of one link. */
export async function updateLink(req, id, studentId, data) {
  const { db, user } = req;
  const link = await loadLink(db, id, studentId);
  const child = studentFullName(link.student);
  if (data.isPrimary === false && link.isPrimary) {
    throw conflict(
      'PRIMARY_REQUIRED',
      link.student.guardians.length > 1
        ? `${child} must have a primary contact. Make another of their guardians the primary contact instead.`
        : `${guardianFullName(link.guardian)} is ${child}'s only guardian, so they stay the primary contact.`,
    );
  }
  const makePrimary = data.isPrimary === true && !link.isPrimary;
  const changes = [];
  if (data.relationship && data.relationship !== link.relationship) changes.push(`relationship ${link.relationship} → ${data.relationship}`);
  if (makePrimary) changes.push('now primary contact');
  if (data.isEmergencyContact !== undefined && data.isEmergencyContact !== link.isEmergencyContact) changes.push(data.isEmergencyContact ? 'now emergency contact' : 'no longer emergency contact');

  try {
    await db.$transaction([
      ...(makePrimary ? [db.studentGuardian.updateMany({ where: { studentId, isPrimary: true }, data: { isPrimary: false } })] : []),
      db.studentGuardian.updateMany({
        where: { studentId, guardianId: id },
        data: {
          ...(data.relationship ? { relationship: data.relationship } : {}),
          ...(data.isEmergencyContact !== undefined ? { isEmergencyContact: data.isEmergencyContact } : {}),
          ...(makePrimary ? { isPrimary: true } : {}),
        },
      }),
      log(db, user, 'guardian.link_updated', id, `${guardianFullName(link.guardian)} and ${child}: ${changes.join(', ') || 'no changes'}`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return getGuardian(req, id);
}

/**
 * Removes the link (both records stay). A student's last guardian can't be
 * removed. If this guardian was the primary contact, another guardian (an
 * emergency contact first) becomes primary; `promoted` names them.
 */
export async function removeLink(req, id, studentId) {
  const { db, user } = req;
  const link = await loadLink(db, id, studentId);
  const child = studentFullName(link.student);
  const others = link.student.guardians.filter((x) => x.guardianId !== id);
  if (!others.length) {
    throw conflict('LAST_GUARDIAN', `${child} must keep at least one parent or guardian. Link another guardian to ${child} first.`);
  }
  const next = link.isPrimary ? (others.find((x) => x.isEmergencyContact) ?? others[0]) : null;
  const promoted = next ? await db.guardian.findFirst({ where: { id: next.guardianId }, select: { id: true, firstName: true, lastName: true } }) : null;
  try {
    await db.$transaction([
      db.studentGuardian.deleteMany({ where: { studentId, guardianId: id } }),
      ...(next ? [db.studentGuardian.updateMany({ where: { studentId, guardianId: next.guardianId }, data: { isPrimary: true } })] : []),
      log(db, user, 'guardian.unlinked', id, `Removed ${guardianFullName(link.guardian)} from ${child}${promoted ? `; ${guardianFullName(promoted)} is now the primary contact` : ''}`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  return { guardian: await getGuardian(req, id), promoted: promoted && { id: promoted.id, name: guardianFullName(promoted), student: child } };
}

// ---------------------------------------------------------------------------
// Parent sign-in accounts (role parent; parents are not billed)
// ---------------------------------------------------------------------------

async function loadWithAccount(db, id) {
  const g = await loadGuardian(db, id, { user: true });
  if (!g.user) throw notFound('This guardian has no parent account');
  return g;
}

/** Only parent accounts are managed here; a linked staff account (e.g. a teacher who is also a parent) is not. */
async function loadParentAccount(db, id) {
  const g = await loadWithAccount(db, id);
  if (g.user.role !== 'parent') {
    throw conflict(
      'NOT_A_PARENT_ACCOUNT',
      `This guardian signs in with their ${ROLE_LABELS[g.user.role]} account. Manage that account in Teachers & Staff (or their own profile), not here.`,
    );
  }
  return g;
}

/** Roles whose accounts can belong to a guardian (students can't). */
const LINKABLE_ROLES = ALL_ROLES.filter((r) => r !== 'student');

/**
 * Creates a parent account for the guardian: role parent, in this school,
 * linked by Guardian.userId. The password (typed, or made here and returned
 * once) is stored only as a hash and must be changed at first sign-in.
 */
export async function createParentAccount(req, id, data) {
  const { db, schoolId, user } = req;
  const g = await loadGuardian(db, id);
  if (g.userId) throw conflict('ACCOUNT_EXISTS', 'This guardian already has a parent account.');
  // One email = one account in a school. If the guardian already has one (e.g.
  // they are also a teacher or the administrator), offer to link it instead.
  const existing = await db.user.findFirst({ where: { email: data.email }, select: { id: true, firstName: true, lastName: true, role: true, guardian: { select: { id: true } } } });
  if (existing) {
    const who = `${existing.firstName} ${existing.lastName}`;
    if (existing.guardian || !LINKABLE_ROLES.includes(existing.role)) {
      throw conflict('ALREADY_EXISTS', `That email already belongs to ${who}'s account, which can't be linked here. Use another email.`, { fields: ['email'] });
    }
    throw conflict(
      'EMAIL_HAS_ACCOUNT',
      `That email already belongs to ${who}'s ${ROLE_LABELS[existing.role]} account. Link that account instead, so they keep one sign-in and also see their children.`,
      { fields: ['email'], account: { id: existing.id, name: who, role: existing.role } },
    );
  }
  // No password typed: the surname is the first password (they must change it at first sign-in).
  const generated = data.password ? null : initialPassword(await initialPasswordMode(db, schoolId), g.lastName);
  const passwordHash = await hashPassword(data.password ?? generated);
  const userId = newId();
  try {
    await db.$transaction([
      db.user.create({
        data: { id: userId, email: data.email, username: data.username, firstName: g.firstName, lastName: g.lastName, role: 'parent', passwordHash, mustChangePassword: true },
      }),
      db.guardian.update({ where: { schoolId_id: { schoolId, id } }, data: { userId } }),
      log(db, user, 'guardian.account_created', id, `Created a parent account for ${guardianFullName(g)} (${data.email})`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  const account = await db.user.findFirst({ where: { id: userId }, select: ACCOUNT_SELECT });
  return { account: toAccount(account), temporaryPassword: generated };
}

/**
 * Accounts of this school not linked to any guardian: parent accounts, and
 * staff accounts (admin, bursar, teacher) of people who are also parents.
 */
export async function listLinkableParentAccounts(req) {
  return req.db.user.findMany({
    where: { role: { in: LINKABLE_ROLES }, guardian: null },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    select: { id: true, email: true, username: true, firstName: true, lastName: true, role: true, isActive: true },
  });
}

/**
 * Links an existing account of this school that no guardian uses yet. A staff
 * account keeps its role and permissions and also gets "My Children".
 */
export async function linkParentAccount(req, id, { userId }) {
  const { db, schoolId, user } = req;
  const g = await loadGuardian(db, id);
  if (g.userId) throw conflict('ACCOUNT_EXISTS', 'This guardian already has a parent account.');
  const target = await db.user.findFirst({ where: { id: userId }, select: { ...ACCOUNT_SELECT, guardian: { select: { id: true } } } });
  if (!target || !LINKABLE_ROLES.includes(target.role)) throw validation('userId', 'Choose an account from the list');
  if (target.guardian) throw conflict('ACCOUNT_LINKED', 'That account already belongs to another guardian.');
  try {
    await db.$transaction([
      db.guardian.update({ where: { schoolId_id: { schoolId, id } }, data: { userId } }),
      log(db, user, 'guardian.account_linked', id, `Linked the ${target.role} account ${target.email} to ${guardianFullName(g)}`),
    ]);
  } catch (err) {
    if (err?.code === 'P2002') throw conflict('ACCOUNT_LINKED', 'That account already belongs to another guardian.');
    throw err;
  }
  return { account: toAccount(target) };
}

/** Email, username, and switching the account on or off (off signs it out everywhere). */
export async function updateParentAccount(req, id, data) {
  const { db, schoolId, user } = req;
  const g = await loadParentAccount(db, id);
  const account = g.user;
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
      ...accountStatusOps(db, { actor: user, target: account, isActive: data.isActive, source: 'guardian' }),
      log(db, user, 'guardian.account_updated', id, `Parent account of ${guardianFullName(g)}: ${changes.join(', ') || 'no changes'}`),
    ]);
  } catch (err) {
    throw uniqueError(err) ?? err;
  }
  const updated = await db.user.findFirst({ where: { id: account.id }, select: ACCOUNT_SELECT });
  return { account: toAccount(updated) };
}

/** A new temporary password: signs the parent out everywhere; they choose their own at next sign-in. */
export async function resetParentPassword(req, id, data) {
  const { db, schoolId, user } = req;
  const g = await loadParentAccount(db, id);
  const generated = data.password ? null : temporaryPassword();
  await db.$transaction([
    db.user.update({
      where: { schoolId_id: { schoolId, id: g.user.id } },
      data: { passwordHash: await hashPassword(data.password ?? generated), mustChangePassword: true, tokenVersion: { increment: 1 } },
    }),
    ...passwordResetOps(db, { actor: user, target: g.user, method: data.password ? 'typed' : 'generated', source: 'guardian' }),
    log(db, user, 'guardian.password_reset', id, `Reset the parent account password of ${guardianFullName(g)}`),
  ]);
  return { temporaryPassword: generated };
}

/** Unlinks the account from the guardian. The account itself is kept (switch a parent account off separately). */
export async function unlinkAccount(req, id) {
  const { db, schoolId, user } = req;
  const g = await loadWithAccount(db, id);
  await db.$transaction([
    db.guardian.update({ where: { schoolId_id: { schoolId, id } }, data: { userId: null } }),
    log(db, user, 'guardian.account_unlinked', id, `Unlinked the account ${g.user.email} from ${guardianFullName(g)}`),
  ]);
  return getGuardian(req, id);
}
