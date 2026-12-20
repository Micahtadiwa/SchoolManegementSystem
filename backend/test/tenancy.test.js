// Tenant isolation: two schools, A ("alpha") and B ("beta"), each with a full set
// of records. Checks that:
//   - the database itself refuses links between the two schools (compound FKs),
//   - the school-scoped client (req.db) only ever sees its own school's rows,
//   - per-school uniqueness lets both schools reuse the same numbers and names,
//   - a token can't be bent to reach another school.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { forSchool } from '../src/lib/tenant.js';
import { api, bearer, createSchool, createUsers, loginAs, prisma, resetDb } from './helpers.js';

/** Builds a school's academic + finance graph. Returns the created rows. */
async function buildSchool(school, users) {
  const sid = school.id;
  const year = await prisma.academicYear.create({
    data: { schoolId: sid, name: '2027', startDate: new Date('2027-01-10'), endDate: new Date('2027-12-05') },
  });
  const otherYear = await prisma.academicYear.create({
    data: { schoolId: sid, name: '2028', startDate: new Date('2028-01-10'), endDate: new Date('2028-12-05') },
  });
  const term = await prisma.term.create({
    data: { schoolId: sid, academicYearId: year.id, number: 1, name: 'Term 1', startDate: new Date('2027-01-10'), endDate: new Date('2027-04-05') },
  });
  const teacher = await prisma.staff.create({
    data: { schoolId: sid, userId: users.teacher.id, staffNumber: 'S001', firstName: 'Tom', lastName: 'Teacher', jobTitle: 'Teacher' },
  });
  const subject = await prisma.subject.create({ data: { schoolId: sid, name: 'Mathematics', code: 'MATH' } });
  const cls = await prisma.schoolClass.create({
    data: { schoolId: sid, academicYearId: year.id, levelId: 8, stream: 'A', name: 'Form 1A', classTeacherId: teacher.id },
  });
  const nextYearClass = await prisma.schoolClass.create({
    data: { schoolId: sid, academicYearId: otherYear.id, levelId: 9, stream: 'A', name: 'Form 2A' },
  });
  // Same admission number in both schools on purpose.
  const student = await prisma.student.create({
    data: { schoolId: sid, admissionNumber: '2027/001', firstName: 'Sam', lastName: 'Student', gender: 'male', admissionDate: new Date('2027-01-10') },
  });
  const student2 = await prisma.student.create({
    data: { schoolId: sid, admissionNumber: '2027/002', firstName: 'Sue', lastName: 'Student', gender: 'female', admissionDate: new Date('2027-01-10') },
  });
  const guardian = await prisma.guardian.create({ data: { schoolId: sid, firstName: 'Pat', lastName: 'Parent', phone: '+1 555' } });
  const exam = await prisma.exam.create({
    data: { schoolId: sid, termId: term.id, name: 'Midterm', type: 'midterm', startDate: new Date('2027-02-20'), endDate: new Date('2027-02-25') },
  });
  const paper = await prisma.examPaper.create({ data: { schoolId: sid, examId: exam.id, subjectId: subject.id, levelId: cls.levelId } });
  await prisma.examPaperClass.create({ data: { schoolId: sid, paperId: paper.id, classId: cls.id } });
  const period = await prisma.period.create({ data: { schoolId: sid, name: 'Period 1', startTime: '08:00', endTime: '08:40', sortOrder: 1 } });
  const feeItem = await prisma.feeItem.create({ data: { schoolId: sid, name: 'Tuition' } });
  const invoice = await prisma.invoice.create({
    data: { schoolId: sid, invoiceNumber: 'INV-0001', studentId: student.id, termId: term.id, issueDate: new Date('2027-01-12'), totalCents: 50000 },
  });
  const invoice2 = await prisma.invoice.create({
    data: { schoolId: sid, invoiceNumber: 'INV-0002', studentId: student2.id, termId: term.id, issueDate: new Date('2027-01-12'), totalCents: 50000 },
  });
  const payment = await prisma.payment.create({
    data: { schoolId: sid, receiptNumber: 'RCP-0001', studentId: student.id, invoiceId: invoice.id, amountCents: 20000, method: 'cash', receivedById: users.bursar.id },
  });
  return { year, otherYear, term, teacher, subject, cls, nextYearClass, student, student2, guardian, exam, paper, period, feeItem, invoice, invoice2, payment };
}

