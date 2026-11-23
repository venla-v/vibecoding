import { describe, expect, it } from 'vitest';
import { SETTINGS_ID, TABLE_NAMES, ValidationError } from '../../src/db';
import { BENCH, makeDb, T0 } from './helpers';

describe('BodyweightRepository (FR-26)', () => {
  it('adds, edits, deletes and lists by date', () => {
    const { db } = makeDb();
    const a = db.bodyweight.add('2026-01-03', 80.5);
    db.bodyweight.add('2026-01-01', 81);
    const c = db.bodyweight.add('2026-01-02', 80.8);
    expect(db.bodyweight.list().map((e) => e.date)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03']);
    db.bodyweight.update(a.id, { weightKg: 80.2 });
    db.bodyweight.delete(c.id);
    expect(db.bodyweight.list().map((e) => [e.date, e.weightKg])).toEqual([
      ['2026-01-01', 81],
      ['2026-01-03', 80.2],
    ]);
    expect(db.bodyweight.list({ from: '2026-01-02' })).toHaveLength(1);
    expect(() => db.bodyweight.add('01/01/2026', 80)).toThrow(ValidationError);
    expect(() => db.bodyweight.add('2026-01-01', 0)).toThrow(ValidationError);
  });
});

describe('SettingsRepository (FR-33)', () => {
  it('defaults to kg and persists unit changes', () => {
    const { db } = makeDb();
    const s = db.settings.get();
    expect(s.id).toBe(SETTINGS_ID);
    expect(s.unit).toBe('kg');
    expect(db.settings.update({ unit: 'lb' }).unit).toBe('lb');
    expect(db.settings.get().unit).toBe('lb');
    expect(() => db.settings.update({ unit: 'stone' as never })).toThrow(ValidationError);
  });

  it('creates the default row with updatedAt 0 and does not queue it for sync (T-016)', () => {
    const { db } = makeDb();
    expect(db.settings.get()).toMatchObject({ createdAt: 0, updatedAt: 0, unit: 'kg' });
    expect(db.syncState.isDirty('settings', SETTINGS_ID)).toBe(false);
    expect(db.hasLocalUserData()).toBe(false);
    const edited = db.settings.update({ defaultRestSeconds: 120 });
    expect(edited.updatedAt).toBeGreaterThan(0);
    expect(db.syncState.isDirty('settings', SETTINGS_ID)).toBe(true);
    expect(db.hasLocalUserData()).toBe(true);
  });
});

describe('GymDatabase.hasLocalUserData (T-016)', () => {
  it('is false for a fresh device and true once any user row exists', () => {
    const { db } = makeDb();
    expect(db.hasLocalUserData()).toBe(false);
    db.bodyweight.add('2026-01-01', 80);
    expect(db.hasLocalUserData()).toBe(true);
    db.deleteAllLocalData();
    expect(db.hasLocalUserData()).toBe(false);
  });
});

describe('sync helpers: soft delete, getChangesSince, upsertRaw', () => {
  it('hides tombstones from reads but exposes them in getChangesSince', () => {
    const { db, clock } = makeDb();
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, BENCH);
    const setId = se.sets[0]!.id;
    clock.advance(1000);
    const since = T0 + 500;
    db.workouts.deleteSet(setId);
    expect(db.workouts.listSets(se.id)).toEqual([]);
    const changes = db.changes.getChangesSince('sets', since);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ id: setId, deletedAt: T0 + 1000, updatedAt: T0 + 1000, completed: false });
    expect(db.changes.getChangesSince('sessions', since)).toEqual([]);
    expect(db.changes.getChangesSince('sessions', 0)).toHaveLength(1);
    expect(db.changes.maxUpdatedAt()).toBe(T0 + 1000);
  });

  it('upserts remote rows with last-write-wins', () => {
    const { db } = makeDb();
    const local = db.bodyweight.add('2026-01-01', 80);
    const remoteOlder = { ...local, weightKg: 70, updatedAt: local.updatedAt - 1 };
    expect(db.changes.upsertRaw('bodyweight', remoteOlder)).toBe(false);
    expect(db.bodyweight.list()[0]!.weightKg).toBe(80);
    const remoteNewer = { ...local, weightKg: 75, updatedAt: local.updatedAt + 1 };
    expect(db.changes.upsertRaw('bodyweight', remoteNewer)).toBe(true);
    expect(db.bodyweight.list()[0]!.weightKg).toBe(75);
    const tomb = { ...remoteNewer, deletedAt: local.updatedAt + 2, updatedAt: local.updatedAt + 2 };
    db.changes.upsertRaw('bodyweight', tomb);
    expect(db.bodyweight.list()).toEqual([]);
    const fresh = { id: 'remote-1', createdAt: 1, updatedAt: 2, deletedAt: null, date: '2025-12-31', weightKg: 79 };
    expect(db.changes.upsertRaw('bodyweight', fresh)).toBe(true);
    expect(db.bodyweight.list()).toEqual([fresh]);
    expect(() => db.changes.upsertRaw('nope' as never, fresh as never)).toThrow(ValidationError);
  });

  it('round-trips boolean columns through upsertRaw', () => {
    const { db } = makeDb();
    const row = {
      id: 'x1', createdAt: 1, updatedAt: 1, deletedAt: null, sessionExerciseId: 'se', order: 0,
      reps: 5, weightKg: 100, completed: true,
    };
    db.changes.upsertRaw('sets', row);
    expect(db.changes.getChangesSince('sets', 0)).toEqual([row]);
  });
});

describe('deleteAllLocalData (TR-9)', () => {
  it('removes every row including tombstones', () => {
    const { db, driver } = makeDb();
    db.exercises.addCustom({ name: 'X', muscleGroup: 'core' });
    const t = db.templates.create('T', [BENCH]);
    db.templates.delete(t.id);
    db.workouts.startEmpty();
    db.bodyweight.add('2026-01-01', 80);
    db.settings.update({ unit: 'lb' });
    db.deleteAllLocalData();
    for (const table of TABLE_NAMES) {
      expect(driver.get<{ n: number }>(`SELECT COUNT(*) AS n FROM "${table}"`)!.n).toBe(0);
    }
    expect(db.settings.get().unit).toBe('kg');
    expect(db.workouts.getActive()).toBeUndefined();
  });
});

describe('transactions', () => {
  it('rolls back all changes when a repository call fails midway', () => {
    const { db } = makeDb();
    expect(() =>
      db.transaction(() => {
        db.bodyweight.add('2026-01-01', 80);
        db.bodyweight.add('bad', 80);
      }),
    ).toThrow(ValidationError);
    expect(db.bodyweight.list()).toEqual([]);
  });
});
