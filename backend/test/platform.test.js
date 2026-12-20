// Platform flow: register (pay now) -> pay -> verify -> approve, plus suspension,
// expiry/renewal, rejection, the free trial, per-user monthly billing, and the
// separation between school admins and platform admins.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addMonthsUtc } from '../src/services/subscriptions.js';
import { api, bearer, createPlatformAdmin, createSchool, createUsers, loginAs, platformLogin, prisma, resetDb } from './helpers.js';

const today = () => new Date().toISOString().slice(0, 10);

const registration = (over = {}) => ({
  name: 'Sunrise Primary',
  type: 'private',
  address: '5 Hill Road',
  phone: '+263 77 000 0000',
  email: 'office@sunrise.example',
  adminFirstName: 'Grace',
  adminLastName: 'Head',
  adminEmail: 'grace@sunrise.example',
  adminUsername: 'grace',
  adminPassword: 'Sunrise123!',
  planCode: 'standard',
  startWithTrial: false,
  ...over,
});

let platformToken;
let supportToken;
let alphaAdminToken;
let plan;

beforeAll(async () => {
  await resetDb();
  plan = await prisma.subscriptionPlan.create({
    data: { code: 'standard', name: 'Standard', newUserPriceCents: 200, monthlyUserPriceCents: 50, trialMonths: 1, currency: 'USD' },
  });
  await createPlatformAdmin({ email: 'owner@platform.test', role: 'super_admin' });
  await createPlatformAdmin({ email: 'support@platform.test', role: 'admin' });
  platformToken = await platformLogin('owner@platform.test');
  supportToken = await platformLogin('support@platform.test');
  const alpha = await createSchool('alpha');
  await createUsers(alpha);
  alphaAdminToken = await loginAs('admin', 'alpha');
});
afterAll(() => prisma.$disconnect());

const schoolLogin = (username, password, schoolCode = 'su01') =>
  api().post('/api/auth/login').send({ schoolCode, username, password });

