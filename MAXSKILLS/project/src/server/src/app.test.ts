import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createRequire } from 'node:module';
import type { DatabaseSync as DB } from 'node:sqlite';
import { createApp } from './app';
import { MemoryMailer, selectMailer, ConsoleMailer, SmtpMailer } from './mailer';

let clock = new Date('2026-02-01T00:00:00Z');
// vite 5 cannot resolve the 'node:sqlite' specifier, so load it via require
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
let db: DB, mailer: MemoryMailer, app: ReturnType<typeof createApp>;
const config = { nodeEnv: 'test' as const, port: 0, dbPath: ':memory:', corsOrigins: ['*'], sessionIdleDays: 30 };
const advance = (ms: number) => { clock = new Date(clock.getTime() + ms); };
const DAY = 86400_000;

beforeEach(() => {
  clock = new Date('2026-02-01T00:00:00Z');
  db = new DatabaseSync(':memory:');
  mailer = new MemoryMailer();
  app = createApp({ db, mailer, config, now: () => clock });
});

const register = async (email = 'a@example.com', password = 'password1') => {
  const r = await request(app).post('/api/auth/register').send({ email, password });
  return r.body.token as string;
};
const login = (email: string, password: string) => request(app).post('/api/auth/login').send({ email, password });
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const rec = (id: string, updatedAt: string, extra: object = {}) => ({ id, updatedAt, ...extra });

describe('auth', () => {
  it('health', async () => { expect((await request(app).get('/api/health')).body).toEqual({ ok: true }); });
  it('register, me, login, logout', async () => {
    const r = await request(app).post('/api/auth/register').send({ email: '  A@Example.com ', password: 'password1' });
    expect(r.status).toBe(201);
    expect(r.body.user.email).toBe('a@example.com');
    const me = await request(app).get('/api/me').set(auth(r.body.token));
    expect(me.body.user.email).toBe('a@example.com');
    const l = await login('a@example.com', 'password1');
    expect(l.status).toBe(200);
    expect((await request(app).post('/api/auth/logout').set(auth(l.body.token))).status).toBe(204);
    expect((await request(app).get('/api/me').set(auth(l.body.token))).status).toBe(401);
  });
  it('duplicate email 409, bad input 400', async () => {
    await register();
    expect((await request(app).post('/api/auth/register').send({ email: 'A@example.com', password: 'password1' })).status).toBe(409);
    expect((await request(app).post('/api/auth/register').send({ email: 'nope', password: 'password1' })).body.error.code).toBe('invalid-input');
    expect((await request(app).post('/api/auth/register').send({ email: 'b@example.com', password: 'short' })).status).toBe(400);
  });
  it('wrong credentials 401 with same message', async () => {
    await register();
    const a = await login('a@example.com', 'wrongwrong');
    const b = await login('zzz@example.com', 'wrongwrong');
    expect(a.status).toBe(401); expect(a.body).toEqual(b.body);
    expect(a.body.error.code).toBe('invalid-credentials');
  });
  it('401 without or with bad token', async () => {
    expect((await request(app).get('/api/me')).status).toBe(401);
    expect((await request(app).get('/api/me').set(auth('bogus'))).body.error.code).toBe('unauthorized');
    expect((await request(app).post('/api/sync').send({ changes: {} })).status).toBe(401);
  });
  it('idle session expires, use extends it', async () => {
    const t = await register();
    advance(20 * DAY);
    expect((await request(app).get('/api/me').set(auth(t))).status).toBe(200);
    advance(20 * DAY);
    expect((await request(app).get('/api/me').set(auth(t))).status).toBe(200);
    advance(31 * DAY);
    expect((await request(app).get('/api/me').set(auth(t))).status).toBe(401);
  });
  it('absolute expiry after 90 days', async () => {
    const t = await register();
    for (let i = 0; i < 4; i++) { advance(25 * DAY); await request(app).get('/api/me').set(auth(t)); }
    expect((await request(app).get('/api/me').set(auth(t))).status).toBe(401);
  });
  it('security headers, no x-powered-by', async () => {
    const r = await request(app).get('/api/health');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
  it('rate limits login', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await login('a@example.com', 'wrongwrong')).status;
    expect(last).toBe(429);
  });
});

