import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';
import { forSchool } from '../src/lib/tenant.js';
import { publishDueNotices } from '../src/services/notices.js';

// Notices & Announcements: one year, Form 1A / 1B, a parent of Anesu (1A), the student account is Cara (1B),
// the teacher is class teacher of 1A. Tests run in order.
const tokens = {};
const lv = {};
const s = {};
let alpha;
let users;

const as = (role) => (req) => req.set(bearer(tokens[role]));
const A = as('admin');
const T = as('teacher');
const P = as('parent');
const S = as('student');
const notice = (over = {}) => ({ title: 'Notice', body: 'Hello **families**.', category: 'general', priority: 'normal', targets: [], mode: 'draft', ...over });

beforeAll(async () => {
  await resetDb();
  alpha = await createSchool('alpha');
  const beta = await createSchool('beta');
  users = await createUsers(alpha);
  await createUsers(beta);
  for (const role of ['admin', 'bursar', 'teacher', 'parent', 'student']) tokens[role] = await loginAs(role);
  tokens.betaAdmin = await loginAs('admin', 'beta');
  for (const l of await prisma.classLevel.findMany()) lv[l.name] = l.id;

  s.year = (await A(api().post('/api/academics/years')).send({ name: '2026', startDate: '2026-01-12', endDate: '2026-12-31', terms: [{ number: 1, name: 'Term 1', startDate: '2026-01-12', endDate: '2026-12-31' }] })).body.year;
  await A(api().post(`/api/academics/years/${s.year.id}/activate`));
  s.f1a = (await A(api().post('/api/academics/classes')).send({ academicYearId: s.year.id, levelId: lv['Form 1'], stream: 'A', capacity: 30 })).body.class;
  s.f1b = (await A(api().post('/api/academics/classes')).send({ academicYearId: s.year.id, levelId: lv['Form 1'], stream: 'B', capacity: 30 })).body.class;
  let phone = 779200000;
  const mk = async (firstName, stream) => {
    const r = await A(api().post('/api/students')).send({ firstName, lastName: 'Test', gender: 'female', dateOfBirth: '2012-05-05', admissionDate: '2026-01-12', placement: { academicYear: '2026', levelId: lv['Form 1'], stream }, guardians: [{ firstName: `${firstName}mum`, lastName: 'Test', relationship: 'Mother', phone: `0${phone++}` }] });
    return r.body.student ?? r.body;
  };
  s.anesu = await mk('Anesu', 'A');
  s.bongi = await mk('Bongi', 'B');
  s.cara = await mk('Cara', 'B');
  const g = await prisma.studentGuardian.findFirst({ where: { studentId: s.anesu.id }, select: { guardianId: true } });
  await prisma.guardian.update({ where: { id: g.guardianId }, data: { userId: users.parent.id } });
  await prisma.student.update({ where: { id: s.cara.id }, data: { userId: users.student.id } });
  const staff = await prisma.staff.create({ data: { schoolId: alpha.id, staffNumber: 'T-1', firstName: 'Tendai', lastName: 'Test', jobTitle: 'Teacher', userId: users.teacher.id } });
  await prisma.schoolClass.update({ where: { id: s.f1a.id }, data: { classTeacherId: staff.id } });
  s.betaStudent = await prisma.student.create({ data: { schoolId: beta.id, admissionNumber: 'B-1', firstName: 'Other', lastName: 'School', gender: 'male', dateOfBirth: new Date('2012-01-01'), admissionDate: new Date('2026-01-12') } });
});
afterAll(() => prisma.$disconnect());

describe('who may publish', () => {
  it('teachers publish by default; an administrator can switch them off; only admins change it', async () => {
    expect((await T(api().get('/api/notices/options'))).body.access.canPublish).toBe(true);
    expect((await T(api().put('/api/notices/settings')).send({ publisherRoles: [] })).status).toBe(403);
    await A(api().put('/api/notices/settings')).send({ publisherRoles: [] });
    expect((await T(api().get('/api/notices/options'))).body.access.canPublish).toBe(false);
    expect((await T(api().post('/api/notices')).send(notice({ targets: [{ kind: 'staff' }], mode: 'publish' }))).status).toBe(403);
    const r = await A(api().put('/api/notices/settings')).send({ publisherRoles: ['teacher'] });
    expect(r.body.settings.publisherRoles).toEqual(['teacher']);
    expect((await as('bursar')(api().post('/api/notices')).send(notice({ targets: [{ kind: 'parents' }], mode: 'publish' }))).status).toBe(403);
  });

  it("refuses another school's classes and students", async () => {
    expect((await A(api().post('/api/notices/recipients/preview')).send({ targets: [{ kind: 'student', studentId: s.betaStudent.id }] })).status).toBe(400);
    expect((await as('betaAdmin')(api().post('/api/notices/recipients/preview')).send({ targets: [{ kind: 'class', classId: s.f1a.id }] })).status).toBe(400);
  });
});

