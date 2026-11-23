import { ApiClient, ApiError } from '../client';
import { isAllowedApiUrl } from '../config';

function res(status: number, body?: unknown): Response {
  return { ok: status >= 200 && status < 300, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) } as Response;
}

describe('ApiClient', () => {
  it('sends JSON and the bearer token to /api/v1', async () => {
    const fetchMock = jest.fn(async () => res(200, { user: { id: 'u1' } }));
    const api = new ApiClient({ baseUrl: 'https://api.example.com/', fetch: fetchMock as unknown as typeof fetch, getToken: () => 'abc' });
    const out = await api.me();
    expect(out.user.id).toBe('u1');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.example.com/api/v1/me');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer abc');
  });

  it('does not send a token for login and posts the body', async () => {
    const fetchMock = jest.fn(async () => res(200, { token: 't', user: { id: 'u' }, expiresAt: 'x' }));
    const api = new ApiClient({ baseUrl: 'https://a.example', fetch: fetchMock as unknown as typeof fetch, getToken: () => 'abc' });
    await api.login('a@b.de', 'secret123');
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(JSON.parse(String(init.body))).toEqual({ email: 'a@b.de', password: 'secret123' });
  });

  it('maps server error codes and handles 204', async () => {
    const responses = [res(409, { error: { code: 'email_taken', message: 'x' } }), res(204), res(500, { error: { code: 'internal' } })];
    const api = new ApiClient({ baseUrl: 'https://a.example', fetch: (async () => responses.shift()!) as typeof fetch, getToken: () => 't' });
    await expect(api.register('a@b.de', 'longpassword')).rejects.toMatchObject({ code: 'email_taken', status: 409 });
    await expect(api.logout()).resolves.toBeUndefined();
    await expect(api.me()).rejects.toMatchObject({ code: 'server', status: 500 });
  });

  it('calls onUnauthorized on 401 for authenticated calls only (NFR-22)', async () => {
    const onUnauthorized = jest.fn();
    const api = new ApiClient({
      baseUrl: 'https://a.example',
      fetch: (async () => res(401, { error: { code: 'unauthorized' } })) as typeof fetch,
      getToken: () => 't',
      onUnauthorized,
    });
    await expect(api.me()).rejects.toMatchObject({ code: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    const api2 = new ApiClient({
      baseUrl: 'https://a.example',
      fetch: (async () => res(401, { error: { code: 'invalid_credentials' } })) as typeof fetch,
      onUnauthorized,
    });
    await expect(api2.login('a@b.de', 'wrongpass')).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('maps network failures and timeouts', async () => {
    const offline = new ApiClient({ baseUrl: 'https://a.example', fetch: (async () => { throw new TypeError('Network request failed'); }) as typeof fetch });
    const e = await offline.forgotPassword('a@b.de').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('network');
    expect((e as ApiError).isNetwork).toBe(true);

    const hanging = new ApiClient({
      baseUrl: 'https://a.example',
      timeoutMs: 10,
      fetch: ((_: unknown, init?: RequestInit) =>
        new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as typeof fetch,
    });
    await expect(hanging.forgotPassword('a@b.de')).rejects.toMatchObject({ code: 'timeout' });
  });

  it('refuses plain http to remote hosts in release builds (NFR-17)', async () => {
    const fetchMock = jest.fn();
    const api = new ApiClient({ baseUrl: 'http://api.example.com', fetch: fetchMock as unknown as typeof fetch, dev: false });
    await expect(api.forgotPassword('a@b.de')).rejects.toMatchObject({ code: 'insecure_url' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(isAllowedApiUrl('https://x.example', false)).toBe(true);
    expect(isAllowedApiUrl('http://localhost:3000', false)).toBe(true);
    expect(isAllowedApiUrl('http://x.example', true)).toBe(true);
    expect(isAllowedApiUrl('ftp://x.example', true)).toBe(false);
  });

  it('requires a token for authenticated calls', async () => {
    const api = new ApiClient({ baseUrl: 'https://a.example', fetch: jest.fn() as unknown as typeof fetch, getToken: () => null });
    await expect(api.sync({ deviceId: 'd', since: 0, changes: [] })).rejects.toMatchObject({ code: 'unauthorized' });
  });
});
