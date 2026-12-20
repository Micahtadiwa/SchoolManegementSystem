// Notices & Announcements. A notice has recipient groups (NoticeTarget); when it
// goes live they are resolved into NoticeRecipient rows (one per user account),
// which decide who can see it and hold the read receipts. Admins manage every
// notice; roles the school allows (settings.notices.publisherRoles) publish to
// the groups NOTICE_TARGETS_BY_ROLE gives them and manage only their own.
import {
  DEFAULT_NOTICE_SETTINGS,
  NOTICE_ATTACHMENTS_MAX,
  NOTICE_ATTACHMENT_MAX_BYTES,
  NOTICE_ATTACHMENT_TYPES,
  NOTICE_CATEGORIES,
  NOTICE_CATEGORY_LABELS,
  NOTICE_PRIORITIES,
  NOTICE_PRIORITY_LABELS,
  NOTICE_PUBLISHER_ROLE_OPTIONS,
  NOTICE_STATUS_LABELS,
  NOTICE_TARGETS_BY_ROLE,
  NOTICE_TARGET_LABELS,
  ROLES,
  ROLE_LABELS,
  baseRole,
  noticeRolesFor,
  canPublishNotices,
  formatFileSize,
  noticeDisplayStatus,
  noticeMimeForName,
  noticePreview,
  noticeSettingsSchema,
  studentFullName,
} from '@smc/shared';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { signFileToken } from '../lib/fileTokens.js';
import { newId } from '../lib/ids.js';
import { getSchoolLevels, validation } from '../lib/placement.js';
import { classOfTeacher } from '../lib/teaching.js';

const STAFF_ROLES = new Set([ROLES.ADMIN, ROLES.BURSAR, ROLES.TEACHER]);
/** Staff = every account whose base role is admin / bursar / teacher: principals, deputies, clerks and heads of department included. */
const isStaffRole = (role) => STAFF_ROLES.has(baseRole(role));
const USER_NAME_SELECT = { id: true, firstName: true, lastName: true, username: true, email: true, role: true, isActive: true };
const LIVE = ['scheduled', 'published'];
const PERSON = { select: { id: true, firstName: true, lastName: true, username: true } };
const userName = (u) => (u ? `${u.firstName} ${u.lastName}`.trim() || u.username : null);
const personName = (p) => (p ? `${p.firstName} ${p.lastName}`.trim() : null);
const log = (db, user, action, entityId, summary) =>
  db.activityLog.create({ data: { actorId: user?.id ?? null, action, entity: 'notice', entityId, summary: summary.slice(0, 255) } });

// ---------------------------------------------------------------------------
// Settings and access
// ---------------------------------------------------------------------------

export async function loadNoticeSettings(db) {
  const row = await db.schoolSettings.findFirst({ select: { notices: true } });
  const parsed = noticeSettingsSchema.safeParse({ ...DEFAULT_NOTICE_SETTINGS, ...(row?.notices && typeof row.notices === 'object' ? row.notices : {}) });
  return parsed.success ? parsed.data : { ...DEFAULT_NOTICE_SETTINGS };
}

/** What the signed-in user may do. Teachers' class scope: classes of the active year they teach. */
async function getAccess(req, settings) {
  const { db, user } = req;
  const isAdmin = user.role === ROLES.ADMIN;
  const canPublish = canPublishNotices(user.role, settings);
  const kinds = canPublish ? [...(NOTICE_TARGETS_BY_ROLE[user.role] ?? [])] : [];
  let classIds = null;
  if (canPublish && user.role === ROLES.TEACHER) {
    const staff = await db.staff.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true } });
    const classes = staff
      ? await db.schoolClass.findMany({ where: { archivedAt: null, academicYear: { isCurrent: true }, ...classOfTeacher(staff.id) }, select: { id: true } })
      : [];
    classIds = new Set(classes.map((c) => c.id));
  }
  return { isAdmin, canPublish, kinds, classIds, userId: user.id, roles: canPublish ? noticeRolesFor(user.role) : [] };
}

/**
 * Student and parent accounts of the children in these classes this year (a
 * teacher may pick them one by one). Set of user ids.
 */
async function familyAccountsInClasses(db, classIds) {
  if (!classIds?.size) return new Set();
  const students = await db.student.findMany({
    where: { archivedAt: null, enrollments: { some: { classId: { in: [...classIds] }, academicYear: { isCurrent: true } } } },
    select: { userId: true, guardians: { select: { guardian: { select: { userId: true } } } } },
  });
  return new Set(students.flatMap((s) => [s.userId, ...s.guardians.map((g) => g.guardian.userId)]).filter(Boolean));
}

const canManage = (a, n) => a.isAdmin || (a.canPublish && n.authorId === a.userId);

function rights(a, n) {
  const manage = canManage(a, n);
  const archived = n.status === 'archived';
  const live = n.status !== 'draft' && n.publishedAt && new Date(n.publishedAt) <= new Date();
  return {
    canEdit: manage && !archived,
    canPin: manage && !archived,
    canArchive: manage && !archived,
    canRestore: manage && archived,
    // Authors delete drafts and notices nobody has seen yet; published ones are archived (admins may delete).
    canDelete: manage && (a.isAdmin || n.status === 'draft' || !live),
    canSeeReceipts: manage && n.status !== 'draft',
  };
}

export async function getSettings(req) {
  const settings = await loadNoticeSettings(req.db);
  return { settings, roleOptions: NOTICE_PUBLISHER_ROLE_OPTIONS.map((r) => ({ value: r, label: ROLE_LABELS[r] })) };
}

export async function saveSettings(req, data) {
  const { db, user } = req;
  await db.$transaction([
    db.schoolSettings.updateMany({ data: { notices: data } }),
    db.activityLog.create({ data: { actorId: user.id, action: 'notices.settings_updated', entity: 'notice_settings', entityId: null, summary: `Notice publishers: administrators${data.publisherRoles.length ? `, ${data.publisherRoles.map((r) => ROLE_LABELS[r].toLowerCase()).join(', ')}` : ' only'}` } }),
  ]);
  return getSettings(req);
}

// ---------------------------------------------------------------------------
// Options and recipient search
// ---------------------------------------------------------------------------

export async function getOptions(req) {
  const { db } = req;
  const settings = await loadNoticeSettings(db);
  const a = await getAccess(req, settings);
  let levels = [];
  let classes = [];
  if (a.canPublish) {
    const [all, cls] = await Promise.all([
      getSchoolLevels(db),
      db.schoolClass.findMany({ where: { archivedAt: null, academicYear: { isCurrent: true }, ...(a.classIds ? { id: { in: [...a.classIds] } } : {}) }, orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }], select: { id: true, name: true, levelId: true } }),
    ]);
    levels = a.kinds.includes('level') ? all.filter((l) => l.isActive).map((l) => ({ id: l.id, name: l.name })) : [];
    classes = cls;
  }
  return {
    access: { isAdmin: a.isAdmin, canPublish: a.canPublish, targetKinds: a.kinds },
    settings,
    categories: NOTICE_CATEGORIES.map((c) => ({ value: c, label: NOTICE_CATEGORY_LABELS[c] })),
    priorities: NOTICE_PRIORITIES.map((p) => ({ value: p, label: NOTICE_PRIORITY_LABELS[p] })),
    levels,
    classes,
    /** Roles this publisher may send to (whole role, or pick accounts of it). */
    roles: a.roles.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
    limits: { attachmentMaxBytes: NOTICE_ATTACHMENT_MAX_BYTES, attachmentsMax: NOTICE_ATTACHMENTS_MAX },
  };
}

