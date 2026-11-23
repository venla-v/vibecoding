import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config.js';
import { migrate, openDatabase } from '../src/db/database.js';
import { migrations } from '../src/db/migrations.js';
import { makeTestApp, register } from './helpers.js';

describe('health, errors and headers', () => {
  it('GET /health', async () => {
    const t = makeTestApp();
    const res = await t.api().get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', env: 'test' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('returns structured JSON errors for 404, malformed JSON and oversized bodies', async () => {
    const t = makeTestApp({ jsonBodyLimit: '1kb' });
    const nf = await t.api().get('/api/v1/nope');
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe('not_found');
    const bad = await t.api().post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('bad_request');
    const big = await t.api().post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'x'.repeat(5000) });
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('payload_too_large');
  });

  it('never logs passwords, tokens or email addresses (NFR-35, NFR-26)', async () => {
    const t = makeTestApp();
    const { token } = await register(t, 'secret.person@example.com', 'my secret password');
    await t.api().post('/api/v1/auth/password/forgot').send({ email: 'secret.person@example.com' });
    await t.api().get('/api/v1/me').set('Authorization', `Bearer ${token}`);
    const dump = JSON.stringify(t.logs);
    expect(t.logs.some((l) => l.msg === 'request' && l.path === '/api/v1/me')).toBe(true);
    expect(dump).not.toContain('my secret password');
    expect(dump).not.toContain('secret.person');
    expect(dump).not.toContain(token);
  });
});

describe('rate limiting on auth endpoints', () => {
  it('returns 429 after the limit within the window, and resets afterwards', async () => {
    const t = makeTestApp({ authRateLimit: { max: 3, windowMs: 60_000 } });
    const attempt = () => t.api().post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'whatever1' });
    for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('rate_limited');
    expect(limited.headers['retry-after']).toBeTruthy();
    // Separate bucket per endpoint.
    expect((await t.api().post('/api/v1/auth/password/forgot').send({ email: 'a@b.co' })).status).toBe(202);
    t.advance(60_001);
    expect((await attempt()).status).toBe(401);
  });
});

describe('production HTTPS enforcement (NFR-17)', () => {
  // Same settings production gets from loadConfig (requireHttps + trust proxy); env stays 'test' so the fake verifier is allowed.
  const prod = () => makeTestApp({ requireHttps: true, trustProxy: 1 });

  it('rejects requests not forwarded as https', async () => {
    const t = prod();
    const res = await t.api().post('/api/v1/auth/login').send({ email: 'a@b.co', password: 'whatever1' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('https_required');
    const spoofHttp = await t.api().get('/api/v1/me').set('X-Forwarded-Proto', 'http');
    expect(spoofHttp.status).toBe(403);
  });

  it('accepts https-forwarded requests and sends HSTS', async () => {
    const t = prod();
    const res = await t.api().post('/api/v1/auth/login').set('X-Forwarded-Proto', 'https').send({ email: 'a@b.co', password: 'whatever1' });
    expect(res.status).toBe(401);
    expect(res.headers['strict-transport-security']).toMatch(/max-age=31536000/);
  });

  it('keeps the health check reachable for internal probes', async () => {
    expect((await prod().api().get('/api/v1/health')).status).toBe(200);
  });

  it('development does not send HSTS', async () => {
    const res = await makeTestApp().api().get('/api/v1/health');
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });
});

describe('configuration per environment (TR-12)', () => {
  it('test env uses an in-memory DB and silent logs', () => {
    const c = loadConfig({ NODE_ENV: 'test', DATABASE_PATH: '/tmp/should-not-be-used' });
    expect(c.databasePath).toBe(':memory:');
    expect(c.logLevel).toBe('silent');
  });

  it('production requires an encryption key, rejects wildcard CORS and enforces HTTPS', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(ConfigError);
    const key = Buffer.alloc(32, 7).toString('base64');
    expect(() => loadConfig({ NODE_ENV: 'production', DATA_ENCRYPTION_KEY: key, CORS_ORIGINS: '*' })).toThrow(ConfigError);
    const c = loadConfig({ NODE_ENV: 'production', DATA_ENCRYPTION_KEY: key, DATABASE_PATH: '/data/db.sqlite' });
    expect(c.requireHttps).toBe(true);
    expect(c.trustProxy).toBe(1);
    expect(c.corsOrigins).toEqual([]);
    expect(c.dataEncryptionKey.length).toBe(32);
    expect(c.scrypt.N).toBe(2 ** 15);
  });

  it('rejects unknown environments and bad numbers', () => {
    expect(() => loadConfig({ NODE_ENV: 'staging' })).toThrow(ConfigError);
    expect(() => loadConfig({ NODE_ENV: 'test', PORT: 'abc' })).toThrow(ConfigError);
  });
});

describe('database', () => {
  it('enables foreign keys and records migrations idempotently', () => {
    const db = openDatabase(':memory:');
    expect((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(1);
    const versions = db.prepare('SELECT version FROM schema_migrations').all();
    expect(versions).toEqual(migrations.map((m) => ({ version: m.version })));
    migrate(db, migrations); // re-running is a no-op
    expect(db.prepare('SELECT version FROM schema_migrations').all()).toEqual(versions);
  });

  it('every user-data table cascades on user deletion (FR-35, TR-9)', () => {
    const db = openDatabase(':memory:');
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);
    for (const table of tables) {
      const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
      if (!cols.includes('user_id')) continue;
      const fks = db.prepare(`PRAGMA foreign_key_list(${table})`).all() as { table: string; from: string; on_delete: string }[];
      expect(fks.find((f) => f.from === 'user_id'), table).toMatchObject({ table: 'users', on_delete: 'CASCADE' });
    }
  });

  it('config: key id and previous keys for rotation', () => {
    const k = Buffer.alloc(32, 1).toString('base64');
    const c = loadConfig({ NODE_ENV: 'test', DATA_ENCRYPTION_KEY_ID: 'k2', DATA_ENCRYPTION_PREVIOUS_KEYS: `k1:${k}` });
    expect(c.dataEncryptionKeyId).toBe('k2');
    expect(c.previousDataEncryptionKeys.k1?.length).toBe(32);
    expect(() => loadConfig({ NODE_ENV: 'test', DATA_ENCRYPTION_PREVIOUS_KEYS: 'nokey' })).toThrow(ConfigError);
    expect(() => loadConfig({ NODE_ENV: 'test', DATA_ENCRYPTION_KEY_ID: 'bad:id' })).toThrow(ConfigError);
  });
});

describe('production safety guards', () => {
  it('refuses the fake social verifier in production', () => {
    expect(() => makeTestApp({ env: 'production' })).toThrow(/FakeSocialTokenVerifier/);
  });
});
