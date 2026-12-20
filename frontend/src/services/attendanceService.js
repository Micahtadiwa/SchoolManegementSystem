// Attendance for the signed-in user's school (the API takes the school from the
// token). Real endpoints: /api/attendance … (backend/src/routes/attendance.js).
import { api } from './apiClient.js';

export const attendanceService = {
  options: (academicYearId) => api.attendance.options(academicYearId),
  dashboard: (query) => api.attendance.dashboard(query).then((d) => d.dashboard),
  register: (classId, date) => api.attendance.register(classId, date).then((d) => d.register),
  /** @returns {Promise<{ saved, notified, register }>} */
  saveRegister: (body) => api.attendance.saveRegister(body),
  student: (id, query) => api.attendance.student(id, query).then((d) => d.history),
  reports: (query) => api.attendance.reports(query).then((d) => d.report),
  mine: () => api.attendance.mine(),
};
