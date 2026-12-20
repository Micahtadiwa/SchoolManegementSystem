// Attendance: the daily class register, the dashboard, student histories,
// class reports, the family view and absence notifications to parents.
//
// Who sees what (getScope):
// - admin: every class of the school, can take and change any register;
// - bursar: every class, read-only;
// - teacher: only classes they teach (class teacher, or a subject in the class);
// - parent / student: only their own children / themselves (getMine, student history).
// Everything goes through req.db, so another school's rows are never visible.
import {
  ATTENDANCE_REPORT_MAX_DAYS,
  ATTENDANCE_STATUS_LABELS,
  FREQUENT_ABSENCE_DAYS,
  REPEATED_LATE_DAYS,
  ROLES,
  roleAllowsModule,
  addAttendance,
  attendanceRate,
  emptyAttendanceCounts,
  studentFullName,
} from '@smc/shared';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { classOfTeacher, loadTeachingSettings } from '../lib/teaching.js';
import { validation } from '../lib/placement.js';
import { staffName, TEACHER_SELECT, yearSummary } from './academics.js';

// ---------------------------------------------------------------------------
// Dates ("YYYY-MM-DD" strings; the database stores DATE columns)
// ---------------------------------------------------------------------------

const DAY_MS = 86400000;
const day = (iso) => new Date(`${iso}T00:00:00Z`);
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const pad = (n) => String(n).padStart(2, '0');
/** Today on the server's clock (the school's local day). */
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const addDays = (isoDay, n) => iso(day(isoDay).getTime() + n * DAY_MS);
const daysBetween = (a, b) => Math.round((day(b) - day(a)) / DAY_MS);
/** Monday of the week the day falls in. */
const weekStart = (isoDay) => addDays(isoDay, -((day(isoDay).getUTCDay() + 6) % 7));
const isWeekend = (isoDay) => [0, 6].includes(day(isoDay).getUTCDay());
const formatDay = (isoDay) =>
  day(isoDay).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const maxIso = (a, b) => (a > b ? a : b);
const minIso = (a, b) => (a < b ? a : b);

const userName = (u) => (u ? [u.firstName, u.lastName].filter(Boolean).join(' ') : null);
const USER_NAME = { select: { firstName: true, lastName: true } };
const STUDENT_SELECT = { id: true, admissionNumber: true, firstName: true, middleName: true, lastName: true, gender: true, archivedAt: true };
const byName = (a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName);

const studentOut = (s) => ({ id: s.id, name: studentFullName(s), admissionNumber: s.admissionNumber, gender: s.gender ?? null, archived: Boolean(s.archivedAt) });
const termOut = (t) => t && { id: t.id, number: t.number, name: t.name, startDate: iso(t.startDate), endDate: iso(t.endDate), isCurrent: t.isCurrent };
const yearOut = (y) => y && { ...yearSummary(y), terms: y.terms.map(termOut) };
const recordOut = (r) =>
  r && {
    id: r.id,
    status: r.status,
    arrivalTime: r.arrivalTime,
    remark: r.remark,
    recordedBy: userName(r.recordedBy),
    updatedBy: userName(r.updatedBy),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };

/** Counts + rate from groupBy rows (each with status and _count._all). */
function countsOf(rows) {
  const counts = emptyAttendanceCounts();
  for (const r of rows) addAttendance(counts, r.status, r._count._all);
  return { ...counts, rate: attendanceRate(counts) };
}
const withRate = (counts) => ({ ...counts, rate: attendanceRate(counts) });

// ---------------------------------------------------------------------------
// Scope: which classes this user may see and mark
// ---------------------------------------------------------------------------

async function getScope(req) {
  const { db, user } = req;
  // A clerk works as an admin but sees attendance read-only (ROLE_ACCESS).
  if (user.role === ROLES.ADMIN) return { all: true, canManage: roleAllowsModule(user.accountRole, 'attendance', { write: true }) };
  if (user.role === ROLES.BURSAR) return { all: true, canManage: false };
  if (user.role === ROLES.TEACHER) {
    const [staff, teaching] = await Promise.all([
      db.staff.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true } }),
      loadTeachingSettings(db),
    ]);
    // Teachers see the classes they teach; who may MARK follows Settings → Academic Structure.
    return { all: false, staffId: staff?.id ?? null, canManage: Boolean(staff), classTeacherOnly: teaching.attendanceTakers === 'class_teacher' };
  }
  throw forbidden('Only administrators, teachers and bursars can open class attendance');
}

