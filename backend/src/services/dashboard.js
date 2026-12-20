// The home dashboard (/api/dashboard): one request with real figures from the
// other modules, only the sections the user's role may see, and queries run in
// parallel (the database link is slow, so each section is one or two queries).
// Rules match the modules themselves: teachers see the classes they teach,
// families only their own children, fees only fee staff. Money is listed per
// currency and never added across currencies.
import { FEE_PAYMENT_METHOD_LABELS, FEE_STAFF_ROLES, NOTICE_CATEGORY_LABELS, NOTICE_PRIORITY_LABELS, ROLES, WEEKDAYS, WEEKDAY_SHORT, attendanceRate, roleAllowsModule, invoiceBalance, noticePreview, studentFullName } from '@smc/shared';
import { ACTIVE_EXAM, addDays, day, iso, todayIso, userName, USER_NAME } from './exams.js';
import { getPublishedForFamily } from './examPublish.js';
import { classOfTeacher, subjectTaughtBy } from '../lib/teaching.js';
import { syncMyNotices } from './notices.js';

const { ADMIN, BURSAR, TEACHER, PARENT, STUDENT } = ROLES;
const STAFF = [ADMIN, BURSAR, TEACHER];

/** Which parts each role gets (the web app shows the same ones). */
export const DASHBOARD_SECTIONS = Object.freeze({
  students: [ADMIN, BURSAR, TEACHER],
  staff: [ADMIN],
  classes: [ADMIN, TEACHER],
  fees: FEE_STAFF_ROLES,
  payments: FEE_STAFF_ROLES,
  activity: [ADMIN],
  attendance: [ADMIN, BURSAR, TEACHER, PARENT, STUDENT],
  exams: [ADMIN, TEACHER, PARENT, STUDENT],
  notices: [ADMIN, BURSAR, TEACHER, PARENT, STUDENT],
  teaching: [TEACHER],
});
/** The module each section belongs to: staff positions (clerk, deputy…) see only their modules' sections. */
export const DASHBOARD_SECTION_MODULES = Object.freeze({
  students: 'students', staff: 'staff', classes: 'classes', fees: 'fees', payments: 'fees', activity: 'staff', attendance: 'attendance', exams: 'exams', notices: 'notices', teaching: 'classes',
});
const can = (user, key) => DASHBOARD_SECTIONS[key].includes(user.role) && roleAllowsModule(user.accountRole, DASHBOARD_SECTION_MODULES[key]);

const ACTIVITY_TYPES = { payment: 'payment', invoice: 'payment', fee_structure: 'payment', fee_item: 'payment', attendance_register: 'attendance', student: 'student', guardian: 'student', exam: 'exam', exam_paper: 'exam', notice: 'notice', staff: 'staff', timetable: 'timetable' };

/** The term today falls in, else the next one, else the last one of the year. */
function currentTerm(year, today) {
  const terms = [...(year?.terms ?? [])].sort((a, b) => a.number - b.number);
  return terms.find((t) => iso(t.startDate) <= today && iso(t.endDate) >= today)
    ?? terms.find((t) => t.isCurrent)
    ?? terms.find((t) => iso(t.startDate) > today)
    ?? terms[terms.length - 1]
    ?? null;
}

/** Classes this teacher teaches this year (class teacher or a subject teacher). */
async function teacherClassIds(db, userId, yearId) {
  const staff = await db.staff.findFirst({ where: { userId, archivedAt: null }, select: { id: true } });
  if (!staff || !yearId) return [];
  const rows = await db.schoolClass.findMany({ where: { academicYearId: yearId, archivedAt: null, ...classOfTeacher(staff.id) }, select: { id: true } });
  return rows.map((r) => r.id);
}

