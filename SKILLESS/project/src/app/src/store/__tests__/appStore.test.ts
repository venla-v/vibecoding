import { BUILT_IN_EXERCISES, sequentialIdGenerator, syncKey } from '@workout/core';
import { AppStoreError, createAppStore, type AppStore } from '../appStore';
import { MemoryStorage, type StorageAdapter } from '../storage';
import { SYNC_KEY, recordKey } from '../persistence';
import { selectActiveSession, selectBodyweight, selectHistory, selectSettings, selectTemplates } from '../selectors';

const bench = BUILT_IN_EXERCISES.find((e) => e.name.toLowerCase().includes('bench'))!.id;
const squat = BUILT_IN_EXERCISES.find((e) => e.name.toLowerCase().includes('squat'))!.id;

function makeClock(start = Date.parse('2026-11-01T10:00:00.000Z')) {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

async function makeStore(storage = new MemoryStorage(), opts: { debounceMs?: number; prefix?: string } = {}) {
  const clock = makeClock();
  const newId = sequentialIdGenerator(opts.prefix ?? 'id-');
  const store = createAppStore({
    storage,
    ctx: () => ({ now: clock.now(), newId }),
    debounceMs: opts.debounceMs ?? 100,
    retryMs: 10,
    newDeviceId: () => 'device-A',
  });
  await store.getState().actions.hydrate();
  return { store, storage, clock, actions: store.getState().actions };
}

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

async function reopen(storage: MemoryStorage): Promise<AppStore> {
  const store = createAppStore({ storage, newDeviceId: () => 'device-B', ctx: { newId: sequentialIdGenerator('re-') } });
  await store.getState().actions.hydrate();
  return store;
}

describe('app store: loading', () => {
  it('starts with defaults, creates a deviceId and persists it', async () => {
    const { store, storage } = await makeStore();
    await store.getState().actions.flush();
    const s = store.getState();
    expect(s.status).toBe('ready');
    expect(s.sync.deviceId).toBe('device-A');
    expect(selectSettings(s)).toMatchObject({ units: 'kg', theme: 'system', restTimerSeconds: 90 });
    // untouched defaults are not dirty (a server copy must win on first sync)
    expect(s.sync.dirty).toEqual({});
    expect(storage.map.has(SYNC_KEY)).toBe(true);
    const again = await reopen(storage);
    expect(again.getState().sync.deviceId).toBe('device-A');
  });

  it('rejects mutations before data is loaded', () => {
    const store = createAppStore({ storage: new MemoryStorage() });
    expect(() => store.getState().actions.createTemplate('A')).toThrow(AppStoreError);
  });

  it('reports a load error when storage fails, and can retry', async () => {
    const storage = new MemoryStorage();
    const failing: StorageAdapter = {
      getAllKeys: jest.fn<Promise<readonly string[]>, []>().mockRejectedValueOnce(new Error('disk')).mockResolvedValue([]),
      multiGet: (k) => storage.multiGet(k),
      multiSet: (e) => storage.multiSet(e),
      multiRemove: (k) => storage.multiRemove(k),
    };
    const store = createAppStore({ storage: failing });
    await store.getState().actions.hydrate();
    expect(store.getState().status).toBe('error');
    expect(store.getState().loadError).toBe('disk');
    await store.getState().actions.hydrate();
    expect(store.getState().status).toBe('ready');
  });
});

describe('app store: persistence round trip', () => {
  it('restores templates, exercises, bodyweight and settings after restart', async () => {
    const { store, storage, actions } = await makeStore();
    const custom = actions.addCustomExercise({ name: 'Landmine press', muscleGroup: 'shoulders' });
    const t = actions.createTemplate('Push day', [bench]);
    actions.addTemplateExercise(t.id, custom.id, { plannedSets: 4, targetReps: 8 });
    actions.moveTemplateExercise(t.id, 1, 0);
    actions.logBodyweight({ date: '2026-11-01', weightKg: 80.5 });
    actions.updateSettings({ units: 'lb', restTimerSeconds: 120 });
    await actions.flush();

    const restored = (await reopen(storage)).getState();
    expect(restored.data).toEqual(store.getState().data);
    expect(restored.sync).toEqual(store.getState().sync);
    expect(selectTemplates(restored)[0]!.exercises.map((e) => e.exerciseId)).toEqual([custom.id, bench]);
    expect(selectBodyweight(restored)).toHaveLength(1);
    expect(selectSettings(restored).units).toBe('lb');
  });

  it('debounces non-workout writes but writes workout changes immediately', async () => {
    const { storage, actions } = await makeStore(new MemoryStorage(), { debounceMs: 10_000 });
    await actions.flush();
    const t = actions.createTemplate('Legs', [squat]);
    await tick(5);
    expect(storage.map.has(recordKey('templates', t.id))).toBe(false); // still debounced
    const s = actions.startEmptyWorkout();
    await tick(5);
    expect(storage.map.has(recordKey('sessions', s.id))).toBe(true); // flushed at once
    await actions.flush();
    expect(storage.map.has(recordKey('templates', t.id))).toBe(true);
  });

  it('keeps retrying failed writes and reports saveError meanwhile', async () => {
    const { store, storage, actions } = await makeStore(new MemoryStorage(), { debounceMs: 0 });
    await actions.flush();
    storage.failWrites = true;
    const s = actions.startEmptyWorkout();
    await tick(5);
    expect(store.getState().saveError).toBe('write failed');
    storage.failWrites = false;
    await tick(30);
    expect(storage.map.has(recordKey('sessions', s.id))).toBe(true);
    expect(store.getState().saveError).toBeUndefined();
  });
});

describe('app store: active workout (FR-13, NFR-13)', () => {
  it('survives an app restart without explicit flush, including unfinished set edits', async () => {
    const { store, storage, actions, clock } = await makeStore();
    const t = actions.createTemplate('Push', [bench]);
    const s = actions.startWorkoutFromTemplate(t.id);
    const se = store.getState().data.sessions[s.id]!.exercises[0]!;
    actions.updateSet(s.id, se.id, se.sets[0]!.id, { reps: 7, weightKg: 62.5 });
    actions.setSetCompleted(s.id, se.id, se.sets[0]!.id);
    clock.advance(60_000);
    actions.addSet(s.id, se.id);
    await tick(5); // simulated crash: no flush() call, no background event

    const restored = (await reopen(storage)).getState();
    const active = selectActiveSession(restored)!;
    expect(active.id).toBe(s.id);
    expect(active.endedAt).toBeUndefined();
    const sets = active.exercises[0]!.sets;
    expect(sets[0]).toMatchObject({ reps: 7, weightKg: 62.5, completed: true });
    expect(sets).toHaveLength(4); // 3 planned + 1 added (copies last set)
    expect(sets[3]).toMatchObject({ reps: sets[2]!.reps, weightKg: sets[2]!.weightKg });
  });

  it('allows only one active workout and resumes it via selector', async () => {
    const { store, actions } = await makeStore();
    const s = actions.startEmptyWorkout({ name: 'Morning' });
    expect(selectActiveSession(store.getState())!.id).toBe(s.id);
    expect(() => actions.startEmptyWorkout()).toThrow(expect.objectContaining({ code: 'ACTIVE_WORKOUT_EXISTS' }));
  });

  it('pre-fills from the last finished session (FR-18/19) and finishes into history', async () => {
    const { store, actions, clock } = await makeStore();
    const first = actions.startEmptyWorkout();
    actions.addSessionExercise(first.id, bench);
    const se = store.getState().data.sessions[first.id]!.exercises[0]!;
    actions.updateSet(first.id, se.id, se.sets[0]!.id, { reps: 5, weightKg: 100 });
    actions.addSet(first.id, se.id);
    actions.addSet(first.id, se.id, { reps: 4 });
    clock.advance(3_600_000);
    const finished = actions.finishWorkout(first.id);
    expect(finished.endedAt).toBeDefined();
    expect(selectHistory(store.getState()).map((x) => x.id)).toEqual([first.id]);
    expect(selectActiveSession(store.getState())).toBeUndefined();

    clock.advance(86_400_000);
    const t = actions.createTemplate('Bench day', [bench]);
    const second = actions.startWorkoutFromTemplate(t.id);
    const sets = store.getState().data.sessions[second.id]!.exercises[0]!.sets;
    expect(sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [5, 100],
      [5, 100],
      [4, 100],
    ]);
    // adding the exercise again inside the active session also pre-fills
    actions.addSessionExercise(second.id, bench);
    const added = store.getState().data.sessions[second.id]!.exercises[1]!;
    expect(added.sets.map((x) => x.weightKg)).toEqual([100, 100, 100]);
  });

  it('discard tombstones the session; restoreRecord undoes it (NFR-5)', async () => {
    const { store, actions } = await makeStore();
    const s = actions.startEmptyWorkout();
    const prev = actions.discardWorkout(s.id);
    expect(selectActiveSession(store.getState())).toBeUndefined();
    expect(store.getState().data.sessions[s.id]!.deleted).toBe(true);
    actions.restoreRecord('sessions', prev);
    expect(selectActiveSession(store.getState())!.id).toBe(s.id);
  });

  it('save as template, notes, reorder, remove, delete set', async () => {
    const { store, actions } = await makeStore();
    const s = actions.startEmptyWorkout();
    actions.addSessionExercise(s.id, bench);
    actions.addSessionExercise(s.id, squat);
    actions.moveSessionExercise(s.id, 1, 0);
    let cur = store.getState().data.sessions[s.id]!;
    expect(cur.exercises.map((e) => e.exerciseId)).toEqual([squat, bench]);
    actions.setWorkoutNotes(s.id, 'felt good');
    actions.setExerciseNotes(s.id, cur.exercises[0]!.id, 'deep');
    actions.deleteSet(s.id, cur.exercises[0]!.id, cur.exercises[0]!.sets[0]!.id);
    actions.removeSessionExercise(s.id, cur.exercises[1]!.id);
    cur = store.getState().data.sessions[s.id]!;
    expect(cur.notes).toBe('felt good');
    expect(cur.exercises).toHaveLength(1);
    expect(cur.exercises[0]!.sets).toHaveLength(0);
    const t = actions.saveWorkoutAsTemplate(s.id, 'From empty');
    expect(selectTemplates(store.getState()).map((x) => x.id)).toContain(t.id);
  });
});

