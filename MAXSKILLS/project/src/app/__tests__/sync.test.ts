import { BUILT_IN_EXERCISES, type BodyweightEntry, type Exercise } from '@workout/core';
import { Repository } from '../src/data/repository';
import { createMemoryStorage } from '../src/data/storage';
import { ApiError, createApiClient, type ApiClient, type SyncRequest, type SyncResponse } from '../src/sync/api';
import { forgetSyncAccount, getConflictLog, hasLocalChanges, restoreConflict, syncNow } from '../src/sync/syncService';

const json = (status: number, body?: unknown) =>
  ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;

describe('api client', () => {
  it('sends JSON with the bearer token and returns the body', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(json(200, { user: { id: 1, email: 'a@b.c' } }));
    const api = createApiClient({ baseUrl: 'http://x', fetchImpl });
    await expect(api.me('tok')).resolves.toEqual({ user: { id: 1, email: 'a@b.c' } });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://x/api/me');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('maps server errors to ApiError (409, 401)', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(json(409, { error: { code: 'email-taken', message: 'Email already registered' } }))
      .mockResolvedValueOnce(json(401, { error: { code: 'unauthorized', message: 'Authentication required' } }));
    const api = createApiClient({ baseUrl: 'http://x', fetchImpl });
    await expect(api.register('a@b.c', 'password1')).rejects.toMatchObject({ status: 409, code: 'email-taken' });
    const err = await api.sync('tok', { changes: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, code: 'unauthorized' });
  });

  it('maps network failures to code "network"', async () => {
    const api = createApiClient({ baseUrl: 'http://x', fetchImpl: jest.fn().mockRejectedValue(new TypeError('Failed to fetch')) });
    await expect(api.login('a@b.c', 'pw')).rejects.toMatchObject({ status: 0, code: 'network' });
  });

  it('handles 204 responses', async () => {
    const api = createApiClient({ baseUrl: 'http://x', fetchImpl: jest.fn().mockResolvedValue(json(204)) });
    await expect(api.logout('tok')).resolves.toBeUndefined();
  });
});

/** Minimal in-memory stand-in for POST /api/sync (newest updatedAt wins, seq cursor). */
function fakeServer() {
  const store = new Map<string, { c: string; r: any; seq: number }>();
  let seq = 0;
  const requests: SyncRequest[] = [];
  const conflicts: SyncResponse['conflicts'] = [];
  const sync = jest.fn(async (_token: string, body: SyncRequest): Promise<SyncResponse> => {
    requests.push(JSON.parse(JSON.stringify(body)));
    seq++;
    for (const [c, list] of Object.entries(body.changes)) for (const r of list ?? []) {
      const cur = store.get(`${c}/${r.id}`);
      if (cur && cur.r.updatedAt >= r.updatedAt) {
        if (JSON.stringify(cur.r) !== JSON.stringify(r)) conflicts.push({ collection: c, id: r.id, kept: cur.r, discarded: r });
        continue;
      }
      store.set(`${c}/${r.id}`, { c, r, seq });
    }
    const since = body.since ? Number(body.since) : 0;
    const changes: Record<string, any[]> = {};
    for (const x of store.values()) if (x.seq > since) (changes[x.c] ??= []).push(x.r);
    const out = conflicts.splice(0);
    return { serverTime: new Date().toISOString(), cursor: String(seq), changes, conflicts: out };
  });
  const put = (c: string, r: any) => store.set(`${c}/${r.id}`, { c, r, seq: ++seq });
  return { api: { sync } as unknown as ApiClient, requests, put };
}

const bw = (id: string, weightKg: number, updatedAt: string): BodyweightEntry => ({ id, date: '2026-11-01', weightKg, updatedAt });

