/**
 * Server side of sync (FR-31, NFR-14, NFR-18, NFR-21). Every query is scoped by the authenticated
 * user id; payloads are stored encrypted. Conflict policy: per-record last-writer-wins by updatedAt
 * (deterministic tie-break via canonical JSON, see @gym/core compareVersions); the losing version is
 * stored in `sync_conflicts` and reported in the push response, never silently dropped.
 *
 * A write that wins is still recorded as a conflict when it overwrites a version from another device
 * that the pushing device had not pulled yet (stored server_seq > the client's cursor): that is a
 * concurrent edit whose loser would otherwise vanish.
 *
 * Restore detection (NFR-15, T-014): `sync_devices.known_seq` holds the highest sequence number reported
 * to each device. After the database is restored from an older backup, a device that synced after the
 * backup claims a higher `knownSeq` than stored (or the counter is below its pull cursor); the server then
 * answers `reset: true` without applying anything, and the client re-synchronizes from 0 and re-uploads
 * what the server is missing (core SyncClient). Comparing per device is robust even when other devices'
 * writes after the restore have already pushed the global counter past that device's cursor.
 */
import {
  canonicalJson,
  compareVersions,
  isTableName,
  normalizeRow,
  SYNC_LIMITS,
  TABLE_NAMES,
  type PullResponse,
  type PushConflict,
  type PushResponse,
  type SyncChange,
  type SyncRow,
  type TableName,
} from '@gym/core';
import type { Clock } from '../clock.js';
import type { Db } from '../db.js';
import { badRequest, HttpError } from '../errors.js';
import { DataCipher } from './crypto.js';

interface RecordRow {
  table_name: string;
  record_id: string;
  updated_at: number;
  deleted_at: number | null;
  server_seq: number;
  device_id: string;
  key_version: number;
  payload_enc: Uint8Array;
}

interface ConflictRow {
  id: number;
  table_name: string;
  record_id: string;
  winner: string;
  winning_updated_at: number;
  losing_updated_at: number;
  key_version: number;
  losing_payload_enc: Uint8Array;
  created_at: number;
}

export interface PushInput {
  deviceId: string;
  cursor: number;
  changes: SyncChange[];
  knownSeq?: number;
}

export interface PullInput {
  since: number;
  limit: number;
  deviceId?: string;
  knownSeq?: number;
}

const MAX_ID = 200;

/** Validates and normalizes a push body (throws 400 / 413 HttpErrors). */
export function parsePushBody(body: unknown): PushInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const deviceId = b.deviceId;
  if (typeof deviceId !== 'string' || !deviceId || deviceId.length > MAX_ID) throw badRequest('deviceId is required');
  const cursor = b.cursor === undefined ? 0 : b.cursor;
  if (typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0) throw badRequest('cursor must be a non-negative integer');
  const knownSeq = b.knownSeq;
  if (knownSeq !== undefined && (typeof knownSeq !== 'number' || !Number.isSafeInteger(knownSeq) || knownSeq < 0)) {
    throw badRequest('knownSeq must be a non-negative integer');
  }
  if (!Array.isArray(b.changes)) throw badRequest('changes must be an array');
  if (b.changes.length > SYNC_LIMITS.maxPushBatch) {
    throw new HttpError(413, 'batch_too_large', `At most ${SYNC_LIMITS.maxPushBatch} changes per push`);
  }
  const changes = b.changes.map((c, i): SyncChange => {
    const ch = (c ?? {}) as Record<string, unknown>;
    if (typeof ch.table !== 'string' || !isTableName(ch.table)) throw badRequest(`changes[${i}].table is not a synced table`);
    const row = ch.row as Record<string, unknown> | null;
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw badRequest(`changes[${i}].row must be an object`);
    if (typeof row.id !== 'string' || !row.id || row.id.length > MAX_ID) throw badRequest(`changes[${i}].row.id must be a string`);
    for (const k of ['updatedAt', 'createdAt'] as const) {
      if (typeof row[k] !== 'number' || !Number.isFinite(row[k])) throw badRequest(`changes[${i}].row.${k} must be a number`);
    }
    if (row.deletedAt != null && (typeof row.deletedAt !== 'number' || !Number.isFinite(row.deletedAt))) {
      throw badRequest(`changes[${i}].row.deletedAt must be a number or null`);
    }
    for (const [k, v] of Object.entries(row)) {
      if (v !== null && !['string', 'number', 'boolean'].includes(typeof v)) {
        throw badRequest(`changes[${i}].row.${k} must be a primitive value`);
      }
    }
    if (canonicalJson(row).length > SYNC_LIMITS.maxRowBytes) throw badRequest(`changes[${i}].row is too large`);
    return { table: ch.table, row: normalizeRow(row) as SyncRow };
  });
  return { deviceId, cursor, changes, ...(knownSeq !== undefined ? { knownSeq } : {}) };
}

