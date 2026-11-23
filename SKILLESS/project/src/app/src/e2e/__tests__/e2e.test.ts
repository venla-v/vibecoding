/**
 * @jest-environment ./e2e/jestNodeFetchEnvironment.js
 *
 * End-to-end test (T-013): the REAL app modules (zustand store + actions, ApiClient, SyncEngine,
 * AccountService, local CSV export) against the REAL backend (src/backend, started in a child
 * process with a temporary SQLite file) over real HTTP (Node's global fetch).
 *
 * Covers acceptance criteria 2, 3 and 6 and FR-17/18/19, FR-31, FR-34, FR-35, NFR-12, NFR-14,
 * NFR-31, TR-9. The scenarios build on each other and run in order.
 */
import { DatabaseSync } from 'node:sqlite';
import { computeWorkoutStats, getLastPerformance, type WorkoutSession } from '@workout/core';
import { ApiClient, ApiError, MemorySessionStorage } from '@/api';
import { AccountService } from '@/account';
import { SyncEngine } from '@/sync';
import { buildLocalCsvExport } from '@/export';
import {
  MemoryStorage,
  createAppStore,
  selectActiveSession,
  selectAllSessions,
  selectHistory,
  selectTemplates,
  type AppStore,
} from '@/store';
import { startBackend, type RunningBackend } from '../backend';

jest.setTimeout(60000);

/** Node's real fetch (see e2e/jestNodeFetchEnvironment.js); the global one is replaced by Expo's. */
const nodeFetch = (globalThis as unknown as { __nodeFetch: typeof fetch }).__nodeFetch;

const BENCH = 'bi-bench-press';
const ROW = 'bi-barbell-row';
const EMAIL = 'e2e@example.com';
const PASSWORD = 'e2e-password-1';

/** One shared, strictly increasing clock for both devices (1 s per operation, starting 2 h ago). */
let clock = Date.now() - 2 * 3600_000;
const ctx = () => ({ now: (clock += 1000) });
const statsNow = () => clock + 60_000;

let backend: RunningBackend;

async function device(id: string): Promise<AppStore> {
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0, ctx, newDeviceId: () => id });
  await store.getState().actions.hydrate();
  return store;
}

function account(store: AppStore, sessionStorage = new MemorySessionStorage()) {
  return new AccountService({
    store,
    sessionStorage,
    autoSync: false, // the test triggers syncs explicitly
    api: (hooks) => new ApiClient({ baseUrl: backend.baseUrl, dev: true, fetch: nodeFetch, ...hooks }),
  });
}

function stats(store: AppStore) {
  return computeWorkoutStats(selectAllSessions(store.getState()), { range: 'all', now: statsNow(), utcOffsetMinutes: 0 });
}

/** Strip device-local sync metadata so records from two devices can be compared. */
function comparable(s: WorkoutSession) {
  const { deviceId: _d, ...rest } = s as WorkoutSession & { deviceId?: string };
  return rest;
}

function dbRowCounts(userId: string): Record<string, number> {
  const db = new DatabaseSync(backend.dbPath, { readOnly: true });
  try {
    const count = (sql: string) => Number((db.prepare(sql).get(userId) as { n: number }).n);
    return {
      users: count('SELECT COUNT(*) AS n FROM users WHERE id = ?'),
      sessions: count('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?'),
      sync_state: count('SELECT COUNT(*) AS n FROM sync_state WHERE user_id = ?'),
      sync_records: count('SELECT COUNT(*) AS n FROM sync_records WHERE user_id = ?'),
      sync_conflicts: count('SELECT COUNT(*) AS n FROM sync_conflicts WHERE user_id = ?'),
    };
  } finally {
    db.close();
  }
}

beforeAll(async () => {
  backend = await startBackend();
});

afterAll(async () => {
  await backend?.stop();
});

