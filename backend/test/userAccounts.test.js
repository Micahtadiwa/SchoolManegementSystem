import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PASSWORD, api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const tokens = {};
let alphaUsers;
let betaUsers;

beforeAll(async () => {
  await resetDb();
  const alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  alphaUsers = await createUsers(alpha);
  betaUsers = await createUsers(beta);
  for (const role of ['admin', 'teacher']) tokens[role] = await loginAs(role);
});
beforeEach(async () => {
  await prisma.accountStatusChange.deleteMany({});
  await prisma.activityLog.deleteMany({});
  await prisma.user.updateMany({ data: { isActive: true } });
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const setStatus = (id, body) => api().post(`/api/user-accounts/${id}/status`).set(as('admin')).send(body);

describe('access', () => {
  it('is for administrators only', async () => {
    expect((await api().get('/api/user-accounts')).status).toBe(401);
    expect((await api().get('/api/user-accounts').set(as('teacher'))).status).toBe(403);
    expect((await api().post(`/api/user-accounts/${alphaUsers.parent.id}/status`).set(as('teacher')).send({ isActive: false })).status).toBe(403);
  });

  it('sees only its own school', async () => {
    const res = await api().get('/api/user-accounts').set(as('admin'));
    expect(res.body.accounts.every((a) => Object.values(alphaUsers).some((u) => u.id === a.id))).toBe(true);
    expect((await api().get(`/api/user-accounts/${betaUsers.teacher.id}`).set(as('admin'))).status).toBe(404);
    expect((await setStatus(betaUsers.teacher.id, { isActive: false })).status).toBe(404);
  });
});

describe('listing', () => {
  it('returns real figures and filters by tab, type and search', async () => {
    const res = await api().get('/api/user-accounts').set(as('admin'));
    const never = await prisma.user.count({ where: { schoolId: alphaUsers.admin.schoolId, lastLoginAt: null } });
    expect(res.body.stats).toEqual({ total: 5, active: 5, inactive: 0, neverLoggedIn: never });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion/);
    expect((await api().get('/api/user-accounts?role=bursar').set(as('admin'))).body.accounts.map((a) => a.username)).toEqual(['bursar']);
    expect((await api().get('/api/user-accounts?q=student').set(as('admin'))).body.total).toBe(1);
    expect((await api().get('/api/user-accounts?tab=never').set(as('admin'))).body.accounts.every((a) => a.lastLoginAt === null)).toBe(true);
  });

  it('keeps status and sign-in activity apart', async () => {
    await prisma.user.update({ where: { id: alphaUsers.parent.id }, data: { lastLoginAt: new Date('2020-01-01') } });
    const active = await api().get('/api/user-accounts?tab=active').set(as('admin'));
    expect(active.body.accounts.some((a) => a.id === alphaUsers.parent.id)).toBe(true);
  });
});

describe('activation and deactivation', () => {
  it('deactivates (signing out, recording who), then activates with the same password', async () => {
    const session = await loginAs('bursar');
    const off = await setStatus(alphaUsers.bursar.id, { isActive: false, reason: 'Left the post' });
    expect(off.status).toBe(200);
    expect(off.body.account).toMatchObject({ isActive: false, lastStatusChange: { isActive: false, by: 'admin User', source: 'user_accounts' } });
    expect((await api().get('/api/auth/me').set(bearer(session))).status).toBe(401);
    expect((await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'bursar', password: PASSWORD })).status).not.toBe(200);
    expect((await setStatus(alphaUsers.bursar.id, { isActive: false })).body.error.code).toBe('STATUS_UNCHANGED');

    const on = await setStatus(alphaUsers.bursar.id, { isActive: true });
    expect(on.body.account.isActive).toBe(true);
    expect((await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'bursar', password: PASSWORD })).status).toBe(200);
    expect(on.body.activity.map((a) => a.type)).toEqual(['activated', 'deactivated', 'created']);
    expect(await prisma.activityLog.count({ where: { action: { in: ['user.activated', 'user.deactivated'] } } })).toBe(2);
  });

  it('refuses the admin’s own account and keeps an active administrator', async () => {
    expect((await setStatus(alphaUsers.admin.id, { isActive: false })).body.error.code).toBe('CANNOT_DEACTIVATE_SELF');
    expect(await prisma.user.count({ where: { role: 'admin', isActive: true, schoolId: alphaUsers.admin.schoolId } })).toBe(1);
  });
});
