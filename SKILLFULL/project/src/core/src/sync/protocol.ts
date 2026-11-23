/**
 * Wire protocol of the sync API (shared by the core sync client and the backend) and the
 * deterministic conflict ordering (NFR-14).
 *
 * Conflict policy: per-record last-writer-wins by `updatedAt`; on equal `updatedAt` the version
 * whose canonical JSON sorts higher wins (deterministic on every device and on the server).
 * The losing version is always recorded as a conflict, never silently dropped.
 */
import type { TableName } from '../db/schema';

/** A plain record row as it travels over the wire (entity fields, `deletedAt` = tombstone). */
export type SyncRow = Record<string, unknown> & { id: string; updatedAt: number; deletedAt?: number | null };

export interface SyncChange {
  table: TableName;
  row: SyncRow;
}

export interface PushRequest {
  /** Stable id of the pushing installation. */
  deviceId: string;
  /** The client's pull cursor; server versions newer than it were not seen by this device (conflict detection). */
  cursor: number;
  changes: SyncChange[];
  /**
   * Highest server sequence number the server has ever reported to this device (push `serverSeq`,
   * pull `nextSince`). Optional (older clients omit it). If it is higher than what the server
   * remembers for this device, the server lost data (restored from a backup) and answers `reset: true`
   * without applying the changes.
   */
  knownSeq?: number;
}

/** Device identity sent with a pull so the server can detect that it was restored from an older backup. */
export interface PullOptions {
  deviceId: string;
  /** See PushRequest.knownSeq. */
  knownSeq: number;
}

export interface PushConflict {
  table: TableName;
  recordId: string;
  /** 'server': the stored version won and the pushed one was rejected; 'client': the pushed one won. */
  winner: 'server' | 'client';
  winningUpdatedAt: number;
  losingUpdatedAt: number;
  /** The version that lost. */
  losingRow: SyncRow;
  /** The stored version that won (only for winner 'server'), so the client can converge immediately. */
  winningRow?: SyncRow;
}

export interface PushResponse {
  /** Number of pushed changes written (or already identical) on the server. */
  accepted: number;
  conflicts: PushConflict[];
  /** Highest server sequence number after this push. */
  serverSeq: number;
  /**
   * true: the server has less data than this device has seen (restore from a backup). Nothing was
   * applied; the client must re-synchronize from 0 and re-upload what the server is missing.
   */
  reset?: boolean;
}

export interface PullResponse {
  changes: (SyncChange & { serverSeq: number })[];
  /** Cursor to send as `since` for the next page. */
  nextSince: number;
  hasMore: boolean;
  /** See PushResponse.reset (then `changes` is empty). */
  reset?: boolean;
}

export interface SyncTransport {
  push(req: PushRequest): Promise<PushResponse>;
  pull(since: number, limit: number, opts?: PullOptions): Promise<PullResponse>;
}

/** Limits enforced by the server and respected by the client. */
export const SYNC_LIMITS = {
  maxPushBatch: 500,
  maxPullPage: 1000,
  defaultPullPage: 500,
  maxRowBytes: 16 * 1024,
} as const;

/** JSON with sorted top-level keys (rows are flat objects), so equal rows serialize equally. */
export function canonicalJson(row: Record<string, unknown>): string {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(row).sort()) {
    const v = row[k];
    out[k] = v === undefined ? null : v;
  }
  return JSON.stringify(out);
}

/** > 0 if `a` wins over `b`, < 0 if `b` wins, 0 if both are identical. */
export function compareVersions(a: Record<string, unknown>, b: Record<string, unknown>): number {
  const ua = Number(a.updatedAt);
  const ub = Number(b.updatedAt);
  if (ua !== ub) return ua > ub ? 1 : -1;
  const ca = canonicalJson(a);
  const cb = canonicalJson(b);
  return ca === cb ? 0 : ca > cb ? 1 : -1;
}

/** Normalizes a row for comparison: `deletedAt` defaults to null. */
export function normalizeRow<R extends Record<string, unknown>>(row: R): R {
  return { ...row, deletedAt: row.deletedAt ?? null };
}
