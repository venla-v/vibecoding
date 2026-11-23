import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, resetDb } from './db';
import { BUILTIN_EXERCISES, ensureSeeded } from './exerciseLibrary';
import * as repo from './repo';

beforeEach(async () => {
  await resetDb();
  await ensureSeeded();
});

const outboxKeys = async () => (await db.outbox.toArray()).map((o) => `${o.table}:${o.id}`).sort();

describe('exercise library', () => {
  it('seeds 2-5 per muscle group, idempotently, without queueing sync', async () => {
    await ensureSeeded();
    const all = await repo.listExercises();
    expect(all).toHaveLength(BUILTIN_EXERCISES.length);
    for (const g of ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core'] as const) {
      const n = all.filter((x) => x.muscleGroup === g).length;
      expect(n, g).toBeGreaterThanOrEqual(2);
      expect(n, g).toBeLessThanOrEqual(5);
    }
    expect(await db.outbox.count()).toBe(0);
  });

  it('seeds only missing built-ins (new version adds entries)', async () => {
    await db.exercises.delete('builtin-squat');
    await db.exercises.update('builtin-bench-press', { name: 'Renamed' });
    await ensureSeeded();
    expect(await repo.getExercise('builtin-squat')).toBeDefined();
    expect((await repo.getExercise('builtin-bench-press'))!.name).toBe('Renamed');
  });

  it('searches case-insensitively, filters by group, sorts by name', async () => {
    const r = await repo.listExercises({ search: 'CURL' });
    expect(r.map((x) => x.name)).toEqual(['Barbell Curl', 'Dumbbell Curl', 'Hammer Curl', 'Leg Curl']);
    const chest = await repo.listExercises({ muscleGroup: 'chest', search: 'press' });
    expect(chest.map((x) => x.name)).toEqual(['Bench Press', 'Incline Dumbbell Press']);
  });

  it('adds custom exercises and rejects empty or duplicate names', async () => {
    const x = await repo.addCustomExercise({ name: '  Zercher Squat ', muscleGroup: 'legs', equipment: 'barbell' });
    expect(x).toMatchObject({ name: 'Zercher Squat', custom: true });
    await expect(repo.addCustomExercise({ name: 'bench press', muscleGroup: 'chest', equipment: 'barbell' })).rejects.toMatchObject({ code: 'nameDuplicate' });
    await expect(repo.addCustomExercise({ name: '  ', muscleGroup: 'chest', equipment: 'barbell' })).rejects.toMatchObject({ code: 'nameRequired' });
    expect(await outboxKeys()).toEqual([`exercises:${x.id}`]);
  });
});

describe('templates', () => {
  it('CRUD, duplicate, soft delete keeps session templateId', async () => {
    await expect(repo.saveTemplate({ name: ' ', exercises: [] })).rejects.toMatchObject({ code: 'nameRequired' });
    const t = await repo.saveTemplate({ name: 'Push', exercises: [{ exerciseId: 'builtin-bench-press', plannedSets: 3 }] });
    await repo.saveTemplate({ ...t, name: 'Push A' });
    expect((await repo.getTemplate(t.id))!.name).toBe('Push A');
    const copy = await repo.duplicateTemplate(t.id);
    expect(copy).toMatchObject({ name: 'Push A (copy)', exercises: t.exercises });
    expect(copy.id).not.toBe(t.id);

    const s = await repo.startSession(t.id);
    await repo.deleteTemplate(t.id);
    expect(await repo.getTemplate(t.id)).toBeUndefined();
    expect((await repo.listTemplates()).map((x) => x.id)).toEqual([copy.id]);
    expect((await db.templates.get(t.id))!.deleted).toBe(true);
    expect((await repo.getSession(s.id))!.templateId).toBe(t.id);
  });
});