describe('syncNow', () => {
  it('first sync pushes everything and stores the cursor; second pushes only changes and sends since', async () => {
    const repo = await Repository.load(createMemoryStorage());
    await repo.upsertMany('bodyweights', [bw('a', 80, '2026-11-01T10:00:00.000Z'), bw('b', 81, '2026-11-02T10:00:00.000Z')]);
    const srv = fakeServer();
    const first = await syncNow(repo, srv.api, 'tok');
    expect(first.pushed).toBe(2);
    expect(srv.requests[0].since).toBeUndefined();
    expect(srv.requests[0].changes.bodyweights).toHaveLength(2);
    const cursor = repo.getSyncState().cursor;
    expect(cursor).toBe('1');
    expect(repo.getSyncState().lastSyncAt).toBeTruthy();
    expect(hasLocalChanges(repo)).toBe(false);

    await repo.upsert('bodyweights', bw('c', 82, new Date().toISOString()));
    expect(hasLocalChanges(repo)).toBe(true);
    const second = await syncNow(repo, srv.api, 'tok');
    expect(srv.requests[1].since).toBe(cursor);
    expect(srv.requests[1].changes.bodyweights!.map((r) => r.id)).toEqual(['c']);
    expect(second.pushed).toBe(1);
  });

  it('never pushes built-in exercises', async () => {
    const repo = await Repository.load(createMemoryStorage());
    const custom: Exercise = { id: 'my', name: 'My lift', muscleGroup: BUILT_IN_EXERCISES[0].muscleGroup, builtIn: false, updatedAt: new Date().toISOString() };
    await repo.upsertMany('exercises', [{ ...BUILT_IN_EXERCISES[0], deleted: true, updatedAt: new Date().toISOString() }, custom]);
    const srv = fakeServer();
    await syncNow(repo, srv.api, 'tok');
    expect(srv.requests[0].changes.exercises!.map((r) => r.id)).toEqual(['my']);
  });

  it('merges pulled records into the repository and logs a conflict where the local version lost', async () => {
    const repo = await Repository.load(createMemoryStorage());
    const srv = fakeServer();
    srv.put('bodyweights', bw('remote', 90, '2026-11-03T10:00:00.000Z'));
    srv.put('bodyweights', bw('x', 70, '2030-01-01T00:00:00.000Z'));
    await repo.upsert('bodyweights', bw('x', 75, '2026-11-01T00:00:00.000Z'));
    const res = await syncNow(repo, srv.api, 'tok');
    expect(repo.get('bodyweights', 'remote')?.weightKg).toBe(90);
    expect(repo.get('bodyweights', 'x')?.weightKg).toBe(70);
    expect(res.conflicts).toBe(1);
    const log = getConflictLog(repo);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ collection: 'bodyweights', id: 'x', discarded: { weightKg: 75 }, kept: { weightKg: 70 } });
  });

  it('leaves local data untouched when the request fails', async () => {
    const repo = await Repository.load(createMemoryStorage());
    await repo.upsert('bodyweights', bw('a', 80, new Date().toISOString()));
    const api = { sync: jest.fn().mockRejectedValue(new ApiError(0, 'network', 'offline')) } as unknown as ApiClient;
    await expect(syncNow(repo, api, 'tok')).rejects.toMatchObject({ code: 'network' });
    expect(repo.list('bodyweights')).toHaveLength(1);
    expect(repo.getSyncState().cursor).toBeUndefined();
    expect(hasLocalChanges(repo)).toBe(true);
  });

  it('after forgetting the account, the next sync sends no since and pushes everything (account switch)', async () => {
    const repo = await Repository.load(createMemoryStorage());
    await repo.upsertMany('bodyweights', [bw('a', 80, '2026-11-01T10:00:00.000Z'), bw('b', 81, '2026-11-02T10:00:00.000Z')]);
    const srv = fakeServer();
    srv.put('bodyweights', bw('x', 70, '2030-01-01T00:00:00.000Z'));
    await repo.upsert('bodyweights', bw('x', 75, '2026-11-01T00:00:00.000Z'));
    await syncNow(repo, srv.api, 'tok');
    expect(getConflictLog(repo)).toHaveLength(1);
    await forgetSyncAccount(repo);
    expect(getConflictLog(repo)).toHaveLength(0);
    expect(repo.getSyncState().cursor).toBeUndefined();
    const other = fakeServer();
    await syncNow(repo, other.api, 'tok2');
    expect(other.requests[0].since).toBeUndefined();
    expect(other.requests[0].changes.bodyweights!.map((r) => r.id).sort()).toEqual(['a', 'b', 'x']);
  });

  it('restores a discarded conflict version with a fresh updatedAt so it wins on the next sync', async () => {
    const repo = await Repository.load(createMemoryStorage());
    const srv = fakeServer();
    srv.put('bodyweights', bw('x', 70, '2030-01-01T00:00:00.000Z'));
    await repo.upsert('bodyweights', bw('x', 75, '2026-11-01T00:00:00.000Z'));
    await syncNow(repo, srv.api, 'tok');
    const [entry] = getConflictLog(repo);
    await restoreConflict(repo, entry);
    expect(getConflictLog(repo)).toHaveLength(0);
    const restored = repo.get('bodyweights', 'x')!;
    expect(restored.weightKg).toBe(75);
    expect(restored.updatedAt > entry.kept.updatedAt).toBe(true); // newer than the version that won
    expect(hasLocalChanges(repo)).toBe(true);
  });
});
