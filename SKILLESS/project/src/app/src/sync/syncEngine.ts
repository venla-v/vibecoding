/**
 * Sync engine (NFR-12, NFR-14, NFR-31, TR-3).
 *
 * `syncNow()` runs push/pull rounds against `POST /sync` with the core protocol until the server has
 * nothing more (`hasMore` false) and no local record is dirty. Each round:
 *   payload = buildPushPayload(current data, current sync state, maxChanges)
 *   response = POST /sync
 *   applySyncResponse(*current* data/state — edits made during the request stay dirty) → store
 * Network errors put the engine into `offline` (retried later by `AutoSync`); nothing is lost because
 * local data stays dirty. The app never waits for sync.
 */
import { applySyncResponse, buildPushPayload } from '@workout/core';
import type { AppStore } from '@/store';
import { ApiError, type ApiClient } from '@/api';

export type SyncPhase = 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncStatus {
  phase: SyncPhase;
  lastSyncedAt?: string;
  /** i18n error code (`account.errors.*`) of the last failure. */
  lastErrorCode?: string;
  /** Unresolved conflicts kept by the server (NFR-14). */
  conflicts: number;
  /** Changes the server rejected in the last run (stay local, not uploaded). */
  rejected: number;
}

export interface SyncOutcome {
  ok: boolean;
  rounds: number;
  pushed: number;
  pulled: number;
  error?: ApiError;
}

export interface SyncEngineOptions {
  store: AppStore;
  api: Pick<ApiClient, 'sync' | 'conflicts'>;
  /** Changes per push (keeps requests under the server body limit). */
  maxChanges?: number;
  /** Server records per pull. */
  pullLimit?: number;
  /** Safety bound for one run. */
  maxRounds?: number;
  now?: () => Date;
}

export class SyncEngine {
  private statusValue: SyncStatus = { phase: 'idle', conflicts: 0, rejected: 0 };
  private listeners = new Set<() => void>();
  private running: Promise<SyncOutcome> | null = null;
  private rerun = false;
  private disposed = false;
  /** True while a server result is written to the store (lets observers ignore that change). */
  applying = false;

  constructor(private readonly opts: SyncEngineOptions) {}

  get status(): SyncStatus {
    return this.statusValue;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getStatus = (): SyncStatus => this.statusValue;

  private setStatus(patch: Partial<SyncStatus>) {
    this.statusValue = { ...this.statusValue, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Stops notifying (after sign-out). A running request finishes but is not applied any more. */
  dispose() {
    this.disposed = true;
    this.listeners.clear();
  }

  /**
   * Runs a full sync. Concurrent calls share the running sync; a call made while one runs
   * schedules one more run afterwards (so new local changes are not missed).
   */
  syncNow(): Promise<SyncOutcome> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    this.running = (async () => {
      let out: SyncOutcome;
      do {
        this.rerun = false;
        out = await this.runOnce();
      } while (this.rerun && out.ok && !this.disposed);
      return out;
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runOnce(): Promise<SyncOutcome> {
    const { store, api } = this.opts;
    const maxChanges = this.opts.maxChanges ?? 200;
    const maxRounds = this.opts.maxRounds ?? 100;
    if (store.getState().status !== 'ready') return { ok: false, rounds: 0, pushed: 0, pulled: 0 };
    this.setStatus({ phase: 'syncing' });
    let rounds = 0;
    let pushed = 0;
    let pulled = 0;
    const rejectedKeys = new Set<string>();
    try {
      while (rounds < maxRounds) {
        rounds += 1;
        const before = store.getState();
        const payload = buildPushPayload(before.data, before.sync, maxChanges);
        const response = await api.sync(payload, this.opts.pullLimit);
        if (this.disposed) return { ok: false, rounds, pushed, pulled };
        // Apply to the *current* state: edits made while the request ran stay dirty.
        const cur = store.getState();
        if (cur.status !== 'ready') break;
        const result = applySyncResponse(cur.data, cur.sync, payload.changes, response);
        this.applying = true;
        try {
          cur.actions.applySyncResult(result);
        } finally {
          this.applying = false;
        }
        pushed += payload.changes.length;
        pulled += response.changes.length;
        for (const r of response.results) if (r.status === 'rejected') rejectedKeys.add(`${r.collection}:${r.id}`);
        if (response.hasMore) continue;
        // Done when nothing is dirty except changes the server rejected (they would never succeed).
        const remaining = Object.keys(result.state.dirty).filter((k) => !rejectedKeys.has(k));
        if (remaining.length === 0 || payload.changes.length === 0) break;
      }
      let conflicts = this.statusValue.conflicts;
      try {
        conflicts = (await api.conflicts()).conflicts.length;
      } catch {
        // informational only
      }
      if (this.disposed) return { ok: true, rounds, pushed, pulled };
      this.setStatus({
        phase: 'idle',
        lastSyncedAt: (this.opts.now?.() ?? new Date()).toISOString(),
        lastErrorCode: undefined,
        conflicts,
        rejected: rejectedKeys.size,
      });
      return { ok: true, rounds, pushed, pulled };
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('unknown', 0, e instanceof Error ? e.message : String(e));
      if (!this.disposed) {
        this.setStatus({ phase: err.isNetwork ? 'offline' : err.code === 'unauthorized' ? 'idle' : 'error', lastErrorCode: err.code });
      }
      return { ok: false, rounds, pushed, pulled, error: err };
    }
  }
}