describe('password reset', () => {
  it('full flow: single-use, revokes sessions', async () => {
    const t = await register();
    expect((await request(app).post('/api/auth/password-reset/request').send({ email: 'unknown@example.com' })).status).toBe(202);
    expect(mailer.messages).toHaveLength(0);
    expect((await request(app).post('/api/auth/password-reset/request').send({ email: 'a@example.com' })).status).toBe(202);
    expect(mailer.messages).toHaveLength(1);
    const token = /token[=: ]+(\S+)/.exec(mailer.messages[0].text)![1];
    const c = await request(app).post('/api/auth/password-reset/confirm').send({ token, newPassword: 'newpassword1' });
    expect(c.status).toBe(204);
    expect((await request(app).get('/api/me').set(auth(t))).status).toBe(401);
    expect((await login('a@example.com', 'newpassword1')).status).toBe(200);
    expect((await login('a@example.com', 'password1')).status).toBe(401);
    const again = await request(app).post('/api/auth/password-reset/confirm').send({ token, newPassword: 'another-pass1' });
    expect(again.status).toBe(400); expect(again.body.error.code).toBe('invalid-token');
  });
  it('token expires after 30 min', async () => {
    await register();
    await request(app).post('/api/auth/password-reset/request').send({ email: 'a@example.com' });
    const token = /token[=: ]+(\S+)/.exec(mailer.messages[0].text)![1];
    advance(31 * 60_000);
    expect((await request(app).post('/api/auth/password-reset/confirm').send({ token, newPassword: 'newpassword1' })).status).toBe(400);
  });
  it('change-password revokes other sessions only', async () => {
    const t1 = await register();
    const t2 = (await login('a@example.com', 'password1')).body.token;
    const r = await request(app).post('/api/auth/change-password').set(auth(t1)).send({ currentPassword: 'password1', newPassword: 'newpassword1' });
    expect(r.status).toBe(204);
    expect((await request(app).get('/api/me').set(auth(t1))).status).toBe(200);
    expect((await request(app).get('/api/me').set(auth(t2))).status).toBe(401);
    expect((await request(app).post('/api/auth/change-password').set(auth(t1)).send({ currentPassword: 'bad-password', newPassword: 'newpassword2' })).status).toBe(401);
  });
});

describe('sync', () => {
  it('push then pull on a second device with since filter', async () => {
    const t1 = await register();
    const t2 = (await login('a@example.com', 'password1')).body.token;
    const push = await request(app).post('/api/sync').set(auth(t1)).send({ changes: { exercises: [rec('e1', '2026-01-01T00:00:00.000Z', { name: 'Squat' })] } });
    expect(push.status).toBe(200);
    expect(push.body.serverTime).toBeTruthy();
    const pull = await request(app).post('/api/sync').set(auth(t2)).send({ changes: {} });
    expect(pull.body.changes.exercises).toHaveLength(1);
    advance(1000);
    const since = pull.body.cursor;
    expect((await request(app).post('/api/sync').set(auth(t2)).send({ since, changes: {} })).body.changes.exercises ?? []).toHaveLength(0);
    advance(1000);
    await request(app).post('/api/sync').set(auth(t1)).send({ changes: { sessions: [rec('s1', '2026-01-02T00:00:00.000Z', { exercises: [] })] } });
    const inc = await request(app).post('/api/sync').set(auth(t2)).send({ since, changes: {} });
    expect(inc.body.changes.sessions).toHaveLength(1);
    expect(inc.body.changes.exercises ?? []).toHaveLength(0);
  });
  it('conflict is returned and stored', async () => {
    const t = await register();
    await request(app).post('/api/sync').set(auth(t)).send({ changes: { templates: [rec('t1', '2026-01-01T00:00:00.000Z', { name: 'A', exercises: [] })] } });
    const r = await request(app).post('/api/sync').set(auth(t)).send({ changes: { templates: [rec('t1', '2026-01-02T00:00:00.000Z', { name: 'B', exercises: [] })] } });
    expect(r.body.conflicts).toHaveLength(1);
    expect(r.body.conflicts[0]).toMatchObject({ collection: 'templates', id: 't1', kept: { name: 'B' }, discarded: { name: 'A' } });
    expect(r.body.changes.templates[0].name).toBe('B');
    expect((db.prepare('select count(*) c from conflicts').get() as any).c).toBe(1);
    // identical re-push is not a conflict
    const same = await request(app).post('/api/sync').set(auth(t)).send({ changes: { templates: [rec('t1', '2026-01-02T00:00:00.000Z', { name: 'B', exercises: [] })] } });
    expect(same.body.conflicts).toHaveLength(0);
  });
  it('tombstones propagate', async () => {
    const t = await register();
    await request(app).post('/api/sync').set(auth(t)).send({ changes: { sessions: [rec('s1', '2026-01-01T00:00:00.000Z', { exercises: [] })] } });
    advance(1000);
    const since = (await request(app).post('/api/sync').set(auth(t)).send({ changes: {} })).body.cursor;
    advance(1000);
    await request(app).post('/api/sync').set(auth(t)).send({ changes: { sessions: [rec('s1', '2026-01-03T00:00:00.000Z', { deleted: true })] } });
    const r = await request(app).post('/api/sync').set(auth(t)).send({ since, changes: {} });
    expect(r.body.changes.sessions[0]).toMatchObject({ id: 's1', deleted: true });
  });
  it('validates input', async () => {
    const t = await register();
    const bad = (changes: unknown) => request(app).post('/api/sync').set(auth(t)).send({ changes });
    expect((await bad({ nope: [] })).status).toBe(400);
    expect((await bad({ exercises: [{ id: 1, updatedAt: 'x' }] })).status).toBe(400);
    expect((await bad({ exercises: [{ id: 'a', updatedAt: 'not a date' }] })).status).toBe(400);
    expect((await bad({ exercises: 'x' })).status).toBe(400);
    expect((await request(app).post('/api/sync').set(auth(t)).send({ since: 'zzz', changes: {} })).status).toBe(400);
    const many = Array.from({ length: 5001 }, (_, i) => rec('r' + i, '2026-01-01T00:00:00.000Z'));
    expect((await bad({ exercises: many })).status).toBe(400);
  });
  it('isolates users, even with identical record ids', async () => {
    const a = await register('a@example.com'), b = await register('b@example.com');
    await request(app).post('/api/sync').set(auth(a)).send({ changes: { exercises: [rec('same', '2026-01-01T00:00:00.000Z', { name: 'A-secret' })] } });
    const pullB = await request(app).post('/api/sync').set(auth(b)).send({ changes: {} });
    expect(JSON.stringify(pullB.body)).not.toContain('A-secret');
    const w = await request(app).post('/api/sync').set(auth(b)).send({ changes: { exercises: [rec('same', '2026-01-20T00:00:00.000Z', { name: 'B-overwrite' })] } });
    expect(w.body.conflicts).toHaveLength(0);
    const pullA = await request(app).post('/api/sync').set(auth(a)).send({ changes: {} });
    expect(pullA.body.changes.exercises[0].name).toBe('A-secret');
  });
});

