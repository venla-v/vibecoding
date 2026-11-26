import { addSet, BUILT_IN_EXERCISES, startWorkout, type Exercise, type WorkoutTemplate } from '@workout/core';
import { createMemoryStorage } from '../src/data/storage';
import { Repository } from '../src/data/repository';

const custom: Exercise = { id: 'c1', name: 'My Press', muscleGroup: 'chest', builtIn: false, updatedAt: '2026-01-01T00:00:00.000Z' };
const tpl = (id: string, deleted?: boolean): WorkoutTemplate => ({ id, name: id, exercises: [], updatedAt: '2026-01-01T00:00:00.000Z', deleted });

describe('Repository', () => {
  it('restores the active session with all its sets after a restart (FR-13)', async () => {
    const storage = createMemoryStorage();
    const repo = await Repository.load(storage);
    let s = startWorkout({ exercises: BUILT_IN_EXERCISES, history: [], template: undefined });
    s = { ...s, exercises: [{ id: 'se1', exerciseId: BUILT_IN_EXERCISES[0].id, exerciseName: 'x', sets: [] }] };
    s = addSet(addSet(s, 'se1', { reps: 5, weightKg: 100 }), 'se1', { reps: 3, weightKg: 110 });
    await repo.upsert('sessions', s);

    const reloaded = await Repository.load(storage);
    expect(reloaded.activeSession()).toEqual(s);
    expect(reloaded.activeSession()!.exercises[0].sets).toHaveLength(2);
  });

  it('persists and reloads every collection', async () => {
    const storage = createMemoryStorage();
    const repo = await Repository.load(storage);
    await repo.upsert('exercises', custom);
    await repo.upsertMany('templates', [tpl('t1'), tpl('t2')]);
    await repo.upsert('bodyweights', { id: 'b1', date: '2026-01-01', weightKg: 80, updatedAt: 'x' });
    await repo.upsert('settings', { ...repo.getSettings(), unit: 'lb' });
    const r2 = await Repository.load(storage);
    expect(r2.get('exercises', 'c1')).toEqual(custom);
    expect(r2.list('templates').map((t) => t.id)).toEqual(['t1', 't2']);
    expect(r2.list('bodyweights')).toHaveLength(1);
    expect(r2.getSettings().unit).toBe('lb');
  });

  it('upsert replaces a record with the same id', async () => {
    const repo = await Repository.load(createMemoryStorage());
    await repo.upsert('templates', tpl('t1'));
    await repo.upsert('templates', { ...tpl('t1'), name: 'renamed' });
    expect(repo.list('templates')).toEqual([{ ...tpl('t1'), name: 'renamed' }]);
  });

  it('keeps tombstones in getAll but hides them from list and get', async () => {
    const repo = await Repository.load(createMemoryStorage());
    await repo.upsertMany('templates', [tpl('t1'), tpl('t2', true)]);
    expect(repo.getAll('templates').map((t) => t.id)).toEqual(['t1', 't2']);
    expect(repo.list('templates').map((t) => t.id)).toEqual(['t1']);
    expect(repo.get('templates', 't2')).toBeUndefined();
  });

  it('merges built-in exercises with custom ones', async () => {
    const repo = await Repository.load(createMemoryStorage());
    await repo.upsert('exercises', custom);
    const list = repo.list('exercises');
    expect(list).toHaveLength(BUILT_IN_EXERCISES.length + 1);
    expect(list).toContainEqual(custom);
    expect(repo.get('exercises', BUILT_IN_EXERCISES[0].id)).toEqual(BUILT_IN_EXERCISES[0]);
    expect(repo.getAll('exercises')).toEqual([custom]);
  });

  it('defaults settings to kg', async () => {
    const repo = await Repository.load(createMemoryStorage());
    expect(repo.getSettings().unit).toBe('kg');
  });

  it('survives corrupted JSON, keeps a backup and does not overwrite until changed', async () => {
    const storage = createMemoryStorage();
    await storage.setItem('gymlog:templates', '{not json');
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const repo = await Repository.load(storage);
    expect(repo.list('templates')).toEqual([]);
    expect(spy).toHaveBeenCalled();
    expect(await storage.getItem('gymlog:templates:corrupt')).toBe('{not json');
    expect(await storage.getItem('gymlog:templates')).toBe('{not json');
    await repo.upsert('templates', tpl('t1'));
    expect(JSON.parse((await storage.getItem('gymlog:templates'))!)).toEqual([tpl('t1')]);
    expect(await storage.getItem('gymlog:templates:corrupt')).toBe('{not json');
    spy.mockRestore();
  });

  it('stores sync state under its own key', async () => {
    const storage = createMemoryStorage();
    const repo = await Repository.load(storage);
    expect(repo.getSyncState()).toEqual({ dirty: false });
    await repo.setSyncState({ cursor: 'c', dirty: true });
    expect((await Repository.load(storage)).getSyncState()).toEqual({ cursor: 'c', dirty: true });
  });

  it('clearAll wipes every collection and sync state', async () => {
    const storage = createMemoryStorage();
    const repo = await Repository.load(storage);
    await repo.upsert('templates', tpl('t1'));
    await repo.setSyncState({ dirty: true });
    await repo.clearAll();
    expect(repo.getAll('templates')).toEqual([]);
    const r2 = await Repository.load(storage);
    expect(r2.getAll('templates')).toEqual([]);
    expect(r2.getSyncState()).toEqual({ dirty: false });
  });

  it('serialises overlapping writes to the same collection so none is lost', async () => {
    const mem = createMemoryStorage();
    const slow = { ...mem, setItem: (k: string, v: string) => new Promise<void>((r) => setTimeout(() => mem.setItem(k, v).then(r), 20)) };
    const repo = await Repository.load(slow);
    await Promise.all([repo.upsert('templates', tpl('a')), repo.upsertMany('templates', [tpl('b')]), repo.setSyncState({ cursor: '7', dirty: false })]);
    expect(repo.list('templates').map((t) => t.id).sort()).toEqual(['a', 'b']);
    const reloaded = await Repository.load(mem);
    expect(reloaded.list('templates').map((t) => t.id).sort()).toEqual(['a', 'b']);
    expect(reloaded.getSyncState().cursor).toBe('7');
  });

  it('a failed write does not block later writes', async () => {
    const mem = createMemoryStorage();
    let fail = true;
    const flaky = { ...mem, setItem: async (k: string, v: string) => { if (fail) { fail = false; throw new Error('disk full'); } await mem.setItem(k, v); } };
    const repo = await Repository.load(flaky);
    await expect(repo.upsert('templates', tpl('a'))).rejects.toThrow('disk full');
    await repo.upsert('templates', tpl('b'));
    expect(repo.list('templates').map((t) => t.id)).toEqual(['b']);
  });
});
