// School user auth. These match the real API endpoints:
//   POST /auth/login           { schoolCode, username, password } -> { token, user }
//   GET  /auth/me              -> { user }   (user.school.access says if the school can be used)
//   POST /auth/change-password { currentPassword, newPassword } -> { token }
import { api } from './apiClient.js';
import { readStorage, writeStorage } from '../utils/storage.js';

const SCHOOL_CODE_KEY = 'smc.schoolCode';

export const authService = {
  login: (schoolCode, username, password) => api.auth.login(schoolCode, username, password),
  getCurrentUser: () => api.auth.me(),
  changePassword: (currentPassword, newPassword) => api.auth.changePassword(currentPassword, newPassword),

  /** The school code last used on this device, so users don't retype it. */
  getLastSchoolCode: () => readStorage(SCHOOL_CODE_KEY) ?? '',
  setLastSchoolCode: (code) => writeStorage(SCHOOL_CODE_KEY, code || null),
};
