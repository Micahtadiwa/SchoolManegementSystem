import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

// One school day, rooms, two classes and two teachers, built once; tests run in order.
const tokens = {};
let alpha;
let users;
const lv = {};
const s = {};

const asAdmin = (req) => req.set(bearer(tokens.admin));
const lesson = (over = {}) => ({ timetableId: s.tt.id, classId: s.f1a.id, day: 'monday', periodId: s.p1.id, subjectId: s.maths.id, teacherId: s.tendai.id, roomId: null, ...over });

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  users = await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher', 'parent', 'student']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  for (const l of await prisma.classLevel.findMany()) lv[l.name] = l.id;

  const year = await asAdmin(api().post('/api/academics/years')).send({ name: '2026', startDate: '2026-01-12', endDate: '2026-12-31', terms: [{ number: 1, name: 'Term 1', startDate: '2026-01-12', endDate: '2026-12-31' }] });
  s.year = year.body.year;
  const opts = await asAdmin(api().get(`/api/timetable/options?academicYearId=${s.year.id}`));
  s.term = opts.body.years.find((y) => y.id === s.year.id).terms[0];
  s.f1a = (await asAdmin(api().post('/api/academics/classes')).send({ academicYearId: s.year.id, levelId: lv['Form 1'], stream: 'A', capacity: 30 })).body.class;
  s.f1b = (await asAdmin(api().post('/api/academics/classes')).send({ academicYearId: s.year.id, levelId: lv['Form 1'], stream: 'B', capacity: 30 })).body.class;
  s.maths = (await asAdmin(api().post('/api/subjects')).send({ name: 'Maths', code: 'MAT', phase: 'secondary' })).body.subject;
  const mkStaff = async (firstName) => (await asAdmin(api().post('/api/staff')).send({ firstName, lastName: 'Test', gender: 'male', phone: '0779111222', employmentDate: '2026-01-05', jobTitle: 'Teacher', staffType: 'teaching', employmentType: 'permanent' })).body.staff;
  s.tendai = await mkStaff('Tendai');
  s.rudo = await mkStaff('Rudo');
});
afterAll(() => prisma.$disconnect());

describe('periods and school days', () => {
  it('refuses overlapping periods and duplicate numbers', async () => {
    const overlap = await asAdmin(api().put('/api/timetable/periods')).send({ periods: [
      { name: 'P1', number: 1, kind: 'lesson', startTime: '08:00', endTime: '08:40' },
      { name: 'P2', number: 2, kind: 'lesson', startTime: '08:30', endTime: '09:10' },
    ] });
    expect(overlap.status).toBe(400);
    const dup = await asAdmin(api().put('/api/timetable/periods')).send({ periods: [
      { name: 'P1', number: 1, kind: 'lesson', startTime: '08:00', endTime: '08:40' },
      { name: 'P2', number: 1, kind: 'lesson', startTime: '08:40', endTime: '09:20' },
    ] });
    expect(dup.status).toBe(400);
  });

  it('saves the school day; teachers cannot change it', async () => {
    const body = { periods: [
      { name: 'Period 1', number: 1, kind: 'lesson', startTime: '08:00', endTime: '08:40' },
      { name: 'Break', number: null, kind: 'break', startTime: '08:40', endTime: '09:00' },
      { name: 'Period 2', number: 2, kind: 'lesson', startTime: '09:00', endTime: '09:40' },
    ] };
    expect((await api().put('/api/timetable/periods').set(bearer(tokens.teacher)).send(body)).status).toBe(403);
    const res = await asAdmin(api().put('/api/timetable/periods')).send(body);
    expect(res.status).toBe(200);
    const periods = (await asAdmin(api().get('/api/timetable/periods'))).body.periods;
    [s.p1, s.brk, s.p2] = periods;
    expect(s.brk.kind).toBe('break');
  });

  it('creates a room and refuses a duplicate code', async () => {
    const room = await asAdmin(api().post('/api/timetable/rooms')).send({ name: 'Lab 1', code: 'lab1', capacity: 20, roomType: 'science_lab' });
    expect(room.status).toBe(201);
    expect(room.body.room.code).toBe('LAB1');
    s.lab = room.body.room;
    const dup = await asAdmin(api().post('/api/timetable/rooms')).send({ name: 'Lab 2', code: 'LAB1', capacity: 20 });
    expect(dup.status).toBe(409);
  });
});

