import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const tokens = {};
let alpha;
const lv = {};

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  for (const l of await prisma.classLevel.findMany()) lv[l.name] = l.id;
});
beforeEach(async () => {
  await prisma.activityLog.deleteMany({});
  await prisma.promotion.deleteMany({});
  await prisma.classTransfer.deleteMany({});
  await prisma.enrollment.deleteMany({});
  await prisma.studentGuardian.deleteMany({});
  await prisma.student.deleteMany({});
  await prisma.guardian.deleteMany({});
  await prisma.classSubject.deleteMany({});
  await prisma.subjectOffering.deleteMany({});
  await prisma.schoolClass.deleteMany({});
  await prisma.term.deleteMany({});
  await prisma.academicYear.deleteMany({});
  await prisma.staff.deleteMany({});
  await prisma.subject.deleteMany({});
  await prisma.schoolLevel.deleteMany({});
  await prisma.schoolSettings.updateMany({ data: { registration: {}, phases: ['ecd', 'primary', 'secondary'] } });
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const A = () => ({
  get: (p) => api().get(p).set(as('admin')),
  post: (p, b) => api().post(p).set(as('admin')).send(b),
  put: (p, b) => api().put(p).set(as('admin')).send(b),
  del: (p) => api().delete(p).set(as('admin')),
});
const year = async (name, extra = {}) =>
  (await A().post('/api/academics/years', { name, startDate: `${name}-01-10`, endDate: `${name}-12-05`, ...extra })).body.year;
const klass = async (academicYearId, levelName, stream, capacity = 30, extra = {}) =>
  (await A().post('/api/academics/classes', { academicYearId, levelId: lv[levelName], stream, capacity, ...extra })).body.class;
const teacher = async (firstName) =>
  (await A().post('/api/staff', { firstName, lastName: 'Ncube', gender: 'female', phone: '0771000001', staffType: 'teaching', jobTitle: 'Teacher', employmentDate: '2027-01-09' })).body.staff;
const subject = async (name, code, phase = null) => (await A().post('/api/subjects', { name, code, phase })).body.subject;
const student = (firstName, yearName, levelName, stream) =>
  A().post('/api/students', {
    firstName, lastName: 'Moyo', gender: 'female', dateOfBirth: '2014-03-02', admissionDate: `${yearName}-01-12`,
    placement: { academicYear: yearName, levelId: lv[levelName], stream },
    guardians: [{ firstName: 'Rudo', lastName: 'Moyo', relationship: 'Mother', phone: '0771000001' }],
  });

describe('academic years', () => {
  it('creates a year with terms and refuses overlapping terms, names and dates', async () => {
    const bad = await A().post('/api/academics/years', {
      name: '2027', startDate: '2027-01-10', endDate: '2027-12-05',
      terms: [{ number: 1, name: 'T1', startDate: '2027-01-10', endDate: '2027-04-10' }, { number: 2, name: 'T2', startDate: '2027-04-01', endDate: '2027-08-01' }],
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.paths['terms.1.startDate']).toBeTruthy();

    const y = await year('2027', { terms: [{ number: 1, name: 'Term 1', startDate: '2027-01-10', endDate: '2027-04-10' }], currentTerm: 1 });
    expect(y.terms).toHaveLength(1);
    expect((await A().post('/api/academics/years', { name: '2027', startDate: '2030-01-10', endDate: '2030-12-05' })).body.error.code).toBe('ALREADY_EXISTS');
    expect((await A().post('/api/academics/years', { name: '2027/28', startDate: '2027-06-01', endDate: '2028-05-01' })).body.error.code).toBe('YEAR_OVERLAP');
  });

  it('keeps exactly one active year and mirrors it into Settings', async () => {
    const a = await year('2027', { terms: [{ number: 2, name: 'Term 2', startDate: '2027-05-01', endDate: '2027-08-01' }], currentTerm: 2 });
    const b = await year('2028');
    await A().post(`/api/academics/years/${a.id}/activate`);
    await A().post(`/api/academics/years/${b.id}/activate`);
    expect(await prisma.academicYear.count({ where: { schoolId: alpha.id, isCurrent: true } })).toBe(1);
    await A().post(`/api/academics/years/${a.id}/activate`);
    const s = await prisma.schoolSettings.findUnique({ where: { schoolId: alpha.id } });
    expect(s.registration).toMatchObject({ academicYear: '2027', defaultTerm: 'term_2' });
    // The database itself refuses a second active year.
    await expect(prisma.academicYear.update({ where: { id: b.id }, data: { isCurrent: true } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('archives only inactive years, and archived years take no classes or students', async () => {
    const a = await year('2027');
    const b = await year('2028');
    await A().post(`/api/academics/years/${a.id}/activate`);
    expect((await A().post(`/api/academics/years/${a.id}/archive`)).body.error.code).toBe('YEAR_ACTIVE');
    await A().post(`/api/academics/years/${b.id}/activate`);
    expect((await A().post(`/api/academics/years/${a.id}/archive`)).status).toBe(200);
    expect((await A().post('/api/academics/classes', { academicYearId: a.id, levelId: lv['Form 1'], capacity: 30 })).body.error.code).toBe('YEAR_ARCHIVED');
    expect((await student('Late', '2027', 'Form 1', 'A')).status).toBe(400);
  });
});

describe('grades and classes', () => {
  it('switches grades off (not while in use) and works out promotion order', async () => {
    const y = await year('2027');
    await A().post(`/api/academics/years/${y.id}/activate`);
    let r = await A().put(`/api/academics/levels/${lv['Form 6']}`, { isActive: false, graduates: false });
    expect(r.body.levels.find((l) => l.name === 'Form 5').nextLevelId).toBeNull();
    expect((await A().post('/api/academics/classes', { academicYearId: y.id, levelId: lv['Form 6'], capacity: 30 })).status).toBe(400);
    r = await A().put(`/api/academics/levels/${lv['Form 2']}`, { isActive: true, graduates: false, promotesToId: lv['Form 1'] });
    expect(r.status).toBe(400);
    await klass(y.id, 'Form 1', 'A');
    await student('Tariro', '2027', 'Form 1', 'A');
    r = await A().put(`/api/academics/levels/${lv['Form 1']}`, { isActive: false, graduates: false });
    expect(r.body.error.code).toBe('LEVEL_IN_USE');
  });

  it('names classes, refuses duplicates and enforces capacity everywhere', async () => {
    const y = await year('2027');
    const c = await klass(y.id, 'Form 1', 'a', 1);
    expect(c.name).toBe('Form 1A');
    expect((await A().post('/api/academics/classes', { academicYearId: y.id, levelId: lv['Form 1'], stream: 'A', capacity: 5 })).body.error.code).toBe('ALREADY_EXISTS');
    expect((await A().post('/api/academics/classes', { academicYearId: y.id, levelId: lv['Form 1'], stream: 'B', capacity: 501 })).status).toBe(400);
    const custom = await klass(y.id, 'Form 1', 'Blue', 30, { name: 'Bluebirds' });

    expect((await student('One', '2027', 'Form 1', 'A')).status).toBe(201);
    const full = await student('Two', '2027', 'Form 1', 'A');
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe('CLASS_FULL');
    // Placement reuses the custom-named class with that grade and stream.
    const blue = await student('Three', '2027', 'Form 1', 'Blue');
    const enr = await prisma.enrollment.findFirst({ where: { studentId: blue.body.student.id } });
    expect(enr.classId).toBe(custom.id);
    const move = await A().post(`/api/students/${blue.body.student.id}/transfer`, { academicYear: '2027', levelId: lv['Form 1'], stream: 'A' });
    expect(move.body.error.code).toBe('CLASS_FULL');

    expect((await A().put(`/api/academics/classes/${custom.id}`, { levelId: lv['Form 1'], stream: 'Blue', name: 'Bluebirds', capacity: 0 })).status).toBe(400);
    expect((await A().put(`/api/academics/classes/${custom.id}`, { levelId: lv['Form 2'], stream: 'Blue', name: 'Bluebirds', capacity: 30 })).status).toBe(400);
    expect((await A().post(`/api/academics/classes/${custom.id}/archive`)).body.error.code).toBe('CLASS_NOT_EMPTY');
  });

  it('lists a class with its students, subjects and teachers', async () => {
    const y = await year('2027');
    const c = await klass(y.id, 'Form 1', 'A');
    await student('Tariro', '2027', 'Form 1', 'A');
    const r = await A().get(`/api/academics/classes/${c.id}/students?q=tari`);
    expect(r.body).toMatchObject({ total: 1, students: [{ firstName: 'Tariro', guardian: { phone: '0771000001' } }] });
    const d = await A().get(`/api/academics/classes/${c.id}`);
    expect(d.body.class).toMatchObject({ enrolled: 1, gender: { female: 1, male: 0 } });
  });
});

describe('subjects and allocations', () => {
  it('offers subjects per grade and year, and deletes only unused subjects', async () => {
    const y = await year('2027');
    const maths = await subject('Mathematics', 'MATH', 'secondary');
    const art = await subject('Art', 'ART');
    let r = await A().put(`/api/subjects/${maths.id}/offerings`, { academicYearId: y.id, levels: [{ levelId: lv['Form 1'], isCompulsory: true }, { levelId: lv['Form 2'], isCompulsory: false }] });
    expect(r.body.subjects.find((s) => s.id === maths.id).levels).toHaveLength(2);
    r = await A().put(`/api/subjects/${maths.id}/offerings`, { academicYearId: y.id, levels: [{ levelId: lv['Grade 3'] }] });
    expect(r.status).toBe(400);
    expect((await A().del(`/api/subjects/${maths.id}`)).body.error.code).toBe('SUBJECT_IN_USE');
    expect((await A().del(`/api/subjects/${art.id}`)).status).toBe(200);
  });

  it('allocates teachers, skips duplicates and needs replace to take over', async () => {
    const y = await year('2027');
    const a = await klass(y.id, 'Form 1', 'A');
    const b = await klass(y.id, 'Form 1', 'B');
    const [t1, t2] = [await teacher('Ruth'), await teacher('Chipo')];
    const maths = await subject('Mathematics', 'MATH');
    let r = await A().post('/api/academics/allocations', { teacherId: t1.id, classIds: [a.id, b.id], subjectIds: [maths.id] });
    expect(r.body).toMatchObject({ added: 2, offeringsAdded: 1 });
    r = await A().post('/api/academics/allocations', { teacherId: t1.id, classIds: [a.id], subjectIds: [maths.id] });
    expect(r.body).toMatchObject({ added: 0, skipped: 1 });
    r = await A().post('/api/academics/allocations', { teacherId: t2.id, classIds: [a.id], subjectIds: [maths.id] });
    expect(r.body.error.code).toBe('ASSIGNMENT_TAKEN');
    r = await A().post('/api/academics/allocations', { teacherId: t2.id, classIds: [a.id], subjectIds: [maths.id], replace: true });
    expect(r.body.replaced).toBe(1);
    r = await A().get(`/api/academics/allocations?academicYearId=${y.id}`);
    expect(r.body.total).toBe(2);
    expect(r.body.rows[0]).toMatchObject({ teacher: { staffNumber: expect.any(String) }, subject: { code: 'MATH' }, stream: expect.any(String) });

    await A().put(`/api/academics/classes/${a.id}/class-teacher`, { staffId: t1.id });
    r = await A().put(`/api/academics/classes/${a.id}/class-teacher`, { staffId: t2.id });
    expect(r.body.error.code).toBe('CLASS_TEACHER_TAKEN');
    r = await A().put(`/api/academics/classes/${a.id}/class-teacher`, { staffId: t2.id, replace: true });
    expect(r.body.class.classTeacher.id).toBe(t2.id);
  });
});

describe('promotion', () => {
  async function setUp() {
    const y1 = await year('2027');
    const y2 = await year('2028');
    await A().post(`/api/academics/years/${y1.id}/activate`);
    await klass(y1.id, 'Form 1', 'A', 5);
    const f2 = await klass(y2.id, 'Form 2', 'A', 1);
    const f1 = await klass(y2.id, 'Form 1', 'A', 30);
    const ids = [];
    for (const n of ['Anesu', 'Bongi', 'Chido']) ids.push((await student(n, '2027', 'Form 1', 'A')).body.student.id);
    return { y1, y2, f1, f2, ids };
  }

  it('previews without saving, checks capacity and rules, then saves history', async () => {
    const { y1, y2, f1, f2, ids } = await setUp();
    const cands = await A().get(`/api/academics/promotion?fromYearId=${y1.id}&toYearId=${y2.id}`);
    expect(cands.body.groups[0].suggestion).toMatchObject({ outcome: 'promoted', toClassId: f2.id });

    let decisions = [
      { studentId: ids[0], outcome: 'promoted', toClassId: f2.id },
      { studentId: ids[1], outcome: 'promoted', toClassId: f2.id },
      { studentId: ids[2], outcome: 'withdrawn' },
    ];
    let r = await A().post('/api/academics/promotion', { fromYearId: y1.id, toYearId: y2.id, decisions, dryRun: true });
    expect(r.body.ok).toBe(false);
    expect(r.body.problems.some((p) => /capacity/.test(p.message))).toBe(true);
    r = await A().post('/api/academics/promotion', { fromYearId: y1.id, toYearId: y2.id, decisions, dryRun: false });
    expect(r.body.error.code).toBe('PROMOTION_INVALID');
    expect(await prisma.promotion.count()).toBe(0);

    decisions[1] = { studentId: ids[1], outcome: 'repeated', toClassId: f2.id };
    r = await A().post('/api/academics/promotion', { fromYearId: y1.id, toYearId: y2.id, decisions, dryRun: true });
    expect(r.body.problems[0].message).toMatch(/repeating/i);

    decisions[1] = { studentId: ids[1], outcome: 'repeated', toClassId: f1.id };
    r = await A().post('/api/academics/promotion', { fromYearId: y1.id, toYearId: y2.id, decisions, dryRun: false });
    expect(r.body).toMatchObject({ ok: true, saved: 3, counts: { promoted: 1, repeated: 1, withdrawn: 1 } });

    // Old enrolments untouched; new ones added; the leaver archived.
    expect(await prisma.enrollment.count({ where: { academicYearId: y1.id } })).toBe(3);
    expect(await prisma.enrollment.count({ where: { academicYearId: y2.id } })).toBe(2);
    const gone = await prisma.student.findUnique({ where: { id: ids[2] } });
    expect(gone).toMatchObject({ status: 'withdrawn', archivedAt: expect.any(Date) });

    decisions = [{ studentId: ids[0], outcome: 'promoted', toClassId: f2.id }];
    r = await A().post('/api/academics/promotion', { fromYearId: y1.id, toYearId: y2.id, decisions, dryRun: true });
    expect(r.body.problems[0].message).toMatch(/Already promoted/);
    r = await A().get('/api/academics/promotion/history');
    expect(r.body).toMatchObject({ total: 3, batches: [{ total: 3 }] });
  });

  it('refuses an earlier or archived target year', async () => {
    const { y1, y2 } = await setUp();
    expect((await A().get(`/api/academics/promotion?fromYearId=${y2.id}&toYearId=${y1.id}`)).body.error.code).toBe('YEAR_ORDER');
    await A().post(`/api/academics/years/${y2.id}/archive`);
    expect((await A().get(`/api/academics/promotion?fromYearId=${y1.id}&toYearId=${y2.id}`)).body.error.code).toBe('YEAR_ARCHIVED');
  });
});

describe('access', () => {
  it('lets teachers view, keeps changes and promotion for admins, and bursars out', async () => {
    const y = await year('2027');
    expect((await api().get('/api/academics/overview').set(as('teacher'))).status).toBe(200);
    expect((await api().get('/api/subjects').set(as('teacher'))).status).toBe(200);
    expect((await api().post('/api/academics/classes').set(as('teacher')).send({ academicYearId: y.id, levelId: lv['Form 1'], capacity: 30 })).status).toBe(403);
    expect((await api().get(`/api/academics/promotion/history`).set(as('teacher'))).status).toBe(403);
    expect((await api().get('/api/academics/overview').set(as('bursar'))).status).toBe(403);
  });

  it("never shows another school's classes or years", async () => {
    const y = await year('2027');
    const c = await klass(y.id, 'Form 1', 'A');
    expect((await api().get(`/api/academics/classes/${c.id}`).set(bearer(tokens.betaAdmin))).status).toBe(404);
    expect((await api().post(`/api/academics/years/${y.id}/activate`).set(bearer(tokens.betaAdmin))).status).toBe(404);
    const r = await api().post('/api/academics/classes').set(bearer(tokens.betaAdmin)).send({ academicYearId: y.id, levelId: lv['Form 1'], capacity: 30 });
    expect(r.status).toBe(404);
  });
});

describe('school sections (ECD, primary, secondary)', () => {
  const plain = { name: 'Alpha School', currency: 'USD' };

  it('lets a school run only some sections and hides the other grades everywhere', async () => {
    const y = await year('2027');
    await A().post(`/api/academics/years/${y.id}/activate`);
    let r = await A().put('/api/settings', { ...plain, phases: ['primary', 'ecd'] });
    expect(r.body.settings.phases).toEqual(['ecd', 'primary']);
    expect((await A().put('/api/settings', { ...plain, phases: [] })).status).toBe(400);

    r = await A().get('/api/academics/levels');
    const L = Object.fromEntries(r.body.levels.map((l) => [l.name, l]));
    expect(L['ECD B'].nextLevelId).toBe(L['Grade 1'].id);
    expect(L['Grade 7'].nextLevelId).toBeNull();
    expect(L['Form 1']).toMatchObject({ offered: false, isActive: false });

    expect((await klass(y.id, 'ECD A', 'B')).name).toBe('ECD A B');
    expect((await A().post('/api/academics/classes', { academicYearId: y.id, levelId: lv['Form 1'], capacity: 30 })).status).toBe(400);
    expect((await A().put(`/api/academics/levels/${lv['Form 1']}`, { isActive: true, graduates: false })).body.error.code).toBe('PHASE_NOT_OFFERED');
    expect((await student('Tapi', '2027', 'Form 1', 'A')).status).toBe(400);
    const opts = await A().get('/api/students/options');
    expect(opts.body.options.levels.map((l) => l.phase)).not.toContain('secondary');
  });

  it('refuses to drop a section that has students this year', async () => {
    const y = await year('2027');
    await A().post(`/api/academics/years/${y.id}/activate`);
    await A().put('/api/settings', { ...plain, phases: ['ecd', 'primary'] });
    await klass(y.id, 'ECD A', null);
    expect((await student('Tino', '2027', 'ECD A', null)).status).toBe(201);
    const r = await A().put('/api/settings', { ...plain, phases: ['primary'] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PHASE_IN_USE');
    await A().put('/api/settings', { ...plain, phases: ['ecd', 'primary', 'secondary'] });
  });

  it('keeps ECD subjects in ECD grades', async () => {
    const y = await year('2027');
    const play = await subject('Play', 'PLAY', 'ecd');
    expect(play.phase).toBe('ecd');
    expect((await A().put(`/api/subjects/${play.id}/offerings`, { academicYearId: y.id, levels: [{ levelId: lv['ECD A'] }] })).status).toBe(200);
    expect((await A().put(`/api/subjects/${play.id}/offerings`, { academicYearId: y.id, levels: [{ levelId: lv['Grade 1'] }] })).status).toBe(400);
  });
});
