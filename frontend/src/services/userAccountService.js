// User Account Management (admins): /api/user-accounts (backend/src/routes/userAccounts.js).
import { api } from './apiClient.js';

export const userAccountService = {
  list: (query) => api.userAccounts.list(query),
  get: (id) => api.userAccounts.get(id),
  setStatus: (id, body) => api.userAccounts.setStatus(id, body),
};
