// Automatic sign-in accounts made when an admin registers staff, students and guardians.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const D = 'auto.test';
const GENERATED = /^[A-Za-z0-9]{12}$/;
const tokens = {};
let alpha;
let form1;

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  await createSchool('beta');
  await createUsers(alpha);
  tokens.admin = await loginAs('admin');
  form1 = (await prisma.classLevel.findUnique({ where: { name: 'Form 1' } })).id;
});
beforeEach(async () => {
  await prisma.schoolSettings.upsert({ where: { schoolId: alpha.id }, create: { schoolId: alpha.id, registration: { academicYear: '2027' } }, update: { registration: { academicYear: '2027' } } });
  await prisma.classTransfer.deleteMany({});
  await prisma.enrollment.deleteMany({});
  await prisma.studentGuardian.deleteMany({});
  await prisma.student.deleteMany({});
  await prisma.guardian.deleteMany({});
  await prisma.staffHistory.deleteMany({});
  await prisma.staff.deleteMany({});
  await prisma.activityLog.deleteMany({});
  await prisma.user.deleteMany({ where: { email: { endsWith: `@${D}` } } });
});
afterAll(() => prisma.$disconnect());

const admin = () => bearer(tokens.admin);
const login = (username, password, schoolCode = 'alpha') => api().post('/api/auth/login').send({ schoolCode, username, password });
const staffBody = (o = {}) => ({ firstName: 'Ruth', lastName: 'Ncube', gender: 'female', phone: '0771000001', staffType: 'teaching', jobTitle: 'Teacher', employmentDate: '2027-01-09', ...o });
const studentBody = (o = {}) => ({
  firstName: 'Tariro', lastName: 'Moyo', gender: 'female', dateOfBirth: '2014-03-01', admissionDate: '2027-01-10',
  placement: { academicYear: '2027', levelId: form1, stream: 'A' },
  accountEmail: `tariro@${D}`,
  guardians: [
    { firstName: 'Rudo', lastName: 'Moyo', relationship: 'Mother', phone: '0771000010', email: `rudo@${D}`, isPrimary: true },
    { firstName: 'Tendai', lastName: 'Moyo', relationship: 'Father', phone: '0771000011' },
  ],
  ...o,
});

