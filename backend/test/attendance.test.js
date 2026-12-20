import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

// Past school days, so "no future dates" never gets in the way.
const DAY1 = '2026-03-02';
const DAY2 = '2026-03-03';

const tokens = {};
let alpha;
let users;
const lv = {};

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  users = await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher', 'parent', 'student']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  for (const l of await prisma.classLevel.findMany()) lv[l.name] = l.id;
});
beforeEach(async () => {
  await prisma.notification.deleteMany({});
  await prisma.attendanceRecord.deleteMany({});
  await prisma.activityLog.deleteMany({});
  await prisma.classTransfer.deleteMany({});
  await prisma.enrollment.deleteMany({});
  await prisma.studentGuardian.deleteMany({});
  await prisma.student.deleteMany({});
  await prisma.guardian.deleteMany({});
  await prisma.classSubject.deleteMany({});
  await prisma.schoolClass.deleteMany({});
  await prisma.term.deleteMany({});
  await prisma.academicYear.deleteMany({});
  await prisma.staff.deleteMany({});
  await prisma.schoolSettings.updateMany({ data: { registration: {} } });
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const call = (role) => ({
  get: (p) => api().get(p).set(as(role)),
  put: (p, b) => api().put(p).set(as(role)).send(b),
  post: (p, b) => api().post(p).set(as(role)).send(b),
});
const A = () => call('admin');

/** Year 2026 (active), Form 1A taught by the demo teacher, Form 2A; Anesu + Bongi in 1A, Chido in 2A; the parent is Anesu's guardian. */
async function setUp() {
  const year = (await A().post('/api/academics/years', { name: '2026', startDate: '2026-01-10', endDate: '2026-12-05', terms: [{ number: 1, name: 'Term 1', startDate: '2026-01-10', endDate: '2026-04-10' }] })).body.year;
  await A().post(`/api/academics/years/${year.id}/activate`);
  const f1 = (await A().post('/api/academics/classes', { academicYearId: year.id, levelId: lv['Form 1'], stream: 'A', capacity: 30 })).body.class;
  const f2 = (await A().post('/api/academics/classes', { academicYearId: year.id, levelId: lv['Form 2'], stream: 'A', capacity: 30 })).body.class;
  const add = async (firstName, level) =>
    (await A().post('/api/students', {
      firstName, lastName: 'Moyo', gender: 'female', dateOfBirth: '2013-03-02', admissionDate: '2026-01-12',
      placement: { academicYear: '2026', levelId: lv[level], stream: 'A' },
      guardians: [{ firstName: `${firstName}mum`, lastName: 'Moyo', relationship: 'Mother', phone: `07710000${firstName.length}${firstName[0].charCodeAt(0)}` }],
    })).body.student;
  const anesu = await add('Anesu', 'Form 1');
  const bongi = await add('Bongi', 'Form 1');
  const chido = await add('Chido', 'Form 2');
  const staff = await prisma.staff.create({
    data: { schoolId: alpha.id, staffNumber: 'T-1', firstName: 'Tendai', lastName: 'Ncube', jobTitle: 'Teacher', userId: users.teacher.id },
  });
  await prisma.schoolClass.update({ where: { id: f1.id }, data: { classTeacherId: staff.id } });
  const link = await prisma.studentGuardian.findFirst({ where: { studentId: anesu.id } });
  await prisma.guardian.update({ where: { id: link.guardianId }, data: { userId: users.parent.id } });
  return { year, f1, f2, anesu, bongi, chido };
}
const save = (role, classId, date, records) => call(role).put('/api/attendance/register', { classId, date, records });

describe('class register', () => {
  it('lets a teacher take the register of their class and nothing else', async () => {
    const { f1, f2, anesu, bongi, chido } = await setUp();
    const opts = await call('teacher').get('/api/attendance/options');
    expect(opts.body.classes.map((c) => c.id)).toEqual([f1.id]);

    let r = await call('teacher').get(`/api/attendance/register?classId=${f1.id}&date=${DAY1}`);
    expect(r.body.register.students).toHaveLength(2);
    expect(r.body.register.summary.unmarked).toBe(2); // nobody is marked present automatically

    r = await save('teacher', f1.id, DAY1, [{ studentId: anesu.id, status: 'absent', remark: 'Sick' }, { studentId: bongi.id, status: 'late', arrivalTime: '07:45' }]);
    expect(r.status).toBe(200);
    expect(r.body.saved).toMatchObject({ created: 2, updated: 0 });
    expect(r.body.register.summary).toMatchObject({ absent: 1, late: 1, total: 2 });

    expect((await call('teacher').get(`/api/attendance/register?classId=${f2.id}&date=${DAY1}`)).status).toBe(403);
    expect((await save('teacher', f2.id, DAY1, [{ studentId: chido.id, status: 'present' }])).status).toBe(403);
    expect((await save('bursar', f1.id, DAY1, [{ studentId: anesu.id, status: 'present' }])).status).toBe(403);
    expect((await call('bursar').get(`/api/attendance/register?classId=${f1.id}&date=${DAY1}`)).body.register.editable).toBe(false);
  });

  it('edits marks, tracks the change and prevents duplicates', async () => {
    const { f1, f2, anesu, bongi } = await setUp();
    await save('teacher', f1.id, DAY1, [{ studentId: bongi.id, status: 'late', arrivalTime: '08:10' }]);
    const r = await save('teacher', f1.id, DAY1, [{ studentId: bongi.id, status: 'present' }]);
    expect(r.body.saved).toMatchObject({ created: 0, updated: 1 });
    const rec = await prisma.attendanceRecord.findFirst({ where: { studentId: bongi.id } });
    expect(rec).toMatchObject({ status: 'present', arrivalTime: null, updatedById: users.teacher.id });
    expect(await prisma.attendanceRecord.count({ where: { studentId: bongi.id } })).toBe(1);
    expect(await prisma.activityLog.count({ where: { entity: 'attendance', action: 'attendance.changed' } })).toBe(1);

    expect((await save('admin', f1.id, DAY1, [{ studentId: anesu.id, status: 'present' }, { studentId: anesu.id, status: 'absent' }])).status).toBe(400);
    expect((await save('admin', f2.id, DAY1, [{ studentId: anesu.id, status: 'present' }])).status).toBe(400);
    expect((await save('admin', f1.id, '2026-12-25', [{ studentId: anesu.id, status: 'present' }])).status).toBe(400);
    await expect(
      prisma.attendanceRecord.create({ data: { schoolId: alpha.id, studentId: bongi.id, classId: f1.id, date: new Date(`${DAY1}T00:00:00Z`), status: 'absent' } }),
    ).rejects.toMatchObject({ code: 'P2002' });

    const cleared = await save('admin', f1.id, DAY1, [{ studentId: bongi.id, status: null }]);
    expect(cleared.body.saved.cleared).toBe(1);
  });
});

describe('parent notifications', () => {
  it('notifies the linked parent once per absence, after saving', async () => {
    const { f1, anesu } = await setUp();
    let r = await save('teacher', f1.id, DAY1, [{ studentId: anesu.id, status: 'absent', remark: 'Sick' }]);
    expect(r.body.notified).toBe(1);
    r = await save('teacher', f1.id, DAY1, [{ studentId: anesu.id, status: 'absent', remark: 'Sick (doctor)' }]);
    expect(r.body.notified).toBe(0);

    const list = await call('parent').get('/api/notifications');
    expect(list.body.unread).toBe(1);
    expect(list.body.items[0].title).toMatch(/Anesu Moyo was marked absent/);
    expect(list.body.items[0].body).toMatch(/Form 1A/);
    await call('parent').post(`/api/notifications/${list.body.items[0].id}/read`);
    expect((await call('parent').get('/api/notifications')).body.unread).toBe(0);
    // Nobody else's notifications.
    expect((await call('teacher').get('/api/notifications')).body.items).toHaveLength(0);
  });
});

describe('summaries and reports', () => {
  it('calculates the dashboard, student history and reports', async () => {
    const { f1, f2, anesu, bongi, chido } = await setUp();
    await save('admin', f1.id, DAY1, [{ studentId: anesu.id, status: 'absent' }, { studentId: bongi.id, status: 'late', arrivalTime: '08:10' }]);
    await save('admin', f1.id, DAY2, [{ studentId: anesu.id, status: 'absent' }, { studentId: bongi.id, status: 'present' }]);
    await save('admin', f2.id, DAY2, [{ studentId: chido.id, status: 'excused', remark: 'Trip' }]);

    const dash = (await A().get(`/api/attendance/dashboard?date=${DAY2}`)).body.dashboard;
    expect(dash.stats).toMatchObject({ expected: 3, present: 1, absent: 1, excused: 1, total: 3, unmarked: 0, rate: 33.3 });
    expect(dash.classes).toHaveLength(2);
    const teacherDash = (await call('teacher').get(`/api/attendance/dashboard?date=${DAY2}`)).body.dashboard;
    expect(teacherDash.classes.map((c) => c.id)).toEqual([f1.id]);

    const h = (await A().get(`/api/attendance/students/${bongi.id}`)).body.history;
    expect(h.summary).toMatchObject({ total: 2, present: 1, late: 1, rate: 100 });

    const rep = (await A().get(`/api/attendance/reports?from=${DAY1}&to=${DAY2}`)).body.report;
    expect(rep.totals).toMatchObject({ total: 5, present: 1, late: 1, absent: 2, excused: 1, rate: 40, days: 2 });
    expect(rep.classes.find((c) => c.id === f1.id)).toMatchObject({ total: 4, rate: 50 });
    expect(rep.daily).toHaveLength(3);
  });
});

describe('who can see attendance', () => {
  it('limits parents and students to their own records', async () => {
    const { f1, anesu, bongi } = await setUp();
    await save('admin', f1.id, DAY1, [{ studentId: anesu.id, status: 'absent' }, { studentId: bongi.id, status: 'present' }]);
    const mine = await call('parent').get('/api/attendance/me');
    expect(mine.body.children.map((c) => c.student.id)).toEqual([anesu.id]);
    expect((await call('parent').get(`/api/attendance/students/${anesu.id}`)).status).toBe(200);
    expect((await call('parent').get(`/api/attendance/students/${bongi.id}`)).status).toBe(404);
    expect((await call('parent').get('/api/attendance/dashboard')).status).toBe(403);

    await prisma.student.update({ where: { id: bongi.id }, data: { userId: users.student.id } });
    expect((await call('student').get(`/api/attendance/students/${bongi.id}`)).status).toBe(200);
    expect((await call('student').get(`/api/attendance/students/${anesu.id}`)).status).toBe(404);
    expect((await call('student').get('/api/attendance/me')).body.children.map((c) => c.student.id)).toEqual([bongi.id]);
  });

  it("never shows another school's classes or students", async () => {
    const { f1, anesu } = await setUp();
    const b = call('betaAdmin');
    expect((await b.get(`/api/attendance/register?classId=${f1.id}&date=${DAY1}`)).status).toBe(404);
    expect((await b.get(`/api/attendance/students/${anesu.id}`)).status).toBe(404);
    expect((await b.put('/api/attendance/register', { classId: f1.id, date: DAY1, records: [{ studentId: anesu.id, status: 'present' }] })).status).toBe(404);
    expect((await b.get('/api/attendance/dashboard')).body.dashboard.year).toBeNull();
  });
});
