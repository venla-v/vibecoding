import {
  SYNC_COLLECTIONS,
  changesSince,
  processPush,
  type PushResult,
  type ServerRecord,
  type SyncCollection,
  type SyncConflict,
  type SyncPushPayload,
  type SyncValidationIssue,
} from '@workout/core';
import { transaction, type Database } from '../db/database.js';
import type { DataCipher } from '../lib/dataCipher.js';

interface RecordRow {
  collection: string;
  id: string;
  seq: number;
  updated_at: string;
  deleted: number;
  payload_enc: string;
}

interface ConflictRow {
  key: string;
  payload_enc: string;
  created_at: number;
  resolved_at: number | null;
}

export interface StoredConflict extends SyncConflict {
  createdAt: string;
  resolvedAt?: string;
}

export interface PushOutcome {
  results: PushResult[];
  changes: ServerRecord[];
  cursor: number;
  hasMore: boolean;
  conflictsStored: number;
}

/** AAD binds each ciphertext to its owner and position, so rows cannot be swapped between users/records. */
const recordAad = (userId: string, collection: string, id: string) => `rec\0${userId}\0${collection}\0${id}`;
const conflictAad = (userId: string, key: string) => `conf\0${userId}\0${key}`;

/**
 * Per-user sync storage. Every method takes the acting userId (from the session only, NFR-21) and
 * every SQL statement is filtered by it; the primary keys include user_id, so equal record ids of
 * different users never collide.
 */
export class SyncRepository {
  constructor(
    private readonly db: Database,
    private readonly cipher: DataCipher,
    private readonly now: () => number,
  ) {}

  lastSeq(userId: string): number {
    const row = this.db.prepare('SELECT last_seq FROM sync_state WHERE user_id = ?').get(userId) as { last_seq: number } | undefined;
    return row?.last_seq ?? 0;
  }

  private toRecord(userId: string, row: RecordRow): ServerRecord {
    const payload = JSON.parse(this.cipher.decrypt(row.payload_enc, recordAad(userId, row.collection, row.id))) as {
      data: ServerRecord['data'];
      deviceId?: string;
    };
    const rec: ServerRecord = {
      collection: row.collection as SyncCollection,
      id: row.id,
      updatedAt: row.updated_at,
      deleted: row.deleted === 1,
      data: payload.data,
      seq: row.seq,
    };
    if (payload.deviceId !== undefined) rec.deviceId = payload.deviceId;
    return rec;
  }

  find(userId: string, collection: SyncCollection, id: string): ServerRecord | undefined {
    const row = this.db
      .prepare('SELECT * FROM sync_records WHERE user_id = ? AND collection = ? AND id = ?')
      .get(userId, collection, id) as RecordRow | undefined;
    return row ? this.toRecord(userId, row) : undefined;
  }

  /** Records with seq > since, ordered by seq (at most limit) + paging info, as core `changesSince`. */
  changesSince(userId: string, since: number, limit: number) {
    // Fetch one extra row so core changesSince can tell whether more pages exist.
    const rows = this.db
      .prepare('SELECT * FROM sync_records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?')
      .all(userId, since, limit + 1) as unknown as RecordRow[];
    return changesSince(
      rows.map((r) => this.toRecord(userId, r)),
      since,
      limit,
    );
  }

  /** All records of a user (including tombstones), grouped by collection. */
  allRecords(userId: string): Record<SyncCollection, ServerRecord[]> {
    const out = Object.fromEntries(SYNC_COLLECTIONS.map((c) => [c, [] as ServerRecord[]])) as Record<SyncCollection, ServerRecord[]>;
    const rows = this.db.prepare('SELECT * FROM sync_records WHERE user_id = ? ORDER BY seq').all(userId) as unknown as RecordRow[];
    for (const row of rows) {
      const rec = this.toRecord(userId, row);
      out[rec.collection]?.push(rec);
    }
    return out;
  }