/** Prisma filter: classes in this user's scope (class teacher or subject / co-teacher). */
function classScope(scope) {
  if (scope.all) return {};
  if (!scope.staffId) return { id: { in: [] } };
  return classOfTeacher(scope.staffId);
}

/** May mark this class's register: admins, else teachers (class teachers only when the school says so). */
const canMarkClass = (scope, cls) => Boolean(scope.canManage && (scope.all || !scope.classTeacherOnly || cls.classTeacherId === scope.staffId));

const YEAR_INCLUDE = { terms: { orderBy: { number: 'asc' } } };

/** The chosen year, else the active one, else the latest open one (null if the school has none). */
async function loadYear(req, yearId) {
  const { db } = req;
  if (yearId) {
    const y = await db.academicYear.findFirst({ where: { id: yearId }, include: YEAR_INCLUDE });
    if (!y) throw notFound('Academic year not found');
    return y;
  }
  return (
    (await db.academicYear.findFirst({ where: { isCurrent: true }, include: YEAR_INCLUDE })) ??
    db.academicYear.findFirst({ where: { archivedAt: null }, orderBy: { startDate: 'desc' }, include: YEAR_INCLUDE })
  );
}

const termFor = (year, isoDay) => year.terms.find((t) => iso(t.startDate) <= isoDay && isoDay <= iso(t.endDate)) ?? null;

function pickTerm(year, termId) {
  if (!termId) return null;
  const term = year.terms.find((t) => t.id === termId);
  if (!term) throw validation('termId', `Choose a term of ${year.name}`);
  return term;
}

/** from / to for history and reports: explicit dates, else the term, else the year. */
function periodOf(year, q) {
  const term = pickTerm(year, q.termId);
  const from = q.from ?? iso(term?.startDate ?? year.startDate);
  const to = q.to ?? iso(term?.endDate ?? year.endDate);
  if (from > to) throw validation('to', 'The end date must be on or after the start date');
  if (daysBetween(from, to) > ATTENDANCE_REPORT_MAX_DAYS) throw validation('from', `Choose a period of at most ${ATTENDANCE_REPORT_MAX_DAYS} days`);
  return { term, from, to };
}

function assertDateInYear(year, isoDay) {
  const start = iso(year.startDate);
  const end = iso(year.endDate);
  if (isoDay < start || isoDay > end) throw validation('date', `Choose a date in ${year.name} (${start} to ${end})`);
}

/** A class this user may see; teachers get 403 for a class they don't teach. */
async function loadClass(req, scope, classId) {
  const include = {
    academicYear: { include: YEAR_INCLUDE },
    level: { select: { id: true, name: true, phase: true } },
    classTeacher: { select: TEACHER_SELECT },
  };
  const cls = await req.db.schoolClass.findFirst({ where: { AND: [{ id: classId }, classScope(scope)] }, include });
  if (cls) return cls;
  if (!scope.all && (await req.db.schoolClass.count({ where: { id: classId } }))) {
    throw forbidden('You can only open the register of classes you teach');
  }
  throw notFound('Class not found');
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export async function getOptions(req, { academicYearId }) {
  const { db } = req;
  const scope = await getScope(req);
  const [years, year] = await Promise.all([
    db.academicYear.findMany({ orderBy: { startDate: 'desc' }, include: YEAR_INCLUDE }),
    loadYear(req, academicYearId),
  ]);
  const classes = year
    ? await db.schoolClass.findMany({
        where: { AND: [{ academicYearId: year.id }, classScope(scope)] },
        orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          stream: true,
          archivedAt: true,
          classTeacherId: true,
          level: { select: { id: true, name: true, phase: true } },
          _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } },
        },
      })
    : [];
  const yearOpen = year && !year.archivedAt;
  return {
    years: years.map(yearOut),
    activeYearId: years.find((y) => y.isCurrent)?.id ?? null,
    yearId: year?.id ?? null,
    today: todayIso(),
    classes: classes.map((c) => ({
      id: c.id,
      name: c.name,
      stream: c.stream,
      level: c.level,
      archived: Boolean(c.archivedAt),
      students: c._count.enrollments,
      canMark: Boolean(canMarkClass(scope, c) && yearOpen && !c.archivedAt),
    })),
    canManage: scope.canManage,
    scope: scope.all ? 'school' : 'own_classes',
  };
}