describe('app store: sync metadata', () => {
  it('marks every mutated record dirty, including tombstones', async () => {
    const { store, actions } = await makeStore();
    const t = actions.createTemplate('A');
    const copy = actions.duplicateTemplate(t.id);
    actions.deleteTemplate(t.id);
    const bw = actions.logBodyweight({ date: '2026-11-02', weightKg: 81 });
    actions.updateSettings({ theme: 'dark' });
    const dirty = store.getState().sync.dirty;
    expect(dirty).toEqual({
      [syncKey('templates', t.id)]: true,
      [syncKey('templates', copy.id)]: true,
      [syncKey('bodyweight', bw.id)]: true,
      [syncKey('settings', 'settings')]: true,
    });
    expect(store.getState().data.templates[t.id]!.deleted).toBe(true);
    expect(selectTemplates(store.getState()).map((x) => x.id)).toEqual([copy.id]);
  });

  it('applySyncResult replaces data/sync state and persists it; clearAllData keeps deviceId', async () => {
    const { store, storage, actions } = await makeStore();
    const t = actions.createTemplate('A');
    const s = store.getState();
    actions.applySyncResult({ dataset: s.data, state: { ...s.sync, dirty: {}, cursor: 7, baseSeqs: { [syncKey('templates', t.id)]: 3 } } });
    await actions.flush();
    const restored = (await reopen(storage)).getState();
    expect(restored.sync.cursor).toBe(7);
    expect(restored.sync.dirty).toEqual({});

    actions.markAllDirty();
    expect(Object.keys(store.getState().sync.dirty)).toContain(syncKey('templates', t.id));

    await actions.clearAllData();
    expect(storage.map.has(recordKey('templates', t.id))).toBe(false);
    const cleared = (await reopen(storage)).getState();
    expect(selectTemplates(cleared)).toEqual([]);
    expect(cleared.sync).toMatchObject({ deviceId: 'device-A', cursor: 0, dirty: {} });
  });

  it('bodyweight upsert per date, update and delete', async () => {
    const { store, actions } = await makeStore();
    const a = actions.logBodyweight({ date: '2026-11-02', weightKg: 81 });
    const b = actions.logBodyweight({ date: '2026-11-02', weightKg: 80 });
    expect(b.id).toBe(a.id);
    actions.updateBodyweight(a.id, { weightKg: 79.5 });
    expect(selectBodyweight(store.getState())[0]!.weightKg).toBe(79.5);
    actions.deleteBodyweight(a.id);
    expect(selectBodyweight(store.getState())).toEqual([]);
    expect(() => actions.updateBodyweight(a.id, { weightKg: 1 })).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }));
  });

  it('surfaces core validation errors with codes', async () => {
    const { actions } = await makeStore();
    expect(() => actions.createTemplate('  ')).toThrow(expect.objectContaining({ code: 'NAME_REQUIRED' }));
    expect(() => actions.addCustomExercise({ name: 'Bench press', muscleGroup: 'chest' })).toThrow(
      expect.objectContaining({ code: 'DUPLICATE_NAME' }),
    );
    expect(() => actions.updateSettings({ restTimerSeconds: -1 })).toThrow(expect.objectContaining({ code: 'INVALID_VALUE' }));
  });
});