let A;
let B;
let usersA;
let usersB;
let a;
let b;

beforeAll(async () => {
  await resetDb();
  A = await createSchool('alpha');
  B = await createSchool('beta');
  usersA = await createUsers(A);
  usersB = await createUsers(B);
  a = await buildSchool(A, usersA);
  b = await buildSchool(B, usersB);
});
afterAll(() => prisma.$disconnect());

/** Expects a Prisma foreign-key violation (P2003). */
async function expectFkViolation(promise) {
  await expect(promise).rejects.toMatchObject({ code: 'P2003' });
}

describe('database refuses cross-school links (compound foreign keys)', () => {
  it('cannot enrol a student of school A in a class of school B', async () => {
    await expectFkViolation(
      prisma.enrollment.create({ data: { schoolId: A.id, studentId: a.student.id, classId: b.cls.id, academicYearId: a.year.id } }),
    );
    // ...nor by labelling the row as school B
    await expectFkViolation(
      prisma.enrollment.create({ data: { schoolId: B.id, studentId: a.student.id, classId: b.cls.id, academicYearId: b.year.id } }),
    );
  });

  it('cannot enrol a student in a class from a different academic year', async () => {
    await expectFkViolation(
      prisma.enrollment.create({ data: { schoolId: A.id, studentId: a.student.id, classId: a.nextYearClass.id, academicYearId: a.year.id } }),
    );
    const ok = await prisma.enrollment.create({ data: { schoolId: A.id, studentId: a.student.id, classId: a.cls.id, academicYearId: a.year.id } });
    expect(ok.schoolId).toBe(A.id);
  });

  it("cannot record attendance linking school A's student to school B's class", async () => {
    await expectFkViolation(
      prisma.attendanceRecord.create({ data: { schoolId: A.id, studentId: a.student.id, classId: b.cls.id, date: new Date('2027-01-11'), status: 'present' } }),
    );
  });

  it("cannot be recorded by another school's user", async () => {
    await expectFkViolation(
      prisma.attendanceRecord.create({
        data: { schoolId: A.id, studentId: a.student.id, classId: a.cls.id, date: new Date('2027-01-12'), status: 'present', recordedById: usersB.teacher.id },
      }),
    );
  });

  it("cannot put school B's class or subject on school A's exam paper", async () => {
    await expectFkViolation(prisma.examPaperClass.create({ data: { schoolId: A.id, paperId: a.paper.id, classId: b.cls.id } }));
    await expectFkViolation(prisma.examPaper.create({ data: { schoolId: A.id, examId: a.exam.id, subjectId: b.subject.id, levelId: a.cls.levelId, paperNumber: 2 } }));
    await expectFkViolation(prisma.examInvigilator.create({ data: { schoolId: A.id, sessionId: (await prisma.examSession.create({ data: { schoolId: A.id, paperId: a.paper.id } })).id, staffId: b.teacher.id } }));
  });

  it("cannot give a mark on school B's paper to school A's student", async () => {
    await expectFkViolation(prisma.mark.create({ data: { schoolId: A.id, paperId: b.paper.id, studentId: a.student.id, score: 50 } }));
  });

  it("cannot invoice school A's student against school B's term or fee item", async () => {
    await expectFkViolation(
      prisma.invoice.create({ data: { schoolId: A.id, invoiceNumber: 'X-1', studentId: a.student.id, termId: b.term.id, issueDate: new Date('2027-01-12') } }),
    );
    await expectFkViolation(
      prisma.invoiceItem.create({ data: { schoolId: A.id, invoiceId: a.invoice.id, feeItemId: b.feeItem.id, description: 'Tuition', amountCents: 100 } }),
    );
    await expectFkViolation(
      prisma.feeStructure.create({ data: { schoolId: A.id, termId: a.term.id, feeItemId: b.feeItem.id, amountCents: 100 } }),
    );
  });

  it("cannot pay school B's invoice from school A's student", async () => {
    await expectFkViolation(
      prisma.payment.create({ data: { schoolId: A.id, receiptNumber: 'X-1', studentId: a.student.id, invoiceId: b.invoice.id, amountCents: 100, method: 'cash' } }),
    );
  });

  it("cannot pay another student's invoice, even in the same school", async () => {
    await expectFkViolation(
      prisma.payment.create({ data: { schoolId: A.id, receiptNumber: 'X-2', studentId: a.student.id, invoiceId: a.invoice2.id, amountCents: 100, method: 'cash' } }),
    );
  });

  it("cannot assign school B's teacher to school A's class, subject or timetable", async () => {
    await expectFkViolation(prisma.classSubject.create({ data: { schoolId: A.id, classId: a.cls.id, subjectId: a.subject.id, teacherId: b.teacher.id } }));
    await expectFkViolation(prisma.schoolClass.update({ where: { id: a.cls.id }, data: { classTeacherId: b.teacher.id } }));
    await expectFkViolation(
      prisma.timetableEntry.create({ data: { schoolId: A.id, classId: a.cls.id, day: 'monday', periodId: a.period.id, subjectId: a.subject.id, teacherId: b.teacher.id } }),
    );
    await expectFkViolation(
      prisma.timetableEntry.create({ data: { schoolId: A.id, classId: a.cls.id, day: 'monday', periodId: b.period.id, subjectId: a.subject.id } }),
    );
    const ok = await prisma.classSubject.create({ data: { schoolId: A.id, classId: a.cls.id, subjectId: a.subject.id, teacherId: a.teacher.id } });
    expect(ok.teacherId).toBe(a.teacher.id);
  });

  it("cannot link a student to school B's guardian, or a profile to school B's sign-in account", async () => {
    await expectFkViolation(prisma.studentGuardian.create({ data: { schoolId: A.id, studentId: a.student.id, guardianId: b.guardian.id, relationship: 'Mother' } }));
    await expectFkViolation(prisma.guardian.update({ where: { id: a.guardian.id }, data: { userId: usersB.parent.id } }));
    await expectFkViolation(prisma.student.update({ where: { id: a.student.id }, data: { userId: usersB.student.id } }));
  });

  it("cannot attach a notice or notification to another school's class or user", async () => {
    await expectFkViolation(prisma.notice.create({ data: { schoolId: A.id, title: 't', body: 'b', classId: b.cls.id } }));
    await expectFkViolation(prisma.notification.create({ data: { schoolId: A.id, userId: usersB.parent.id, title: 't' } }));
    await expectFkViolation(prisma.activityLog.create({ data: { schoolId: A.id, actorId: usersB.admin.id, action: 'x', entity: 'y', summary: 'z' } }));
  });

  it("cannot move a term under another school's academic year", async () => {
    await expectFkViolation(prisma.term.update({ where: { id: a.term.id }, data: { academicYearId: b.year.id, number: 2 } }));
  });
});

