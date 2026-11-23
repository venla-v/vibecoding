import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { backup } from '../scripts/backup.ts';
import { buildServer } from './app.ts';
import { loadConfig } from './config.ts';
import { decrypt, deriveKey } from './crypto.ts';
import { MemoryMailer } from './mailer.ts';

const DAY = 24 * 60 * 60 * 1000;
let clock = Date.parse('2026-11-19T10:00:00Z');
let app: FastifyInstance;
let mailer: MemoryMailer;

function setup(env: Record<string, string> = {}) {
  clock = Date.parse('2026-11-19T10:00:00Z');
  mailer = new MemoryMailer();
  app = buildServer({ config: loadConfig({ NODE_ENV: 'test', ...env }), mailer, now: () => clock });
  return app;
}
afterEach(async () => { await app?.close(); });

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
async function register(email = 'a@example.com', password = 'password123') {
  const res = await app.inject({ method: 'POST', url: '/auth/register', payload: { email, password } });
  expect(res.statusCode).toBe(201);
  return res.json() as { token: string; user: { id: string; email: string } };
}
async function login(email = 'a@example.com', password = 'password123') {
  return app.inject({ method: 'POST', url: '/auth/login', payload: { email, password } });
}
async function sync(token: string, cursor: number | null, changes: unknown[] = []) {
  const res = await app.inject({ method: 'POST', url: '/sync', headers: auth(token), payload: { cursor, changes } });
  expect(res.statusCode).toBe(200);
  return res.json() as { cursor: number; changes: any[]; conflicts: any[] };
}
const count = (sql: string, ...p: string[]) => (app.db.prepare(sql).get(...p) as { n: number }).n;