/** Students / parents / staff a publisher may pick (teachers: from their classes only). */
export async function searchRecipients(req, { kind, q, role }) {
  const { db } = req;
  const settings = await loadNoticeSettings(db);
  const a = await getAccess(req, settings);
  if (!a.kinds.includes(kind)) throw forbidden(`You can't send notices to individual ${kind === 'staff_member' ? 'staff' : kind === 'guardian' ? 'parents' : kind === 'user' ? 'people' : 'students'}`);
  const words = q.split(/\s+/).filter(Boolean).slice(0, 3);
  const nameMatch = words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' } }, { lastName: { contains: w, mode: 'insensitive' } }] }));
  if (kind === 'user') {
    // Any active sign-in account of a role this publisher may reach (teachers: staff accounts only).
    // Teachers also find the student / parent accounts of children they teach.
    const families = a.classIds ? await familyAccountsInClasses(db, a.classIds) : null;
    const roles = role ? a.roles.filter((r) => r === role) : a.roles;
    const familyRoles = [ROLES.STUDENT, ROLES.PARENT].filter((r) => !role || r === role);
    const reach = families && familyRoles.length && families.size ? [{ role: { in: roles } }, { id: { in: [...families] } }] : [{ role: { in: roles } }];
    const rows = await db.user.findMany({
      where: {
        isActive: true,
        AND: [{ OR: reach }, ...(role ? [{ role }] : [])],
        id: { not: a.userId },
        OR: [{ AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' } }, { lastName: { contains: w, mode: 'insensitive' } }, { username: { contains: w, mode: 'insensitive' } }] })) }, { email: { contains: q, mode: 'insensitive' } }],
      },
      take: 20, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: USER_NAME_SELECT,
    });
    return { results: rows.map((u) => ({ id: u.id, label: personName(u), sub: [ROLE_LABELS[u.role], u.email ?? u.username].filter(Boolean).join(' · '), hasAccount: true })) };
  }
  const inClasses = a.classIds ? { enrollments: { some: { classId: { in: [...a.classIds] } } } } : {};
  if (kind === 'student') {
    const rows = await db.student.findMany({
      where: { archivedAt: null, ...inClasses, OR: [{ AND: nameMatch }, { admissionNumber: { contains: q, mode: 'insensitive' } }] },
      take: 20, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: { id: true, firstName: true, middleName: true, lastName: true, admissionNumber: true, userId: true, enrollments: { where: { academicYear: { isCurrent: true } }, take: 1, select: { class: { select: { name: true } } } } },
    });
    return { results: rows.map((s) => ({ id: s.id, label: studentFullName(s), sub: [s.admissionNumber, s.enrollments[0]?.class.name].filter(Boolean).join(' · '), hasAccount: Boolean(s.userId) })) };
  }
  if (kind === 'guardian') {
    const rows = await db.guardian.findMany({
      where: { AND: [{ OR: [{ AND: nameMatch }, { phone: { contains: q } }, { email: { contains: q, mode: 'insensitive' } }] }, ...(a.classIds ? [{ students: { some: { student: { archivedAt: null, ...inClasses } } } }] : [])] },
      take: 20, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: { id: true, firstName: true, lastName: true, userId: true, students: { take: 3, select: { student: { select: { firstName: true, lastName: true } } } } },
    });
    return { results: rows.map((g) => ({ id: g.id, label: personName(g), sub: g.students.length ? `Parent of ${g.students.map((l) => personName(l.student)).join(', ')}` : 'No linked child', hasAccount: Boolean(g.userId) })) };
  }
  const rows = await db.staff.findMany({
    where: { archivedAt: null, AND: nameMatch },
    take: 20, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    select: { id: true, firstName: true, lastName: true, jobTitle: true, userId: true },
  });
  return { results: rows.map((s) => ({ id: s.id, label: personName(s), sub: s.jobTitle ?? 'Staff', hasAccount: Boolean(s.userId) })) };
}

// ---------------------------------------------------------------------------
// Targets and recipients
// ---------------------------------------------------------------------------

/** Checks every target exists in this school and is one this user may send to (403 / 400). */
async function validateTargets(db, a, targets) {
  for (const t of targets) {
    if (!a.kinds.includes(t.kind)) throw forbidden(`You can't send notices to ${NOTICE_TARGET_LABELS[t.kind].toLowerCase()}`);
  }
  const ids = (k, f) => targets.filter((t) => t.kind === k).map((t) => t[f]);
  for (const t of targets) {
    if (t.kind === 'role' && !a.roles.includes(t.userRole)) throw forbidden(`You can't send notices to every ${ROLE_LABELS[t.userRole] ?? 'account of that role'}`);
  }
  const userIds = ids('user', 'userId');
  const pickedUsers = userIds.length ? await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, role: true, isActive: true } }) : [];
  const families = a.classIds && pickedUsers.some((u) => !a.roles.includes(u.role)) ? await familyAccountsInClasses(db, a.classIds) : null;
  targets.forEach((t, i) => {
    if (t.kind !== 'user') return;
    const u = pickedUsers.find((x) => x.id === t.userId);
    if (!u || !u.isActive) throw validation(`targets.${i}.userId`, 'That person has no active account in your school');
    if (!a.roles.includes(u.role) && !(families?.has(u.id))) {
      throw forbidden(a.classIds ? 'You can only send notices to staff and to the students and parents of classes you teach' : `You can't send notices to individual ${ROLE_LABELS[u.role].toLowerCase()} accounts. Use their class, student or parent instead.`);
    }
  });
  const [levels, classes, students, guardians, staff] = await Promise.all([
    ids('level', 'levelId').length ? getSchoolLevels(db) : [],
    ids('class', 'classId').length ? db.schoolClass.findMany({ where: { id: { in: ids('class', 'classId') } }, select: { id: true, archivedAt: true } }) : [],
    ids('student', 'studentId').length ? db.student.findMany({ where: { id: { in: ids('student', 'studentId') } }, select: { id: true, archivedAt: true, enrollments: { where: { academicYear: { isCurrent: true } }, select: { classId: true } } } }) : [],
    ids('guardian', 'guardianId').length ? db.guardian.findMany({ where: { id: { in: ids('guardian', 'guardianId') } }, select: { id: true, students: { select: { student: { select: { archivedAt: true, enrollments: { where: { academicYear: { isCurrent: true } }, select: { classId: true } } } } } } } }) : [],
    ids('staff_member', 'staffId').length ? db.staff.findMany({ where: { id: { in: ids('staff_member', 'staffId') } }, select: { id: true, archivedAt: true } }) : [],
  ]);
  const inScope = (enrollments) => !a.classIds || enrollments.some((e) => a.classIds.has(e.classId));
  targets.forEach((t, i) => {
    const path = `targets.${i}`;
    if (t.kind === 'level' && !levels.find((l) => l.id === t.levelId && l.isActive)) throw validation(`${path}.levelId`, 'Choose a grade your school uses');
    if (t.kind === 'class') {
      const c = classes.find((x) => x.id === t.classId);
      if (!c || c.archivedAt) throw validation(`${path}.classId`, 'Choose a class from the list');
      if (a.classIds && !a.classIds.has(c.id)) throw forbidden('You can only send notices to classes you teach');
    }
    if (t.kind === 'student') {
      const s = students.find((x) => x.id === t.studentId);
      if (!s || s.archivedAt) throw validation(`${path}.studentId`, 'Student not found');
      if (!inScope(s.enrollments)) throw forbidden('You can only send notices to students in classes you teach');
    }
    if (t.kind === 'guardian') {
      const g = guardians.find((x) => x.id === t.guardianId);
      if (!g) throw validation(`${path}.guardianId`, 'Parent not found');
      if (a.classIds && !g.students.some((l) => !l.student.archivedAt && inScope(l.student.enrollments))) throw forbidden('You can only send notices to parents of students in classes you teach');
    }
    if (t.kind === 'staff_member') {
      const s = staff.find((x) => x.id === t.staffId);
      if (!s || s.archivedAt) throw validation(`${path}.staffId`, 'Staff member not found');
    }
  });
}

