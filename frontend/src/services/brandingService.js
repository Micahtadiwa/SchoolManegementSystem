// School branding for display: turns settings (signed in) or the public
// branding endpoint (sign-in page) into one shape, and remembers the last
// school's branding on this device so pages don't flash the default look
// while the API answers. The API is the only real store; the cache is only a
// head start and is replaced as soon as fresh branding arrives.
import { DEFAULT_APPEARANCE, DEFAULT_LOGIN_PAGE, resolveImageUrl, withDefaults } from '@smc/shared';
import { api, API_URL } from './apiClient.js';
import { readJson, writeJson } from '../utils/storage.js';

const CACHE_KEY = 'smc.branding';

/** Full URL for an image path from the API (or a link as it is). */
export const imageUrl = (pathOrUrl) => resolveImageUrl(API_URL, pathOrUrl);

/**
 * @typedef {object} Branding
 * @property {string|null} code
 * @property {string} name
 * @property {string|null} motto
 * @property {string|null} description
 * @property {string|null} logoUrl            uploaded logo, else the logo link
 * @property {string|null} faviconUrl
 * @property {string|null} loginLogoUrl       sign-in logo, else the logo
 * @property {string|null} loginBackgroundUrl
 * @property {object} appearance
 * @property {object} loginPage
 */

/** @returns {Branding} from GET /settings */
export function brandingFromSettings(settings, code = null) {
  const logoUrl = imageUrl(settings.images?.logo ?? settings.logoUrl);
  return {
    code,
    name: settings.name,
    motto: settings.motto ?? null,
    description: settings.description ?? null,
    logoUrl,
    faviconUrl: imageUrl(settings.images?.favicon),
    loginLogoUrl: imageUrl(settings.images?.loginLogo) ?? logoUrl,
    loginBackgroundUrl: imageUrl(settings.images?.loginBackground),
    appearance: withDefaults(DEFAULT_APPEARANCE, settings.appearance),
    loginPage: withDefaults(DEFAULT_LOGIN_PAGE, settings.loginPage),
  };
}

/** @returns {Branding} from GET /public/schools/:code/branding */
function brandingFromPublic(b) {
  const logoUrl = imageUrl(b.logo);
  return {
    code: b.code,
    name: b.name,
    motto: b.motto ?? null,
    description: b.description ?? null,
    logoUrl,
    faviconUrl: imageUrl(b.images?.favicon),
    loginLogoUrl: imageUrl(b.images?.loginLogo) ?? logoUrl,
    loginBackgroundUrl: imageUrl(b.images?.loginBackground),
    appearance: withDefaults(DEFAULT_APPEARANCE, b.appearance),
    loginPage: withDefaults(DEFAULT_LOGIN_PAGE, b.loginPage),
  };
}

export const brandingService = {
  /** Public, no sign-in. Rejects with 404 NOT_FOUND for an unknown code. */
  getPublic: (code) => api.publicBranding.get(code).then(brandingFromPublic),

  /** Branding of the school last signed in to on this device (or null). */
  getCached: () => {
    const b = readJson(CACHE_KEY);
    return b?.name ? { ...b, appearance: withDefaults(DEFAULT_APPEARANCE, b.appearance), loginPage: withDefaults(DEFAULT_LOGIN_PAGE, b.loginPage) } : null;
  },
  /** @param {Branding|null} b */
  cache: (b) => writeJson(CACHE_KEY, b?.code ? b : null),
};
