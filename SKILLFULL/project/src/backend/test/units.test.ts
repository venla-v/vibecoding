import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/passwords.js';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { UserDataRegistry } from '../src/userData.js';
import { createLogger } from '../src/logger.js';

describe('passwords', () => {
  it('hashes with a random salt and verifies', async () => {
    const params = { N: 1024, r: 8, p: 1 };
    const h1 = await hashPassword('pw-123456', params);
    const h2 = await hashPassword('pw-123456', params);
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('pw-123456', h1)).toBe(true);
    expect(await verifyPassword('pw-1234567', h1)).toBe(false);
    expect(await verifyPassword('pw-123456', 'garbage')).toBe(false);
  });
});

describe('config', () => {
  it('uses defaults in dev', () => {
    const c = loadConfig({});
    expect(c.env).toBe('development');
    expect(c.sessionInactivityMs).toBe(30 * 24 * 3600 * 1000);
    expect(c.accessTokenTtlSec).toBe(900);
  });
  it('refuses production without a JWT secret', () => {
    expect(() => loadConfig({ APP_ENV: 'production', TRUST_PROXY_TLS: 'true' })).toThrow(/JWT_SECRET/);
  });
  it('refuses production without TLS or a TLS-terminating proxy', () => {
    expect(() => loadConfig({ APP_ENV: 'production', JWT_SECRET: 'x'.repeat(40) })).toThrow(/TLS/);
  });
  it('accepts production with secret and proxy TLS', () => {
    const c = loadConfig({
      APP_ENV: 'production',
      JWT_SECRET: 'x'.repeat(40),
      TRUST_PROXY_TLS: 'true',
      DATA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    });
    expect(c.trustProxyTls).toBe(true);
    expect(c.dataEncryption.isDevDefault).toBe(false);
    expect(c.oauth.requireNonce).toBe(true);
  });
  it('rejects a short JWT secret in production', () => {
    expect(() => loadConfig({ APP_ENV: 'production', JWT_SECRET: 'short', TRUST_PROXY_TLS: 'true' })).toThrow(
      /JWT_SECRET/,
    );
  });
});

describe('user data registry', () => {
  it('runs every registered deleter in a transaction', () => {
    const db = openDatabase(':memory:');
    db.exec('CREATE TABLE extra (user_id TEXT)');
    db.run('INSERT INTO extra VALUES (?)', 'u1');
    db.run('INSERT INTO extra VALUES (?)', 'u2');
    const reg = new UserDataRegistry();
    reg.register('extra', (d, userId) => d.run('DELETE FROM extra WHERE user_id = ?', userId));
    reg.deleteAll(db, 'u1');
    expect(db.all('SELECT * FROM extra')).toEqual([{ user_id: 'u2' }]);
  });
  it('rolls back when a deleter throws', () => {
    const db = openDatabase(':memory:');
    db.exec('CREATE TABLE extra (user_id TEXT)');
    db.run('INSERT INTO extra VALUES (?)', 'u1');
    const reg = new UserDataRegistry();
    reg.register('extra', (d, userId) => d.run('DELETE FROM extra WHERE user_id = ?', userId));
    reg.register('boom', () => {
      throw new Error('boom');
    });
    expect(() => reg.deleteAll(db, 'u1')).toThrow('boom');
    expect(db.all('SELECT * FROM extra')).toHaveLength(1);
  });
});

describe('logger', () => {
  it('writes JSON lines and redacts sensitive keys', () => {
    const lines: string[] = [];
    const log = createLogger({ level: 'info', sink: (l) => lines.push(l) });
    log.info('hello', { password: 'p', token: 't', refreshToken: 'r', authorization: 'a', email: 'e@x', ok: 1 });
    log.debug('hidden');
    expect(lines).toHaveLength(1);
    const obj = JSON.parse(lines[0]!);
    expect(obj.msg).toBe('hello');
    expect(obj.level).toBe('info');
    expect(obj.ok).toBe(1);
    for (const k of ['password', 'token', 'refreshToken', 'authorization', 'email']) expect(obj[k]).toBe('[redacted]');
  });
});