/** Students this user may follow as a family: their guardian record's children and, for students, themselves. */
async function familyStudentIds(db, user) {
  const [guardian, self] = await Promise.all([
    db.guardian.findFirst({ where: { userId: user.id }, select: { students: { where: { student: { archivedAt: null } }, select: { studentId: true } } } }),
    user.role === STUDENT ? db.student.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true } }) : null,
  ]);
  return [...new Set([...(self ? [self.id] : []), ...(guardian?.students.map((s) => s.studentId) ?? [])])];
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

async function studentStats(db, { role, year, classIds }) {
  if (role === TEACHER) {
    const n = classIds.length ? await db.enrollment.count({ where: { classId: { in: classIds }, student: { archivedAt: null } } }) : 0;
    return { value: n, note: `In the ${classIds.length} class${classIds.length === 1 ? '' : 'es'} you teach` };
  }
  const [active, admitted] = await Promise.all([
    db.student.count({ where: { archivedAt: null } }),
    year ? db.student.count({ where: { archivedAt: null, admissionDate: { gte: year.startDate, lte: year.endDate } } }) : 0,
  ]);
  return { value: active, note: year ? `${admitted} admitted in ${year.name}` : 'Current students' };
}

async function staffStats(db) {
  const rows = await db.staff.groupBy({ by: ['staffType', 'status'], where: { archivedAt: null }, _count: { _all: true } });
  const sum = (f) => rows.filter(f).reduce((n, r) => n + r._count._all, 0);
  const teaching = sum((r) => r.staffType === 'teaching');
  const support = sum((r) => r.staffType !== 'teaching');
  const away = sum((r) => r.staffType === 'teaching' && r.status !== 'active');
  return {
    teachingStaff: { value: teaching, note: away ? `${away} on leave or suspended` : 'All active' },
    nonTeachingStaff: { value: support, note: 'Administration and support' },
  };
}

async function classStats(db, { role, year, classIds }) {
  if (!year) return { value: 0, note: 'No active academic year' };
  if (role === TEACHER) return { value: classIds.length, note: `You teach in ${year.name}` };
  const rows = await db.schoolClass.findMany({ where: { academicYearId: year.id, archivedAt: null }, select: { levelId: true } });
  const grades = new Set(rows.map((r) => r.levelId)).size;
  return { value: rows.length, note: `${grades} grade${grades === 1 ? '' : 's'} in ${year.name}` };
}

/** Fees of the current term (or the active year when it has no terms), per currency. */
async function feeSummary(db, { year, term }) {
  if (!year) return { period: null, currencies: [] };
  const where = { status: { notIn: ['draft', 'cancelled'] }, ...(term ? { termId: term.id } : { term: { academicYearId: year.id } }) };
  const rows = await db.invoice.findMany({ where, select: { studentId: true, currency: true, totalCents: true, amountPaidCents: true, adjustmentCents: true, dueDate: true, status: true } });
  const today = todayIso();
  const by = new Map();
  for (const i of rows) {
    const c = by.get(i.currency) ?? { currency: i.currency, billedCents: 0, collectedCents: 0, adjustedCents: 0, outstandingCents: 0, overdueCents: 0, students: new Set(), invoices: 0 };
    const balance = invoiceBalance(i);
    c.invoices++;
    c.billedCents += i.totalCents;
    c.collectedCents += i.amountPaidCents;
    c.adjustedCents += i.adjustmentCents;
    c.outstandingCents += balance;
    if (balance > 0) {
      c.students.add(i.studentId);
      if (i.dueDate && iso(i.dueDate) < today) c.overdueCents += balance;
    }
    by.set(i.currency, c);
  }
  return {
    period: term ? term.name : year.name,
    currencies: [...by.values()]
      .sort((a, b) => b.billedCents - a.billedCents)
      .map(({ students, ...c }) => ({ ...c, accountsWithBalance: students.size, collectedPercent: c.billedCents - c.adjustedCents > 0 ? Math.round((c.collectedCents / (c.billedCents - c.adjustedCents)) * 1000) / 10 : null })),
  };
}