describe('auth', () => {
  it('register, login, logout', async () => {
    setup();
    const r = await register('  A@Example.COM ');
    expect(r.user.email).toBe('a@example.com');
    const l = await login('a@example.com');
    expect(l.statusCode).toBe(200);
    const { token } = l.json();
    expect((await app.inject({ url: '/account', headers: auth(token) })).json().email).toBe('a@example.com');
    expect((await app.inject({ method: 'POST', url: '/auth/logout', headers: auth(token) })).statusCode).toBe(204);
    expect((await app.inject({ url: '/account', headers: auth(token) })).statusCode).toBe(401);
    // the other session (from register) still works
    expect((await app.inject({ url: '/account', headers: auth(r.token) })).statusCode).toBe(200);
  });

  it('stores only hashes of passwords and tokens', async () => {
    setup();
    const { token } = await register();
    const u = app.db.prepare('SELECT password_hash FROM users').get() as { password_hash: string };
    expect(u.password_hash).toMatch(/^scrypt\$/);
    expect(count('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?', token)).toBe(0);
  });

  it('rejects wrong password and unknown email with the same 401', async () => {
    setup();
    await register();
    const a = await login('a@example.com', 'wrongpass1');
    const b = await login('nobody@example.com', 'password123');
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(a.json()).toEqual(b.json());
  });

  it('409 on duplicate email, 400 on invalid input', async () => {
    setup();
    await register();
    expect((await app.inject({ method: 'POST', url: '/auth/register', payload: { email: 'A@example.com', password: 'password123' } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: '/auth/register', payload: { email: 'x@example.com', password: 'short' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/auth/register', payload: { email: 'not-an-email', password: 'password123' } })).statusCode).toBe(400);
  });

  it('requires a token on protected routes', async () => {
    setup();
    for (const [method, url] of [['GET', '/account'], ['GET', '/account/export'], ['DELETE', '/account'], ['POST', '/sync'], ['POST', '/auth/logout'], ['POST', '/auth/change-password']] as const) {
      expect((await app.inject({ method, url })).statusCode, url).toBe(401);
      expect((await app.inject({ method, url, headers: auth('bogus') })).statusCode, url).toBe(401);
    }
  });

  it('expires sessions after 30 idle days (sliding) and 180 days absolute', async () => {
    setup();
    const { token } = await register();
    clock += 29 * DAY;
    expect((await app.inject({ url: '/account', headers: auth(token) })).statusCode).toBe(200);
    clock += 29 * DAY; // 58 days total, but used 29 days ago -> still valid
    expect((await app.inject({ url: '/account', headers: auth(token) })).statusCode).toBe(200);
    clock += 31 * DAY;
    expect((await app.inject({ url: '/account', headers: auth(token) })).statusCode).toBe(401);

    const t2 = (await register('b@example.com')).token;
    for (let i = 0; i < 7; i++) { clock += 26 * DAY; await app.inject({ url: '/account', headers: auth(t2) }); }
    expect((await app.inject({ url: '/account', headers: auth(t2) })).statusCode).toBe(401); // 182 days old
  });

  it('rate limits login attempts per ip+email', async () => {
    setup();
    await register();
    for (let i = 0; i < 10; i++) expect((await login('a@example.com', 'wrongpass1')).statusCode).toBe(401);
    expect((await login()).statusCode).toBe(429);
    clock += 16 * 60 * 1000;
    expect((await login()).statusCode).toBe(200);
  });

  it('password reset: full flow, single-use token, all sessions revoked', async () => {
    setup();
    const { token: s1 } = await register();
    const s2 = (await login()).json().token;
    const unknown = await app.inject({ method: 'POST', url: '/auth/password-reset/request', payload: { email: 'nobody@example.com' } });
    expect(unknown.statusCode).toBe(202);
    expect(mailer.outbox).toHaveLength(0);

    const req = await app.inject({ method: 'POST', url: '/auth/password-reset/request', payload: { email: 'A@example.com' } });
    expect(req.statusCode).toBe(202);
    expect(req.json()).toEqual(unknown.json());
    expect(mailer.outbox).toHaveLength(1);
    expect(mailer.outbox[0].to).toBe('a@example.com');
    const resetToken = /\n\n(\S+)\n\n/.exec(mailer.outbox[0].body)![1];

    const confirm = (newPassword: string) => app.inject({ method: 'POST', url: '/auth/password-reset/confirm', payload: { token: resetToken, newPassword } });
    expect((await confirm('newpassword1')).statusCode).toBe(204);
    expect((await confirm('another-pass')).statusCode).toBe(400); // single use
    for (const t of [s1, s2]) expect((await app.inject({ url: '/account', headers: auth(t) })).statusCode).toBe(401);
    expect((await login()).statusCode).toBe(401);
    expect((await login('a@example.com', 'newpassword1')).statusCode).toBe(200);
  });

  it('password reset token expires after 1 hour', async () => {
    setup();
    await register();
    await app.inject({ method: 'POST', url: '/auth/password-reset/request', payload: { email: 'a@example.com' } });
    const resetToken = /\n\n(\S+)\n\n/.exec(mailer.outbox[0].body)![1];
    clock += 61 * 60 * 1000;
    const res = await app.inject({ method: 'POST', url: '/auth/password-reset/confirm', payload: { token: resetToken, newPassword: 'newpassword1' } });
    expect(res.statusCode).toBe(400);
  });

  it('change-password revokes other sessions but keeps the current one', async () => {
    setup();
    const { token: current } = await register();
    const other = (await login()).json().token;
    const bad = await app.inject({ method: 'POST', url: '/auth/change-password', headers: auth(current), payload: { currentPassword: 'nope-nope', newPassword: 'newpassword1' } });
    expect(bad.statusCode).toBe(403);
    const ok = await app.inject({ method: 'POST', url: '/auth/change-password', headers: auth(current), payload: { currentPassword: 'password123', newPassword: 'newpassword1' } });
    expect(ok.statusCode).toBe(204);
    expect((await app.inject({ url: '/account', headers: auth(current) })).statusCode).toBe(200);
    expect((await app.inject({ url: '/account', headers: auth(other) })).statusCode).toBe(401);
    expect((await login('a@example.com', 'newpassword1')).statusCode).toBe(200);
  });
});

const rec = (id: string, updatedAt: string, data: unknown, table = 'templates') => ({ table, id, updatedAt, data });

describe('sync', () => {
  it('pushes and pulls between two devices of one user', async () => {
    setup();
    const { token: d1 } = await register();
    const d2 = (await login()).json().token;
    const p1 = await sync(d1, null, [rec('t1', '2026-11-19T10:00:00.000Z', { name: 'Push day' }), rec('w1', '2026-11-19T10:00:00.000Z', { kg: 80 }, 'bodyweight')]);
    expect(p1.changes).toEqual([]); // own changes are not echoed back
    expect(p1.conflicts).toEqual([]);
    expect(p1.cursor).toBe(2);

    const p2 = await sync(d2, null);
    expect(p2.cursor).toBe(2);
    expect(p2.changes).toEqual([
      { table: 'templates', id: 't1', updatedAt: '2026-11-19T10:00:00.000Z', deleted: false, data: { name: 'Push day' } },
      { table: 'bodyweight', id: 'w1', updatedAt: '2026-11-19T10:00:00.000Z', deleted: false, data: { kg: 80 } },
    ]);

    // device 2 edits and deletes; device 1 pulls from its cursor (no conflict: d2 had seen the versions)
    const p3 = await sync(d2, p2.cursor, [rec('t1', '2026-11-19T11:00:00.000Z', { name: 'Push day v2' }), { ...rec('w1', '2026-11-19T11:00:00.000Z', null, 'bodyweight'), deleted: true }]);
    expect(p3.conflicts).toEqual([]);
    const p4 = await sync(d1, p1.cursor);
    expect(p4.cursor).toBe(4);
    expect(p4.changes.map((c) => [c.id, c.deleted, c.data])).toEqual([['t1', false, { name: 'Push day v2' }], ['w1', true, null]]);
    expect((await sync(d1, p4.cursor)).changes).toEqual([]);
  });

  it('concurrent edits: older update rejected, stored in conflicts and reported', async () => {
    setup();
    const { token: d1 } = await register();
    const d2 = (await login()).json().token;
    const base = await sync(d1, null, [rec('t1', '2026-11-19T10:00:00.000Z', { name: 'base' })]);
    const pulled = await sync(d2, null);

    // both devices edit offline; d2 edited later and syncs first
    await sync(d2, pulled.cursor, [rec('t1', '2026-11-19T12:00:00.000Z', { name: 'from d2' })]);
    const r1 = await sync(d1, base.cursor, [rec('t1', '2026-11-19T11:00:00.000Z', { name: 'from d1' })]);
    expect(r1.conflicts).toEqual([{ table: 'templates', id: 't1', kept: 'server' }]);
    expect(r1.changes).toEqual([expect.objectContaining({ id: 't1', data: { name: 'from d2' } })]);

    // the newer edit wins over an unseen server version: server copy is kept in conflicts
    const r2 = await sync(d1, r1.cursor - 1, [rec('t1', '2026-11-19T13:00:00.000Z', { name: 'd1 again' })]);
    expect(r2.conflicts).toEqual([{ table: 'templates', id: 't1', kept: 'client' }]);

    const exp = (await app.inject({ url: '/account/export', headers: auth(d1) })).json();
    expect(exp.records).toEqual([expect.objectContaining({ id: 't1', data: { name: 'd1 again' } })]);
    expect(exp.conflicts.map((c: any) => [c.data.name, c.kept])).toEqual([['from d1', 'server'], ['from d2', 'client']]);
  });

  it('a retried push of the same version is not a conflict', async () => {
    setup();
    const { token } = await register();
    const change = rec('t1', '2026-11-19T10:00:00.000Z', { name: 'x' });
    await sync(token, null, [change]);
    expect((await sync(token, null, [change])).conflicts).toEqual([]);
  });

  it('rejects unknown tables and bad dates', async () => {
    setup();
    const { token } = await register();
    for (const changes of [[rec('x', '2026-11-19T10:00:00Z', {}, 'users')], [rec('x', 'yesterday', {})]]) {
      const res = await app.inject({ method: 'POST', url: '/sync', headers: auth(token), payload: { cursor: null, changes } });
      expect(res.statusCode).toBe(400);
    }
  });

  it('isolates users: same record id in two accounts', async () => {
    setup();
    const { token: a } = await register('a@example.com');
    const { token: b } = await register('b@example.com');
    await sync(a, null, [rec('same', '2026-11-19T10:00:00.000Z', { owner: 'A' })]);
    const rb = await sync(b, null, [rec('same', '2026-11-19T09:00:00.000Z', { owner: 'B' })]);
    expect(rb.conflicts).toEqual([]); // B's older timestamp does not collide with A's record
    expect(rb.changes).toEqual([]);
    expect((await sync(a, null)).changes.map((c) => c.data)).toEqual([{ owner: 'A' }]);
    expect((await sync(b, null)).changes.map((c) => c.data)).toEqual([{ owner: 'B' }]);
    const ea = (await app.inject({ url: '/account/export', headers: auth(a) })).json();
    expect(ea.records.map((r: any) => r.data)).toEqual([{ owner: 'A' }]);
  });

  it('stores record data encrypted at rest', async () => {
    setup();
    const { token, user } = await register();
    await sync(token, null, [rec('t1', '2026-11-19T10:00:00.000Z', { name: 'Bench Press secret' })]);
    const row = app.db.prepare('SELECT data FROM records').get() as { data: Uint8Array };
    expect(Buffer.from(row.data).toString('latin1')).not.toContain('Bench Press');
    expect(decrypt(app.dataKey, row.data, `${user.id}/templates/t1`)).toContain('Bench Press secret');
  });
});

describe('account', () => {
  it('GET /account/export returns the user and decrypted records', async () => {
    setup();
    const { token, user } = await register();
    await sync(token, null, [rec('s1', '2026-11-19T10:00:00.000Z', { sets: 3 }, 'sessions')]);
    const exp = (await app.inject({ url: '/account/export', headers: auth(token) })).json();
    expect(exp.user).toMatchObject({ id: user.id, email: 'a@example.com' });
    expect(exp.records).toEqual([{ table: 'sessions', id: 's1', updatedAt: '2026-11-19T10:00:00.000Z', deleted: false, data: { sets: 3 } }]);
  });

  it('DELETE /account removes the user and everything belonging to them', async () => {
    setup();
    const { token: d1, user } = await register();
    const { token: other } = await register('b@example.com');
    const d2 = (await login()).json().token;
    await sync(d1, null, [rec('t1', '2026-11-19T12:00:00.000Z', { v: 1 })]);
    await sync(d2, 0, [rec('t1', '2026-11-19T11:00:00.000Z', { v: 2 })]); // creates a conflict row
    await sync(other, null, [rec('t1', '2026-11-19T12:00:00.000Z', { v: 'b' })]);
    await app.inject({ method: 'POST', url: '/auth/password-reset/request', payload: { email: 'a@example.com' } });

    expect((await app.inject({ method: 'DELETE', url: '/account', headers: auth(d1), payload: { password: 'wrong-pass' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: '/account', headers: auth(d1), payload: { password: 'password123' } })).statusCode).toBe(204);

    for (const t of ['sessions', 'reset_tokens', 'records', 'conflicts']) {
      expect(count(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, user.id), t).toBe(0);
    }
    expect(count('SELECT COUNT(*) AS n FROM users WHERE id = ?', user.id)).toBe(0);
    expect((await app.inject({ url: '/account', headers: auth(d2) })).statusCode).toBe(401);
    expect((await login()).statusCode).toBe(401);
    expect((await sync(other, null)).changes).toHaveLength(1); // other user untouched
  });
});

describe('http hardening', () => {
  it('sets security headers and CORS for the app origin only', async () => {
    setup({ APP_ORIGIN: 'https://app.example.com' });
    const ok = await app.inject({ url: '/health', headers: { origin: 'https://app.example.com' } });
    expect(ok.headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['x-frame-options']).toBe('DENY');
    const evil = await app.inject({ url: '/health', headers: { origin: 'https://evil.example.com' } });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const pre = await app.inject({ method: 'OPTIONS', url: '/sync', headers: { origin: 'https://app.example.com', 'access-control-request-method': 'POST' } });
    expect(pre.statusCode).toBe(204);
    expect(pre.headers['access-control-allow-headers']).toContain('authorization');
  });

  it('rejects oversized bodies', async () => {
    setup();
    const res = await app.inject({ method: 'POST', url: '/auth/login', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ email: 'x'.repeat(6 * 1024 * 1024), password: 'p' }) });
    expect(res.statusCode).toBe(413);
  });
});

describe('backup', () => {
  it('writes a consistent copy that opens and contains the (still encrypted) data', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'workout-backup-'));
    setup({ DB_PATH: join(dir, 'live.db') });
    const { token, user } = await register();
    await sync(token, null, [rec('t1', '2026-11-19T10:00:00.000Z', { name: 'Leg day' })]);

    const file = backup(join(dir, 'live.db'), join(dir, 'backups'), new Date('2026-11-19T10:00:00Z'));
    expect(file).toMatch(/workout-2026-11-19T10-00-00-000Z\.db$/);
    const copy = new DatabaseSync(file, { readOnly: true });
    try {
      expect((copy.prepare('SELECT email FROM users').get() as { email: string }).email).toBe('a@example.com');
      const row = copy.prepare('SELECT data FROM records').get() as { data: Uint8Array };
      const key = deriveKey(loadConfig({ NODE_ENV: 'test' }).dataKey);
      expect(JSON.parse(decrypt(key, row.data, `${user.id}/templates/t1`))).toEqual({ name: 'Leg day' });
    } finally {
      copy.close();
    }
  });
});
