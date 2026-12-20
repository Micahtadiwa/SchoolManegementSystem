import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

const tokens = {};
let alpha;
let users;
const lv = {};

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  users = await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher', 'parent', 'student']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  for (const l of await prisma.classLevel.findMany()) lv[l.name] = l.id;
});
beforeEach(async () => {
  await prisma.notification.deleteMany({});
  await prisma.reportCard.deleteMany({});
  await prisma.gradeBand.deleteMany({});
  await prisma.exam.deleteMany({});
  await prisma.activityLog.deleteMany({});
  await prisma.attendanceRecord.deleteMany({});
  await prisma.classTransfer.deleteMany({});
  await prisma.enrollment.deleteMany({});
  await prisma.studentGuardian.deleteMany({});
  await prisma.student.deleteMany({});
  await prisma.guardian.deleteMany({});
  await prisma.classSubject.deleteMany({});
  await prisma.subjectOffering.deleteMany({});
  await prisma.schoolClass.deleteMany({});
  await prisma.subject.deleteMany({});
  await prisma.term.deleteMany({});
  await prisma.academicYear.deleteMany({});
  await prisma.staff.deleteMany({});
  await prisma.schoolSettings.updateMany({ data: { registration: {} } });
});
afterAll(() => prisma.$disconnect());

const as = (role) => bearer(tokens[role]);
const call = (role) => ({
  get: (p) => api().get(p).set(as(role)),
  put: (p, b) => api().put(p).set(as(role)).send(b),
  post: (p, b) => api().post(p).set(as(role)).send(b),
});
const A = () => call('admin');
const T = () => call('teacher');
const P = () => call('parent');

const SCALE = [
  { grade: 'A', minScore: 80, maxScore: 100, remark: 'Distinction', isPass: true },
  { grade: 'B', minScore: 70, maxScore: 79, isPass: true },
  { grade: 'C', minScore: 50, maxScore: 69, isPass: true },
  { grade: 'U', minScore: 0, maxScore: 49, isPass: false },
];

/**
 * Form 1A with Anesu (the parent's child), Bongi, Cara, Dudu; Maths (out of 50,
 * taught by the demo teacher, who is also class teacher) and English (out of 100,
 * another teacher). A quick assessment open for marks.
 */
async function setUp() {
  const year = (await A().post('/api/academics/years', { name: '2026', startDate: '2026-01-10', endDate: '2026-12-05', terms: [{ number: 1, name: 'Term 1', startDate: '2026-01-10', endDate: '2026-04-10' }] })).body.year;
  await A().post(`/api/academics/years/${year.id}/activate`);
  const term = await prisma.term.findFirst({ where: { academicYearId: year.id } });
  const f1a = (await A().post('/api/academics/classes', { academicYearId: year.id, levelId: lv['Form 1'], stream: 'A', capacity: 30 })).body.class;
  const maths = (await A().post('/api/subjects', { name: 'Mathematics', code: 'MAT', phase: 'secondary' })).body.subject;
  const english = (await A().post('/api/subjects', { name: 'English', code: 'ENG', phase: 'secondary' })).body.subject;
  const add = async (firstName, n) =>
    (await A().post('/api/students', {
      firstName, lastName: 'Moyo', gender: 'female', dateOfBirth: '2013-03-02', admissionDate: '2026-01-12',
      placement: { academicYear: '2026', levelId: lv['Form 1'], stream: 'A' },
      guardians: [{ firstName: `${firstName}mum`, lastName: 'Moyo', relationship: 'Mother', phone: `077200009${n}` }],
    })).body.student;
  const s = { anesu: await add('Anesu', 1), bongi: await add('Bongi', 2), cara: await add('Cara', 3), dudu: await add('Dudu', 4) };
  const teacher = await prisma.staff.create({ data: { schoolId: alpha.id, staffNumber: 'T-1', firstName: 'Tendai', lastName: 'Ncube', jobTitle: 'Teacher', userId: users.teacher.id } });
  const other = await prisma.staff.create({ data: { schoolId: alpha.id, staffNumber: 'T-2', firstName: 'Rudo', lastName: 'Dube', jobTitle: 'Teacher' } });
  await A().post('/api/academics/allocations', { teacherId: teacher.id, classIds: [f1a.id], subjectIds: [maths.id] });
  await A().post('/api/academics/allocations', { teacherId: other.id, classIds: [f1a.id], subjectIds: [english.id] });
  await prisma.schoolClass.update({ where: { id: f1a.id }, data: { classTeacherId: teacher.id } });
  const link = await prisma.studentGuardian.findFirst({ where: { studentId: s.anesu.id } });
  await prisma.guardian.update({ where: { id: link.guardianId }, data: { userId: users.parent.id } });
  await A().put('/api/results/grading', { phase: null, bands: SCALE });
  const created = await A().post('/api/results/assessments', { name: 'Midterm', type: 'midterm', termId: term.id, date: '2026-03-02', classIds: [f1a.id], subjects: [{ subjectId: maths.id, maxMark: 50 }, { subjectId: english.id, maxMark: 100 }] });
  const papers = await prisma.examPaper.findMany({ where: { examId: created.body.examId } });
  return { year, term, f1a, maths, english, s, examId: created.body.examId, pMaths: papers.find((p) => p.subjectId === maths.id), pEng: papers.find((p) => p.subjectId === english.id) };
}