// ---------------------------------------------------------------------------
// Class register
// ---------------------------------------------------------------------------

export async function getRegister(req, { classId, date }) {
  const scope = await getScope(req);
  const cls = await loadClass(req, scope, classId);
  assertDateInYear(cls.academicYear, date);
  return buildRegister(req, scope, cls, date);
}

async function buildRegister(req, scope, cls, date) {
  const { db } = req;
  const d = day(date);
  const [enrolments, records] = await Promise.all([
    db.enrollment.findMany({
      where: {
        classId: cls.id,
        academicYearId: cls.academicYearId,
        // Admitted by that day; archived students only if they were marked that day.
        student: { admissionDate: { lte: d }, OR: [{ archivedAt: null }, { attendance: { some: { date: d } } }] },
      },
      select: { student: { select: STUDENT_SELECT } },
    }),
    db.attendanceRecord.findMany({
      where: { date: d, OR: [{ classId: cls.id }, { student: { enrollments: { some: { classId: cls.id } } } }] },
      include: { class: { select: { id: true, name: true } }, recordedBy: USER_NAME, updatedBy: USER_NAME },
    }),
  ]);
  const byStudent = new Map(records.map((r) => [r.studentId, r]));
  const students = enrolments.map((e) => e.student).sort(byName);

  const counts = emptyAttendanceCounts();
  const rows = students.map((s) => {
    const r = byStudent.get(s.id);
    const otherClass = r && r.classId !== cls.id ? r.class.name : null;
    if (r && !otherClass) addAttendance(counts, r.status);
    return { ...studentOut(s), record: otherClass ? null : recordOut(r), otherClass };
  });
  const last = records.filter((r) => r.classId === cls.id).sort((a, b) => b.updatedAt - a.updatedAt)[0];

  const year = cls.academicYear;
  let readOnlyReason = null;
  if (!scope.canManage) readOnlyReason = 'You can view this register but not change it.';
  else if (!canMarkClass(scope, cls)) readOnlyReason = 'In this school only the class teacher takes this register.';
  else if (year.archivedAt) readOnlyReason = `${year.name} is archived, so its registers can't be changed.`;
  else if (cls.archivedAt) readOnlyReason = `${cls.name} is archived, so its register can't be changed.`;
  else if (date > addDays(todayIso(), 1)) readOnlyReason = "Attendance can't be taken for a future date.";

  return {
    class: {
      id: cls.id,
      name: cls.name,
      stream: cls.stream,
      level: cls.level,
      classTeacher: staffName(cls.classTeacher),
      archived: Boolean(cls.archivedAt),
      academicYear: yearOut(year),
    },
    date,
    term: termOut(termFor(year, date)),
    isWeekend: isWeekend(date),
    editable: !readOnlyReason,
    readOnlyReason,
    students: rows,
    summary: { ...withRate(counts), expected: rows.length, unmarked: rows.filter((r) => !r.record && !r.otherClass).length },
    lastSaved: last ? { at: last.updatedAt, by: userName(last.updatedBy ?? last.recordedBy) } : null,
  };
}

/**
 * Saves the students sent (others are left as they are: nobody is marked
 * present automatically). status null clears a mark. New marks, changes and
 * clears are written in one transaction together with the activity log;
 * absence notifications go out only after it has committed.
 */