describe('lessons and clashes', () => {
  it('creates the term timetable as a draft, one per term', async () => {
    const res = await asAdmin(api().post('/api/timetable/timetables')).send({ termId: s.term.id });
    expect(res.status).toBe(201);
    expect(res.body.timetable.status).toBe('draft');
    s.tt = res.body.timetable;
    expect((await asAdmin(api().post('/api/timetable/timetables')).send({ termId: s.term.id })).status).toBe(409);
  });

  it('saves a valid lesson', async () => {
    const res = await asAdmin(api().post('/api/timetable/entries')).send(lesson({ roomId: s.lab.id }));
    expect(res.status).toBe(201);
    s.lesson = res.body.lesson;
  });

  it('refuses teacher, class and room clashes with details', async () => {
    const teacher = await asAdmin(api().post('/api/timetable/entries')).send(lesson({ classId: s.f1b.id }));
    expect(teacher.status).toBe(409);
    expect(teacher.body.error.code).toBe('TIMETABLE_CONFLICT');
    expect(teacher.body.error.details.conflicts.some((c) => c.type === 'teacher' && c.existing?.id === s.lesson.id && c.day === 'monday')).toBe(true);
    const cls = await asAdmin(api().post('/api/timetable/entries')).send(lesson({ teacherId: s.rudo.id }));
    expect(cls.body.error.details.conflicts.some((c) => c.type === 'class')).toBe(true);
    const room = await asAdmin(api().post('/api/timetable/entries')).send(lesson({ classId: s.f1b.id, teacherId: s.rudo.id, roomId: s.lab.id }));
    expect(room.body.error.details.conflicts.some((c) => c.type === 'room')).toBe(true);
  });

  it('refuses a lesson in a break', async () => {
    const res = await asAdmin(api().post('/api/timetable/entries')).send(lesson({ periodId: s.brk.id, classId: s.f1b.id, teacherId: s.rudo.id }));
    expect(res.status).toBe(409);
    expect(res.body.error.details.conflicts.some((c) => c.type === 'period')).toBe(true);
  });

  it('only lets one of two simultaneous conflicting saves through', async () => {
    const body = lesson({ classId: s.f1b.id, teacherId: s.rudo.id, periodId: s.p2.id });
    const [a, b] = await Promise.all([asAdmin(api().post('/api/timetable/entries')).send(body), asAdmin(api().post('/api/timetable/entries')).send(body)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('moves a lesson only to a free slot', async () => {
    const move = await asAdmin(api().put(`/api/timetable/entries/${s.lesson.id}`)).send({ classId: s.f1a.id, day: 'tuesday', periodId: s.p1.id, subjectId: s.maths.id, teacherId: s.tendai.id, roomId: s.lab.id });
    expect(move.status).toBe(200);
    expect(move.body.lesson.day).toBe('tuesday');
  });

  it("refuses another school's class", async () => {
    const other = await prisma.schoolClass.create({ data: { schoolId: (await prisma.school.findFirst({ where: { code: { startsWith: 'be' } } })).id, name: 'Beta class', levelId: lv['Form 1'], academicYearId: (await prisma.academicYear.create({ data: { schoolId: (await prisma.school.findFirst({ where: { code: { startsWith: 'be' } } })).id, name: '2026', startDate: new Date('2026-01-01'), endDate: new Date('2026-12-31') } })).id } });
    const res = await asAdmin(api().post('/api/timetable/entries')).send(lesson({ classId: other.id, day: 'friday' }));
    expect(res.status).toBe(400);
  });
});

describe('publication and access', () => {
  it('hides drafts from teachers, parents and students and refuses bursars', async () => {
    expect((await api().get(`/api/timetable/timetables/${s.tt.id}`).set(bearer(tokens.teacher))).status).toBe(404);
    expect((await api().get('/api/timetable/me').set(bearer(tokens.parent))).body.timetable).toBeNull();
    expect((await api().get('/api/timetable/me').set(bearer(tokens.student))).body.timetable).toBeNull();
    expect((await api().get('/api/timetable/options').set(bearer(tokens.bursar))).status).toBe(403);
  });

  it('publishes (admins only) and then shows it to teachers', async () => {
    expect((await api().post(`/api/timetable/timetables/${s.tt.id}/publish`).set(bearer(tokens.teacher)).send({})).status).toBe(403);
    const res = await asAdmin(api().post(`/api/timetable/timetables/${s.tt.id}/publish`)).send({ notify: true });
    expect(res.status).toBe(200);
    expect(res.body.timetable.status).toBe('published');
    expect((await api().get(`/api/timetable/timetables/${s.tt.id}/classes/${s.f1a.id}`).set(bearer(tokens.teacher))).status).toBe(200);
  });

  it("refuses a teacher another teacher's timetable", async () => {
    const res = await api().get(`/api/timetable/timetables/${s.tt.id}/teachers/${s.rudo.id}`).set(bearer(tokens.teacher));
    expect(res.status).toBe(403);
  });

  it('flags changes after publishing; published timetables cannot be deleted', async () => {
    await asAdmin(api().post('/api/timetable/entries')).send(lesson({ day: 'wednesday', roomId: null }));
    const t = await asAdmin(api().get(`/api/timetable/timetables/${s.tt.id}`));
    expect(t.body.changedSincePublish).toBe(true);
    expect((await asAdmin(api().delete(`/api/timetable/timetables/${s.tt.id}`))).status).toBe(409);
  });

  it("keeps another school's admin out", async () => {
    expect((await api().get(`/api/timetable/timetables/${s.tt.id}`).set(bearer(tokens.betaAdmin))).status).toBe(404);
  });
});