describe('Grading scale', () => {
  it('saves a contiguous 0–100 scale and refuses gaps', async () => {
    expect((await A().put('/api/results/grading', { phase: null, bands: SCALE })).status).toBe(200);
    const gap = await A().put('/api/results/grading', { phase: null, bands: [{ grade: 'A', minScore: 60, maxScore: 100 }, { grade: 'U', minScore: 0, maxScore: 50 }] });
    expect(gap.status).toBe(400);
  });
  it('is admin only', async () => {
    expect((await T().put('/api/results/grading', { phase: null, bands: SCALE })).status).toBe(403);
  });
});

describe('Marks entry', () => {
  it('lets the subject teacher enter marks while open and grades them on the server', async () => {
    const x = await setUp();
    const res = await T().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'scored', score: 40 }, { studentId: x.s.dudu.id, state: 'absent' }] });
    expect(res.status).toBe(200);
    const anesu = res.body.sheet.students.find((r) => r.id === x.s.anesu.id);
    expect(anesu.grade).toBe('A');
    expect(res.body.sheet.summary.missing).toBe(2);
  });
  it('refuses marks above the maximum and negative marks', async () => {
    const x = await setUp();
    expect((await T().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'scored', score: 51 }] })).status).toBe(400);
    expect((await T().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'scored', score: -1 }] })).status).toBe(400);
  });
  it('keeps "not entered" apart from zero', async () => {
    const x = await setUp();
    const res = await A().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'scored', score: 0 }] });
    const rows = res.body.sheet.students;
    expect(rows.find((r) => r.id === x.s.anesu.id)).toMatchObject({ state: 'scored', score: 0 });
    expect(rows.find((r) => r.id === x.s.bongi.id)).toMatchObject({ state: 'missing', score: null });
    expect(await prisma.mark.count({ where: { studentId: x.s.bongi.id } })).toBe(0);
  });
  it('refuses a teacher who does not teach the subject', async () => {
    const x = await setUp();
    expect((await T().put('/api/results/marks', { paperId: x.pEng.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'scored', score: 50 }] })).status).toBe(403);
  });
  it('refuses marks once the results are completed', async () => {
    const x = await setUp();
    await A().post(`/api/results/exams/${x.examId}/status`, { action: 'complete' });
    const res = await T().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'scored', score: 30 }] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('RESULTS_NOT_OPEN');
  });
});

describe('Positions and averages', () => {
  it('normalises to percentages and uses competition ranking', async () => {
    const x = await setUp();
    await A().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: [
      { studentId: x.s.anesu.id, state: 'scored', score: 40 }, { studentId: x.s.bongi.id, state: 'scored', score: 35 },
      { studentId: x.s.cara.id, state: 'scored', score: 35 }, { studentId: x.s.dudu.id, state: 'absent' },
    ] });
    await A().put('/api/results/marks', { paperId: x.pEng.id, classId: x.f1a.id, entries: [
      { studentId: x.s.anesu.id, state: 'scored', score: 60 }, { studentId: x.s.bongi.id, state: 'scored', score: 90 },
      { studentId: x.s.cara.id, state: 'scored', score: 70 }, { studentId: x.s.dudu.id, state: 'scored', score: 99 },
    ] });
    const res = await A().get(`/api/results/exams/${x.examId}/analysis?classId=${x.f1a.id}`);
    const row = (id) => res.body.classes[0].students.find((r) => r.student.id === id);
    expect(row(x.s.bongi.id)).toMatchObject({ average: 80, position: 1 });
    expect(row(x.s.anesu.id)).toMatchObject({ average: 70, position: 2 });
    expect(row(x.s.cara.id)).toMatchObject({ average: 70, position: 2 });
    expect(row(x.s.dudu.id)).toMatchObject({ complete: false, position: null });
  });
  it('leaves exempt subjects out of the average', async () => {
    const x = await setUp();
    await A().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'scored', score: 25 }] });
    await A().put('/api/results/marks', { paperId: x.pEng.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'exempt' }] });
    const res = await A().get(`/api/results/exams/${x.examId}/analysis?classId=${x.f1a.id}`);
    expect(res.body.classes[0].students.find((r) => r.student.id === x.s.anesu.id)).toMatchObject({ average: 50, complete: true, subjectsCounted: 1 });
  });
});

