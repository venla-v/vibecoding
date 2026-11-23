/**
 * Two-way sync of the local database with the backend (FR-31, NFR-14).
 *
 *   const client = new SyncClient(db, transport);
 *   const summary = await client.sync(); // push queued local changes, then pull remote pages
 *
 * Push: every insert/update of a synced table is queued in `sync_dirty` by SQLite triggers.
 * The queue is snapshotted, pushed in batches, and an entry is removed only if its seq is
 * unchanged, so edits made while a push is in flight are pushed on the next sync (never lost),
 * independent of device clocks.
 * Pull: pages after the stored server cursor are applied in one transaction per page. A pulled
 * row that differs from a still-queued local edit is resolved with last-writer-wins; the
 * losing version is stored in `sync_conflicts`.
 *
 * Server restore (T-014): push and pull send `knownSeq` (the highest sequence number the server
 * ever reported to this device). If the server was restored from an older backup it answers
 * `reset: true`; the client then re-synchronizes: it pulls everything from 0, keeps local versions
 * that are newer than the server's (and queues them), queues every local row the server does not
 * have, and pushes. LWW makes this idempotent; a `resyncPending` flag survives interrupted attempts.
 */
import { now } from '../clock';
import type { GymDatabase } from '../db/database';
import { TABLE_NAMES, type TableName } from '../db/schema';
import type { DirtyEntry, LocalSyncConflict } from '../db/syncStateRepository';
import {
  canonicalJson,
  compareVersions,
  normalizeRow,
  SYNC_LIMITS,
  type PullResponse,
  type SyncChange,
  type SyncRow,
  type SyncTransport,
} from './protocol';

export interface SyncClientOptions {
  pushBatchSize?: number;
  pullPageSize?: number;
}

export interface SyncSummary {
  /** Local changes sent to the server. */
  pushed: number;
  /** Remote changes received. */
  pulled: number;
  /** Received changes written to the local database. */
  applied: number;
  /** Received changes that could not be applied (invalid rows). */
  skipped: number;
  /** Conflicts recorded during this sync (push + pull). */
  conflicts: LocalSyncConflict[];
  cursor: number;
  finishedAt: number;
  /** true if the server had been restored from a backup and this sync re-synchronized from 0. */
  reset: boolean;
}

/**
 * Thrown by an in-flight sync after abort() (T-016): the sync stopped at the next network round trip
 * without writing anything it received afterwards (no rows, no cursor).
 */
export class SyncAbortedError extends Error {
  constructor() {
    super('Sync aborted');
    this.name = 'SyncAbortedError';
  }
}

/** Thrown when the server keeps asking for a reset during a re-synchronization (should not happen). */
export class SyncResetLoopError extends Error {
  constructor() {
    super('Server requested a sync reset again during re-synchronization');
    this.name = 'SyncResetLoopError';
  }
}

interface PullResult {
  pulled: number;
  applied: number;
  skipped: number;
  reset: boolean;
}

export class SyncClient {
  private inFlight: Promise<SyncSummary> | null = null;
  /** Bumped by abort(); a run whose generation is stale discards every response it receives. */
  private generation = 0;
  private readonly pushBatchSize: number;
  private readonly pullPageSize: number;

  constructor(
    private readonly db: GymDatabase,
    private readonly transport: SyncTransport,
    opts: SyncClientOptions = {},
  ) {
    this.pushBatchSize = Math.min(opts.pushBatchSize ?? 200, SYNC_LIMITS.maxPushBatch);
    this.pullPageSize = Math.min(opts.pullPageSize ?? SYNC_LIMITS.defaultPullPage, SYNC_LIMITS.maxPullPage);
  }

  /** Whether a sync is currently running. */
  get syncing(): boolean {
    return this.inFlight !== null;
  }

  /** Number of local changes waiting to be pushed. */
  pendingChanges(): number {
    return this.db.syncState.countDirty();
  }

  /**
   * Abort the running sync (if any) and wait until it has stopped. Responses that arrive after this
   * call are discarded, so e.g. a local data wipe right after `await abort()` can never be undone by a
   * late pull page. Later sync() calls work normally. Never rejects.
   */
  async abort(): Promise<void> {
    this.generation++;
    const running = this.inFlight;
    if (running) await running.then(
      () => undefined,
      () => undefined,
    );
  }

