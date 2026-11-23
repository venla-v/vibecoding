/**
 * Generic row access shared by all repositories: mapping between entities and rows,
 * insert / patch / soft delete with automatic `updatedAt`, and a re-entrant transaction.
 */
import { now } from '../clock';
import { newId } from '../ids';
import type { EpochMs, SyncFields } from '../types';
import type { SqlDriver, SqlValue } from './driver';
import { TABLES, type EntityByTable, type TableName } from './schema';

export const q = (col: string): string => `"${col}"`;

export class NotFoundError extends Error {
  constructor(what: string, id: string) {
    super(`${what} not found: ${id}`);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

type Row = Record<string, unknown>;

export function rowToEntity<K extends TableName>(table: K, row: Row): EntityByTable[K] {
  const spec = TABLES[table];
  const out: Record<string, unknown> = {};
  for (const c of spec.columns) {
    const v = row[c];
    out[c] = spec.booleans.includes(c) ? Boolean(v) : v === undefined ? null : v;
  }
  return out as unknown as EntityByTable[K];
}

function toSqlValue(v: unknown): SqlValue {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' || typeof v === 'string' || v instanceof Uint8Array) return v;
  if (typeof v === 'bigint') return Number(v);
  throw new ValidationError(`Unsupported value type: ${typeof v}`);
}

/** Entity fields without the sync fields (those are filled by Store.insert). */
export type NewEntity<K extends TableName> = Omit<EntityByTable[K], keyof SyncFields> & { id?: string };
export type EntityPatch<K extends TableName> = Partial<Omit<EntityByTable[K], keyof SyncFields>>;

export class Store {
  private depth = 0;

  constructor(readonly driver: SqlDriver) {}

  /** Re-entrant transaction: only the outermost call opens a driver transaction. */
  tx<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.depth++;
    try {
      return this.driver.transaction(fn);
    } finally {
      this.depth--;
    }
  }

  insert<K extends TableName>(table: K, data: NewEntity<K>): EntityByTable[K] {
    const t = now();
    const entity = {
      ...data,
      id: data.id ?? newId(),
      createdAt: t,
      updatedAt: t,
      deletedAt: null,
    } as unknown as EntityByTable[K];
    this.writeRow(table, entity, 'INSERT');
    return entity;
  }

  /** Insert or replace a complete row exactly as given (no timestamp changes). */
  writeRow<K extends TableName>(table: K, entity: EntityByTable[K], verb: 'INSERT' | 'INSERT OR REPLACE'): void {
    const cols = TABLES[table].columns;
    const rec = entity as unknown as Row;
    this.driver.run(
      `${verb} INTO ${q(table)} (${cols.map(q).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      cols.map((c) => toSqlValue(rec[c])),
    );
  }

  /** Update fields of a live row and bump updatedAt. Returns the updated entity. */
  patch<K extends TableName>(table: K, id: string, fields: EntityPatch<K>): EntityByTable[K] {
    const existing = this.get(table, id);
    if (!existing) throw new NotFoundError(table, id);
    const allowed = TABLES[table].columns;
    const entries = Object.entries(fields).filter(
      ([k, v]) => v !== undefined && allowed.includes(k) && !['id', 'createdAt', 'updatedAt', 'deletedAt'].includes(k),
    );
    const updatedAt = now();
    const sets = [...entries.map(([k]) => `${q(k)} = ?`), `${q('updatedAt')} = ?`];
    this.driver.run(`UPDATE ${q(table)} SET ${sets.join(', ')} WHERE ${q('id')} = ?`, [
      ...entries.map(([, v]) => toSqlValue(v)),
      updatedAt,
      id,
    ]);
    return { ...existing, ...Object.fromEntries(entries), updatedAt } as EntityByTable[K];
  }

  /** Soft delete (tombstone) so sync can propagate the deletion. No-op if already deleted. */
  softDelete(table: TableName, id: string, at: EpochMs = now()): boolean {
    const r = this.driver.run(
      `UPDATE ${q(table)} SET ${q('deletedAt')} = ?, ${q('updatedAt')} = ? WHERE ${q('id')} = ? AND ${q('deletedAt')} IS NULL`,
      [at, at, id],
    );
    return r.changes > 0;
  }

  /** Soft delete all live rows matching `where`. */
  softDeleteWhere(table: TableName, where: string, params: readonly SqlValue[], at: EpochMs = now()): number {
    return this.driver.run(
      `UPDATE ${q(table)} SET ${q('deletedAt')} = ?, ${q('updatedAt')} = ? WHERE ${q('deletedAt')} IS NULL AND (${where})`,
      [at, at, ...params],
    ).changes;
  }

  get<K extends TableName>(table: K, id: string, opts: { includeDeleted?: boolean } = {}): EntityByTable[K] | undefined {
    const row = this.driver.get<Row>(
      `SELECT * FROM ${q(table)} WHERE ${q('id')} = ?${opts.includeDeleted ? '' : ` AND ${q('deletedAt')} IS NULL`}`,
      [id],
    );
    return row ? rowToEntity(table, row) : undefined;
  }

  require<K extends TableName>(table: K, id: string): EntityByTable[K] {
    const e = this.get(table, id);
    if (!e) throw new NotFoundError(table, id);
    return e;
  }

  /** Live rows matching an optional WHERE clause. */
  select<K extends TableName>(
    table: K,
    where = '1',
    params: readonly SqlValue[] = [],
    orderBy = `${q('createdAt')} ASC`,
  ): EntityByTable[K][] {
    return this.driver
      .all<Row>(`SELECT * FROM ${q(table)} WHERE ${q('deletedAt')} IS NULL AND (${where}) ORDER BY ${orderBy}`, params)
      .map((r) => rowToEntity(table, r));
  }

  /**
   * Rewrite `order` = 0..n-1 for the given live rows (already in the desired order),
   * bumping updatedAt only on rows whose position changed.
   */
  renumber(table: 'template_exercises' | 'session_exercises' | 'sets', idsInOrder: readonly string[]): void {
    const t = now();
    idsInOrder.forEach((id, i) => {
      this.driver.run(
        `UPDATE ${q(table)} SET ${q('order')} = ?, ${q('updatedAt')} = ? WHERE ${q('id')} = ? AND ${q('order')} <> ?`,
        [i, t, id, i],
      );
    });
  }
}

/** Move element at `from` to `to` (clamped), returning a new array. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  const [item] = out.splice(from, 1);
  const target = Math.max(0, Math.min(to, out.length));
  out.splice(target, 0, item as T);
  return out;
}
