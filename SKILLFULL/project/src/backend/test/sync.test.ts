import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig, loadDataEncryption } from '../src/config.js';
import { createSilentLogger } from '../src/logger.js';
import { DataCipher, DecryptionError } from '../src/sync/crypto.js';
import { makeTestContext, register } from './helpers.js';

const exercise = (id: string, name: string, updatedAt: number, extra: Record<string, unknown> = {}) => ({
  table: 'exercises',
  row: { id, name, muscleGroup: 'chest', equipment: 'barbell', isBuiltIn: false, createdAt: 1, updatedAt, deletedAt: null, ...extra },
});

async function setup() {
  const ctx = await makeTestContext();
  const a = await register(ctx.app, 'a@example.com');
  const b = await register(ctx.app, 'b@example.com');
  const push = (token: string, body: object) =>
    request(ctx.app).post('/sync/push').set('Authorization', `Bearer ${token}`).send(body);
  const pull = (token: string, since = 0, limit?: number) =>
    request(ctx.app)
      .get('/sync/pull')
      .query(limit === undefined ? { since } : { since, limit })
      .set('Authorization', `Bearer ${token}`);
  return { ctx, a, b, push, pull };
}

describe('sync API', () => {
  it('requires authentication', async () => {
    const { ctx } = await setup();
    expect((await request(ctx.app).get('/sync/pull')).status).toBe(401);
    expect((await request(ctx.app).post('/sync/push').send({})).status).toBe(401);
    expect((await request(ctx.app).get('/sync/export')).status).toBe(401);
  });

  it('round-trips pushed rows through pull', async () => {
    const { a, push, pull } = await setup();
    const res = await push(a.accessToken, {
      deviceId: 'dev-a',
      cursor: 0,
      changes: [exercise('e1', 'Cable Fly', 10), { table: 'bodyweight', row: { id: 'bw1', date: '2026-01-01', weightKg: 80, createdAt: 1, updatedAt: 11 } }],
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accepted: 2, conflicts: [], serverSeq: expect.any(Number) });
    const p = await pull(a.accessToken);
    expect(p.status).toBe(200);
    expect(p.body.hasMore).toBe(false);
    expect(p.body.changes.map((c: { table: string; row: { id: string } }) => [c.table, c.row.id])).toEqual([
      ['exercises', 'e1'],
      ['bodyweight', 'bw1'],
    ]);
    expect(p.body.changes[0].row).toMatchObject({ name: 'Cable Fly', isBuiltIn: false, deletedAt: null });
    expect(p.body.changes[1].row.deletedAt).toBeNull(); // normalized
    expect(p.body.nextSince).toBe(p.body.changes[1].serverSeq);
    const again = await pull(a.accessToken, p.body.nextSince);
    expect(again.body).toEqual({ changes: [], nextSince: p.body.nextSince, hasMore: false });
  });

  it('identical re-push is a no-op that does not create a new change', async () => {
    const { a, push, pull } = await setup();
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'X', 10)] });
    const p1 = await pull(a.accessToken);
    const r = await push(a.accessToken, { deviceId: 'd2', cursor: 0, changes: [exercise('e1', 'X', 10)] });
    expect(r.body).toMatchObject({ accepted: 1, conflicts: [] });
    expect((await pull(a.accessToken, p1.body.nextSince)).body.changes).toEqual([]);
  });

  it('LWW: an older incoming version is rejected, recorded and returned as conflict', async () => {
    const { a, push, pull } = await setup();
    await push(a.accessToken, { deviceId: 'dev-a', cursor: 0, changes: [exercise('e1', 'Newer', 200)] });
    const res = await push(a.accessToken, { deviceId: 'dev-b', cursor: 0, changes: [exercise('e1', 'Older', 100)] });
    expect(res.body.accepted).toBe(0);
    expect(res.body.conflicts).toEqual([
      {
        table: 'exercises',
        recordId: 'e1',
        winner: 'server',
        winningUpdatedAt: 200,
        losingUpdatedAt: 100,
        losingRow: expect.objectContaining({ name: 'Older' }),
        winningRow: expect.objectContaining({ name: 'Newer' }),
      },
    ]);
    const rows = (await pull(a.accessToken)).body.changes;
    expect(rows).toHaveLength(1);
    expect(rows[0].row.name).toBe('Newer');
  });

  it('a newer write over an unseen version from another device wins but keeps the loser as conflict', async () => {
    const { ctx, a, push } = await setup();
    await push(a.accessToken, { deviceId: 'dev-a', cursor: 0, changes: [exercise('e1', 'From A', 100)] });
    const res = await push(a.accessToken, { deviceId: 'dev-b', cursor: 0, changes: [exercise('e1', 'From B', 150)] });
    expect(res.body.accepted).toBe(1);
    expect(res.body.conflicts).toMatchObject([{ winner: 'client', winningUpdatedAt: 150, losingRow: { name: 'From A' } }]);
    expect(ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sync_conflicts')!.n).toBe(1);
    // a device that already pulled the stored version just overwrites it (normal edit, no conflict)
    const seq = res.body.serverSeq;
    const r2 = await push(a.accessToken, { deviceId: 'dev-a', cursor: seq, changes: [exercise('e1', 'A again', 160)] });
    expect(r2.body.conflicts).toEqual([]);
  });

  it('ties on updatedAt are resolved deterministically', async () => {
    const { a, push, pull } = await setup();
    await push(a.accessToken, { deviceId: 'dev-a', changes: [exercise('e1', 'Alpha', 100)] });
    const r = await push(a.accessToken, { deviceId: 'dev-b', changes: [exercise('e1', 'Zulu', 100)] });
    expect(r.body.conflicts).toHaveLength(1);
    const r2 = await push(a.accessToken, { deviceId: 'dev-a', changes: [exercise('e1', 'Alpha', 100)] });
    expect(r2.body.conflicts[0].winner).toBe('server');
    expect((await pull(a.accessToken)).body.changes[0].row.name).toBe('Zulu'); // canonical JSON "Zulu" > "Alpha"
  });

  it('propagates tombstones', async () => {
    const { a, push, pull } = await setup();
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'X', 100)] });
    const first = await pull(a.accessToken);
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'X', 200, { deletedAt: 200 })] });
    const p = await pull(a.accessToken, first.body.nextSince);
    expect(p.body.changes).toHaveLength(1);
    expect(p.body.changes[0].row).toMatchObject({ id: 'e1', deletedAt: 200 });
  });

  it('pages with the cursor', async () => {
    const { a, push, pull } = await setup();
    await push(a.accessToken, {
      deviceId: 'd',
      changes: Array.from({ length: 5 }, (_, i) => exercise(`e${i}`, `Ex ${i}`, 100 + i)),
    });
    const ids: string[] = [];
    let since = 0;
    let pages = 0;
    for (;;) {
      const p = await pull(a.accessToken, since, 2);
      pages++;
      ids.push(...p.body.changes.map((c: { row: { id: string } }) => c.row.id));
      since = p.body.nextSince;
      if (!p.body.hasMore) break;
    }
    expect(pages).toBe(3);
    expect(ids).toEqual(['e0', 'e1', 'e2', 'e3', 'e4']);
  });

  it('isolates users (NFR-21)', async () => {
    const { a, b, push, pull, ctx } = await setup();
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('shared-id', 'Secret of A', 100)] });
    expect((await pull(b.accessToken)).body.changes).toEqual([]);
    // B writing the same record id creates B's own record and does not touch A's
    const r = await push(b.accessToken, { deviceId: 'd', changes: [exercise('shared-id', 'B', 50)] });
    expect(r.body).toMatchObject({ accepted: 1, conflicts: [] });
    expect((await pull(a.accessToken)).body.changes[0].row.name).toBe('Secret of A');
    const exportB = await request(ctx.app).get('/sync/export').set('Authorization', `Bearer ${b.accessToken}`);
    expect(JSON.stringify(exportB.body)).not.toContain('Secret of A');
  });

  it('stores ciphertext only (NFR-18)', async () => {
    const { ctx, a, push } = await setup();
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'Zercher Squat Variation', 100)] });
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'Old Jefferson Curl', 50)] }); // -> conflict row
    const rec = ctx.db.get<{ payload_enc: Uint8Array; key_version: number }>('SELECT payload_enc, key_version FROM sync_records')!;
    const conf = ctx.db.get<{ losing_payload_enc: Uint8Array }>('SELECT losing_payload_enc FROM sync_conflicts')!;
    for (const blob of [rec.payload_enc, conf.losing_payload_enc]) {
      const raw = Buffer.from(blob);
      expect(raw.toString('latin1')).not.toContain('Zercher');
      expect(raw.toString('latin1')).not.toContain('Jefferson');
      expect(raw.toString('latin1')).not.toContain('muscleGroup');
    }
    expect(rec.key_version).toBe(1);
    const dump = JSON.stringify(ctx.db.all('SELECT table_name, record_id, updated_at, deleted_at, device_id FROM sync_records'));
    expect(dump).not.toContain('Zercher');
  });

  it('cannot decrypt with a wrong key', async () => {
    const { ctx, a, push } = await setup();
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'X', 100)] });
    const rec = ctx.db.get<{ payload_enc: Uint8Array }>('SELECT payload_enc FROM sync_records')!;
    const good = new DataCipher(ctx.config.dataEncryption);
    const aad = `${a.user.id}\nexercises\ne1`;
    expect(JSON.parse(good.decrypt(rec.payload_enc, 1, aad)).name).toBe('X');
    const wrong = new DataCipher({ currentVersion: 1, keys: new Map([[1, Buffer.alloc(32, 9)]]) });
    expect(() => wrong.decrypt(rec.payload_enc, 1, aad)).toThrow(DecryptionError);
    expect(() => good.decrypt(rec.payload_enc, 1, `${a.user.id}\nexercises\nother`)).toThrow(DecryptionError); // bound to record
    // a server started with the wrong key fails instead of serving garbage
    const app2 = createApp({
      config: { ...ctx.config, dataEncryption: { currentVersion: 1, keys: new Map([[1, Buffer.alloc(32, 9)]]), isDevDefault: false } },
      db: ctx.db,
      clock: ctx.clock,
      logger: createSilentLogger(),
    });
    const res = await request(app2).get('/sync/pull').set('Authorization', `Bearer ${a.accessToken}`);
    expect(res.status).toBe(500);
  });

  it('supports key rotation via old keys', () => {
    const k1 = Buffer.alloc(32, 1).toString('base64');
    const k2 = Buffer.alloc(32, 2).toString('base64');
    const v1 = new DataCipher(loadDataEncryption({ DATA_ENCRYPTION_KEY: k1 }, true));
    const sealed = v1.encrypt('hello', 'aad');
    const cfg2 = loadDataEncryption({ DATA_ENCRYPTION_KEY: k2, DATA_ENCRYPTION_KEY_VERSION: '2', DATA_ENCRYPTION_OLD_KEYS: `1:${k1}` }, true);
    const v2 = new DataCipher(cfg2);
    expect(v2.decrypt(sealed.blob, sealed.keyVersion, 'aad')).toBe('hello');
    expect(v2.encrypt('x', 'aad').keyVersion).toBe(2);
  });

  it('production refuses to start without a valid DATA_ENCRYPTION_KEY', () => {
    const base = { APP_ENV: 'production', JWT_SECRET: 'x'.repeat(40), TRUST_PROXY_TLS: 'true' };
    expect(() => loadConfig(base)).toThrow(/DATA_ENCRYPTION_KEY/);
    expect(() => loadConfig({ ...base, DATA_ENCRYPTION_KEY: 'c2hvcnQ=' })).toThrow(/32 bytes/);
    expect(loadConfig({ APP_ENV: 'development' }).dataEncryption.isDevDefault).toBe(true);
  });

  it('validates push bodies', async () => {
    const { a, push } = await setup();
    const bad = async (body: object) => (await push(a.accessToken, body)).status;
    expect(await bad({ changes: [] })).toBe(400); // no deviceId
    expect(await bad({ deviceId: 'd', changes: [{ table: 'users', row: { id: 'x', updatedAt: 1, createdAt: 1 } }] })).toBe(400);
    expect(await bad({ deviceId: 'd', changes: [{ table: 'exercises', row: { id: 'x', createdAt: 1 } }] })).toBe(400);
    expect(await bad({ deviceId: 'd', changes: [{ table: 'exercises', row: { id: 'x', updatedAt: 1, createdAt: 1, nested: { a: 1 } } }] })).toBe(400);
    expect(await bad({ deviceId: 'd', cursor: -1, changes: [] })).toBe(400);
    const many = Array.from({ length: 501 }, (_, i) => exercise(`e${i}`, 'x', 1));
    const res = await push(a.accessToken, { deviceId: 'd', changes: many });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('batch_too_large');
  });

  it('exports the user data (NFR-24)', async () => {
    const { ctx, a, push } = await setup();
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'Mine', 100)] });
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'Stale', 50)] });
    const res = await request(ctx.app).get('/sync/export').set('Authorization', `Bearer ${a.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body.userId).toBe(a.user.id);
    expect(res.body.records.exercises).toMatchObject([{ id: 'e1', name: 'Mine' }]);
    expect(res.body.records.sets).toEqual([]);
    expect(res.body.conflicts).toMatchObject([{ recordId: 'e1', winner: 'server', losingRow: { name: 'Stale' } }]);
  });

  it('DELETE /me removes all sync data of the user only', async () => {
    const { ctx, a, b, push } = await setup();
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'A', 100)] });
    await push(a.accessToken, { deviceId: 'd', changes: [exercise('e1', 'A old', 50)] });
    await push(b.accessToken, { deviceId: 'd', changes: [exercise('e1', 'B', 100)] });
    const del = await request(ctx.app)
      .delete('/me')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .send({ password: 'correct horse' });
    expect(del.status).toBe(204);
    const count = (sql: string, id: string) => ctx.db.get<{ n: number }>(sql, id)!.n;
    expect(count('SELECT COUNT(*) AS n FROM sync_records WHERE user_id = ?', a.user.id)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM sync_conflicts WHERE user_id = ?', a.user.id)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM sync_records WHERE user_id = ?', b.user.id)).toBe(1);
  });
});


describe('sync restore detection (T-014)', () => {
  const pullAs = (ctx: Awaited<ReturnType<typeof setup>>['ctx'], token: string, query: Record<string, unknown>) =>
    request(ctx.app).get('/sync/pull').query(query).set('Authorization', `Bearer ${token}`);

  it('remembers the highest seq reported to a device and asks it to reset when it claims more', async () => {
    const { ctx, a, push } = await setup();
    const r1 = await push(a.accessToken, { deviceId: 'dev-a', cursor: 0, knownSeq: 0, changes: [exercise('e1', 'X', 10), exercise('e2', 'Y', 10)] });
    expect(r1.body).toEqual({ accepted: 2, conflicts: [], serverSeq: 2 });
    const p = await pullAs(ctx, a.accessToken, { since: 0, deviceId: 'dev-a', knownSeq: 2 });
    expect(p.body).toMatchObject({ nextSince: 2, hasMore: false });
    expect(p.body.reset).toBeUndefined();
    expect(ctx.db.get('SELECT known_seq FROM sync_devices WHERE device_id = ?', 'dev-a')).toEqual({ known_seq: 2 });

    // The device claims to have seen seq 5 (it did, before the server was restored): reset, nothing applied.
    const r2 = await push(a.accessToken, { deviceId: 'dev-a', cursor: 2, knownSeq: 5, changes: [exercise('e3', 'Z', 10)] });
    expect(r2.body).toEqual({ accepted: 0, conflicts: [], serverSeq: 2, reset: true });
    expect(ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM sync_records WHERE record_id = 'e3'")!.n).toBe(0);
    const p2 = await pullAs(ctx, a.accessToken, { since: 2, deviceId: 'dev-a', knownSeq: 5 });
    expect(p2.body).toEqual({ changes: [], nextSince: 0, hasMore: false, reset: true });

    // A device unknown to the (restored) server that has seen anything is also reset, even if the
    // global counter is already past its cursor.
    await push(a.accessToken, { deviceId: 'dev-b', cursor: 0, knownSeq: 0, changes: [exercise('e4', 'W', 10)] });
    const p3 = await pullAs(ctx, a.accessToken, { since: 1, deviceId: 'dev-c', knownSeq: 1 });
    expect(p3.body.reset).toBe(true);
    // A cursor above the global counter is a reset too.
    const p4 = await pullAs(ctx, a.accessToken, { since: 99, deviceId: 'dev-a', knownSeq: 2 });
    expect(p4.body.reset).toBe(true);
  });

  it('older clients without knownSeq keep the previous behaviour', async () => {
    const { a, push, pull } = await setup();
    await push(a.accessToken, { deviceId: 'dev-a', cursor: 0, changes: [exercise('e1', 'X', 10)] });
    const r = await push(a.accessToken, { deviceId: 'dev-a', cursor: 50, changes: [exercise('e2', 'Y', 10)] });
    expect(r.body).toEqual({ accepted: 1, conflicts: [], serverSeq: 2 });
    expect((await pull(a.accessToken, 50)).body).toEqual({ changes: [], nextSince: 50, hasMore: false });
  });

  it('validates knownSeq and deviceId', async () => {
    const { ctx, a, push } = await setup();
    expect((await push(a.accessToken, { deviceId: 'd', cursor: 0, knownSeq: -1, changes: [] })).status).toBe(400);
    expect((await pullAs(ctx, a.accessToken, { since: 0, knownSeq: 'x' })).status).toBe(400);
  });

  it('DELETE /me removes the device records', async () => {
    const { ctx, a, b, push } = await setup();
    await push(a.accessToken, { deviceId: 'dev-a', cursor: 0, knownSeq: 0, changes: [exercise('e1', 'X', 10)] });
    await push(b.accessToken, { deviceId: 'dev-b', cursor: 0, knownSeq: 0, changes: [exercise('e1', 'X', 10)] });
    const del = await request(ctx.app).delete('/me').set('Authorization', `Bearer ${a.accessToken}`).send({ password: 'correct horse' });
    expect(del.status).toBeLessThan(300);
    expect(ctx.db.all<{ device_id: string }>('SELECT device_id FROM sync_devices')).toEqual([{ device_id: 'dev-b' }]);
  });
});
