import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAppData } from '../data/AppDataContext';
import { t } from '../i18n';
import { logError } from '../logger';
import { ApiError, createApiClient, type ApiClient, type User } from './api';
import { sessionStore as defaultSessionStore, type Session, type SessionStore } from './session';
import { forgetSyncAccount, getConflictLog, hasLocalChanges, restoreConflict, syncNow as runSync, type ConflictEntry } from './syncService';

/** Thrown by signOut({ wipeLocal }) when local changes could not be backed up first; nothing was changed. */
export class UnsyncedChangesError extends Error {
  constructor() { super(t('settings.account.unsyncedChanges')); }
}

export type SyncStatus = 'signed-out' | 'idle' | 'syncing' | 'error';
export interface SyncApi {
  user: User | null;
  status: SyncStatus;
  lastSyncAt?: string;
  lastError?: string;
  conflictsCount: number;
  conflicts: ConflictEntry[];
  restoreConflict(entry: ConflictEntry): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  register(email: string, password: string): Promise<void>;
  /** With wipeLocal, syncs first and throws UnsyncedChangesError instead of wiping unsynced changes, unless force. */
  signOut(opts: { wipeLocal: boolean; force?: boolean }): Promise<void>;
  requestReset(email: string): Promise<void>;
  confirmReset(resetToken: string, newPassword: string): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  deleteAccount(password: string): Promise<void>;
  syncNow(): Promise<void>;
}

// Low battery/data use (NFR-11): debounce writes, retry slowly, no polling while idle.
const WRITE_DEBOUNCE_MS = 5_000;
const RETRY_MS = 5 * 60_000;

const Ctx = createContext<SyncApi | null>(null);
const defaultApi = createApiClient();

export function SyncProvider({ children, api = defaultApi, sessionStore = defaultSessionStore }: { children: ReactNode; api?: ApiClient; sessionStore?: SessionStore }) {
  const { repo, version, upsertMany } = useAppData();
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<SyncStatus>('signed-out');
  const [lastError, setLastError] = useState<string>();
  const [tick, setTick] = useState(0);
  const sessionRef = useRef<Session | null>(null);
  const running = useRef<Promise<void> | null>(null);

  const setAuth = useCallback(async (s: Session | null) => {
    sessionRef.current = s;
    await sessionStore.save(s);
    setSession(s);
    setStatus(s ? 'idle' : 'signed-out');
  }, [sessionStore]);

  // Screens re-read the repository on a version bump; an empty write is the only bump AppData exposes.
  const refreshLocal = useCallback(() => upsertMany('settings', []), [upsertMany]);

  const sync = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    if (running.current) return running.current;
    setStatus('syncing');
    running.current = (async () => {
      try {
        await runSync(repo, api, s.token, (c, rs) => upsertMany(c, rs as never));
        setLastError(undefined);
        setStatus('idle');
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await setAuth(null); // session expired or revoked: keep local data (NFR-12)
          await forgetSyncAccount(repo); // the next sign-in may be another account: full push+pull
          setLastError(t('settings.account.sessionExpired'));
          return;
        }
        logError(err, 'sync');
        setLastError(err instanceof ApiError && err.code === 'network' ? t('settings.account.offline') : err instanceof Error ? err.message : String(err));
        setStatus('error');
      } finally {
        running.current = null;
        setTick((n) => n + 1);
      }
    })();
    return running.current;
  }, [repo, api, upsertMany, setAuth]);

  useEffect(() => {
    sessionStore.load().then((s) => { if (s) { sessionRef.current = s; setSession(s); setStatus('idle'); } }, (err) => logError(err, 'session.load'));
  }, [sessionStore]);

  // Sync on sign-in / app start with a stored session.
  useEffect(() => { if (session) void sync(); }, [session, sync]);

  // Sync shortly after local writes.
  useEffect(() => {
    if (!session || !hasLocalChanges(repo)) return;
    const id = setTimeout(() => void sync(), WRITE_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [version, session, repo, sync]);

  // Sync when the app comes back to the foreground.
  useEffect(() => {
    if (!session) return;
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void sync(); });
    return () => sub.remove();
  }, [session, sync]);

  useEffect(() => {
    if (status !== 'error') return;
    const id = setInterval(() => void sync(), RETRY_MS);
    return () => clearInterval(id);
  }, [status, sync]);

  const value = useMemo<SyncApi>(() => {
    const token = () => {
      if (!sessionRef.current) throw new ApiError(401, 'unauthorized', t('settings.account.sessionExpired'));
      return sessionRef.current.token;
    };
    const clearLocal = async () => { await repo.clearAll(); await refreshLocal(); };
    const signedIn = async (p: Promise<Session>) => { const s = await p; setLastError(undefined); await setAuth(s); };
    return {
      user: session?.user ?? null,
      status,
      lastSyncAt: repo.getSyncState().lastSyncAt,
      lastError,
      conflictsCount: getConflictLog(repo).length,
      conflicts: getConflictLog(repo),
      restoreConflict: (entry) => restoreConflict(repo, entry, (c, rs) => upsertMany(c, rs as never)),
      signIn: (email, password) => signedIn(api.login(email.trim(), password)),
      register: (email, password) => signedIn(api.register(email.trim(), password)),
      async signOut({ wipeLocal, force }) {
        if (wipeLocal && !force) {
          await sync();
          if (hasLocalChanges(repo)) throw new UnsyncedChangesError();
        }
        const s = sessionRef.current;
        if (s) await api.logout(s.token).catch((err) => logError(err, 'logout')); // local sign-out works offline
        await setAuth(null);
        if (wipeLocal) await clearLocal();
        else await forgetSyncAccount(repo);
      },
      requestReset: (email) => api.requestReset(email.trim()),
      confirmReset: (resetToken, newPassword) => api.confirmReset(resetToken.trim(), newPassword),
      changePassword: (currentPassword, newPassword) => api.changePassword(token(), currentPassword, newPassword),
      async deleteAccount(password) {
        await api.deleteAccount(token(), password);
        await setAuth(null);
        await clearLocal();
      },
      syncNow: sync,
    };
  }, [session, status, lastError, repo, api, setAuth, refreshLocal, upsertMany, sync, version, tick]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSync(): SyncApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSync must be used inside SyncProvider');
  return v;
}
