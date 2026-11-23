import { ApiClient, MemorySessionStorage } from '@/api';
import { MemoryStorage, createAppStore, selectBodyweight, selectTemplates, type AppStore } from '@/store';
import { FakeServer } from '@/test/fakeServer';
import { AccountService } from '../accountService';

async function device(id: string): Promise<AppStore> {
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0, newDeviceId: () => id });
  await store.getState().actions.hydrate();
  return store;
}

function service(store: AppStore, server: FakeServer, sessionStorage = new MemorySessionStorage()) {
  const s = new AccountService({
    store,
    sessionStorage,
    autoSync: false,
    api: (hooks) => new ApiClient({ baseUrl: 'http://localhost:3000', fetch: server.fetch, ...hooks }),
  });
  return { s, sessionStorage };
}

describe('AccountService', () => {
  it('first sign-in uploads data recorded without an account; a second device pulls it (FR-31, NFR-31)', async () => {
    const server = new FakeServer();
    const a = await device('dev-a');
    a.getState().actions.createTemplate('Offline template');
    a.getState().actions.logBodyweight({ date: '2026-11-01', weightKg: 81 });
    const { s: sa } = service(a, server);
    await sa.init();
    expect(sa.getSnapshot().status).toBe('signedOut');

    await sa.register('A@b.de', 'password1');
    expect(sa.getSnapshot().status).toBe('signedIn');
    await sa.syncNow();
    expect(Object.keys(a.getState().sync.dirty)).toHaveLength(0);
    // the template, bodyweight and the settings record are on the server
    expect([...server.users.values()][0]!.records.size).toBe(3);

    const b = await device('dev-b');
    const { s: sb } = service(b, server);
    await sb.init();
    await sb.signIn('a@b.de', 'password1');
    await sb.syncNow();
    expect(selectTemplates(b.getState()).map((t) => t.name)).toEqual(['Offline template']);
    expect(selectBodyweight(b.getState())).toHaveLength(1);
  });

  it('restores a stored session on start and signs out on 401 keeping local data (NFR-22)', async () => {
    const server = new FakeServer();
    const a = await device('dev-a');
    const { s, sessionStorage } = service(a, server);
    await s.init();
    await s.signIn('x@y.de', 'password1').catch(() => undefined);
    expect(s.getSnapshot().status).toBe('signedOut');
    await s.register('x@y.de', 'password1');

    const { s: s2 } = service(a, server, sessionStorage);
    await s2.init();
    expect(s2.getSnapshot().status).toBe('signedIn');
    expect(s2.getSnapshot().user?.email).toBe('x@y.de');

    a.getState().actions.createTemplate('Keep me');
    server.tokens.clear(); // revoked elsewhere
    await s2.syncNow();
    expect(s2.getSnapshot().status).toBe('signedOut');
    expect(s2.getSnapshot().notice).toBe('sessionExpired');
    expect(await sessionStorage.load()).toBeNull();
    expect(selectTemplates(a.getState())).toHaveLength(1);
  });

  it('signing in to a different account resets the sync position and uploads everything', async () => {
    const server = new FakeServer();
    const a = await device('dev-a');
    const { s } = service(a, server);
    await s.init();
    await s.register('one@x.de', 'password1');
    a.getState().actions.createTemplate('T');
    await s.syncNow();
    expect(a.getState().sync.cursor).toBeGreaterThan(0);
    await s.signOut();
    expect(s.getSnapshot().status).toBe('signedOut');
    expect(selectTemplates(a.getState())).toHaveLength(1); // local data stays

    await s.register('two@x.de', 'password1');
    expect(a.getState().sync.cursor).toBe(0);
    await s.syncNow();
    const two = server.userByEmail('two@x.de')!;
    expect([...two.records.keys()].some((k) => k.startsWith('templates:'))).toBe(true);
  });

  it('deletes the account on the server and all local data (FR-35, TR-9)', async () => {
    const server = new FakeServer();
    const a = await device('dev-a');
    const { s, sessionStorage } = service(a, server);
    await s.init();
    await s.register('del@x.de', 'password1');
    a.getState().actions.createTemplate('T');
    await s.syncNow();
    await expect(s.deleteAccount({ password: 'wrong-password' })).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(server.userByEmail('del@x.de')).toBeDefined();

    await s.deleteAccount({ password: 'password1' });
    expect(server.userByEmail('del@x.de')).toBeUndefined();
    expect(selectTemplates(a.getState())).toHaveLength(0);
    expect(s.getSnapshot().status).toBe('signedOut');
    expect(await sessionStorage.load()).toBeNull();
    expect(await sessionStorage.loadLastAccountId()).toBeNull();
  });

  it('social sign-in uses the injected id-token provider (NFR-20)', async () => {
    const server = new FakeServer();
    const a = await device('dev-a');
    const s = new AccountService({
      store: a,
      sessionStorage: new MemorySessionStorage(),
      autoSync: false,
      socialProviders: { apple: async () => 'fake:apple-user' },
      api: (hooks) => new ApiClient({ baseUrl: 'http://localhost:3000', fetch: server.fetch, ...hooks }),
    });
    await s.init();
    expect(s.hasSocialProvider('apple')).toBe(true);
    expect(s.hasSocialProvider('google')).toBe(false);
    await s.socialSignIn('apple');
    expect(s.getSnapshot().user?.hasPassword).toBe(false);
    await s.deleteAccount({ confirm: 'DELETE' });
    expect(server.users.size).toBe(0);
  });

  it('password reset flow (FR-32)', async () => {
    const server = new FakeServer();
    server.createUser('r@x.de', 'oldpassword');
    const a = await device('dev-a');
    const { s } = service(a, server);
    await s.init();
    await s.requestPasswordReset('r@x.de');
    const token = [...server.resetTokens.keys()][0]!;
    await expect(s.resetPassword('nope', 'newpassword')).rejects.toMatchObject({ code: 'invalid_token' });
    await s.resetPassword(token, 'newpassword');
    await s.signIn('r@x.de', 'newpassword');
    expect(s.getSnapshot().status).toBe('signedIn');
  });
});
