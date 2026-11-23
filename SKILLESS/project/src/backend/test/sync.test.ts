import {
  applySyncResponse,
  buildPushPayload,
  emptyDataset,
  initialClientSyncState,
  recordLocalChange,
  type BodyweightEntry,
  type ClientSyncState,
  type SyncChange,
  type SyncDataset,
  type SyncResponse,
  type WorkoutSession,
} from '@workout/core';
import { describe, expect, it } from 'vitest';
import { DataCipher, DecryptionError } from '../src/lib/dataCipher.js';
import { SyncRepository } from '../src/sync/repository.js';
import { bearer, makeTestApp, register, type TestApp } from './helpers.js';

const T0 = '2025-12-31T10:00:00.000Z';
const at = (min: number) => new Date(Date.parse(T0) + min * 60_000).toISOString();

const session = (id: string, updatedAt: string, extra: Partial<WorkoutSession> = {}): WorkoutSession => ({
  id,
  name: 'Push day',
  startedAt: T0,
  endedAt: at(60),
  updatedAt,
  exercises: [
    { id: `${id}-e1`, exerciseId: 'bench-press', sets: [{ id: `${id}-s1`, reps: 5, weightKg: 100, completed: true }] },
  ],
  ...extra,
});

const bodyweight = (id: string, weightKg: number, updatedAt = T0): BodyweightEntry => ({ id, date: '2025-12-31', weightKg, updatedAt });

const change = (collection: SyncChange['collection'], data: { id: string; updatedAt: string; deleted?: boolean }, extra: Partial<SyncChange> = {}): SyncChange => ({
  collection,
  id: data.id,
  updatedAt: data.updatedAt,
  deleted: data.deleted === true,
  data: data as SyncChange['data'],
  ...extra,
});

/** A simulated app instance using the core client functions over HTTP. */
class Device {
  dataset: SyncDataset = emptyDataset();
  state: ClientSyncState;
  constructor(
    private readonly t: TestApp,
    private readonly token: string,
    deviceId: string,
  ) {
    this.state = initialClientSyncState(deviceId);
  }
  edit(collection: 'sessions' | 'bodyweight', record: WorkoutSession | BodyweightEntry) {
    const r = recordLocalChange(this.dataset, this.state, collection, record as never);
    this.dataset = r.dataset;
    this.state = r.state;
  }
  async sync(): Promise<SyncResponse> {
    let last: SyncResponse;
    do {
      const payload = buildPushPayload(this.dataset, this.state);
      const res = await this.t.api().post('/api/v1/sync').set(bearer(this.token)).send(payload);
      expect(res.status).toBe(200);
      last = res.body as SyncResponse;
      const r = applySyncResponse(this.dataset, this.state, payload.changes, last);
      this.dataset = r.dataset;
      this.state = r.state;
    } while (last.hasMore || Object.keys(this.state.dirty).length > 0);
    return last;
  }
}