export async function saveRegister(req, data) {
  const { db, user } = req;
  const scope = await getScope(req);
  if (!scope.canManage) throw forbidden('Only administrators and teachers can take attendance');
  const cls = await loadClass(req, scope, data.classId);
  if (!canMarkClass(scope, cls)) throw forbidden(`In this school only the class teacher takes the ${cls.name} register.`);
  const year = cls.academicYear;
  if (year.archivedAt) throw conflict('YEAR_ARCHIVED', `${year.name} is archived, so its registers can't be changed.`);
  if (cls.archivedAt) throw conflict('CLASS_ARCHIVED', `${cls.name} is archived, so its register can't be changed.`);
  assertDateInYear(year, data.date);
  if (data.date > addDays(todayIso(), 1)) throw validation('date', "Attendance can't be taken for a future date");

  const d = day(data.date);
  const ids = data.records.map((r) => r.studentId);
  const [enrolments, existing] = await Promise.all([
    db.enrollment.findMany({
      where: { classId: cls.id, academicYearId: year.id, studentId: { in: ids } },
      select: { studentId: true, student: { select: { firstName: true, middleName: true, lastName: true, admissionDate: true } } },
    }),
    db.attendanceRecord.findMany({ where: { date: d, studentId: { in: ids } }, include: { class: { select: { name: true } } } }),
  ]);
  const enrolled = new Map(enrolments.map((e) => [e.studentId, e.student]));
  data.records.forEach((r, i) => {
    const s = enrolled.get(r.studentId);
    if (!s) throw validation(`records.${i}.studentId`, `This student is not in ${cls.name}`);
    if (iso(s.admissionDate) > data.date) throw validation(`records.${i}.studentId`, `${studentFullName(s)} was admitted after ${data.date}`);
  });

  // One mark per student per day (unique studentId + date): a mark made in another class blocks this one.
  const elsewhere = existing.filter((r) => r.classId !== cls.id);
  if (elsewhere.length) {
    const names = elsewhere.map((r) => `${studentFullName(enrolled.get(r.studentId))} (${r.class.name})`);
    throw conflict('ATTENDANCE_OTHER_CLASS', `Already marked in another class on ${data.date}: ${names.join(', ')}.`, {
      students: elsewhere.map((r) => r.studentId),
    });
  }

  const byStudent = new Map(existing.map((r) => [r.studentId, r]));
  const creates = [];
  const updates = new Map();
  const deletes = [];
  const changeLogs = [];
  let unchanged = 0;
  const label = (s) => ATTENDANCE_STATUS_LABELS[s] ?? 'not marked';

  for (const r of data.records) {
    const old = byStudent.get(r.studentId);
    const name = studentFullName(enrolled.get(r.studentId));
    if (!old) {
      if (!r.status) unchanged += 1;
      else creates.push({ studentId: r.studentId, classId: cls.id, date: d, status: r.status, arrivalTime: r.arrivalTime, remark: r.remark, recordedById: user.id, updatedById: user.id });
      continue;
    }
    if (!r.status) {
      deletes.push(old.id);
    } else if (old.status === r.status && old.arrivalTime === r.arrivalTime && old.remark === r.remark) {
      unchanged += 1;
      continue;
    } else {
      const key = JSON.stringify([r.status, r.arrivalTime, r.remark]);
      if (!updates.has(key)) updates.set(key, { data: { status: r.status, arrivalTime: r.arrivalTime, remark: r.remark, updatedById: user.id }, ids: [] });
      updates.get(key).ids.push(old.id);
    }
    const what = old.status === r.status ? `${label(r.status)}, details changed` : `${label(old.status)} → ${label(r.status)}`;
    changeLogs.push({ actorId: user.id, action: r.status ? 'attendance.changed' : 'attendance.cleared', entity: 'attendance', entityId: old.id, summary: `${name}, ${data.date} (${cls.name}): ${what}`.slice(0, 255) });
  }

  const updated = [...updates.values()].reduce((n, u) => n + u.ids.length, 0);
  const saved = { created: creates.length, updated, cleared: deletes.length, unchanged };
  if (creates.length || updated || deletes.length) {
    const parts = [creates.length && `${creates.length} marked`, updated && `${updated} changed`, deletes.length && `${deletes.length} cleared`].filter(Boolean);
    const ops = [];
    if (creates.length) ops.push(db.attendanceRecord.createMany({ data: creates }));
    for (const u of updates.values()) ops.push(db.attendanceRecord.updateMany({ where: { id: { in: u.ids } }, data: u.data }));
    if (deletes.length) ops.push(db.attendanceRecord.deleteMany({ where: { id: { in: deletes } } }));
    ops.push(
      db.activityLog.createMany({
        data: [
          { actorId: user.id, action: 'attendance.register_saved', entity: 'attendance_register', entityId: cls.id, summary: `${cls.name} register for ${data.date}: ${parts.join(', ')}` },
          ...changeLogs,
        ],
      }),
    );
    try {
      await db.$transaction(ops);
    } catch (err) {
      if (err?.code === 'P2002') throw conflict('ATTENDANCE_CHANGED', 'Someone else saved this register at the same time. Reload it and try again.');
      throw err;
    }
  }

  // After the commit: tell parents about new absences (never twice for one record).
  const newlyAbsent = data.records.filter((r) => r.status === 'absent' && byStudent.get(r.studentId)?.status !== 'absent').map((r) => r.studentId);
  let notified = 0;
  if (newlyAbsent.length) {
    try {
      notified = await notifyAbsences(req, cls, data.date, newlyAbsent, enrolled);
    } catch (err) {
      // The register is saved; a failed notification must not undo or hide that.
      console.error('Absence notifications failed:', err?.message);
    }
  }

  return { saved, notified, register: await buildRegister(req, scope, cls, data.date) };
}

