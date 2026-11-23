import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { db, resetDb } from '../data/db';
import { getMeta, listTemplates, saveTemplate, setMeta, type SyncRecord } from '../data/repo';
import { createApi } from './api';
import { ACCOUNT_KEY, CURSOR_KEY, createSyncEngine, STATE_KEY, type SyncState } from './syncEngine';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
type SyncBody = { cursor: number | null; changes: SyncRecord[] };
const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string) as SyncBody;

function engineWith(handler: (b: SyncBody) => Response | Promise<Response>) {
  const fetchFn = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => handler(JSON.parse(init!.body as string)));
  const engine = createSyncEngine({ api: createApi(fetchFn as typeof fetch, ''), now: () => new Date('2026-11-19T10:00:00Z') });
  return { fetchFn, engine };
}

const remoteTemplate = (id: string, name: string): SyncRecord => ({
  table: 'templates', id, updatedAt: '2026-11-01T00:00:00.000Z', deleted: false, data: { id, name, exercises: [] },
});

beforeEach(async () => {
  await resetDb();
  await setMeta(ACCOUNT_KEY, { token: 'tok', email: 'a@b.c' });
});

it('does nothing when signed out', async () => {
  await db.meta.delete(ACCOUNT_KEY);
  const { fetchFn, engine } = engineWith(() => json({}));
  expect(await engine.syncNow()).toBe('signedOut');
  expect(fetchFn).not.toHaveBeenCalled();
});

it('pushes pending changes, clears the outbox, applies pulled changes and stores the cursor', async () => {
  await saveTemplate({ name: 'Push day', exercises: [] });
  const { fetchFn, engine } = engineWith(() => json({ cursor: 7, changes: [remoteTemplate('r1', 'Pull day')], conflicts: [] }));

  expect(await engine.syncNow()).toBe('ok');
  const sent = bodyOf(fetchFn.mock.calls[0]);
  expect(sent.cursor).toBeNull();
  expect(sent.changes.map((c) => (c.data as { name: string }).name)).toEqual(['Push day']);
  expect((fetchFn.mock.calls[0][1] as RequestInit).headers).toMatchObject({ authorization: 'Bearer tok' });
  expect(await db.outbox.count()).toBe(0);
  expect((await listTemplates()).map((t) => t.name)).toEqual(['Pull day', 'Push day']);
  expect(await getMeta(CURSOR_KEY)).toBe(7);
  expect((await getMeta<SyncState>(STATE_KEY))?.lastSyncAt).toBe('2026-11-19T10:00:00.000Z');

  await engine.syncNow();
  expect(bodyOf(fetchFn.mock.calls[1]).cursor).toBe(7);
});

it('keeps the outbox when offline and records the error', async () => {
  await saveTemplate({ name: 'Legs', exercises: [] });
  const { engine } = engineWith(() => Promise.reject(new TypeError('Failed to fetch')));
  expect(await engine.syncNow()).toBe('offline');
  expect(await db.outbox.count()).toBe(1);
  expect((await getMeta<SyncState>(STATE_KEY))?.lastError).toBe('offline');
});

it('signs out on 401 but keeps local data', async () => {
  await saveTemplate({ name: 'Legs', exercises: [] });
  const { engine } = engineWith(() => json({ error: 'not authenticated' }, 401));
  expect(await engine.syncNow()).toBe('expired');
  expect(await getMeta(ACCOUNT_KEY)).toBeUndefined();
  expect((await getMeta<SyncState>(STATE_KEY))?.lastError).toBe('expired');
  expect((await listTemplates()).map((t) => t.name)).toEqual(['Legs']);
  expect(await db.outbox.count()).toBe(1);
});

it('records conflicts and adds them up across syncs', async () => {
  const conflicts = [{ table: 'templates', id: 'x', kept: 'server' }, { table: 'templates', id: 'y', kept: 'client' }];
  const { engine } = engineWith(() => json({ cursor: 1, changes: [], conflicts }));
  await engine.syncNow();
  await engine.syncNow();
  expect((await getMeta<SyncState>(STATE_KEY))?.conflicts).toEqual({ server: 2, client: 2 });
});

it('keeps a change made while the sync was running in the outbox', async () => {
  const t = await saveTemplate({ name: 'Old', exercises: [] });
  const { engine } = engineWith(async () => {
    await new Promise((r) => setTimeout(r, 5)); // updatedAt must differ
    await saveTemplate({ ...t, name: 'New' });
    return json({ cursor: 1, changes: [], conflicts: [] });
  });
  await engine.syncNow();
  expect(await db.outbox.count()).toBe(1);
});

it('pushes in batches', async () => {
  for (const n of ['a', 'b', 'c']) await saveTemplate({ name: n, exercises: [] });
  let cursor = 0;
  const fetchFn = vi.fn(async () => json({ cursor: ++cursor, changes: [], conflicts: [] }));
  const engine = createSyncEngine({ api: createApi(fetchFn as typeof fetch, ''), batchSize: 2 });
  await engine.syncNow();
  expect(fetchFn.mock.calls.map((c) => bodyOf(c as unknown[]).changes.length)).toEqual([2, 1]);
  expect(bodyOf(fetchFn.mock.calls[1] as unknown[]).cursor).toBe(1);
  expect(await db.outbox.count()).toBe(0);
});

it('never runs two syncs at the same time', async () => {
  let release!: () => void;
  const { fetchFn, engine } = engineWith(() => new Promise((r) => (release = () => r(json({ cursor: 1, changes: [], conflicts: [] })))));
  const a = engine.syncNow();
  const b = engine.syncNow();
  expect(b).toBe(a);
  await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
  release();
  await a;
  expect(fetchFn).toHaveBeenCalledTimes(1);
});