describe('sessions', () => {
  async function logWorkout(templateId: string, reps: number, weightKg: number) {
    const s = await repo.startSession(templateId);
    s.exercises[0].sets = s.exercises[0].sets.map((x) => ({ ...x, reps, weightKg, completed: true }));
    await repo.saveActiveSession(s);
    return repo.finishSession(s.id);
  }

  it('starts from a template with targets, then prefills from the last finished session (FR-19)', async () => {
    const t = await repo.saveTemplate({ name: 'Legs', exercises: [{ exerciseId: 'builtin-squat', plannedSets: 2, targetReps: 5, targetWeightKg: 60 }] });
    const first = await repo.startSession(t.id);
    expect(first.exercises[0].sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([[5, 60, false], [5, 60, false]]);
    await repo.discardSession(first.id);

    await logWorkout(t.id, 8, 100);
    const next = await repo.startSession(t.id);
    expect(next.exercises[0].sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([[8, 100, false], [8, 100, false]]);
  });

  it('allows only one active session', async () => {
    await repo.startSession();
    await expect(repo.startSession()).rejects.toMatchObject({ code: 'sessionActive' });
  });

  it('active session survives an app restart (FR-13)', async () => {
    const s = await repo.startSession();
    s.exercises.push({ id: 'e1', exerciseId: 'builtin-deadlift', sets: [{ id: 's1', reps: 5, weightKg: 140, completed: true }] });
    await repo.saveActiveSession(s);
    db.close();
    await db.open();
    const back = await repo.getActiveSession();
    expect(back!.id).toBe(s.id);
    expect(back!.exercises[0].sets[0]).toEqual({ id: 's1', reps: 5, weightKg: 140, completed: true });
  });

  it('finish sets endedAt and drops empty exercises; list is newest first', async () => {
    const s = await repo.startSession();
    s.exercises = [
      { id: 'a', exerciseId: 'builtin-squat', sets: [{ id: 'x', reps: 5, weightKg: 100, completed: true }] },
      { id: 'b', exerciseId: 'builtin-plank', sets: [] },
    ];
    await repo.saveActiveSession(s);
    const done = await repo.finishSession(s.id);
    expect(done.endedAt).toBeTruthy();
    expect(done.exercises.map((e) => e.id)).toEqual(['a']);
    expect(await repo.getActiveSession()).toBeUndefined();
    await new Promise((r) => setTimeout(r, 2)); // distinct startedAt
    const s2 = await repo.startSession();
    await repo.finishSession(s2.id);
    expect((await repo.listFinishedSessions()).map((x) => x.id)).toEqual([s2.id, s.id]);
  });

  it('discard and delete are soft', async () => {
    const a = await repo.startSession();
    await repo.discardSession(a.id);
    expect(await repo.getActiveSession()).toBeUndefined();
    const b = await repo.startSession();
    await repo.finishSession(b.id);
    await repo.deleteSession(b.id);
    expect(await repo.listFinishedSessions()).toEqual([]);
    expect((await db.sessions.toArray()).every((x) => x.deleted)).toBe(true);
    expect(await outboxKeys()).toEqual([`sessions:${a.id}`, `sessions:${b.id}`].sort());
  });

  it('saves a session as a template with planned sets = logged sets (FR-14)', async () => {
    const s = await repo.startSession();
    s.exercises = [{ id: 'a', exerciseId: 'builtin-squat', sets: [1, 2, 3].map((i) => ({ id: `${i}`, reps: 5, weightKg: 100, completed: true })) }];
    await repo.saveActiveSession(s);
    await repo.finishSession(s.id);
    const t = await repo.saveSessionAsTemplate(s.id, 'From log');
    expect(t).toMatchObject({ name: 'From log', exercises: [{ exerciseId: 'builtin-squat', plannedSets: 3 }] });
  });
});

describe('bodyweight and settings', () => {
  it('keeps one bodyweight entry per date', async () => {
    const a = await repo.addBodyweight('2026-11-19', 80);
    const b = await repo.addBodyweight('2026-11-19', 79.5);
    await repo.addBodyweight('2026-11-18', 81);
    expect(b.id).toBe(a.id);
    expect((await repo.listBodyweight()).map((x) => [x.date, x.weightKg])).toEqual([['2026-11-18', 81], ['2026-11-19', 79.5]]);
    await repo.deleteBodyweight(a.id);
    expect(await repo.listBodyweight()).toHaveLength(1);
  });

  it('returns default settings and saves changes', async () => {
    expect(await repo.getSettings()).toEqual({ unit: 'kg', restTimerSeconds: 90 });
    expect(await repo.saveSettings({ unit: 'lb', restTimerSeconds: null })).toEqual({ unit: 'lb', restTimerSeconds: null });
  });
});

describe('sync support', () => {
  it('queues every write, clears pushed ones, keeps ones changed since', async () => {
    const t = await repo.saveTemplate({ name: 'A', exercises: [] });
    await repo.saveSettings({ unit: 'lb', restTimerSeconds: 60 });
    const pending = await repo.pendingChanges();
    expect(pending.map((p) => `${p.table}:${p.id}`).sort()).toEqual([`settings:settings`, `templates:${t.id}`]);
    expect(pending.find((p) => p.table === 'templates')).toMatchObject({ deleted: false, data: { name: 'A' } });

    await new Promise((r) => setTimeout(r, 2));
    await repo.saveTemplate({ ...t, name: 'B' }); // changed after the push was built
    await repo.clearPending(pending);
    expect(await outboxKeys()).toEqual([`templates:${t.id}`]);
  });

  it('applies remote changes without queueing; older remote never overwrites newer local', async () => {
    const t = await repo.saveTemplate({ name: 'Local', exercises: [] });
    await repo.clearPending(await repo.pendingChanges());
    await repo.applyRemoteChanges([
      { table: 'templates', id: t.id, updatedAt: '2000-01-01T00:00:00.000Z', deleted: false, data: { name: 'Old', exercises: [] } },
      { table: 'templates', id: 'r1', updatedAt: '2030-01-01T00:00:00.000Z', deleted: false, data: { name: 'Remote', exercises: [] } },
      { table: 'bodyweight', id: 'w1', updatedAt: '2030-01-01T00:00:00.000Z', deleted: true, data: { date: '2026-01-01', weightKg: 80 } },
    ]);
    expect((await repo.getTemplate(t.id))!.name).toBe('Local');
    expect((await repo.getTemplate('r1'))!.name).toBe('Remote');
    expect(await repo.listBodyweight()).toEqual([]);
    expect(await db.outbox.count()).toBe(0);
  });

  it('meta and wipe', async () => {
    await repo.setMeta('cursor', '42');
    expect(await repo.getMeta('cursor')).toBe('42');
    await repo.saveTemplate({ name: 'A', exercises: [] });
    await repo.wipeLocalData();
    expect(await repo.getMeta('cursor')).toBeUndefined();
    expect(await repo.listTemplates()).toEqual([]);
    expect(await db.outbox.count()).toBe(0);
    expect(await repo.listExercises()).toHaveLength(BUILTIN_EXERCISES.length);
  });
});
