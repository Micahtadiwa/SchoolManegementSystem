// Password Reset Management (admins): /api/password-resets (backend/src/routes/passwordResets.js).
import { api } from './apiClient.js';

export const passwordResetService = {
  searchUsers: (query) => api.passwordResets.searchUsers(query),
  getUser: (id) => api.passwordResets.getUser(id),
  reset: (id, body) => api.passwordResets.reset(id, body),
  history: (query) => api.passwordResets.history(query),
};
