// Teachers & staff of the signed-in admin's school. Real endpoints:
// /api/staff … and /api/subjects (backend/src/routes/staff.js, subjects.js).
// Photo and document links come back as signed paths; they become full URLs
// here so pages can use them directly in <img> / <a>.
import { resolveImageUrl } from '@smc/shared';
import { api, API_URL } from './apiClient.js';

const full = (path) => resolveImageUrl(API_URL, path);
const withPhoto = (s) => s && { ...s, photoUrl: full(s.photoUrl) };
const withUrls = (s) => s && { ...withPhoto(s), documents: s.documents?.map((d) => ({ ...d, url: full(d.url) })) ?? s.documents };

export const staffService = {
  overview: () => api.staff.overview().then((o) => ({ ...o, recent: o.recent.map(withPhoto) })),
  options: () => api.staff.options(),
  nextStaffNumber: (employmentDate) => api.staff.nextStaffNumber(employmentDate),
  list: (query) => api.staff.list(query).then((r) => ({ ...r, staff: r.staff.map(withPhoto) })),
  get: (id) => api.staff.get(id).then(withUrls),
  create: (body) => api.staff.create(body),
  update: (id, body) => api.staff.update(id, body).then(withUrls),
  archive: (id, body) => api.staff.archive(id, body).then(withUrls),
  restore: (id) => api.staff.restore(id).then(withUrls),

  workload: (academicYear) => api.staff.workload(academicYear).then((r) => ({ ...r, teachers: r.teachers.map(withPhoto) })),
  assignments: (id, academicYear) => api.staff.assignments(id, academicYear),
  addAssignments: (id, body) => api.staff.addAssignments(id, body),
  removeAssignment: (id, assignmentId) => api.staff.removeAssignment(id, assignmentId),
  setClassTeacher: (id, body) => api.staff.setClassTeacher(id, body),
  removeClassTeacher: (id, classId) => api.staff.removeClassTeacher(id, classId),

  departments: () => api.staff.departments(),
  department: (id) => api.staff.department(id).then((d) => ({ ...d, members: d.members.map(withPhoto) })),
  createDepartment: (body) => api.staff.createDepartment(body),
  updateDepartment: (id, body) => api.staff.updateDepartment(id, body),
  addSuggestedDepartments: () => api.staff.addSuggestedDepartments(),

  linkableAccounts: () => api.staff.linkableAccounts(),
  createAccount: (id, body) => api.staff.createAccount(id, body),
  linkAccount: (id, userId) => api.staff.linkAccount(id, userId),
  updateAccount: (id, body) => api.staff.updateAccount(id, body),
  resetPassword: (id, password) => api.staff.resetPassword(id, password),

  addDocument: (id, doc) => api.staff.addDocument(id, doc).then((d) => ({ ...d, url: full(d.url) })),
  deleteDocument: (id, docId) => api.staff.deleteDocument(id, docId),
};

export const subjectService = {
  list: () => api.subjects.list(),
  create: (body) => api.subjects.create(body),
  update: (id, body) => api.subjects.update(id, body),
  addSuggested: () => api.subjects.addSuggested(),
};
