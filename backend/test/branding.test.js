import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE, DEFAULT_REGISTRATION } from '@smc/shared';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

// 1×1 transparent PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const base = { name: 'Alpha School', currency: 'USD', phone: '+263 4 000000', email: 'office@alpha.test', address: '1 School Road' };
const tokens = {};
let alpha;
let beta;

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  beta = await createSchool('beta');
  await createUsers(alpha);
  await createUsers(beta);
  tokens.admin = await loginAs('admin');
  tokens.teacher = await loginAs('teacher');
  tokens.betaAdmin = await loginAs('admin', 'beta');
});
beforeEach(async () => {
  await prisma.schoolAsset.deleteMany({});
  for (const s of [alpha, beta]) {
    await prisma.school.update({ where: { id: s.id }, data: { name: s.name, approvalStatus: 'approved', status: 'active', phone: null, email: null, address: null, logoUrl: null } });
    await prisma.schoolSettings.update({
      where: { schoolId: s.id },
      data: { appearance: null, loginPage: null, contact: null, registration: null, documents: null, description: null, registrationNumber: null, motto: null },
    });
  }
});
afterAll(() => prisma.$disconnect());

const put = (body, token = tokens.admin) => api().put('/api/settings').set(bearer(token)).send(body);

describe('branding settings', () => {
  it('returns defaults for every section before anything is saved', async () => {
    const res = await api().get('/api/settings').set(bearer(tokens.teacher));
    expect(res.status).toBe(200);
    expect(res.body.settings.appearance).toEqual(DEFAULT_APPEARANCE);
    expect(res.body.settings.registration.admissionNumberFormat).toBe(DEFAULT_REGISTRATION.admissionNumberFormat);
    expect(res.body.settings.images).toEqual({ logo: null, favicon: null, loginLogo: null, loginBackground: null });
  });

  it('saves identity, appearance, sign-in, contact, registration and document settings', async () => {
    const res = await put({
      ...base,
      description: 'A day school in Harare',
      registrationNumber: 'MOE/123',
      appearance: { ...DEFAULT_APPEARANCE, preset: null, primary: '#1F7A4D', theme: 'dark', font: 'poppins' },
      loginPage: { welcomeMessage: 'Mauya!', backgroundColor: '#112233' },
      contact: { website: 'https://alpha.test', social: { facebook: 'https://facebook.com/alpha' } },
      registration: { ...DEFAULT_REGISTRATION, academicYear: '2027', defaultTerm: 'term_2', requirements: ['birth_certificate', 'birth_certificate'] },
      documents: { signatoryName: 'Mrs Moyo', types: { fee_receipt: { footerText: 'Thank you' } } },
    });
    expect(res.status).toBe(200);
    const s = res.body.settings;
    expect(s).toMatchObject({ description: 'A day school in Harare', registrationNumber: 'MOE/123' });
    expect(s.appearance).toMatchObject({ primary: '#1f7a4d', theme: 'dark', font: 'poppins' });
    expect(s.loginPage).toMatchObject({ welcomeMessage: 'Mauya!', backgroundColor: '#112233', showMotto: true });
    expect(s.contact.social).toMatchObject({ facebook: 'https://facebook.com/alpha', x: null });
    expect(s.registration).toMatchObject({ academicYear: '2027', defaultTerm: 'term_2', requirements: ['birth_certificate'] });
    expect(s.documents.types.fee_receipt).toMatchObject({ footerText: 'Thank you', showLogo: true });

    // Every school user sees the saved look (it styles their app too).
    const again = await api().get('/api/settings').set(bearer(tokens.teacher));
    expect(again.body.settings.appearance.primary).toBe('#1f7a4d');
  });

  it('keeps a section that is left out', async () => {
    await put({ ...base, appearance: { ...DEFAULT_APPEARANCE, primary: '#123456' } });
    const res = await put({ ...base, motto: 'Onwards' });
    expect(res.status).toBe(200);
    expect(res.body.settings.appearance.primary).toBe('#123456');
  });

  it('reports nested validation errors by path', async () => {
    const res = await put({
      ...base,
      appearance: { ...DEFAULT_APPEARANCE, primary: 'blue' },
      registration: { ...DEFAULT_REGISTRATION, admissionNumberFormat: 'NO-NUMBER' },
      contact: { website: 'javascript:alert(1)' },
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details.paths).toMatchObject({
      'appearance.primary': expect.any(String),
      'registration.admissionNumberFormat': expect.any(String),
      'contact.website': expect.any(String),
    });
  });
});

describe('branding images', () => {
  it('stores an uploaded logo and serves it publicly with long caching', async () => {
    const res = await put({ ...base, images: { logo: PNG } });
    expect(res.status).toBe(200);
    const path = res.body.settings.images.logo;
    expect(path).toMatch(/^\/public\/schools\/alpha\/images\/logo\?v=/);

    const img = await api().get(`/api${path}`);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['cache-control']).toContain('immutable');
    expect(img.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(img.body.length).toBeGreaterThan(0);
  });

  it('keeps an image when the key is left out and removes it with null', async () => {
    await put({ ...base, images: { favicon: PNG } });
    const kept = await put({ ...base, motto: 'x' });
    expect(kept.body.settings.images.favicon).not.toBeNull();

    const removed = await put({ ...base, images: { favicon: null } });
    expect(removed.body.settings.images.favicon).toBeNull();
    expect((await api().get('/api/public/schools/alpha/images/favicon')).status).toBe(404);
  });

  it('rejects SVG and files whose bytes are not the claimed type', async () => {
    const svg = await put({ ...base, images: { logo: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' } });
    expect(svg.status).toBe(400);
    const fake = await put({ ...base, images: { logo: `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}` } });
    expect(fake.status).toBe(400);
    expect(await prisma.schoolAsset.count()).toBe(0);
  });

  it('rejects an image over its size limit', async () => {
    const big = `data:image/png;base64,${Buffer.alloc(70 * 1024, 1).toString('base64')}`;
    const res = await put({ ...base, images: { favicon: big } });
    expect(res.status).toBe(400);
    expect(res.body.error.details.paths).toHaveProperty('images.favicon');
  });

  it('does not let a teacher change images', async () => {
    const res = await put({ ...base, images: { logo: PNG } }, tokens.teacher);
    expect(res.status).toBe(403);
    expect(await prisma.schoolAsset.count()).toBe(0);
  });

  it("never serves one school's image under another school's code", async () => {
    await put({ ...base, images: { logo: PNG } });
    expect((await api().get('/api/public/schools/beta/images/logo')).status).toBe(404);
    const b = await api().get('/api/settings').set(bearer(tokens.betaAdmin));
    expect(b.body.settings.images.logo).toBeNull();
  });
});

describe('GET /api/public/schools/:code/branding', () => {
  it("returns the sign-in page branding, case-insensitively, without the school's contacts", async () => {
    await put({ ...base, motto: 'Excel', loginPage: { welcomeMessage: 'Hello' }, images: { loginLogo: PNG } });
    const res = await api().get('/api/public/schools/ALPHA/branding');
    expect(res.status).toBe(200);
    expect(res.body.branding).toMatchObject({ code: 'alpha', name: 'Alpha School', motto: 'Excel', loginPage: { welcomeMessage: 'Hello' } });
    expect(res.body.branding.images.loginLogo).toMatch(/login_logo/);
    for (const key of ['phone', 'email', 'address', 'contact', 'registration', 'documents', 'id']) {
      expect(res.body.branding).not.toHaveProperty(key);
    }
  });

  it('answers 404 for an unknown code or a rejected school', async () => {
    expect((await api().get('/api/public/schools/nope99/branding')).status).toBe(404);
    expect((await api().get('/api/public/schools/../branding')).status).toBe(404);
    await prisma.school.update({ where: { id: beta.id }, data: { approvalStatus: 'rejected', status: 'inactive' } });
    expect((await api().get('/api/public/schools/beta/branding')).status).toBe(404);
  });
});