/**
 * In-app notifications to the parent accounts linked to absent students.
 * Notification.key (unique per user) = one notification per attendance record.
 * There are no SMS / WhatsApp / email senders in the API yet; this is the only channel.
 */
async function notifyAbsences(req, cls, date, studentIds, students) {
  const { db } = req;
  const [records, links] = await Promise.all([
    db.attendanceRecord.findMany({ where: { date: day(date), studentId: { in: studentIds }, status: 'absent' }, select: { id: true, studentId: true, remark: true } }),
    db.studentGuardian.findMany({
      where: { studentId: { in: studentIds }, guardian: { userId: { not: null }, user: { is: { isActive: true } } } },
      select: { studentId: true, guardian: { select: { userId: true } } },
    }),
  ]);
  const data = [];
  for (const rec of records) {
    const name = studentFullName(students.get(rec.studentId));
    for (const link of links.filter((l) => l.studentId === rec.studentId)) {
      data.push({
        userId: link.guardian.userId,
        key: `attendance:absent:${rec.id}`,
        title: `${name} was marked absent`.slice(0, 150),
        body: `${cls.name} · ${formatDay(date)} · Absent${rec.remark ? ` · Reason: ${rec.remark}` : ''}`.slice(0, 500),
        link: `/attendance/students/${rec.studentId}`,
      });
    }
  }
  if (!data.length) return 0;
  const res = await db.notification.createMany({ data, skipDuplicates: true });
  return res.count;
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function getDashboard(req, q) {
  const { db } = req;
  const scope = await getScope(req);
  const year = await loadYear(req, q.academicYearId);
  if (!year) return { year: null, canManage: scope.canManage };

  const pickedTerm = pickTerm(year, q.termId);
  const lo = iso(pickedTerm?.startDate ?? year.startDate);
  const hi = iso(pickedTerm?.endDate ?? year.endDate);
  const today = todayIso();
  const date = q.date ?? (today < lo ? lo : today > hi ? hi : today);
  const term = pickedTerm ?? termFor(year, date);
  const d = day(date);

  const classes = await db.schoolClass.findMany({
    where: { AND: [{ academicYearId: year.id }, classScope(scope), q.classId ? { id: q.classId } : {}] },
    orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      archivedAt: true,
      _count: { select: { enrollments: { where: { student: { archivedAt: null, admissionDate: { lte: d } } } } } },
    },
  });
  if (q.classId && !classes.length) throw notFound('Class not found');
  const classIds = classes.map((c) => c.id);
  const inClasses = { classId: { in: classIds } };
  const periodFrom = iso(term?.startDate ?? year.startDate);
  const trendFrom = maxIso(periodFrom, addDays(date, -27));

  const [todayRows, trendRows, periodRows, list, activity] = await Promise.all([
    db.attendanceRecord.groupBy({ by: ['classId', 'status'], where: { ...inClasses, date: d }, _count: { _all: true } }),
    db.attendanceRecord.groupBy({ by: ['date', 'status'], where: { ...inClasses, date: { gte: day(trendFrom), lte: d } }, _count: { _all: true } }),
    db.attendanceRecord.groupBy({ by: ['status'], where: { ...inClasses, date: { gte: day(periodFrom), lte: d } }, _count: { _all: true } }),
    db.attendanceRecord.findMany({
      where: { ...inClasses, date: d, status: q.status ?? { in: ['absent', 'late', 'excused'] } },
      orderBy: [{ class: { name: 'asc' } }, { student: { lastName: 'asc' } }],
      take: 300,
      select: { id: true, status: true, arrivalTime: true, remark: true, class: { select: { id: true, name: true } }, student: { select: STUDENT_SELECT } },
    }),
    db.activityLog.findMany({
      where: { entity: 'attendance_register', ...(q.classId ? { entityId: q.classId } : scope.all ? {} : { entityId: { in: classIds } }) },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { id: true, summary: true, createdAt: true, entityId: true, actor: USER_NAME },
    }),
  ]);

  const classRows = classes.map((c) => {
    const counts = countsOf(todayRows.filter((r) => r.classId === c.id));
    const expected = c._count.enrollments;
    return { id: c.id, name: c.name, archived: Boolean(c.archivedAt), expected, ...counts, unmarked: Math.max(0, expected - counts.total), taken: counts.total > 0 };
  });
  const totals = countsOf(todayRows);
  const expected = classRows.reduce((n, c) => n + c.expected, 0);

  const trendByDate = new Map();
  for (const r of trendRows) {
    const k = iso(r.date);
    if (!trendByDate.has(k)) trendByDate.set(k, emptyAttendanceCounts());
    addAttendance(trendByDate.get(k), r.status, r._count._all);
  }

  return {
    year: yearOut(year),
    term: termOut(term),
    date,
    isWeekend: isWeekend(date),
    canManage: scope.canManage,
    scope: scope.all ? 'school' : 'own_classes',
    stats: { expected, ...totals, unmarked: Math.max(0, expected - totals.total) },
    classes: classRows,
    registersMissing: classRows.filter((c) => !c.taken && c.expected > 0 && !c.archived).length,
    trend: [...trendByDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, c]) => ({ date: k, ...withRate(c) })),
    period: { from: periodFrom, to: date, label: term ? term.name : year.name, ...countsOf(periodRows) },
    students: list.map((r) => ({ id: r.id, status: r.status, arrivalTime: r.arrivalTime, remark: r.remark, class: r.class, student: studentOut(r.student) })),
    activity: activity.map((a) => ({ id: a.id, summary: a.summary, at: a.createdAt, classId: a.entityId, by: userName(a.actor) })),
  };
}

