import { mergeRecords, type BaseRecord } from '@workout/core';
import { COLLECTIONS, type CollectionName, type Repository, type SyncState } from '../data/repository';
import type { ApiClient, Changes } from './api';

export interface ConflictEntry { collection: string; id: string; kept: BaseRecord; discarded: BaseRecord; at: string }
/** Extra fields kept in the repository's sync state (stored as JSON, removed by clearAll). */
type ClientSyncState = SyncState & { lastPushStartedAt?: string; conflicts?: ConflictEntry[] };
export interface SyncResult { pushed: number; pulled: number; conflicts: number }
type Write = (c: CollectionName, records: BaseRecord[]) => Promise<void>;

const MAX_CONFLICTS = 50;
const state = (repo: Repository) => repo.getSyncState() as ClientSyncState;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const getConflictLog = (repo: Repository): ConflictEntry[] => state(repo).conflicts ?? [];

/** Records changed since the last push started (all on first sync). Built-in exercises are never pushed. */
function localChanges(repo: Repository): Changes {
  const since = state(repo).lastPushStartedAt;
  const out: Changes = {};
  for (const c of COLLECTIONS) {
    const list = (repo.getAll(c) as BaseRecord[]).filter((r) => (!since || r.updatedAt >= since) && !(c === 'exercises' && (r as { builtIn?: boolean }).builtIn));
    if (list.length) out[c] = list;
  }
  return out;
}

export const hasLocalChanges = (repo: Repository) => Object.keys(localChanges(repo)).length > 0;

/** On sign-out / session expiry: forget cursor, push marker and conflict log so the next account gets a full push+pull. */
export const forgetSyncAccount = (repo: Repository) => repo.setSyncState({ dirty: false });

const sameEntry = (a: ConflictEntry, b: ConflictEntry) => a.at === b.at && a.collection === b.collection && a.id === b.id;

/** Re-applies a discarded version with an updatedAt newer than the kept one, so it wins on the next sync (NFR-14). */
export async function restoreConflict(repo: Repository, entry: ConflictEntry, write: Write = (c, rs) => repo.upsertMany(c, rs as never)): Promise<void> {
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(entry.kept.updatedAt) + 1)).toISOString();
  await write(entry.collection as CollectionName, [{ ...entry.discarded, updatedAt }]);
  await repo.setSyncState({ ...state(repo), conflicts: getConflictLog(repo).filter((x) => !sameEntry(x, entry)) } as ClientSyncState);
}

/**
 * One push+pull round trip. Throws (ApiError) without touching local data when the request fails (NFR-12).
 * Losing versions are kept in a local conflict log so nothing is silently lost (NFR-14).
 */
export async function syncNow(repo: Repository, api: ApiClient, token: string, write: Write = (c, rs) => repo.upsertMany(c, rs as never)): Promise<SyncResult> {
  const prev = state(repo);
  const pushStartedAt = new Date().toISOString();
  const changes = localChanges(repo);
  const res = await api.sync(token, { since: prev.cursor, changes });

  const at = new Date().toISOString();
  // Server kept its own version over one we pushed: our local edit lost.
  const lost: ConflictEntry[] = res.conflicts
    .filter((x) => (changes[x.collection as CollectionName] ?? []).some((r) => r.id === x.id && same(r, x.discarded)))
    .map((x) => ({ ...x, at }));

  let pulled = 0;
  for (const c of COLLECTIONS) {
    const remote = res.changes[c];
    if (!remote?.length) continue;
    const local = repo.getAll(c) as BaseRecord[];
    const byId = new Map(local.map((r) => [r.id, r]));
    const { merged, conflicts } = mergeRecords(local.filter((r) => remote.some((x) => x.id === r.id)), remote);
    const toWrite = merged.filter((r) => !same(byId.get(r.id), r));
    // A local edit made while the request was in flight (not pushed yet) lost against the server.
    for (const x of conflicts) if (same(x.discarded, byId.get(x.id)) && x.discarded.updatedAt >= pushStartedAt) lost.push({ collection: c, id: x.id, kept: x.kept, discarded: x.discarded, at });
    if (toWrite.length) await write(c, toWrite);
    pulled += toWrite.length;
  }

  const next: ClientSyncState = {
    ...state(repo),
    cursor: res.cursor, lastSyncAt: at, lastPushStartedAt: pushStartedAt, dirty: false,
    conflicts: [...lost, ...(prev.conflicts ?? [])].slice(0, MAX_CONFLICTS),
  };
  await repo.setSyncState(next);
  return { pushed: Object.values(changes).reduce((n, l) => n + (l?.length ?? 0), 0), pulled, conflicts: lost.length };
}
