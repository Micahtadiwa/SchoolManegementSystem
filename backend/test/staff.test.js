import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n%test\n').toString('base64')}`;
const YEAR = '2027';
const tokens = {};
let alpha;
let users;
let form3;
let grade2;

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  users = await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  form3 = (await prisma.classLevel.findUnique({ where: { name: 'Form 3' } })).id;
  grade2 = (await prisma.classLevel.findUnique({ where: { name: 'Grade 2' } })).id;
  await prisma.schoolSettings.update({ where: { schoolId: alpha.id }, data: { registration: { academicYear: YEAR } } });
});
beforeEach(async () => {
  await prisma.activityLog.deleteMany({});
  await prisma.classSubject.deleteMany({});
  await prisma.schoolClass.deleteMany({});
  await prisma.academicYear.deleteMany({});
  await prisma.department.updateMany({ data: { headId: null } });
  await prisma.staff.deleteMany({});
  await prisma.department.deleteMany({});
  await prisma.subject.deleteMany({});
  await prisma.user.deleteMany({ where: { email: { endsWith: '@staff.test' } } });
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const teacherBody = (overrides = {}) => ({
  firstName: 'Ruth',
  lastName: 'Ncube',
  gender: 'female',
  phone: '0771000001',
  staffType: 'teaching',
  jobTitle: 'Science teacher',
  employmentDate: '2027-01-09',
  ...overrides,
});
const register = async (overrides) => (await api().post('/api/staff').set(as('admin')).send(teacherBody(overrides))).body.staff;
const subject = async (name, code, phase = null) => (await api().post('/api/subjects').set(as('admin')).send({ name, code, phase })).body.subject;

describe('access', () => {
  it.each(['bursar', 'teacher'])('keeps a %s out of staff records and subjects', async (role) => {
    expect((await api().get('/api/staff').set(as(role))).status).toBe(403);
    expect((await api().get('/api/staff/overview').set(as(role))).status).toBe(403);
    expect((await api().get('/api/subjects').set(as(role))).status).toBe(403);
  });

  it("never shows one school's staff to another", async () => {
    const { id } = await register();
    expect((await api().get(`/api/staff/${id}`).set(as('betaAdmin'))).status).toBe(404);
    expect((await api().get('/api/staff').set(as('betaAdmin'))).body.total).toBe(0);
  });
});

describe('staff records', () => {
  it('numbers staff automatically and records the hire in the history', async () => {
    const a = await register();
    const b = await register({ firstName: 'Tom' });
    expect(a.staffNumber).toBe('ALPHA-STF-0001');
    expect(b.staffNumber).toBe('ALPHA-STF-0002');
    const p = (await api().get(`/api/staff/${a.id}`).set(as('admin'))).body.staff;
    expect(p.history).toEqual([expect.objectContaining({ action: 'staff.hired' })]);
    expect(p.account).toBeNull();
  });

  it('checks contract dates', async () => {
    const res = await api().post('/api/staff').set(as('admin')).send(teacherBody({ employmentType: 'contract', contractStart: '2027-02-01', contractEnd: '2027-01-01' }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.paths.contractEnd).toBeDefined();
  });

  it('records job, status and department changes', async () => {
    const dept = (await api().post('/api/staff/departments').set(as('admin')).send({ name: 'Sciences', kind: 'academic' })).body.department;
    const s = await register();
    const res = await api().put(`/api/staff/${s.id}`).set(as('admin')).send(teacherBody({ staffNumber: s.staffNumber, jobTitle: 'Head of Sciences', status: 'on_leave', departmentId: dept.id }));
    expect(res.status).toBe(200);
    expect(res.body.staff.history.map((h) => h.action)).toEqual(expect.arrayContaining(['staff.job_changed', 'staff.status_changed', 'staff.department_changed']));
  });

  it('archives (status left, account off, head and classes cleared) and restores', async () => {
    const s = await register();
    await api().post(`/api/staff/${s.id}/account`).set(as('admin')).send({ email: 'ruth@staff.test', role: 'teacher' });
    const dept = (await api().post('/api/staff/departments').set(as('admin')).send({ name: 'Sciences', headId: s.id })).body.department;
    const ar = await api().post(`/api/staff/${s.id}/archive`).set(as('admin')).send({ reason: 'Resigned' });
    expect(ar.body.staff).toMatchObject({ status: 'left', account: { isActive: false } });
    expect((await prisma.department.findUnique({ where: { id: dept.id } })).headId).toBeNull();
    expect((await api().get('/api/staff').set(as('admin'))).body.total).toBe(0);
    expect((await api().post(`/api/staff/${s.id}/restore`).set(as('admin'))).body.staff.status).toBe('active');
  });

  it('counts staff for the overview', async () => {
    await register();
    await register({ firstName: 'Ann', staffType: 'non_teaching', jobTitle: 'Clerk', status: 'on_leave' });
    const { stats } = (await api().get('/api/staff/overview').set(as('admin'))).body.overview;
    expect(stats).toMatchObject({ total: 2, teaching: 1, support: 1, active: 1, inactive: 1 });
  });
});

describe('departments and subjects', () => {
  it('refuses duplicate names whatever the case', async () => {
    await api().post('/api/staff/departments').set(as('admin')).send({ name: 'Finance' });
    expect((await api().post('/api/staff/departments').set(as('admin')).send({ name: 'FINANCE' })).status).toBe(409);
    await subject('English', 'ENG');
    expect((await api().post('/api/subjects').set(as('admin')).send({ name: 'english', code: 'EN2' })).status).toBe(409);
  });

  it('adds the suggested lists once', async () => {
    const first = (await api().post('/api/staff/departments/suggested').set(as('admin'))).body.departments.length;
    const second = (await api().post('/api/staff/departments/suggested').set(as('admin'))).body.departments.length;
    expect(first).toBeGreaterThan(5);
    expect(second).toBe(first);
  });
});

describe('teaching assignments', () => {
  it('assigns several subjects in a class, checks the phase and reports the workload', async () => {
    const t = await register();
    const phy = await subject('Physics', 'PHY', 'secondary');
    const che = await subject('Chemistry', 'CHE', 'secondary');
    const res = await api().post(`/api/staff/${t.id}/assignments`).set(as('admin')).send({ academicYear: YEAR, levelId: form3, stream: 'a', subjectIds: [phy.id, che.id] });
    expect(res.status).toBe(200);
    expect(res.body.assignments.workload).toMatchObject({ lessons: 2, classes: 1, subjects: 2 });
    expect(res.body.assignments.subjects[0].className).toBe('Form 3A');
    const wrong = await api().post(`/api/staff/${t.id}/assignments`).set(as('admin')).send({ academicYear: YEAR, levelId: grade2, subjectIds: [phy.id] });
    expect(wrong.status).toBe(400);
  });

  it('needs "replace" to take a subject or class from another teacher', async () => {
    const a = await register();
    const b = await register({ firstName: 'Tom' });
    const phy = await subject('Physics', 'PHY', 'secondary');
    const body = { academicYear: YEAR, levelId: form3, stream: 'A', subjectIds: [phy.id] };
    await api().post(`/api/staff/${a.id}/assignments`).set(as('admin')).send(body);
    const clash = await api().post(`/api/staff/${b.id}/assignments`).set(as('admin')).send(body);
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('ASSIGNMENT_TAKEN');
    expect((await api().post(`/api/staff/${b.id}/assignments`).set(as('admin')).send({ ...body, replace: true })).status).toBe(200);

    await api().post(`/api/staff/${a.id}/class-teacher`).set(as('admin')).send({ academicYear: YEAR, levelId: form3, stream: 'A' });
    const ct = await api().post(`/api/staff/${b.id}/class-teacher`).set(as('admin')).send({ academicYear: YEAR, levelId: form3, stream: 'A' });
    expect(ct.body.error.code).toBe('CLASS_TEACHER_TAKEN');
  });

  it('refuses assignments for support staff', async () => {
    const s = await register({ staffType: 'non_teaching', jobTitle: 'Clerk' });
    const phy = await subject('Physics', 'PHY', 'secondary');
    expect((await api().post(`/api/staff/${s.id}/assignments`).set(as('admin')).send({ academicYear: YEAR, levelId: form3, subjectIds: [phy.id] })).status).toBe(409);
  });
});

describe('sign-in accounts', () => {
  it('creates an account with a generated first password that must be changed', async () => {
    const s = await register();
    const res = await api().post(`/api/staff/${s.id}/account`).set(as('admin')).send({ email: 'ruth@staff.test', role: 'teacher' });
    expect(res.status).toBe(201);
    expect(res.body.account).toMatchObject({ role: 'teacher', mustChangePassword: true });
    expect(res.body.account.passwordHash).toBeUndefined();
    const temp = res.body.temporaryPassword;
    expect(temp).toMatch(/^[A-Za-z0-9]{12}$/);

    const login = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'ruth@staff.test', password: temp });
    expect(login.body.user.mustChangePassword).toBe(true);
    const blocked = await api().get('/api/students').set(bearer(login.body.token));
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const changed = await api().post('/api/auth/change-password').set(bearer(login.body.token)).send({ currentPassword: temp, newPassword: 'RuthOwnPass1' });
    expect((await api().get('/api/students').set(bearer(changed.body.token))).status).toBe(200);
  });

  it('resets passwords (signing the user out) and switches accounts off', async () => {
    const s = await register();
    const { temporaryPassword } = (await api().post(`/api/staff/${s.id}/account`).set(as('admin')).send({ email: 'ruth@staff.test', role: 'teacher' })).body;
    const token = (await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'ruth@staff.test', password: temporaryPassword })).body.token;
    const reset = await api().post(`/api/staff/${s.id}/account/reset-password`).set(as('admin')).send({});
    expect(reset.body.temporaryPassword).toMatch(/^[A-Za-z0-9]{12}$/);
    expect((await api().get('/api/auth/me').set(bearer(token))).status).toBe(401);
    const off = await api().patch(`/api/staff/${s.id}/account`).set(as('admin')).send({ isActive: false });
    expect(off.body.account.isActive).toBe(false);
  });

  it('protects the signed-in admin and the last admin', async () => {
    const s = await register({ firstName: 'Admin' });
    await api().post(`/api/staff/${s.id}/account/link`).set(as('admin')).send({ userId: users.admin.id });
    expect((await api().patch(`/api/staff/${s.id}/account`).set(as('admin')).send({ isActive: false })).body.error.code).toBe('CANNOT_DEACTIVATE_SELF');
    expect((await api().patch(`/api/staff/${s.id}/account`).set(as('admin')).send({ role: 'teacher' })).body.error.code).toBe('CANNOT_CHANGE_OWN_ROLE');
    expect((await api().post(`/api/staff/${s.id}/archive`).set(as('admin')).send({ reason: 'Resigned' })).body.error.code).toBe('CANNOT_ARCHIVE_SELF');
    await prisma.staff.update({ where: { id: s.id }, data: { userId: null } });
  });

  it('only allows staff roles', async () => {
    const s = await register();
    expect((await api().post(`/api/staff/${s.id}/account`).set(as('admin')).send({ email: 'p@staff.test', role: 'parent' })).status).toBe(400);
  });
});

describe('documents', () => {
  it('uploads, serves by signed link and deletes', async () => {
    const s = await register();
    const up = await api().post(`/api/staff/${s.id}/documents`).set(as('admin')).send({ type: 'cv', title: 'CV', fileName: 'cv.pdf', file: PDF });
    expect(up.status).toBe(201);
    expect((await api().get(`/api${up.body.document.url}`)).headers['content-type']).toBe('application/pdf');
    expect((await api().get(`/api/staff/${s.id}/documents/${up.body.document.id}/file?token=forged`)).status).toBe(404);
    expect((await api().delete(`/api/staff/${s.id}/documents/${up.body.document.id}`).set(as('admin'))).status).toBe(204);
  });
});
