/**
 * Record-level persistence: every syncable record is stored under its own key
 * (`wl1:<collection>:<id>`), plus `wl1:sync` for the client sync state. Only changed
 * records are written, so logging a set writes one small record (NFR-9, NFR-11).
 */
import {
  SYNC_COLLECTIONS,
  emptyDataset,
  isSyncCollection,
  type ClientSyncState,
  type SyncDataset,
} from '@workout/core';
import type { StorageAdapter } from './storage';

export const KEY_PREFIX = 'wl1:';
export const SYNC_KEY = `${KEY_PREFIX}sync`;
export const META_KEY = `${KEY_PREFIX}meta`;
export const SCHEMA_VERSION = 1;

export function recordKey(collection: string, id: string): string {
  return `${KEY_PREFIX}${collection}:${id}`;
}

export interface PersistedState {
  data: SyncDataset;
  sync: ClientSyncState;
}

export interface LoadedState {
  data: SyncDataset;
  sync: ClientSyncState | undefined;
  /** Keys whose content could not be parsed (kept in storage, reported). */
  corruptKeys: string[];
}

/** Reads everything this app stored. Unknown keys are ignored. */
export async function loadPersisted(storage: StorageAdapter): Promise<LoadedState> {
  const keys = (await storage.getAllKeys()).filter((k) => k.startsWith(KEY_PREFIX));
  const rows = await storage.multiGet(keys);
  const data = emptyDataset();
  let sync: ClientSyncState | undefined;
  const corruptKeys: string[] = [];
  for (const [key, raw] of rows) {
    if (raw == null) continue;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      corruptKeys.push(key);
      continue;
    }
    if (key === SYNC_KEY) {
      sync = value as ClientSyncState;
      continue;
    }
    if (key === META_KEY) continue;
    const rest = key.slice(KEY_PREFIX.length);
    const sep = rest.indexOf(':');
    if (sep < 0) continue;
    const collection = rest.slice(0, sep);
    const id = rest.slice(sep + 1);
    if (!isSyncCollection(collection) || !value || typeof value !== 'object') continue;
    (data[collection] as Record<string, unknown>)[id] = value;
  }
  return { data, sync, corruptKeys };
}

export type PendingWrite = string | null; // null = remove

/** Computes key writes between two persisted states (relies on immutable updates). */
export function diffPersisted(prev: PersistedState, next: PersistedState): Map<string, PendingWrite> {
  const out = new Map<string, PendingWrite>();
  for (const c of SYNC_COLLECTIONS) {
    const a = prev.data[c] as Record<string, unknown>;
    const b = next.data[c] as Record<string, unknown>;
    if (a === b) continue;
    for (const id of Object.keys(b)) if (a[id] !== b[id]) out.set(recordKey(c, id), JSON.stringify(b[id]));
    for (const id of Object.keys(a)) if (!(id in b)) out.set(recordKey(c, id), null);
  }
  if (prev.sync !== next.sync) out.set(SYNC_KEY, JSON.stringify(next.sync));
  return out;
}

export function fullSnapshot(state: PersistedState): Map<string, PendingWrite> {
  return diffPersisted({ data: emptyDataset(), sync: undefined as unknown as ClientSyncState }, state);
}

export interface PersisterOptions {
  debounceMs?: number;
  retryMs?: number;
  onError?: (err: unknown) => void;
  onSuccess?: () => void;
}

/**
 * Write-behind queue: writes are coalesced per key, debounced (`debounceMs`) or flushed
 * immediately, and executed strictly in order. Failed writes are re-queued and retried.
 */
export class Persister {
  private pending = new Map<string, PendingWrite>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<void> = Promise.resolve();
  private disposed = false;
  private readonly debounceMs: number;
  private readonly retryMs: number;

  constructor(
    private readonly storage: StorageAdapter,
    private readonly opts: PersisterOptions = {},
  ) {
    this.debounceMs = opts.debounceMs ?? 100;
    this.retryMs = opts.retryMs ?? 1000;
  }

  get hasPending(): boolean {
    return this.pending.size > 0;
  }

  schedule(writes: Map<string, PendingWrite>, immediate = false): void {
    if (this.disposed) return;
    for (const [k, v] of writes) this.pending.set(k, v);
    if (this.pending.size === 0) return;
    if (immediate) {
      void this.flush();
      return;
    }
    if (!this.timer) this.timer = setTimeout(() => void this.flush(), this.debounceMs);
  }

  /** Writes everything pending now. Resolves when this and all earlier writes are done. */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pending.size === 0) return this.chain;
    const batch = this.pending;
    this.pending = new Map();
    this.chain = this.chain.then(async () => {
      const sets: Array<[string, string]> = [];
      const removes: string[] = [];
      for (const [k, v] of batch) (v === null ? removes.push(k) : sets.push([k, v]));
      try {
        await this.storage.multiSet(sets);
        await this.storage.multiRemove(removes);
        this.opts.onSuccess?.();
      } catch (err) {
        // Re-queue what was not superseded by newer writes, then retry later.
        for (const [k, v] of batch) if (!this.pending.has(k)) this.pending.set(k, v);
        this.opts.onError?.(err);
        if (!this.disposed && !this.timer) this.timer = setTimeout(() => void this.flush(), this.retryMs);
      }
    });
    return this.chain;
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
