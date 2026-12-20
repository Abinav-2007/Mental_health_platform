// Signed-in session: server identity, on-device store and sync engine. Boots offline from the last known user.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';
import { LocalStore, deleteLocal } from './local';
import { SyncEngine, type SyncState } from './sync';

export interface Me {
  user: { id: string; email: string; role: 'user' | 'professional' | 'admin'; display_name: string; goals: string[]; is_synthetic: boolean };
  consents: Record<string, boolean>;
  ai: { mode: 'off' | 'gemini' | 'local'; available: boolean; reason?: string };
  pro: null | { role_type: string; registry: string; registration_no: string; verification_status: string };
}

interface Ctx {
  status: 'loading' | 'signed_out' | 'signed_in';
  me: Me | null;
  offlineBoot: boolean;
  store: LocalStore | null;
  sync: SyncEngine | null;
  refresh: () => Promise<void>;
  signedIn: () => Promise<void>;
  signOut: (mode: 'discard' | 'keep') => Promise<void>;
}

const SessionCtx = createContext<Ctx>(null as unknown as Ctx);
export const useSession = () => useContext(SessionCtx);
const CACHE = 'mh.user';
const LOGOUT_PENDING = 'mh.logoutPending';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Ctx['status']>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [store, setStore] = useState<LocalStore | null>(null);
  const [sync, setSync] = useState<SyncEngine | null>(null);
  const [offlineBoot, setOfflineBoot] = useState(false);

  const engine = useRef<SyncEngine | null>(null);
  const attach = useCallback(async (m: Me, key?: string) => {
    setMe(m);
    engine.current?.stop(); // re-attaching after an offline boot must not leave a second engine running
    if (m.user.role === 'user') {
      const s = await LocalStore.open(m.user.id, key);
      const e = new SyncEngine(s);
      engine.current = e;
      setStore(s);
      setSync(e);
      if (s.unlocked) void e.start();
    }
    setStatus('signed_in');
  }, []);

  const load = useCallback(async () => {
    // A sign-out made while offline must reach the server before the old session cookie can be reused.
    if (localStorage.getItem(LOGOUT_PENDING)) {
      try { await api('/auth/logout', { method: 'POST' }); localStorage.removeItem(LOGOUT_PENDING); } catch { /* still offline */ }
      setOfflineBoot(false); setMe(null); setStatus('signed_out');
      return;
    }
    try {
      const m = await api<Me & { user: Me['user'] & { local_key: string } }>('/auth/me');
      const { local_key, ...user } = m.user;
      const full: Me = { ...m, user };
      localStorage.setItem(CACHE, JSON.stringify(full));
      setOfflineBoot(false);
      await attach(full, local_key);
    } catch (e) {
      const cached = localStorage.getItem(CACHE);
      if (e instanceof ApiError && e.status === 0 && cached) {
        setOfflineBoot(true);
        await attach(JSON.parse(cached));
      } else {
        localStorage.removeItem(CACHE);
        setStatus('signed_out');
      }
    }
  }, [attach]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const onUnauth = () => { if (status === 'signed_in' && !offlineBoot) { sync?.stop(); setStatus('signed_out'); setMe(null); } };
    window.addEventListener('mh:unauthorized', onUnauth);
    return () => window.removeEventListener('mh:unauthorized', onUnauth);
  }, [status, offlineBoot, sync]);

  // Coming back online after an offline boot: re-validate the server session.
  useEffect(() => {
    if (!offlineBoot) return;
    const on = () => void load();
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [offlineBoot, load]);

  const refresh = useCallback(async () => {
    const m = await api<Me & { user: Me['user'] & { local_key?: string } }>('/auth/me');
    const { local_key: _k, ...user } = m.user;
    const full: Me = { ...m, user };
    localStorage.setItem(CACHE, JSON.stringify(full));
    setMe(full);
  }, []);

  const signOut = useCallback(async (mode: 'discard' | 'keep') => {
    sync?.stop();
    setOfflineBoot(false);
    localStorage.setItem(LOGOUT_PENDING, '1');
    try { await api('/auth/logout', { method: 'POST' }); localStorage.removeItem(LOGOUT_PENDING); } catch { /* retried on next load */ }
    if (store) { if (mode === 'keep') await store.lock(); else await store.destroy(); }
    else if (me) await deleteLocal(me.user.id).catch(() => {});
    localStorage.removeItem(CACHE);
    setStore(null); setSync(null); setMe(null); setStatus('signed_out');
  }, [store, sync, me]);

  return (
    <SessionCtx.Provider value={{ status, me, offlineBoot, store, sync, refresh, signedIn: async () => { localStorage.removeItem(LOGOUT_PENDING); await load(); }, signOut }}>
      {children}
    </SessionCtx.Provider>
  );
}

export function useSyncState(): SyncState | null {
  const { sync } = useSession();
  const [s, setS] = useState<SyncState | null>(sync?.state ?? null);
  useEffect(() => (sync ? sync.subscribe(setS) : undefined), [sync]);
  return sync ? s : null;
}

// Reload a value whenever local data changes (sync version bump).
export function useLocal<T>(fn: (s: LocalStore) => Promise<T>, deps: unknown[] = []): T | undefined {
  const { store } = useSession();
  const st = useSyncState();
  const [v, setV] = useState<T>();
  useEffect(() => {
    if (!store?.unlocked) return;
    let live = true;
    fn(store).then((x) => live && setV(x)).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, st?.version, ...deps]);
  return v;
}
