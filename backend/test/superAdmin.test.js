// The super admin's private dashboard API (/api/superadmin): only an active
// super_admin gets in; everyone else gets the same 404 as an unknown route.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PASSWORD, api, bearer, createPlatformAdmin, createSchool, createUsers, loginAs, platformLogin, prisma, resetDb,
} from './helpers.js';

const notFound = (path) => ({ error: { code: 'NOT_FOUND', message: `No route for GET /api${path}` } });
const superLogin = (email, password = PASSWORD) => api().post('/api/superadmin/auth/login').send({ email, password });

let superToken;

beforeAll(async () => {
  await resetDb();
  const school = await createSchool('alpha');
  await createUsers(school);
  await createPlatformAdmin({ email: 'owner@platform.test', role: 'super_admin' });
  await createPlatformAdmin({ email: 'staff@platform.test', role: 'admin' });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('super admin dashboard API', () => {
  it('a super admin can sign in and load the overview', async () => {
    const login = await superLogin('owner@platform.test');
    expect(login.status).toBe(200);
    superToken = login.body.token;

    const res = await api().get('/api/superadmin/overview').set(bearer(superToken));
    expect(res.status).toBe(200);
    expect(res.body.schools.total).toBe(1);
    expect(res.body.trend).toHaveLength(6);
    // Parents are not billable.
    expect(res.body.users.freeParents).toBeGreaterThanOrEqual(1);
    expect(res.body.users.billable).toBe(
      Object.entries(res.body.users.byRole).filter(([r]) => r !== 'parent').reduce((n, [, c]) => n + c, 0),
    );
    expect(res.body.admins.map((a) => a.email)).toContain('staff@platform.test');
  });

  it('a platform admin who is not super_admin cannot sign in, and gets the generic error', async () => {
    const res = await superLogin('staff@platform.test');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('answers 404, exactly like an unknown route, to everyone but a super admin', async () => {
    const staffToken = await platformLogin('staff@platform.test');
    const schoolAdminToken = await loginAs('admin');
    for (const headers of [{}, bearer('not-a-token'), bearer(staffToken), bearer(schoolAdminToken)]) {
      const res = await api().get('/api/superadmin/overview').set(headers);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(notFound('/superadmin/overview'));
    }
    const other = await api().get('/api/superadmin/anything').set(bearer(superToken));
    expect(other.status).toBe(404);
  });

  it('a deactivated super admin loses access at once', async () => {
    await prisma.platformAdmin.update({ where: { email: 'owner@platform.test' }, data: { isActive: false } });
    const res = await api().get('/api/superadmin/overview').set(bearer(superToken));
    expect(res.status).toBe(404);
    await prisma.platformAdmin.update({ where: { email: 'owner@platform.test' }, data: { isActive: true } });
  });

  it('locks sign-in for that email after 5 failed attempts', async () => {
    for (let i = 0; i < 5; i += 1) expect((await superLogin('owner@platform.test', 'Wrong-pass-1')).status).toBe(401);
    const locked = await superLogin('owner@platform.test');
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
  });
});
