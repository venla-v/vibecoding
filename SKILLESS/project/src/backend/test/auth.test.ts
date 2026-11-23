import { describe, expect, it } from 'vitest';
import { bearer, DAY, makeTestApp, register } from './helpers.js';

describe('register / login / logout', () => {
  it('registers, normalises email and returns a working session token', async () => {
    const t = makeTestApp();
    const res = await t.api().post('/api/v1/auth/register').send({ email: '  Alice@Example.COM ', password: 'correct horse' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('alice@example.com');
    expect(res.body.user.hasPassword).toBe(true);
    expect(res.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(res.headers['cache-control']).toBe('no-store');
    const me = await t.api().get('/api/v1/me').set(bearer(res.body.token));
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(res.body.user.id);
  });

  it('stores only hashes of passwords and tokens', async () => {
    const t = makeTestApp();
    const { token } = await register(t);
    const user = t.services.db.prepare('SELECT password_hash FROM users').get() as { password_hash: string };
    expect(user.password_hash).toMatch(/^scrypt\$\d+\$8\$1\$/);
    expect(user.password_hash).not.toContain('correct horse');
    const session = t.services.db.prepare('SELECT token_hash FROM sessions').get() as { token_hash: string };
    expect(session.token_hash).not.toBe(token);
    expect(session.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects duplicate email (case-insensitive)', async () => {
    const t = makeTestApp();
    await register(t);
    const res = await t.api().post('/api/v1/auth/register').send({ email: 'ALICE@example.com', password: 'another pass' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_taken');
  });

  it('enforces the password policy and email format', async () => {
    const t = makeTestApp();
    const short = await t.api().post('/api/v1/auth/register').send({ email: 'a@b.co', password: 'short' });
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('weak_password');
    const bad = await t.api().post('/api/v1/auth/register').send({ email: 'not-an-email', password: 'long enough' });
    expect(bad.status).toBe(400);
    const missing = await t.api().post('/api/v1/auth/register').send({});
    expect(missing.status).toBe(400);
  });

  it('logs in with correct password; generic error for wrong password and unknown user', async () => {
    const t = makeTestApp();
    await register(t);
    const ok = await t.api().post('/api/v1/auth/login').send({ email: 'ALICE@example.com', password: 'correct horse' });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTruthy();
    const wrong = await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'wrong password' });
    const unknown = await t.api().post('/api/v1/auth/login').send({ email: 'bob@example.com', password: 'wrong password' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.message).toBe('Invalid email or password');
  });

  it('logout revokes only the current session', async () => {
    const t = makeTestApp();
    const a = await register(t);
    const b = await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'correct horse' });
    expect((await t.api().post('/api/v1/auth/logout').set(bearer(a.token))).status).toBe(204);
    expect((await t.api().get('/api/v1/me').set(bearer(a.token))).status).toBe(401);
    expect((await t.api().get('/api/v1/me').set(bearer(b.body.token))).status).toBe(200);
  });

  it('logout-all revokes every session of the user', async () => {
    const t = makeTestApp();
    const a = await register(t);
    const b = await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'correct horse' });
    expect((await t.api().post('/api/v1/auth/logout-all').set(bearer(b.body.token))).status).toBe(204);
    expect((await t.api().get('/api/v1/me').set(bearer(a.token))).status).toBe(401);
    expect((await t.api().get('/api/v1/me').set(bearer(b.body.token))).status).toBe(401);
  });

  it('rejects missing, malformed and unknown tokens', async () => {
    const t = makeTestApp();
    expect((await t.api().get('/api/v1/me')).status).toBe(401);
    expect((await t.api().get('/api/v1/me').set('Authorization', 'Basic abc')).status).toBe(401);
    expect((await t.api().get('/api/v1/me').set(bearer('x'.repeat(43)))).status).toBe(401);
  });
});

describe('session expiry (NFR-22)', () => {
  it('expires after the idle timeout but slides with activity', async () => {
    const t = makeTestApp({ sessionIdleTimeoutMs: 30 * DAY, sessionMaxAgeMs: 365 * DAY });
    const { token } = await register(t);
    t.advance(29 * DAY);
    expect((await t.api().get('/api/v1/me').set(bearer(token))).status).toBe(200); // slides window
    t.advance(29 * DAY);
    expect((await t.api().get('/api/v1/me').set(bearer(token))).status).toBe(200);
    t.advance(30 * DAY);
    const expired = await t.api().get('/api/v1/me').set(bearer(token));
    expect(expired.status).toBe(401);
    // Stays dead even if the clock were to move back.
    t.advance(-10 * DAY);
    expect((await t.api().get('/api/v1/me').set(bearer(token))).status).toBe(401);
  });

  it('expires at the absolute max age despite activity', async () => {
    const t = makeTestApp({ sessionIdleTimeoutMs: 30 * DAY, sessionMaxAgeMs: 60 * DAY });
    const { token } = await register(t);
    for (let i = 0; i < 3; i++) {
      t.advance(20 * DAY);
      const res = await t.api().get('/api/v1/me').set(bearer(token));
      expect(res.status).toBe(i < 2 ? 200 : 401);
    }
  });
});

describe('change password', () => {
  it('requires the current password and revokes other sessions', async () => {
    const t = makeTestApp();
    const a = await register(t);
    const b = await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'correct horse' });
    const wrong = await t.api().post('/api/v1/auth/password/change').set(bearer(a.token)).send({ currentPassword: 'nope nope', newPassword: 'new password 1' });
    expect(wrong.status).toBe(403);
    const weak = await t.api().post('/api/v1/auth/password/change').set(bearer(a.token)).send({ currentPassword: 'correct horse', newPassword: 'short' });
    expect(weak.status).toBe(400);
    const ok = await t.api().post('/api/v1/auth/password/change').set(bearer(a.token)).send({ currentPassword: 'correct horse', newPassword: 'new password 1' });
    expect(ok.status).toBe(200);
    expect(ok.body.revokedSessions).toBe(1);
    expect((await t.api().get('/api/v1/me').set(bearer(a.token))).status).toBe(200);
    expect((await t.api().get('/api/v1/me').set(bearer(b.body.token))).status).toBe(401);
    expect((await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'correct horse' })).status).toBe(401);
    expect((await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'new password 1' })).status).toBe(200);
  });

  it('requires authentication', async () => {
    const t = makeTestApp();
    expect((await t.api().post('/api/v1/auth/password/change').send({ newPassword: 'whatever123' })).status).toBe(401);
  });
});
