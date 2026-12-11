import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { get, post } from './api.js';

const Ctx = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading, null = logged out
  const [config, setConfig] = useState(null);
  const [programs, setPrograms] = useState(null);
  const [toasts, setToasts] = useState([]);

  const refreshUser = useCallback(async () => {
    try {
      const { user } = await get('/auth/me');
      setUser(user);
      return user;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refreshUser();
    get('/public/config').then(setConfig).catch(() => setConfig({ settings: { brand_name: 'My Block Trade' } }));
    get('/public/programs').then((d) => setPrograms(d.programs)).catch(() => setPrograms([]));
    // remember affiliate code from ?ref=
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref) try { localStorage.setItem('mbt_ref', ref); } catch { /* storage unavailable */ }
  }, [refreshUser]);

  const toast = useCallback((message, tone = '') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => {});
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, setUser, refreshUser, config, settings: config?.settings || {}, programs, setPrograms, toast, logout }),
    [user, refreshUser, config, programs, toast, logout],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>{t.message}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useApp = () => useContext(Ctx);
