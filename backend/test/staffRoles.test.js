// Staff positions as sign-in roles: principal, deputy principal, clerk, head of department.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALL_ROLES } from '@smc/shared';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const tokens = {};
let alpha;
let users;
let n = 0;

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  users = await createUsers(alpha, ALL_ROLES);
  for (const role of ALL_ROLES) tokens[role] = await loginAs(role);
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const get = (path, role) => api().get(`/api${path}`).set(as(role));
const staffBody = (o = {}) => ({ firstName: 'Ann', lastName: 'Dube', gender: 'female', phone: `07710000${String(n++).padStart(2, '0')}`, staffType: 'non_teaching', jobTitle: 'Office', employmentDate: '2027-01-09', ...o });

describe('who the API says they are', () => {
  it('returns the base role and the account role', async () => {
    const me = await get('/auth/me', 'clerk');
    expect(me.body.user).toMatchObject({ role: 'admin', accountRole: 'clerk' });
    expect((await get('/auth/me', 'hod')).body.user).toMatchObject({ role: 'teacher', accountRole: 'hod' });
  });
});

describe('module limits', () => {
  it('principal: everything', async () => {
    for (const p of ['/user-accounts', '/password-resets/history', '/fees/options', '/staff', '/school-account']) expect((await get(p, 'principal')).status).toBe(200);
  });

  it('deputy principal: operations, no money, settings or accounts', async () => {
    for (const p of ['/staff', '/students', '/results/options', '/exams', '/settings']) expect((await get(p, 'deputy_principal')).status).toBe(200);
    for (const p of ['/fees/options', '/user-accounts', '/password-resets/history', '/school-account']) expect((await get(p, 'deputy_principal')).status).toBe(403);
    expect((await api().put('/api/settings').set(as('deputy_principal')).send({ name: 'X', currency: 'USD' })).status).toBe(403);
  });

  it('clerk: student records; classes and attendance read-only', async () => {
    for (const p of ['/students', '/guardians', '/academics/options', '/attendance/options']) expect((await get(p, 'clerk')).status).toBe(200);
    for (const p of ['/staff', '/fees/options', '/exams', '/results/options', '/timetable/options']) expect((await get(p, 'clerk')).status).toBe(403);
    expect((await api().post('/api/academics/years').set(as('clerk')).send({ name: '2099', startDate: '2099-01-10', endDate: '2099-12-01' })).status).toBe(403);
    expect((await get('/attendance/options', 'clerk')).body.canManage).toBe(false);
    const dash = (await get('/dashboard', 'clerk')).body;
    expect(dash.fees).toBeUndefined();
    expect(dash.activities).toBeUndefined();
    expect(dash.stats.teachingStaff).toBeUndefined();
  });

  it('head of department: a teacher, no staff records or fees', async () => {
    expect((await get('/staff', 'hod')).status).toBe(403);
    expect((await get('/fees/options', 'hod')).status).toBe(403);
  });
});

describe('senior roles', () => {
  it('only administrators and principals give or change senior accounts', async () => {
    expect((await api().post('/api/staff').set(as('deputy_principal')).send(staffBody({ email: 'p1@roles.test', systemAccess: 'principal' }))).status).toBe(403);
    expect((await api().post('/api/staff').set(as('deputy_principal')).send(staffBody({ email: 'p2@roles.test', systemAccess: 'admin' }))).status).toBe(403);
    const clerk = await api().post('/api/staff').set(as('deputy_principal')).send(staffBody({ email: 'c1@roles.test', systemAccess: 'clerk' }));
    expect(clerk.body.staff.accounts[0].role).toBe('clerk');
    expect((await api().patch(`/api/staff/${clerk.body.staff.id}/account`).set(as('deputy_principal')).send({ role: 'admin' })).status).toBe(403);
    const principal = await api().post('/api/staff').set(as('principal')).send(staffBody({ email: 'p3@roles.test', systemAccess: 'principal' }));
    expect(principal.body.staff.accounts[0].role).toBe('principal');
    expect((await api().post(`/api/staff/${principal.body.staff.id}/account/reset-password`).set(as('deputy_principal')).send({})).status).toBe(403);
  });

  it('creates an account switched off when asked', async () => {
    const res = await api().post('/api/staff').set(as('admin')).send(staffBody({ email: 'off@roles.test', systemAccess: 'clerk', accountActive: false }));
    const acc = res.body.staff.accounts[0];
    expect((await prisma.user.findUnique({ where: { id: acc.userId } })).isActive).toBe(false);
    expect((await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'off@roles.test', password: acc.temporaryPassword })).body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('a principal counts as the administrator the school must keep', async () => {
    await prisma.user.updateMany({ where: { schoolId: alpha.id, role: 'admin' }, data: { isActive: false } });
    const res = await api().post(`/api/user-accounts/${users.principal.id}/status`).set(as('principal')).send({ isActive: false });
    expect(res.body.error.code).toBe('CANNOT_DEACTIVATE_SELF');
    await prisma.user.updateMany({ where: { schoolId: alpha.id, role: 'admin' }, data: { isActive: true } });
  });
});
