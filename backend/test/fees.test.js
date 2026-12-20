import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

// Fees & Payments: one year, two classes, three students, a parent of two of them; tests run in order.
const tokens = {};
const lv = {};
const s = {};
const today = new Date().toISOString().slice(0, 10);

const as = (role) => (req) => req.set(bearer(tokens[role]));
const A = as('admin');
const B = as('bursar');

beforeAll(async () => {
  await resetDb();
  const alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  const users = await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher', 'parent', 'student']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  for (const l of await prisma.classLevel.findMany()) lv[l.name] = l.id;

  s.year = (await A(api().post('/api/academics/years')).send({ name: '2026', startDate: '2026-01-12', endDate: '2026-12-31', terms: [{ number: 1, name: 'Term 1', startDate: '2026-01-12', endDate: '2026-04-30' }, { number: 2, name: 'Term 2', startDate: '2026-05-04', endDate: '2026-12-31' }] })).body.year;
  await A(api().post(`/api/academics/years/${s.year.id}/activate`));
  const opts = await A(api().get(`/api/fees/options?academicYearId=${s.year.id}`));
  [s.term1, s.term2] = opts.body.years.find((y) => y.id === s.year.id).terms;
  s.f1a = (await A(api().post('/api/academics/classes')).send({ academicYearId: s.year.id, levelId: lv['Form 1'], stream: 'A', capacity: 30 })).body.class;
  s.f1b = (await A(api().post('/api/academics/classes')).send({ academicYearId: s.year.id, levelId: lv['Form 1'], stream: 'B', capacity: 30 })).body.class;
  let phone = 779100000;
  const mk = async (firstName, stream) => {
    const r = await A(api().post('/api/students')).send({ firstName, lastName: 'Test', gender: 'female', dateOfBirth: '2012-05-05', admissionDate: '2026-01-12', placement: { academicYear: '2026', levelId: lv['Form 1'], stream }, guardians: [{ firstName: `${firstName}mum`, lastName: 'Test', relationship: 'Mother', phone: `0${phone++}` }] });
    return r.body.student ?? r.body;
  };
  s.anesu = await mk('Anesu', 'A');
  s.bongi = await mk('Bongi', 'B');
  s.cara = await mk('Cara', 'B');
  // The parent account becomes Anesu's and Bongi's guardian; the student account is Cara.
  const g = await prisma.studentGuardian.findFirst({ where: { studentId: s.anesu.id }, select: { guardianId: true } });
  await prisma.guardian.update({ where: { id: g.guardianId }, data: { userId: users.parent.id } });
  await prisma.studentGuardian.create({ data: { schoolId: alpha.id, studentId: s.bongi.id, guardianId: g.guardianId, relationship: 'Mother' } });
  await prisma.student.update({ where: { id: s.cara.id }, data: { userId: users.student.id } });
  s.betaStudent = await prisma.student.create({ data: { schoolId: beta.id, admissionNumber: 'B-1', firstName: 'Other', lastName: 'School', gender: 'male', dateOfBirth: new Date('2012-01-01'), admissionDate: new Date('2026-01-12') } });
});
afterAll(() => prisma.$disconnect());