  /**
   * Applies a validated push atomically (one transaction): merges with core `processPush`, stores the
   * winning versions with fresh per-user seqs and the losing versions as conflicts (NFR-14), then
   * returns the push results plus the changes since `payload.since`.
   */
  push(userId: string, payload: SyncPushPayload, invalid: SyncValidationIssue[], limit: number): PushOutcome {
    return transaction(this.db, () => {
      const out = processPush((c, id) => this.find(userId, c, id), payload.changes, this.lastSeq(userId), invalid);
      const upsert = this.db.prepare(
        `INSERT INTO sync_records (user_id, collection, id, seq, updated_at, deleted, payload_enc)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, collection, id) DO UPDATE SET
           seq = excluded.seq, updated_at = excluded.updated_at, deleted = excluded.deleted, payload_enc = excluded.payload_enc`,
      );
      for (const w of out.writes) {
        const payloadJson = JSON.stringify(w.deviceId !== undefined ? { data: w.data, deviceId: w.deviceId } : { data: w.data });
        upsert.run(userId, w.collection, w.id, w.seq, w.updatedAt, w.deleted ? 1 : 0, this.cipher.encrypt(payloadJson, recordAad(userId, w.collection, w.id)));
      }
      if (out.lastSeq > this.lastSeq(userId)) {
        this.db
          .prepare('INSERT INTO sync_state (user_id, last_seq) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET last_seq = excluded.last_seq')
          .run(userId, out.lastSeq);
      }
      // Idempotent: the same lost version pushed again keeps its existing row (and resolved state).
      const insertConflict = this.db.prepare(
        `INSERT INTO sync_conflicts (user_id, key, collection, record_id, payload_enc, created_at)
         VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, key) DO NOTHING`,
      );
      let conflictsStored = 0;
      for (const c of out.conflicts) {
        const r = insertConflict.run(userId, c.key, c.collection, c.id, this.cipher.encrypt(JSON.stringify(c), conflictAad(userId, c.key)), this.now());
        conflictsStored += Number(r.changes);
      }
      const page = this.changesSince(userId, payload.since, limit);
      return { results: out.results, ...page, conflictsStored };
    });
  }

  listConflicts(userId: string, opts: { includeResolved?: boolean } = {}): StoredConflict[] {
    const rows = this.db
      .prepare(
        `SELECT key, payload_enc, created_at, resolved_at FROM sync_conflicts
         WHERE user_id = ? ${opts.includeResolved ? '' : 'AND resolved_at IS NULL'} ORDER BY created_at, key`,
      )
      .all(userId) as unknown as ConflictRow[];
    return rows.map((row) => {
      const c = JSON.parse(this.cipher.decrypt(row.payload_enc, conflictAad(userId, row.key))) as SyncConflict;
      const stored: StoredConflict = { ...c, createdAt: new Date(row.created_at).toISOString() };
      if (row.resolved_at !== null) stored.resolvedAt = new Date(row.resolved_at).toISOString();
      return stored;
    });
  }

  /** Marks a conflict of this user resolved. Returns false when the user has no conflict with that key. */
  resolveConflict(userId: string, key: string): boolean {
    const exists = this.db.prepare('SELECT 1 FROM sync_conflicts WHERE user_id = ? AND key = ?').get(userId, key);
    if (!exists) return false;
    this.db
      .prepare('UPDATE sync_conflicts SET resolved_at = ? WHERE user_id = ? AND key = ? AND resolved_at IS NULL')
      .run(this.now(), userId, key);
    return true;
  }

  /**
   * Key rotation (NFR-18): re-encrypts every value not yet under the current key. Run after deploying
   * a new DATA_ENCRYPTION_KEY with the old one in DATA_ENCRYPTION_PREVIOUS_KEYS. Returns rows updated.
   */
  reencryptAll(): number {
    return transaction(this.db, () => {
      let n = 0;
      const recs = this.db.prepare('SELECT user_id, collection, id, payload_enc FROM sync_records').all() as unknown as {
        user_id: string;
        collection: string;
        id: string;
        payload_enc: string;
      }[];
      const updRec = this.db.prepare('UPDATE sync_records SET payload_enc = ? WHERE user_id = ? AND collection = ? AND id = ?');
      for (const r of recs) {
        if (!this.cipher.isStale(r.payload_enc)) continue;
        const aad = recordAad(r.user_id, r.collection, r.id);
        updRec.run(this.cipher.encrypt(this.cipher.decrypt(r.payload_enc, aad), aad), r.user_id, r.collection, r.id);
        n++;
      }
      const confs = this.db.prepare('SELECT user_id, key, payload_enc FROM sync_conflicts').all() as unknown as {
        user_id: string;
        key: string;
        payload_enc: string;
      }[];
      const updConf = this.db.prepare('UPDATE sync_conflicts SET payload_enc = ? WHERE user_id = ? AND key = ?');
      for (const c of confs) {
        if (!this.cipher.isStale(c.payload_enc)) continue;
        const aad = conflictAad(c.user_id, c.key);
        updConf.run(this.cipher.encrypt(this.cipher.decrypt(c.payload_enc, aad), aad), c.user_id, c.key);
        n++;
      }
      return n;
    });
  }
}
