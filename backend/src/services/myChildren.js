// "My Children": what a signed-in parent or guardian may see about the
// students linked to their own guardian record (Guardian.userId = this user).
// Works for any role, so a teacher or admin who is also a parent sees it too.
// Only these children, only through req.db (this school), read-only.
import { addAttendance, attendanceRate, emptyAttendanceCounts, guardianFullName, studentFullName } from '@smc/shared';
import { classInfo, photoUrl } from './students.js';

const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export async function getMyChildren(req) {
  const { db, schoolId, user } = req;
  const [guardian, year] = await Promise.all([db.guardian.findFirst({
    where: { userId: user.id },
    select: {
      id: true,
      title: true,
      firstName: true,
      lastName: true,
      students: {
        orderBy: { student: { firstName: 'asc' } },
        select: {
          relationship: true,
          isPrimary: true,
          isEmergencyContact: true,
          student: {
            select: {
              id: true,
              admissionNumber: true,
              firstName: true,
              middleName: true,
              lastName: true,
              gender: true,
              dateOfBirth: true,
              admissionDate: true,
              status: true,
              archivedAt: true,
              medicalConditions: true,
              allergies: true,
              medication: true,
              photo: { select: { updatedAt: true } },
              enrollments: {
                orderBy: { academicYear: { startDate: 'desc' } },
                take: 1,
                include: {
                  class: { select: { id: true, name: true, levelId: true, stream: true, classTeacher: { select: { title: true, firstName: true, lastName: true } } } },
                  academicYear: { select: { name: true } },
                },
              },
              guardians: {
                orderBy: { isPrimary: 'desc' },
                select: { guardianId: true, relationship: true, isPrimary: true, guardian: { select: { title: true, firstName: true, lastName: true, phone: true } } },
              },
            },
          },
        },
      },
    },
  }), db.academicYear.findFirst({ where: { isCurrent: true }, select: { name: true, startDate: true, endDate: true } })]);
  if (!guardian) return { guardian: null, children: [] };

  // Attendance this academic year (details: /api/attendance/students/:id).
  const ids = guardian.students.map((l) => l.student.id);
  const marks = ids.length && year
    ? await db.attendanceRecord.groupBy({ by: ['studentId', 'status'], where: { studentId: { in: ids }, date: { gte: year.startDate, lte: year.endDate } }, _count: { _all: true } })
    : [];
  const attendanceOf = (id) => {
    const c = emptyAttendanceCounts();
    for (const m of marks) if (m.studentId === id) addAttendance(c, m.status, m._count._all);
    return { year: year?.name ?? null, ...c, rate: attendanceRate(c) };
  };

  return {
    guardian: { id: guardian.id, name: guardianFullName(guardian) },
    children: guardian.students.map(({ relationship, isPrimary, isEmergencyContact, student: s }) => {
      const enrollment = s.enrollments[0];
      const teacher = enrollment?.class.classTeacher;
      return {
        id: s.id,
        admissionNumber: s.admissionNumber,
        firstName: s.firstName,
        middleName: s.middleName,
        lastName: s.lastName,
        name: studentFullName(s),
        gender: s.gender,
        dateOfBirth: isoDay(s.dateOfBirth),
        admissionDate: isoDay(s.admissionDate),
        status: s.status,
        archived: Boolean(s.archivedAt),
        photoUrl: photoUrl(schoolId, s.id, s.photo),
        currentClass: classInfo(enrollment),
        classTeacher: teacher ? [teacher.title, teacher.firstName, teacher.lastName].filter(Boolean).join(' ') : null,
        medical: { medicalConditions: s.medicalConditions, allergies: s.allergies, medication: s.medication },
        myRelationship: relationship,
        iAmPrimary: isPrimary,
        iAmEmergencyContact: isEmergencyContact,
        attendance: attendanceOf(s.id),
        guardians: s.guardians
          .filter((g) => g.guardianId !== guardian.id)
          .map((g) => ({ name: guardianFullName(g.guardian), relationship: g.relationship, isPrimary: g.isPrimary, phone: g.guardian.phone })),
      };
    }),
  };
}
