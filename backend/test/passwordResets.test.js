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
  for (const role of ['admin', 'teacher', 'bursar']) tokens[role] = await loginAs(role);
});
beforeEach(async () => {
  await prisma.passwordReset.deleteMany({});
  await prisma.activityLog.deleteMany({});
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const reset = (id, body, role = 'admin') => api().post(`/api/password-resets/users/${id}/reset`).set(as(role)).send(body);
const login = (username, password) => api().post('/api/auth/login').send({ schoolCode: 'alpha', username, password });

describe('access', () => {
  it('is for administrators only', async () => {
    expect((await api().get('/api/password-resets/history')).status).toBe(401);
    expect((await api().get('/api/password-resets/users?q=user').set(as('teacher'))).status).toBe(403);
    expect((await api().get('/api/password-resets/history').set(as('bursar'))).status).toBe(403);
  });

  it('refuses the admin’s own account and other schools’ users', async () => {
    expect((await reset(alphaUsers.admin.id, { mode: 'generate' })).body.error.code).toBe('USE_CHANGE_PASSWORD');
    expect((await reset(betaUsers.teacher.id, { mode: 'generate' })).status).toBe(404);
    expect((await api().get(`/api/password-resets/users/${betaUsers.teacher.id}`).set(as('admin'))).status).toBe(404);
  });
});

describe('search', () => {
  it('finds users of this school by name, username or email, with a category filter', async () => {
    const res = await api().get('/api/password-resets/users?q=teacher').set(as('admin'));
    expect(res.status).toBe(200);
    expect(res.body.users.map((u) => u.id)).toEqual([alphaUsers.teacher.id]);
    expect(res.body.users[0]).toMatchObject({ username: 'teacher', role: 'teacher', roleLabel: 'Teacher', isActive: true });
    expect(res.body.users[0].passwordHash).toBeUndefined();
    const all = await api().get('/api/password-resets/users?q=user&role=student').set(as('admin'));
    expect(all.body.users.map((u) => u.role)).toEqual(['student']);
    expect((await api().get('/api/password-resets/users?q=a').set(as('admin'))).status).toBe(400);
  });
});

describe('resetting', () => {
  it('generates a random temporary password, signs the user out and forces a change at sign-in', async () => {
    const before = await loginAs('teacher');
    const res = await reset(alphaUsers.teacher.id, { mode: 'generate' });
    expect(res.status).toBe(200);
    const temp = res.body.temporaryPassword;
    expect(temp).toHaveLength(12);
    expect(temp.toLowerCase()).not.toContain('user');
    expect((await api().get('/api/auth/me').set(bearer(before))).status).toBe(401);
    expect((await login('teacher', PASSWORD)).status).toBe(401);

    const signIn = await login('teacher', temp);
    expect(signIn.body.user.mustChangePassword).toBe(true);
    expect((await api().get('/api/dashboard').set(bearer(signIn.body.token))).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const changed = await api().post('/api/auth/change-password').set(bearer(signIn.body.token)).send({ currentPassword: temp, newPassword: 'TeacherOwn1' });
    expect(changed.status).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: alphaUsers.teacher.id } })).mustChangePassword).toBe(false);
    expect((await prisma.passwordReset.findFirst({ where: { userId: alphaUsers.teacher.id } })).completedAt).not.toBeNull();
  });

  it('sets a typed password only when confirmed, and never sends it back', async () => {
    const bad = await reset(alphaUsers.bursar.id, { mode: 'set', password: 'Bursar!234', confirmPassword: 'Bursar!235' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.fieldErrors.confirmPassword).toBeTruthy();
    expect((await reset(alphaUsers.bursar.id, { mode: 'set', password: 'short', confirmPassword: 'short' })).status).toBe(400);
    const ok = await reset(alphaUsers.bursar.id, { mode: 'set', password: 'Bursar!234', confirmPassword: 'Bursar!234' });
    expect(ok.status).toBe(200);
    expect(ok.body.temporaryPassword).toBeNull();
    expect((await login('bursar', 'Bursar!234')).body.user.mustChangePassword).toBe(true);
  });
});

describe('history', () => {
  it('records who, by whom and the status, without any password', async () => {
    const first = await reset(alphaUsers.parent.id, { mode: 'generate' });
    await reset(alphaUsers.parent.id, { mode: 'set', password: 'Parent!234', confirmPassword: 'Parent!234' });
    const res = await api().get('/api/password-resets/history').set(as('admin'));
    expect(res.status).toBe(200);
    expect(res.body.resets.map((r) => [r.method, r.status])).toEqual([['typed', 'pending'], ['generated', 'superseded']]);
    expect(res.body.resets[0]).toMatchObject({ role: 'parent', roleLabel: 'Parent', resetBy: 'admin User', source: 'password_resets' });
    expect(res.body.totals).toEqual({ pending: 1, completed: 0 });
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('Parent!234');
    expect(text).not.toContain(first.body.temporaryPassword);
    const logs = await prisma.activityLog.findMany({ where: { action: 'user.password_reset' } });
    expect(logs).toHaveLength(2);
    expect(logs.some((l) => l.summary.includes('Parent!234') || l.summary.includes(first.body.temporaryPassword))).toBe(false);
    expect((await api().get('/api/password-resets/history?status=superseded').set(as('admin'))).body.resets).toHaveLength(1);
  });
});
