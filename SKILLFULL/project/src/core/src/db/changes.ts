/**
 * Generic change feed / upsert used by sync (built on in a later task).
 * getChangesSince includes tombstones; upsertRaw applies last-write-wins by updatedAt.
 */
import type { EpochMs } from '../types';
import { isTableName, TABLES, type EntityByTable, type TableName } from './schema';
import { q, rowToEntity, Store, ValidationError } from './store';

export class ChangeRepository {
  constructor(private readonly store: Store) {}

  /** All rows (including soft-deleted ones) with updatedAt > sinceMs, oldest change first. */
  getChangesSince<K extends TableName>(table: K, sinceMs: EpochMs): EntityByTable[K][] {
    if (!isTableName(table)) throw new ValidationError(`Unknown table: ${String(table)}`);
    return this.store.driver
      .all<Record<string, unknown>>(
        `SELECT * FROM ${q(table)} WHERE ${q('updatedAt')} > ? ORDER BY ${q('updatedAt')} ASC, ${q('id')} ASC`,
        [sinceMs],
      )
      .map((r) => rowToEntity(table, r));
  }

  /**
   * Insert or replace a complete row received from elsewhere, keeping its timestamps.
   * With `onlyIfNewer` (default) the row is applied only if no local row exists or the
   * incoming updatedAt is >= the local one (last write wins). Returns whether it was applied.
   */
  upsertRaw<K extends TableName>(table: K, row: EntityByTable[K], opts: { onlyIfNewer?: boolean } = {}): boolean {
    if (!isTableName(table)) throw new ValidationError(`Unknown table: ${String(table)}`);
    const rec = row as unknown as Record<string, unknown>;
    for (const c of ['id', 'createdAt', 'updatedAt'] as const) {
      if (rec[c] === undefined || rec[c] === null) throw new ValidationError(`Row is missing ${c}`);
    }
    const missing = TABLES[table].columns.filter((c) => !(c in rec) && c !== 'deletedAt');
    if (missing.length) throw new ValidationError(`Row is missing columns: ${missing.join(', ')}`);
    const local = this.store.get(table, String(rec.id), { includeDeleted: true });
    if ((opts.onlyIfNewer ?? true) && local && local.updatedAt > Number(rec.updatedAt)) return false;
    this.store.writeRow(table, { ...row, deletedAt: rec.deletedAt ?? null } as EntityByTable[K], 'INSERT OR REPLACE');
    return true;
  }

  /** Largest updatedAt across all tables (0 if empty). */
  maxUpdatedAt(): EpochMs {
    let max = 0;
    for (const t of Object.keys(TABLES) as TableName[]) {
      const r = this.store.driver.get<{ m: number | null }>(`SELECT MAX(${q('updatedAt')}) AS m FROM ${q(t)}`);
      if (r?.m != null) max = Math.max(max, Number(r.m));
    }
    return max;
  }
}
