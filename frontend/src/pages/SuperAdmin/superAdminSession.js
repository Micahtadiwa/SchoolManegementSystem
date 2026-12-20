import { createApiClient } from '@smc/shared';
import { API_URL, createTokenStore } from '../../services/apiClient.js';

/**
 * The super admin dashboard's own session: its own token, separate from the
 * platform console's (signing in to one never signs you in to the other).
 * Lives in the dashboard's lazy-loaded chunk, so other users never download it.
 *
 * The API answers 404 (not 401) to anything but a valid super admin token, so a
 * 401 or 404 here both mean "not signed in any more".
 */
export const superAdminTokenStore = createTokenStore('smc.saToken');

const client = createApiClient({ baseUrl: API_URL, getToken: () => superAdminTokenStore.get() });

export const isSignedOutError = (err) => err?.status === 401 || err?.status === 404;

export const superAdminService = {
  login: (email, password) => client.request('POST', '/superadmin/auth/login', { email, password }),
  overview: () => client.request('GET', '/superadmin/overview'),
};