describe('uniqueness is per school', () => {
  it('lets both schools use the same admission, staff, invoice and receipt numbers and names', async () => {
    expect(a.student.admissionNumber).toBe(b.student.admissionNumber);
    expect(a.teacher.staffNumber).toBe(b.teacher.staffNumber);
    expect(a.invoice.invoiceNumber).toBe(b.invoice.invoiceNumber);
    expect(a.payment.receiptNumber).toBe(b.payment.receiptNumber);
    expect(a.subject.code).toBe(b.subject.code);
    expect(a.year.name).toBe(b.year.name);
    expect(a.feeItem.name).toBe(b.feeItem.name);
    expect(usersA.admin.username).toBe(usersB.admin.username);
    expect(usersA.admin.email).toBe(usersB.admin.email);
  });

  it('still refuses duplicates inside one school', async () => {
    await expect(
      prisma.student.create({
        data: { schoolId: A.id, admissionNumber: '2027/001', firstName: 'Dup', lastName: 'X', gender: 'male', admissionDate: new Date('2027-01-10') },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.user.create({ data: { schoolId: A.id, username: 'admin', email: 'other@test.local', firstName: 'x', lastName: 'y', role: 'teacher', passwordHash: 'x' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});

describe('school-scoped client (req.db)', () => {
  it("school A lists only its own students; school B only its own", async () => {
    const dbA = forSchool(A.id);
    const dbB = forSchool(B.id);
    const listA = await dbA.student.findMany();
    const listB = await dbB.student.findMany();
    expect(listA.map((s) => s.id).sort()).toEqual([a.student.id, a.student2.id].sort());
    expect(listB.map((s) => s.id).sort()).toEqual([b.student.id, b.student2.id].sort());
    expect(await dbA.student.count()).toBe(2);
  });

  it("school A cannot read school B's student, invoice or payment by id", async () => {
    const dbA = forSchool(A.id);
    expect(await dbA.student.findUnique({ where: { id: b.student.id } })).toBeNull();
    // A schoolId in the filter is overridden by the client's own school: A gets its OWN 2027/001.
    const found = await dbA.student.findFirst({ where: { admissionNumber: '2027/001', schoolId: B.id } });
    expect(found.id).toBe(a.student.id);
    expect(await dbA.invoice.findUnique({ where: { id: b.invoice.id } })).toBeNull();
    expect(await dbA.payment.findUnique({ where: { id: b.payment.id } })).toBeNull();
    expect(await dbA.payment.findMany({ where: { studentId: b.student.id } })).toEqual([]);
    expect(await dbA.invoice.aggregate({ _sum: { totalCents: true } })).toEqual({ _sum: { totalCents: 100000 } });
  });

  it("school A cannot change or delete school B's rows", async () => {
    const dbA = forSchool(A.id);
    await expect(dbA.student.update({ where: { id: b.student.id }, data: { firstName: 'Hacked' } })).rejects.toMatchObject({ code: 'P2025' });
    expect((await dbA.student.updateMany({ where: { id: b.student.id }, data: { firstName: 'Hacked' } })).count).toBe(0);
    expect((await dbA.payment.deleteMany({ where: { id: b.payment.id } })).count).toBe(0);
    const still = await prisma.student.findUnique({ where: { id: b.student.id } });
    expect(still.firstName).toBe('Sam');
  });

  it('creates rows in its own school, and refuses data that names another school', async () => {
    const dbA = forSchool(A.id);
    const s = await dbA.student.create({
      data: { admissionNumber: '2027/099', firstName: 'New', lastName: 'Kid', gender: 'female', admissionDate: new Date('2027-01-10') },
    });
    expect(s.schoolId).toBe(A.id);
    await expect(
      dbA.student.create({
        data: { schoolId: B.id, admissionNumber: '2027/098', firstName: 'X', lastName: 'Y', gender: 'male', admissionDate: new Date('2027-01-10') },
      }),
    ).rejects.toMatchObject({ code: 'TENANT_VIOLATION' });
    await expect(dbA.student.update({ where: { id: s.id }, data: { schoolId: B.id } })).rejects.toMatchObject({ code: 'TENANT_VIOLATION' });
    await prisma.student.delete({ where: { id: s.id } });
  });

  it("school A cannot assign school B's teacher through the scoped client either", async () => {
    const dbA = forSchool(A.id);
    await expect(dbA.classSubject.create({ data: { classId: a.cls.id, subjectId: a.subject.id, teacherId: b.teacher.id } })).rejects.toMatchObject({
      code: expect.stringMatching(/P2003|P2002/),
    });
    await expect(dbA.schoolClass.update({ where: { id: a.cls.id }, data: { classTeacherId: b.teacher.id } })).rejects.toMatchObject({ code: 'P2003' });
  });

  it('only returns related rows of the same school through include', async () => {
    const dbA = forSchool(A.id);
    const inv = await dbA.invoice.findUnique({ where: { id: a.invoice.id }, include: { student: true, payments: true, term: true } });
    expect(inv.student.schoolId).toBe(A.id);
    expect(inv.term.schoolId).toBe(A.id);
    expect(inv.payments.every((p) => p.schoolId === A.id)).toBe(true);
  });
});

describe('tokens cannot be bent to reach another school', () => {
  it("a token whose school id was changed to school B's is rejected", async () => {
    const forged = jwt.sign({ sid: B.id, role: 'admin', tv: 0 }, process.env.JWT_SECRET, {
      subject: usersA.admin.id,
      audience: 'school',
      expiresIn: '1h',
      algorithm: 'HS256',
    });
    const res = await api().get('/api/settings').set(bearer(forged));
    expect(res.status).toBe(401);
  });

  it('a token signed with another secret is rejected', async () => {
    const forged = jwt.sign({ sid: B.id, role: 'admin', tv: 0 }, 'not-the-real-secret-not-the-real-secret', {
      subject: usersB.admin.id,
      audience: 'school',
      algorithm: 'HS256',
    });
    const res = await api().get('/api/settings').set(bearer(forged));
    expect(res.status).toBe(401);
  });

  it("a schoolId in the query or body doesn't change which school is used", async () => {
    const token = await loginAs('admin', 'alpha');
    const res = await api().get(`/api/settings?schoolId=${B.id}`).set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.settings.name).toBe('Alpha School');
  });
});
