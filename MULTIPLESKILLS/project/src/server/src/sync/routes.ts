import type { FastifyInstance } from 'fastify';
import { decrypt, encrypt } from '../crypto.ts';
import { tx } from '../db.ts';

export const TABLES = ['exercises', 'templates', 'sessions', 'bodyweight', 'settings'] as const;

export interface SyncRecord { table: string; id: string; updatedAt: string; deleted?: boolean; data: unknown }
export interface Conflict { table: string; id: string; kept: 'server' | 'client' }

interface RecordRow { tbl: string; id: string; updated_at: string; deleted: number; data: Uint8Array; seq: number }

/** AAD binds each ciphertext to its owner and row, so blobs cannot be swapped between users/rows. */
export const aad = (userId: string, table: string, id: string): string => `${userId}/${table}/${id}`;

export function rowToRecord(key: Buffer, userId: string, r: { tbl: string; id?: string; record_id?: string; updated_at: string; deleted: number; data: Uint8Array }): SyncRecord {
  const id = (r.record_id ?? r.id)!; // conflict rows: id is the autoincrement, record_id the record
  return {
    table: r.tbl, id, updatedAt: r.updated_at, deleted: r.deleted === 1,
    data: JSON.parse(decrypt(key, r.data, aad(userId, r.tbl, id))),
  };
}

const syncSchema = {
  body: {
    type: 'object',
    required: ['cursor', 'changes'],
    properties: {
      cursor: { type: ['integer', 'null'], minimum: 0 },
      changes: {
        type: 'array',
        maxItems: 5000,
        items: {
          type: 'object',
          required: ['table', 'id', 'updatedAt'],
          properties: {
            table: { enum: TABLES },
            id: { type: 'string', minLength: 1, maxLength: 200 },
            updatedAt: { type: 'string', maxLength: 40 },
            deleted: { type: 'boolean' },
            data: {},
          },
        },
      },
    },
  },
} as const;

export function syncRoutes(app: FastifyInstance): void {
  const { db, dataKey: key } = app;
  const getRow = db.prepare('SELECT * FROM records WHERE user_id = ? AND tbl = ? AND id = ?');
  const upsert = db.prepare(`INSERT INTO records (user_id, tbl, id, updated_at, deleted, data, seq) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, tbl, id) DO UPDATE SET updated_at = excluded.updated_at, deleted = excluded.deleted, data = excluded.data, seq = excluded.seq`);
  const saveConflict = db.prepare(`INSERT INTO conflicts (user_id, tbl, record_id, updated_at, deleted, data, kept, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const maxSeq = db.prepare('SELECT COALESCE(MAX(seq), 0) AS m FROM records WHERE user_id = ?');
  const since = db.prepare('SELECT * FROM records WHERE user_id = ? AND seq > ? ORDER BY seq');

  app.post('/sync', { onRequest: app.requireAuth, schema: syncSchema }, async (req, reply) => {
    const body = req.body as { cursor: number | null; changes: SyncRecord[] };
    const uid = req.userId;
    const cursor = body.cursor ?? 0;
    for (const c of body.changes) {
      if (Number.isNaN(Date.parse(c.updatedAt))) return reply.code(400).send({ error: `invalid updatedAt for ${c.table}/${c.id}` });
    }

    const accepted = new Set<string>();
    const rejected = new Set<string>();
    const conflicts: Conflict[] = [];
    const nowIso = new Date(app.now()).toISOString();

    tx(db, () => {
      let seq = (maxSeq.get(uid) as { m: number }).m;
      for (const c of body.changes) {
        const k = `${c.table}\u0000${c.id}`;
        const updatedAt = new Date(Date.parse(c.updatedAt)).toISOString(); // normalised, so string order = time order
        const deleted = c.deleted ? 1 : 0;
        const json = JSON.stringify(c.data ?? null);
        const blob = encrypt(key, json, aad(uid, c.table, c.id));
        const cur = getRow.get(uid, c.table, c.id) as RecordRow | undefined;

        if (cur && cur.updated_at > updatedAt) {
          // Server version is newer: keep it, but never drop the client's version (NFR-14).
          saveConflict.run(uid, c.table, c.id, updatedAt, deleted, blob, 'server', nowIso);
          conflicts.push({ table: c.table, id: c.id, kept: 'server' });
          rejected.add(k);
          continue;
        }
        // The client had not seen this server version (seq > cursor) and is overwriting it: a concurrent edit.
        if (cur && cur.seq > cursor && !accepted.has(k)) {
          const same = cur.updated_at === updatedAt && cur.deleted === deleted
            && decrypt(key, cur.data, aad(uid, c.table, c.id)) === json; // retried push of the same version
          if (!same) {
            saveConflict.run(uid, c.table, c.id, cur.updated_at, cur.deleted, cur.data, 'client', nowIso);
            conflicts.push({ table: c.table, id: c.id, kept: 'client' });
          }
        }
        upsert.run(uid, c.table, c.id, updatedAt, deleted, blob, ++seq);
        accepted.add(k);
      }
    });

    // shortcut: no pagination of pulled changes; add a limit + hasMore when users accumulate very large histories.
    const changes: SyncRecord[] = [];
    const sent = new Set<string>();
    for (const r of since.all(uid, cursor) as unknown as RecordRow[]) {
      const k = `${r.tbl}\u0000${r.id}`;
      if (accepted.has(k)) continue;
      sent.add(k);
      changes.push(rowToRecord(key, uid, r));
    }
    for (const k of rejected) {
      if (sent.has(k)) continue;
      const [table, id] = k.split('\u0000');
      changes.push(rowToRecord(key, uid, getRow.get(uid, table, id) as unknown as RecordRow));
    }
    return { cursor: (maxSeq.get(uid) as { m: number }).m, changes, conflicts };
  });
}
