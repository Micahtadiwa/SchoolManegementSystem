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
  await prisma.examPublication.deleteMany({});
  await prisma.exam.deleteMany({});
  await prisma.examVenue.deleteMany({});
  await prisma.activityLog.deleteMany({});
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
  del: (p) => api().delete(p).set(as(role)),
});
const A = () => call('admin');
const T = () => call('teacher');

/**
 * Year 2026 with Term 1; Form 1A, Form 1B, Form 2A; Maths taught in 1A by the
 * demo teacher, English by another teacher; Anesu in 1A (the parent's child),
 * Bongi in 1B, Chido in 2A; venues Hall (2 seats) and Lab (40).
 */
async function setUp() {
  const year = (await A().post('/api/academics/years', { name: '2026', startDate: '2026-01-10', endDate: '2026-12-05', terms: [{ number: 1, name: 'Term 1', startDate: '2026-01-10', endDate: '2026-04-10' }] })).body.year;
  await A().post(`/api/academics/years/${year.id}/activate`);
  const term = await prisma.term.findFirst({ where: { academicYearId: year.id } });
  const cls = async (level, stream) => (await A().post('/api/academics/classes', { academicYearId: year.id, levelId: lv[level], stream, capacity: 30 })).body.class;
  const f1a = await cls('Form 1', 'A');
  const f1b = await cls('Form 1', 'B');
  const f2a = await cls('Form 2', 'A');
  const maths = (await A().post('/api/subjects', { name: 'Mathematics', code: 'MAT', phase: 'secondary' })).body.subject;
  const english = (await A().post('/api/subjects', { name: 'English', code: 'ENG', phase: 'secondary' })).body.subject;
  const add = async (firstName, level, stream) =>
    (await A().post('/api/students', {
      firstName, lastName: 'Moyo', gender: 'female', dateOfBirth: '2013-03-02', admissionDate: '2026-01-12',
      placement: { academicYear: '2026', levelId: lv[level], stream },
      guardians: [{ firstName: `${firstName}mum`, lastName: 'Moyo', relationship: 'Mother', phone: `07720000${firstName.length}${firstName[0].charCodeAt(0)}` }],
    })).body.student;
  const anesu = await add('Anesu', 'Form 1', 'A');
  await add('Bongi', 'Form 1', 'B');
  await add('Chido', 'Form 2', 'A');
  const mathsTeacher = await prisma.staff.create({ data: { schoolId: alpha.id, staffNumber: 'T-1', firstName: 'Tendai', lastName: 'Ncube', jobTitle: 'Teacher', userId: users.teacher.id } });
  const englishTeacher = await prisma.staff.create({ data: { schoolId: alpha.id, staffNumber: 'T-2', firstName: 'Rudo', lastName: 'Dube', jobTitle: 'Teacher' } });
  const third = await prisma.staff.create({ data: { schoolId: alpha.id, staffNumber: 'T-3', firstName: 'Farai', lastName: 'Sibanda', jobTitle: 'Teacher' } });
  await A().post('/api/academics/allocations', { teacherId: mathsTeacher.id, classIds: [f1a.id], subjectIds: [maths.id] });
  await A().post('/api/academics/allocations', { teacherId: englishTeacher.id, classIds: [f1a.id, f1b.id], subjectIds: [english.id] });
  const link = await prisma.studentGuardian.findFirst({ where: { studentId: anesu.id } });
  await prisma.guardian.update({ where: { id: link.guardianId }, data: { userId: users.parent.id } });
  const hall = (await A().post('/api/exams/venues', { name: 'Hall', code: 'hall', capacity: 2 })).body.venue;
  const lab = (await A().post('/api/exams/venues', { name: 'Lab', code: 'LAB', capacity: 40 })).body.venue;
  const exam = (await A().post('/api/exams', { name: 'Term 1 Exams', type: 'end_of_term', termId: term.id, startDate: '2026-03-23', endDate: '2026-03-27', classIds: [f1a.id, f1b.id, f2a.id] })).body.exam;
  return { year, term, f1a, f1b, f2a, maths, english, mathsTeacher, englishTeacher, third, hall, lab, exam, anesu };
}
const paper = (examId, body) => A().post(`/api/exams/${examId}/papers`, { maxMark: 100, durationMinutes: 120, ...body });