/**
 * Who the targets reach now: Map userId -> { role, classId, className, levelId, via },
 * active accounts only, plus how many targeted students / parents have no account.
 */
export async function resolveRecipients(db, targets) {
  const kinds = new Set(targets.map((t) => t.kind));
  const needStudents = ['everyone', 'parents', 'students', 'level', 'class', 'student'].some((k) => kinds.has(k));
  const [users, students, guardians, staff] = await Promise.all([
    db.user.findMany({ where: { isActive: true }, select: { id: true, role: true } }),
    needStudents
      ? db.student.findMany({
          where: { archivedAt: null },
          select: { id: true, firstName: true, lastName: true, userId: true, guardians: { select: { guardian: { select: { id: true, userId: true } } } }, enrollments: { where: { academicYear: { isCurrent: true } }, take: 1, select: { class: { select: { id: true, name: true, levelId: true } } } } },
        })
      : [],
    kinds.has('parents') || kinds.has('everyone') || kinds.has('guardian')
      ? db.guardian.findMany({ where: kinds.has('guardian') && !kinds.has('parents') && !kinds.has('everyone') ? { id: { in: targets.filter((t) => t.kind === 'guardian').map((t) => t.guardianId) } } : {}, select: { id: true, userId: true, firstName: true, lastName: true } })
      : [],
    kinds.has('staff_member') ? db.staff.findMany({ where: { id: { in: targets.filter((t) => t.kind === 'staff_member').map((t) => t.staffId) } }, select: { id: true, userId: true } }) : [],
  ]);
  const roleOf = new Map(users.map((u) => [u.id, u.role]));
  // Class of each student account, and of each parent account (first child's).
  const classOfUser = new Map();
  for (const s of students) {
    const c = s.enrollments[0]?.class;
    if (s.userId && c) classOfUser.set(s.userId, { classId: c.id, className: c.name, levelId: c.levelId });
    for (const { guardian } of s.guardians) {
      if (guardian.userId && !classOfUser.has(guardian.userId)) classOfUser.set(guardian.userId, { classId: c?.id ?? null, className: c?.name ?? null, levelId: c?.levelId ?? null, child: `${s.firstName} ${s.lastName}` });
    }
  }
  const out = new Map();
  const noAccount = { students: new Set(), parents: new Set() };
  const add = (userId, via) => {
    if (!userId || !roleOf.has(userId) || out.has(userId)) return;
    const c = classOfUser.get(userId);
    out.set(userId, { role: roleOf.get(userId), classId: c?.classId ?? null, className: c?.className ?? null, levelId: c?.levelId ?? null, via: (c?.child && via === 'parent' ? `Parent of ${c.child}` : via === 'parent' ? 'Parent' : via).slice(0, 200) });
  };
  const addStudent = (s, t, via) => {
    if (t.includeStudents) {
      if (s.userId) add(s.userId, via);
      else noAccount.students.add(s.id);
    }
    if (t.includeParents) {
      for (const { guardian } of s.guardians) {
        if (guardian.userId) add(guardian.userId, 'parent');
        else noAccount.parents.add(guardian.id);
      }
    }
  };
  for (const t of targets) {
    if (t.kind === 'everyone') {
      for (const u of users) add(u.id, isStaffRole(u.role) ? 'Staff' : u.role === ROLES.STUDENT ? 'Student' : 'parent');
    } else if (t.kind === 'staff') {
      for (const u of users) if (isStaffRole(u.role)) add(u.id, 'All staff');
    } else if (t.kind === 'role') {
      for (const u of users) if (u.role === t.userRole) add(u.id, `All ${ROLE_LABELS[t.userRole]} accounts`);
    } else if (t.kind === 'user') {
      add(t.userId, 'Chosen');
    } else if (t.kind === 'parents') {
      for (const g of guardians) {
        if (g.userId) add(g.userId, 'parent');
        else noAccount.parents.add(g.id);
      }
      for (const u of users) if (u.role === ROLES.PARENT) add(u.id, 'parent');
    } else if (t.kind === 'students') {
      for (const s of students) addStudent(s, { includeStudents: true, includeParents: false }, 'All students');
    } else if (t.kind === 'level' || t.kind === 'class') {
      for (const s of students) {
        const c = s.enrollments[0]?.class;
        if (c && (t.kind === 'class' ? c.id === t.classId : c.levelId === t.levelId)) addStudent(s, t, `Student, ${c.name}`);
      }
    } else if (t.kind === 'student') {
      const s = students.find((x) => x.id === t.studentId);
      if (s) addStudent(s, { includeStudents: true, includeParents: t.includeParents }, 'Student (chosen)');
    } else if (t.kind === 'guardian') {
      const g = guardians.find((x) => x.id === t.guardianId);
      if (g?.userId) add(g.userId, 'parent');
      else if (g) noAccount.parents.add(g.id);
    } else if (t.kind === 'staff_member') {
      const s = staff.find((x) => x.id === t.staffId);
      if (s?.userId) add(s.userId, 'Staff (chosen)');
    }
  }
  return { recipients: out, noAccount: { students: noAccount.students.size, parents: noAccount.parents.size } };
}

function recipientSummary(recipients, noAccount) {
  const byRole = {};
  for (const r of recipients.values()) byRole[r.role] = (byRole[r.role] ?? 0) + 1;
  return { total: recipients.size, byRole: Object.entries(byRole).map(([role, count]) => ({ role, label: ROLE_LABELS[role], count })), noAccount };
}

export async function previewRecipients(req, { targets }) {
  const { db } = req;
  const settings = await loadNoticeSettings(db);
  const a = await getAccess(req, settings);
  if (!a.canPublish) throw forbidden('You are not allowed to publish notices');
  await validateTargets(db, a, targets);
  const { recipients, noAccount } = await resolveRecipients(db, targets);
  return { preview: recipientSummary(recipients, noAccount) };
}