describe('export and deletion', () => {
  it('exports json (non-deleted) and csv', async () => {
    const t = await register();
    const session = { id: 's1', updatedAt: '2026-01-01T00:00:00.000Z', startedAt: '2026-01-01T10:00:00.000Z', status: 'finished', exercises: [{ id: 'x', exerciseId: 'e1', exerciseName: 'Squat', sets: [{ id: 'st', reps: 5, weightKg: 100, completed: true }] }] };
    await request(app).post('/api/sync').set(auth(t)).send({ changes: { sessions: [session, rec('s2', '2026-01-01T00:00:00.000Z', { deleted: true })] } });
    const j = await request(app).get('/api/export?format=json').set(auth(t));
    expect(j.body.user.email).toBe('a@example.com');
    expect(j.body.data.sessions).toHaveLength(1);
    const c = await request(app).get('/api/export?format=csv').set(auth(t));
    expect(c.headers['content-type']).toMatch(/text\/csv/);
    expect(c.text).toContain('Squat');
    expect((await request(app).get('/api/export?format=xml').set(auth(t))).status).toBe(400);
  });
  it('json export includes the user\'s own conflict log', async () => {
    const t = await register(), o = await register('b@example.com');
    for (const tok of [t, o]) {
      await request(app).post('/api/sync').set(auth(tok)).send({ changes: { templates: [rec('t1', '2026-01-01T00:00:00.000Z', { name: 'A', exercises: [] })] } });
      await request(app).post('/api/sync').set(auth(tok)).send({ changes: { templates: [rec('t1', '2026-01-02T00:00:00.000Z', { name: 'B', exercises: [] })] } });
    }
    const j = await request(app).get('/api/export?format=json').set(auth(t));
    expect(j.body.conflicts).toHaveLength(1);
    expect(j.body.conflicts[0]).toMatchObject({ collection: 'templates', id: 't1', kept: { name: 'B' }, discarded: { name: 'A' } });
    expect(typeof j.body.conflicts[0].at).toBe('string');
  });
  it('deletes account and all data', async () => {
    const t = await register();
    await request(app).post('/api/sync').set(auth(t)).send({ changes: { exercises: [rec('e1', '2026-01-01T00:00:00.000Z', { name: 'X' })] } });
    await request(app).post('/api/sync').set(auth(t)).send({ changes: { exercises: [rec('e1', '2026-01-02T00:00:00.000Z', { name: 'Y' })] } });
    await request(app).post('/api/auth/password-reset/request').send({ email: 'a@example.com' });
    expect((await request(app).delete('/api/account').set(auth(t)).send({ password: 'wrongwrong' })).status).toBe(401);
    expect((await request(app).delete('/api/account').set(auth(t)).send({ password: 'password1' })).status).toBe(204);
    for (const tbl of ['users', 'records', 'conflicts', 'sessions', 'reset_tokens'])
      expect((db.prepare(`select count(*) c from ${tbl}`).get() as any).c, tbl).toBe(0);
    expect((await login('a@example.com', 'password1')).status).toBe(401);
  });
});