  /** Run one sync. Concurrent calls share the running sync. Throws on transport errors (local data is kept). */
  sync(): Promise<SyncSummary> {
    if (!this.inFlight) {
      this.inFlight = this.run().finally(() => {
        this.inFlight = null;
      });
    }
    return this.inFlight;
  }

  /** Throws SyncAbortedError when abort() was called since generation `gen` started. */
  private check(gen: number): void {
    if (gen !== this.generation) throw new SyncAbortedError();
  }

  private async run(): Promise<SyncSummary> {
    const gen = this.generation;
    const state = this.db.syncState;
    const conflicts: LocalSyncConflict[] = [];
    let pushed = 0;
    let pulled = 0;
    let applied = 0;
    let skipped = 0;
    let reset = state.isResyncPending();
    if (!reset) {
      const p = await this.push(conflicts, gen);
      pushed += p.pushed;
      if (!p.reset) {
        const r = await this.pull(conflicts, false, gen);
        ({ pulled, applied, skipped } = r);
        reset = r.reset;
      } else {
        reset = true;
      }
      if (reset) state.beginResync();
    }
    if (reset) {
      state.setCursor(0); // also restarts an interrupted re-synchronization from the beginning
      const r = await this.pull(conflicts, true, gen);
      if (r.reset) throw new SyncResetLoopError();
      pulled += r.pulled;
      applied += r.applied;
      skipped += r.skipped;
      const p = await this.push(conflicts, gen);
      if (p.reset) throw new SyncResetLoopError();
      pushed += p.pushed;
    }
    this.check(gen);
    const finishedAt = now();
    state.setLastSyncedAt(finishedAt);
    return { pushed, pulled, applied, skipped, conflicts, cursor: state.getCursor(), finishedAt, reset };
  }

  private async push(conflicts: LocalSyncConflict[], gen: number): Promise<{ pushed: number; reset: boolean }> {
    const state = this.db.syncState;
    const deviceId = state.getDeviceId();
    const queue = state.listDirty();
    let pushed = 0;
    for (let i = 0; i < queue.length; i += this.pushBatchSize) {
      const batch = queue.slice(i, i + this.pushBatchSize);
      const entries: DirtyEntry[] = [];
      const changes: SyncChange[] = [];
      const missing: DirtyEntry[] = [];
      for (const d of batch) {
        const row = this.db.store.get(d.tableName, d.recordId, { includeDeleted: true });
        if (!row) {
          missing.push(d); // hard-deleted locally (e.g. data wipe): nothing to push
          continue;
        }
        entries.push(d);
        changes.push({ table: d.tableName, row: row as unknown as SyncRow });
      }
      if (missing.length) state.clearDirtyEntries(missing);
      if (!changes.length) continue;
      this.check(gen);
      const res = await this.transport.push({ deviceId, cursor: state.getCursor(), knownSeq: state.getKnownSeq(), changes });
      this.check(gen);
      if (res.reset) return { pushed, reset: true }; // nothing was applied: keep the queue
      this.db.transaction(() => {
        state.noteKnownSeq(res.serverSeq);
        state.clearDirtyEntries(entries);
        for (const c of res.conflicts) {
          conflicts.push(
            state.recordConflict({
              tableName: c.table,
              recordId: c.recordId,
              source: 'push',
              winner: c.winner === 'client' ? 'local' : 'remote',
              losingRow: c.losingRow,
              winningUpdatedAt: c.winningUpdatedAt,
            }),
          );
          // The server kept a newer version this device already pulled earlier (so it will not be
          // pulled again): adopt it now, unless the record was edited again during the push.
          if (c.winner === 'server' && c.winningRow && !state.isDirty(c.table, c.recordId)) {
            try {
              this.db.changes.upsertRaw(c.table, normalizeRow(c.winningRow) as never, { onlyIfNewer: false });
              state.clearDirtyRecord(c.table, c.recordId);
            } catch {
              /* invalid row: keep local, the next pull of this record repairs it */
            }
          }
        }
      });
      pushed += changes.length;
    }
    return { pushed, reset: false };
  }

