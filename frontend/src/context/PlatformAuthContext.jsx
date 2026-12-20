import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { platformTokenStore, setPlatformUnauthorizedHandler } from '../services/apiClient.js';
import { platformService } from '../services/platformService.js';
import { SESSION_ENDED } from './AuthContext.jsx';

export const PlatformAuthContext = createContext(null);

/**
 * The signed-in PLATFORM administrator (the SaaS owner's staff). Completely
 * separate from the school session: its own sign-in page, token and API
 * client. A platform admin is never a school user, and vice versa.
 */
export function PlatformAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [status, setStatus] = useState(() => (platformTokenStore.get() ? 'loading' : 'ready'));
  const [notice, setNotice] = useState(null);

  const signOut = useCallback((message = null) => {
    platformTokenStore.set(null);
    setAdmin(null);
    setNotice(message);
    setStatus('ready');
  }, []);

  useEffect(() => {
    setPlatformUnauthorizedHandler(() => {
      if (platformTokenStore.get()) signOut(SESSION_ENDED);
    });
    return () => setPlatformUnauthorizedHandler(null);
  }, [signOut]);

  useEffect(() => {
    if (!platformTokenStore.get()) return undefined;
    let cancelled = false;
    platformService
      .me()
      .then((a) => !cancelled && setAdmin(a))
      .catch((err) => {
        if (!cancelled && err.status !== 401) setNotice(err.message);
      })
      .finally(() => !cancelled && setStatus('ready'));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email, password, { remember = true } = {}) => {
    const { token, admin: a } = await platformService.login(email, password);
    platformTokenStore.set(token, { remember });
    setNotice(null);
    setAdmin(a);
    return a;
  }, []);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const { token } = await platformService.changePassword(currentPassword, newPassword);
    platformTokenStore.set(token);
  }, []);

  const value = useMemo(
    () => ({
      admin,
      loading: status === 'loading',
      notice,
      clearNotice: () => setNotice(null),
      login,
      logout: () => signOut(null),
      changePassword,
    }),
    [admin, status, notice, login, signOut, changePassword],
  );

  return <PlatformAuthContext.Provider value={value}>{children}</PlatformAuthContext.Provider>;
}

export function usePlatformAuth() {
  const ctx = useContext(PlatformAuthContext);
  if (!ctx) throw new Error('usePlatformAuth must be used inside <PlatformAuthProvider>');
  return ctx;
}
