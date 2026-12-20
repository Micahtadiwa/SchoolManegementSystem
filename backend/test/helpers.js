import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { hashPassword } from '../src/lib/auth.js';
import { BASE_ROLES } from '@smc/shared';

export const app = createApp();
export const api = () => request(app);
export const PASSWORD = 'Password123!';

/** Empties every table except migrations and the global ClassLevel reference data. */
export async function resetDb() {
  const rows = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename NOT IN ('_prisma_migrations', 'ClassLevel')`;
  if (rows.length) {
    await prisma.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  }
}

/** Creates an approved, active school (with settings). */
export function createSchool(code = 'alpha', overrides = {}) {
  return prisma.school.create({
    data: {
      code,
      name: `${code[0].toUpperCase()}${code.slice(1)} School`,
      type: 'private',
      status: 'active',
      approvalStatus: 'approved',
      approvedAt: new Date(),
      ...overrides,
      settings: { create: {} },
    },
  });
}

/** Creates one active user per role in the school. Returns { admin: user, bursar: user, ... }. */
/** One user per role (username = role). Default: the five base roles; pass more (principal, clerk…) when a test needs them. */
export async function createUsers(school, roles = BASE_ROLES) {
  const passwordHash = await hashPassword(PASSWORD);
  const users = {};
  for (const role of roles) {
    users[role] = await prisma.user.create({
      data: { schoolId: school.id, username: role, email: `${role}@test.local`, firstName: role, lastName: 'User', role, passwordHash },
    });
  }
  return users;
}

export async function loginAs(role, schoolCode = 'alpha') {
  const res = await api().post('/api/auth/login').send({ schoolCode, username: role, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login as ${role}@${schoolCode} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token;
}

export async function createPlatformAdmin({ email = 'owner@platform.test', role = 'super_admin' } = {}) {
  return prisma.platformAdmin.create({
    data: { email, role, firstName: 'Plat', lastName: 'Form', passwordHash: await hashPassword(PASSWORD) },
  });
}

export async function platformLogin(email = 'owner@platform.test') {
  const res = await api().post('/api/platform/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`platform login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token;
}

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

export { prisma };
