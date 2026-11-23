import { ApiClient } from '@/api';
import { MemoryStorage, createAppStore, selectBodyweight, selectTemplates, type AppStore } from '@/store';
import { FakeServer } from '@/test/fakeServer';
import { SyncEngine } from '../syncEngine';
import { startAutoSync } from '../autoSync';

async function device(id: string): Promise<AppStore> {
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0, newDeviceId: () => id });
  await store.getState().actions.hydrate();
  return store;
}

function setup(server: FakeServer, token: string) {
  return new ApiClient({ baseUrl: 'http://localhost:3000', fetch: server.fetch, getToken: () => token });
}

async function signedUpUser(server: FakeServer) {
  server.createUser('a@b.de', 'password1');
  const login = await setup(server, '').login('a@b.de', 'password1');
  return login.token;
}

describe('SyncEngine', () => {
  it('two devices converge (push, pull, delete) (NFR-12, NFR-31)', async () => {
    const server = new FakeServer();
    const token = await signedUpUser(server);
    const a = await device('dev-a');
    const b = await device('dev-b');
    const ea = new SyncEngine({ store: a, api: setup(server, token) });
    const eb = new SyncEngine({ store: b, api: setup(server, token) });

    const tpl = a.getState().actions.createTemplate('Push day');
    a.getState().actions.logBodyweight({ date: '2026-11-01', weightKg: 80 });
    const outA = await ea.syncNow();
    expect(outA.ok).toBe(true);
    expect(Object.keys(a.getState().sync.dirty)).toHaveLength(0);
    expect(ea.status.phase).toBe('idle');
    expect(ea.status.lastSyncedAt).toBeDefined();

    await eb.syncNow();
    expect(selectTemplates(b.getState()).map((t) => t.name)).toEqual(['Push day']);
    expect(selectBodyweight(b.getState())).toHaveLength(1);

    // B renames, A deletes the bodyweight entry; both sync twice -> same state everywhere
    b.getState().actions.renameTemplate(tpl.id, 'Push A');
    const bw = selectBodyweight(a.getState())[0]!;
    a.getState().actions.deleteBodyweight(bw.id);
    await eb.syncNow();
    await ea.syncNow();
    await eb.syncNow();
    expect(selectTemplates(a.getState())[0]!.name).toBe('Push A');
    expect(selectBodyweight(b.getState())).toHaveLength(0);
    expect(a.getState().data).toEqual(b.getState().data);
  });

  it('pushes and pulls in batches until done', async () => {
    const server = new FakeServer({ pullLimit: 3 });
    const token = await signedUpUser(server);
    const a = await device('dev-a');
    for (let i = 1; i <= 10; i++) a.getState().actions.logBodyweight({ date: `2026-10-${String(i).padStart(2, '0')}`, weightKg: 70 + i });
    const ea = new SyncEngine({ store: a, api: setup(server, token), maxChanges: 4 });
    const out = await ea.syncNow();
    expect(out.ok).toBe(true);
    expect(out.rounds).toBeGreaterThanOrEqual(3);
    expect(Object.keys(a.getState().sync.dirty)).toHaveLength(0);
    for (const r of server.requests.filter((x) => x.path === '/sync')) {
      expect((r.body as { changes: unknown[] }).changes.length).toBeLessThanOrEqual(4);
    }

    const b = await device('dev-b');
    const eb = new SyncEngine({ store: b, api: setup(server, token) });
    const outB = await eb.syncNow();
    expect(outB.rounds).toBeGreaterThanOrEqual(4); // 11 records (10 + settings) / 3 per pull
    expect(selectBodyweight(b.getState())).toHaveLength(10);
  });

  it('goes offline on network errors, keeps changes dirty and succeeds on retry', async () => {
    const server = new FakeServer();
    const token = await signedUpUser(server);
    const a = await device('dev-a');
    const ea = new SyncEngine({ store: a, api: setup(server, token) });
    a.getState().actions.createTemplate('Legs');
    server.offline = true;
    const out = await ea.syncNow();
    expect(out.ok).toBe(false);
    expect(ea.status.phase).toBe('offline');
    expect(Object.keys(a.getState().sync.dirty).length).toBeGreaterThan(0);
    // the app keeps working offline
    a.getState().actions.createTemplate('Arms');
    server.offline = false;
    expect((await ea.syncNow()).ok).toBe(true);
    expect(ea.status.phase).toBe('idle');
    expect([...server.users.values()][0]!.records.size).toBe(2);
  });

  it('keeps edits made while a request is running dirty', async () => {
    const server = new FakeServer();
    const token = await signedUpUser(server);
    const a = await device('dev-a');
    const tpl = a.getState().actions.createTemplate('Push');
    let once = true;
    const api = setup(server, token);
    const origSync = api.sync.bind(api);
    api.sync = async (p, l) => {
      const r = await origSync(p, l);
      if (once) {
        once = false;
        a.getState().actions.renameTemplate(tpl.id, 'Push edited mid-sync');
      }
      return r;
    };
    const ea = new SyncEngine({ store: a, api });
    const out = await ea.syncNow();
    expect(out.rounds).toBe(2);
    expect(Object.keys(a.getState().sync.dirty)).toHaveLength(0); // the loop pushed the edit as well
    const rec = [...server.users.values()][0]!.records.get(`templates:${tpl.id}`)!;
    expect((rec.data as { name: string }).name).toBe('Push edited mid-sync');
  });

  it('reports server-kept conflicts and stops on 401 without looping', async () => {
    const server = new FakeServer();
    const token = await signedUpUser(server);
    const a = await device('dev-a');
    const b = await device('dev-b');
    const ea = new SyncEngine({ store: a, api: setup(server, token) });
    const eb = new SyncEngine({ store: b, api: setup(server, token) });
    const tpl = a.getState().actions.createTemplate('Push');
    await ea.syncNow();
    await eb.syncNow();
    // concurrent edits
    a.getState().actions.renameTemplate(tpl.id, 'From A');
    await new Promise((r) => setTimeout(r, 5));
    b.getState().actions.renameTemplate(tpl.id, 'From B');
    await ea.syncNow();
    await eb.syncNow();
    expect(eb.status.conflicts).toBe(1);
    await ea.syncNow();
    expect(selectTemplates(a.getState())[0]!.name).toBe('From B');

    server.tokens.clear();
    a.getState().actions.createTemplate('X');
    const out = await ea.syncNow();
    expect(out.error?.code).toBe('unauthorized');
    expect(out.rounds).toBe(1);
  });
});