export function parsePullQuery(query: Record<string, unknown>): PullInput {
  const since = query.since === undefined ? 0 : Number(query.since);
  if (!Number.isSafeInteger(since) || since < 0) throw badRequest('since must be a non-negative integer');
  const limit = query.limit === undefined ? SYNC_LIMITS.defaultPullPage : Number(query.limit);
  if (!Number.isSafeInteger(limit) || limit < 1) throw badRequest('limit must be a positive integer');
  const out: PullInput = { since, limit: Math.min(limit, SYNC_LIMITS.maxPullPage) };
  if (query.deviceId !== undefined) {
    if (typeof query.deviceId !== 'string' || !query.deviceId || query.deviceId.length > MAX_ID) throw badRequest('deviceId is invalid');
    out.deviceId = query.deviceId;
  }
  if (query.knownSeq !== undefined) {
    const k = Number(query.knownSeq);
    if (!Number.isSafeInteger(k) || k < 0) throw badRequest('knownSeq must be a non-negative integer');
    out.knownSeq = k;
  }
  return out;
}

export interface SyncExport {
  exportedAt: number;
  userId: string;
  records: Record<string, SyncRow[]>;
  conflicts: {
    table: string;
    recordId: string;
    winner: string;
    winningUpdatedAt: number;
    losingUpdatedAt: number;
    losingRow: SyncRow;
    createdAt: number;
  }[];
}

export class SyncService {
  constructor(
    private readonly db: Db,
    private readonly cipher: DataCipher,
    private readonly clock: Clock,
  ) {}

  private aad(userId: string, table: string, recordId: string): string {
    return `${userId}\n${table}\n${recordId}`;
  }

  private open(userId: string, r: Pick<RecordRow, 'table_name' | 'record_id' | 'key_version' | 'payload_enc'>): SyncRow {
    return JSON.parse(this.cipher.decrypt(r.payload_enc, r.key_version, this.aad(userId, r.table_name, r.record_id))) as SyncRow;
  }

  private nextSeq(): number {
    return Number(this.db.get<{ value: number }>('UPDATE sync_counter SET value = value + 1 WHERE id = 1 RETURNING value')!.value);
  }

  private currentSeq(): number {
    return Number(this.db.get<{ value: number }>('SELECT value FROM sync_counter WHERE id = 1')?.value ?? 0);
  }

  private deviceKnownSeq(userId: string, deviceId: string): number {
    return Number(
      this.db.get<{ known_seq: number }>('SELECT known_seq FROM sync_devices WHERE user_id = ? AND device_id = ?', userId, deviceId)
        ?.known_seq ?? 0,
    );
  }

  private rememberKnownSeq(userId: string, deviceId: string, seq: number): void {
    this.db.run(
      `INSERT INTO sync_devices (user_id, device_id, known_seq) VALUES (?, ?, ?)
       ON CONFLICT (user_id, device_id) DO UPDATE SET known_seq = MAX(known_seq, excluded.known_seq)`,
      userId,
      deviceId,
      seq,
    );
  }

  /**
   * true if the device has seen more than this database holds: its pull cursor is above the global
   * counter, or its knownSeq is above what was reported to it (both only happen after a restore).
   * Only clients that send `knownSeq` understand `reset`; older clients keep the previous behaviour
   * (a push answered with reset would otherwise be treated as accepted and dropped from their queue).
   */
  private needsReset(userId: string, deviceId: string | undefined, knownSeq: number | undefined, cursor: number): boolean {
    if (knownSeq === undefined) return false;
    if (cursor > this.currentSeq() || knownSeq > this.currentSeq()) return true;
    return deviceId !== undefined && knownSeq > this.deviceKnownSeq(userId, deviceId);
  }