// ---------------------------------------------------------------------------
// Student history
// ---------------------------------------------------------------------------

/**
 * Staff in scope, a guardian linked to the student, or the student themselves.
 * Anyone else gets "not found", so the student's existence isn't revealed.
 */
async function assertCanSeeStudent(req, student) {
  const { db, user } = req;
  if (user.role === ROLES.ADMIN || user.role === ROLES.BURSAR) return;
  if (user.role === ROLES.STUDENT && student.userId === user.id) return;
  if (user.role === ROLES.TEACHER) {
    const scope = await getScope(req);
    if (scope.staffId && (await db.enrollment.count({ where: { studentId: student.id, class: classScope(scope) } }))) return;
  }
  // Any role may be a guardian (e.g. a teacher who is also a parent).
  if (await db.studentGuardian.count({ where: { studentId: student.id, guardian: { userId: user.id } } })) return;
  throw notFound('Student not found');
}

export async function getStudentHistory(req, studentId, q) {
  const { db } = req;
  const student = await db.student.findFirst({
    where: { id: studentId },
    select: {
      ...STUDENT_SELECT,
      userId: true,
      enrollments: {
        orderBy: { academicYear: { startDate: 'desc' } },
        select: { class: { select: { id: true, name: true } }, academicYear: { include: YEAR_INCLUDE } },
      },
    },
  });
  if (!student) throw notFound('Student not found');
  await assertCanSeeStudent(req, student);

  const years = student.enrollments.map((e) => e.academicYear);
  let year = q.academicYearId ? years.find((y) => y.id === q.academicYearId) : years.find((y) => y.isCurrent) ?? years[0];
  if (q.academicYearId && !year) throw validation('academicYearId', 'This student was not enrolled in that academic year');
  if (!year) return { student: studentOut(student), years: [], year: null, records: [] };

  const { term, from, to } = periodOf(year, q);
  const records = await db.attendanceRecord.findMany({
    where: { studentId: student.id, date: { gte: day(from), lte: day(to) } },
    orderBy: { date: 'desc' },
    include: { class: { select: { id: true, name: true } }, recordedBy: USER_NAME, updatedBy: USER_NAME },
  });

  const counts = emptyAttendanceCounts();
  const months = new Map();
  for (const r of records) {
    addAttendance(counts, r.status);
    const m = iso(r.date).slice(0, 7);
    if (!months.has(m)) months.set(m, emptyAttendanceCounts());
    addAttendance(months.get(m), r.status);
  }
  const enrolment = student.enrollments.find((e) => e.academicYear.id === year.id);

  return {
    student: { ...studentOut(student), className: enrolment?.class.name ?? null },
    years: years.map(yearOut),
    year: yearOut(year),
    term: termOut(term),
    from,
    to,
    summary: withRate(counts),
    trend: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, c]) => ({ month, ...withRate(c) })),
    records: records.map((r) => ({ ...recordOut(r), date: iso(r.date), class: r.class })),
  };
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export async function getReports(req, q) {
  const { db } = req;
  const scope = await getScope(req);
  const year = await loadYear(req, q.academicYearId);
  if (!year) return { year: null };
  const { term, from, to: periodEnd } = periodOf(year, q);
  const to = minIso(periodEnd, maxIso(from, todayIso()));

  const classes = await db.schoolClass.findMany({
    where: { AND: [{ academicYearId: year.id }, classScope(scope), q.classId ? { id: q.classId } : {}] },
    orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }],
    select: { id: true, name: true },
  });
  if (q.classId && !classes.length) throw notFound('Class not found');
  const where = { classId: { in: classes.map((c) => c.id) }, date: { gte: day(from), lte: day(to) } };

  const [byDay, byStudent] = await Promise.all([
    db.attendanceRecord.groupBy({ by: ['date', 'classId', 'status'], where, _count: { _all: true } }),
    db.attendanceRecord.groupBy({ by: ['studentId', 'status'], where, _count: { _all: true } }),
  ]);

  const className = new Map(classes.map((c) => [c.id, c.name]));
  const bucket = (map, key, extra) => {
    if (!map.has(key)) map.set(key, { ...extra, ...emptyAttendanceCounts(), days: new Set() });
    return map.get(key);
  };
  const daily = new Map();
  const weekly = new Map();
  const monthly = new Map();
  const perClass = new Map(classes.map((c) => [c.id, { id: c.id, name: c.name, ...emptyAttendanceCounts(), days: new Set() }]));
  const totals = emptyAttendanceCounts();
  for (const r of byDay) {
    const k = iso(r.date);
    const n = r._count._all;
    for (const b of [
      bucket(daily, `${k}|${r.classId}`, { date: k, classId: r.classId, className: className.get(r.classId) }),
      bucket(weekly, weekStart(k), { weekStart: weekStart(k) }),
      bucket(monthly, k.slice(0, 7), { month: k.slice(0, 7) }),
      perClass.get(r.classId),
    ]) {
      addAttendance(b, r.status, n);
      b.days.add(k);
    }
    addAttendance(totals, r.status, n);
  }
  const out = (b) => {
    const { days, ...rest } = b;
    return { ...withRate(rest), days: days.size };
  };

  // Students with frequent absences / repeated late arrivals.
  const perStudent = new Map();
  for (const r of byStudent) {
    if (!perStudent.has(r.studentId)) perStudent.set(r.studentId, emptyAttendanceCounts());
    addAttendance(perStudent.get(r.studentId), r.status, r._count._all);
  }
  const flaggedIds = [...perStudent.entries()].filter(([, c]) => c.absent >= FREQUENT_ABSENCE_DAYS || c.late >= REPEATED_LATE_DAYS).map(([id]) => id);
  const flagged = flaggedIds.length
    ? await db.student.findMany({
        where: { id: { in: flaggedIds } },
        select: { ...STUDENT_SELECT, enrollments: { where: { academicYearId: year.id }, select: { class: { select: { name: true } } } } },
      })
    : [];
  const flaggedRows = flagged.map((s) => ({ student: studentOut(s), className: s.enrollments[0]?.class.name ?? null, ...withRate(perStudent.get(s.id)) }));

  return {
    year: yearOut(year),
    term: termOut(term),
    from,
    to,
    thresholds: { absences: FREQUENT_ABSENCE_DAYS, late: REPEATED_LATE_DAYS },
    totals: { ...withRate(totals), days: new Set(byDay.map((r) => iso(r.date))).size },
    classes: [...perClass.values()].map(out),
    daily: [...daily.values()].map(out).sort((a, b) => b.date.localeCompare(a.date) || a.className.localeCompare(b.className)),
    weekly: [...weekly.values()].map(out).sort((a, b) => b.weekStart.localeCompare(a.weekStart)),
    monthly: [...monthly.values()].map(out).sort((a, b) => b.month.localeCompare(a.month)),
    frequentAbsences: flaggedRows.filter((r) => r.absent >= FREQUENT_ABSENCE_DAYS).sort((a, b) => b.absent - a.absent),
    repeatedLate: flaggedRows.filter((r) => r.late >= REPEATED_LATE_DAYS).sort((a, b) => b.late - a.late),
  };
}