describe('examinations', () => {
  it('creates exams, refuses bad input and other roles', async () => {
    const { term, f1a, exam } = await setUp();
    expect(exam.status).toBe('draft');
    expect(exam.classes).toHaveLength(3);
    let r = await A().post('/api/exams', { name: 'X', type: 'mock', termId: term.id, startDate: '2026-03-27', endDate: '2026-03-23', classIds: [f1a.id] });
    expect(r.status).toBe(400);
    expect(r.body.error.details.fieldErrors.endDate).toBeTruthy();
    r = await A().post('/api/exams', { name: 'X', type: 'mock', termId: term.id, startDate: '2027-03-01', endDate: '2027-03-02', classIds: [f1a.id] });
    expect(r.status).toBe(400);
    r = await T().post('/api/exams', { name: 'X', type: 'mock', termId: term.id, startDate: '2026-03-23', endDate: '2026-03-24', classIds: [f1a.id] });
    expect(r.status).toBe(403);
    r = await call('bursar').get('/api/exams');
    expect(r.status).toBe(403);
    r = await call('parent').get('/api/exams');
    expect(r.status).toBe(403);
  });

  it("never shows or accepts another school's records", async () => {
    const { exam, f1a } = await setUp();
    let r = await call('betaAdmin').get(`/api/exams/${exam.id}`);
    expect(r.status).toBe(404);
    const betaTerm = await prisma.term.findFirst({ where: { schoolId: { not: alpha.id } } });
    r = await call('betaAdmin').post('/api/exams', { name: 'X', type: 'mock', termId: betaTerm?.id ?? 'none', startDate: '2026-03-23', endDate: '2026-03-24', classIds: [f1a.id] });
    expect(r.status).toBe(400);
  });

  it('adds papers and refuses duplicates and classes of another grade', async () => {
    const { exam, maths, f1a, f1b, f2a } = await setUp();
    let r = await paper(exam.id, { subjectId: maths.id, levelId: lv['Form 1'], classIds: [f1a.id, f1b.id], instructions: 'Secret' });
    expect(r.status).toBe(201);
    r = await paper(exam.id, { subjectId: maths.id, levelId: lv['Form 1'], classIds: [f1a.id] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PAPER_EXISTS');
    r = await paper(exam.id, { subjectId: maths.id, levelId: lv['Form 1'], paperNumber: 2, classIds: [f2a.id] });
    expect(r.status).toBe(400);
  });
});

describe('timetable conflicts', () => {
  it('refuses class, venue and invigilator clashes and short slots', async () => {
    const s = await setUp();
    const p1 = (await paper(s.exam.id, { subjectId: s.maths.id, levelId: lv['Form 1'], classIds: [s.f1a.id, s.f1b.id] })).body.paper;
    const p2 = (await paper(s.exam.id, { subjectId: s.english.id, levelId: lv['Form 1'], classIds: [s.f1a.id, s.f1b.id], durationMinutes: 60 })).body.paper;
    const p3 = (await paper(s.exam.id, { subjectId: s.maths.id, levelId: lv['Form 2'], classIds: [s.f2a.id], durationMinutes: 60 })).body.paper;
    const sched = (id, body) => A().put(`/api/exams/papers/${id}/schedule`, body);

    let r = await sched(p1.id, { date: '2026-03-23', startTime: '08:00', endTime: '09:00', sessions: [] });
    expect(r.status).toBe(409);
    expect(r.body.error.details.conflicts.some((c) => c.type === 'duration')).toBe(true);
    r = await sched(p1.id, { date: '2026-03-30', startTime: '08:00', endTime: '10:00', sessions: [] });
    expect(r.body.error.details.conflicts.some((c) => c.type === 'date')).toBe(true);

    r = await sched(p1.id, { date: '2026-03-23', startTime: '08:00', endTime: '10:00', sessions: [{ venueId: s.hall.id, classIds: [s.f1a.id, s.f1b.id], invigilators: [{ staffId: s.englishTeacher.id, isChief: true }] }] });
    expect(r.status).toBe(200);
    r = await sched(p2.id, { date: '2026-03-23', startTime: '09:00', endTime: '10:00', sessions: [] });
    expect(r.body.error.details.conflicts.some((c) => c.type === 'class')).toBe(true);
    r = await sched(p3.id, { date: '2026-03-23', startTime: '09:00', endTime: '10:00', sessions: [{ venueId: s.hall.id, classIds: [s.f2a.id], invigilators: [] }] });
    expect(r.body.error.details.conflicts.some((c) => c.type === 'venue')).toBe(true);
    r = await sched(p3.id, { date: '2026-03-23', startTime: '09:00', endTime: '10:00', sessions: [{ venueId: s.lab.id, classIds: [s.f2a.id], invigilators: [{ staffId: s.englishTeacher.id }] }] });
    expect(r.body.error.details.conflicts.some((c) => c.type === 'invigilator')).toBe(true);
    // Back to back is fine.
    r = await sched(p3.id, { date: '2026-03-23', startTime: '10:00', endTime: '11:00', sessions: [{ venueId: s.hall.id, classIds: [s.f2a.id], invigilators: [{ staffId: s.englishTeacher.id }] }] });
    expect(r.status).toBe(200);

    r = await A().get(`/api/exams/timetable?examId=${s.exam.id}`);
    expect(r.body.entries.map((e) => e.id)).toEqual([p1.id, p3.id]);
    r = await A().get('/api/exams/invigilators?from=2026-03-01&to=2026-03-31&date=2026-03-23&startTime=09:00&endTime=09:30');
    expect(r.body.staff.find((x) => x.id === s.englishTeacher.id).available).toBe(false);
    expect(r.body.staff.find((x) => x.id === s.third.id).available).toBe(true);
  });
});

describe('confidential papers', () => {
  it('shows instructions and documents only to admins and the subject teacher', async () => {
    const s = await setUp();
    const mathsP = (await paper(s.exam.id, { subjectId: s.maths.id, levelId: lv['Form 1'], classIds: [s.f1a.id], instructions: 'MATHS SECRET' })).body.paper;
    const engP = (await paper(s.exam.id, { subjectId: s.english.id, levelId: lv['Form 1'], classIds: [s.f1a.id], instructions: 'ENGLISH SECRET' })).body.paper;
    let r = await T().get(`/api/exams/${s.exam.id}`);
    expect(r.body.exam.papers.find((p) => p.id === mathsP.id).instructions).toBe('MATHS SECRET');
    expect(r.body.exam.papers.find((p) => p.id === engP.id).instructions).toBeNull();
    expect(JSON.stringify(r.body)).not.toContain('ENGLISH SECRET');

    r = await T().put(`/api/exams/papers/${engP.id}/details`, { title: 'x', instructions: 'x' });
    expect(r.status).toBe(403);
    const pdf = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n%%EOF').toString('base64')}`;
    r = await T().post(`/api/exams/papers/${mathsP.id}/documents`, { title: 'Paper', fileName: 'p.pdf', file: pdf });
    expect(r.status).toBe(201);
    const url = r.body.paper.documents[0].url;
    const file = await api().get(`/api${url}`);
    expect(file.status).toBe(200);
    expect((await api().get(`/api${url.replace(/token=.*/, 'token=bad')}`)).status).toBe(404);

    r = await T().post(`/api/exams/papers/${mathsP.id}/status`, { status: 'ready' });
    expect(r.body.paper.status).toBe('ready');
    r = await T().post(`/api/exams/papers/${mathsP.id}/status`, { status: 'approved' });
    expect(r.status).toBe(403);
    r = await A().post(`/api/exams/papers/${mathsP.id}/status`, { status: 'approved' });
    expect(r.body.paper.status).toBe('approved');
  });
});

describe('publishing', () => {
  it('publishes, notifies families, tracks changes and republishes', async () => {
    const s = await setUp();
    const p1 = (await paper(s.exam.id, { subjectId: s.maths.id, levelId: lv['Form 1'], classIds: [s.f1a.id], instructions: 'SECRET' })).body.paper;
    let r = await A().get(`/api/exams/${s.exam.id}/publication`);
    expect(r.body.canPublish).toBe(false);
    r = await A().post(`/api/exams/${s.exam.id}/publish`, {});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PUBLISH_BLOCKED');

    await A().put(`/api/exams/papers/${p1.id}/schedule`, { date: '2026-03-23', startTime: '08:00', endTime: '10:00', sessions: [{ venueId: s.lab.id, classIds: [s.f1a.id], invigilators: [] }] });
    r = await A().post(`/api/exams/${s.exam.id}/publish`, { note: 'Good luck' });
    expect(r.body).toMatchObject({ version: 1, status: 'published', notified: 1 });
    expect((await call('parent').get('/api/notifications')).body.items.some((n) => /Exam timetable published/.test(n.title))).toBe(true);
    r = await call('parent').get('/api/exams/published');
    expect(r.body.exams).toHaveLength(1);
    expect(r.body.exams[0].children[0].entries[0]).toMatchObject({ subject: 'Mathematics', venue: 'Lab' });
    expect(JSON.stringify(r.body)).not.toContain('SECRET');

    await A().put(`/api/exams/papers/${p1.id}/schedule`, { date: '2026-03-24', startTime: '08:00', endTime: '10:00', sessions: [{ venueId: s.lab.id, classIds: [s.f1a.id], invigilators: [] }] });
    r = await A().get(`/api/exams/${s.exam.id}`);
    expect(r.body.exam.hasUnpublishedChanges).toBe(true);
    expect((await call('parent').get('/api/exams/published')).body.exams[0].children[0].entries[0].date).toBe('2026-03-23');
    r = await A().post(`/api/exams/${s.exam.id}/publish`, {});
    expect(r.body).toMatchObject({ version: 2, status: 'updated', notified: 1 });
    r = await A().get(`/api/exams/${s.exam.id}`);
    expect(r.body.exam.publications.map((p) => p.version)).toEqual([2, 1]);
    expect(r.body.exam.publications[0].changes.moved).toHaveLength(1);
    expect(await prisma.examPublication.count({ where: { examId: s.exam.id } })).toBe(2);
  });

  it('cancels and archives without losing records', async () => {
    const s = await setUp();
    let r = await A().post(`/api/exams/${s.exam.id}/cancel`, { reason: 'Strike' });
    expect(r.body.exam.status).toBe('cancelled');
    r = await paper(s.exam.id, { subjectId: s.maths.id, levelId: lv['Form 1'], classIds: [s.f1a.id] });
    expect(r.status).toBe(409);
    r = await A().post(`/api/exams/${s.exam.id}/archive`);
    expect(r.body.exam.archivedAt).toBeTruthy();
    r = await A().get('/api/exams?archived=archived');
    expect(r.body.exams.map((e) => e.id)).toEqual([s.exam.id]);
    r = await A().get('/api/exams');
    expect(r.body.exams).toHaveLength(0);
  });
});
