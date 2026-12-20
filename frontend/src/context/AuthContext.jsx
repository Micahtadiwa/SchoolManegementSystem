import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setUnauthorizedHandler, tokenStore } from '../services/apiClient.js';
import { authService } from '../services/authService.js';
import { readJson, readStorage, writeJson } from '../utils/storage.js';

export const AuthContext = createContext(null);

export const SESSION_ENDED = 'Your session has ended. Please sign in again.';

const OPEN_ACCESS = Object.freeze({ allowed: true, code: null, message: null });

// The last user loaded for the saved token, kept next to the token (local when
// "remember me", otherwise session storage). On a page refresh the app shows
// straight away with it while /auth/me re-checks the session in the background;
// the API still checks every request, so a stale copy can't grant anything.
const USER_KEY = 'smc.user';

function readCachedUser() {
  if (!tokenStore.get()) return null;
  return readJson(USER_KEY, null, 'local') ?? readJson(USER_KEY, null, 'session');
}

function writeCachedUser(u) {
  writeJson(USER_KEY, null, 'local');
  writeJson(USER_KEY, null, 'session');
  if (u && tokenStore.get()) writeJson(USER_KEY, u, readStorage('smc.token', 'local') !== null ? 'local' : 'session');
}

/**
 * The signed-in SCHOOL user. Every school user belongs to exactly one school
 * (user.school); the API takes the school from the token, so the web app
 * never chooses or sends a school id.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(readCachedUser);
  // 'loading' while a saved token is checked on page refresh (only when there is
  // no cached user to show meanwhile), then 'ready'.
  const [status, setStatus] = useState(() => (tokenStore.get() && !readCachedUser() ? 'loading' : 'ready'));

  useEffect(() => writeCachedUser(user), [user]);
  // Message for the login page (e.g. after the session ended).
  const [notice, setNotice] = useState(null);

  const signOut = useCallback((message = null) => {
    tokenStore.set(null);
    setUser(null);
    setNotice(message);
    setStatus('ready');
  }, []);

  // Any 401 while signed in: clear the token. ProtectedRoute then sends the user to /login.
  // (A 403 with a SCHOOL_* code is NOT a sign-out: the school is blocked, see refreshUser.)
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (tokenStore.get()) signOut(SESSION_ENDED);
    });
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  // On page refresh, load the current user from the saved token.
  useEffect(() => {
    if (!tokenStore.get()) return undefined;
    let cancelled = false;
    authService
      .getCurrentUser()
      .then((u) => !cancelled && setUser(u))
      .catch((err) => {
        // 401 is handled above; for network errors keep the token so a refresh can retry.
        if (!cancelled && err.status !== 401) setNotice(err.message);
      })
      .finally(() => !cancelled && setStatus('ready'));
    return () => {
      cancelled = true;
    };
  }, []);

  /** Stores a token + user the API just issued (sign-in or new registration). */
  const startSession = useCallback((token, u, { remember = true } = {}) => {
    tokenStore.set(token, { remember });
    if (u?.school?.code) authService.setLastSchoolCode(u.school.code);
    setNotice(null);
    setUser(u);
    return u;
  }, []);

  const login = useCallback(
    async (schoolCode, username, password, { remember = true } = {}) => {
      const { token, user: u } = await authService.login(schoolCode, username, password);
      return startSession(token, u, { remember });
    },
    [startSession],
  );

  /**
   * Reloads the user (and their school's status). Call it when the API says the
   * school can't be used (403 SCHOOL_* / SUBSCRIPTION_EXPIRED) so the app
   * switches to the "school unavailable" screens, or after a payment/renewal.
   */
  const refreshUser = useCallback(async () => {
    if (!tokenStore.get()) return null;
    const u = await authService.getCurrentUser();
    setUser(u);
    return u;
  }, []);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const { token } = await authService.changePassword(currentPassword, newPassword);
    tokenStore.set(token); // the old token no longer works
    // A temporary password has now been replaced: reload the user so the app opens up.
    setUser((u) => (u?.mustChangePassword ? { ...u, mustChangePassword: false } : u));
  }, []);

  const value = useMemo(
    () => ({
      user,
      school: user?.school ?? null,
      /** { allowed, code, message } — whether the user's school may use the system right now. */
      schoolAccess: user?.school?.access ?? OPEN_ACCESS,
      loading: status === 'loading',
      notice,
      clearNotice: () => setNotice(null),
      login,
      startSession,
      refreshUser,
      logout: () => signOut(null),
      changePassword,
    }),
    [user, status, notice, login, startSession, refreshUser, signOut, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