async function recentPayments(db) {
  const rows = await db.payment.findMany({
    where: { voidedAt: null },
    orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
    take: 6,
    select: { id: true, receiptNumber: true, method: true, amountCents: true, currency: true, paidAt: true, createdAt: true, student: { select: { firstName: true, middleName: true, lastName: true } } },
  });
  return rows.map((p) => ({ id: p.id, student: studentFullName(p.student), receiptNo: p.receiptNumber, method: FEE_PAYMENT_METHOD_LABELS[p.method] ?? p.method, amountCents: p.amountCents, currency: p.currency, paidAt: iso(p.paidAt), at: p.createdAt, to: `/fees/receipts/${p.id}` }));
}

async function recentActivity(db) {
  const rows = await db.activityLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, entity: true, summary: true, createdAt: true, actor: USER_NAME } });
  return rows.map((a) => ({ id: a.id, type: ACTIVITY_TYPES[a.entity] ?? 'other', text: a.summary, actor: userName(a.actor) ?? 'System', at: a.createdAt }));
}

/**
 * Attendance today and each school day this week. Staff: the whole school
 * (admins, bursars) or the teacher's classes; families: their own children.
 */
async function attendance(db, { scope, schoolDays }) {
  const today = todayIso();
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  const monday = addDays(today, -dow);
  const where = scope.studentIds ? { studentId: { in: scope.studentIds } } : scope.classIds ? { classId: { in: scope.classIds } } : {};
  if ((scope.studentIds && !scope.studentIds.length) || (scope.classIds && !scope.classIds.length)) return { scope: scope.kind, today: null, week: [], date: today };
  const rows = await db.attendanceRecord.groupBy({ by: ['date', 'status'], where: { ...where, date: { gte: day(monday), lte: day(today) } }, _count: { _all: true } });
  const byDate = new Map();
  for (const r of rows) {
    const k = iso(r.date);
    const c = byDate.get(k) ?? { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
    c[r.status] += r._count._all;
    c.total += r._count._all;
    byDate.set(k, c);
  }
  const days = WEEKDAYS.map((d, i) => ({ key: d, date: addDays(monday, i) })).filter((d) => schoolDays.includes(d.key) && d.date <= today);
  const todayCounts = byDate.get(today) ?? null;
  return {
    scope: scope.kind,
    date: today,
    today: todayCounts ? { ...todayCounts, rate: attendanceRate(todayCounts) } : null,
    week: days.map((d) => {
      const c = byDate.get(d.date);
      return { day: WEEKDAY_SHORT[d.key], date: d.date, isToday: d.date === today, total: c?.total ?? 0, rate: c ? attendanceRate(c) : null };
    }),
  };
}

const durationLabel = (minutes) => (minutes ? `${minutes >= 60 ? `${Math.floor(minutes / 60)} h` : ''}${minutes % 60 ? ` ${minutes % 60} min` : ''}`.trim() : null);

/** Scheduled papers in the next 14 days. Staff: live timetable; families: only what was published to them. */
async function upcomingExams(req, { role, classIds }) {
  const { db } = req;
  const today = todayIso();
  const until = addDays(today, 14);
  if (role === PARENT || role === STUDENT) {
    const fam = await getPublishedForFamily(req);
    const names = new Map(fam.children.map((c) => [c.id, c.name]));
    const items = [];
    for (const e of fam.exams) {
      if (e.cancelled) continue;
      for (const ch of e.children) {
        for (const x of ch.entries) {
          if (x.date < today || x.date > until) continue;
          items.push({ id: `${x.paperId}:${ch.studentId}`, subject: `${x.subject}${x.paperNumber > 1 ? ` P${x.paperNumber}` : ''}`, exam: e.name, className: fam.children.length > 1 ? names.get(ch.studentId) : x.level, date: x.date, startTime: x.startTime, endTime: x.endTime, duration: durationLabel(x.durationMinutes), venue: x.venue });
        }
      }
    }
    return items.sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)).slice(0, 8);
  }
  if (role === TEACHER && !classIds.length) return [];
  const rows = await db.examPaper.findMany({
    where: { date: { gte: day(today), lte: day(until) }, exam: ACTIVE_EXAM, ...(role === TEACHER ? { classes: { some: { classId: { in: classIds } } } } : {}) },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    take: 8,
    select: {
      id: true, date: true, startTime: true, endTime: true, durationMinutes: true, paperNumber: true,
      subject: { select: { name: true } }, level: { select: { name: true } }, exam: { select: { id: true, name: true } },
      classes: { select: { class: { select: { name: true } } } },
      sessions: { select: { venue: { select: { name: true } } } },
    },
  });
  return rows.map((p) => {
    const classes = p.classes.map((c) => c.class.name);
    return {
      id: p.id,
      subject: `${p.subject.name}${p.paperNumber > 1 ? ` P${p.paperNumber}` : ''}`,
      exam: p.exam.name,
      className: classes.length && classes.length <= 3 ? classes.join(', ') : p.level.name,
      date: iso(p.date),
      startTime: p.startTime,
      endTime: p.endTime,
      duration: durationLabel(p.durationMinutes),
      venue: [...new Set(p.sessions.map((s) => s.venue?.name).filter(Boolean))].join(', ') || null,
      to: `/examinations/${p.exam.id}?tab=timetable`,
    };
  });
}