describe('registration, payment verification and approval', () => {
  let schoolId;
  let schoolToken;
  let paymentId;

  it('lists active plans publicly', async () => {
    const res = await api().get('/api/plans');
    expect(res.status).toBe(200);
    expect(res.body.plans).toEqual([
      expect.objectContaining({ code: 'standard', newUserPriceCents: 200, monthlyUserPriceCents: 50, trialMonths: 1 }),
    ]);
    expect(res.body.plans[0]).not.toHaveProperty('id');
  });

  it('validates registration input', async () => {
    const res = await api().post('/api/registrations').send({ name: '', type: 'college', adminPassword: 'x' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details.fieldErrors)).toEqual(
      expect.arrayContaining(['name', 'type', 'address', 'adminEmail', 'adminPassword']),
    );
    // The plan is optional (the standard plan is used).
    expect(res.body.error.details.fieldErrors).not.toHaveProperty('planCode');
  });

  it('registers a school that chose to pay now: PENDING, with its first month billed (the admin at $2)', async () => {
    const res = await api().post('/api/registrations').send(registration());
    expect(res.status).toBe(201);
    expect(res.body.school).toMatchObject({ code: 'su01', status: 'pending', approvalStatus: 'pending', access: { allowed: false } });
    expect(res.body.subscription).toMatchObject({
      status: 'pending_payment', isTrial: false, amountCents: 200, currency: 'USD', newUserCount: 1, returningUserCount: 0,
    });
    expect(res.body.user).not.toHaveProperty('passwordHash');
    schoolId = res.body.school.id;
  });

  it('lets the pending school admin sign in, but not use the school system', async () => {
    const login = await schoolLogin('grace', 'Sunrise123!');
    expect(login.status).toBe(200);
    expect(login.body.user.school.access.code).toBe('SCHOOL_PENDING_APPROVAL');
    schoolToken = login.body.token;
    const settings = await api().get('/api/settings').set(bearer(schoolToken));
    expect(settings.status).toBe(403);
    expect(settings.body.error.code).toBe('SCHOOL_PENDING_APPROVAL');
  });

  it('shows the pending school to the platform as registered but unpaid', async () => {
    const unpaid = await api().get('/api/platform/schools?payment=unpaid').set(bearer(platformToken));
    expect(unpaid.status).toBe(200);
    expect(unpaid.body.schools.map((s) => s.code)).toEqual(['su01']);
    const pending = await api().get('/api/platform/schools?approvalStatus=pending').set(bearer(platformToken));
    expect(pending.body.total).toBe(1);
  });

  it('cannot be approved before payment', async () => {
    const res = await api().post(`/api/platform/schools/${schoolId}/approve`).set(bearer(platformToken));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_NOT_VERIFIED');
  });

  it('school admin submits payment; it stays pending and approves nothing', async () => {
    const res = await api()
      .post('/api/school-account/payments')
      .set(bearer(schoolToken))
      .send({ amountCents: 200, method: 'bank_transfer', reference: 'BANK-123', paidAt: today() });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ status: 'pending', amountCents: 200, currency: 'USD', schoolId });
    paymentId = res.body.payment.id;

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    expect(school).toMatchObject({ status: 'pending', approvalStatus: 'pending' });
    const settings = await api().get('/api/settings').set(bearer(schoolToken));
    expect(settings.status).toBe(403);

    const approve = await api().post(`/api/platform/schools/${schoolId}/approve`).set(bearer(platformToken));
    expect(approve.status).toBe(409);
    expect(approve.body.error.code).toBe('PAYMENT_NOT_VERIFIED');
  });

  it('refuses a payment reference that was already submitted (by any school)', async () => {
    const res = await api()
      .post('/api/school-account/payments')
      .set(bearer(alphaAdminToken))
      .send({ amountCents: 100, method: 'bank_transfer', reference: 'BANK-123', paidAt: today() });
    // Alpha has no subscription waiting for payment, so 404 comes first; check the duplicate on sunrise itself.
    expect([404, 409]).toContain(res.status);
    const dup = await api()
      .post('/api/school-account/payments')
      .set(bearer(schoolToken))
      .send({ amountCents: 200, method: 'bank_transfer', reference: 'BANK-123', paidAt: today() });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_PAYMENT_REFERENCE');
  });

  it('school admins cannot verify payments or reach any platform route', async () => {
    for (const [method, path] of [
      ['post', `/api/platform/payments/${paymentId}/verify`],
      ['post', `/api/platform/schools/${schoolId}/approve`],
      ['get', '/api/platform/schools'],
      ['get', '/api/platform/stats'],
      ['get', '/api/platform/auth/me'],
    ]) {
      for (const token of [schoolToken, alphaAdminToken]) {
        const res = await api()[method](path).set(bearer(token));
        expect(res.status, `${method} ${path}`).toBe(403);
      }
    }
    expect((await prisma.subscriptionPayment.findUnique({ where: { id: paymentId } })).status).toBe('pending');
  });

  it('a platform token cannot be used on school routes', async () => {
    const res = await api().get('/api/settings').set(bearer(platformToken));
    expect(res.status).toBe(403);
  });

  it('platform verifies the payment; the school is still not active until approved', async () => {
    const res = await api().post(`/api/platform/payments/${paymentId}/verify`).set(bearer(supportToken));
    expect(res.status).toBe(200);
    expect(res.body.payment).toMatchObject({ status: 'verified' });
    expect(res.body.payment.reviewedAt).toBeTruthy();

    const again = await api().post(`/api/platform/payments/${paymentId}/verify`).set(bearer(platformToken));
    expect(again.status).toBe(409);

    const settings = await api().get('/api/settings').set(bearer(schoolToken));
    expect(settings.status).toBe(403);
    const paid = await api().get('/api/platform/schools?payment=paid').set(bearer(platformToken));
    expect(paid.body.schools.map((s) => s.code)).toEqual(['su01']);
  });

  it('platform approves: the school becomes active with a dated subscription', async () => {
    const res = await api().post(`/api/platform/schools/${schoolId}/approve`).set(bearer(supportToken));
    expect(res.status).toBe(200);
    expect(res.body.school).toMatchObject({ status: 'active', approvalStatus: 'approved' });

    const sub = await prisma.schoolSubscription.findFirst({ where: { schoolId } });
    expect(sub.status).toBe('active');
    expect(sub.startDate.toISOString().slice(0, 10)).toBe(today());
    expect(sub.endDate > sub.startDate).toBe(true);

    const settings = await api().get('/api/settings').set(bearer(schoolToken));
    expect(settings.status).toBe(200);
    expect(settings.body.settings.name).toBe('Sunrise Primary');
  });

  it('shows full details, payment history and an audit trail to the platform', async () => {
    const res = await api().get(`/api/platform/schools/${schoolId}`).set(bearer(platformToken));
    expect(res.status).toBe(200);
    const s = res.body.school;
    expect(s.admins).toEqual([expect.objectContaining({ email: 'grace@sunrise.example', username: 'grace' })]);
    expect(s.admins[0]).not.toHaveProperty('passwordHash');
    expect(s.subscriptions[0].payments[0]).toMatchObject({ status: 'verified', reference: 'BANK-123' });
    expect(s.totals.verifiedCents).toBe(200);
    expect(s.totals.billableUsers).toBe(1);
    expect(s.platformAuditLogs.map((l) => l.action)).toEqual(
      expect.arrayContaining(['school.registered', 'payment.submitted', 'payment.verified', 'school.approved', 'subscription.activated']),
    );

    const stats = await api().get('/api/platform/stats').set(bearer(platformToken));
    expect(stats.body).toMatchObject({ paymentsAwaitingVerification: 0, verifiedRevenue: [{ currency: 'USD', amountCents: 200 }] });
    expect(stats.body.schools.total).toBe(2);
  });

  it('suspension blocks the school; reactivation restores it', async () => {
    const teacherHash = (await prisma.user.findFirst({ where: { schoolId, role: 'admin' } })).passwordHash;
    await prisma.user.create({
      data: { schoolId, username: 'tutor', email: 'tutor@sunrise.example', firstName: 'T', lastName: 'T', role: 'teacher', passwordHash: teacherHash },
    });

    const noReason = await api().post(`/api/platform/schools/${schoolId}/suspend`).set(bearer(platformToken)).send({});
    expect(noReason.status).toBe(400);
    const sus = await api().post(`/api/platform/schools/${schoolId}/suspend`).set(bearer(platformToken)).send({ reason: 'Unpaid renewal' });
    expect(sus.body.school.status).toBe('suspended');

    const settings = await api().get('/api/settings').set(bearer(schoolToken));
    expect(settings.status).toBe(403);
    expect(settings.body.error.code).toBe('SCHOOL_SUSPENDED');
    const teacher = await schoolLogin('tutor', 'Sunrise123!');
    expect(teacher.status).toBe(403);
    expect(teacher.body.error.code).toBe('SCHOOL_SUSPENDED');

    const re = await api().post(`/api/platform/schools/${schoolId}/reactivate`).set(bearer(platformToken));
    expect(re.body.school.status).toBe('active');
    expect((await api().get('/api/settings').set(bearer(schoolToken))).status).toBe(200);
    expect((await schoolLogin('tutor', 'Sunrise123!')).status).toBe(200);
  });

  it('an expired subscription blocks access until a renewal is paid and verified', async () => {
    await prisma.schoolSubscription.updateMany({
      where: { schoolId, status: 'active' },
      data: { startDate: new Date('2025-01-01'), endDate: new Date('2025-04-30') },
    });
    const blocked = await api().get('/api/settings').set(bearer(schoolToken));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('SUBSCRIPTION_EXPIRED');

    // Grace was billed in month 1 ($0.50 now); the tutor added since is new ($2).
    const renewal = await api().post('/api/school-account/renewals').set(bearer(schoolToken)).send({});
    expect(renewal.status).toBe(201);
    expect(renewal.body.subscription).toMatchObject({
      status: 'pending_payment', amountCents: 250, newUserCount: 1, returningUserCount: 1,
    });
    // Asking again before paying recalculates the same invoice.
    const second = await api().post('/api/school-account/renewals').set(bearer(schoolToken)).send({});
    expect(second.status).toBe(200);
    expect(second.body.subscription).toMatchObject({ id: renewal.body.subscription.id, amountCents: 250 });

    const pay = await api()
      .post('/api/school-account/payments')
      .set(bearer(schoolToken))
      .send({ amountCents: 250, method: 'mobile_money', reference: 'MM-555', paidAt: today() });
    expect(pay.status).toBe(201);
    // Once a payment is submitted the invoice is fixed.
    const third = await api().post('/api/school-account/renewals').set(bearer(schoolToken)).send({});
    expect(third.status).toBe(409);
    expect(third.body.error.code).toBe('RENEWAL_ALREADY_PENDING');
    expect((await api().get('/api/settings').set(bearer(schoolToken))).status).toBe(403);

    const verify = await api().post(`/api/platform/payments/${pay.body.payment.id}/verify`).set(bearer(platformToken));
    expect(verify.status).toBe(200);
    const renewed = await prisma.schoolSubscription.findUnique({ where: { id: renewal.body.subscription.id } });
    expect(renewed.status).toBe('active');
    expect(renewed.previousSubscriptionId).toBeTruthy();
    expect((await api().get('/api/settings').set(bearer(schoolToken))).status).toBe(200);

    const account = await api().get('/api/school-account').set(bearer(schoolToken));
    expect(account.body.subscriptions).toHaveLength(2);
  });

  it("a school admin only sees their own school's subscriptions", async () => {
    const res = await api().get('/api/school-account').set(bearer(alphaAdminToken));
    expect(res.status).toBe(200);
    expect(res.body.school.code).toBe('alpha');
    expect(res.body.subscriptions).toEqual([]);
    const sunriseSub = await prisma.schoolSubscription.findFirst({ where: { schoolId } });
    const pay = await api()
      .post('/api/school-account/payments')
      .set(bearer(alphaAdminToken))
      .send({ subscriptionId: sunriseSub.id, amountCents: 100, method: 'cash', reference: 'C-1', paidAt: today() });
    expect(pay.status).toBe(404);
  });

  it('non-admin school users cannot see the school account', async () => {
    const teacher = await loginAs('teacher', 'alpha');
    expect((await api().get('/api/school-account').set(bearer(teacher))).status).toBe(403);
  });
});

