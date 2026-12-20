// The API clients for the web app, built on the fetch-based client in
// @smc/shared (which the React Native app will reuse).
//
// There are TWO separate sessions, because the platform is multi-tenant:
//   api          a school user (admin, bursar, teacher, parent, student).
//                The token carries their school; the API scopes every school
//                route to it. The web app never sends a school id itself.
//   platformApi  a platform administrator (the SaaS owner's staff).
// The API refuses a school token on platform routes and the other way round,
// so the two never share a token.
import { createApiClient } from '@smc/shared';
import { readStorage, writeStorage } from '../utils/storage.js';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

/**
 * JWT storage under `key`. "Remember me" keeps the token in localStorage
 * (survives closing the browser); otherwise sessionStorage.
 */
export function createTokenStore(key) {
  return {
    get() {
      return readStorage(key, 'local') ?? readStorage(key, 'session');
    },
    set(token, { remember } = {}) {
      if (!token) {
        writeStorage(key, null, 'local');
        writeStorage(key, null, 'session');
        return;
      }
      // Keep using whichever store already holds the token unless told otherwise.
      const useLocal = remember ?? readStorage(key, 'local') !== null;
      writeStorage(key, useLocal ? token : null, 'local');
      writeStorage(key, useLocal ? null : token, 'session');
    },
  };
}

export const tokenStore = createTokenStore('smc.token');
export const platformTokenStore = createTokenStore('smc.platformToken');

let unauthorizedHandler = null;
let platformUnauthorizedHandler = null;

/** AuthContext registers this so any 401 on a school route signs the school user out. */
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

/** PlatformAuthContext registers this so any 401 on a platform route signs the platform admin out. */
export function setPlatformUnauthorizedHandler(fn) {
  platformUnauthorizedHandler = fn;
}

/** School user's client: sends the school token. */
export const api = createApiClient({
  baseUrl: API_URL,
  getToken: () => tokenStore.get(),
  onUnauthorized: (err) => unauthorizedHandler?.(err),
});

/** Platform administrator's client: sends the platform token. */
export const platformApi = createApiClient({
  baseUrl: API_URL,
  getToken: () => platformTokenStore.get(),
  onUnauthorized: (err) => platformUnauthorizedHandler?.(err),
});