/** The newest notices sent to this user that are live (pinned first). */
async function latestNotices(db, user) {
  await syncMyNotices(db, user);
  const now = new Date();
  const where = { status: { in: ['scheduled', 'published'] }, publishedAt: { lte: now }, recipients: { some: { userId: user.id } }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
  const [rows, unread] = await Promise.all([
    db.notice.findMany({
      where,
      orderBy: [{ isPinned: 'desc' }, { publishedAt: 'desc' }],
      take: 4,
      select: { id: true, title: true, body: true, category: true, priority: true, isPinned: true, publishedAt: true, publisherName: true, author: USER_NAME, recipients: { where: { userId: user.id }, select: { readAt: true } } },
    }),
    db.noticeRecipient.count({ where: { userId: user.id, readAt: null, notice: where } }),
  ]);
  return {
    unread,
    items: rows.map((n) => ({
      id: n.id, title: n.title, preview: noticePreview(n.body, 160), category: NOTICE_CATEGORY_LABELS[n.category], priority: n.priority, priorityLabel: NOTICE_PRIORITY_LABELS[n.priority],
      pinned: n.isPinned, date: n.publishedAt, publisher: n.publisherName ?? userName(n.author) ?? 'School', isRead: Boolean(n.recipients[0]?.readAt), to: `/notices/${n.id}`,
    })),
  };
}

// ---------------------------------------------------------------------------

/** Resolves a promise; a failed section becomes { error } so the rest still shows. */
const safe = (p) => p.then((data) => ({ data }), (err) => {
  if (process.env.NODE_ENV !== 'test') console.error('Dashboard section failed', err?.code ?? err?.message);
  return { error: true };
});

/**
 * A teacher's own teaching this year, from their assignments: classes they
 * are class teacher of, and each class with the subjects they teach there
 * (main or shared). Lessons per week come from the current published timetable.
 */
async function myTeaching(db, userId, yearId) {
  const staff = await db.staff.findFirst({ where: { userId, archivedAt: null }, select: { id: true } });
  if (!staff || !yearId) return { classTeacherOf: [], classes: [], subjects: [], lessonsPerWeek: null };
  const [classes, lessons] = await Promise.all([
    db.schoolClass.findMany({
      where: { academicYearId: yearId, archivedAt: null, ...classOfTeacher(staff.id) },
      orderBy: [{ level: { sortOrder: 'asc' } }, { name: 'asc' }],
      select: {
        id: true, name: true, classTeacherId: true,
        level: { select: { name: true } },
        _count: { select: { enrollments: { where: { student: { archivedAt: null } } } } },
        subjects: { where: subjectTaughtBy(staff.id), select: { subject: { select: { id: true, name: true } } } },
      },
    }),
    db.timetableEntry.count({ where: { teacherId: staff.id, timetable: { status: 'published', term: { academicYearId: yearId } } } }),
  ]);
  const subjects = new Map();
  for (const c of classes) for (const s of c.subjects) {
    const row = subjects.get(s.subject.id) ?? { id: s.subject.id, name: s.subject.name, classes: [] };
    row.classes.push(c.name);
    subjects.set(s.subject.id, row);
  }
  const out = classes.map((c) => ({
    id: c.id, name: c.name, level: c.level.name, students: c._count.enrollments,
    isClassTeacher: c.classTeacherId === staff.id,
    subjects: c.subjects.map((s) => s.subject.name).sort(),
  }));
  return {
    classTeacherOf: out.filter((c) => c.isClassTeacher),
    classes: out,
    subjects: [...subjects.values()].sort((a, b) => a.name.localeCompare(b.name)),
    lessonsPerWeek: lessons,
  };
}

export async function getDashboard(req) {
  const { db, user } = req;
  const role = user.role;
  const today = todayIso();
  const [year, settings] = await Promise.all([
    db.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true, name: true, startDate: true, endDate: true, terms: { select: { id: true, name: true, number: true, startDate: true, endDate: true, isCurrent: true } } } }),
    db.schoolSettings.findFirst({ select: { schoolDays: true } }),
  ]);
  const term = currentTerm(year, today);
  const classIds = role === TEACHER ? await teacherClassIds(db, user.id, year?.id) : null;
  const studentIds = !STAFF.includes(role) ? await familyStudentIds(db, user) : null;
  const scopeAttendance = studentIds ? { kind: 'family', studentIds } : classIds ? { kind: 'own_classes', classIds } : { kind: 'school' };
  const ctx = { role, year, term, classIds: classIds ?? [] };

  const [students, staff, classes, fees, payments, activity, att, exams, notices, teaching] = await Promise.all([
    can(user, 'students') ? safe(studentStats(db, ctx)) : null,
    can(user, 'staff') ? safe(staffStats(db)) : null,
    can(user, 'classes') ? safe(classStats(db, ctx)) : null,
    can(user, 'fees') ? safe(feeSummary(db, ctx)) : null,
    can(user, 'payments') ? safe(recentPayments(db)) : null,
    can(user, 'activity') ? safe(recentActivity(db)) : null,
    can(user, 'attendance') ? safe(attendance(db, { scope: scopeAttendance, schoolDays: settings?.schoolDays ?? WEEKDAYS.slice(0, 5) })) : null,
    can(user, 'exams') ? safe(upcomingExams(req, ctx)) : null,
    can(user, 'notices') ? safe(latestNotices(db, user)) : null,
    can(user, 'teaching') ? safe(myTeaching(db, user.id, year?.id)) : null,
  ]);

  const stats = {};
  if (students?.data) stats.totalStudents = students.data;
  if (staff?.data) Object.assign(stats, staff.data);
  if (classes?.data) stats.totalClasses = classes.data;
  const section = (s, map = (d) => d) => (s ? (s.error ? { error: true } : map(s.data)) : undefined);

  return {
    academicYear: year ? { id: year.id, name: year.name } : null,
    term: term ? { id: term.id, name: term.name, number: term.number, startDate: iso(term.startDate), endDate: iso(term.endDate) } : null,
    stats,
    statsFailed: [students, staff, classes].some((s) => s?.error),
    fees: section(fees),
    payments: section(payments, (items) => ({ items })),
    activities: section(activity, (items) => ({ items })),
    attendance: section(att),
    exams: section(exams, (items) => ({ items })),
    announcements: section(notices),
    teaching: section(teaching),
  };
}
