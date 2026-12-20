import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { settingsService } from '../services/settingsService.js';
import { brandingFromSettings, brandingService } from '../services/brandingService.js';
import { isSchoolAccessError } from '../utils/errors.js';
import { useAuth } from './AuthContext.jsx';

export const SchoolContext = createContext(null);

/**
 * The signed-in user's OWN school: its settings (name, logo, motto, currency,
 * branding …). Every user belongs to one school and the API returns only that
 * school's settings, so there is never a school to choose here.
 *
 * `branding` (see brandingService: name, logo, colours, sign-in page …) is
 * what the app shows. Before settings load it comes from this device's cache
 * of the school last signed in to (keyed by school code), so the school's look
 * appears at once after a refresh.
 */
export function SchoolProvider({ children }) {
  const { user, schoolAccess, refreshUser } = useAuth();
  const [settingsState, setSettingsState] = useState(null);
  const [error, setError] = useState(null);
  const [cachedBranding, setCachedBranding] = useState(() => brandingService.getCached());

  const schoolCode = user?.school?.code ?? null;

  const setSettings = useCallback(
    (next) => {
      setSettingsState(next);
      if (next) {
        const b = brandingFromSettings(next, schoolCode);
        brandingService.cache(b);
        setCachedBranding(b);
      }
    },
    [schoolCode],
  );

  const onLoadError = useCallback(
    (err) => {
      setError(err);
      // The school was suspended / expired while signed in: reload the user so
      // the app switches to the "school unavailable" screens.
      if (isSchoolAccessError(err)) refreshUser().catch(() => {});
    },
    [refreshUser],
  );

  const reload = useCallback(async () => {
    try {
      setError(null);
      setSettings(await settingsService.get());
    } catch (err) {
      onLoadError(err);
    }
  }, [setSettings, onLoadError]);

  // Load settings whenever a user signs in, but only if their school may be used
  // (the API refuses school routes for pending / suspended / expired schools).
  const canLoad = Boolean(user) && schoolAccess.allowed;
  useEffect(() => {
    if (!canLoad) return undefined;
    let cancelled = false;
    settingsService.get().then(
      (s) => !cancelled && (setError(null), setSettings(s)),
      (err) => !cancelled && onLoadError(err),
    );
    return () => {
      cancelled = true;
    };
  }, [canLoad, user?.id, setSettings, onLoadError]);

  // Settings are only exposed while signed in.
  const settings = user && settingsState ? settingsState : null;

  const branding = useMemo(() => {
    if (settings) return brandingFromSettings(settings, schoolCode);
    if (user?.school) {
      // Signed in, settings not loaded yet (or the school is blocked): the
      // cached look if it's this school's, with the name and logo from the user.
      const own = cachedBranding?.code === schoolCode ? cachedBranding : null;
      return { ...own, code: schoolCode, name: user.school.name, logoUrl: own?.logoUrl ?? user.school.logoUrl ?? null };
    }
    return cachedBranding;
  }, [settings, schoolCode, user?.school, cachedBranding]);

  // The platform console sets its own title.
  const { pathname } = useLocation();
  const inPlatform = pathname === '/platform' || pathname.startsWith('/platform/');
  useEffect(() => {
    if (inPlatform) return;
    document.title = branding?.name ? `${branding.name} · School Management` : 'School Management System';
  }, [branding?.name, inPlatform]);

  const value = useMemo(
    () => ({ settings, branding, error, reload, setSettings }),
    [settings, branding, error, reload, setSettings],
  );
  return <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>;
}

export function useSchool() {
  const ctx = useContext(SchoolContext);
  if (!ctx) throw new Error('useSchool must be used inside <SchoolProvider>');
  return ctx;
}
