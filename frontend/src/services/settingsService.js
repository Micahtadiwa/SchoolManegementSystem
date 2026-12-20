// The signed-in user's own school's settings and branding. These match the
// real API endpoints (the API picks the school from the token):
//   GET /settings  (any signed-in user) -> { settings }
//   PUT /settings  (admin only)         -> { settings }
import { api } from './apiClient.js';

export const settingsService = {
  get: () => api.settings.get(),
  /**
   * Saves settings. `payload` holds the plain fields plus the branding
   * sections (appearance, loginPage, contact, registration, documents) and
   * `images` ({ logo: dataUrl } replaces, { logo: null } removes).
   */
  update: (payload) => api.settings.update(payload),
};
