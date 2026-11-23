import { describe, expect, it } from 'vitest';
import { bearer, makeTestApp, register } from './helpers.js';

describe('/me and settings', () => {
  it('returns the current user with default settings', async () => {
    const t = makeTestApp();
    const { token, user } = await register(t);
    const res = await t.api().get('/api/v1/me').set(bearer(token));
    expect(res.body.user).toMatchObject({ id: user.id, email: 'alice@example.com', settings: { weightUnit: 'kg' } });
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  it('updates settings (FR-33 units) and validates input', async () => {
    const t = makeTestApp();
    const { token } = await register(t);
    const ok = await t.api().patch('/api/v1/me/settings').set(bearer(token)).send({ weightUnit: 'lb', defaultRestSeconds: 90 });
    expect(ok.status).toBe(200);
    expect(ok.body.settings).toEqual({ weightUnit: 'lb', defaultRestSeconds: 90 });
    const partial = await t.api().patch('/api/v1/me/settings').set(bearer(token)).send({ theme: 'dark' });
    expect(partial.body.settings).toEqual({ weightUnit: 'lb', defaultRestSeconds: 90, theme: 'dark' });
    expect((await t.api().patch('/api/v1/me/settings').set(bearer(token)).send({ weightUnit: 'stone' })).status).toBe(400);
    expect((await t.api().patch('/api/v1/me/settings').set(bearer(token)).send({ isAdmin: true })).status).toBe(400);
    expect((await t.api().get('/api/v1/me').set(bearer(token))).body.user.settings.weightUnit).toBe('lb');
  });

  it('a user only ever sees and changes their own data (NFR-21)', async () => {
    const t = makeTestApp();
    const alice = await register(t, 'alice@example.com');
    const bob = await register(t, 'bob@example.com');
    const res = await t.api().get('/api/v1/me').set(bearer(bob.token)).query({ userId: alice.user.id });
    expect(res.body.user.id).toBe(bob.user.id);
    await t.api().patch('/api/v1/me/settings').set(bearer(bob.token)).send({ weightUnit: 'lb' });
    expect((await t.api().get('/api/v1/me').set(bearer(alice.token))).body.user.settings.weightUnit).toBe('kg');
  });
});

describe('account deletion (FR-35, TR-9)', () => {
  const counts = (t: ReturnType<typeof makeTestApp>, userId: string) =>
    Object.fromEntries(
      ['users:id', 'sessions:user_id', 'auth_identities:user_id', 'password_reset_tokens:user_id'].map((spec) => {
        const [table, col] = spec.split(':') as [string, string];
        const row = t.services.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`).get(userId) as { n: number };
        return [table, row.n];
      }),
    );

  it('requires the password, then deletes the user and all associated rows', async () => {
    const t = makeTestApp();
    const alice = await register(t, 'alice@example.com');
    const bob = await register(t, 'bob@example.com');
    await t.api().post('/api/v1/auth/social').send({ provider: 'google', idToken: 'fake:g-alice:alice@example.com' });
    await t.api().post('/api/v1/auth/password/forgot').send({ email: 'alice@example.com' });
    expect(Object.values(counts(t, alice.user.id)).every((n) => n > 0)).toBe(true);

    expect((await t.api().delete('/api/v1/me').set(bearer(alice.token)).send({})).status).toBe(400);
    expect((await t.api().delete('/api/v1/me').set(bearer(alice.token)).send({ password: 'wrong pass!' })).status).toBe(403);
    const del = await t.api().delete('/api/v1/me').set(bearer(alice.token)).send({ password: 'correct horse' });
    expect(del.status).toBe(204);

    expect(counts(t, alice.user.id)).toEqual({ users: 0, sessions: 0, auth_identities: 0, password_reset_tokens: 0 });
    expect((await t.api().get('/api/v1/me').set(bearer(alice.token))).status).toBe(401);
    expect((await t.api().post('/api/v1/auth/login').send({ email: 'alice@example.com', password: 'correct horse' })).status).toBe(401);
    // Other users unaffected; email can be registered again.
    expect((await t.api().get('/api/v1/me').set(bearer(bob.token))).status).toBe(200);
    await register(t, 'alice@example.com');
  });

  it('social-only accounts confirm with confirm: "DELETE"', async () => {
    const t = makeTestApp();
    const s = await t.api().post('/api/v1/auth/social').send({ provider: 'apple', idToken: 'fake:a-1:z@example.com' });
    expect((await t.api().delete('/api/v1/me').set(bearer(s.body.token)).send({ confirm: 'yes' })).status).toBe(400);
    expect((await t.api().delete('/api/v1/me').set(bearer(s.body.token)).send({ confirm: 'DELETE' })).status).toBe(204);
    expect(counts(t, s.body.user.id).users).toBe(0);
    // Signing in again with the same Apple id creates a fresh account.
    const again = await t.api().post('/api/v1/auth/social').send({ provider: 'apple', idToken: 'fake:a-1' });
    expect(again.body.isNewUser).toBe(true);
  });
});
