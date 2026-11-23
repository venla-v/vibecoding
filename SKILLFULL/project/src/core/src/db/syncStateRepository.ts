/**
 * Local sync bookkeeping (tables created by schema migration v2):
 * - `sync_state`: key/value (deviceId, pull cursor, lastSyncedAt, knownSeq, resyncPending),
 * - `sync_dirty`: queue of records changed locally and not yet pushed (filled by triggers),
 * - `sync_conflicts`: losing versions of records from conflict resolution (NFR-14), never silently dropped.
 */
import { now } from '../clock';
import { newId } from '../ids';
import type { EpochMs } from '../types';
import { isTableName, TABLE_NAMES, type TableName } from './schema';
import type { Store } from './store';

export interface DirtyEntry {
  seq: number;
  tableName: TableName;
  recordId: string;
}

export type ConflictSource = 'push' | 'pull';
export type ConflictWinner = 'local' | 'remote';

export interface LocalSyncConflict {
  id: string;
  tableName: TableName;
  recordId: string;
  /** Where the conflict was detected: on push (reported by the server) or while applying pulled rows. */
  source: ConflictSource;
  /** Which version won: this device's ('local') or the other device's / server's ('remote'). */
  winner: ConflictWinner;
  /** The version that lost, as a plain row object. */
  losingRow: Record<string, unknown>;
  winningUpdatedAt: EpochMs;
  createdAt: EpochMs;
  resolvedAt: EpochMs | null;
}

interface ConflictRow {
  id: string;
  tableName: string;
  recordId: string;
  source: string;
  winner: string;
  losingRow: string;
  winningUpdatedAt: number;
  createdAt: number;
  resolvedAt: number | null;
}

const TABLE_ORDER = new Map<string, number>(TABLE_NAMES.map((t, i) => [t, i]));

export class SyncStateRepository {
  constructor(private readonly store: Store) {}

  private getValue(key: string): string | undefined {
    return this.store.driver.get<{ value: string }>(`SELECT "value" FROM "sync_state" WHERE "key" = ?`, [key])?.value;
  }

  private setValue(key: string, value: string): void {
    this.store.driver.run(`INSERT OR REPLACE INTO "sync_state" ("key", "value") VALUES (?, ?)`, [key, value]);
  }

  /** Stable random id of this installation (created on first use). */
  getDeviceId(): string {
    let id = this.getValue('deviceId');
    if (!id) {
      id = newId();
      this.setValue('deviceId', id);
    }
    return id;
  }

  /** Server pull cursor (server_seq of the last pulled change), 0 before the first pull. */
  getCursor(): number {
    return Number(this.getValue('cursor') ?? 0);
  }

  setCursor(cursor: number): void {
    this.setValue('cursor', String(cursor));
  }

  /** Highest server sequence number the server reported to this device (restore detection, T-014). */
  getKnownSeq(): number {
    return Number(this.getValue('knownSeq') ?? 0);
  }

  /** Raise knownSeq to `seq` (never lowers it). */
  noteKnownSeq(seq: number): void {
    if (seq > this.getKnownSeq()) this.setValue('knownSeq', String(seq));
  }

  /** Whether a full re-synchronization (after the server was restored from a backup) is in progress. */
  isResyncPending(): boolean {
    return this.getValue('resyncPending') === '1';
  }

  /**
   * The server reported that it has less data than this device has seen (restore from a backup):
   * forget the cursor and knownSeq and remember that a full re-synchronization is due. Local data,
   * the push queue and recorded conflicts are kept.
   */
  beginResync(): void {
    this.store.tx(() => {
      this.store.driver.run(`DELETE FROM "sync_state" WHERE "key" IN ('cursor', 'knownSeq')`);
      this.setValue('resyncPending', '1');
    });
  }

  endResync(): void {
    this.store.driver.run(`DELETE FROM "sync_state" WHERE "key" = 'resyncPending'`);
  }

  getLastSyncedAt(): EpochMs | null {
    const v = this.getValue('lastSyncedAt');
    return v === undefined ? null : Number(v);
  }

  setLastSyncedAt(t: EpochMs): void {
    this.setValue('lastSyncedAt', String(t));
  }

  /** Records waiting to be pushed, in dependency-safe table order, then in change order. */
  listDirty(): DirtyEntry[] {
    return this.store.driver
      .all<DirtyEntry>(`SELECT "seq", "tableName", "recordId" FROM "sync_dirty" ORDER BY "seq" ASC`)
      .filter((d) => isTableName(d.tableName))
      .sort((a, b) => (TABLE_ORDER.get(a.tableName)! - TABLE_ORDER.get(b.tableName)!) || a.seq - b.seq);
  }

  countDirty(): number {
    return Number(this.store.driver.get<{ n: number }>(`SELECT COUNT(*) AS n FROM "sync_dirty"`)?.n ?? 0);
  }

