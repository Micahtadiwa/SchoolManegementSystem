import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PASSWORD, api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

let school;
beforeEach(async () => {
  await resetDb();
  school = await createSchool('alpha');
  await createUsers(school);
});
afterAll(() => prisma.$disconnect());

describe('GET /api/health', () => {
  it('reports ok', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
  });
});

describe('POST /api/auth/login', () => {
  it('signs in with a username and returns a token and the user, without the password hash', async () => {
    const res = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'admin', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user).toMatchObject({ username: 'admin', email: 'admin@test.local', role: 'admin' });
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('also accepts an email address in the username field', async () => {
    const res = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'admin@test.local', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('admin');
  });

  it('ignores case and surrounding spaces', async () => {
    const byName = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: '  ADMIN ', password: PASSWORD });
    expect(byName.status).toBe(200);
    const byEmail = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: ' Admin@Test.Local ', password: PASSWORD });
    expect(byEmail.status).toBe(200);
  });

  it('lets a user without a username sign in by email', async () => {
    await prisma.user.updateMany({ where: { email: 'bursar@test.local' }, data: { username: null } });
    const res = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'bursar@test.local', password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('rejects a wrong password', async () => {
    const res = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'admin', password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it.each(['nobody', 'nobody@test.local'])('gives the same error for an unknown user: %s', async (username) => {
    const res = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username, password: PASSWORD });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects a deactivated user, saying so only when the password is right', async () => {
    await prisma.user.updateMany({ where: { email: 'teacher@test.local' }, data: { isActive: false } });
    const res = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'teacher', password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
    expect(res.body.token).toBeUndefined();
    const wrong = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'teacher', password: 'wrong-password' });
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('validates input', async () => {
    const res = await api().post('/api/auth/login').send({ username: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fieldErrors).toHaveProperty('username');
    expect(res.body.error.details.fieldErrors).toHaveProperty('password');
    expect(res.body.error.details.fieldErrors).toHaveProperty('schoolCode');
  });

  it('rejects malformed JSON', async () => {
    const res = await api().post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

describe('login is per school', () => {
  it("never signs in to another school; an unknown code is named (codes are public)", async () => {
    await createSchool('beta');
    // alpha's admin with beta's code: beta exists, the user isn't in it.
    const other = await api().post('/api/auth/login').send({ schoolCode: 'beta', username: 'admin', password: PASSWORD });
    expect(other.status).toBe(401);
    expect(other.body.error.code).toBe('INVALID_CREDENTIALS');
    const unknown = await api().post('/api/auth/login').send({ schoolCode: 'nope', username: 'admin', password: PASSWORD });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.code).toBe('INVALID_SCHOOL_CODE');
  });

  it('lets two schools have the same username and email, each with its own password', async () => {
    const beta = await createSchool('beta');
    const { hashPassword } = await import('../src/lib/auth.js');
    await prisma.user.create({
      data: { schoolId: beta.id, username: 'admin', email: 'admin@test.local', firstName: 'B', lastName: 'Admin', role: 'admin', passwordHash: await hashPassword('BetaPass999!') },
    });
    const a1 = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'admin', password: PASSWORD });
    const b1 = await api().post('/api/auth/login').send({ schoolCode: 'beta', username: 'admin@test.local', password: 'BetaPass999!' });
    const bWrong = await api().post('/api/auth/login').send({ schoolCode: 'beta', username: 'admin', password: PASSWORD });
    expect(a1.status).toBe(200);
    expect(b1.status).toBe(200);
    expect(bWrong.status).toBe(401);
    expect(a1.body.user.schoolId).toBe(school.id);
    expect(b1.body.user.schoolId).toBe(beta.id);
  });

  it('returns the school and its access state with the user', async () => {
    const res = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'teacher', password: PASSWORD });
    expect(res.body.user.school).toMatchObject({ code: 'alpha', status: 'active', approvalStatus: 'approved', access: { allowed: true } });
  });

  it('refuses non-admin users of a pending school, but lets its admin in to see the status', async () => {
    await prisma.school.update({ where: { id: school.id }, data: { status: 'pending', approvalStatus: 'pending', approvedAt: null } });
    const teacher = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'teacher', password: PASSWORD });
    expect(teacher.status).toBe(403);
    expect(teacher.body.error.code).toBe('SCHOOL_PENDING_APPROVAL');

    const admin = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'admin', password: PASSWORD });
    expect(admin.status).toBe(200);
    expect(admin.body.user.school.access).toMatchObject({ allowed: false, code: 'SCHOOL_PENDING_APPROVAL' });
    const me = await api().get('/api/auth/me').set(bearer(admin.body.token));
    expect(me.status).toBe(200);
    const settings = await api().get('/api/settings').set(bearer(admin.body.token));
    expect(settings.status).toBe(403);
    expect(settings.body.error.code).toBe('SCHOOL_PENDING_APPROVAL');
  });
});

describe('GET /api/auth/me', () => {
  it('returns the signed-in user', async () => {
    const token = await loginAs('parent');
    const res = await api().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('parent');
  });

  it('requires a token', async () => {
    const res = await api().get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('rejects an invalid token', async () => {
    const res = await api().get('/api/auth/me').set('Authorization', 'Bearer not.a.token');
    expect(res.status).toBe(401);
  });

  it('rejects the token of a user who was deactivated after login', async () => {
    const token = await loginAs('student');
    await prisma.user.updateMany({ where: { email: 'student@test.local' }, data: { isActive: false } });
    const res = await api().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/change-password', () => {
  it('changes the password, issues a new token and ends old sessions', async () => {
    const oldToken = await loginAs('teacher');
    const res = await api()
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ currentPassword: PASSWORD, newPassword: 'BrandNew456!' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();

    const oldRes = await api().get('/api/auth/me').set('Authorization', `Bearer ${oldToken}`);
    expect(oldRes.status).toBe(401);
    const newRes = await api().get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(newRes.status).toBe(200);

    const oldLogin = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'teacher', password: PASSWORD });
    expect(oldLogin.status).toBe(401);
    const newLogin = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'teacher', password: 'BrandNew456!' });
    expect(newLogin.status).toBe(200);
  });

  it('rejects a wrong current password with 400 (session stays valid)', async () => {
    const token = await loginAs('teacher');
    const res = await api()
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'wrong', newPassword: 'BrandNew456!' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('currentPassword');
  });

  it('rejects a short new password', async () => {
    const token = await loginAs('teacher');
    const res = await api()
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: PASSWORD, newPassword: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('newPassword');
  });

  it('requires sign-in', async () => {
    const res = await api().post('/api/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'BrandNew456!' });
    expect(res.status).toBe(401);
  });
});

describe('CORS', () => {
  it('allows any localhost port outside production', async () => {
    const res = await api().get('/api/health').set('Origin', 'http://localhost:5174');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5174');
  });

  it('does not allow other origins', async () => {
    const res = await api().get('/api/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('unknown routes', () => {
  it('return 404 JSON', async () => {
    const res = await api().get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