describe('settings, fee items and structures', () => {
  it('only staff open fees; only admins change settings', async () => {
    expect((await api().get('/api/fees/options').set(bearer(tokens.teacher))).status).toBe(403);
    expect((await B(api().put('/api/fees/settings')).send({ currencies: ['USD'] })).status).toBe(403);
    const r = await A(api().put('/api/fees/settings')).send({ currencies: ['USD', 'ZWG'] });
    expect(r.status).toBe(200);
    expect(r.body.settings.allowedCurrencies).toEqual(['USD', 'ZWG']);
  });

  it('creates fee items; refuses duplicates and unknown currencies', async () => {
    const t = await A(api().post('/api/fees/items')).send({ name: 'Tuition', category: 'tuition', currency: 'USD', defaultAmountCents: 15000 });
    expect(t.status).toBe(201);
    s.tuition = t.body.item;
    expect((await A(api().post('/api/fees/items')).send({ name: 'tuition', currency: 'USD' })).body.error.code).toBe('FEE_ITEM_EXISTS');
    expect((await A(api().post('/api/fees/items')).send({ name: 'Library', currency: 'EUR' })).status).toBe(400);
    s.exam = (await B(api().post('/api/fees/items')).send({ name: 'Examination', category: 'examination', currency: 'USD' })).body.item;
    s.bus = (await A(api().post('/api/fees/items')).send({ name: 'Transport', category: 'transport', currency: 'USD' })).body.item;
    s.levy = (await A(api().post('/api/fees/items')).send({ name: 'Levy', category: 'development', currency: 'ZWG' })).body.item;
    expect(s.exam.id).toBeTruthy();
  });

  it('builds a structure for a grade; refuses grade + class together', async () => {
    const r = await A(api().post('/api/fees/structures')).send({ name: 'Form 1', termId: s.term2.id, levelId: lv['Form 1'], currency: 'USD', dueDate: '2026-12-31', items: [{ feeItemId: s.tuition.id, amountCents: 15000 }, { feeItemId: s.exam.id, amountCents: 2000 }, { feeItemId: s.bus.id, amountCents: 3000, isOptional: true }] });
    expect(r.status).toBe(201);
    expect(r.body.structure).toMatchObject({ totalCents: 17000, optionalCents: 3000, locked: false });
    s.st = r.body.structure;
    const bad = await A(api().post('/api/fees/structures')).send({ name: 'X', termId: s.term2.id, levelId: lv['Form 1'], classId: s.f1a.id, currency: 'USD', items: [{ feeItemId: s.tuition.id, amountCents: 1 }] });
    expect(bad.status).toBe(400);
    s.stZ = (await A(api().post('/api/fees/structures')).send({ name: 'Levy 1B', termId: s.term2.id, classId: s.f1b.id, currency: 'ZWG', items: [{ feeItemId: s.levy.id, amountCents: 50000 }] })).body.structure;
  });
});