  isDirty(table: TableName, recordId: string): boolean {
    return (
      this.store.driver.get(`SELECT 1 AS x FROM "sync_dirty" WHERE "tableName" = ? AND "recordId" = ?`, [table, recordId]) !==
      undefined
    );
  }

  /**
   * Remove queue entries after a successful push. Only entries whose seq is unchanged are removed:
   * a record edited again while the push was in flight got a new seq and stays queued.
   */
  clearDirtyEntries(entries: readonly Pick<DirtyEntry, 'seq'>[]): void {
    for (const e of entries) this.store.driver.run(`DELETE FROM "sync_dirty" WHERE "seq" = ?`, [e.seq]);
  }

  /** Remove the queue entry of one record regardless of seq (after a pulled row was applied). */
  clearDirtyRecord(table: TableName, recordId: string): void {
    this.store.driver.run(`DELETE FROM "sync_dirty" WHERE "tableName" = ? AND "recordId" = ?`, [table, recordId]);
  }

  /** Queue one record for push (keeps its position if it is already queued). */
  markDirty(table: TableName, recordId: string): void {
    this.store.driver.run(`INSERT OR IGNORE INTO "sync_dirty" ("tableName", "recordId") VALUES (?, ?)`, [table, recordId]);
  }

  /** Ids of all local rows of a table, including tombstones. */
  listLocalIds(table: TableName): string[] {
    return this.store.driver.all<{ id: string }>(`SELECT "id" FROM "${table}"`).map((r) => r.id);
  }

  /** Queue every local row for push (e.g. after signing in to a different account). */
  markAllDirty(): void {
    for (const t of TABLE_NAMES) {
      this.store.driver.run(
        `INSERT OR IGNORE INTO "sync_dirty" ("tableName", "recordId") SELECT ?, "id" FROM "${t}"`,
        [t],
      );
    }
  }

  recordConflict(c: Omit<LocalSyncConflict, 'id' | 'createdAt' | 'resolvedAt'>): LocalSyncConflict {
    const conflict: LocalSyncConflict = { ...c, id: newId(), createdAt: now(), resolvedAt: null };
    this.store.driver.run(
      `INSERT INTO "sync_conflicts" ("id", "tableName", "recordId", "source", "winner", "losingRow", "winningUpdatedAt", "createdAt", "resolvedAt")
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        conflict.id,
        conflict.tableName,
        conflict.recordId,
        conflict.source,
        conflict.winner,
        JSON.stringify(conflict.losingRow),
        conflict.winningUpdatedAt,
        conflict.createdAt,
      ],
    );
    return conflict;
  }

  /** Conflicts, newest first; unresolved only unless `includeResolved`. */
  listConflicts(opts: { includeResolved?: boolean } = {}): LocalSyncConflict[] {
    return this.store.driver
      .all<ConflictRow>(
        `SELECT * FROM "sync_conflicts" ${opts.includeResolved ? '' : 'WHERE "resolvedAt" IS NULL'} ORDER BY "createdAt" DESC, "id" ASC`,
      )
      .map((r) => ({
        id: r.id,
        tableName: r.tableName as TableName,
        recordId: r.recordId,
        source: r.source as ConflictSource,
        winner: r.winner as ConflictWinner,
        losingRow: JSON.parse(r.losingRow) as Record<string, unknown>,
        winningUpdatedAt: Number(r.winningUpdatedAt),
        createdAt: Number(r.createdAt),
        resolvedAt: r.resolvedAt == null ? null : Number(r.resolvedAt),
      }));
  }

  /** Mark a conflict as seen/handled (it is kept for reference). */
  resolveConflict(id: string): boolean {
    return (
      this.store.driver.run(`UPDATE "sync_conflicts" SET "resolvedAt" = ? WHERE "id" = ? AND "resolvedAt" IS NULL`, [now(), id])
        .changes > 0
    );
  }

  /**
   * Forget the server cursor and sync history, keeping local data (e.g. before signing in to a
   * different account). With `markAllDirty`, all local rows are queued for upload to the new account.
   */
  reset(opts: { markAllDirty?: boolean } = {}): void {
    this.store.tx(() => {
      this.store.driver.run(`DELETE FROM "sync_state" WHERE "key" IN ('cursor', 'lastSyncedAt', 'knownSeq', 'resyncPending')`);
      this.store.driver.run(`DELETE FROM "sync_conflicts"`);
      if (opts.markAllDirty) this.markAllDirty();
    });
  }

  /** Remove all sync bookkeeping (used by deleteAllLocalData). */
  clearAll(): void {
    this.store.driver.run(`DELETE FROM "sync_state"`);
    this.store.driver.run(`DELETE FROM "sync_dirty"`);
    this.store.driver.run(`DELETE FROM "sync_conflicts"`);
  }
}