describe('rejection', () => {
  it('a rejected school cannot be used and cannot be approved later', async () => {
    // Same first letters as Sunrise (su01), so it gets the next number. A code sent by the client is ignored.
    const reg = await api().post('/api/registrations').send(registration({ code: 'shady', adminUsername: 'boss' }));
    expect(reg.status).toBe(201);
    expect(reg.body.school.code).toBe('su02');
    const id = reg.body.school.id;
    const res = await api().post(`/api/platform/schools/${id}/reject`).set(bearer(platformToken)).send({ reason: 'Not a registered school' });
    expect(res.body.school).toMatchObject({ approvalStatus: 'rejected', status: 'inactive', rejectionReason: 'Not a registered school' });
    const login = await schoolLogin('boss', 'Sunrise123!', 'SU02');
    expect(login.body.user.school.access.code).toBe('SCHOOL_REJECTED');
    expect((await api().post(`/api/platform/schools/${id}/approve`).set(bearer(platformToken))).status).toBe(409);
    const sub = await prisma.schoolSubscription.findFirst({ where: { schoolId: id } });
    expect(sub.status).toBe('cancelled');
  });

  it('the database refuses an active school that is not approved', async () => {
    const reg = await api().post('/api/registrations').send(registration());
    expect(reg.body.school.code).toBe('su03');
    await expect(prisma.school.update({ where: { id: reg.body.school.id }, data: { status: 'active' } })).rejects.toThrow(/School_active_requires_approval/);
  });
});

