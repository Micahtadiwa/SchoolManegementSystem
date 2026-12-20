import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { computeThemeVars, resolveThemeMode } from '@smc/shared';
import { useAuth } from './AuthContext.jsx';
import { useSchool } from './SchoolContext.jsx';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
import { loadFont } from '../utils/fonts.js';

export const BrandingContext = createContext(null);

const DARK_QUERY = '(prefers-color-scheme: dark)';
const DEFAULT_FAVICON = '/favicon.svg';

/** The platform console and the super admin dashboard never take a school's look. */
const isUnbrandedPath = (p) => p === '/platform' || p.startsWith('/platform/') || p.startsWith('/superadmindashboard');

/** 'light' | 'dark' for a theme setting, following the device for 'system'. */
export function useThemeMode(theme) {
  const prefersDark = useMediaQuery(DARK_QUERY);
  return resolveThemeMode(theme, prefersDark);
}

function setFavicon(href) {
  let link = document.querySelector('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  const type = href === DEFAULT_FAVICON ? 'image/svg+xml' : '';
  if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  if (type) link.setAttribute('type', type);
  else link.removeAttribute('type');
}

/**
 * Applies the school's branding to the WHOLE app: colours, light/dark theme
 * and font become CSS variables on <html> (the same variables theme.css
 * defines, so every component follows), and the favicon is swapped.
 *
 * Whose branding:
 * - signed in: the user's own school (SchoolContext, from GET /settings);
 * - sign-in page: the school whose code is typed (the page calls setLoginBranding);
 * - platform console: none, always the default theme.
 */
export function BrandingProvider({ children }) {
  const { user } = useAuth();
  const { branding: schoolBranding } = useSchool();
  const { pathname } = useLocation();
  const [loginBranding, setLoginBrandingState] = useState(null);

  const active = isUnbrandedPath(pathname) ? null : user ? schoolBranding : loginBranding;
  const appearance = active?.appearance ?? null;
  const mode = useThemeMode(appearance?.theme ?? 'light');

  const vars = useMemo(() => (appearance ? computeThemeVars(appearance, mode) : null), [appearance, mode]);

  // Set the variables before paint, and remove the ones we set when they change.
  const applied = useRef([]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    for (const name of applied.current) root.style.removeProperty(name);
    applied.current = [];
    if (vars) {
      for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
      applied.current = Object.keys(vars);
    }
    root.style.colorScheme = vars ? mode : '';
    root.dataset.theme = vars ? mode : 'light';
  }, [vars, mode]);

  useLayoutEffect(() => {
    if (appearance?.font) loadFont(appearance.font);
  }, [appearance?.font]);

  const faviconUrl = active?.faviconUrl ?? null;
  useLayoutEffect(() => {
    setFavicon(faviconUrl ?? DEFAULT_FAVICON);
  }, [faviconUrl]);

  const setLoginBranding = useCallback((b) => setLoginBrandingState(b ?? null), []);

  const value = useMemo(() => ({ branding: active, mode, setLoginBranding }), [active, mode, setLoginBranding]);
  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding() {
  const ctx = useContext(BrandingContext);
  if (!ctx) throw new Error('useBranding must be used inside <BrandingProvider>');
  return ctx;
}
