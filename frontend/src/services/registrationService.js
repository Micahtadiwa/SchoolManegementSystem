// Public (no sign-in) school registration. Matches the real API:
//   GET  /plans          -> { plans }
//   POST /registrations  -> 201 { token, user, school, subscription }
// A new school starts PENDING: it can't be used until a platform administrator
// approves it, which starts its free trial. After the trial it pays per user, monthly.
import { api } from './apiClient.js';

export const registrationService = {
  plans: () => api.registration.plans(),
  register: (data) => api.registration.register(data),
};
