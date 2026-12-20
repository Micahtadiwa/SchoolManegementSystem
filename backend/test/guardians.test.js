import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const YEAR = '2027';
const tokens = {};
let grade3;

beforeAll(async () => {
  await resetDb();
  const alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher', 'parent']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  grade3 = (await prisma.classLevel.findUnique({ where: { name: 'Grade 3' } })).id;
});
beforeEach(async () => {
  await prisma.activityLog.deleteMany({});
  await prisma.student.deleteMany({});
  await prisma.guardian.deleteMany({});
  await prisma.user.deleteMany({ where: { email: { endsWith: '@guardian.test' } } });
  await prisma.schoolClass.deleteMany({});
  await prisma.academicYear.deleteMany({});
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const guardianBody = (overrides = {}) => ({ title: 'Mrs', firstName: 'Grace', lastName: 'Moyo', phone: '0771000001', email: 'grace@guardian.test', nationalId: '63-111111A42', occupation: 'Nurse', createAccount: false, ...overrides });
const addGuardian = async (overrides, token = tokens.admin) => (await api().post('/api/guardians').set(bearer(token)).send(guardianBody(overrides))).body.guardian;
const addStudent = async (firstName, token = tokens.admin) => {
  const res = await api().post('/api/students').set(bearer(token)).send({
    firstName,
    lastName: 'Moyo',
    gender: 'female',
    dateOfBirth: '2018-03-02',
    admissionDate: '2027-01-10',
    placement: { academicYear: YEAR, levelId: grade3, stream: 'A' },
    guardians: [{ firstName: 'First', lastName: `Parent${firstName}`, relationship: 'Father', phone: '0772000002' }],
  });
  return res.body.student;
};
const primaries = async (studentId) => prisma.studentGuardian.count({ where: { studentId, isPrimary: true } });

describe('access', () => {
  it('lets bursars and teachers look up guardians but not change them', async () => {
    const g = await addGuardian();
    for (const role of ['bursar', 'teacher']) {
      expect((await api().get('/api/guardians').set(as(role))).status).toBe(200);
      const one = (await api().get(`/api/guardians/${g.id}`).set(as(role))).body.guardian;
      expect(one.canManage).toBe(false);
      expect((await api().put(`/api/guardians/${g.id}`).set(as(role)).send(guardianBody())).status).toBe(403);
      expect((await api().post(`/api/guardians/${g.id}/account`).set(as(role)).send({ email: 'x@guardian.test' })).status).toBe(403);
    }
  });

  it('keeps parents out of the module', async () => {
    expect((await api().get('/api/guardians').set(as('parent'))).status).toBe(403);
  });
});

describe('guardian records', () => {
  it('saves a guardian without an account and validates input', async () => {
    const bad = await api().post('/api/guardians').set(as('admin')).send({ firstName: '', lastName: 'M', phone: 'call me' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.fieldErrors).toMatchObject({ firstName: expect.any(Array), phone: expect.any(Array) });
    const g = await addGuardian();
    expect(g).toMatchObject({ firstName: 'Grace', account: null, children: [] });
  });

  it('refuses a national ID already used in the school, but not in another school', async () => {
    await addGuardian();
    const dup = await api().post('/api/guardians').set(as('admin')).send(guardianBody({ firstName: 'Other' }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.details.fields).toContain('nationalId');
    expect((await api().post('/api/guardians').set(as('betaAdmin')).send(guardianBody())).status).toBe(201);
  });

  it('searches by name, phone, email and national ID and filters by account', async () => {
    const g = await addGuardian();
    await addGuardian({ firstName: 'Tendai', lastName: 'Dube', phone: '0773000003', email: null, nationalId: null });
    for (const q of ['grace', '0771000001', 'grace@guardian', '111111a']) {
      expect((await api().get(`/api/guardians?q=${encodeURIComponent(q)}`).set(as('admin'))).body.total).toBe(1);
    }
    await api().post(`/api/guardians/${g.id}/account`).set(as('admin')).send({ email: 'grace@guardian.test' });
    expect((await api().get('/api/guardians?account=with').set(as('admin'))).body.guardians.map((x) => x.firstName)).toEqual(['Grace']);
    expect((await api().get('/api/guardians?account=without').set(as('admin'))).body.guardians.map((x) => x.firstName)).toEqual(['Tendai']);
    const stats = (await api().get('/api/guardians/stats').set(as('admin'))).body.stats;
    expect(stats).toMatchObject({ total: 2, withAccounts: 1, withoutAccounts: 1 });
  });

  it('deletes only a guardian with no children and no account', async () => {
    const g = await addGuardian();
    const s = await addStudent('Anna');
    await api().post(`/api/guardians/${g.id}/students`).set(as('admin')).send({ students: [{ studentId: s.id, relationship: 'Mother' }] });
    expect((await api().delete(`/api/guardians/${g.id}`).set(as('admin'))).status).toBe(409);
    const lone = await addGuardian({ nationalId: null, firstName: 'Lone' });
    expect((await api().delete(`/api/guardians/${lone.id}`).set(as('admin'))).status).toBe(204);
  });
});

describe('links to students', () => {
  it('links one guardian to several children with a relationship each', async () => {
    const g = await addGuardian();
    const [a, b] = [await addStudent('Anna'), await addStudent('Ben')];
    const res = await api().post(`/api/guardians/${g.id}/students`).set(as('admin')).send({
      students: [
        { studentId: a.id, relationship: 'Mother', isPrimary: true },
        { studentId: b.id, relationship: 'Aunt', isEmergencyContact: true },
      ],
    });
    expect(res.status).toBe(200);
    const children = Object.fromEntries(res.body.guardian.children.map((c) => [c.firstName, c]));
    expect(children.Anna).toMatchObject({ relationship: 'Mother', isPrimary: true, primaryContact: null });
    expect(children.Ben).toMatchObject({ relationship: 'Aunt', isPrimary: false, isEmergencyContact: true, primaryContact: { name: 'First ParentBen' } });
    expect(await primaries(a.id)).toBe(1);
    expect(await primaries(b.id)).toBe(1);
    expect((await api().post(`/api/guardians/${g.id}/students`).set(as('admin')).send({ students: [{ studentId: a.id, relationship: 'Mother' }] })).status).toBe(409);
  });

  it('keeps exactly one primary contact per student', async () => {
    const g = await addGuardian();
    const s = await addStudent('Anna');
    await api().post(`/api/guardians/${g.id}/students`).set(as('admin')).send({ students: [{ studentId: s.id, relationship: 'Mother' }] });
    expect((await api().patch(`/api/guardians/${g.id}/students/${s.id}`).set(as('admin')).send({ isPrimary: true })).status).toBe(200);
    expect(await primaries(s.id)).toBe(1);
    const off = await api().patch(`/api/guardians/${g.id}/students/${s.id}`).set(as('admin')).send({ isPrimary: false });
    expect(off.body.error.code).toBe('PRIMARY_REQUIRED');

    // Removing the primary contact hands it to the other guardian.
    const rm = await api().delete(`/api/guardians/${g.id}/students/${s.id}`).set(as('admin'));
    expect(rm.body.promoted).toMatchObject({ name: 'First ParentAnna' });
    expect(await primaries(s.id)).toBe(1);

    // The database itself refuses a second primary contact.
    const other = await addGuardian({ nationalId: null, firstName: 'Second' });
    await api().post(`/api/guardians/${other.id}/students`).set(as('admin')).send({ students: [{ studentId: s.id, relationship: 'Aunt' }] });
    await expect(prisma.studentGuardian.updateMany({ where: { studentId: s.id }, data: { isPrimary: true } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it("refuses to remove a student's last guardian", async () => {
    const s = await addStudent('Anna');
    const only = (await api().get(`/api/students/${s.id}`).set(as('admin'))).body.student.guardians[0];
    const res = await api().delete(`/api/guardians/${only.id}/students/${s.id}`).set(as('admin'));
    expect(res.body.error.code).toBe('LAST_GUARDIAN');
  });
});

describe('parent accounts', () => {
  it('creates a parent account with a temporary password that must be changed', async () => {
    const g = await addGuardian();
    const res = await api().post(`/api/guardians/${g.id}/account`).set(as('admin')).send({ email: 'grace@guardian.test' });
    expect(res.status).toBe(201);
    expect(res.body.account).toMatchObject({ role: 'parent', mustChangePassword: true });
    expect(res.body.account.passwordHash).toBeUndefined();
    const user = await prisma.user.findUnique({ where: { id: res.body.account.id } });
    expect(res.body.temporaryPassword).toMatch(/^[A-Za-z0-9]{12}$/);
    expect(user.passwordHash).not.toBe(res.body.temporaryPassword);
    expect((await prisma.guardian.findUnique({ where: { id: g.id } })).userId).toBe(user.id);

    const login = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'grace@guardian.test', password: res.body.temporaryPassword });
    expect(login.body.user).toMatchObject({ role: 'parent', mustChangePassword: true });
    expect((await api().post(`/api/guardians/${g.id}/account`).set(as('admin')).send({ email: 'again@guardian.test' })).body.error.code).toBe('ACCOUNT_EXISTS');
  });

  it('deactivates (signing out) and resets passwords', async () => {
    const g = await addGuardian();
    const { temporaryPassword } = (await api().post(`/api/guardians/${g.id}/account`).set(as('admin')).send({ email: 'grace@guardian.test' })).body;
    const token = (await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'grace@guardian.test', password: temporaryPassword })).body.token;
    expect((await api().patch(`/api/guardians/${g.id}/account`).set(as('admin')).send({ isActive: false })).body.account.isActive).toBe(false);
    expect((await api().get('/api/auth/me').set(bearer(token))).status).toBe(401);
    expect((await api().post(`/api/guardians/${g.id}/account/reset-password`).set(as('admin')).send({})).body.temporaryPassword).toMatch(/^[A-Za-z0-9]{12}$/);
  });
});

describe('staff who are also parents, and My Children', () => {
  it('offers to link an existing account with the same email, then shows the children', async () => {
    const admin = await prisma.user.findFirst({ where: { role: 'admin', school: { code: 'alpha' } } });
    const g = await addGuardian({ email: admin.email, nationalId: null });
    const s = await addStudent('Anna');
    await api().post(`/api/guardians/${g.id}/students`).set(as('admin')).send({ students: [{ studentId: s.id, relationship: 'Father', isPrimary: true }] });

    const clash = await api().post(`/api/guardians/${g.id}/account`).set(as('admin')).send({ email: admin.email });
    expect(clash.body.error).toMatchObject({ code: 'EMAIL_HAS_ACCOUNT', details: { account: { id: admin.id, role: 'admin' } } });
    expect((await api().post(`/api/guardians/${g.id}/account/link`).set(as('admin')).send({ userId: admin.id })).status).toBe(200);
    expect((await api().get('/api/auth/me').set(as('admin'))).body.user.isGuardian).toBe(true);
    expect((await api().post(`/api/guardians/${g.id}/account/reset-password`).set(as('admin')).send({})).body.error.code).toBe('NOT_A_PARENT_ACCOUNT');

    const mine = (await api().get('/api/my-children').set(as('admin'))).body;
    expect(mine.children).toEqual([expect.objectContaining({ name: 'Anna Moyo', myRelationship: 'Father', iAmPrimary: true })]);
    expect((await api().delete(`/api/guardians/${g.id}/account/link`).set(as('admin'))).body.guardian.account).toBeNull();
  });

  it('shows a parent only their own children and nothing to others', async () => {
    const g = await addGuardian();
    const [a] = [await addStudent('Anna'), await addStudent('Ben')];
    await api().post(`/api/guardians/${g.id}/students`).set(as('admin')).send({ students: [{ studentId: a.id, relationship: 'Mother' }] });
    const { temporaryPassword } = (await api().post(`/api/guardians/${g.id}/account`).set(as('admin')).send({ email: 'grace@guardian.test' })).body;
    const first = (await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'grace@guardian.test', password: temporaryPassword })).body.token;
    const token = (await api().post('/api/auth/change-password').set(bearer(first)).send({ currentPassword: temporaryPassword, newPassword: 'GraceOwnPass1' })).body.token;
    const res = await api().get('/api/my-children').set(bearer(token));
    expect(res.body.children.map((c) => c.firstName)).toEqual(['Anna']);
    expect((await api().get(`/api/students/${a.id}`).set(bearer(token))).status).toBe(403);
    expect((await api().get('/api/my-children').set(as('teacher'))).body).toEqual({ guardian: null, children: [] });
  });
});

describe('other schools', () => {
  it("can't see, change or link another school's guardians and students", async () => {
    const g = await addGuardian();
    const s = await addStudent('Anna');
    expect((await api().get(`/api/guardians/${g.id}`).set(as('betaAdmin'))).status).toBe(404);
    expect((await api().put(`/api/guardians/${g.id}`).set(as('betaAdmin')).send(guardianBody())).status).toBe(404);
    expect((await api().get('/api/guardians').set(as('betaAdmin'))).body.total).toBe(0);
    expect((await api().post(`/api/guardians/${g.id}/account`).set(as('betaAdmin')).send({ email: 'x@guardian.test' })).status).toBe(404);

    const betaGuardian = await addGuardian({ nationalId: null }, tokens.betaAdmin);
    const cross = await api().post(`/api/guardians/${betaGuardian.id}/students`).set(as('betaAdmin')).send({ students: [{ studentId: s.id, relationship: 'Mother' }] });
    expect(cross.status).toBe(400);
    expect(await prisma.studentGuardian.count({ where: { guardianId: betaGuardian.id } })).toBe(0);
  });
});