describe('E2E: app + sync against the real backend', () => {
  let a: AppStore;
  let b: AppStore;
  let accA: AccountService;
  let accB: AccountService;
  let sessionStorageA: MemorySessionStorage;
  let templateId: string;
  let workoutA: WorkoutSession;
  let userId: string;
  let tokenA: string;

  it('backend is reachable over HTTP', async () => {
    const res = await nodeFetch(`${backend.baseUrl}/api/v1/health`);
    expect(res.status).toBe(200);
  });

  it('1. device A without account: template → workout → history and stats, fully offline (FR-31, NFR-12)', async () => {
    a = await device('device-a');
    const act = a.getState().actions;
    const template = act.createTemplate('Push day', [BENCH, ROW]);
    templateId = template.id;
    const benchTe = a.getState().data.templates[templateId]!.exercises[0]!;
    act.setTemplateExerciseTargets(templateId, benchTe.id, { plannedSets: 3, targetReps: 8, targetWeightKg: 60 });

    const started = act.startWorkoutFromTemplate(templateId);
    const session = () => a.getState().data.sessions[started.id]!;
    expect(session().exercises.map((e) => e.exerciseId)).toEqual([BENCH, ROW]);
    const bench = session().exercises[0]!;
    expect(bench.sets).toHaveLength(3);
    const weights = [60, 62.5, 65];
    bench.sets.forEach((set, i) => {
      act.updateSet(started.id, bench.id, set.id, { reps: 8 - i, weightKg: weights[i]! });
      act.setSetCompleted(started.id, bench.id, set.id, true);
    });
    const row = session().exercises[1]!;
    act.updateSet(started.id, row.id, row.sets[0]!.id, { reps: 10, weightKg: 50 });
    act.setSetCompleted(started.id, row.id, row.sets[0]!.id, true);
    workoutA = act.finishWorkout(started.id);

    expect(selectActiveSession(a.getState())).toBeUndefined();
    expect(selectHistory(a.getState()).map((s) => s.id)).toEqual([started.id]);
    const st = stats(a);
    expect(st.totals.workouts).toBe(1);
    expect(st.totals.sets).toBe(4);
    expect(st.totals.reps).toBe(8 + 7 + 6 + 10);

    // Sync with an unreachable server: the engine reports "offline", nothing is lost, all stays dirty.
    const deadApi = new ApiClient({ baseUrl: 'http://127.0.0.1:9', dev: true, fetch: nodeFetch, getToken: () => 'x', timeoutMs: 3000 });
    const engine = new SyncEngine({ store: a, api: deadApi });
    const out = await engine.syncNow();
    expect(out.ok).toBe(false);
    expect(engine.status.phase).toBe('offline');
    expect(Object.keys(a.getState().sync.dirty)).toEqual(
      expect.arrayContaining([`templates:${templateId}`, `sessions:${started.id}`]),
    );
    expect(selectHistory(a.getState())).toHaveLength(1);
  });

  it('2. register on A uploads offline data; device B signs in and sees identical data and stats (AC-2, NFR-31)', async () => {
    sessionStorageA = new MemorySessionStorage();
    accA = account(a, sessionStorageA);
    await accA.init();
    await accA.register(EMAIL, PASSWORD);
    expect(accA.getSnapshot().status).toBe('signedIn');
    userId = accA.getSnapshot().user!.id;
    tokenA = accA.token!;
    const outA = await accA.syncNow();
    expect(outA?.ok).toBe(true);
    expect(Object.keys(a.getState().sync.dirty)).toHaveLength(0);

    b = await device('device-b');
    accB = account(b);
    await accB.init();
    await accB.signIn(EMAIL, PASSWORD);
    const outB = await accB.syncNow();
    expect(outB?.ok).toBe(true);

    expect(selectTemplates(b.getState()).map((t) => [t.id, t.name])).toEqual([[templateId, 'Push day']]);
    expect(b.getState().data.templates[templateId]).toEqual(a.getState().data.templates[templateId]);
    const histB = selectHistory(b.getState());
    expect(histB.map((s) => s.id)).toEqual([workoutA.id]);
    expect(comparable(histB[0]!)).toEqual(comparable(a.getState().data.sessions[workoutA.id]!));
    expect(stats(b)).toEqual(stats(a));
  });

  it('3. on B a new workout with the same exercise is pre-filled from A and shows "last time" (AC-3, FR-17/18/19)', async () => {
    const act = b.getState().actions;
    const lastTime = getLastPerformance(selectAllSessions(b.getState()), BENCH)!;
    expect(lastTime.sessionId).toBe(workoutA.id);
    expect(lastTime.sets.map((s) => [s.reps, s.weightKg])).toEqual([
      [8, 60],
      [7, 62.5],
      [6, 65],
    ]);

    const started = act.startWorkoutFromTemplate(templateId);
    const bench = b.getState().data.sessions[started.id]!.exercises.find((e) => e.exerciseId === BENCH)!;
    expect(bench.sets.map((s) => [s.reps, s.weightKg, s.completed])).toEqual([
      [8, 60, false],
      [7, 62.5, false],
      [6, 65, false],
    ]);
    // "Last time" for the running workout still points to A's workout (FR-18).
    const lastForActive = getLastPerformance(selectAllSessions(b.getState()), BENCH, { excludeSessionId: started.id })!;
    expect(lastForActive.sets).toEqual(lastTime.sets);

    // Also via addSessionExercise on an empty workout: same pre-fill.
    act.discardWorkout(started.id);
    const empty = act.startEmptyWorkout({ name: 'Extra' });
    act.addSessionExercise(empty.id, BENCH);
    const added = b.getState().data.sessions[empty.id]!.exercises[0]!;
    expect(added.sets.map((s) => [s.reps, s.weightKg])).toEqual([
      [8, 60],
      [7, 62.5],
      [6, 65],
    ]);
    act.discardWorkout(empty.id);
    await accB.syncNow();
    await accA.syncNow();
    expect(Object.keys(a.getState().sync.dirty)).toHaveLength(0);
    expect(Object.keys(b.getState().sync.dirty)).toHaveLength(0);
  });

  it('4. concurrent offline edits of the same record converge on both devices; the server keeps a conflict (NFR-14)', async () => {
    // Both edit the same template while "offline" (no sync between the edits).
    a.getState().actions.renameTemplate(templateId, 'Push day (A)');
    b.getState().actions.renameTemplate(templateId, 'Push day (B)'); // later edit → wins (last writer wins)

    expect((await accA.syncNow())?.ok).toBe(true);
    expect((await accB.syncNow())?.ok).toBe(true);
    expect((await accA.syncNow())?.ok).toBe(true);

    const tA = a.getState().data.templates[templateId]!;
    const tB = b.getState().data.templates[templateId]!;
    expect(tA.name).toBe('Push day (B)');
    expect(tB).toEqual(tA);
    expect(Object.keys(a.getState().sync.dirty)).toHaveLength(0);
    expect(Object.keys(b.getState().sync.dirty)).toHaveLength(0);

    // The losing version is kept by the server, nothing is lost silently.
    const { conflicts } = await accA.api.conflicts();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ collection: 'templates', id: templateId });
    expect(JSON.stringify(conflicts[0])).toContain('Push day (A)');
    expect(accA.getSnapshot().sync.conflicts).toBe(1);
  });

  it('5. export (FR-34), then account deletion removes server and local data (FR-35, TR-9, AC-6)', async () => {
    // Server JSON export contains the workout.
    const json = await accA.exportServerJson();
    const serverSessions = (json.records as Record<string, { id: string; data?: WorkoutSession }[]>).sessions ?? [];
    const exported = serverSessions.find((r) => r.id === workoutA.id);
    expect(exported).toBeDefined();
    expect(JSON.stringify(exported)).toContain(BENCH);
    // Server CSV export and local CSV export contain the workout's sets.
    const serverCsv = await accA.api.exportCsv('kg');
    const serverWorkouts = serverCsv.files.find((f) => f.filename.startsWith('workouts'))!;
    const localCsv = buildLocalCsvExport(a.getState());
    const localWorkouts = localCsv.files.find((f) => f.filename.startsWith('workouts'))!;
    for (const content of [serverWorkouts.content, localWorkouts.content]) {
      expect(content).toContain(workoutA.id);
      expect(content).toContain('Bench Press');
      expect(content).toContain('62.5');
    }

    // Rows exist before deletion.
    const before = dbRowCounts(userId);
    expect(before.users).toBe(1);
    expect(before.sync_records).toBeGreaterThan(0);
    expect(before.sync_conflicts).toBe(1);

    // Wrong password: nothing is deleted.
    await expect(accA.deleteAccount({ password: 'not-the-password' })).rejects.toBeInstanceOf(ApiError);
    expect(dbRowCounts(userId).users).toBe(1);

    await accA.deleteAccount({ password: PASSWORD });

    // Server: every row of the user is gone (cascade), old token and login no longer work.
    expect(dbRowCounts(userId)).toEqual({ users: 0, sessions: 0, sync_state: 0, sync_records: 0, sync_conflicts: 0 });
    const me = await nodeFetch(`${backend.baseUrl}/api/v1/me`, { headers: { Authorization: `Bearer ${tokenA}` } });
    expect(me.status).toBe(401);
    const login = await nodeFetch(`${backend.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    expect(login.status).toBe(401);

    // Device A: signed out, local data cleared, session storage empty.
    expect(accA.getSnapshot().status).toBe('signedOut');
    expect(selectTemplates(a.getState())).toHaveLength(0);
    expect(selectHistory(a.getState())).toHaveLength(0);
    expect(Object.keys(a.getState().data.sessions)).toHaveLength(0);
    expect(await sessionStorageA.load()).toBeNull();

    // Device B's session was revoked by the deletion: its next sync ends the session (NFR-22),
    // its local copy stays on the device.
    await accB.syncNow();
    expect(accB.getSnapshot().status).toBe('signedOut');
    expect(accB.getSnapshot().notice).toBe('sessionExpired');
  });
});