describe('staff registration', () => {
  it('creates a linked Teacher account with a generated password that must be changed', async () => {
    const res = await api().post('/api/staff').set(admin()).send(staffBody({ email: `ruth@${D}` }));
    expect(res.status).toBe(201);
    const [acc] = res.body.staff.accounts;
    expect(acc).toMatchObject({ status: 'created', role: 'teacher', email: `ruth@${D}` });
    expect(acc.temporaryPassword).toMatch(GENERATED);
    expect(res.body.staff.schoolCode).toBe('ALPHA');
    const staff = await prisma.staff.findFirst({ where: { id: res.body.staff.id }, include: { user: true } });
    expect(staff.userId).toBe(acc.userId);
    expect(staff.user).toMatchObject({ role: 'teacher', isActive: true, mustChangePassword: true });
    expect(await prisma.activityLog.count({ where: { action: 'user.created', entityId: acc.userId } })).toBe(1);

    const signIn = await login(`ruth@${D}`, acc.temporaryPassword);
    expect(signIn.body.user.mustChangePassword).toBe(true);
    expect((await api().get('/api/dashboard').set(bearer(signIn.body.token))).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const changed = await api().post('/api/auth/change-password').set(bearer(signIn.body.token)).send({ currentPassword: acc.temporaryPassword, newPassword: 'RuthOwnPass1' });
    expect(changed.status).toBe(200);
    const teacher = bearer((await login(`ruth@${D}`, 'RuthOwnPass1')).body.token);
    expect((await api().get('/api/dashboard').set(teacher)).status).toBe(200);
    expect((await api().get('/api/user-accounts').set(teacher)).status).toBe(403);
    expect((await api().get('/api/staff').set(teacher)).status).toBe(403);
  });

  it('follows system access, never invents an email and refuses a taken one', async () => {
    const bursar = await api().post('/api/staff').set(admin()).send(staffBody({ staffType: 'non_teaching', jobTitle: 'Accounts', email: `ben@${D}`, systemAccess: 'bursar' }));
    expect(bursar.body.staff.accounts[0]).toMatchObject({ status: 'created', role: 'bursar' });
    const support = await api().post('/api/staff').set(admin()).send(staffBody({ staffType: 'non_teaching', jobTitle: 'Groundsman', email: `sam@${D}`, phone: '0771000002' }));
    expect(support.body.staff.accounts[0].status).toBe('not_requested');
    const noEmail = await api().post('/api/staff').set(admin()).send(staffBody({ phone: '0771000003' }));
    expect(noEmail.body.staff.accounts[0].status).toBe('missing_email');
    expect((await prisma.staff.findFirst({ where: { id: noEmail.body.staff.id } })).userId).toBeNull();

    const before = await prisma.staff.count();
    const dup = await api().post('/api/staff').set(admin()).send(staffBody({ email: `ben@${D}`, phone: '0771000004' }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_HAS_ACCOUNT');
    expect(await prisma.staff.count()).toBe(before);
  });

  it('uses the surname only when the school chooses it, still temporary', async () => {
    await prisma.schoolSettings.update({ where: { schoolId: alpha.id }, data: { registration: { academicYear: '2027', initialPassword: 'surname' } } });
    const res = await api().post('/api/staff').set(admin()).send(staffBody({ email: `ruth@${D}` }));
    expect(res.body.staff.accounts[0].temporaryPassword).toBe('ncube');
    expect((await prisma.user.findFirst({ where: { email: `ruth@${D}` } })).mustChangePassword).toBe(true);
  });
});

describe('student registration', () => {
  it('creates the student and parent accounts with the records, in one go', async () => {
    const res = await api().post('/api/students').set(admin()).send(studentBody());
    expect(res.status).toBe(201);
    const by = Object.fromEntries(res.body.student.accounts.map((a) => [a.name.split(' ')[0], a]));
    expect(by.Tariro).toMatchObject({ status: 'created', role: 'student' });
    expect(by.Rudo).toMatchObject({ status: 'created', role: 'parent' });
    expect(by.Tendai.status).toBe('missing_email');
    const student = await prisma.student.findFirst({ where: { id: res.body.student.id } });
    expect(student.userId).toBe(by.Tariro.userId);
    expect((await prisma.guardian.findFirst({ where: { firstName: 'Rudo' } })).userId).toBe(by.Rudo.userId);

    // The parent sees only their own child.
    const other = await api().post('/api/students').set(admin()).send(studentBody({ firstName: 'Kuda', accountEmail: null, guardians: [{ firstName: 'Olga', lastName: 'Dube', relationship: 'Mother', phone: '0771000020', createAccount: false }] }));
    expect(other.body.student.accounts.find((a) => a.person === 'guardian').status).toBe('not_requested');
    const first = await login(`rudo@${D}`, by.Rudo.temporaryPassword);
    await api().post('/api/auth/change-password').set(bearer(first.body.token)).send({ currentPassword: by.Rudo.temporaryPassword, newPassword: 'RudoOwnPass1' });
    const parent = bearer((await login(`rudo@${D}`, 'RudoOwnPass1')).body.token);
    const kids = await api().get('/api/my-children').set(parent);
    expect(kids.body.children.map((c) => c.id)).toEqual([res.body.student.id]);
    expect((await api().get(`/api/attendance/students/${other.body.student.id}`).set(parent)).status).toBe(404);
  });

  it('links a guardian to their existing staff account instead of making a second one', async () => {
    const staff = await api().post('/api/staff').set(admin()).send(staffBody({ email: `ruth@${D}` }));
    const res = await api().post('/api/students').set(admin()).send(studentBody({ accountEmail: null, guardians: [{ firstName: 'Ruth', lastName: 'Ncube', relationship: 'Aunt', phone: '0771000030', email: `ruth@${D}` }] }));
    const g = res.body.student.accounts.find((a) => a.person === 'guardian');
    expect(g).toMatchObject({ status: 'linked', role: 'teacher', temporaryPassword: null });
    expect(g.userId).toBe(staff.body.staff.accounts[0].userId);
    expect(await prisma.user.count({ where: { email: `ruth@${D}` } })).toBe(1);
  });

  it('saves nothing when the login email is taken', async () => {
    await api().post('/api/students').set(admin()).send(studentBody());
    const [students, users] = [await prisma.student.count(), await prisma.user.count()];
    const res = await api().post('/api/students').set(admin()).send(studentBody({ firstName: 'Kuda', accountEmail: `rudo@${D}`, guardians: [{ firstName: 'Zoe', lastName: 'Moyo', relationship: 'Mother', phone: '0771000040', email: `zoe@${D}` }] }));
    expect(res.status).toBe(409);
    expect(await prisma.student.count()).toBe(students);
    expect(await prisma.user.count()).toBe(users);
  });
});

describe('guardian page and sign-in', () => {
  it('adds a parent account with a new guardian; inactive accounts and other schools are refused', async () => {
    const res = await api().post('/api/guardians').set(admin()).send({ firstName: 'Grace', lastName: 'Moyo', phone: '0771000050', email: `grace@${D}` });
    expect(res.status).toBe(201);
    const [acc] = res.body.accounts;
    expect(acc).toMatchObject({ status: 'created', role: 'parent' });
    expect((await login(`grace@${D}`, acc.temporaryPassword, 'beta')).body.error.code).toBe('INVALID_CREDENTIALS');
    expect((await login(`grace@${D}`, acc.temporaryPassword, 'nope')).body.error.code).toBe('INVALID_SCHOOL_CODE');

    await api().post(`/api/user-accounts/${acc.userId}/status`).set(admin()).send({ isActive: false });
    const off = await login(`grace@${D}`, acc.temporaryPassword);
    expect(off.status).toBe(403);
    expect(off.body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(await prisma.guardian.count({ where: { id: res.body.guardian.id } })).toBe(1);
  });
});
