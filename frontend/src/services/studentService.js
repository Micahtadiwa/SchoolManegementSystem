// Students of the signed-in user's school (the API takes the school from the
// token). Real endpoints: /api/students … (backend/src/routes/students.js).
// Photo and document links come back as signed paths; they are turned into
// full URLs here so pages can use them directly in <img> / <a>.
import { resolveImageUrl } from '@smc/shared';
import { api, API_URL } from './apiClient.js';

const full = (path) => resolveImageUrl(API_URL, path);

const withUrls = (s) =>
  s && {
    ...s,
    photoUrl: full(s.photoUrl),
    documents: s.documents?.map((d) => ({ ...d, url: full(d.url) })) ?? s.documents,
  };

export const studentService = {
  stats: () => api.students.stats(),
  options: () => api.students.options(),
  nextAdmissionNumber: (academicYear) => api.students.nextAdmissionNumber(academicYear),
  list: (query) => api.students.list(query).then((r) => ({ ...r, students: r.students.map(withUrls) })),
  get: (id) => api.students.get(id).then(withUrls),
  create: (payload) => api.students.create(payload),
  update: (id, payload) => api.students.update(id, payload).then(withUrls),
  updateMedical: (id, medical) => api.students.updateMedical(id, medical),
  transfer: (id, placement) => api.students.transfer(id, placement).then(withUrls),
  archive: (id, body) => api.students.archive(id, body).then(withUrls),
  restore: (id) => api.students.restore(id).then(withUrls),
  createAccount: (id, body) => api.students.createAccount(id, body),
  updateAccount: (id, body) => api.students.updateAccount(id, body),
  resetPassword: (id) => api.students.resetPassword(id),
  searchGuardians: (q) => api.students.searchGuardians(q),
  addDocument: (id, doc) => api.students.addDocument(id, doc).then((d) => ({ ...d, url: full(d.url) })),
  deleteDocument: (id, docId) => api.students.deleteDocument(id, docId),
};
