import { describe, expect, it } from 'vitest';
import { bearer, HOUR, makeTestApp, register, type TestApp } from './helpers.js';

async function forgot(t: TestApp, email: string) {
  const res = await t.api().post('/api/v1/auth/password/forgot').send({ email });
  await new Promise((r) => setImmediate(r)); // mail is sent asynchronously
  return res;
}

const lastToken = (t: TestApp) => t.mailer.outbox.at(-1)?.data?.token as string;

describe('password reset (FR-32)', () => {
  it('answers identically for known and unknown emails (no enumeration)', async () => {
    const t = makeTestApp();
    await register(t);
    const known = await forgot(t, 'alice@example.com');
    const unknown = await forgot(t, 'nobody@example.com');
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
    expect(t.mailer.outbox).toHaveLength(1);
    expect(t.mailer.outbox[0]!.to).toBe('alice@example.com');
    expect(t.mailer.outbox[0]!.text).toContain(encodeURIComponent(lastToken(t)));
  });

  it('stores the reset token hashed only', async () => {
    const t = makeTestApp();
    await register(t);
    await forgot(t, 'alice@example.com');
    const row = t.services.db.prepare('SELECT token_hash FROM password_reset_tokens').get() as { token_hash: string };
    expect(row.token_hash).not.toBe(lastToken(t));
  });

  it('resets the password, is single-use, and revokes all sessions', async () => {
    const t = makeTestApp();
    const { token: session } = await register(t);
    await forgot(t, 'alice@example.com');
    const resetToken = lastToken(t);
    const res = await t.api().post('/api/v1/auth/password/reset').send({ token: resetToken, newPassword: 'brand new pass' });
    expect(res.status).toBe(204);
    expect((await t.api().get('/api/v1/me').set(bearer(session))).status).toBe(401);
    expect((await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'brand new pass' })).status).toBe(200);
    expect((await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'correct horse' })).status).toBe(401);
    const again = await t.api().post('/api/v1/auth/password/reset').send({ token: resetToken, newPassword: 'another pass 2' });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('invalid_token');
  });

  it('using one token invalidates other outstanding tokens', async () => {
    const t = makeTestApp();
    await register(t);
    await forgot(t, 'alice@example.com');
    const first = lastToken(t);
    await forgot(t, 'alice@example.com');
    const second = lastToken(t);
    expect((await t.api().post('/api/v1/auth/password/reset').send({ token: second, newPassword: 'brand new pass' })).status).toBe(204);
    expect((await t.api().post('/api/v1/auth/password/reset').send({ token: first, newPassword: 'brand new pass' })).status).toBe(400);
  });

  it('rejects expired tokens (1 hour)', async () => {
    const t = makeTestApp();
    await register(t);
    await forgot(t, 'alice@example.com');
    t.advance(HOUR + 1);
    const res = await t.api().post('/api/v1/auth/password/reset').send({ token: lastToken(t), newPassword: 'brand new pass' });
    expect(res.status).toBe(400);
  });

  it('rejects unknown tokens and weak new passwords', async () => {
    const t = makeTestApp();
    await register(t);
    await forgot(t, 'alice@example.com');
    expect((await t.api().post('/api/v1/auth/password/reset').send({ token: 'garbage', newPassword: 'brand new pass' })).status).toBe(400);
    const weak = await t.api().post('/api/v1/auth/password/reset').send({ token: lastToken(t), newPassword: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('weak_password');
  });
});
