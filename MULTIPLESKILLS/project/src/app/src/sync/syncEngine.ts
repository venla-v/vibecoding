import { liveQuery } from 'dexie';
import { db } from '../data/db';
import { applyRemoteChanges, clearPending, getMeta, pendingChanges, setMeta } from '../data/repo';
import { api as defaultApi, ApiError, type Api } from './api';

/** Meta keys (Dexie `meta` table; never localStorage). */
export const ACCOUNT_KEY = 'account';
export const CURSOR_KEY = 'syncCursor';
export const STATE_KEY = 'syncState';

export interface StoredAccount { token: string; email: string }
export interface SyncState {
  syncing?: boolean;
  lastSyncAt?: string;
  /** offline: will retry; expired: session invalid, user must sign in again; server: unexpected server error. */
  lastError?: 'offline' | 'expired' | 'server';
  /** NFR-14: counts of conflicts the server resolved (both versions are kept on the server). */
  conflicts?: { server: number; client: number };
}
export type SyncOutcome = 'ok' | 'signedOut' | 'offline' | 'expired' | 'error';

export async function patchSyncState(patch: Partial<SyncState>): Promise<void> {
  await setMeta(STATE_KEY, { ...((await getMeta<SyncState>(STATE_KEY)) ?? {}), ...patch });
}

/** Max rounds per sync; guards against endless loops when the user keeps editing during a sync. */
const MAX_ROUNDS = 20;

export function createSyncEngine({ api = defaultApi, now = () => new Date(), batchSize = 1000 }: { api?: Api; now?: () => Date; batchSize?: number } = {}) {
  let running: Promise<SyncOutcome> | null = null;

  async function run(): Promise<SyncOutcome> {
    const account = await getMeta<StoredAccount>(ACCOUNT_KEY);
    if (!account) return 'signedOut';
    await patchSyncState({ syncing: true });
    try {
      let cursor = (await getMeta<number>(CURSOR_KEY)) ?? null;
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const batch = (await pendingChanges()).slice(0, batchSize);
        const res = await api.sync(account.token, cursor, batch);
        // Rejected (older) changes are cleared too: the server's newer version is in res.changes and replaces them.
        await clearPending(batch);
        await applyRemoteChanges(res.changes);
        cursor = res.cursor;
        await setMeta(CURSOR_KEY, cursor);
        if (res.conflicts.length) {
          const c = (await getMeta<SyncState>(STATE_KEY))?.conflicts ?? { server: 0, client: 0 };
          for (const x of res.conflicts) c[x.kept]++;
          await patchSyncState({ conflicts: c });
        }
        if (batch.length < batchSize) break;
      }
      await patchSyncState({ syncing: false, lastSyncAt: now().toISOString(), lastError: undefined });
      return 'ok';
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        // Session expired or revoked: sign out, but keep all local data (and the outbox) on the device.
        await db.meta.delete(ACCOUNT_KEY);
        await patchSyncState({ syncing: false, lastError: 'expired' });
        return 'expired';
      }
      const offline = !(e instanceof ApiError); // fetch rejected: no connection, retried by the next trigger (NFR-12)
      if (!offline) console.error('sync failed', e);
      await patchSyncState({ syncing: false, lastError: offline ? 'offline' : 'server' });
      return offline ? 'offline' : 'error';
    }
  }

  /** Single-flight: a call while a sync runs returns the running sync. */
  function syncNow(): Promise<SyncOutcome> {
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  }

  return { syncNow };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
export const syncEngine = createSyncEngine();
export const syncNow = () => syncEngine.syncNow();

/**
 * Background sync triggers (TR-3): now, on `online`, when the app becomes visible, every minute while visible
 * and ~2 s after local changes. Returns a stop function. Does nothing harmful when signed out (run returns early).
 */
export function startAutoSync(engine: SyncEngine = syncEngine, { intervalMs = 60_000, debounceMs = 2_000 } = {}): () => void {
  const kick = () => void engine.syncNow();
  const onVisible = () => document.visibilityState === 'visible' && kick();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const sub = liveQuery(() => db.outbox.count()).subscribe({
    next: (n) => {
      clearTimeout(timer);
      if (n > 0) timer = setTimeout(kick, debounceMs);
    },
    error: (e) => console.error(e),
  });
  const interval = setInterval(onVisible, intervalMs);
  window.addEventListener('online', kick);
  document.addEventListener('visibilitychange', onVisible);
  kick();
  return () => {
    sub.unsubscribe();
    clearTimeout(timer);
    clearInterval(interval);
    window.removeEventListener('online', kick);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
