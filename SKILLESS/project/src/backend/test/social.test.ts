import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { JwksSocialTokenVerifier, SocialTokenError } from '../src/auth/social.js';
import { bearer, makeTestApp, register } from './helpers.js';

describe('social sign-in endpoint (NFR-20) with fake verifier', () => {
  it('creates a new user on first sign-in and reuses it later', async () => {
    const t = makeTestApp();
    const first = await t.api().post('/api/v1/auth/social').send({ provider: 'apple', idToken: 'fake:apple-sub-1:Ann@Example.com' });
    expect(first.status).toBe(201);
    expect(first.body.isNewUser).toBe(true);
    expect(first.body.user.email).toBe('ann@example.com');
    expect(first.body.user.hasPassword).toBe(false);
    expect(first.body.user.providers).toEqual(['apple']);
    // Apple omits the email on later sign-ins.
    const second = await t.api().post('/api/v1/auth/social').send({ provider: 'apple', idToken: 'fake:apple-sub-1' });
    expect(second.status).toBe(200);
    expect(second.body.isNewUser).toBe(false);
    expect(second.body.user.id).toBe(first.body.user.id);
    expect((await t.api().get('/api/v1/me').set(bearer(second.body.token))).status).toBe(200);
  });

  it('links to an existing password account with the same verified email', async () => {
    const t = makeTestApp();
    const { user } = await register(t, 'alice@example.com');
    const res = await t.api().post('/api/v1/auth/social').send({ provider: 'google', idToken: 'fake:g-123:alice@example.com' });
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(user.id);
    expect(res.body.user.providers).toEqual(['google']);
    expect(res.body.user.hasPassword).toBe(true);
  });

  it('creates a user without email when none is provided', async () => {
    const t = makeTestApp();
    const res = await t.api().post('/api/v1/auth/social').send({ provider: 'google', idToken: 'fake:g-no-email' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBeNull();
  });

  it('rejects invalid tokens and providers', async () => {
    const t = makeTestApp();
    const bad = await t.api().post('/api/v1/auth/social').send({ provider: 'apple', idToken: 'not-a-token' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('invalid_id_token');
    expect((await t.api().post('/api/v1/auth/social').send({ provider: 'facebook', idToken: 'fake:x' })).status).toBe(400);
    expect((await t.api().post('/api/v1/auth/social').send({ provider: 'apple' })).status).toBe(400);
  });
});

describe('JwksSocialTokenVerifier (production verifier) against a local JWKS', () => {
  async function setup() {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
    const jwks = createLocalJWKSet({ keys: [jwk] });
    const verifier = new JwksSocialTokenVerifier({ apple: ['com.example.workout'], google: ['google-client-id'] }, () => jwks);
    const sign = (claims: Record<string, unknown>, opts: { iss?: string; aud?: string; exp?: string; key?: CryptoKey } = {}) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(opts.iss ?? 'https://appleid.apple.com')
        .setAudience(opts.aud ?? 'com.example.workout')
        .setSubject('apple-user-1')
        .setIssuedAt()
        .setExpirationTime(opts.exp ?? '10m')
        .sign(opts.key ?? privateKey);
    return { verifier, sign };
  }

  it('accepts a correctly signed token and reads email claims', async () => {
    const { verifier, sign } = await setup();
    const id = await verifier.verify('apple', await sign({ email: 'X@Example.com', email_verified: 'true' }));
    expect(id).toEqual({ provider: 'apple', subject: 'apple-user-1', email: 'x@example.com', emailVerified: true });
  });

  it('rejects wrong audience, wrong issuer, expired tokens and foreign signatures', async () => {
    const { verifier, sign } = await setup();
    await expect(verifier.verify('apple', await sign({}, { aud: 'other-app' }))).rejects.toBeInstanceOf(SocialTokenError);
    await expect(verifier.verify('apple', await sign({}, { iss: 'https://evil.example' }))).rejects.toBeInstanceOf(SocialTokenError);
    await expect(verifier.verify('apple', await sign({}, { exp: '-1m' }))).rejects.toBeInstanceOf(SocialTokenError);
    const other = await generateKeyPair('RS256');
    await expect(verifier.verify('apple', await sign({}, { key: other.privateKey }))).rejects.toBeInstanceOf(SocialTokenError);
    // Apple token presented as Google: issuer/audience mismatch.
    await expect(verifier.verify('google', await sign({}))).rejects.toBeInstanceOf(SocialTokenError);
  });

  it('refuses when a provider has no configured client id', async () => {
    const v = new JwksSocialTokenVerifier({ apple: [], google: [] });
    await expect(v.verify('google', 'x.y.z')).rejects.toThrow(/not configured/);
  });
});
