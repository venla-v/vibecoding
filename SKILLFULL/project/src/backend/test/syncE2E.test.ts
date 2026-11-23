/**
 * End-to-end: two devices (core GymDatabase on node:sqlite) syncing through the real Express app over
 * real HTTP (app.listen(0) + global fetch) with AuthApiClient + HttpSyncTransport (acceptance criterion 2).
 */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AuthApiClient,
  AutoSync,
  exerciseProgressSeries,
  fixedClock,
  HttpSyncTransport,
  MemoryTokenStore,
  openGymDatabase,
  setClock,
  SyncClient,
  workoutCount,
  type FinishedWorkout,
  type GymDatabase,
  type PullOptions,
  type PullResponse,
  type PushRequest,
  type PushResponse,
  type SessionDetail,
  type SyncTransport,
} from '@gym/core';
import { openNodeSqliteDriver, type NodeSqliteDriver } from '@gym/core/node-sqlite';
import { makeTestContext, type TestContext } from './helpers.js';

const BENCH = 'builtin-bench-press';
const T0 = Date.UTC(2026, 2, 2, 17, 0, 0);

/** Wraps a transport and simulates losing the connection. */
class FlakyTransport implements SyncTransport {
  online = true;
  constructor(private readonly inner: SyncTransport) {}
  push(req: PushRequest): Promise<PushResponse> {
    if (!this.online) return Promise.reject(new TypeError('Network request failed'));
    return this.inner.push(req);
  }
  pull(since: number, limit: number, opts?: PullOptions): Promise<PullResponse> {
    if (!this.online) return Promise.reject(new TypeError('Network request failed'));
    return this.inner.pull(since, limit, opts);
  }
}

interface Device {
  db: GymDatabase;
  auth: AuthApiClient;
  transport: FlakyTransport;
  sync: SyncClient;
}

function toFinished(details: SessionDetail[]): FinishedWorkout[] {
  return details.map((d) => ({ session: d, exercises: d.exercises.map((e) => ({ sessionExercise: e, sets: e.sets })) }));
}

let ctx: TestContext;
let server: Server;
let baseUrl: string;
const drivers: NodeSqliteDriver[] = [];
const clock = fixedClock(T0);

function device(): Device {
  const driver = openNodeSqliteDriver(':memory:');
  drivers.push(driver);
  const db = openGymDatabase(driver);
  const auth = new AuthApiClient({ baseUrl, tokenStore: new MemoryTokenStore() });
  const transport = new FlakyTransport(
    new HttpSyncTransport({
      baseUrl,
      getAccessToken: () => auth.getAccessToken(),
      refreshAccessToken: () => auth.refreshAccessToken(),
    }),
  );
  return { db, auth, transport, sync: new SyncClient(db, transport) };
}

beforeEach(async () => {
  setClock(clock);
  clock.set(T0);
  ctx = await makeTestContext();
  ctx.clock.t = T0;
  server = ctx.app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', () => r()));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  setClock();
  await new Promise<void>((r) => server.close(() => r()));
  while (drivers.length) drivers.pop()!.close();
});

