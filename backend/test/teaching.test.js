// Teaching models (Settings → Academic Structure) and assignment-based permissions.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

let admin;
let alpha;
let year;
let cls;
let maths;
let eng;
const staff = {};
let n = 0;
const A = (m, p, b) => api()[m](`/api${p}`).set(bearer(admin)).send(b);

async function teacher(first) {
  const res = await A('post', '/staff', { firstName: first, lastName: 'Test', gender: 'male', phone: `07719000${String(n++).padStart(2, '0')}`, staffType: 'teaching', jobTitle: 'Teacher', employmentDate: '2027-01-05', email: `${first.toLowerCase()}@teach.test`, systemAccess: 'teacher' });
  const acc = res.body.staff.accounts[0];
  const first1 = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: acc.email, password: acc.temporaryPassword });
  await api().post('/api/auth/change-password').set(bearer(first1.body.token)).send({ currentPassword: acc.temporaryPassword, newPassword: 'TeachOwn12345' });
  const login = await api().post('/api/auth/login').send({ schoolCode: 'alpha', username: acc.email, password: 'TeachOwn12345' });
  return { id: res.body.staff.id, token: login.body.token };
}

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  await createUsers(alpha);
  admin = await loginAs('admin');
  year = (await A('post', '/academics/years', { name: '2027', startDate: '2027-01-11', endDate: '2027-12-10', terms: [{ number: 1, name: 'Term 1', startDate: '2027-01-11', endDate: '2027-04-10' }] })).body.year;
  await A('post', `/academics/years/${year.id}/activate`);
  const opts = (await A('get', '/academics/options')).body;
  const form2 = opts.levels.find((l) => l.name === 'Form 2');
  cls = (await A('post', '/academics/classes', { academicYearId: year.id, levelId: form2.id, stream: 'A', capacity: 30 })).body.class;
  maths = (await A('post', '/subjects', { name: 'Mathematics', code: 'MAT' })).body.subject;
  eng = (await A('post', '/subjects', { name: 'English', code: 'ENG' })).body.subject;
  staff.moyo = await teacher('Moyo');
  staff.ncube = await teacher('Ncube');
  staff.dube = await teacher('Dube');
});
afterAll(() => prisma.$disconnect());

describe('teaching settings', () => {
  it('defaults to hybrid and saves per school', async () => {
    const settings = (await A('get', '/settings')).body.settings;
    expect(settings.teaching).toMatchObject({ model: 'hybrid', allowCoTeachers: false, timetableUsesAssignments: true });
    const res = await A('put', '/settings', { name: settings.name, currency: settings.currency, teaching: { model: 'subject_teacher' } });
    expect(res.body.settings.teaching.model).toBe('subject_teacher');
  });

  it('a class can use its own model', async () => {
    const res = await A('put', `/academics/classes/${cls.id}/teaching-model`, { teachingModel: 'class_teacher' });
    expect(res.body.class).toMatchObject({ teachingModel: 'class_teacher', effectiveTeachingModel: 'class_teacher' });
    await A('put', '/academics/teaching-models', { classes: [{ classId: cls.id, teachingModel: null }] });
    expect((await A('get', `/academics/classes/${cls.id}`)).body.class.effectiveTeachingModel).toBe('subject_teacher');
  });
});

describe('assignments', () => {
  it('assigns subjects and the class-teacher duty separately', async () => {
    let res = await A('post', '/academics/allocations', { teacherId: staff.moyo.id, classIds: [cls.id], subjectIds: [maths.id] });
    expect(res.body.added).toBe(1);
    res = await A('post', '/academics/allocations', { teacherId: staff.ncube.id, classIds: [cls.id], subjectIds: [eng.id] });
    res = await A('post', '/academics/allocations', { teacherId: staff.dube.id, classIds: [cls.id], subjectIds: [], classTeacher: true });
    expect(res.body.classTeacherSet).toBe(true);
    const structure = (await A('get', '/academics/teaching-structure')).body;
    const row = structure.classes.find((c) => c.id === cls.id);
    expect(row.classTeacher.id).toBe(staff.dube.id);
    expect(row.classTeacherSubjects).toBe(0);
    expect(row.subjectTeachers).toBe(2);
  });

  it('never duplicates an assignment', async () => {
    const res = await A('post', '/academics/allocations', { teacherId: staff.moyo.id, classIds: [cls.id], subjectIds: [maths.id] });
    expect(res.body).toMatchObject({ added: 0, skipped: 1 });
  });

  it('co-teachers need the school setting', async () => {
    let res = await A('post', `/academics/classes/${cls.id}/subjects/${eng.id}/co-teachers`, { staffId: staff.dube.id });
    expect(res.body.error.code).toBe('CO_TEACHING_OFF');
    const settings = (await A('get', '/settings')).body.settings;
    await A('put', '/settings', { name: settings.name, currency: settings.currency, teaching: { ...settings.teaching, allowCoTeachers: true } });
    res = await A('post', `/academics/classes/${cls.id}/subjects/${eng.id}/co-teachers`, { staffId: staff.dube.id });
    expect(res.status).toBe(200);
    res = await A('post', `/academics/classes/${cls.id}/subjects/${eng.id}/co-teachers`, { staffId: staff.dube.id });
    expect(res.body.error.code).toBe('ALREADY_ASSIGNED');
    await A('delete', `/academics/classes/${cls.id}/subjects/${eng.id}/co-teachers/${staff.dube.id}`);
  });

  it('teachers cannot open the teaching structure', async () => {
    expect((await api().get('/api/academics/teaching-structure').set(bearer(staff.moyo.token))).status).toBe(403);
  });
});

describe('teacher dashboard', () => {
  it('lists the teacher’s own classes, subjects and duties', async () => {
    const t = (await api().get('/api/dashboard').set(bearer(staff.dube.token))).body.teaching;
    expect(t.classTeacherOf.map((c) => c.id)).toEqual([cls.id]);
    expect(t.classes[0].subjects).toEqual([]);
    expect((await api().get('/api/dashboard').set(bearer(staff.moyo.token))).body.teaching.subjects.map((s) => s.name)).toEqual(['Mathematics']);
  });
});