describe('invoices', () => {
  it('previews without saving, then invoices enrolled students once', async () => {
    const p = await B(api().post('/api/fees/invoices/generate')).send({ structureId: s.st.id, dryRun: true });
    expect(p.body.preview.counts).toMatchObject({ create: 3, skip: 0 });
    expect(p.body.preview.grandTotalCents).toBe(51000);
    expect(await prisma.invoice.count()).toBe(0);
    const g = await B(api().post('/api/fees/invoices/generate')).send({ structureId: s.st.id, dryRun: false, issue: true });
    expect(g.status).toBe(201);
    expect(g.body.created).toBe(3);
    const again = await B(api().post('/api/fees/invoices/generate')).send({ structureId: s.st.id, dryRun: false, issue: true });
    expect(again.body.error.code).toBe('NOTHING_TO_INVOICE');
    const extra = await B(api().post('/api/fees/invoices/generate')).send({ structureId: s.st.id, dryRun: true, allowAdditional: true, scope: 'students', studentIds: [s.anesu.id] });
    expect(extra.body.preview.counts.additional).toBe(1);
    await A(api().post('/api/fees/invoices/generate')).send({ structureId: s.stZ.id, dryRun: false, issue: true });
    const list = await A(api().get('/api/fees/invoices'));
    const numbers = list.body.invoices.map((i) => i.invoiceNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(list.body.totals.map((t) => t.currency).sort()).toEqual(['USD', 'ZWG']);
    s.invA = list.body.invoices.find((i) => i.student.id === s.anesu.id && i.currency === 'USD');
    s.invB = list.body.invoices.find((i) => i.student.id === s.bongi.id && i.currency === 'USD');
  });

  it('locks the fees of an invoiced structure but allows renaming and copying', async () => {
    const body = { name: 'Form 1', termId: s.term2.id, levelId: lv['Form 1'], currency: 'USD', dueDate: '2026-12-31', items: [{ feeItemId: s.tuition.id, amountCents: 1 }] };
    expect((await A(api().put(`/api/fees/structures/${s.st.id}`)).send(body)).body.error.code).toBe('FEE_STRUCTURE_LOCKED');
    const copy = await A(api().post(`/api/fees/structures/${s.st.id}/copy`)).send({ termId: s.term1.id });
    expect(copy.status).toBe(201);
    expect(copy.body.structure.locked).toBe(false);
  });

  it('marks an invoice past its due date overdue (computed, not stored)', async () => {
    const r = await A(api().post('/api/fees/invoices')).send({ studentId: s.cara.id, termId: s.term2.id, currency: 'USD', items: [{ description: 'Trip', amountCents: 1000 }], issueDate: '2026-01-20', dueDate: '2026-02-01', issue: true });
    expect(r.status).toBe(201);
    expect(r.body.invoice.status).toBe('overdue');
    expect(r.body.invoice.storedStatus).toBe('issued');
    s.trip = r.body.invoice;
  });
});

describe('payments and receipts', () => {
  it('records full and partial payments with unique receipts', async () => {
    const full = await B(api().post('/api/fees/payments')).send({ studentId: s.anesu.id, currency: 'USD', amountCents: 17000, method: 'cash', paidAt: today });
    expect(full.status).toBe(201);
    expect(full.body.receipt.allocations[0]).toMatchObject({ invoiceBalanceCents: 0, invoiceStatus: 'paid' });
    expect(full.body.receipt.receivedBy).toBeTruthy();
    const part = await B(api().post('/api/fees/payments')).send({ studentId: s.bongi.id, currency: 'USD', amountCents: 5000, method: 'mobile_money', reference: 'MM-1', paidAt: today });
    expect(part.body.receipt.allocations[0]).toMatchObject({ invoiceBalanceCents: 12000, invoiceStatus: 'partially_paid' });
    expect(part.body.receipt.receiptNumber).not.toBe(full.body.receipt.receiptNumber);
    s.rcptB = part.body.receipt;
  });

  it('refuses overpayments, zero amounts, duplicate references and mixed currencies', async () => {
    const pay = (body) => B(api().post('/api/fees/payments')).send({ studentId: s.bongi.id, currency: 'USD', method: 'cash', paidAt: today, ...body });
    expect((await pay({ amountCents: 999999 })).body.error.code).toBe('OVERPAYMENT');
    expect((await pay({ amountCents: 0 })).status).toBe(400);
    expect((await pay({ amountCents: 100, method: 'mobile_money', reference: 'mm-1' })).body.error.code).toBe('DUPLICATE_REFERENCE');
    expect((await pay({ amountCents: 100, method: 'bank_transfer' })).status).toBe(400);
    expect((await pay({ currency: 'ZWG', amountCents: 100, allocations: [{ invoiceId: s.invB.id, amountCents: 100 }] })).status).toBe(400);
    expect((await B(api().post('/api/fees/payments')).send({ studentId: s.anesu.id, currency: 'ZWG', amountCents: 100, method: 'cash', paidAt: today })).body.error.code).toBe('NOTHING_OWED');
  });

  it('lets only one of two simultaneous full payments through', async () => {
    const body = { studentId: s.bongi.id, currency: 'USD', amountCents: 12000, method: 'cash', paidAt: today };
    const res = await Promise.all([B(api().post('/api/fees/payments')).send(body), A(api().post('/api/fees/payments')).send(body)]);
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    s.race = res.find((r) => r.status === 201).body.receipt;
  });

  it('reverses a payment (admins only), keeping the receipt', async () => {
    expect((await B(api().post(`/api/fees/payments/${s.race.id}/reverse`)).send({ reason: 'x' })).status).toBe(403);
    const r = await A(api().post(`/api/fees/payments/${s.race.id}/reverse`)).send({ reason: 'Recorded twice' });
    expect(r.body.receipt).toMatchObject({ voided: true, voidReason: 'Recorded twice' });
    expect((await A(api().post(`/api/fees/payments/${s.race.id}/reverse`)).send({ reason: 'again' })).body.error.code).toBe('PAYMENT_REVERSED');
    const inv = await A(api().get(`/api/fees/invoices/${s.invB.id}`));
    expect(inv.body.invoice).toMatchObject({ balanceCents: 12000, status: 'partially_paid' });
  });

  it('finds receipts by number, reference and student', async () => {
    expect((await B(api().get('/api/fees/payments?q=MM-1'))).body.payments).toHaveLength(1);
    expect((await B(api().get(`/api/fees/payments?q=${s.rcptB.receiptNumber}`))).body.payments).toHaveLength(1);
  });
});

describe('adjustments, statements and balances', () => {
  it('bursar requests, admin approves and reverses', async () => {
    const req = await B(api().post('/api/fees/adjustments')).send({ invoiceId: s.invB.id, kind: 'bursary', amountCents: 2000, reason: 'Bursary' });
    expect(req.body.adjustment.status).toBe('pending');
    expect((await B(api().post(`/api/fees/adjustments/${req.body.adjustment.id}/approve`)).send({})).status).toBe(403);
    expect((await A(api().post(`/api/fees/adjustments/${req.body.adjustment.id}/approve`)).send({})).body.adjustment.status).toBe('approved');
    expect((await A(api().get(`/api/fees/invoices/${s.invB.id}`))).body.invoice).toMatchObject({ totalCents: 17000, adjustmentCents: 2000, balanceCents: 10000 });
    expect((await A(api().post('/api/fees/adjustments')).send({ invoiceId: s.invB.id, kind: 'waiver', amountCents: 999999, reason: 'x' })).body.error.code).toBe('ADJUSTMENT_TOO_LARGE');
    expect((await A(api().post(`/api/fees/adjustments/${req.body.adjustment.id}/reverse`)).send({ reason: 'Error' })).body.adjustment.status).toBe('reversed');
  });

  it('statement balances per currency', async () => {
    const st = await A(api().get(`/api/fees/students/${s.bongi.id}/statement`));
    const usd = st.body.accounts.find((a) => a.currency === 'USD');
    expect(usd.closingCents).toBe(12000);
    expect(st.body.accounts.find((a) => a.currency === 'ZWG').closingCents).toBe(50000);
    const later = await A(api().get(`/api/fees/students/${s.bongi.id}/statement?from=2099-01-01`));
    expect(later.body.accounts.find((a) => a.currency === 'USD')).toMatchObject({ openingCents: 12000, entries: [] });
  });

  it('balances never combine currencies', async () => {
    const r = await B(api().get('/api/fees/balances'));
    const rows = r.body.rows.filter((x) => x.student.id === s.bongi.id);
    expect(rows.map((x) => x.currency).sort()).toEqual(['USD', 'ZWG']);
    expect(r.body.rows.some((x) => x.student.id === s.anesu.id)).toBe(false);
  });

  it('cancels only with a reason, only for admins, never with payments', async () => {
    expect((await B(api().post(`/api/fees/invoices/${s.trip.id}/cancel`)).send({ reason: 'x' })).status).toBe(403);
    expect((await A(api().post(`/api/fees/invoices/${s.invA.id}/cancel`)).send({ reason: 'x' })).body.error.code).toBe('INVOICE_HAS_PAYMENTS');
    expect((await A(api().post(`/api/fees/invoices/${s.trip.id}/cancel`)).send({})).status).toBe(400);
    expect((await A(api().post(`/api/fees/invoices/${s.trip.id}/cancel`)).send({ reason: 'Called off' })).body.invoice.status).toBe('cancelled');
  });
});

describe('families, reminders and isolation', () => {
  it('parents see only their own children, read-only', async () => {
    const me = await api().get('/api/fees/me').set(bearer(tokens.parent));
    expect(me.body.people.map((p) => p.id).sort()).toEqual([s.anesu.id, s.bongi.id].sort());
    expect((await api().get(`/api/fees/students/${s.cara.id}/statement`).set(bearer(tokens.parent))).status).toBe(404);
    expect((await api().get(`/api/fees/invoices/${s.trip.id}`).set(bearer(tokens.parent))).status).toBe(404);
    expect((await api().get('/api/fees/invoices').set(bearer(tokens.parent))).status).toBe(403);
    expect((await api().post('/api/fees/payments').set(bearer(tokens.parent)).send({})).status).toBe(403);
  });

  it('students see fees only when the school allows', async () => {
    expect((await api().get('/api/fees/me').set(bearer(tokens.student))).body).toMatchObject({ people: [], studentsHidden: true });
    await A(api().put('/api/fees/settings')).send({ currencies: ['USD', 'ZWG'], studentsSeeFees: true });
    const me = await api().get('/api/fees/me').set(bearer(tokens.student));
    expect(me.body.people.map((p) => p.id)).toEqual([s.cara.id]);
  });

  it('parents see fees only while the school allows it; staff always do', async () => {
    await A(api().put('/api/fees/settings')).send({ currencies: ['USD', 'ZWG'], guardiansSeeFees: false });
    expect((await api().get('/api/fees/me').set(bearer(tokens.parent))).body).toMatchObject({ people: [], guardiansHidden: true });
    expect((await api().get(`/api/fees/students/${s.anesu.id}/statement`).set(bearer(tokens.parent))).status).toBe(404);
    expect((await A(api().get(`/api/fees/students/${s.anesu.id}/statement`))).status).toBe(200);
    expect((await api().put('/api/fees/settings').set(bearer(tokens.bursar)).send({ guardiansSeeFees: true })).status).toBe(403);
    await A(api().put('/api/fees/settings')).send({ currencies: ['USD', 'ZWG'], guardiansSeeFees: true });
    expect((await api().get('/api/fees/me').set(bearer(tokens.parent))).body.people.length).toBe(2);
  });

  it('sends each reminder once', async () => {
    await A(api().post('/api/fees/invoices')).send({ studentId: s.anesu.id, termId: s.term2.id, currency: 'USD', items: [{ description: 'Uniform', amountCents: 500 }], issueDate: '2026-01-20', dueDate: '2026-02-01', issue: true });
    const first = await A(api().post('/api/fees/reminders')).send({ dryRun: false });
    expect(first.body.notified).toBeGreaterThan(0);
    const second = await A(api().post('/api/fees/reminders')).send({ dryRun: false });
    expect(second.body).toMatchObject({ overdue: 0, notified: 0 });
  });

  it('bursar fee-structure access follows the school setting', async () => {
    await A(api().put('/api/fees/settings')).send({ currencies: ['USD', 'ZWG'], bursarManagesFees: false });
    expect((await B(api().post('/api/fees/items')).send({ name: 'Sports', currency: 'USD' })).status).toBe(403);
    expect((await A(api().put('/api/fees/settings')).send({ currencies: ['USD'] })).body.error.code).toBe('CURRENCY_IN_USE');
  });

  it("never reaches another school's records", async () => {
    expect((await A(api().post('/api/fees/payments')).send({ studentId: s.betaStudent.id, currency: 'USD', amountCents: 100, method: 'cash', paidAt: today })).status).toBe(400);
    expect((await A(api().get(`/api/fees/students/${s.betaStudent.id}/statement`))).status).toBe(404);
    const beta = await api().get('/api/fees/invoices').set(bearer(tokens.betaAdmin));
    expect(beta.body.invoices).toHaveLength(0);
    expect((await api().get(`/api/fees/invoices/${s.invA.id}`).set(bearer(tokens.betaAdmin))).status).toBe(404);
  });

  it('keeps student fee payments apart from platform subscription payments', async () => {
    expect(await prisma.subscriptionPayment.count()).toBe(0);
  });
});