describe('sync cursor', () => {
  const push = (t: string, changes: object) => request(app).post('/api/sync').set(auth(t)).send({ changes });
  it('does not lose a change written in the same millisecond as a handed-out cursor', async () => {
    const t1 = await register(), t2 = (await login('a@example.com', 'password1')).body.token;
    await push(t1, { exercises: [rec('e1', '2026-01-01T00:00:00.000Z', { name: 'A' })] });
    const c1 = (await request(app).post('/api/sync').set(auth(t2)).send({ changes: {} })).body.cursor;
    await push(t1, { exercises: [rec('e2', '2026-01-01T00:00:00.000Z', { name: 'B' })] }); // clock frozen
    const r = await request(app).post('/api/sync').set(auth(t2)).send({ since: c1, changes: {} });
    expect(r.body.changes.exercises.map((x: any) => x.id)).toEqual(['e2']);
  });
  it('does not lose a change when the server clock steps backwards', async () => {
    const t1 = await register(), t2 = (await login('a@example.com', 'password1')).body.token;
    await push(t1, { exercises: [rec('e1', '2026-01-01T00:00:00.000Z', { name: 'A' })] });
    const c1 = (await request(app).post('/api/sync').set(auth(t2)).send({ changes: {} })).body.cursor;
    advance(-DAY);
    await push(t1, { exercises: [rec('e2', '2026-01-01T00:00:00.000Z', { name: 'B' })] });
    const r = await request(app).post('/api/sync').set(auth(t2)).send({ since: c1, changes: {} });
    expect(r.body.changes.exercises.map((x: any) => x.id)).toEqual(['e2']);
    const none = await request(app).post('/api/sync').set(auth(t2)).send({ since: r.body.cursor, changes: {} });
    expect(none.body.changes.exercises ?? []).toHaveLength(0);
  });
});

describe('sync content validation', () => {
  const push = (t: string, changes: object) => request(app).post('/api/sync').set(auth(t)).send({ changes });
  const U = '2026-01-01T00:00:00.000Z';
  it('rejects malformed content per collection', async () => {
    const t = await register();
    const set = { id: 'x', reps: 5, weightKg: 100, completed: true };
    const ex = (sets: unknown) => ({ exercises: [{ exerciseId: 'e', exerciseName: 'n', sets }] });
    const cases: Array<Record<string, unknown[]>> = [
      { sessions: [rec('s', U, { exercises: 'no' })] },
      { sessions: [rec('s', U, ex([{ ...set, reps: '5' }]))] },
      { sessions: [rec('s', U, ex([{ ...set, completed: 1 }]))] },
      { sessions: [rec('s', U, ex('x'))] },
      { sessions: [rec('s', U, { exercises: [{ exerciseId: 1, exerciseName: 'n', sets: [] }] })] },
      { templates: [rec('t', U, { name: 1, exercises: [] })] },
      { templates: [rec('t', U, { name: 'n' })] },
      { exercises: [rec('e', U, {})] },
      { bodyweights: [rec('b', U, { date: '2026-01-01', weightKg: '80' })] },
      { settings: [rec('u', U, { unit: 'stone' })] },
      { exercises: [rec('e', U, { name: 'n', deleted: 'yes' })] },
    ];
    for (const c of cases) expect((await push(t, c)).status, JSON.stringify(c)).toBe(400);
  });
  it('accepts valid content and tombstones without content fields', async () => {
    const t = await register();
    const ok = await push(t, {
      sessions: [rec('s', U, { exercises: [{ exerciseId: 'e', exerciseName: 'n', sets: [{ id: 'x', reps: 5, weightKg: 100, completed: true }] }] }), rec('s2', U, { deleted: true })],
      bodyweights: [rec('b', U, { date: '2026-01-01', weightKg: 80 })], settings: [rec('u', U, { unit: 'lb' })],
    });
    expect(ok.status).toBe(200);
  });
  it('rejects updatedAt more than 24h in the future', async () => {
    const t = await register();
    expect((await push(t, { exercises: [rec('e', '2026-02-03T00:00:00.000Z', { name: 'n' })] })).status).toBe(400);
    expect((await push(t, { exercises: [rec('e', '2026-02-01T23:00:00.000Z', { name: 'n' })] })).status).toBe(200);
  });
});