describe('sync API (NFR-12, NFR-14, NFR-31, TR-3)', () => {
  it('requires authentication (401)', async () => {
    const t = makeTestApp();
    expect((await t.api().post('/api/v1/sync').send({ deviceId: 'd', since: 0, changes: [] })).status).toBe(401);
    expect((await t.api().get('/api/v1/sync/conflicts')).status).toBe(401);
    expect((await t.api().get('/api/v1/sync/changes')).status).toBe(401);
    expect((await t.api().get('/api/v1/me/export')).status).toBe(401);
  });

  it('two devices edit offline, sync, and converge; the concurrent loser is stored as a conflict', async () => {
    const t = makeTestApp();
    const { token } = await register(t);
    const phone = new Device(t, token, 'phone');
    const tablet = new Device(t, token, 'tablet');

    phone.edit('sessions', session('w1', at(61)));
    await phone.sync();
    await tablet.sync();
    expect(tablet.dataset.sessions.w1?.name).toBe('Push day');

    // Both edit the same workout offline; the tablet edit is later, so it wins (last-writer-wins).
    phone.edit('sessions', session('w1', at(70), { name: 'Phone name' }));
    phone.edit('bodyweight', bodyweight('b1', 80));
    tablet.edit('sessions', session('w1', at(75), { name: 'Tablet name' }));
    await phone.sync();
    await tablet.sync();
    await phone.sync();

    expect(phone.dataset.sessions.w1?.name).toBe('Tablet name');
    expect(tablet.dataset.sessions.w1?.name).toBe('Tablet name');
    expect(tablet.dataset.bodyweight.b1?.weightKg).toBe(80);
    expect(phone.state.cursor).toBe(tablet.state.cursor);

    const conflicts = await t.api().get('/api/v1/sync/conflicts').set(bearer(token));
    expect(conflicts.status).toBe(200);
    expect(conflicts.body.conflicts).toHaveLength(1);
    const c = conflicts.body.conflicts[0];
    expect(c).toMatchObject({ collection: 'sessions', id: 'w1', reason: 'concurrent-edit', winnerDeviceId: 'tablet' });
    expect(c.lost.data.name).toBe('Phone name');

    // Re-pushing the same losing version does not duplicate the conflict.
    await t.api().post('/api/v1/sync').set(bearer(token)).send({
      deviceId: 'phone',
      since: 0,
      changes: [change('sessions', session('w1', at(70), { name: 'Phone name' }), { deviceId: 'phone' })],
    });
    expect((await t.api().get('/api/v1/sync/conflicts').set(bearer(token))).body.conflicts).toHaveLength(1);

    // Resolve it.
    const resolve = await t.api().post(`/api/v1/sync/conflicts/${encodeURIComponent(c.key)}/resolve`).set(bearer(token));
    expect(resolve.status).toBe(204);
    expect((await t.api().get('/api/v1/sync/conflicts').set(bearer(token))).body.conflicts).toHaveLength(0);
    const all = await t.api().get('/api/v1/sync/conflicts?includeResolved=true').set(bearer(token));
    expect(all.body.conflicts[0].resolvedAt).toBeDefined();
    expect((await t.api().post('/api/v1/sync/conflicts/nope/resolve').set(bearer(token))).status).toBe(404);
  });

  it('assigns increasing seqs, reports per-change results, and is idempotent on re-push', async () => {
    const t = makeTestApp();
    const { token } = await register(t);
    const payload = { deviceId: 'd1', since: 0, changes: [change('bodyweight', bodyweight('b1', 80)), change('bodyweight', bodyweight('b2', 81))] };
    const r1 = await t.api().post('/api/v1/sync').set(bearer(token)).send(payload);
    expect(r1.status).toBe(200);
    expect(r1.body.results.map((r: { status: string }) => r.status)).toEqual(['applied', 'applied']);
    expect(r1.body.changes.map((c: { seq: number }) => c.seq)).toEqual([1, 2]);
    expect(r1.body.cursor).toBe(2);
    expect(r1.body.changes[0].deviceId).toBe('d1');

    const r2 = await t.api().post('/api/v1/sync').set(bearer(token)).send({ ...payload, since: 2 });
    expect(r2.body.results.map((r: { status: string }) => r.status)).toEqual(['unchanged', 'unchanged']);
    expect(r2.body).toMatchObject({ changes: [], cursor: 2, hasMore: false });
  });

  it('paginates with limit and hasMore', async () => {
    const t = makeTestApp();
    const { token } = await register(t);
    const changes = Array.from({ length: 5 }, (_, i) => change('bodyweight', bodyweight(`b${i}`, 80 + i)));
    const first = await t.api().post('/api/v1/sync?limit=2').set(bearer(token)).send({ deviceId: 'd', since: 0, changes });
    expect(first.body).toMatchObject({ cursor: 2, hasMore: true });
    expect(first.body.changes).toHaveLength(2);
    const second = await t.api().post('/api/v1/sync?limit=2').set(bearer(token)).send({ deviceId: 'd', since: 2, changes: [] });
    expect(second.body).toMatchObject({ cursor: 4, hasMore: true });
    const third = await t.api().get('/api/v1/sync/changes?since=4&limit=2').set(bearer(token));
    expect(third.body).toMatchObject({ cursor: 5, hasMore: false });
    expect(third.body.changes.map((c: { id: string }) => c.id)).toEqual(['b4']);
    expect((await t.api().post('/api/v1/sync?limit=0').set(bearer(token)).send({ deviceId: 'd', since: 0, changes: [] })).status).toBe(400);
    expect((await t.api().get('/api/v1/sync/changes?since=-1').set(bearer(token))).status).toBe(400);
  });

  it('rejects invalid payloads (400) and reports invalid single changes as rejected', async () => {
    const t = makeTestApp();
    const { token } = await register(t);
    const post = (body: unknown) => t.api().post('/api/v1/sync').set(bearer(token)).send(body as object);
    for (const body of [{}, { deviceId: 'd', since: -1, changes: [] }, { deviceId: 'd', since: 0, changes: 'x' }, { since: 0, changes: [] }]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('invalid_sync_payload');
    }
    const tooMany = await post({ deviceId: 'd', since: 0, changes: Array.from({ length: 501 }, () => ({})) });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.details.code).toBe('TOO_MANY_CHANGES');

    const mixed = await post({
      deviceId: 'd',
      since: 0,
      changes: [
        change('bodyweight', bodyweight('ok', 80)),
        { ...change('bodyweight', bodyweight('bad', -5)) },
        { collection: 'passwords', id: 'x', updatedAt: T0, data: {} },
        change('bodyweight', bodyweight('future', 80, '2027-01-01T00:00:00.000Z')),
      ],
    });
    expect(mixed.status).toBe(200);
    const byId = Object.fromEntries(mixed.body.results.map((r: { id: string; status: string; error?: { code: string } }) => [r.id, r]));
    expect(byId.ok.status).toBe('applied');
    expect(byId.bad.error.code).toBe('INVALID_DATA');
    expect(byId.x.error.code).toBe('UNKNOWN_COLLECTION');
    expect(byId.future.error.code).toBe('TIMESTAMP_IN_FUTURE');
    expect(mixed.body.changes).toHaveLength(1);
  });

  it('isolates users: same record ids never leak or overwrite across accounts (NFR-21)', async () => {
    const t = makeTestApp();
    const alice = await register(t, 'alice@example.com');
    const bob = await register(t, 'bob@example.com');
    await t.api().post('/api/v1/sync').set(bearer(alice.token)).send({ deviceId: 'a', since: 0, changes: [change('bodyweight', bodyweight('b1', 70))] });
    // Bob uses the same id, even pretending to be Alice via body/query fields.
    const bobPush = await t
      .api()
      .post(`/api/v1/sync?userId=${alice.user.id}`)
      .set(bearer(bob.token))
      .send({ deviceId: 'b', since: 0, userId: alice.user.id, changes: [change('bodyweight', bodyweight('b1', 999, at(5)))] });
    expect(bobPush.body.results[0].status).toBe('applied');
    expect(bobPush.body.changes).toHaveLength(1);
    expect(bobPush.body.changes[0].data.weightKg).toBe(999);
    expect(bobPush.body.changes[0].seq).toBe(1); // Bob's own seq space

    const alicePull = await t.api().get('/api/v1/sync/changes?since=0').set(bearer(alice.token));
    expect(alicePull.body.changes).toHaveLength(1);
    expect(alicePull.body.changes[0].data.weightKg).toBe(70);
    expect((await t.api().get('/api/v1/sync/conflicts').set(bearer(alice.token))).body.conflicts).toHaveLength(0);

    // Bob cannot resolve Alice's conflicts.
    await t.api().post('/api/v1/sync').set(bearer(alice.token)).send({
      deviceId: 'a2',
      since: 0,
      changes: [change('bodyweight', bodyweight('b1', 71, at(-5)), { deviceId: 'a2', baseSeq: 0 })],
    });
    const aliceConflicts = (await t.api().get('/api/v1/sync/conflicts').set(bearer(alice.token))).body.conflicts;
    expect(aliceConflicts).toHaveLength(1);
    const key = encodeURIComponent(aliceConflicts[0].key);
    expect((await t.api().post(`/api/v1/sync/conflicts/${key}/resolve`).set(bearer(bob.token))).status).toBe(404);
    expect((await t.api().get('/api/v1/sync/conflicts').set(bearer(alice.token))).body.conflicts).toHaveLength(1);

    // Bob's export contains only his data.
    const bobExport = await t.api().get('/api/v1/me/export').set(bearer(bob.token));
    expect(bobExport.body.records.bodyweight.map((r: { data: BodyweightEntry }) => r.data.weightKg)).toEqual([999]);
    expect(bobExport.body.conflicts).toEqual([]);
  });
});

