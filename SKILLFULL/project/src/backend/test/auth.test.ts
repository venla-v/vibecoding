import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { makeTestContext, register, login, type TestContext } from './helpers.js';
import { createHash } from 'node:crypto';
import { loadConfig } from '../src/config.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

let ctx: TestContext;
beforeEach(async () => {
  ctx = await makeTestContext();
});

describe('health', () => {
  it('GET /health returns 200', async () => {
    const res = await request(ctx.app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('register / login', () => {
  it('registers a user and returns tokens', async () => {
    const res = await request(ctx.app).post('/auth/register').send({ email: 'A@Example.com', password: 'longenough' });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(res.body.expiresIn).toBe(15 * 60);
    expect(res.body.user.email).toBe('a@example.com');
  });

  it('rejects invalid email and short password', async () => {
    const bad = await request(ctx.app).post('/auth/register').send({ email: 'nope', password: 'longenough' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('validation_error');
    const short = await request(ctx.app).post('/auth/register').send({ email: 'a@b.co', password: 'short' });
    expect(short.status).toBe(400);
  });

  it('rejects duplicate email (case-insensitive)', async () => {
    await register(ctx.app, 'dup@example.com');
    const res = await request(ctx.app).post('/auth/register').send({ email: 'DUP@example.com', password: 'longenough' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_taken');
  });

  it('logs in with correct password and rejects a wrong one / unknown user identically', async () => {
    await register(ctx.app, 'u@example.com');
    const ok = await login(ctx.app, 'u@example.com');
    expect(ok.status).toBe(200);
    expect(ok.body.accessToken).toEqual(expect.any(String));
    const wrong = await login(ctx.app, 'u@example.com', 'wrong password');
    expect(wrong.status).toBe(401);
    const unknown = await login(ctx.app, 'nobody@example.com', 'wrong password');
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('stores passwords hashed, never in plain text', async () => {
    await register(ctx.app, 'h@example.com', 'my secret pw');
    const row = ctx.db.get<{ password_hash: string }>('SELECT password_hash FROM users WHERE email = ?', 'h@example.com');
    expect(row?.password_hash).toBeTruthy();
    expect(row!.password_hash).not.toContain('my secret pw');
    expect(row!.password_hash.startsWith('scrypt$')).toBe(true);
  });
});

describe('authorisation', () => {
  it('returns 401 without a token or with a bad token', async () => {
    expect((await request(ctx.app).get('/me')).status).toBe(401);
    expect((await request(ctx.app).get('/me').set('Authorization', 'Bearer garbage')).status).toBe(401);
    const res = await request(ctx.app).get('/me').set('Authorization', 'Basic abc');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthorized');
  });

  it('rejects an expired access token', async () => {
    const t = await register(ctx.app, 'e@example.com');
    ctx.clock.advance(16 * MIN);
    expect((await request(ctx.app).get('/me').set('Authorization', `Bearer ${t.accessToken}`)).status).toBe(401);
  });

  it('each user only sees their own data', async () => {
    const a = await register(ctx.app, 'a@example.com');
    const b = await register(ctx.app, 'b@example.com');
    const meA = await request(ctx.app).get('/me').set('Authorization', `Bearer ${a.accessToken}`);
    const meB = await request(ctx.app).get('/me').set('Authorization', `Bearer ${b.accessToken}`);
    expect(meA.body.user).toMatchObject({ id: a.user.id, email: 'a@example.com' });
    expect(meB.body.user).toMatchObject({ id: b.user.id, email: 'b@example.com' });
    expect(meA.body.user.id).not.toBe(meB.body.user.id);
    expect(JSON.stringify(meA.body)).not.toContain('b@example.com');
  });

  it('unknown routes return consistent error JSON', async () => {
    const res = await request(ctx.app).get('/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('malformed JSON returns 400 error JSON', async () => {
    const res = await request(ctx.app).post('/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });
});

describe('refresh / logout / inactivity', () => {
  it('rotates the refresh token and rejects the old one', async () => {
    const t = await register(ctx.app, 'r@example.com');
    const r1 = await request(ctx.app).post('/auth/refresh').send({ refreshToken: t.refreshToken });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(t.refreshToken);
    const meRes = await request(ctx.app).get('/me').set('Authorization', `Bearer ${r1.body.accessToken}`);
    expect(meRes.status).toBe(200);
    const old = await request(ctx.app).post('/auth/refresh').send({ refreshToken: t.refreshToken });
    expect(old.status).toBe(401);
  });

  it('reuse of an old refresh token revokes the whole session (theft detection)', async () => {
    const t = await register(ctx.app, 'reuse@example.com');
    const r1 = await request(ctx.app).post('/auth/refresh').send({ refreshToken: t.refreshToken });
    await request(ctx.app).post('/auth/refresh').send({ refreshToken: t.refreshToken });
    const r2 = await request(ctx.app).post('/auth/refresh').send({ refreshToken: r1.body.refreshToken });
    expect(r2.status).toBe(401);
  });

  it('logout revokes the session (access and refresh)', async () => {
    const t = await register(ctx.app, 'l@example.com');
    const out = await request(ctx.app).post('/auth/logout').set('Authorization', `Bearer ${t.accessToken}`);
    expect(out.status).toBe(204);
    expect((await request(ctx.app).get('/me').set('Authorization', `Bearer ${t.accessToken}`)).status).toBe(401);
    expect((await request(ctx.app).post('/auth/refresh').send({ refreshToken: t.refreshToken })).status).toBe(401);
  });

  it('logout also works with only the refresh token', async () => {
    const t = await register(ctx.app, 'l2@example.com');
    const out = await request(ctx.app).post('/auth/logout').send({ refreshToken: t.refreshToken });
    expect(out.status).toBe(204);
    expect((await request(ctx.app).post('/auth/refresh').send({ refreshToken: t.refreshToken })).status).toBe(401);
  });

  it('session expires after inactivity but activity keeps it alive', async () => {
    const t = await register(ctx.app, 'i@example.com');
    ctx.clock.advance(20 * DAY);
    const r1 = await request(ctx.app).post('/auth/refresh').send({ refreshToken: t.refreshToken });
    expect(r1.status).toBe(200);
    ctx.clock.advance(20 * DAY); // 40 days since start, 20 since last use
    const r2 = await request(ctx.app).post('/auth/refresh').send({ refreshToken: r1.body.refreshToken });
    expect(r2.status).toBe(200);
    ctx.clock.advance(31 * DAY);
    const r3 = await request(ctx.app).post('/auth/refresh').send({ refreshToken: r2.body.refreshToken });
    expect(r3.status).toBe(401);
    expect(r3.body.error.code).toBe('session_expired');
  });
});

describe('password change', () => {
  it('changes the password and revokes other sessions but keeps the current one', async () => {
    const s1 = await register(ctx.app, 'pc@example.com', 'old password');
    const s2 = (await login(ctx.app, 'pc@example.com', 'old password')).body;
    const wrong = await request(ctx.app)
      .post('/auth/password/change')
      .set('Authorization', `Bearer ${s1.accessToken}`)
      .send({ currentPassword: 'not it', newPassword: 'new password' });
    expect(wrong.status).toBe(401);
    const res = await request(ctx.app)
      .post('/auth/password/change')
      .set('Authorization', `Bearer ${s1.accessToken}`)
      .send({ currentPassword: 'old password', newPassword: 'new password' });
    expect(res.status).toBe(204);
    expect((await request(ctx.app).get('/me').set('Authorization', `Bearer ${s1.accessToken}`)).status).toBe(200);
    expect((await request(ctx.app).get('/me').set('Authorization', `Bearer ${s2.accessToken}`)).status).toBe(401);
    expect((await request(ctx.app).post('/auth/refresh').send({ refreshToken: s2.refreshToken })).status).toBe(401);
    expect((await login(ctx.app, 'pc@example.com', 'old password')).status).toBe(401);
    expect((await login(ctx.app, 'pc@example.com', 'new password')).status).toBe(200);
  });
});

describe('password reset', () => {
  async function requestReset(email: string) {
    return request(ctx.app).post('/auth/password-reset/request').send({ email });
  }

  it('end to end: email token, set new password, all sessions revoked, token single-use', async () => {
    const s = await register(ctx.app, 'pr@example.com', 'forgotten pw');
    const res = await requestReset('PR@example.com');
    expect(res.status).toBe(202);
    expect(ctx.mailer.sent).toHaveLength(1);
    const mail = ctx.mailer.sent[0]!;
    expect(mail.to).toBe('pr@example.com');
    const token = ctx.mailer.lastResetToken();
    expect(token).toBeTruthy();
    const confirm = await request(ctx.app)
      .post('/auth/password-reset/confirm')
      .send({ token, newPassword: 'brand new pw' });
    expect(confirm.status).toBe(204);
    expect((await login(ctx.app, 'pr@example.com', 'forgotten pw')).status).toBe(401);
    expect((await login(ctx.app, 'pr@example.com', 'brand new pw')).status).toBe(200);
    expect((await request(ctx.app).get('/me').set('Authorization', `Bearer ${s.accessToken}`)).status).toBe(401);
    const again = await request(ctx.app)
      .post('/auth/password-reset/confirm')
      .send({ token, newPassword: 'another new pw' });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('invalid_reset_token');
  });

  it('token expires after one hour', async () => {
    await register(ctx.app, 'exp@example.com');
    await requestReset('exp@example.com');
    const token = ctx.mailer.lastResetToken();
    ctx.clock.advance(61 * MIN);
    const res = await request(ctx.app).post('/auth/password-reset/confirm').send({ token, newPassword: 'brand new pw' });
    expect(res.status).toBe(400);
  });

  it('unknown email still returns 202 and sends nothing', async () => {
    const res = await requestReset('ghost@example.com');
    expect(res.status).toBe(202);
    expect(ctx.mailer.sent).toHaveLength(0);
  });

  it('reset token is stored hashed', async () => {
    await register(ctx.app, 'th@example.com');
    await requestReset('th@example.com');
    const token = ctx.mailer.lastResetToken()!;
    const rows = ctx.db.all<{ token_hash: string }>('SELECT token_hash FROM password_reset_tokens');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).not.toBe(token);
  });

  it('rejects a short new password', async () => {
    await register(ctx.app, 'sp@example.com');
    await requestReset('sp@example.com');
    const res = await request(ctx.app)
      .post('/auth/password-reset/confirm')
      .send({ token: ctx.mailer.lastResetToken(), newPassword: 'short' });
    expect(res.status).toBe(400);
  });
});

describe('platform sign-in (OAuth ID tokens)', () => {
  it('creates a user from a Google ID token and signs in again with the same subject', async () => {
    const idToken = await ctx.signIdToken('google', { sub: 'g-123', email: 'G@Gmail.com', email_verified: true });
    const res = await request(ctx.app).post('/auth/oauth/google').send({ idToken });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('g@gmail.com');
    expect(res.body.accessToken).toEqual(expect.any(String));
    const again = await request(ctx.app)
      .post('/auth/oauth/google')
      .send({ idToken: await ctx.signIdToken('google', { sub: 'g-123' }) });
    expect(again.status).toBe(200);
    expect(again.body.user.id).toBe(res.body.user.id);
  });

  it('never links a verified OAuth email to an existing password account (pre-account takeover, T-016)', async () => {
    // Attacker pre-registers the victim's address (registration does not verify email ownership).
    const attacker = await register(ctx.app, 'victim@gmail.com', 'attacker-pass-123');
    const idToken = await ctx.signIdToken('google', { sub: 'g-victim', email: 'victim@gmail.com', email_verified: true });
    const res = await request(ctx.app).post('/auth/oauth/google').send({ idToken });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('account_exists_sign_in_with_password');
    expect(res.body.accessToken).toBeUndefined();
    expect(ctx.db.all('SELECT * FROM oauth_identities WHERE user_id = ?', attacker.user.id)).toHaveLength(0);
    const apple = await ctx.signIdToken('apple', { sub: 'apple-1', email: 'victim@gmail.com', email_verified: 'true' });
    expect((await request(ctx.app).post('/auth/oauth/apple').send({ idToken: apple })).body.error.code).toBe(
      'account_exists_sign_in_with_password',
    );
  });

  it('does not link by an unverified email either', async () => {
    await register(ctx.app, 'unv@example.com');
    const idToken = await ctx.signIdToken('google', { sub: 'g-unv', email: 'unv@example.com', email_verified: false });
    const res = await request(ctx.app).post('/auth/oauth/google').send({ idToken });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('account_exists_sign_in_with_password');
  });

  it('does not link a second provider to an OAuth-only account with the same email', async () => {
    const g = await ctx.signIdToken('google', { sub: 'g-1', email: 'both@example.com', email_verified: true });
    const first = await request(ctx.app).post('/auth/oauth/google').send({ idToken: g });
    expect(first.status).toBe(200);
    const a = await ctx.signIdToken('apple', { sub: 'a-1', email: 'both@example.com', email_verified: 'true' });
    const res = await request(ctx.app).post('/auth/oauth/apple').send({ idToken: a });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('account_exists_sign_in_with_other_provider');
    // the already-linked subject keeps working
    const again = await request(ctx.app).post('/auth/oauth/google').send({ idToken: await ctx.signIdToken('google', { sub: 'g-1' }) });
    expect(again.status).toBe(200);
    expect(again.body.user.id).toBe(first.body.user.id);
  });

  it('rejects a token with the wrong audience, wrong issuer, or expired', async () => {
    const wrongAud = await ctx.signIdToken('google', { sub: 'x' }, { aud: 'someone-else' });
    expect((await request(ctx.app).post('/auth/oauth/google').send({ idToken: wrongAud })).status).toBe(401);
    const wrongIss = await ctx.signIdToken('apple', { sub: 'x' }, { iss: 'https://evil.example' });
    expect((await request(ctx.app).post('/auth/oauth/apple').send({ idToken: wrongIss })).status).toBe(401);
    const expired = await ctx.signIdToken('apple', { sub: 'x' }, { expSecondsFromNow: -120 });
    expect((await request(ctx.app).post('/auth/oauth/apple').send({ idToken: expired })).status).toBe(401);
  });

  it('verifies the nonce: Apple carries SHA-256(raw) hex, Google the raw nonce; single use (T-016)', async () => {
    const raw = 'raw-nonce-0123456789abcdef';
    const hashed = createHash('sha256').update(raw).digest('hex');
    const apple = await ctx.signIdToken('apple', { sub: 'a-n', nonce: hashed });
    expect((await request(ctx.app).post('/auth/oauth/apple').send({ idToken: apple, nonce: 'other' })).status).toBe(401);
    expect((await request(ctx.app).post('/auth/oauth/apple').send({ idToken: apple })).status).toBe(401);
    expect((await request(ctx.app).post('/auth/oauth/apple').send({ idToken: apple, nonce: raw })).status).toBe(200);
    // replaying the same token + nonce is rejected
    expect((await request(ctx.app).post('/auth/oauth/apple').send({ idToken: apple, nonce: raw })).status).toBe(401);
    const google = await ctx.signIdToken('google', { sub: 'g-n', nonce: 'g-raw-nonce' });
    expect((await request(ctx.app).post('/auth/oauth/google').send({ idToken: google, nonce: hashed })).status).toBe(401);
    expect((await request(ctx.app).post('/auth/oauth/google').send({ idToken: google, nonce: 'g-raw-nonce' })).status).toBe(200);
    // a nonce sent for a token without a nonce claim is rejected
    const plain = await ctx.signIdToken('google', { sub: 'g-n' });
    expect((await request(ctx.app).post('/auth/oauth/google').send({ idToken: plain, nonce: 'x-nonce' })).status).toBe(401);
  });

  it('requires a nonce when OAUTH_REQUIRE_NONCE is on (default in production)', async () => {
    expect(loadConfig({ APP_ENV: 'test' }).oauth.requireNonce).toBe(false);
    expect(loadConfig({ APP_ENV: 'test', OAUTH_REQUIRE_NONCE: 'true' }).oauth.requireNonce).toBe(true);
    const strict = await makeTestContext({ oauth: { appleClientIds: [], googleClientIds: [], requireNonce: true } });
    const plain = await strict.signIdToken('google', { sub: 'g-s' });
    expect((await request(strict.app).post('/auth/oauth/google').send({ idToken: plain })).status).toBe(401);
    const bound = await strict.signIdToken('google', { sub: 'g-s', nonce: 'n-123' });
    expect((await request(strict.app).post('/auth/oauth/google').send({ idToken: bound, nonce: 'n-123' })).status).toBe(200);
  });

  it('rejects unknown providers and missing tokens', async () => {
    expect((await request(ctx.app).post('/auth/oauth/facebook').send({ idToken: 'x' })).status).toBe(404);
    expect((await request(ctx.app).post('/auth/oauth/google').send({})).status).toBe(400);
  });
});

describe('DELETE /me (account deletion)', () => {
  it('requires the current password for password accounts', async () => {
    const t = await register(ctx.app, 'd0@example.com');
    const res = await request(ctx.app)
      .delete('/me')
      .set('Authorization', `Bearer ${t.accessToken}`)
      .send({ password: 'wrong one' });
    expect(res.status).toBe(401);
    expect((await login(ctx.app, 'd0@example.com')).status).toBe(200);
  });

  it('deletes the user and all associated data; login fails afterwards', async () => {
    const t = await register(ctx.app, 'd1@example.com');
    const other = await register(ctx.app, 'keep@example.com');
    await request(ctx.app).post('/auth/password-reset/request').send({ email: 'd1@example.com' });
    const res = await request(ctx.app)
      .delete('/me')
      .set('Authorization', `Bearer ${t.accessToken}`)
      .send({ password: 'correct horse' });
    expect(res.status).toBe(204);
    const uid = t.user.id;
    for (const table of ['auth_sessions', 'password_reset_tokens', 'oauth_identities']) {
      expect(ctx.db.all(`SELECT * FROM ${table} WHERE user_id = ?`, uid)).toHaveLength(0);
    }
    expect(ctx.db.all('SELECT * FROM users WHERE id = ?', uid)).toHaveLength(0);
    expect((await login(ctx.app, 'd1@example.com')).status).toBe(401);
    expect((await request(ctx.app).get('/me').set('Authorization', `Bearer ${t.accessToken}`)).status).toBe(401);
    expect((await request(ctx.app).post('/auth/refresh').send({ refreshToken: t.refreshToken })).status).toBe(401);
    // other users unaffected
    expect((await request(ctx.app).get('/me').set('Authorization', `Bearer ${other.accessToken}`)).status).toBe(200);
  });

  it('OAuth-only accounts can delete with a recent sign-in, but not with an old session', async () => {
    const idToken = await ctx.signIdToken('google', { sub: 'g-del', email: 'gdel@gmail.com', email_verified: true });
    const s = (await request(ctx.app).post('/auth/oauth/google').send({ idToken })).body;
    ctx.clock.advance(10 * MIN);
    const fresh = (await request(ctx.app).post('/auth/refresh').send({ refreshToken: s.refreshToken })).body;
    const tooOld = await request(ctx.app).delete('/me').set('Authorization', `Bearer ${fresh.accessToken}`).send({});
    expect(tooOld.status).toBe(403);
    expect(tooOld.body.error.code).toBe('reauthentication_required');
    const s2 = (
      await request(ctx.app)
        .post('/auth/oauth/google')
        .send({ idToken: await ctx.signIdToken('google', { sub: 'g-del' }) })
    ).body;
    const ok = await request(ctx.app).delete('/me').set('Authorization', `Bearer ${s2.accessToken}`).send({});
    expect(ok.status).toBe(204);
    expect(ctx.db.all('SELECT * FROM oauth_identities WHERE user_id = ?', s2.user.id)).toHaveLength(0);
  });
});

describe('rate limiting', () => {
  it('limits repeated auth requests', async () => {
    const limited = await makeTestContext({ rateLimit: { windowMs: 60_000, max: 3 } });
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      statuses.push((await login(limited.app, 'x@example.com', 'whatever pw')).status);
    }
    expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
    expect(statuses[4]).toBe(429);
  });
});