describe('hardening', () => {
  it('rate limits per IP across different emails', async () => {
    let last = 0;
    for (let i = 0; i < 32; i++) last = (await login(`u${i}@example.com`, 'wrongwrong')).status;
    expect(last).toBe(429);
  });
  it('rate limits register', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await request(app).post('/api/auth/register').send({ email: 'a@example.com', password: 'password1' })).status;
    expect(last).toBe(429);
  });
  it('limiter ignores huge emails without growing keys unboundedly', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: 'x'.repeat(100000) + '@e.com', password: 'wrongwrong' });
    expect(r.status).toBe(401);
  });
  it('production requires SMTP_URL and MAIL_FROM, never falls back to ConsoleMailer; dev uses ConsoleMailer', () => {
    expect(() => selectMailer({ ...config, nodeEnv: 'production' }, {})).toThrow(/SMTP_URL/);
    expect(() => selectMailer({ ...config, nodeEnv: 'production' }, { SMTP_URL: 'smtps://u:p@mail.example.com:465' })).toThrow(/MAIL_FROM/);
    expect(selectMailer({ ...config, nodeEnv: 'production' }, { SMTP_URL: 'smtps://u:p@mail.example.com:465', MAIL_FROM: 'Gym <no-reply@example.com>' })).toBeInstanceOf(SmtpMailer);
    expect(selectMailer({ ...config, nodeEnv: 'development' }, {})).toBeInstanceOf(ConsoleMailer);
  });
  it('SmtpMailer sends from MAIL_FROM through its transport', async () => {
    const m = new SmtpMailer({ jsonTransport: true }, 'Gym <no-reply@example.com>');
    const info = await m.send({ to: 'a@example.com', subject: 'Hi', text: 'Body' }) as unknown as { message: string };
    const msg = JSON.parse(info.message);
    expect(msg.from).toEqual({ address: 'no-reply@example.com', name: 'Gym' });
    expect(msg.to).toEqual([{ address: 'a@example.com', name: '' }]);
    expect(msg.subject).toBe('Hi');
  });
  it('password-reset/request does not wait for the mail and survives a failing mailer without logging the email', async () => {
    await register();
    let release!: () => void;
    const slow = { send: () => new Promise<void>((r) => { release = r; }) };
    const app2 = createApp({ db, mailer: slow, config, now: () => clock });
    const r = await request(app2).post('/api/auth/password-reset/request').send({ email: 'a@example.com' });
    expect(r.status).toBe(202); // responded while the send is still pending
    release();
    const logs: string[] = [];
    const orig = console.error;
    console.error = (...a: unknown[]) => { logs.push(a.join(' ')); };
    try {
      const failing = { send: async () => { throw new Error('smtp down for a@example.com'); } };
      const app3 = createApp({ db, mailer: failing, config, now: () => clock });
      expect((await request(app3).post('/api/auth/password-reset/request').send({ email: 'a@example.com' })).status).toBe(202);
      await new Promise((r) => setTimeout(r, 10));
    } finally { console.error = orig; }
    expect(logs.join('\n')).toMatch(/mail-failed/);
    expect(logs.join('\n')).not.toMatch(/a@example\.com/);
  });
  it('change-password deletes outstanding reset tokens', async () => {
    const t = await register();
    await request(app).post('/api/auth/password-reset/request').send({ email: 'a@example.com' });
    await request(app).post('/api/auth/change-password').set(auth(t)).send({ currentPassword: 'password1', newPassword: 'newpassword1' });
    expect((db.prepare('select count(*) c from reset_tokens').get() as any).c).toBe(0);
  });
  it('no-store on auth/sync/export; csv is an attachment', async () => {
    const t = await register();
    expect((await request(app).get('/api/me').set(auth(t))).headers['cache-control']).toBe('no-store');
    expect((await request(app).post('/api/sync').set(auth(t)).send({ changes: {} })).headers['cache-control']).toBe('no-store');
    const c = await request(app).get('/api/export?format=csv').set(auth(t));
    expect(c.headers['cache-control']).toBe('no-store');
    expect(c.headers['content-disposition']).toMatch(/attachment; filename=.*\.csv/);
  });
});
