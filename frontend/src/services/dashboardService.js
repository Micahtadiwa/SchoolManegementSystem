// Home dashboard: real figures from /api/dashboard (one request, scoped by the
// API to the user's own school and role) plus the newest students from the
// Students API. The web app never sends a school id.
import { studentFullName } from '@smc/shared';
import { api } from './apiClient.js';
import { studentService } from './studentService.js';

export const dashboardService = {
  /** Year, term, stat cards and every section the role may see. */
  get: () => api.dashboard.get(),

  /** The five newest students. */
  getRecentRegistrations: async () => {
    const { students } = await studentService.list({ sort: 'recent', pageSize: 5 });
    return {
      items: students.map((s) => ({
        id: s.id,
        name: studentFullName(s),
        admissionNo: s.admissionNumber,
        className: s.currentClass?.name ?? '—',
        guardian: s.primaryGuardian?.name ?? '—',
        date: s.admissionDate,
        photoUrl: s.photoUrl,
        to: `/students/${s.id}`,
      })),
    };
  },
};
