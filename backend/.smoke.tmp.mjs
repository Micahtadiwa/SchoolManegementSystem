// Teachers send notices to the students and parents of children they teach. DE01 on :4101. Run from backend/.
import { prisma } from './src/db.js';
import { Prisma } from '@prisma/client';

const B = 'http://localhost:4101/api';
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, b: await r.json().catch(() => null) }; };
const login = (u, p) => call(null, 'POST', '/auth/login', { schoolCode: 'de01', username: u, password: p });
let fails = 0, passes = 0;
const ok = (l, c, x = '') => { c ? passes++ : fails++; console.log(c ? 'PASS' : 'FAIL', l, c ? '' : String(x).slice(0, 500)); };
const j = (x) => JSON.stringify(x);
const must = (r, what) => { if (r.s >= 300) throw new Error(`SETUP ${what} ${r.s} ${j(r.b)}`); return r.b; };
const D = 'tnt.de01.test';
const schoolId = (await prisma.school.findFirst({ where: { code: 'de01' }, select: { id: true } })).id;
const start = new Date();

try {
  const admin = must(await login('admin', 'Admin123!'), 'admin').token;
  const A = (m, p, b) => call(admin, m, p, b);
  const teacher = must(await login('teacher', 'Password123!'), 'teacher').token;
  const T = (m, p, b) => call(teacher, m, p, b);
  const parentUser = await prisma.user.findFirst({ where: { schoolId, username: 'parent' }, select: { id: true } });

  const year = must(await A('POST', '/academics/years', { name: '2026', startDate: '2026-01-12', endDate: '2026-12-31' }), 'year').year;
  must(await A('POST', `/academics/years/${year.id}/activate`), 'activate');
  const lv = Object.fromEntries(must(await A('GET', '/academics/options'), 'opts').levels.map((l) => [l.name, l.id]));
  const mine = must(await A('POST', '/academics/classes', { academicYearId: year.id, levelId: lv['Form 1'], stream: 'A', capacity: 30 }), 'f1a').class;
  const other = must(await A('POST', '/academics/classes', { academicYearId: year.id, levelId: lv['Form 1'], stream: 'B', capacity: 30 }), 'f1b').class;
  const subj = must(await A('POST', '/subjects', { name: 'TN Maths', code: 'SMK-TNM' }), 'subject').subject;
  const staff = must(await A('POST', '/staff', { firstName: 'Tino', lastName: 'Tntsmoke', gender: 'male', phone: '0771550001', staffType: 'teaching', jobTitle: 'Teacher', employmentDate: '2026-01-05', employmentType: 'permanent', systemAccess: 'none' }), 'staff').staff;
  const teacherAcc = must(await A('GET', '/staff/linkable-accounts'), 'linkable').accounts.find((a) => a.username === 'teacher');
  must(await A('POST', `/staff/${staff.id}/account/link`, { userId: teacherAcc.id }), 'link teacher');
  must(await A('POST', '/academics/allocations', { teacherId: staff.id, classIds: [mine.id], subjectIds: [subj.id] }), 'alloc');
  const mkStudent = async (first, stream, guardianEmail) => must(await A('POST', '/students', { firstName: first, lastName: 'Tntsmoke', gender: 'female', dateOfBirth: '2012-05-05', admissionDate: '2026-01-12', placement: { academicYear: '2026', levelId: lv['Form 1'], stream }, accountEmail: `${first.toLowerCase()}@${D}`, guardians: [{ firstName: `${first}mum`, lastName: 'Tntsmoke', relationship: 'Mother', phone: `07715500${first.length}${stream === 'A' ? 1 : 2}`, email: guardianEmail, createAccount: true }] }), first);
  const inMine = await mkStudent('Anesu', 'A', `anesumum@${D}`);
  const inOther = await mkStudent('Bongi', 'B', `bongimum@${D}`);
  const acct = async (email) => (await prisma.user.findFirst({ where: { schoolId, email } })).id;
  const kidA = await acct(`anesu@${D}`);
  const mumA = await acct(`anesumum@${D}`);
  const kidB = await acct(`bongi@${D}`);
  const mumB = await acct(`bongimum@${D}`);
  const publish = (targets, title) => T('POST', '/notices', { title, body: 'Teacher notice', mode: 'publish', targets });
  const recipients = async (id) => (await prisma.noticeRecipient.findMany({ where: { noticeId: id }, select: { userId: true } })).map((r) => r.userId);

  let r = await T('GET', '/notices/options');
  ok('teacher may publish without any setting', r.b.access.canPublish === true && r.b.classes.map((c) => c.id).join() === mine.id, j(r.b.access));

  r = await publish([{ kind: 'class', classId: mine.id, includeStudents: true, includeParents: true }], 'TNT class');
  let rec = r.s === 201 ? await recipients(r.b.notice.id) : [];
  ok('teacher → own class: its students and parents', r.s === 201 && rec.includes(kidA) && rec.includes(mumA) && !rec.includes(kidB) && !rec.includes(mumB), j([r.s, r.b?.error]));
  r = await publish([{ kind: 'class', classId: mine.id, includeStudents: false, includeParents: true }], 'TNT parents only');
  rec = r.s === 201 ? await recipients(r.b.notice.id) : [];
  ok('teacher → parents of own class only', r.s === 201 && rec.includes(mumA) && !rec.includes(kidA), j(rec));
  r = await publish([{ kind: 'class', classId: other.id }], 'TNT other class');
  ok('teacher → a class they don’t teach refused', r.s === 403, j(r.b));

  r = await T('GET', '/notices/recipients/search?kind=user&q=anesu');
  ok('search “Anyone” finds the pupil and parent they teach', r.b.results.some((x) => x.id === kidA) && r.b.results.some((x) => x.id === mumA), j(r.b));
  r = await T('GET', '/notices/recipients/search?kind=user&q=bongi');
  ok('…but not families of other classes', r.s === 200 && r.b.results.length === 0, j(r.b));
  r = await T('GET', `/notices/recipients/search?kind=user&q=tnt&role=parent`);
  ok('…role filter: parents of their pupils only', r.b.results.every((x) => x.id === mumA) && r.b.results.length === 1, j(r.b));
  r = await publish([{ kind: 'user', userId: mumA }, { kind: 'user', userId: kidA }], 'TNT one family');
  rec = r.s === 201 ? await recipients(r.b.notice.id) : [];
  ok('teacher → one pupil and their parent', r.s === 201 && rec.sort().join() === [kidA, mumA].sort().join(), j([r.s, r.b?.error, rec]));
  r = await publish([{ kind: 'user', userId: mumB }], 'TNT other parent');
  ok('teacher → another class’s parent refused', r.s === 403, j(r.b));
  r = await publish([{ kind: 'user', userId: parentUser.id }], 'TNT unrelated parent');
  ok('teacher → unrelated parent account refused', r.s === 403, j(r.b));
  r = await publish([{ kind: 'student', studentId: inMine.id, includeParents: true }], 'TNT student + parents');
  ok('teacher → a pupil (and parents) by student record', r.s === 201, j(r.b));
  r = await publish([{ kind: 'student', studentId: inOther.id }], 'TNT other student');
  ok('teacher → another class’s pupil refused', r.s === 403, j(r.b));
} catch (e) {
  fails++;
  console.error(e);
} finally {
  try {
    must(await call(must(await login('admin', 'Admin123!'), 'admin').token, 'PUT', '/notices/settings', { publisherRoles: [] }), 'off');
    const r = await call(must(await login('teacher', 'Password123!'), 't').token, 'POST', '/notices', { title: 'TNT off', body: 'x', mode: 'publish', targets: [{ kind: 'staff' }] });
    ok('administrator switches teachers off → refused', r.s === 403, j(r.b));
  } catch (e) { fails++; console.error(e); }
  const stIds = (await prisma.staff.findMany({ where: { schoolId, lastName: 'Tntsmoke' }, select: { id: true } })).map((s) => s.id);
  const sIds = (await prisma.student.findMany({ where: { schoolId, lastName: 'Tntsmoke' }, select: { id: true } })).map((s) => s.id);
  const gIds = (await prisma.guardian.findMany({ where: { schoolId, lastName: 'Tntsmoke' }, select: { id: true } })).map((s) => s.id);
  const uIds = (await prisma.user.findMany({ where: { schoolId, email: { endsWith: `@${D}` } }, select: { id: true } })).map((u) => u.id);
  const nIds = (await prisma.notice.findMany({ where: { schoolId, title: { startsWith: 'TNT' } }, select: { id: true } })).map((n) => n.id);
  const out = await prisma.$transaction([
    prisma.noticeRecipient.deleteMany({ where: { schoolId, noticeId: { in: nIds } } }),
    prisma.noticeTarget.deleteMany({ where: { schoolId, noticeId: { in: nIds } } }),
    prisma.notice.deleteMany({ where: { schoolId, id: { in: nIds } } }),
    prisma.notification.deleteMany({ where: { schoolId, createdAt: { gte: start } } }),
    prisma.classSubjectTeacher.deleteMany({ where: { schoolId } }),
    prisma.classSubject.deleteMany({ where: { schoolId } }),
    prisma.subjectOffering.deleteMany({ where: { schoolId } }),
    prisma.classTransfer.deleteMany({ where: { schoolId, studentId: { in: sIds } } }),
    prisma.enrollment.deleteMany({ where: { schoolId, studentId: { in: sIds } } }),
    prisma.studentGuardian.deleteMany({ where: { schoolId, studentId: { in: sIds } } }),
    prisma.student.deleteMany({ where: { schoolId, id: { in: sIds } } }),
    prisma.guardian.deleteMany({ where: { schoolId, id: { in: gIds } } }),
    prisma.schoolClass.deleteMany({ where: { schoolId } }),
    prisma.term.deleteMany({ where: { schoolId } }),
    prisma.academicYear.deleteMany({ where: { schoolId } }),
    prisma.subject.deleteMany({ where: { schoolId, code: { startsWith: 'SMK-' } } }),
    prisma.staffHistory.deleteMany({ where: { schoolId, staffId: { in: stIds } } }),
    prisma.staff.deleteMany({ where: { schoolId, id: { in: stIds } } }),
    prisma.passwordReset.deleteMany({ where: { schoolId, userId: { in: uIds } } }),
    prisma.accountStatusChange.deleteMany({ where: { schoolId, userId: { in: uIds } } }),
    prisma.activityLog.deleteMany({ where: { schoolId, createdAt: { gte: start } } }),
    prisma.user.deleteMany({ where: { schoolId, id: { in: uIds } } }),
    prisma.schoolSettings.updateMany({ where: { schoolId }, data: { notices: Prisma.DbNull, registration: Prisma.DbNull } }),
  ]);
  console.log('cleanup', out.map((x) => x.count).join(' '), 'users', await prisma.user.count({ where: { schoolId } }));
  console.log(`${passes} passed, ${fails} failed`);
  await prisma.$disconnect();
}
