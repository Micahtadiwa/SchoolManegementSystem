import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BASE_ROLES as ALL_ROLES } from '@smc/shared';
import { api, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const tokens = {};
const valid = {
  name: 'Hillview High School',
  motto: 'Excellence through effort',
  address: '1 School Road',
  phone: '+1 555 0100',
  email: 'Office@Hillview.example',
  logoUrl: 'https://hillview.example/logo.png',
  headName: 'Mrs J. Moyo',
  currency: 'zar',
};
const NON_ADMINS = ALL_ROLES.filter((r) => r !== 'admin');

let alpha;
let beta;
beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  beta = await createSchool('beta');
  await createUsers(alpha);
  await createUsers(beta);
  for (const role of ALL_ROLES) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
});
// Reset both schools to their defaults before each test.
beforeEach(async () => {
  for (const s of [alpha, beta]) {
    await prisma.school.update({
      where: { id: s.id },
      data: { name: s.name, address: null, phone: null, email: null, logoUrl: null },
    });
    await prisma.schoolSettings.update({ where: { schoolId: s.id }, data: { motto: null, headName: null, currency: 'USD' } });
  }
});
afterAll(() => prisma.$disconnect());

const auth = (role) => ({ Authorization: `Bearer ${tokens[role]}` });

describe('GET /api/settings', () => {
  it("returns the signed-in user's own school settings", async () => {
    const res = await api().get('/api/settings').set(auth('admin'));
    expect(res.status).toBe(200);
    expect(res.body.settings).toMatchObject({ name: 'Alpha School', currency: 'USD' });
    expect(res.body.settings).not.toHaveProperty('id');
    expect(res.body.settings).not.toHaveProperty('schoolId');
  });

  it('creates the settings row if it is missing', async () => {
    await prisma.schoolSettings.delete({ where: { schoolId: alpha.id } });
    const res = await api().get('/api/settings').set(auth('admin'));
    expect(res.status).toBe(200);
    expect(res.body.settings.currency).toBe('USD');
  });

  it.each(ALL_ROLES)('is available to %s', async (role) => {
    const res = await api().get('/api/settings').set(auth(role));
    expect(res.status).toBe(200);
  });

  it('requires sign-in', async () => {
    const res = await api().get('/api/settings');
    expect(res.status).toBe(401);
  });
});

describe('PUT /api/settings', () => {
  it('lets an admin update settings, normalising values', async () => {
    const res = await api().put('/api/settings').set(auth('admin')).send(valid);
    expect(res.status).toBe(200);
    expect(res.body.settings).toMatchObject({
      name: 'Hillview High School',
      motto: 'Excellence through effort',
      email: 'office@hillview.example',
      logoUrl: 'https://hillview.example/logo.png',
      headName: 'Mrs J. Moyo',
      currency: 'ZAR',
    });

    const again = await api().get('/api/settings').set(auth('teacher'));
    expect(again.body.settings.name).toBe('Hillview High School');
  });

  it('keeps one settings row per school', async () => {
    await api().put('/api/settings').set(auth('admin')).send(valid);
    await api().put('/api/settings').set(auth('admin')).send({ ...valid, name: 'Second' });
    expect(await prisma.schoolSettings.count({ where: { schoolId: alpha.id } })).toBe(1);
  });

  it("changes only the admin's own school, never another school", async () => {
    // A schoolId in the body is ignored: the school always comes from the session.
    const res = await api().put('/api/settings').set(auth('admin')).send({ ...valid, schoolId: beta.id });
    expect(res.status).toBe(200);
    const b = await api().get('/api/settings').set({ Authorization: `Bearer ${tokens.betaAdmin}` });
    expect(b.body.settings).toMatchObject({ name: 'Beta School', currency: 'USD', motto: null });
    const a = await api().get('/api/settings').set(auth('teacher'));
    expect(a.body.settings.name).toBe('Hillview High School');
  });

  it('clears optional fields sent as empty strings', async () => {
    const res = await api()
      .put('/api/settings')
      .set(auth('admin'))
      .send({ ...valid, motto: '', phone: '  ', logoUrl: '', headName: '' });
    expect(res.status).toBe(200);
    expect(res.body.settings).toMatchObject({ motto: null, phone: null, logoUrl: null, headName: null });
  });

  it.each(NON_ADMINS)('rejects %s with 403 and leaves settings unchanged', async (role) => {
    const res = await api().put('/api/settings').set(auth(role)).send(valid);
    expect(res.status).toBe(403);
    const current = await api().get('/api/settings').set(auth('admin'));
    expect(current.body.settings.name).toBe('Alpha School');
  });

  it('requires sign-in', async () => {
    const res = await api().put('/api/settings').send(valid);
    expect(res.status).toBe(401);
  });

  it('validates fields', async () => {
    const res = await api()
      .put('/api/settings')
      .set(auth('admin'))
      .send({ name: '', email: 'nope', currency: 'DOLLARS', logoUrl: 'not a url' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details.fieldErrors)).toEqual(
      expect.arrayContaining(['name', 'email', 'currency', 'logoUrl']),
    );
  });

  it.each(['javascript:alert(1)', 'data:image/png;base64,AAAA', 'ftp://example.com/logo.png'])(
    'rejects a non-http(s) logo URL: %s',
    async (logoUrl) => {
      const res = await api().put('/api/settings').set(auth('admin')).send({ ...valid, logoUrl });
      expect(res.status).toBe(400);
      expect(res.body.error.details.fieldErrors).toHaveProperty('logoUrl');
    },
  );

  it('rejects fields that are too long', async () => {
    const res = await api().put('/api/settings').set(auth('admin')).send({ ...valid, motto: 'x'.repeat(201) });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('motto');
  });
});