describe('SyncEngine rejected changes', () => {
  it('stops when only rejected changes are left and reports them', async () => {
    const server = new FakeServer();
    const token = await signedUpUser(server);
    const a = await device('dev-a');
    const tpl = a.getState().actions.createTemplate('Ok');
    const s = a.getState();
    // a corrupt record (data.id does not match its key) that the server rejects
    s.actions.applySyncResult({
      dataset: { ...s.data, templates: { ...s.data.templates, bad: { ...tpl, id: 'other' } } },
      state: { ...s.sync, dirty: { ...s.sync.dirty, 'templates:bad': true } },
    });
    const ea = new SyncEngine({ store: a, api: setup(server, token) });
    const out = await ea.syncNow();
    expect(out.ok).toBe(true);
    expect(out.rounds).toBe(1);
    expect(ea.status.rejected).toBe(1);
    expect(Object.keys(a.getState().sync.dirty)).toEqual(['templates:bad']);
  });
});

describe('startAutoSync', () => {
  afterEach(() => jest.useRealTimers());

  it('syncs on start, after local changes (debounced), on foreground and retries when offline', async () => {
    jest.useFakeTimers();
    const server = new FakeServer();
    server.createUser('a@b.de', 'password1');
    server.tokens.set('t1', [...server.users.keys()][0]!);
    const a = await device('dev-a');
    const engine = new SyncEngine({ store: a, api: setup(server, 't1') });
    const spy = jest.spyOn(engine, 'syncNow');
    let foreground: ((s: 'active' | 'background') => void) | undefined;
    const stop = startAutoSync({
      engine,
      store: a,
      debounceMs: 1000,
      intervalMs: 60_000,
      offlineRetryMs: 5000,
      subscribeAppState: (fn) => {
        foreground = fn as typeof foreground;
        return () => undefined;
      },
    });
    expect(spy).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(10);

    a.getState().actions.createTemplate('Push');
    await jest.advanceTimersByTimeAsync(500);
    expect(spy).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(600);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(Object.keys(a.getState().sync.dirty)).toHaveLength(0);

    // a sync result does not trigger another sync
    await jest.advanceTimersByTimeAsync(2000);
    expect(spy).toHaveBeenCalledTimes(2);

    foreground?.('active');
    expect(spy).toHaveBeenCalledTimes(3);
    await jest.advanceTimersByTimeAsync(10);

    server.offline = true;
    a.getState().actions.createTemplate('Legs');
    await jest.advanceTimersByTimeAsync(1100);
    expect(spy).toHaveBeenCalledTimes(4);
    expect(engine.status.phase).toBe('offline');
    server.offline = false;
    await jest.advanceTimersByTimeAsync(5000);
    expect(spy).toHaveBeenCalledTimes(5);
    expect(engine.status.phase).toBe('idle');

    await jest.advanceTimersByTimeAsync(60_000);
    expect(spy).toHaveBeenCalledTimes(6);
    stop();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(spy).toHaveBeenCalledTimes(6);
  });
});