  private recordConflict(userId: string, table: TableName, c: Omit<PushConflict, 'table' | 'winningRow'>): void {
    const sealed = this.cipher.encrypt(JSON.stringify(c.losingRow), this.aad(userId, table, c.recordId));
    this.db.run(
      `INSERT INTO sync_conflicts (user_id, table_name, record_id, winner, winning_updated_at, losing_updated_at, key_version, losing_payload_enc, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      userId,
      table,
      c.recordId,
      c.winner,
      c.winningUpdatedAt,
      c.losingUpdatedAt,
      sealed.keyVersion,
      sealed.blob,
      this.clock.now(),
    );
  }

  push(userId: string, input: PushInput): PushResponse {
    return this.db.transaction(() => {
      if (this.needsReset(userId, input.deviceId, input.knownSeq, input.cursor)) {
        return { accepted: 0, conflicts: [], serverSeq: this.currentSeq(), reset: true };
      }
      let accepted = 0;
      const conflicts: PushConflict[] = [];
      for (const { table, row } of input.changes) {
        const existing = this.db.get<RecordRow>(
          'SELECT * FROM sync_records WHERE user_id = ? AND table_name = ? AND record_id = ?',
          userId,
          table,
          row.id,
        );
        if (existing) {
          const stored = normalizeRow(this.open(userId, existing));
          const cmp = compareVersions(row, stored);
          if (cmp === 0) {
            accepted++;
            continue;
          }
          if (cmp < 0) {
            const c = { recordId: row.id, winner: 'server' as const, winningUpdatedAt: stored.updatedAt, losingUpdatedAt: row.updatedAt, losingRow: row };
            this.recordConflict(userId, table, c);
            conflicts.push({ table, ...c, winningRow: stored });
            continue;
          }
          if (existing.device_id !== input.deviceId && existing.server_seq > input.cursor) {
            const c = { recordId: row.id, winner: 'client' as const, winningUpdatedAt: row.updatedAt, losingUpdatedAt: stored.updatedAt, losingRow: stored };
            this.recordConflict(userId, table, c);
            conflicts.push({ table, ...c });
          }
        }
        const sealed = this.cipher.encrypt(JSON.stringify(row), this.aad(userId, table, row.id));
        this.db.run(
          `INSERT INTO sync_records (user_id, table_name, record_id, updated_at, deleted_at, server_seq, device_id, key_version, payload_enc)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id, table_name, record_id) DO UPDATE SET
             updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, server_seq = excluded.server_seq,
             device_id = excluded.device_id, key_version = excluded.key_version, payload_enc = excluded.payload_enc`,
          userId,
          table,
          row.id,
          row.updatedAt,
          row.deletedAt ?? null,
          this.nextSeq(),
          input.deviceId,
          sealed.keyVersion,
          sealed.blob,
        );
        accepted++;
      }
      const serverSeq = this.currentSeq();
      this.rememberKnownSeq(userId, input.deviceId, serverSeq);
      return { accepted, conflicts, serverSeq };
    });
  }

  pull(userId: string, input: PullInput): PullResponse {
    const { since, limit, deviceId, knownSeq } = input;
    return this.db.transaction(() => {
      if (this.needsReset(userId, deviceId, knownSeq, since)) return { changes: [], nextSince: 0, hasMore: false, reset: true };
      const rows = this.db.all<RecordRow>(
        'SELECT * FROM sync_records WHERE user_id = ? AND server_seq > ? ORDER BY server_seq ASC LIMIT ?',
        userId,
        since,
        limit + 1,
      );
      const hasMore = rows.length > limit;
      const page = rows.slice(0, limit);
      const nextSince = page.length ? Number(page[page.length - 1]!.server_seq) : since;
      if (deviceId !== undefined) this.rememberKnownSeq(userId, deviceId, nextSince);
      return {
        changes: page.map((r) => ({ table: r.table_name as TableName, row: this.open(userId, r), serverSeq: Number(r.server_seq) })),
        nextSince,
        hasMore,
      };
    });
  }

  /** NFR-24: everything stored for the user, decrypted. */
  export(userId: string): SyncExport {
    const records: Record<string, SyncRow[]> = Object.fromEntries(TABLE_NAMES.map((t) => [t, []]));
    for (const r of this.db.all<RecordRow>('SELECT * FROM sync_records WHERE user_id = ? ORDER BY table_name, server_seq', userId)) {
      (records[r.table_name] ??= []).push(this.open(userId, r));
    }
    const conflicts = this.db
      .all<ConflictRow>('SELECT * FROM sync_conflicts WHERE user_id = ? ORDER BY id', userId)
      .map((c) => ({
        table: c.table_name,
        recordId: c.record_id,
        winner: c.winner,
        winningUpdatedAt: Number(c.winning_updated_at),
        losingUpdatedAt: Number(c.losing_updated_at),
        losingRow: JSON.parse(
          this.cipher.decrypt(c.losing_payload_enc, c.key_version, this.aad(userId, c.table_name, c.record_id)),
        ) as SyncRow,
        createdAt: Number(c.created_at),
      }));
    return { exportedAt: this.clock.now(), userId, records, conflicts };
  }

  deleteUserData(db: Db, userId: string): void {
    db.run('DELETE FROM sync_conflicts WHERE user_id = ?', userId);
    db.run('DELETE FROM sync_records WHERE user_id = ?', userId);
    db.run('DELETE FROM sync_devices WHERE user_id = ?', userId);
  }
}
