// The signed-in user's in-app notifications (/api/notifications). Modules
// create them on the server (e.g. Attendance tells parents about absences).
import { api } from './apiClient.js';

export const notificationService = {
  /** @returns {Promise<{ items: { id, title, body, link, read, at }[], unread: number }>} */
  list: () => api.notifications.list(),
  markRead: (id) => api.notifications.markRead(id),
  markAllRead: () => api.notifications.markAllRead(),
};