// ---------------------------------------------------------------------------
// Family view: a parent's children, a student's own record
// ---------------------------------------------------------------------------

export async function getMine(req) {
  const { db, user } = req;
  const [guardian, self, year] = await Promise.all([
    db.guardian.findFirst({ where: { userId: user.id }, select: { students: { select: { studentId: true } } } }),
    user.role === ROLES.STUDENT ? db.student.findFirst({ where: { userId: user.id }, select: { id: true } }) : null,
    loadYear(req, null),
  ]);
  const ids = [...new Set([...(self ? [self.id] : []), ...(guardian?.students.map((s) => s.studentId) ?? [])])];
  if (!ids.length) return { year: yearOut(year), children: [], isStudent: Boolean(self) };

  const from = year ? iso(year.startDate) : addDays(todayIso(), -365);
  const to = year ? iso(year.endDate) : todayIso();
  const range = { gte: day(from), lte: day(to) };
  const [students, counts, recent] = await Promise.all([
    db.student.findMany({
      where: { id: { in: ids } },
      select: {
        ...STUDENT_SELECT,
        enrollments: { where: year ? { academicYearId: year.id } : undefined, take: 1, orderBy: { enrolledAt: 'desc' }, select: { class: { select: { name: true } } } },
      },
    }),
    db.attendanceRecord.groupBy({ by: ['studentId', 'status'], where: { studentId: { in: ids }, date: range }, _count: { _all: true } }),
    db.attendanceRecord.findMany({
      where: { studentId: { in: ids }, date: range },
      orderBy: { date: 'desc' },
      take: 10 * ids.length,
      select: { id: true, studentId: true, date: true, status: true, arrivalTime: true, remark: true },
    }),
  ]);

  return {
    year: yearOut(year),
    isStudent: Boolean(self),
    children: students.sort(byName).map((s) => ({
      student: { ...studentOut(s), className: s.enrollments[0]?.class.name ?? null, isSelf: s.id === self?.id },
      summary: countsOf(counts.filter((c) => c.studentId === s.id)),
      recent: recent.filter((r) => r.studentId === s.id).slice(0, 10).map((r) => ({ id: r.id, date: iso(r.date), status: r.status, arrivalTime: r.arrivalTime, remark: r.remark })),
    })),
  };
}