/** Queries that make the stored recipients match `recipients` (read receipts of those kept stay). */
function syncRecipientOps(db, noticeId, recipients) {
  const ids = [...recipients.keys()];
  return [
    db.noticeRecipient.deleteMany({ where: { noticeId, ...(ids.length ? { userId: { notIn: ids } } : {}) } }),
    ...(ids.length ? [db.noticeRecipient.createMany({ data: ids.map((userId) => ({ noticeId, userId, ...recipients.get(userId) })), skipDuplicates: true })] : []),
  ];
}

const targetRow = (noticeId, t) => ({ noticeId, kind: t.kind, levelId: t.levelId, classId: t.classId, studentId: t.studentId, guardianId: t.guardianId, staffId: t.staffId, userRole: t.userRole ?? null, userId: t.userId ?? null, includeStudents: t.includeStudents, includeParents: t.includeParents });

/** In-app notifications to every recipient (never twice for one version). A failure never fails the action. */
async function notifyRecipients(db, notice, version) {
  try {
    const rows = await db.noticeRecipient.findMany({ where: { noticeId: notice.id }, select: { userId: true } });
    if (!rows.length) return 0;
    const prefix = notice.priority === 'urgent' ? 'Urgent: ' : notice.priority === 'important' ? 'Important: ' : '';
    const res = await db.notification.createMany({
      data: rows.map((r) => ({ userId: r.userId, key: `notice:${notice.id}:v${version}`, title: `${prefix}${notice.title}`.slice(0, 150), body: noticePreview(notice.body, 480), link: `/notices/${notice.id}` })),
      skipDuplicates: true,
    });
    await db.notice.updateMany({ where: { id: notice.id }, data: { notifyVersion: version, notifiedAt: new Date() } });
    return res.count;
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') console.error('Notice notification failed', err?.code ?? err?.message);
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Output shapes
// ---------------------------------------------------------------------------

const NOTICE_SELECT = {
  id: true, title: true, body: true, category: true, priority: true, status: true, publisherName: true, isPinned: true, pinnedAt: true,
  publishedAt: true, expiresAt: true, archivedAt: true, notifyVersion: true, notifiedAt: true, authorId: true, createdAt: true, updatedAt: true,
  author: PERSON,
  attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, fileName: true, mimeType: true, byteSize: true, isImage: true } },
};

const attachmentUrl = (schoolId, noticeId, attId) => `/notices/${noticeId}/attachments/${attId}/file?token=${encodeURIComponent(signFileToken(schoolId, `notice:${attId}`))}`;

function noticeOut(schoolId, n, extra = {}) {
  const shown = noticeDisplayStatus(n);
  return {
    id: n.id,
    title: n.title,
    body: n.body,
    preview: noticePreview(n.body),
    category: n.category,
    categoryLabel: NOTICE_CATEGORY_LABELS[n.category],
    priority: n.priority,
    priorityLabel: NOTICE_PRIORITY_LABELS[n.priority],
    status: shown,
    statusLabel: NOTICE_STATUS_LABELS[shown],
    storedStatus: n.status,
    publisher: n.publisherName ?? userName(n.author) ?? 'School',
    publisherName: n.publisherName,
    author: n.author ? { id: n.author.id, name: userName(n.author) } : null,
    isPinned: n.isPinned,
    pinnedAt: n.pinnedAt,
    publishedAt: n.publishedAt,
    expiresAt: n.expiresAt,
    archivedAt: n.archivedAt,
    notifiedAt: n.notifiedAt,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    attachments: (n.attachments ?? []).map((f) => ({ id: f.id, fileName: f.fileName, mimeType: f.mimeType, byteSize: f.byteSize, size: formatFileSize(f.byteSize), isImage: f.isImage, url: attachmentUrl(schoolId, n.id, f.id) })),
    ...extra,
  };
}

async function readCounts(db, ids) {
  if (!ids.length) return new Map();
  const [all, read] = await Promise.all([
    db.noticeRecipient.groupBy({ by: ['noticeId'], where: { noticeId: { in: ids } }, _count: { _all: true } }),
    db.noticeRecipient.groupBy({ by: ['noticeId'], where: { noticeId: { in: ids }, readAt: { not: null } }, _count: { _all: true } }),
  ]);
  const out = new Map(ids.map((id) => [id, { recipients: 0, read: 0 }]));
  for (const r of all) out.get(r.noticeId).recipients = r._count._all;
  for (const r of read) out.get(r.noticeId).read = r._count._all;
  return out;
}
const withCounts = (counts, id) => {
  const c = counts.get(id) ?? { recipients: 0, read: 0 };
  return { recipients: c.recipients, readCount: c.read, unreadCount: c.recipients - c.read, readPercent: c.recipients ? Math.round((c.read / c.recipients) * 100) : null };
};

function targetOut(t) {
  const who = { students: t.includeStudents, parents: t.includeParents };
  const audience = t.kind === 'level' || t.kind === 'class' ? ` (${[who.students && 'students', who.parents && 'parents'].filter(Boolean).join(' and ')})` : '';
  const name = t.kind === 'level' ? t.level?.name : t.kind === 'class' ? t.class?.name : t.kind === 'student' ? (t.student ? studentFullName(t.student) : null) : t.kind === 'guardian' ? personName(t.guardian) : t.kind === 'staff_member' ? personName(t.staff)
    : t.kind === 'role' ? ROLE_LABELS[t.userRole] : t.kind === 'user' ? (t.user ? `${personName(t.user)} (${ROLE_LABELS[t.user.role]})` : null) : null;
  return {
    kind: t.kind, levelId: t.levelId, classId: t.classId, studentId: t.studentId, guardianId: t.guardianId, staffId: t.staffId, userRole: t.userRole, userId: t.userId,
    includeStudents: t.includeStudents, includeParents: t.includeParents,
    name,
    label: name ? `${NOTICE_TARGET_LABELS[t.kind]}: ${name}${audience}${t.kind === 'student' && t.includeParents ? ' (and parents)' : ''}` : NOTICE_TARGET_LABELS[t.kind],
  };
}
const TARGET_INCLUDE = {
  level: { select: { name: true } },
  class: { select: { name: true } },
  student: { select: { firstName: true, middleName: true, lastName: true } },
  guardian: { select: { firstName: true, lastName: true } },
  staff: { select: { firstName: true, lastName: true } },
  user: { select: { firstName: true, lastName: true, username: true, role: true } },
};

// ---------------------------------------------------------------------------
// Notices board (recipients)
// ---------------------------------------------------------------------------

/** Notices this user received that are live now (published, not archived; expired only when asked). */
function visibleWhere(userId, now, { includeExpired = false } = {}) {
  return {
    status: { in: LIVE },
    publishedAt: { lte: now },
    recipients: { some: { userId } },
    ...(includeExpired ? {} : { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }),
  };
}

// ---------------------------------------------------------------------------
// People who joined after a notice went out
// ---------------------------------------------------------------------------

/** userId -> Map(noticeId -> checked at): live notices already found not to be for this user (rechecked after 10 min). */
const notForUser = new Map();
const RECHECK_MS = 10 * 60 * 1000;

