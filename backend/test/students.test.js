import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n%test\n').toString('base64')}`;
const YEAR = '2027';

const tokens = {};
let alpha;
let beta;
let form1;

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  beta = await createSchool('beta');
  await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher', 'parent']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  form1 = (await prisma.classLevel.findUnique({ where: { name: 'Form 1' } })).id;
});
beforeEach(async () => {
  await prisma.activityLog.deleteMany({});
  await prisma.student.deleteMany({});
  await prisma.guardian.deleteMany({});
  await prisma.user.deleteMany({ where: { email: { endsWith: '@student.test' } } });
  await prisma.schoolClass.deleteMany({});
  await prisma.academicYear.deleteMany({});
  await prisma.schoolSettings.updateMany({ data: { registration: null } });
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const newStudent = (overrides = {}) => ({
  firstName: 'Tariro',
  lastName: 'Moyo',
  gender: 'female',
  dateOfBirth: '2014-03-02',
  admissionDate: '2027-01-10',
  placement: { academicYear: YEAR, levelId: form1, stream: 'a' },
  allergies: 'Peanuts',
  guardians: [
    { firstName: 'Rudo', lastName: 'Moyo', relationship: 'Mother', phone: '0771000001', isEmergencyContact: true },
    { firstName: 'Tendai', lastName: 'Moyo', relationship: 'Father', phone: '0771000002' },
  ],
  ...overrides,
});
const create = async (overrides, role = 'admin') => api().post('/api/students').set(as(role)).send(newStudent(overrides));

describe('registering students', () => {
  it('numbers students automatically in the school format and places them in a class', async () => {
    const a = await create();
    const b = await create({ firstName: 'Liam' });
    expect(a.status).toBe(201);
    expect(a.body.student.admissionNumber).toBe('ALPHA-2027-0001');
    expect(b.body.student.admissionNumber).toBe('ALPHA-2027-0002');

    const p = await api().get(`/api/students/${a.body.student.id}`).set(as('admin'));
    expect(p.body.student.currentClass).toMatchObject({ name: 'Form 1A', academicYear: YEAR });
    expect(p.body.student.guardians).toHaveLength(2);
    expect(p.body.student.guardians[0]).toMatchObject({ firstName: 'Rudo', isPrimary: true, isEmergencyContact: true });
    expect(p.body.student.classHistory).toEqual([expect.objectContaining({ fromClass: null, toClass: 'Form 1A', reason: 'Admitted' })]);
  });

  it('accepts an assigned admission number and refuses a duplicate', async () => {
    expect((await create({ admissionNumber: 'ADM-1' })).status).toBe(201);
    const dup = await create({ admissionNumber: 'ADM-1' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.details.fields).toEqual(['admissionNumber']);
  });

  it('validates the form, reporting nested fields by path', async () => {
    const res = await api().post('/api/students').set(as('admin')).send({ firstName: '', guardians: [], placement: { academicYear: 'soon' } });
    expect(res.status).toBe(400);
    expect(res.body.error.details.paths).toMatchObject({
      firstName: expect.any(String),
      gender: expect.any(String),
      'placement.academicYear': expect.any(String),
      guardians: expect.any(String),
    });
  });

  it('refuses registration while it is closed in Settings', async () => {
    await prisma.schoolSettings.update({ where: { schoolId: alpha.id }, data: { registration: { studentRegistrationOpen: false } } });
    const res = await create();
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('REGISTRATION_CLOSED');
  });

  it.each(['bursar', 'teacher', 'parent'])('does not let a %s register students', async (role) => {
    expect((await create({}, role)).status).toBe(403);
    expect(await prisma.student.count()).toBe(0);
  });
});

describe('reading students', () => {
  it('searches and filters the directory by class, stream and status', async () => {
    await create();
    await create({ firstName: 'Liam', lastName: 'Dube', placement: { academicYear: YEAR, levelId: form1, stream: 'B' } });
    const byName = await api().get('/api/students?q=moyo').set(as('teacher'));
    expect(byName.body.total).toBe(1);
    expect(byName.body.students[0]).toMatchObject({ lastName: 'Moyo', primaryGuardian: { phone: '0771000001' } });
    const byStream = await api().get(`/api/students?levelId=${form1}&stream=b&academicYear=${YEAR}`).set(as('bursar'));
    expect(byStream.body.students.map((s) => s.firstName)).toEqual(['Liam']);
    const paged = await api().get('/api/students?pageSize=1&page=2').set(as('admin'));
    expect(paged.body).toMatchObject({ total: 2, page: 2, pageSize: 1 });
    expect(paged.body.students).toHaveLength(1);
  });

  it('hides medical information and documents from roles that may not see them', async () => {
    const { id } = (await create()).body.student;
    const bursar = await api().get(`/api/students/${id}`).set(as('bursar'));
    expect(bursar.body.student.medical).toBeNull();
    expect(bursar.body.student.documents).toBeNull();
    const teacher = await api().get(`/api/students/${id}`).set(as('teacher'));
    expect(teacher.body.student.medical.allergies).toBe('Peanuts');
    expect(teacher.body.student.documents).toBeNull();
  });

  it('lets teachers but not bursars change medical information', async () => {
    const { id } = (await create()).body.student;
    expect((await api().put(`/api/students/${id}/medical`).set(as('teacher')).send({ allergies: 'Bees' })).status).toBe(200);
    expect((await api().put(`/api/students/${id}/medical`).set(as('bursar')).send({ allergies: 'x' })).status).toBe(403);
    expect((await prisma.student.findUnique({ where: { id } })).allergies).toBe('Bees');
  });

  it('counts students for the dashboard', async () => {
    await create();
    const { id } = (await create({ firstName: 'Liam' })).body.student;
    await api().post(`/api/students/${id}/archive`).set(as('admin')).send({ status: 'withdrawn' });
    const res = await api().get('/api/students/stats').set(as('bursar'));
    expect(res.body.stats).toMatchObject({ total: 1, active: 1, withdrawn: 1 });
  });

  it("never shows one school's students to another school", async () => {
    const { id } = (await create()).body.student;
    expect((await api().get(`/api/students/${id}`).set(as('betaAdmin'))).status).toBe(404);
    expect((await api().get('/api/students').set(as('betaAdmin'))).body.total).toBe(0);
    expect((await api().post(`/api/students/${id}/archive`).set(as('betaAdmin')).send({ status: 'left' })).status).toBe(404);
  });

  it('keeps parents and students out of the module', async () => {
    expect((await api().get('/api/students').set(as('parent'))).status).toBe(403);
  });
});

describe('changing students', () => {
  it('records class transfers in the history and refuses the same class', async () => {
    const { id } = (await create()).body.student;
    const res = await api().post(`/api/students/${id}/transfer`).set(as('admin')).send({ academicYear: YEAR, levelId: form1, stream: 'B', reason: 'Parent request' });
    expect(res.status).toBe(200);
    expect(res.body.student.currentClass.name).toBe('Form 1B');
    expect(res.body.student.classHistory[0]).toMatchObject({ fromClass: 'Form 1A', toClass: 'Form 1B', reason: 'Parent request' });
    const same = await api().post(`/api/students/${id}/transfer`).set(as('admin')).send({ academicYear: YEAR, levelId: form1, stream: 'B' });
    expect(same.status).toBe(400);
  });

  it('archives and restores, and archived students leave the default list', async () => {
    const { id } = (await create()).body.student;
    const ar = await api().post(`/api/students/${id}/archive`).set(as('admin')).send({ status: 'transferred', reason: 'Moved town' });
    expect(ar.body.student).toMatchObject({ status: 'transferred', archiveReason: 'Moved town' });
    expect((await api().get('/api/students').set(as('admin'))).body.total).toBe(0);
    expect((await api().get('/api/students?archived=true').set(as('admin'))).body.total).toBe(1);
    expect((await api().post(`/api/students/${id}/transfer`).set(as('admin')).send({ academicYear: YEAR, levelId: form1 })).status).toBe(409);
    const rs = await api().post(`/api/students/${id}/restore`).set(as('admin'));
    expect(rs.body.student).toMatchObject({ status: 'active', archivedAt: null });
  });

  it('replaces guardians on update and keeps a guardian taken off (they are records of their own)', async () => {
    const { id } = (await create()).body.student;
    const p = (await api().get(`/api/students/${id}`).set(as('admin'))).body.student;
    const res = await api().put(`/api/students/${id}`).set(as('admin')).send({
      ...newStudent(),
      admissionNumber: p.admissionNumber,
      guardians: [{ ...p.guardians[0], phone: '0779999999' }],
    });
    expect(res.status).toBe(200);
    expect(res.body.student.guardians).toEqual([expect.objectContaining({ firstName: 'Rudo', phone: '0779999999' })]);
    expect(await prisma.guardian.count()).toBe(p.guardians.length);
    expect(await prisma.guardian.count({ where: { students: { none: {} } } })).toBe(p.guardians.length - 1);
  });
});

describe('photos and documents', () => {
  it('serves a photo only through its signed link', async () => {
    const { id } = (await create({ photo: PNG })).body.student;
    const p = (await api().get(`/api/students/${id}`).set(as('teacher'))).body.student;
    const ok = await api().get(`/api${p.photoUrl}`);
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toBe('image/png');
    expect(ok.headers['cache-control']).toContain('private');
    expect((await api().get(`/api/students/${id}/photo`)).status).toBe(404);
    expect((await api().get(`/api/students/${id}/photo?token=forged`)).status).toBe(404);

    // A token for one student's photo does not open another student's.
    const other = (await create({ firstName: 'Liam', photo: PNG })).body.student.id;
    const token = new URL(`http://x${p.photoUrl}`).searchParams.get('token');
    expect((await api().get(`/api/students/${other}/photo?token=${token}`)).status).toBe(404);
  });

  it('lets admins upload, open and delete documents, checking the file type', async () => {
    const { id } = (await create()).body.student;
    const up = await api().post(`/api/students/${id}/documents`).set(as('admin')).send({ type: 'birth_certificate', title: 'Birth certificate', fileName: 'bc.pdf', file: PDF });
    expect(up.status).toBe(201);
    const file = await api().get(`/api${up.body.document.url}`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');

    const fake = await api().post(`/api/students/${id}/documents`).set(as('admin')).send({ type: 'other', title: 'x', fileName: 'x.pdf', file: `data:application/pdf;base64,${Buffer.from('<html>').toString('base64')}` });
    expect(fake.status).toBe(400);
    expect((await api().post(`/api/students/${id}/documents`).set(as('teacher')).send({ type: 'other', title: 'x', fileName: 'x.pdf', file: PDF })).status).toBe(403);

    expect((await api().delete(`/api/students/${id}/documents/${up.body.document.id}`).set(as('admin'))).status).toBe(204);
    expect(await prisma.studentDocument.count()).toBe(0);
  });
});

describe('student sign-in accounts', () => {
  it('creates an account with a generated first password that must be changed', async () => {
    const id = (await create()).body.student.id;
    expect((await api().post(`/api/students/${id}/account`).set(as('teacher')).send({ email: 'tariro@student.test' })).status).toBe(403);
    const res = await api().post(`/api/students/${id}/account`).set(as('admin')).send({ email: 'tariro@student.test' });
    expect(res.status).toBe(201);
    const temp = res.body.temporaryPassword;
    expect(temp).toMatch(/^[A-Za-z0-9]{12}$/);
    expect(res.body.account).toMatchObject({ role: 'student', mustChangePassword: true });
    expect((await prisma.student.findUnique({ where: { id } })).userId).toBe(res.body.account.id);
    expect((await api().post(`/api/students/${id}/account`).set(as('admin')).send({ email: 'again@student.test' })).body.error.code).toBe('ACCOUNT_EXISTS');

    const login = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'tariro@student.test', password: temp });
    expect(login.body.user).toMatchObject({ role: 'student', mustChangePassword: true });
    const changed = await api().post('/api/auth/change-password').set(bearer(login.body.token)).send({ currentPassword: temp, newPassword: 'TariroOwn1' });
    expect(changed.status).toBe(200);

    // Admins see the account; teachers only whether it is on.
    expect((await api().get(`/api/students/${id}`).set(as('admin'))).body.student.account.email).toBe('tariro@student.test');
    expect((await api().get(`/api/students/${id}`).set(as('teacher'))).body.student.account).toEqual({ isActive: true });
  });

  it('resets to a generated password, switches off (signing out) and refuses archived students', async () => {
    const id = (await create()).body.student.id;
    const { temporaryPassword } = (await api().post(`/api/students/${id}/account`).set(as('admin')).send({ email: 'tariro@student.test' })).body;
    const token = (await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'tariro@student.test', password: temporaryPassword })).body.token;
    expect((await api().post(`/api/students/${id}/account/reset-password`).set(as('admin')).send({})).body.temporaryPassword).toMatch(/^[A-Za-z0-9]{12}$/);
    expect((await api().get('/api/auth/me').set(bearer(token))).status).toBe(401);
    expect((await api().patch(`/api/students/${id}/account`).set(as('admin')).send({ isActive: false })).body.account.isActive).toBe(false);

    const other = (await create({ firstName: 'Kuda', admissionNumber: undefined })).body.student.id;
    await api().post(`/api/students/${other}/archive`).set(as('admin')).send({ status: 'withdrawn', reason: 'Moved' });
    expect((await api().post(`/api/students/${other}/account`).set(as('admin')).send({ email: 'kuda@student.test' })).body.error.code).toBe('STUDENT_ARCHIVED');
  });
});