describe('Publication workflow', () => {
  it('hides drafts from families, publishes with a notification and records reopening', async () => {
    const x = await setUp();
    await A().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: [{ studentId: x.s.anesu.id, state: 'scored', score: 40 }] });
    expect((await P().get('/api/results/me')).body.children[0].exams).toHaveLength(0);
    expect((await A().post(`/api/results/exams/${x.examId}/status`, { action: 'publish' })).status).toBe(409);
    await A().post(`/api/results/exams/${x.examId}/status`, { action: 'complete' });
    const blocked = await A().post(`/api/results/exams/${x.examId}/status`, { action: 'publish' });
    expect(blocked.body.error.code).toBe('RESULTS_INCOMPLETE');
    const pub = await A().post(`/api/results/exams/${x.examId}/status`, { action: 'publish', acknowledgeIncomplete: true, notify: true });
    expect(pub.body).toMatchObject({ status: 'published', notified: 1 });
    expect((await P().get('/api/results/me')).body.children[0].exams).toHaveLength(1);
    expect((await A().post(`/api/results/exams/${x.examId}/status`, { action: 'reopen' })).status).toBe(400);
    await A().post(`/api/results/exams/${x.examId}/status`, { action: 'reopen', reason: 'Fix a mark' });
    const exam = await prisma.exam.findUnique({ where: { id: x.examId } });
    expect(exam).toMatchObject({ resultsStatus: 'open', isPublished: false, resultsReopenReason: 'Fix a mark', resultsReopenedById: users.admin.id });
    expect((await P().get('/api/results/me')).body.children[0].exams).toHaveLength(0);
  });
  it('is admin only', async () => {
    const x = await setUp();
    expect((await T().post(`/api/results/exams/${x.examId}/status`, { action: 'complete' })).status).toBe(403);
    expect((await call('bursar').get('/api/results/dashboard')).status).toBe(403);
  });
});

describe('Report cards', () => {
  it('are generated from published results and seen by families once published', async () => {
    const x = await setUp();
    await A().put('/api/results/marks', { paperId: x.pMaths.id, classId: x.f1a.id, entries: Object.values(x.s).map((st) => ({ studentId: st.id, state: 'scored', score: 30 })) });
    await A().put('/api/results/marks', { paperId: x.pEng.id, classId: x.f1a.id, entries: Object.values(x.s).map((st) => ({ studentId: st.id, state: 'scored', score: 60 })) });
    expect((await A().post('/api/report-cards/generate', { examId: x.examId, classId: x.f1a.id })).body.error.code).toBe('RESULTS_NOT_PUBLISHED');
    await A().post(`/api/results/exams/${x.examId}/status`, { action: 'complete' });
    await A().post(`/api/results/exams/${x.examId}/status`, { action: 'publish' });
    expect((await A().post('/api/report-cards/generate', { examId: x.examId, classId: x.f1a.id })).body.generated).toBe(4);
    const card = await prisma.reportCard.findFirst({ where: { studentId: x.s.anesu.id } });
    expect((await P().get(`/api/report-cards/${card.id}`)).status).toBe(404);
    expect((await T().put(`/api/report-cards/${card.id}/comments`, { classTeacherComment: 'Good', headComment: 'x' })).status).toBe(403);
    expect((await T().put(`/api/report-cards/${card.id}/comments`, { classTeacherComment: 'Good' })).status).toBe(200);
    await A().post('/api/report-cards/publish', { cardIds: [card.id] });
    const seen = await P().get(`/api/report-cards/${card.id}`);
    expect(seen.status).toBe(200);
    expect(seen.body.card).toMatchObject({ family: true, classTeacherComment: 'Good', positionText: '1st of 4' });
    const other = await prisma.reportCard.findFirst({ where: { studentId: x.s.bongi.id } });
    expect((await P().get(`/api/report-cards/${other.id}`)).status).toBe(404);
  });
});

describe('Tenancy', () => {
  it("never shows another school's results", async () => {
    const x = await setUp();
    expect((await call('betaAdmin').get(`/api/results/exams/${x.examId}/review`)).status).toBe(404);
    expect((await call('betaAdmin').get(`/api/results/marks?paperId=${x.pMaths.id}&classId=${x.f1a.id}`)).status).toBe(404);
    expect((await call('betaAdmin').get(`/api/results/students/${x.s.anesu.id}`)).status).toBe(404);
  });
});
