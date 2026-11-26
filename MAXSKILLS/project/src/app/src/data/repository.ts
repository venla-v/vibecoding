import { BUILT_IN_EXERCISES, type BaseRecord, type BodyweightEntry, type Exercise, type Settings, type WorkoutSession, type WorkoutTemplate } from '@workout/core';
import { logError } from '../logger';
import type { KeyValueStorage } from './storage';

export interface CollectionTypes {
  exercises: Exercise;
  templates: WorkoutTemplate;
  sessions: WorkoutSession;
  bodyweights: BodyweightEntry;
  settings: Settings;
}
export type CollectionName = keyof CollectionTypes;
export const COLLECTIONS: CollectionName[] = ['exercises', 'templates', 'sessions', 'bodyweights', 'settings'];

export interface SyncState { cursor?: string; lastSyncAt?: string; dirty: boolean }

export const SETTINGS_ID = 'settings';
const DEFAULT_SETTINGS: Settings = { id: SETTINGS_ID, unit: 'kg', updatedAt: new Date(0).toISOString() };
const key = (c: CollectionName) => `gymlog:${c}`;
const SYNC_KEY = 'gymlog:sync';

type Data = { [C in CollectionName]: CollectionTypes[C][] };

/** In-memory copy of all collections; every write goes straight through to storage (FR-13, NFR-13). */
export class Repository {
  private constructor(private storage: KeyValueStorage, private data: Data, private sync: SyncState) {}

  /** All writes run one after another, so an overlapping write never works from a stale snapshot. */
  private queue: Promise<unknown> = Promise.resolve();
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn);
    this.queue = p.catch(() => undefined); // a failed write must not block later ones
    return p;
  }

  static async load(storage: KeyValueStorage): Promise<Repository> {
    const data = {} as Data;
    for (const c of COLLECTIONS) {
      const raw = await storage.getItem(key(c));
      try {
        const parsed = raw == null ? [] : JSON.parse(raw);
        if (!Array.isArray(parsed)) throw new Error('not an array');
        (data as Record<string, unknown>)[c] = parsed;
      } catch (err) {
        // Keep the corrupted value untouched (and backed up) so nothing is lost until the user writes to it.
        logError(err, `repository.load:${c}`);
        await storage.setItem(`${key(c)}:corrupt`, raw!);
        (data as Record<string, unknown>)[c] = [];
      }
    }
    let sync: SyncState = { dirty: false };
    try {
      const raw = await storage.getItem(SYNC_KEY);
      if (raw) sync = JSON.parse(raw);
    } catch (err) {
      logError(err, 'repository.load:sync');
    }
    return new Repository(storage, data, sync);
  }

  /** All stored records of a collection, tombstones included (for sync). Built-ins are not stored. */
  getAll<C extends CollectionName>(c: C): CollectionTypes[C][] {
    return this.data[c];
  }

  /** Non-deleted records; exercises include the built-in library. */
  list<C extends CollectionName>(c: C): CollectionTypes[C][] {
    const own = this.data[c].filter((r) => !r.deleted);
    if (c !== 'exercises') return own;
    // A stored record with a built-in id (e.g. a tombstone) overrides the built-in.
    const ids = new Set(this.data.exercises.map((r) => r.id));
    return [...BUILT_IN_EXERCISES.filter((e) => !ids.has(e.id)), ...own] as CollectionTypes[C][];
  }

  get<C extends CollectionName>(c: C, id: string): CollectionTypes[C] | undefined {
    return this.list(c).find((r) => r.id === id);
  }

  async upsert<C extends CollectionName>(c: C, record: CollectionTypes[C]): Promise<void> {
    await this.upsertMany(c, [record]);
  }

  upsertMany<C extends CollectionName>(c: C, records: CollectionTypes[C][]): Promise<void> {
    return this.serial(async () => {
      const next = [...this.data[c]] as BaseRecord[];
      for (const r of records) {
        const i = next.findIndex((x) => x.id === r.id);
        if (i >= 0) next[i] = r;
        else next.push(r);
      }
      await this.storage.setItem(key(c), JSON.stringify(next));
      (this.data as Record<string, unknown>)[c] = next;
    });
  }

  getSettings(): Settings {
    return this.list('settings')[0] ?? DEFAULT_SETTINGS;
  }

  activeSession(): WorkoutSession | undefined {
    return this.list('sessions').find((s) => s.status === 'active');
  }

  getSyncState(): SyncState {
    return this.sync;
  }

  setSyncState(state: SyncState): Promise<void> {
    return this.serial(async () => {
      await this.storage.setItem(SYNC_KEY, JSON.stringify(state));
      this.sync = state;
    });
  }

  clearAll(): Promise<void> {
    return this.serial(async () => {
      for (const c of COLLECTIONS) {
        await this.storage.removeItem(key(c));
        await this.storage.removeItem(`${key(c)}:corrupt`);
        (this.data as Record<string, unknown>)[c] = [];
      }
      await this.storage.removeItem(SYNC_KEY);
      this.sync = { dirty: false };
    });
  }
}