/** Does one target reach this user? me = the user's own records (see syncMyNotices). */
function targetReaches(t, me) {
  switch (t.kind) {
    case 'everyone': return true;
    case 'staff': return isStaffRole(me.role);
    case 'parents': return me.role === ROLES.PARENT || me.guardianIds.length > 0;
    case 'students': return Boolean(me.student);
    case 'role': return me.role === t.userRole;
    case 'user': return me.id === t.userId;
    case 'staff_member': return me.staffId === t.staffId;
    case 'guardian': return me.guardianIds.includes(t.guardianId);
    case 'student': return me.student?.id === t.studentId || (t.includeParents && me.children.some((c) => c.id === t.studentId));
    case 'class':
    case 'level': {
      const inIt = (c) => c && (t.kind === 'class' ? c.classId === t.classId : c.levelId === t.levelId);
      return (t.includeStudents && inIt(me.student)) || (t.includeParents && me.children.some(inIt));
    }
    default: return false;
  }
}

/**
 * Adds this user to live notices whose groups they belong to now but which
 * were sent before they had an account (or joined the class, grade…). Gives
 * them a normal recipient row, so read receipts work; never notifies. Only
 * adds: someone who left a group keeps what they already received.
 */
export async function syncMyNotices(db, user) {
  const now = new Date();
  const candidates = await db.notice.findMany({
    where: { status: { in: LIVE }, publishedAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], recipients: { none: { userId: user.id } } },
    select: { id: true, targets: { select: { kind: true, levelId: true, classId: true, studentId: true, guardianId: true, staffId: true, userRole: true, userId: true, includeStudents: true, includeParents: true } } },
    take: 200,
  });
  if (!candidates.length) return 0;
  const seen = notForUser.get(user.id) ?? new Map();
  const todo = candidates.filter((n) => !(seen.get(n.id) > now.getTime() - RECHECK_MS));
  if (!todo.length) return 0;
  const current = { where: { academicYear: { isCurrent: true } }, take: 1, select: { class: { select: { id: true, name: true, levelId: true } } } };
  const [staff, guardians, student] = await Promise.all([
    db.staff.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true } }),
    db.guardian.findMany({ where: { userId: user.id }, select: { id: true, students: { select: { student: { select: { id: true, firstName: true, lastName: true, archivedAt: true, enrollments: current } } } } } }),
    db.student.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true, enrollments: current } }),
  ]);
  const place = (s) => { const c = s.enrollments[0]?.class; return { id: s.id, classId: c?.id ?? null, className: c?.name ?? null, levelId: c?.levelId ?? null, name: s.firstName ? `${s.firstName} ${s.lastName}` : null }; };
  const me = {
    id: user.id,
    role: user.accountRole ?? user.role,
    staffId: staff?.id ?? null,
    guardianIds: guardians.map((g) => g.id),
    children: guardians.flatMap((g) => g.students.filter((l) => !l.student.archivedAt).map((l) => place(l.student))),
    student: student ? place(student) : null,
  };
  const own = me.student ?? me.children[0] ?? null;
  const add = [];
  for (const n of todo) {
    if (n.targets.some((t) => targetReaches(t, me))) {
      add.push({ noticeId: n.id, userId: user.id, role: me.role, classId: own?.classId ?? null, className: own?.className ?? null, levelId: own?.levelId ?? null, via: (me.student ? 'Student' : me.children.length && !isStaffRole(me.role) ? `Parent of ${me.children[0].name}` : isStaffRole(me.role) ? 'Staff' : 'Added later').slice(0, 200) });
    } else {
      seen.set(n.id, now.getTime());
    }
  }
  if (seen.size) notForUser.set(user.id, seen);
  if (notForUser.size > 5000) notForUser.clear();
  if (add.length) await db.noticeRecipient.createMany({ data: add, skipDuplicates: true });
  return add.length;
}

export async function getBoard(req, f) {
  const { db, user, schoolId } = req;
  await syncMyNotices(db, user);
  const now = new Date();
  const and = [visibleWhere(user.id, now, f)];
  if (f.q) and.push({ OR: [{ title: { contains: f.q, mode: 'insensitive' } }, { body: { contains: f.q, mode: 'insensitive' } }] });
  if (f.category) and.push({ category: f.category });
  if (f.priority) and.push({ priority: f.priority });
  if (f.from) and.push({ publishedAt: { gte: new Date(`${f.from}T00:00:00`) } });
  if (f.to) and.push({ publishedAt: { lt: new Date(new Date(`${f.to}T00:00:00`).getTime() + 86400000) } });
  if (f.state === 'unread') and.push({ recipients: { some: { userId: user.id, readAt: null } } });
  if (f.state === 'read') and.push({ recipients: { some: { userId: user.id, readAt: { not: null } } } });
  const select = { ...NOTICE_SELECT, recipients: { where: { userId: user.id }, select: { readAt: true } } };
  const [pinned, rows, total, unread] = await Promise.all([
    db.notice.findMany({ where: { AND: [...and, { isPinned: true }] }, orderBy: [{ pinnedAt: 'desc' }], take: 20, select }),
    db.notice.findMany({ where: { AND: [...and, { isPinned: false }] }, orderBy: [{ publishedAt: 'desc' }], skip: (f.page - 1) * f.pageSize, take: f.pageSize, select }),
    db.notice.count({ where: { AND: [...and, { isPinned: false }] } }),
    db.noticeRecipient.count({ where: { userId: user.id, readAt: null, notice: visibleWhere(user.id, now) } }),
  ]);
  const out = (n) => noticeOut(schoolId, n, { readAt: n.recipients[0]?.readAt ?? null, isRead: Boolean(n.recipients[0]?.readAt) });
  return { pinned: pinned.map(out), notices: rows.map(out), total, page: f.page, pageSize: f.pageSize, unread };
}

export async function unreadCount(req) {
  const { db, user } = req;
  await syncMyNotices(db, user);
  return { unread: await db.noticeRecipient.count({ where: { userId: user.id, readAt: null, notice: visibleWhere(user.id, new Date()) } }) };
}

// ---------------------------------------------------------------------------
// Details (recipients and managers)
// ---------------------------------------------------------------------------

export async function getNotice(req, id) {
  const { db, user, schoolId } = req;
  const [settings] = await Promise.all([loadNoticeSettings(db), syncMyNotices(db, user)]);
  const a = await getAccess(req, settings);
  const n = await db.notice.findFirst({
    where: { id },
    select: { ...NOTICE_SELECT, archivedBy: PERSON, updatedBy: PERSON, targets: { include: TARGET_INCLUDE }, recipients: { where: { userId: user.id }, select: { id: true, readAt: true, lastViewedAt: true, viewCount: true } } },
  });
  const missing = notFound('Notice not found');
  if (!n) throw missing;
  const now = new Date();
  const manage = canManage(a, n);
  const mine = n.recipients[0] ?? null;
  const visible = Boolean(mine) && LIVE.includes(n.status) && n.publishedAt && n.publishedAt <= now;
  if (!manage && !visible) throw missing;

  // Read receipt: first read kept; later views counted.
  let receipt = mine;
  if (visible) {
    await db.$transaction([
      db.noticeRecipient.update({ where: { id: mine.id }, data: { lastViewedAt: now, viewCount: { increment: 1 } } }),
      db.noticeRecipient.updateMany({ where: { id: mine.id, readAt: null }, data: { readAt: now } }),
    ]);
    receipt = { readAt: mine.readAt ?? now, lastViewedAt: now, viewCount: mine.viewCount + 1 };
  }
  const extra = { readAt: receipt?.readAt ?? null, isRead: Boolean(receipt?.readAt), isRecipient: Boolean(mine), access: rights(a, n) };
  if (manage) {
    const [counts, history] = await Promise.all([
      readCounts(db, [n.id]),
      db.activityLog.findMany({ where: { entity: 'notice', entityId: n.id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, summary: true, createdAt: true, actor: PERSON } }),
    ]);
    Object.assign(extra, withCounts(counts, n.id), {
      targets: n.targets.map(targetOut),
      archivedBy: userName(n.archivedBy),
      updatedBy: userName(n.updatedBy),
      notifyVersion: n.notifyVersion,
      history: history.map((h) => ({ id: h.id, summary: h.summary, at: h.createdAt, by: userName(h.actor) })),
    });
  }
  return { notice: noticeOut(schoolId, n, extra) };
}

