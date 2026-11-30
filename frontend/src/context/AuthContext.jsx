import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/services.js';
import {
  SESSION_CLEARED_EVENT,
  clearSession,
  readSession,
  writeSession,
} from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => readSession());

  // Keep React state in sync when the API client clears an expired session
  // or when another browser tab logs in / out.
  useEffect(() => {
    const sync = () => setSession(readSession());
    window.addEventListener(SESSION_CLEARED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SESSION_CLEARED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const persist = useCallback((data) => {
    const next = { token: data.token, user: data.user };
    writeSession(next);
    setSession(next);
    return next.user;
  }, []);

  const login = useCallback(
    async (email, password) => persist(await authApi.login({ email, password })),
    [persist],
  );

  const register = useCallback(
    async (payload) => persist(await authApi.register(payload)),
    [persist],
  );

  const logout = useCallback(() => {
    clearSession();
    setSession(null);
  }, []);

  /** Merge updated profile fields into the stored user. */
  const updateUser = useCallback((patch) => {
    setSession((current) => {
      if (!current) return current;
      const next = { ...current, user: { ...current.user, ...patch } };
      writeSession(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      user: session?.user || null,
      token: session?.token || null,
      isAuthenticated: Boolean(session?.token),
      isAdmin: session?.user?.role === 'ADMIN',
      login,
      register,
      logout,
      updateUser,
    }),
    [session, login, register, logout, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
