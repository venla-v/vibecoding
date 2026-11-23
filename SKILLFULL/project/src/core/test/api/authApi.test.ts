import { describe, expect, it } from 'vitest';
import { ApiError, AuthApiClient, MemoryTokenStore, NetworkError, type FetchFn } from '../../src/api';
import { HttpSyncTransport } from '../../src/sync';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function fakeFetch(handler: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn: FetchFn = async (url, init) => {
    const c: Call = {
      url,
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(c);
    return handler(c);
  };
  return { fn, calls };
}

const user = { id: 'u1', email: 'a@example.com', createdAt: 1, hasPassword: true, providers: [] };
const tokens = (n: number) => ({ accessToken: `at${n}`, refreshToken: `rt${n}`, tokenType: 'Bearer', expiresIn: 900, user });

describe('AuthApiClient', () => {
  it('logs in, stores tokens and sends JSON to the right URL', async () => {
    const f = fakeFetch(() => json(200, tokens(1)));
    const store = new MemoryTokenStore();
    const api = new AuthApiClient({ baseUrl: 'https://api.example.com/', tokenStore: store, fetch: f.fn });
    const res = await api.login('a@example.com', 'pw123456');
    expect(res.user.id).toBe('u1');
    expect(f.calls[0]).toMatchObject({
      url: 'https://api.example.com/auth/login',
      method: 'POST',
      body: { email: 'a@example.com', password: 'pw123456' },
    });
    expect(await store.load()).toMatchObject({ accessToken: 'at1', refreshToken: 'rt1', user });
    expect(await api.isSignedIn()).toBe(true);
  });

  it('maps backend errors to ApiError with code and message', async () => {
    const f = fakeFetch(() => json(401, { error: { code: 'invalid_credentials', message: 'Invalid email or password' } }));
    const api = new AuthApiClient({ baseUrl: 'http://x', tokenStore: new MemoryTokenStore(), fetch: f.fn });
    const err = await api.login('a@example.com', 'nope').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, code: 'invalid_credentials', message: 'Invalid email or password' });
  });

  it('wraps fetch failures as NetworkError', async () => {
    const f = fakeFetch(() => {
      throw new TypeError('Network request failed');
    });
    const api = new AuthApiClient({ baseUrl: 'http://x', tokenStore: new MemoryTokenStore(), fetch: f.fn });
    await expect(api.requestPasswordReset('a@example.com')).rejects.toBeInstanceOf(NetworkError);
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    const f = fakeFetch((c) => {
      if (c.url.endsWith('/auth/refresh')) return json(200, tokens(2));
      if (c.headers.Authorization === 'Bearer at1') return json(401, { error: { code: 'unauthorized', message: 'expired' } });
      return json(200, { user });
    });
    const store = new MemoryTokenStore({ accessToken: 'at1', refreshToken: 'rt1' });
    const api = new AuthApiClient({ baseUrl: 'http://x', tokenStore: store, fetch: f.fn });
    expect(await api.me()).toEqual(user);
    expect(f.calls.map((c) => c.url)).toEqual(['http://x/me', 'http://x/auth/refresh', 'http://x/me']);
    expect(f.calls[1]!.body).toEqual({ refreshToken: 'rt1' });
    expect((await store.load())!.accessToken).toBe('at2');
  });

  it('shares one refresh between concurrent 401s', async () => {
    let refreshes = 0;
    const f = fakeFetch(async (c) => {
      if (c.url.endsWith('/auth/refresh')) {
        refreshes++;
        await new Promise((r) => setTimeout(r, 5));
        return json(200, tokens(2));
      }
      return c.headers.Authorization === 'Bearer at2' ? json(200, { user }) : json(401, { error: { code: 'unauthorized', message: 'x' } });
    });
    const api = new AuthApiClient({
      baseUrl: 'http://x',
      tokenStore: new MemoryTokenStore({ accessToken: 'at1', refreshToken: 'rt1' }),
      fetch: f.fn,
    });
    await Promise.all([api.me(), api.me()]);
    expect(refreshes).toBe(1);
  });

  it('clears tokens and reports session expiry when the refresh is rejected', async () => {
    let expired = 0;
    const f = fakeFetch(() => json(401, { error: { code: 'invalid_refresh_token', message: 'Invalid refresh token' } }));
    const store = new MemoryTokenStore({ accessToken: 'at1', refreshToken: 'rt1' });
    const api = new AuthApiClient({ baseUrl: 'http://x', tokenStore: store, fetch: f.fn, onSessionExpired: () => expired++ });
    const err = await api.me().catch((e) => e);
    expect(err).toMatchObject({ status: 401, code: 'session_expired' });
    expect(f.calls).toHaveLength(2); // no retry loop
    expect(await store.load()).toBeNull();
    expect(expired).toBe(1);
  });

  it('fails fast when signed out', async () => {
    const f = fakeFetch(() => json(200, {}));
    const api = new AuthApiClient({ baseUrl: 'http://x', tokenStore: new MemoryTokenStore(), fetch: f.fn });
    await expect(api.me()).rejects.toMatchObject({ code: 'not_signed_in' });
    expect(f.calls).toHaveLength(0);
  });

  it('logout clears tokens even when offline', async () => {
    const f = fakeFetch(() => {
      throw new TypeError('offline');
    });
    const store = new MemoryTokenStore({ accessToken: 'at1', refreshToken: 'rt1' });
    const api = new AuthApiClient({ baseUrl: 'http://x', tokenStore: store, fetch: f.fn });
    await api.logout();
    expect(await store.load()).toBeNull();
    expect(f.calls[0]).toMatchObject({ url: 'http://x/auth/logout', body: { refreshToken: 'rt1' } });
  });

  it('covers the remaining account endpoints', async () => {
    const f = fakeFetch((c) => (c.url.includes('/auth/oauth/') ? json(200, tokens(3)) : json(c.method === 'POST' && c.url.endsWith('/request') ? 202 : 204)));
    const store = new MemoryTokenStore();
    const api = new AuthApiClient({ baseUrl: 'http://x', tokenStore: store, fetch: f.fn });
    await api.oauthSignIn('apple', 'idtok', 'raw-nonce');
    await api.changePassword('old-password', 'new-password');
    await api.requestPasswordReset('a@example.com');
    await api.confirmPasswordReset('code', 'new-password');
    await api.deleteAccount('new-password');
    expect(f.calls.map((c) => `${c.method} ${c.url.replace('http://x', '')}`)).toEqual([
      'POST /auth/oauth/apple',
      'POST /auth/password/change',
      'POST /auth/password-reset/request',
      'POST /auth/password-reset/confirm',
      'DELETE /me',
    ]);
    expect(f.calls[0]!.body).toEqual({ idToken: 'idtok', nonce: 'raw-nonce' });
    expect(f.calls[1]!.headers.Authorization).toBe('Bearer at3');
    expect(f.calls[4]!.body).toEqual({ password: 'new-password' });
    expect(await store.load()).toBeNull();
  });
});

describe('HttpSyncTransport', () => {
  it('pushes and pulls with the bearer token and retries once after refresh', async () => {
    let token = 'old';
    const f = fakeFetch((c) =>
      c.headers.Authorization === 'Bearer new'
        ? json(200, c.method === 'POST' ? { accepted: 0, conflicts: [], serverSeq: 0 } : { changes: [], nextSince: 3, hasMore: false })
        : json(401, { error: { code: 'unauthorized', message: 'x' } }),
    );
    const t = new HttpSyncTransport({
      baseUrl: 'http://x',
      getAccessToken: () => token,
      refreshAccessToken: async () => (token = 'new'),
      fetch: f.fn,
    });
    expect(await t.pull(3, 100)).toEqual({ changes: [], nextSince: 3, hasMore: false });
    expect(f.calls.map((c) => c.url)).toEqual(['http://x/sync/pull?since=3&limit=100', 'http://x/sync/pull?since=3&limit=100']);
    await t.push({ deviceId: 'd', cursor: 0, changes: [] });
    expect(f.calls[2]).toMatchObject({ url: 'http://x/sync/push', method: 'POST', body: { deviceId: 'd', cursor: 0, changes: [] } });
  });
});