// ---------------------------------------------------------------------------
// Create / edit / publish
// ---------------------------------------------------------------------------

async function loadForManage(req, a, id) {
  const n = await req.db.notice.findFirst({ where: { id }, select: { ...NOTICE_SELECT, targets: true } });
  if (!n) throw notFound('Notice not found');
  if (!canManage(a, n)) {
    if (!a.canPublish) throw notFound('Notice not found');
    throw forbidden('You can only change notices you published');
  }
  return n;
}

/** Create (id null) or edit. Live notices stay live; drafts publish (now or scheduled) with mode "publish". */
export async function saveNotice(req, id, data) {
  const { db, user } = req;
  const settings = await loadNoticeSettings(db);
  const a = await getAccess(req, settings);
  if (!a.canPublish) throw forbidden('You are not allowed to publish notices');
  const before = id ? await loadForManage(req, a, id) : null;
  if (before?.status === 'archived') throw conflict('NOTICE_ARCHIVED', 'This notice is archived. Restore it to make changes.');
  await validateTargets(db, a, data.targets);

  const now = new Date();
  const wasLive = before && LIVE.includes(before.status);
  const goLive = wasLive || data.mode === 'publish';
  let publishedAt = null;
  let status = 'draft';
  if (goLive) {
    publishedAt = data.publishedAt ?? before?.publishedAt ?? now;
    // A notice already seen keeps its publication time unless it is moved on purpose.
    status = publishedAt.getTime() > now.getTime() + 30_000 ? 'scheduled' : 'published';
    if (!data.targets.length) throw validation('targets', 'Choose who receives it');
  } else if (data.publishedAt) {
    publishedAt = data.publishedAt;
  }
  if (data.expiresAt && data.expiresAt <= (publishedAt ?? now)) throw validation('expiresAt', 'Must be after the publication date');
  if (goLive && data.expiresAt && data.expiresAt <= now) throw validation('expiresAt', 'This expiry date has already passed');

  const noticeId = id ?? newId();
  const fields = {
    title: data.title, body: data.body, category: data.category, priority: data.priority, publisherName: data.publisherName,
    publishedAt, expiresAt: data.expiresAt, status, isPinned: data.isPinned,
    pinnedAt: data.isPinned ? (before?.isPinned ? before.pinnedAt : now) : null,
    updatedById: user.id,
  };
  const resolved = goLive ? await resolveRecipients(db, data.targets) : null;
  const verb = !before ? (status === 'draft' ? 'Created draft' : status === 'scheduled' ? 'Scheduled' : 'Published') : !wasLive && goLive ? (status === 'scheduled' ? 'Scheduled' : 'Published') : 'Edited';
  await db.$transaction([
    before ? db.notice.update({ where: { id: noticeId }, data: fields }) : db.notice.create({ data: { id: noticeId, ...fields, authorId: user.id } }),
    db.noticeTarget.deleteMany({ where: { noticeId } }),
    ...(data.targets.length ? [db.noticeTarget.createMany({ data: data.targets.map((t) => targetRow(noticeId, t)) })] : []),
    ...(resolved ? syncRecipientOps(db, noticeId, resolved.recipients) : []),
    log(db, user, verb === 'Edited' ? 'notices.edited' : `notices.${verb.toLowerCase().replace(' ', '_')}`, noticeId, `${verb} "${data.title}"${resolved ? ` for ${resolved.recipients.size} recipient${resolved.recipients.size === 1 ? '' : 's'}` : ''}`),
  ]);

  // Notify: on first going live (unless notify is false), or on an edit only when asked.
  let notified = 0;
  const liveNow = status === 'published';
  if (liveNow && (!before?.notifiedAt ? data.notify !== false : data.notify === true)) {
    notified = await notifyRecipients(db, { id: noticeId, title: data.title, body: data.body, priority: data.priority }, (before?.notifyVersion ?? 0) + 1);
    if (notified && before?.notifiedAt) await log(db, user, 'notices.renotified', noticeId, `Notified ${notified} recipient${notified === 1 ? '' : 's'} again`);
  }
  const out = await getNotice(req, noticeId);
  return { ...out, notified, recipients: resolved ? recipientSummary(resolved.recipients, resolved.noAccount) : null };
}

/** Publish a draft as it is (now, or at its publication date). */
export async function publishNotice(req, id, { notify }) {
  const { db } = req;
  const settings = await loadNoticeSettings(db);
  const a = await getAccess(req, settings);
  const n = await loadForManage(req, a, id);
  if (n.status !== 'draft') throw conflict('NOTICE_NOT_DRAFT', 'Only drafts can be published this way');
  return saveNotice(req, id, {
    title: n.title, body: n.body, category: n.category, priority: n.priority, publisherName: n.publisherName,
    publishedAt: n.publishedAt && n.publishedAt > new Date() ? n.publishedAt : null, expiresAt: n.expiresAt, isPinned: n.isPinned,
    targets: n.targets.map((t) => ({ kind: t.kind, levelId: t.levelId, classId: t.classId, studentId: t.studentId, guardianId: t.guardianId, staffId: t.staffId, userRole: t.userRole, userId: t.userId, includeStudents: t.includeStudents, includeParents: t.includeParents })),
    mode: 'publish', notify,
  });
}

export async function pinNotice(req, id, { pinned }) {
  const { db, user } = req;
  const a = await getAccess(req, await loadNoticeSettings(db));
  const n = await loadForManage(req, a, id);
  if (n.status === 'archived') throw conflict('NOTICE_ARCHIVED', 'Restore the notice before pinning it');
  if (n.isPinned !== pinned) {
    await db.$transaction([
      db.notice.update({ where: { id }, data: { isPinned: pinned, pinnedAt: pinned ? new Date() : null } }),
      log(db, user, pinned ? 'notices.pinned' : 'notices.unpinned', id, `${pinned ? 'Pinned' : 'Unpinned'} "${n.title}"`),
    ]);
  }
  return getNotice(req, id);
}

