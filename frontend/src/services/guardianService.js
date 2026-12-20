// Parents & guardians of the signed-in user's school (the API takes the school
// from the token). Real endpoints: /api/guardians … (backend/src/routes/guardians.js).
// Children's photo links come back as signed paths; they become full URLs here.
import { resolveImageUrl } from '@smc/shared';
import { api, API_URL } from './apiClient.js';

const full = (path) => resolveImageUrl(API_URL, path);
const withUrls = (g) => g && { ...g, children: g.children?.map((c) => ({ ...c, photoUrl: full(c.photoUrl) })) ?? g.children };

export const guardianService = {
  stats: () => api.guardians.stats(),
  list: (query) => api.guardians.list(query),
  get: (id) => api.guardians.get(id).then(withUrls),
  create: (body) => api.guardians.create(body).then((r) => ({ ...r, guardian: withUrls(r.guardian) })),
  update: (id, body) => api.guardians.update(id, body).then(withUrls),
  remove: (id) => api.guardians.remove(id),

  linkStudents: (id, students) => api.guardians.linkStudents(id, students).then(withUrls),
  updateLink: (id, studentId, body) => api.guardians.updateLink(id, studentId, body).then(withUrls),
  removeLink: (id, studentId) => api.guardians.removeLink(id, studentId).then((r) => ({ ...r, guardian: withUrls(r.guardian) })),

  linkableAccounts: () => api.guardians.linkableAccounts(),
  createAccount: (id, body) => api.guardians.createAccount(id, body),
  linkAccount: (id, userId) => api.guardians.linkAccount(id, userId),
  unlinkAccount: (id) => api.guardians.unlinkAccount(id).then(withUrls),
  updateAccount: (id, body) => api.guardians.updateAccount(id, body),
  resetPassword: (id) => api.guardians.resetPassword(id),
};