describe('encryption at rest (NFR-18)', () => {
  it('stores no plaintext record content in the database', async () => {
    const t = makeTestApp();
    const { token, user } = await register(t);
    const secretNote = 'my-very-secret-workout-note';
    await t.api().post('/api/v1/sync').set(bearer(token)).send({
      deviceId: 'd',
      since: 0,
      changes: [change('sessions', session('w1', at(61), { notes: secretNote }))],
    });
    const rows = t.services.db.prepare('SELECT * FROM sync_records WHERE user_id = ?').all(user.id) as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(secretNote);
    expect(dump).not.toContain('bench-press');
    expect(String(rows[0]!.payload_enc)).toMatch(/^v1:k1:[A-Za-z0-9+/=]+$/);
  });

  it('detects tampering and swapped rows', async () => {
    const t = makeTestApp();
    const { token, user } = await register(t);
    await t.api().post('/api/v1/sync').set(bearer(token)).send({
      deviceId: 'd',
      since: 0,
      changes: [change('bodyweight', bodyweight('b1', 80)), change('bodyweight', bodyweight('b2', 90))],
    });
    const repo = new SyncRepository(t.services.db, new DataCipher(t.config.dataEncryptionKeyId, t.config.dataEncryptionKey), t.services.now);
    // Copying b2's ciphertext into b1 fails (AAD binds the ciphertext to user + record).
    t.services.db
      .prepare(`UPDATE sync_records SET payload_enc = (SELECT payload_enc FROM sync_records WHERE id = 'b2') WHERE id = 'b1' AND user_id = ?`)
      .run(user.id);
    expect(() => repo.find(user.id, 'bodyweight', 'b1')).toThrow(DecryptionError);
    // The API answers 500 without leaking details.
    const res = await t.api().get('/api/v1/sync/changes?since=0').set(bearer(token));
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('internal');
  });

  it('cipher: round-trip, random IV, tamper and wrong-key errors', () => {
    const key = Buffer.alloc(32, 7);
    const c = new DataCipher('k1', key);
    const a = c.encrypt('hello', 'aad');
    expect(a).not.toBe(c.encrypt('hello', 'aad'));
    expect(c.decrypt(a, 'aad')).toBe('hello');
    expect(() => c.decrypt(a, 'other')).toThrow(DecryptionError);
    const raw = Buffer.from(a.split(':')[2]!, 'base64');
    raw[raw.length - 1]! ^= 1;
    expect(() => c.decrypt(`v1:k1:${raw.toString('base64')}`, 'aad')).toThrow(DecryptionError);
    expect(() => new DataCipher('k1', Buffer.alloc(32, 8)).decrypt(a, 'aad')).toThrow(DecryptionError);
    expect(() => new DataCipher('k2', Buffer.alloc(32, 8)).decrypt(a, 'aad')).toThrow(/unknown encryption key/);
    expect(() => c.decrypt('plain', 'aad')).toThrow(DecryptionError);
  });

  it('supports key rotation: old rows stay readable and can be re-encrypted', async () => {
    const t = makeTestApp();
    const { token, user } = await register(t);
    await t.api().post('/api/v1/sync').set(bearer(token)).send({ deviceId: 'd', since: 0, changes: [change('bodyweight', bodyweight('b1', 80))] });
    const newKey = Buffer.alloc(32, 9);
    const rotated = new DataCipher('k2', newKey, { k1: t.config.dataEncryptionKey });
    const repo = new SyncRepository(t.services.db, rotated, t.services.now);
    expect((repo.find(user.id, 'bodyweight', 'b1')?.data as BodyweightEntry).weightKg).toBe(80);
    expect(repo.reencryptAll()).toBe(1);
    expect(repo.reencryptAll()).toBe(0);
    const onlyNew = new SyncRepository(t.services.db, new DataCipher('k2', newKey), t.services.now);
    expect((onlyNew.find(user.id, 'bodyweight', 'b1')?.data as BodyweightEntry).weightKg).toBe(80);
  });
});