export async function archiveNotice(req, id) {
  const { db, user } = req;
  const a = await getAccess(req, await loadNoticeSettings(db));
  const n = await loadForManage(req, a, id);
  if (n.status === 'archived') throw conflict('NOTICE_ARCHIVED', 'Already archived');
  await db.$transaction([
    db.notice.update({ where: { id }, data: { status: 'archived', archivedAt: new Date(), archivedById: user.id, isPinned: false, pinnedAt: null } }),
    log(db, user, 'notices.archived', id, `Archived "${n.title}"`),
  ]);
  return getNotice(req, id);
}

export async function restoreNotice(req, id) {
  const { db, user } = req;
  const a = await getAccess(req, await loadNoticeSettings(db));
  const n = await loadForManage(req, a, id);
  if (n.status !== 'archived') throw conflict('NOTICE_NOT_ARCHIVED', 'This notice is not archived');
  // Back to where it was: drafts stay drafts; sent notices return without notifying again.
  const wasSent = Boolean(n.notifiedAt) || (await db.noticeRecipient.count({ where: { noticeId: id } })) > 0;
  const status = !wasSent || !n.publishedAt ? 'draft' : n.publishedAt > new Date() ? 'scheduled' : 'published';
  await db.$transaction([
    db.notice.update({ where: { id }, data: { status, archivedAt: null, archivedById: null } }),
    log(db, user, 'notices.restored', id, `Restored "${n.title}" (${NOTICE_STATUS_LABELS[status].toLowerCase()})`),
  ]);
  return getNotice(req, id);
}

