// The signed-in school admin's own platform account (school admins only).
// Works while the school is pending, suspended or expired. Matches the real API:
//   GET  /school-account           -> { school, subscriptions, billing }
//        billing = the next monthly invoice if made now (per-user pricing, parents free)
//   POST /school-account/payments  -> 201 { payment }
//   POST /school-account/renewals  -> 201 { subscription } new invoice, or
//                                     200 { subscription } waiting invoice recalculated
// The school is always the signed-in user's own; no school id is ever sent.
import { api } from './apiClient.js';

export const schoolAccountService = {
  get: () => api.schoolAccount.get(),
  submitPayment: (payment) => api.schoolAccount.submitPayment(payment),
  renew: (planCode) => api.schoolAccount.renew(planCode),
  plans: () => api.registration.plans(),
};
