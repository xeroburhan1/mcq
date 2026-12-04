import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { get, post, setAuthLostHandler } from './api.js';

// ---------- router ----------
const RouterCtx = createContext(null);
export function Router({ children }) {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const f = () => setPath(location.pathname);
    addEventListener('popstate', f);
    return () => removeEventListener('popstate', f);
  }, []);
  const go = useCallback((to, { replace = false } = {}) => {
    if (to === location.pathname + location.search) return;
    history[replace ? 'replaceState' : 'pushState'](null, '', to);
    setPath(location.pathname);
    scrollTo(0, 0);
  }, []);
  return <RouterCtx.Provider value={{ path, go }}>{children}</RouterCtx.Provider>;
}
export const useRouter = () => useContext(RouterCtx);
export function Link({ to, children, className, onClick, ...r }) {
  const { go, path } = useRouter();
  return (
    <a href={to} className={className} {...r} onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault(); onClick?.(e); go(to);
    }}>{typeof children === 'function' ? children(path === to) : children}</a>
  );
}
export function match(pattern, path) {
  const a = pattern.split('/').filter(Boolean), b = path.split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const p = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] === ':') p[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return p;
}

// ---------- auth + settings + server clock ----------
const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = loading
  const [settings, setSettings] = useState({ brand: 'Complexity IT Job Care', batches: [] });
  const skew = useRef(0);
  const [toast, setToast] = useState(null);
  const [theme, setThemeState] = useState(() => { try { return localStorage.getItem('cx-theme') || ''; } catch { return ''; } });

  const syncClock = useCallback((serverNow) => {
    if (serverNow) skew.current = Date.parse(serverNow) - Date.now();
  }, []);
  const now = useCallback(() => Date.now() + skew.current, []);

  const refresh = useCallback(async () => {
    try {
      const r = await get('/auth/me');
      setUser(r.user || null);
      if (r.settings) setSettings(r.settings);
    } catch { setUser(null); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { setAuthLostHandler(() => setUser(null)); }, []);

  const flash = useCallback((msg, bad) => {
    setToast({ msg, bad });
    clearTimeout(flash.t);
    flash.t = setTimeout(() => setToast(null), 3200);
  }, []);
  const setTheme = (t) => {
    setThemeState(t);
    try { t ? localStorage.setItem('cx-theme', t) : localStorage.removeItem('cx-theme'); } catch {}
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  };
  const logout = async () => { try { await post('/auth/logout'); } catch {} setUser(null); };

  return (
    <AppCtx.Provider value={{ user, setUser, settings, refresh, now, syncClock, flash, theme, setTheme, logout }}>
      {children}
      {toast && <div className={'toast' + (toast.bad ? ' bad' : '')} role="status">{toast.msg}</div>}
    </AppCtx.Provider>
  );
}

// ---------- tiny data hook ----------
export function useLoad(fn, deps = []) {
  const [s, set] = useState({ loading: true, data: null, error: null });
  const reload = useCallback(async (silent) => {
    if (!silent) set((x) => ({ ...x, loading: true, error: null }));
    try { set({ loading: false, data: await fn(), error: null }); }
    catch (e) { set((x) => ({ loading: false, data: silent ? x.data : null, error: e })); }
  }, deps); // eslint-disable-line
  useEffect(() => { reload(); }, [reload]);
  return { ...s, reload };
}

export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const i = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(i); }, [ms]);
}
