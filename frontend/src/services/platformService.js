// Platform administration. Every call uses the PLATFORM token (platformApi);
// the API checks the platform role on each request, so hiding a button here
// is only a convenience, never the protection.
//   any platform role:  stats, schools, approve/reject/suspend/reactivate,
//                       payments verify/reject, audit log, GET plans
//   super_admin only:   create/edit plans, platform administrators
import { platformApi } from './apiClient.js';

const p = platformApi.platform;

export const platformService = {
  login: (email, password) => p.login(email, password),
  me: () => p.me(),
  changePassword: (currentPassword, newPassword) => p.changePassword(currentPassword, newPassword),

  stats: () => p.stats(),
  auditLog: (query) => p.auditLog(query),

  schools: {
    /** query: { status, approvalStatus, payment: unpaid|awaiting_verification|paid, q, page, pageSize (≤100) } */
    list: (query) => p.schools.list(query),
    get: (id) => p.schools.get(id),
    approve: (id) => p.schools.approve(id),
    reject: (id, reason) => p.schools.reject(id, reason),
    suspend: (id, reason) => p.schools.suspend(id, reason),
    reactivate: (id) => p.schools.reactivate(id),
  },

  payments: {
    /** query: { status: pending|verified|rejected, schoolId, page, pageSize } */
    list: (query) => p.payments.list(query),
    verify: (id) => p.payments.verify(id),
    reject: (id, reason) => p.payments.reject(id, reason),
  },

  plans: {
    list: () => p.plans.list(),
    create: (plan) => p.plans.create(plan),
    update: (id, changes) => p.plans.update(id, changes),
  },

  admins: {
    list: () => p.admins.list(),
    create: (admin) => p.admins.create(admin),
    update: (id, changes) => p.admins.update(id, changes),
  },
};
