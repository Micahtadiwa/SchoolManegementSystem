import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { ALL_ROLES, canAccess, getModulesForRole, MODULES } from '@smc/shared';
import { requireRole } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { api, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

/** A tiny app that fakes req.user so requireRole can be tested on its own. */
function appWithUser(user, ...roles) {
  const app = express();
  app.use((req, _res, next) => {
    req.user = user;
    next();
  });
  app.get('/guarded', requireRole(...roles), (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  return app;
}

describe('requireRole middleware', () => {
  it('lets an allowed role through', async () => {
    const res = await request(appWithUser({ role: 'bursar' }, 'admin', 'bursar')).get('/guarded');
    expect(res.status).toBe(200);
  });

  it('blocks other roles with 403', async () => {
    const res = await request(appWithUser({ role: 'teacher' }, 'admin', 'bursar')).get('/guarded');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 401 when there is no user', async () => {
    const res = await request(appWithUser(undefined, 'admin')).get('/guarded');
    expect(res.status).toBe(401);
  });

  it('accepts an array of roles', async () => {
    const res = await request(appWithUser({ role: 'parent' }, ['parent', 'student'])).get('/guarded');
    expect(res.status).toBe(200);
  });

  it('throws at startup for an unknown role name', () => {
    expect(() => requireRole('principal')).toThrow(/unknown role/); // positions are checked as their base role
  });
});

describe('role checks on real endpoints', () => {
  const tokens = {};

  beforeAll(async () => {
    await resetDb();
    await createUsers(await createSchool('alpha'), ALL_ROLES);
    for (const role of ALL_ROLES) tokens[role] = await loginAs(role);
  });
  afterAll(() => prisma.$disconnect());

  it.each(ALL_ROLES)('%s gets the expected result on admin-only PUT /api/settings', async (role) => {
    const res = await api()
      .put('/api/settings')
      .set('Authorization', `Bearer ${tokens[role]}`)
      .send({ name: 'Role Test School', currency: 'USD' });
    // Administrators and principals change settings; a deputy principal or clerk works as admin but not here.
    expect(res.status).toBe(['admin', 'principal'].includes(role) ? 200 : 403);
  });

  it('uses the current role from the database, not the one in the token', async () => {
    await prisma.user.updateMany({ where: { email: 'admin@test.local' }, data: { role: 'teacher' } });
    const res = await api()
      .put('/api/settings')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Demoted', currency: 'USD' });
    expect(res.status).toBe(403);
  });
});

describe('shared module list', () => {
  it('has unique keys and paths', () => {
    expect(new Set(MODULES.map((m) => m.key)).size).toBe(MODULES.length);
    expect(new Set(MODULES.map((m) => m.path)).size).toBe(MODULES.length);
  });

  it('only uses known roles', () => {
    for (const m of MODULES) for (const r of m.roles) expect(ALL_ROLES).toContain(r);
  });

  it('gives every role the dashboard', () => {
    for (const role of ALL_ROLES) expect(canAccess(role, 'dashboard')).toBe(true);
  });

  it('shows School Settings to admins only', () => {
    expect(canAccess('admin', 'settings')).toBe(true);
    for (const role of ['bursar', 'teacher', 'parent', 'student']) expect(canAccess(role, 'settings')).toBe(false);
  });

  it('filters modules by role', () => {
    const keys = getModulesForRole('bursar').map((m) => m.key);
    expect(keys).toContain('fees');
    expect(keys).toContain('financial-reports');
    expect(keys).not.toContain('staff');
  });
});