export async function deleteNotice(req, id) {
  const { db, user } = req;
  const a = await getAccess(req, await loadNoticeSettings(db));
  const n = await loadForManage(req, a, id);
  if (!rights(a, n).canDelete) throw conflict('NOTICE_PUBLISHED', 'Published notices are archived, not deleted. Ask an administrator if it must be removed.');
  await db.$transaction([
    db.notice.delete({ where: { id } }),
    log(db, user, 'notices.deleted', id, `Deleted "${n.title}"`),
  ]);
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const SIGNATURE = {
  'application/pdf': (b) => b.toString('ascii', 0, 5) === '%PDF-',
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  zip: (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04,
  ole: (b) => b.subarray(0, 8).equals(OLE),
  // Text: valid UTF-8 without NUL bytes.
  text: (b) => !b.includes(0) && Buffer.from(b.toString('utf8'), 'utf8').equals(b),
};
function bytesMatch(mimeType, data) {
  if (data.length < 4) return false;
  if (SIGNATURE[mimeType]) return SIGNATURE[mimeType](data);
  if (mimeType.includes('openxmlformats')) return SIGNATURE.zip(data);
  if (mimeType === 'application/msword' || mimeType === 'application/vnd.ms-excel' || mimeType === 'application/vnd.ms-powerpoint') return SIGNATURE.ole(data);
  if (mimeType.startsWith('text/')) return SIGNATURE.text(data);
  return false;
}

export async function addAttachment(req, id, { fileName, dataUrl }) {
  const { db, user } = req;
  const a = await getAccess(req, await loadNoticeSettings(db));
  const n = await loadForManage(req, a, id);
  if (n.status === 'archived') throw conflict('NOTICE_ARCHIVED', 'Restore the notice before changing attachments');
  if (n.attachments.length >= NOTICE_ATTACHMENTS_MAX) throw conflict('TOO_MANY_ATTACHMENTS', `Up to ${NOTICE_ATTACHMENTS_MAX} attachments per notice`);
  // The type comes from the file name; the bytes must really be that type.
  const mimeType = noticeMimeForName(fileName);
  const data = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  if (!mimeType) throw validation('fileName', 'This type of file is not allowed');
  if (data.length > NOTICE_ATTACHMENT_MAX_BYTES) throw validation('dataUrl', `The file is too large (max ${NOTICE_ATTACHMENT_MAX_BYTES / 1024 / 1024} MB)`);
  if (!bytesMatch(mimeType, data)) throw validation('dataUrl', 'The file is damaged or not the type its name says');
  const safeName = fileName.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 200);
  const attId = newId();
  await db.$transaction([
    db.noticeAttachment.create({ data: { id: attId, noticeId: id, fileName: safeName, mimeType, byteSize: data.length, isImage: Boolean(NOTICE_ATTACHMENT_TYPES[mimeType]?.image), data, uploadedById: user.id } }),
    db.notice.update({ where: { id }, data: { updatedById: user.id } }),
    log(db, user, 'notices.attachment_added', id, `Attached ${safeName} (${formatFileSize(data.length)})`),
  ]);
  return getNotice(req, id);
}

export async function removeAttachment(req, id, attId) {
  const { db, user } = req;
  const a = await getAccess(req, await loadNoticeSettings(db));
  const n = await loadForManage(req, a, id);
  if (n.status === 'archived') throw conflict('NOTICE_ARCHIVED', 'Restore the notice before changing attachments');
  const att = n.attachments.find((f) => f.id === attId);
  if (!att) throw notFound('Attachment not found');
  await db.$transaction([
    db.noticeAttachment.deleteMany({ where: { id: attId, noticeId: id } }),
    log(db, user, 'notices.attachment_removed', id, `Removed ${att.fileName}`),
  ]);
  return getNotice(req, id);
}

/** For the signed file route (token already checked for this school and attachment). */
export function getAttachmentFile(db, noticeId, attId) {
  return db.noticeAttachment.findFirst({ where: { id: attId, noticeId }, select: { fileName: true, mimeType: true, data: true } });
}

// ---------------------------------------------------------------------------
// Read receipts
// ---------------------------------------------------------------------------

export async function getReceipts(req, id, f) {
  const { db } = req;
  const a = await getAccess(req, await loadNoticeSettings(db));
  const n = await loadForManage(req, a, id);
  const base = { noticeId: id };
  const where = { ...base };
  if (f.role) where.role = f.role;
  if (f.levelId) where.levelId = f.levelId;
  if (f.classId) where.classId = f.classId;
  if (f.state === 'read') where.readAt = { not: null };
  if (f.state === 'unread') where.readAt = null;
  if (f.q) {
    const words = f.q.split(/\s+/).filter(Boolean).slice(0, 3);
    where.user = { AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' } }, { lastName: { contains: w, mode: 'insensitive' } }, { email: { contains: w, mode: 'insensitive' } }] })) };
  }
  const [rows, total, byRoleAll, byRoleRead, classes, levels] = await Promise.all([
    db.noticeRecipient.findMany({
      where, orderBy: [{ readAt: { sort: 'desc', nulls: 'last' } }, { user: { lastName: 'asc' } }],
      skip: (f.page - 1) * f.pageSize, take: f.pageSize,
      select: { id: true, role: true, className: true, via: true, readAt: true, lastViewedAt: true, viewCount: true, user: { select: { id: true, firstName: true, lastName: true, username: true, email: true, isActive: true } } },
    }),
    db.noticeRecipient.count({ where }),
    db.noticeRecipient.groupBy({ by: ['role'], where: base, _count: { _all: true } }),
    db.noticeRecipient.groupBy({ by: ['role'], where: { ...base, readAt: { not: null } }, _count: { _all: true } }),
    db.noticeRecipient.groupBy({ by: ['classId', 'className'], where: { ...base, classId: { not: null } }, _count: { _all: true } }),
    db.noticeRecipient.groupBy({ by: ['levelId'], where: { ...base, levelId: { not: null } }, _count: { _all: true } }),
  ]);
  const read = Object.fromEntries(byRoleRead.map((r) => [r.role, r._count._all]));
  const recipients = byRoleAll.reduce((s, r) => s + r._count._all, 0);
  const readTotal = byRoleRead.reduce((s, r) => s + r._count._all, 0);
  const levelNames = levels.length ? await db.classLevel.findMany({ where: { id: { in: levels.map((l) => l.levelId) } }, select: { id: true, name: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } }) : [];
  return {
    notice: { id: n.id, title: n.title, status: noticeDisplayStatus(n), statusLabel: NOTICE_STATUS_LABELS[noticeDisplayStatus(n)], publishedAt: n.publishedAt, priority: n.priority, priorityLabel: NOTICE_PRIORITY_LABELS[n.priority] },
    summary: {
      recipients,
      read: readTotal,
      unread: recipients - readTotal,
      readPercent: recipients ? Math.round((readTotal / recipients) * 100) : null,
      byRole: byRoleAll.map((r) => ({ role: r.role, label: ROLE_LABELS[r.role], recipients: r._count._all, read: read[r.role] ?? 0 })),
    },
    filters: {
      classes: classes.map((c) => ({ id: c.classId, name: c.className ?? 'Class' })).sort((x, y) => x.name.localeCompare(y.name)),
      levels: levelNames.map((l) => ({ id: l.id, name: l.name })),
    },
    rows: rows.map((r) => ({ id: r.id, user: { id: r.user.id, name: userName(r.user), email: r.user.email, active: r.user.isActive }, role: r.role, roleLabel: ROLE_LABELS[r.role], className: r.className, via: r.via, readAt: r.readAt, lastViewedAt: r.lastViewedAt, viewCount: r.viewCount })),
    total,
    page: f.page,
    pageSize: f.pageSize,
  };
}

// ---------------------------------------------------------------------------
// Publisher dashboard and history
// ---------------------------------------------------------------------------

function statusWhere(status, now) {
  if (status === 'draft') return { status: 'draft' };
  if (status === 'archived') return { status: 'archived' };
  if (status === 'scheduled') return { status: { in: LIVE }, publishedAt: { gt: now } };
  if (status === 'expired') return { status: { in: LIVE }, publishedAt: { lte: now }, expiresAt: { lte: now } };
  return { status: { in: LIVE }, publishedAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

async function publisherScope(req) {
  const settings = await loadNoticeSettings(req.db);
  const a = await getAccess(req, settings);
  if (!a.canPublish) throw forbidden('You are not allowed to publish notices');
  return { a, scope: a.isAdmin ? {} : { authorId: req.user.id } };
}

export async function getDashboard(req) {
  const { db, schoolId } = req;
  const { a, scope } = await publisherScope(req);
  const now = new Date();
  const list = (where, orderBy, take = 5) => db.notice.findMany({ where: { AND: [scope, where] }, orderBy, take, select: NOTICE_SELECT });
  const [rows, recipients, read, recent, pinned, scheduled, archived] = await Promise.all([
    db.notice.findMany({ where: scope, select: { status: true, publishedAt: true, expiresAt: true, isPinned: true } }),
    db.noticeRecipient.count({ where: { notice: scope } }),
    db.noticeRecipient.count({ where: { notice: scope, readAt: { not: null } } }),
    list(statusWhere('published', now), [{ publishedAt: 'desc' }]),
    list({ isPinned: true, status: { not: 'archived' } }, [{ pinnedAt: 'desc' }], 10),
    list(statusWhere('scheduled', now), [{ publishedAt: 'asc' }]),
    list({ status: 'archived' }, [{ archivedAt: 'desc' }]),
  ]);
  const counts = { total: rows.length, draft: 0, scheduled: 0, published: 0, expired: 0, archived: 0, pinned: 0 };
  for (const r of rows) {
    counts[noticeDisplayStatus(r, now)]++;
    if (r.isPinned && r.status !== 'archived') counts.pinned++;
  }
  const ids = [...new Set([...recent, ...pinned, ...scheduled, ...archived].map((n) => n.id))];
  const rc = await readCounts(db, ids);
  const out = (n) => noticeOut(schoolId, n, withCounts(rc, n.id));
  return {
    dashboard: {
      scope: a.isAdmin ? 'school' : 'mine',
      counts,
      recipients: { total: recipients, read, unread: recipients - read, readPercent: recipients ? Math.round((read / recipients) * 100) : null },
      recent: recent.map(out),
      pinned: pinned.map(out),
      scheduled: scheduled.map(out),
      archived: archived.map(out),
    },
  };
}

export async function listManaged(req, f) {
  const { db, schoolId, user } = req;
  const { a, scope } = await publisherScope(req);
  const now = new Date();
  const and = [scope];
  if (a.isAdmin && f.mine) and.push({ authorId: user.id });
  if (f.status) and.push(statusWhere(f.status, now));
  if (f.category) and.push({ category: f.category });
  if (f.priority) and.push({ priority: f.priority });
  if (f.q) and.push({ OR: [{ title: { contains: f.q, mode: 'insensitive' } }, { body: { contains: f.q, mode: 'insensitive' } }] });
  const where = { AND: and };
  const orderBy = f.status === 'archived' ? [{ archivedAt: 'desc' }] : f.status === 'scheduled' ? [{ publishedAt: 'asc' }] : [{ updatedAt: 'desc' }];
  const [rows, total] = await Promise.all([
    db.notice.findMany({ where, orderBy, skip: (f.page - 1) * f.pageSize, take: f.pageSize, select: NOTICE_SELECT }),
    db.notice.count({ where }),
  ]);
  const rc = await readCounts(db, rows.map((n) => n.id));
  return { notices: rows.map((n) => noticeOut(schoolId, n, { ...withCounts(rc, n.id), access: rights(a, n) })), total, page: f.page, pageSize: f.pageSize };
}

// ---------------------------------------------------------------------------
// Scheduled publishing (called by lib/noticeScheduler.js for one school)
// ---------------------------------------------------------------------------

/** Notices whose publication time has come: mark published, refresh recipients, notify once. */
export async function publishDueNotices(db) {
  const now = new Date();
  const due = await db.notice.findMany({ where: { status: 'scheduled', publishedAt: { lte: now } }, select: { id: true, title: true, body: true, priority: true, notifiedAt: true, notifyVersion: true, expiresAt: true, targets: true } });
  let published = 0;
  for (const n of due) {
    // Claim it, so two servers never both publish it.
    const claimed = await db.notice.updateMany({ where: { id: n.id, status: 'scheduled' }, data: { status: 'published' } });
    if (!claimed.count) continue;
    published++;
    const { recipients } = await resolveRecipients(db, n.targets);
    await db.$transaction([...syncRecipientOps(db, n.id, recipients), log(db, null, 'notices.went_live', n.id, `"${n.title}" went live for ${recipients.size} recipient${recipients.size === 1 ? '' : 's'}`)]);
    if (!n.notifiedAt && (!n.expiresAt || n.expiresAt > now)) await notifyRecipients(db, n, n.notifyVersion + 1);
  }
  return published;
}
