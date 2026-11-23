/**
 * Background sync scheduling (NFR-12): debounced sync after local changes, a periodic sync,
 * and a sync when connectivity returns. Never throws to the caller; failures only change the
 * observable status, local data stays untouched and is pushed on a later attempt.
 *
 *   const auto = new AutoSync(syncClient, { isEnabled: () => auth.isSignedIn() });
 *   auto.subscribe((s) => render(s));
 *   auto.start();
 *   // after every local mutation:      auto.notifyLocalChange();
 *   // from NetInfo / connectivity:     auto.onConnectivityChange(isOnline);
 */
import { now } from '../clock';

export type SyncState = 'idle' | 'syncing' | 'error' | 'offline';

export interface SyncStatus {
  state: SyncState;
  lastSyncedAt: number | null;
  /** Message of the last failure (state 'error' / 'offline'), null after a success. */
  lastError: string | null;
}

export interface Syncable {
  sync(): Promise<unknown>;
}

export interface AutoSyncOptions {
  /** Delay after the last local change before syncing. Default 2 s. */
  debounceMs?: number;
  /** Periodic sync interval; 0 disables. Default 5 min. */
  intervalMs?: number;
  /** Sync only while this returns true (e.g. user signed in). Default: always. */
  isEnabled?: () => boolean;
  /** Initial lastSyncedAt (e.g. from db.syncState.getLastSyncedAt()). */
  lastSyncedAt?: number | null;
  /** Classifies an error as "no connection" (status 'offline') instead of 'error'. */
  isOfflineError?: (err: unknown) => boolean;
}

type Timer = ReturnType<typeof setTimeout>;

function defaultIsOfflineError(err: unknown): boolean {
  const e = err as { name?: string } | null;
  return e?.name === 'NetworkError' || e instanceof TypeError; // fetch rejects with TypeError on network failure
}

export class AutoSync {
  private status: SyncStatus;
  private readonly listeners = new Set<(s: SyncStatus) => void>();
  private debounceTimer: Timer | null = null;
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private online = true;
  private running: Promise<void> | null = null;
  private rerun = false;
  private readonly debounceMs: number;
  private readonly intervalMs: number;
  private readonly isEnabled: () => boolean;
  private readonly isOfflineError: (err: unknown) => boolean;

  constructor(
    private readonly client: Syncable,
    opts: AutoSyncOptions = {},
  ) {
    this.debounceMs = opts.debounceMs ?? 2000;
    this.intervalMs = opts.intervalMs ?? 5 * 60 * 1000;
    this.isEnabled = opts.isEnabled ?? (() => true);
    this.isOfflineError = opts.isOfflineError ?? defaultIsOfflineError;
    this.status = { state: 'idle', lastSyncedAt: opts.lastSyncedAt ?? null, lastError: null };
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  /** Listen to status changes; returns an unsubscribe function. The listener is called immediately. */
  subscribe(listener: (s: SyncStatus) => void): () => void {
    this.listeners.add(listener);
    this.safeCall(listener, this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Start the periodic sync and run one sync now. */
  start(): void {
    if (this.intervalMs > 0 && !this.intervalTimer) {
      this.intervalTimer = setInterval(() => void this.syncNow(), this.intervalMs);
    }
    void this.syncNow();
  }

  /** Stop all timers (a running sync finishes on its own). */
  stop(): void {
    if (this.intervalTimer) clearInterval(this.intervalTimer);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.intervalTimer = null;
    this.debounceTimer = null;
  }

  /**
   * Stop all timers, cancel a queued re-run and wait until the running sync (if any) has finished.
   * Pair with SyncClient.abort() before wiping local data (T-016). Never rejects.
   */
  async stopAndWait(): Promise<void> {
    this.stop();
    this.rerun = false;
    if (this.running) await this.running;
  }

  /** Call after every local mutation; syncs once changes have settled for `debounceMs`. */
  notifyLocalChange(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow();
    }, this.debounceMs);
  }

  /** Call when connectivity changes; going online triggers a sync. */
  onConnectivityChange(online: boolean): void {
    const wasOnline = this.online;
    this.online = online;
    if (!online) {
      if (this.status.state !== 'syncing') this.setStatus({ state: 'offline' });
    } else if (!wasOnline || this.status.state === 'offline') {
      this.setStatus({ state: 'idle' });
      void this.syncNow();
    }
  }

  /** Sync now (or right after the running sync). Resolves when done; never rejects. */
  syncNow(): Promise<void> {
    if (!this.online || !this.isEnabled()) return Promise.resolve();
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    this.running = this.loop().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async loop(): Promise<void> {
    do {
      this.rerun = false;
      this.setStatus({ state: 'syncing' });
      try {
        await this.client.sync();
        this.setStatus({ state: this.online ? 'idle' : 'offline', lastSyncedAt: now(), lastError: null });
      } catch (err) {
        if ((err as { name?: string } | null)?.name === 'SyncAbortedError') {
          this.setStatus({ state: this.online ? 'idle' : 'offline' });
          break; // deliberately cancelled (sign-out / data wipe): not an error
        }
        const message = err instanceof Error ? err.message : String(err);
        const offline = !this.online || this.isOfflineError(err);
        this.setStatus({ state: offline ? 'offline' : 'error', lastError: message });
        this.rerun = false; // do not hammer a failing server; the interval / next change retries
      }
    } while (this.rerun && this.online && this.isEnabled());
  }

  private setStatus(patch: Partial<SyncStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) this.safeCall(l, this.status);
  }

  private safeCall(l: (s: SyncStatus) => void, s: SyncStatus): void {
    try {
      l(s);
    } catch {
      /* a failing listener must not break syncing */
    }
  }
}