describe('free trial and per-user monthly billing', () => {
  let trialSchoolId;
  let trialToken;
  let trialSubId;
  const iso = (d) => new Date(d).toISOString().slice(0, 10);
  const addUser = async (username, role, over = {}) => {
    const passwordHash = (await prisma.user.findFirst({ where: { schoolId: trialSchoolId, role: 'admin' } })).passwordHash;
    return prisma.user.create({
      data: { schoolId: trialSchoolId, username, email: `${username}@trial.example`, firstName: username, lastName: 'T', role, passwordHash, ...over },
    });
  };
  const account = async () => (await api().get('/api/school-account').set(bearer(trialToken))).body;
  const renew = () => api().post('/api/school-account/renewals').set(bearer(trialToken)).send({});

  it('a school that chooses the free trial registers with nothing to pay', async () => {
    const res = await api()
      .post('/api/registrations')
      .send(registration({ name: 'Trial Academy', adminUsername: 'tina', adminEmail: 'tina@trial.example', startWithTrial: true }));
    expect(res.status).toBe(201);
    expect(res.body.school.code).toBe('tr01');
    expect(res.body.subscription).toMatchObject({ isTrial: true, amountCents: 0, status: 'pending_payment' });
    trialSchoolId = res.body.school.id;
    trialSubId = res.body.subscription.id;
    trialToken = res.body.token;
    // startWithTrial defaults to true.
    const def = await api().post('/api/registrations').send({ ...registration({ name: 'Default Trial', adminUsername: 'dee' }), startWithTrial: undefined });
    expect(def.body.subscription.isTrial).toBe(true);
  });

  it('the trial cannot be paid for and is not listed as unpaid', async () => {
    const pay = await api()
      .post('/api/school-account/payments')
      .set(bearer(trialToken))
      .send({ subscriptionId: trialSubId, amountCents: 100, method: 'cash', reference: 'TRIAL-1', paidAt: today() });
    expect(pay.status).toBe(409);
    expect(pay.body.error.code).toBe('NOTHING_TO_PAY');
    const unpaid = await api().get('/api/platform/schools?payment=unpaid').set(bearer(platformToken));
    expect(unpaid.body.schools.map((s) => s.code)).not.toContain('tr01');
  });

  it('approval needs no payment and starts a one-month trial', async () => {
    const res = await api().post(`/api/platform/schools/${trialSchoolId}/approve`).set(bearer(platformToken));
    expect(res.status).toBe(200);
    const sub = await prisma.schoolSubscription.findUnique({ where: { id: trialSubId } });
    expect(sub).toMatchObject({ status: 'active', isTrial: true, amountCents: 0 });
    expect(iso(sub.startDate)).toBe(today());
    expect(iso(sub.endDate)).toBe(iso(addMonthsUtc(sub.startDate, 1).getTime() - 86400000));
    expect((await api().get('/api/settings').set(bearer(trialToken))).status).toBe(200);
  });

  it('bills $2 for each user in their first month; parents and deactivated users are free', async () => {
    await addUser('teach1', 'teacher');
    await addUser('stud1', 'student');
    await addUser('mum', 'parent');
    await addUser('gone', 'bursar', { isActive: false });

    const { billing } = await account();
    expect(billing).toMatchObject({ newUserCount: 3, returningUserCount: 0, amountCents: 600, freeParentCount: 1, currency: 'USD' });

    const res = await renew();
    expect(res.status).toBe(201);
    expect(res.body.subscription).toMatchObject({
      isTrial: false, amountCents: 600, newUserCount: 3, returningUserCount: 0,
      newUserPriceCents: 200, monthlyUserPriceCents: 50, previousSubscriptionId: trialSubId,
    });
    const seats = await prisma.subscriptionSeat.findMany({ where: { subscriptionId: res.body.subscription.id } });
    expect(seats).toHaveLength(3);
    expect(seats.every((s) => s.isNew && s.priceCents === 200)).toBe(true);
  });

  it('recalculates the waiting invoice when users are added before paying', async () => {
    await addUser('teach2', 'teacher');
    const res = await renew();
    expect(res.status).toBe(200);
    expect(res.body.subscription).toMatchObject({ amountCents: 800, newUserCount: 4 });
    expect(await prisma.subscriptionSeat.count({ where: { subscriptionId: res.body.subscription.id } })).toBe(4);
  });

  it('the paid month starts the day after the trial ends', async () => {
    const pay = await api()
      .post('/api/school-account/payments')
      .set(bearer(trialToken))
      .send({ amountCents: 800, method: 'bank_transfer', reference: 'TRIAL-PAY-1', paidAt: today() });
    expect(pay.status).toBe(201);
    expect((await api().post(`/api/platform/payments/${pay.body.payment.id}/verify`).set(bearer(platformToken))).status).toBe(200);
    const trial = await prisma.schoolSubscription.findUnique({ where: { id: trialSubId } });
    const month = await prisma.schoolSubscription.findFirst({ where: { schoolId: trialSchoolId, isTrial: false } });
    expect(month.status).toBe('active');
    expect(iso(month.startDate)).toBe(iso(trial.endDate.getTime() + 86400000));
  });

  it('next month: users already billed pay $0.50, users added since pay $2', async () => {
    await addUser('stud2', 'student');
    const res = await renew();
    expect(res.status).toBe(201);
    expect(res.body.subscription).toMatchObject({ newUserCount: 1, returningUserCount: 4, amountCents: 4 * 50 + 200 });

    // A deactivated user drops off the (still unpaid) invoice.
    await prisma.user.updateMany({ where: { schoolId: trialSchoolId, username: 'teach2' }, data: { isActive: false } });
    const again = await renew();
    expect(again.status).toBe(200);
    expect(again.body.subscription).toMatchObject({ newUserCount: 1, returningUserCount: 3, amountCents: 3 * 50 + 200 });
  });

  it('two invoice requests at the same moment create only one invoice', async () => {
    await prisma.schoolSubscription.updateMany({
      where: { schoolId: trialSchoolId, status: 'pending_payment' },
      data: { status: 'cancelled', cancelledAt: new Date() },
    });
    const results = await Promise.all([renew(), renew()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await prisma.schoolSubscription.count({ where: { schoolId: trialSchoolId, status: 'pending_payment' } })).toBe(1);
  });

  it('a plan without a trial always bills the first month at registration', async () => {
    await prisma.subscriptionPlan.create({
      data: { code: 'notrial', name: 'No trial', newUserPriceCents: 200, monthlyUserPriceCents: 50, trialMonths: 0, currency: 'USD' },
    });
    const res = await api()
      .post('/api/registrations')
      .send(registration({ name: 'Paying Prep', adminUsername: 'pat', planCode: 'notrial', startWithTrial: true }));
    expect(res.status).toBe(201);
    expect(res.body.subscription).toMatchObject({ isTrial: false, amountCents: 200, newUserCount: 1 });
    await prisma.subscriptionPlan.update({ where: { code: 'notrial' }, data: { isActive: false } });
  });
});

describe('platform administrators', () => {
  it('signs in separately and rejects bad credentials', async () => {
    const bad = await api().post('/api/platform/auth/login').send({ email: 'owner@platform.test', password: 'wrong' });
    expect(bad.status).toBe(401);
    // School credentials don't work on the platform sign-in.
    const school = await api().post('/api/platform/auth/login').send({ email: 'admin@test.local', password: 'Password123!' });
    expect(school.status).toBe(401);
    const me = await api().get('/api/platform/auth/me').set(bearer(platformToken));
    expect(me.body.admin).toMatchObject({ email: 'owner@platform.test', role: 'super_admin' });
    expect(me.body.admin).not.toHaveProperty('passwordHash');
  });

  it('only super admins manage plans and administrators', async () => {
    const newPlan = { code: 'premium', name: 'Premium', newUserPriceCents: 300, monthlyUserPriceCents: 75, trialMonths: 0, currency: 'usd' };
    expect((await api().post('/api/platform/plans').set(bearer(supportToken)).send(newPlan)).status).toBe(403);
    expect((await api().get('/api/platform/admins').set(bearer(supportToken))).status).toBe(403);

    const created = await api().post('/api/platform/plans').set(bearer(platformToken)).send(newPlan);
    expect(created.status).toBe(201);
    expect(created.body.plan).toMatchObject({ code: 'premium', currency: 'USD', newUserPriceCents: 300, trialMonths: 0 });
    const bad = await api().post('/api/platform/plans').set(bearer(platformToken)).send({ ...newPlan, code: 'bad', trialMonths: 13 });
    expect(bad.status).toBe(400);

    const price = await api().patch(`/api/platform/plans/${plan.id}`).set(bearer(platformToken)).send({ newUserPriceCents: 999 });
    expect(price.body.plan.newUserPriceCents).toBe(999);
    // Existing invoices keep the price they were created with.
    const old = await prisma.schoolSubscription.findFirst({ where: { planId: plan.id, previousSubscriptionId: null }, orderBy: { createdAt: 'asc' } });
    expect(old).toMatchObject({ amountCents: 200, newUserPriceCents: 200 });
    await api().patch(`/api/platform/plans/${plan.id}`).set(bearer(platformToken)).send({ newUserPriceCents: 200 });

    const admin = await api()
      .post('/api/platform/admins')
      .set(bearer(platformToken))
      .send({ email: 'new@platform.test', firstName: 'N', lastName: 'A', role: 'admin', password: 'NewAdmin123!' });
    expect(admin.status).toBe(201);
    expect(admin.body.admin).not.toHaveProperty('passwordHash');
  });

  it('keeps at least one super admin and stops admins demoting themselves', async () => {
    const owner = await prisma.platformAdmin.findUnique({ where: { email: 'owner@platform.test' } });
    const self = await api().patch(`/api/platform/admins/${owner.id}`).set(bearer(platformToken)).send({ isActive: false });
    expect(self.status).toBe(409);
    expect(self.body.error.code).toBe('CANNOT_CHANGE_SELF');
  });

  it('a deactivated platform admin is signed out at once', async () => {
    const support = await prisma.platformAdmin.findUnique({ where: { email: 'support@platform.test' } });
    const res = await api().patch(`/api/platform/admins/${support.id}`).set(bearer(platformToken)).send({ isActive: false });
    expect(res.status).toBe(200);
    expect((await api().get('/api/platform/stats').set(bearer(supportToken))).status).toBe(401);
  });

  it('platform admins are not school users and cannot sign in to a school', async () => {
    const res = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: 'owner@platform.test', password: 'Password123!' });
    expect(res.status).toBe(401);
  });

  it('changes a platform password and ends older platform sessions', async () => {
    await createPlatformAdmin({ email: 'pw@platform.test', role: 'admin' });
    const old = await platformLogin('pw@platform.test');
    const wrong = await api().post('/api/platform/auth/change-password').set(bearer(old)).send({ currentPassword: 'nope', newPassword: 'Changed123!' });
    expect(wrong.status).toBe(400);
    const res = await api().post('/api/platform/auth/change-password').set(bearer(old)).send({ currentPassword: 'Password123!', newPassword: 'Changed123!' });
    expect(res.status).toBe(200);
    expect((await api().get('/api/platform/auth/me').set(bearer(old))).status).toBe(401);
    expect((await api().get('/api/platform/auth/me').set(bearer(res.body.token))).status).toBe(200);
  });

  it('records the audit log', async () => {
    const res = await api().get('/api/platform/audit-log?action=plan.updated').set(bearer(platformToken));
    expect(res.status).toBe(200);
    expect(res.body.entries[0]).toMatchObject({ action: 'plan.updated', admin: { email: 'owner@platform.test' } });
  });
});