describe('targeting, reading and receipts', () => {
  it('drafts reach nobody; publishing needs recipients', async () => {
    const d = await A(api().post('/api/notices')).send(notice({ title: 'Draft' }));
    expect(d.status).toBe(201);
    expect(d.body.notice.status).toBe('draft');
    s.draft = d.body.notice;
    expect((await P(api().get(`/api/notices/${s.draft.id}`))).status).toBe(404);
    expect((await A(api().post('/api/notices')).send(notice({ mode: 'publish' }))).status).toBe(400);
  });

  it('a class notice for parents reaches only that class', async () => {
    const r = await A(api().post('/api/notices')).send(notice({ title: 'Form 1A meeting', priority: 'important', mode: 'publish', targets: [{ kind: 'class', classId: s.f1a.id, includeStudents: false, includeParents: true }] }));
    expect(r.status).toBe(201);
    expect(r.body.recipients.total).toBe(1);
    expect(r.body.notified).toBe(1);
    s.meeting = r.body.notice;
    expect((await P(api().get('/api/notices/unread-count'))).body.unread).toBe(1);
    expect((await S(api().get(`/api/notices/${s.meeting.id}`))).status).toBe(404);
    expect((await T(api().get(`/api/notices/${s.meeting.id}`))).status).toBe(404);
  });

  it('opening marks read once and keeps the first read time', async () => {
    const first = (await P(api().get(`/api/notices/${s.meeting.id}`))).body.notice.readAt;
    expect(first).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect((await P(api().get(`/api/notices/${s.meeting.id}`))).body.notice.readAt).toBe(first);
    const rows = await prisma.noticeRecipient.findMany({ where: { noticeId: s.meeting.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].viewCount).toBe(2);
    const rc = await A(api().get(`/api/notices/${s.meeting.id}/receipts`));
    expect(rc.body.summary).toMatchObject({ recipients: 1, read: 1, readPercent: 100 });
    expect((await P(api().get(`/api/notices/${s.meeting.id}/receipts`))).status).toBe(404);
  });

  it('pinned notices are listed apart; filters work', async () => {
    s.urgent = (await A(api().post('/api/notices')).send(notice({ title: 'School closed', priority: 'urgent', category: 'emergency', isPinned: true, mode: 'publish', targets: [{ kind: 'everyone' }] }))).body.notice;
    const b = await P(api().get('/api/notices/board'));
    expect(b.body.pinned.map((n) => n.id)).toEqual([s.urgent.id]);
    expect(b.body.notices.map((n) => n.id)).toEqual([s.meeting.id]);
    expect((await P(api().get('/api/notices/board?priority=urgent'))).body.notices).toHaveLength(0);
    expect((await P(api().get('/api/notices/board?q=closed'))).body.pinned).toHaveLength(1);
    expect((await S(api().get('/api/notices/board'))).body.pinned).toHaveLength(1);
  });

  it('teachers send only to the classes they teach and manage only their own notices', async () => {
    expect((await T(api().post('/api/notices')).send(notice({ mode: 'publish', targets: [{ kind: 'everyone' }] }))).status).toBe(403);
    expect((await T(api().post('/api/notices')).send(notice({ mode: 'publish', targets: [{ kind: 'class', classId: s.f1b.id }] }))).status).toBe(403);
    expect((await T(api().post('/api/notices')).send(notice({ mode: 'publish', targets: [{ kind: 'student', studentId: s.bongi.id }] }))).status).toBe(403);
    const r = await T(api().post('/api/notices')).send(notice({ title: 'Homework', mode: 'publish', targets: [{ kind: 'class', classId: s.f1a.id }] }));
    expect(r.status).toBe(201);
    s.hw = r.body.notice;
    expect((await T(api().put(`/api/notices/${s.meeting.id}`)).send(notice({ mode: 'publish', targets: [{ kind: 'class', classId: s.f1a.id }] }))).status).toBe(403);
    expect((await T(api().get(`/api/notices/${s.meeting.id}/receipts`))).status).toBe(403);
    expect((await T(api().delete(`/api/notices/${s.hw.id}`))).body.error.code).toBe('NOTICE_PUBLISHED');
  });
});

describe('attachments, notifications, scheduling and lifecycle', () => {
  it('checks file type and bytes; serves files by signed link only', async () => {
    const pdf = Buffer.from('%PDF-1.4\n%%EOF\n');
    const r = await A(api().post(`/api/notices/${s.meeting.id}/attachments`)).send({ fileName: 'Agenda.pdf', dataUrl: `data:application/pdf;base64,${pdf.toString('base64')}` });
    expect(r.status).toBe(201);
    expect((await A(api().post(`/api/notices/${s.meeting.id}/attachments`)).send({ fileName: 'x.docx', dataUrl: `data:application/octet-stream;base64,${Buffer.from('text').toString('base64')}` })).status).toBe(400);
    expect((await A(api().post(`/api/notices/${s.meeting.id}/attachments`)).send({ fileName: 'x.exe', dataUrl: 'data:application/octet-stream;base64,TVo=' })).status).toBe(400);
    const url = (await P(api().get(`/api/notices/${s.meeting.id}`))).body.notice.attachments[0].url;
    const file = await api().get(`/api${url}`);
    expect(file.status).toBe(200);
    expect((await api().get(`/api${url.replace(/token=[^&]+/, 'token=bad')}`)).status).toBe(404);
  });

  it('editing notifies again only when asked', async () => {
    const count = () => prisma.notification.count({ where: { userId: users.parent.id, key: { startsWith: `notice:${s.meeting.id}` } } });
    const before = await count();
    const body = notice({ title: 'Form 1A meeting (Friday)', priority: 'important', mode: 'publish', targets: [{ kind: 'class', classId: s.f1a.id, includeStudents: false, includeParents: true }] });
    expect((await A(api().put(`/api/notices/${s.meeting.id}`)).send(body)).body.notified).toBe(0);
    expect(await count()).toBe(before);
    expect((await A(api().put(`/api/notices/${s.meeting.id}`)).send({ ...body, notify: true })).body.notified).toBe(1);
    expect(await count()).toBe(before + 1);
    expect((await A(api().get(`/api/notices/${s.meeting.id}/receipts`))).body.summary.read).toBe(1);
  });

  it('scheduled notices stay hidden until their time and notify once', async () => {
    const r = await A(api().post('/api/notices')).send(notice({ title: 'Sports day', mode: 'publish', publishedAt: new Date(Date.now() + 3600e3).toISOString(), targets: [{ kind: 'parents' }] }));
    expect(r.body.notice.status).toBe('scheduled');
    expect(r.body.notified).toBe(0);
    expect((await P(api().get(`/api/notices/${r.body.notice.id}`))).status).toBe(404);
    await prisma.notice.update({ where: { id: r.body.notice.id }, data: { publishedAt: new Date(Date.now() - 1000) } });
    expect(await publishDueNotices(forSchool(alpha.id))).toBe(1);
    expect(await publishDueNotices(forSchool(alpha.id))).toBe(0);
    s.sports = r.body.notice;
  });

  it('expired notices leave the board; archive, restore and delete', async () => {
    await prisma.notice.update({ where: { id: s.sports.id }, data: { expiresAt: new Date(Date.now() - 500) } });
    expect((await P(api().get('/api/notices/board'))).body.notices.some((n) => n.id === s.sports.id)).toBe(false);
    expect((await A(api().get('/api/notices/manage?status=expired'))).body.notices.map((n) => n.id)).toContain(s.sports.id);
    expect((await A(api().post(`/api/notices/${s.meeting.id}/archive`))).body.notice.status).toBe('archived');
    expect((await P(api().get(`/api/notices/${s.meeting.id}`))).status).toBe(404);
    expect((await A(api().put(`/api/notices/${s.meeting.id}`)).send(notice({ mode: 'publish', targets: [{ kind: 'staff' }] }))).body.error.code).toBe('NOTICE_ARCHIVED');
    expect((await A(api().post(`/api/notices/${s.meeting.id}/restore`))).body.notice.status).toBe('published');
    expect((await A(api().delete(`/api/notices/${s.draft.id}`))).status).toBe(204);
    expect((await A(api().delete(`/api/notices/${s.hw.id}`))).status).toBe(204);
  });

  it('dashboard counts', async () => {
    const d = (await A(api().get('/api/notices/dashboard'))).body.dashboard;
    expect(d.scope).toBe('school');
    expect(d.counts).toMatchObject({ total: 3, published: 2, expired: 1 });
    expect((await P(api().get('/api/notices/dashboard'))).status).toBe(403);
  });
});