describe('data export (FR-34, NFR-24) and deletion (FR-35, TR-9)', () => {
  async function seed(t: TestApp, token: string) {
    await t.api().post('/api/v1/sync').set(bearer(token)).send({
      deviceId: 'd',
      since: 0,
      changes: [
        change('sessions', session('w1', at(61))),
        change('bodyweight', bodyweight('b1', 80)),
        change('bodyweight', { ...bodyweight('b2', 81), deleted: true }),
      ],
    });
  }

  it('exports account and all records as JSON without secrets', async () => {
    const t = makeTestApp();
    const { token, user } = await register(t);
    await seed(t, token);
    const res = await t.api().get('/api/v1/me/export').set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="workout-export-2026-01-01\.json"/);
    expect(res.body.account).toMatchObject({ id: user.id, email: 'alice@example.com' });
    expect(JSON.stringify(res.body)).not.toMatch(/password_hash|scrypt\$/);
    expect(res.body.records.sessions).toHaveLength(1);
    expect(res.body.records.bodyweight).toHaveLength(2); // tombstones are data too
    expect(Object.keys(res.body.records).sort()).toEqual(['bodyweight', 'exercises', 'sessions', 'settings', 'templates']);
  });

  it('exports CSV files in the user unit', async () => {
    const t = makeTestApp();
    const { token } = await register(t);
    await seed(t, token);
    const kg = await t.api().get('/api/v1/me/export?format=csv').set(bearer(token));
    expect(kg.status).toBe(200);
    expect(kg.body.unit).toBe('kg');
    const files = Object.fromEntries(kg.body.files.map((f: { filename: string; content: string }) => [f.filename, f.content]));
    expect(files['workouts.csv']).toContain('weight_kg');
    expect(files['workouts.csv']).toContain('w1');
    expect(files['bodyweight.csv'].trim().split('\r\n')).toHaveLength(2); // header + b1 (b2 deleted)

    await t.api().patch('/api/v1/me/settings').set(bearer(token)).send({ weightUnit: 'lb' });
    const lb = await t.api().get('/api/v1/me/export?format=csv').set(bearer(token));
    expect(lb.body.unit).toBe('lb');
    expect(lb.body.files[0].content).toContain('weight_lb');
    expect((await t.api().get('/api/v1/me/export?format=csv&unit=kg').set(bearer(token))).body.unit).toBe('kg');
    expect((await t.api().get('/api/v1/me/export?format=xml').set(bearer(token))).status).toBe(400);
  });

  it('deleting the account removes all synced records, conflicts and sync state', async () => {
    const t = makeTestApp();
    const alice = await register(t, 'alice@example.com');
    const bob = await register(t, 'bob@example.com');
    await seed(t, alice.token);
    await seed(t, bob.token);
    await t.api().post('/api/v1/sync').set(bearer(alice.token)).send({
      deviceId: 'old',
      since: 0,
      changes: [change('bodyweight', bodyweight('b1', 79, at(-30)), { deviceId: 'old', baseSeq: 0 })],
    });
    const count = (table: string, userId: string) =>
      (t.services.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(userId) as { n: number }).n;
    expect(count('sync_records', alice.user.id)).toBe(3);
    expect(count('sync_conflicts', alice.user.id)).toBe(1);
    expect(count('sync_state', alice.user.id)).toBe(1);

    expect((await t.api().delete('/api/v1/me').set(bearer(alice.token)).send({ password: 'correct horse' })).status).toBe(204);
    for (const table of ['sync_records', 'sync_conflicts', 'sync_state']) expect(count(table, alice.user.id)).toBe(0);
    expect(count('sync_records', bob.user.id)).toBe(3);
  });
});