describe('sync end-to-end (two devices, real HTTP)', () => {
  it('a workout logged offline on device A shows up in history and statistics on device B', async () => {
    const A = device();
    await A.auth.register('lifter@example.com', 'correct horse');

    // A creates a template while online and syncs it.
    const tpl = A.db.templates.create('Push Day', [BENCH]);
    await A.sync.sync();
    expect(A.db.syncState.countDirty()).toBe(0);

    // A loses the connection and logs a whole workout.
    const auto = new AutoSync(A.sync, { intervalMs: 0, debounceMs: 5, isEnabled: () => true });
    auto.onConnectivityChange(false);
    A.transport.online = false;
    clock.advance(60_000);
    const session = A.db.workouts.startFromTemplate(tpl.id);
    const sets = session.exercises[0]!.sets;
    expect(sets.length).toBeGreaterThan(0);
    for (const [i, s] of sets.entries()) {
      clock.advance(90_000);
      A.db.workouts.updateSet(s.id, { reps: 5, weightKg: 100 + i * 2.5, completed: true });
      auto.notifyLocalChange();
    }
    clock.advance(60_000);
    A.db.workouts.finish(session.id);
    await expect(A.sync.sync()).rejects.toThrow('Network request failed'); // a manual attempt fails...
    expect(A.db.syncState.countDirty()).toBeGreaterThan(0); // ...and nothing is lost
    expect(A.db.history.listSessions()).toHaveLength(1);
    expect(auto.getStatus().state).toBe('offline');

    // Back online: AutoSync pushes everything.
    A.transport.online = true;
    auto.onConnectivityChange(true);
    await auto.syncNow();
    expect(auto.getStatus()).toMatchObject({ state: 'idle', lastError: null });
    expect(A.db.syncState.countDirty()).toBe(0);
    auto.stop();

    // Device B signs in to the same account and syncs.
    const B = device();
    await B.auth.login('lifter@example.com', 'correct horse');
    const summary = await B.sync.sync();
    expect(summary.applied).toBeGreaterThan(0);
    expect(summary.conflicts).toEqual([]);

    const history = B.db.history.listSessions();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ id: session.id, name: 'Push Day', completedSetCount: sets.length });
    expect(B.db.templates.list().map((t) => t.name)).toEqual(['Push Day']);

    const finished = toFinished(B.db.history.listFinishedDetails());
    expect(workoutCount(finished, { from: T0 - 86_400_000, to: T0 + 86_400_000 })).toBe(1);
    const progress = exerciseProgressSeries(finished, BENCH);
    expect(progress).toHaveLength(1);
    expect(progress[0]).toMatchObject({ topSetWeightKg: 100 + (sets.length - 1) * 2.5, topSetReps: 5 });
    // B's view matches A's
    expect(toFinished(B.db.history.listFinishedDetails())).toEqual(toFinished(A.db.history.listFinishedDetails()));
  });

  it('concurrent edits of the same set: the later edit wins on both devices and the loser is recorded', async () => {
    const A = device();
    const B = device();
    await A.auth.register('pair@example.com', 'correct horse');
    await B.auth.login('pair@example.com', 'correct horse');

    const s = A.db.workouts.startEmpty('Legs');
    const se = A.db.workouts.addExercise(s.id, BENCH);
    const setId = se.sets[0]!.id;
    A.db.workouts.updateSet(setId, { reps: 5, weightKg: 80, completed: true });
    A.db.workouts.finish(s.id);
    await A.sync.sync();
    await B.sync.sync();
    expect(B.db.workouts.listSets(se.id)[0]!.weightKg).toBe(80);

    // Both edit the same set while not syncing; B edits later.
    clock.advance(1_000);
    A.db.workouts.updateSet(setId, { weightKg: 90 });
    clock.advance(1_000);
    B.db.workouts.updateSet(setId, { weightKg: 95 });

    await A.sync.sync(); // A's (older) edit reaches the server first
    const bSummary = await B.sync.sync(); // B's newer edit wins, A's version is kept as conflict
    expect(bSummary.conflicts).toMatchObject([
      { tableName: 'sets', recordId: setId, source: 'push', winner: 'local', losingRow: { weightKg: 90 } },
    ]);
    await A.sync.sync();
    expect(A.db.workouts.listSets(se.id)[0]!.weightKg).toBe(95);
    expect(B.db.workouts.listSets(se.id)[0]!.weightKg).toBe(95);

    // Reverse order of syncing: A edits later but syncs last -> A's edit still wins (LWW by updatedAt).
    clock.advance(1_000);
    B.db.workouts.updateSet(setId, { reps: 6 });
    clock.advance(1_000);
    A.db.workouts.updateSet(setId, { reps: 7 });
    await B.sync.sync();
    const aSummary = await A.sync.sync();
    expect(aSummary.conflicts).toMatchObject([{ recordId: setId, winner: 'local', losingRow: { reps: 6 } }]);
    await B.sync.sync();
    expect(A.db.workouts.listSets(se.id)[0]).toMatchObject({ reps: 7, weightKg: 95 });
    expect(B.db.workouts.listSets(se.id)[0]).toMatchObject({ reps: 7, weightKg: 95 });

    // An edit older than the server's version is rejected and recorded on the pushing device.
    const stale = A.db.store.get('sets', setId)!;
    A.db.changes.upsertRaw('sets', { ...stale, reps: 1, updatedAt: stale.updatedAt - 10_000 }, { onlyIfNewer: false });
    const staleSummary = await A.sync.sync();
    expect(staleSummary.conflicts).toMatchObject([{ recordId: setId, source: 'push', winner: 'remote', losingRow: { reps: 1 } }]);
    // ...and the device adopts the server's winning version right away
    expect(A.db.workouts.listSets(se.id)[0]).toMatchObject({ reps: 7, weightKg: 95 });
    expect(A.db.syncState.countDirty()).toBe(0);

    // The server keeps every losing version (export shows them).
    const exp = await fetch(`${baseUrl}/sync/export`, {
      headers: { Authorization: `Bearer ${await A.auth.getAccessToken()}` },
    }).then((r) => r.json() as Promise<{ conflicts: { recordId: string; losingRow: { weightKg: number; reps: number } }[] }>);
    expect(exp.conflicts.filter((c) => c.recordId === setId).map((c) => [c.losingRow.weightKg, c.losingRow.reps])).toEqual([
      [90, 5],
      [95, 6],
      [95, 1],
    ]);
  });

  it('a fresh device does not overwrite synced settings with its defaults (T-016)', async () => {
    const A = device();
    await A.auth.register('settings@example.com', 'correct horse');
    A.db.settings.update({ unit: 'lb', defaultRestSeconds: 180 });
    await A.sync.sync();
    clock.advance(60_000);

    // Device B: the app reads settings on launch (creating the default row) before signing in.
    const B = device();
    expect(B.db.settings.get()).toMatchObject({ unit: 'kg', defaultRestSeconds: 90 });
    await B.auth.login('settings@example.com', 'correct horse');
    const sb = await B.sync.sync();
    expect(sb.conflicts).toEqual([]);
    expect(B.db.settings.get()).toMatchObject({ unit: 'lb', defaultRestSeconds: 180 });
    await A.sync.sync();
    expect(A.db.settings.get()).toMatchObject({ unit: 'lb', defaultRestSeconds: 180 });

    // A later real edit on B still propagates.
    clock.advance(60_000);
    B.db.settings.update({ defaultRestSeconds: 120 });
    await B.sync.sync();
    await A.sync.sync();
    expect(A.db.settings.get()).toMatchObject({ unit: 'lb', defaultRestSeconds: 120 });
  });

  it('account deletion through the API client removes server data; local wipe is available', async () => {
    const A = device();
    await A.auth.register('gone@example.com', 'correct horse');
    A.db.templates.create('Temp');
    await A.sync.sync();
    await A.auth.deleteAccount('correct horse');
    A.db.deleteAllLocalData();
    expect(await A.auth.isSignedIn()).toBe(false);
    expect(A.db.templates.list()).toEqual([]);
    expect(ctx.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sync_records')!.n).toBe(0);
  });
});