  /**
   * Pull pages after the cursor. With `resync` (cursor is 0 after a server restore), local rows newer
   * than the server's version are kept and queued, and afterwards every local row the server did not
   * send is queued for upload.
   */
  private async pull(conflicts: LocalSyncConflict[], resync: boolean, gen: number): Promise<PullResult> {
    const state = this.db.syncState;
    const deviceId = state.getDeviceId();
    const seen = new Set<string>();
    let pulled = 0;
    let applied = 0;
    let skipped = 0;
    for (;;) {
      const since = state.getCursor();
      this.check(gen);
      const page: PullResponse = await this.transport.pull(since, this.pullPageSize, { deviceId, knownSeq: state.getKnownSeq() });
      this.check(gen); // e.g. local data was wiped while this page was on its way: never apply it
      if (page.reset) return { pulled, applied, skipped, reset: true };
      // Everything below is synchronous: no local edit can interleave with applying the page.
      this.db.transaction(() => {
        for (const change of page.changes) {
          pulled++;
          const remote = normalizeRow(change.row);
          if (resync) seen.add(`${change.table}\n${remote.id}`);
          const r = resync && this.keepNewerLocal(change.table, remote) ? 'kept-local' : this.applyRemote(change.table, remote, conflicts);
          if (r === 'applied') applied++;
          else if (r === 'skipped') skipped++;
        }
        state.setCursor(Math.max(since, page.nextSince));
        state.noteKnownSeq(page.nextSince);
      });
      if (!page.hasMore || page.nextSince <= since) break;
    }
    if (resync) {
      this.check(gen);
      this.db.transaction(() => {
        for (const table of TABLE_NAMES) {
          for (const id of state.listLocalIds(table)) if (!seen.has(`${table}\n${id}`)) state.markDirty(table, id);
        }
        state.endResync();
      });
    }
    return { pulled, applied, skipped, reset: false };
  }

  /**
   * Re-synchronization only: a local row that is newer than the server's version and not queued is
   * data the server lost in the restore. Keep it and queue it for upload (no conflict: the server's
   * version is an older state of the same record, not a concurrent edit).
   */
  private keepNewerLocal(table: TableName, remote: SyncRow): boolean {
    const state = this.db.syncState;
    if (state.isDirty(table, remote.id)) return false; // normal conflict handling for real local edits
    const local = this.db.store.get(table, remote.id, { includeDeleted: true }) as unknown as SyncRow | undefined;
    if (!local || compareVersions(normalizeRow(local), remote) <= 0) return false;
    state.markDirty(table, remote.id);
    return true;
  }

  private applyRemote(
    table: TableName,
    remote: SyncRow,
    conflicts: LocalSyncConflict[],
  ): 'applied' | 'unchanged' | 'kept-local' | 'skipped' {
    const state = this.db.syncState;
    const local = this.db.store.get(table, remote.id, { includeDeleted: true }) as unknown as SyncRow | undefined;
    if (local && canonicalJson(local) === canonicalJson(remote)) return 'unchanged';
    const dirty = local !== undefined && state.isDirty(table, remote.id);
    if (dirty && compareVersions(local, remote) > 0) {
      // Local unpushed edit wins; it is pushed next time. Keep the remote version as the loser.
      conflicts.push(
        state.recordConflict({
          tableName: table,
          recordId: remote.id,
          source: 'pull',
          winner: 'local',
          losingRow: remote,
          winningUpdatedAt: local.updatedAt,
        }),
      );
      return 'kept-local';
    }
    try {
      this.db.changes.upsertRaw(table, remote as never, { onlyIfNewer: false });
    } catch {
      return 'skipped';
    }
    state.clearDirtyRecord(table, remote.id); // the trigger queued the pulled row; it came from the server
    if (dirty) {
      conflicts.push(
        state.recordConflict({
          tableName: table,
          recordId: remote.id,
          source: 'pull',
          winner: 'remote',
          losingRow: local as SyncRow,
          winningUpdatedAt: remote.updatedAt,
        }),
      );
    }
    return 'applied';
  }
}
