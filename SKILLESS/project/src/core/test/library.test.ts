import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_EXERCISES,
  BUILT_IN_UPDATED_AT,
  CoreValidationError,
  MUSCLE_GROUPS,
  createCustomExercise,
  deleteCustomExercise,
  findExercise,
  getAllExercises,
  groupByMuscle,
  searchExercises,
  updateCustomExercise,
  type Exercise,
  type MuscleGroup,
} from '../src';
import { ctxAt } from './helpers';

describe('built-in library (FR-1)', () => {
  it('has 2–5 exercises for every muscle group', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g.id).length;
      expect(n, g.id).toBeGreaterThanOrEqual(2);
      expect(n, g.id).toBeLessThanOrEqual(5);
    }
  });

  it('has unique stable ids and unique names, all built-in', () => {
    const ids = BUILT_IN_EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = BUILT_IN_EXERCISES.map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const e of BUILT_IN_EXERCISES) {
      expect(e.builtIn).toBe(true);
      expect(e.id.startsWith('bi-')).toBe(true);
      expect(e.updatedAt).toBe(BUILT_IN_UPDATED_AT);
    }
    expect(findExercise([...BUILT_IN_EXERCISES], 'bi-squat')?.name).toBe('Squat');
  });

  it('is frozen', () => {
    expect(Object.isFrozen(BUILT_IN_EXERCISES)).toBe(true);
    expect(Object.isFrozen(BUILT_IN_EXERCISES[0])).toBe(true);
  });
});

describe('searchExercises', () => {
  const all = getAllExercises();

  it('searches by name case-insensitively with substring', () => {
    const r = searchExercises(all, { query: '  PRESS ' });
    expect(r.length).toBeGreaterThan(2);
    expect(r.every((e) => e.name.toLowerCase().includes('press'))).toBe(true);
  });

  it('filters by muscle group', () => {
    const r = searchExercises(all, { muscleGroup: 'biceps' });
    expect(r.map((e) => e.name)).toEqual(['Barbell Curl', 'Dumbbell Curl', 'Hammer Curl']);
  });

  it('combines name and group filters', () => {
    const r = searchExercises(all, { query: 'press', muscleGroup: 'chest' });
    expect(r.map((e) => e.id).sort()).toEqual(['bi-bench-press', 'bi-dumbbell-bench-press', 'bi-incline-bench-press']);
  });

  it('returns everything sorted when no filters', () => {
    const r = searchExercises(all);
    expect(r.length).toBe(all.length);
    const names = r.map((e) => e.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
  });

  it('returns empty for no match', () => {
    expect(searchExercises(all, { query: 'zzz' })).toEqual([]);
  });

  it('hides deleted unless requested', () => {
    const ctx = ctxAt('2026-01-01T00:00:00Z');
    const c = deleteCustomExercise(createCustomExercise(all, { name: 'Zercher Squat', muscleGroup: 'quads' }, ctx), ctx);
    const list = getAllExercises([c]);
    expect(searchExercises(list, { query: 'zercher' })).toEqual([]);
    expect(searchExercises(list, { query: 'zercher', includeDeleted: true })).toHaveLength(1);
  });

  it('groups by muscle in display order', () => {
    const groups = groupByMuscle(all);
    expect(groups.map((g) => g.muscleGroup)).toEqual(MUSCLE_GROUPS.map((g) => g.id));
  });
});

describe('custom exercises (FR-2)', () => {
  const ctx = ctxAt('2026-02-01T10:00:00Z', 'cx-');
  const all = getAllExercises();

  it('creates a custom exercise', () => {
    const e = createCustomExercise(all, { name: '  Cable   Kickback ', muscleGroup: 'glutes', equipment: 'cable' }, ctx);
    expect(e).toEqual({
      id: 'cx-1',
      name: 'Cable Kickback',
      muscleGroup: 'glutes',
      equipment: 'cable',
      builtIn: false,
      updatedAt: '2026-02-01T10:00:00.000Z',
    });
    const merged = getAllExercises([e]);
    expect(searchExercises(merged, { query: 'kickback' })).toHaveLength(1);
  });

  it('rejects empty names', () => {
    expect(() => createCustomExercise(all, { name: '   ', muscleGroup: 'core' })).toThrowError(
      expect.objectContaining({ code: 'NAME_REQUIRED' }),
    );
  });

  it('rejects duplicate names case-insensitively (incl. built-in)', () => {
    expect(() => createCustomExercise(all, { name: 'bench press', muscleGroup: 'chest' })).toThrow(CoreValidationError);
    try {
      createCustomExercise(all, { name: 'SQUAT', muscleGroup: 'quads' });
    } catch (err) {
      expect((err as CoreValidationError).code).toBe('DUPLICATE_NAME');
    }
  });

  it('allows reusing the name of a deleted custom exercise', () => {
    const a = createCustomExercise(all, { name: 'Sissy Squat', muscleGroup: 'quads' }, ctx);
    const deleted = deleteCustomExercise(a, ctx);
    const b = createCustomExercise(getAllExercises([deleted]), { name: 'sissy squat', muscleGroup: 'quads' }, ctx);
    expect(b.name).toBe('sissy squat');
  });

  it('rejects unknown muscle group', () => {
    expect(() => createCustomExercise(all, { name: 'X', muscleGroup: 'neck' as MuscleGroup })).toThrowError(
      expect.objectContaining({ code: 'INVALID_MUSCLE_GROUP' }),
    );
  });

  it('updates a custom exercise immutably and validates', () => {
    const later = { ...ctx, now: '2026-02-02T00:00:00Z' };
    const a = createCustomExercise(all, { name: 'Shrug', muscleGroup: 'back' }, ctx);
    const list: Exercise[] = getAllExercises([a]);
    const b = updateCustomExercise(list, a, { name: 'Barbell Shrug', muscleGroup: 'shoulders', equipment: 'barbell' }, later);
    expect(a.name).toBe('Shrug');
    expect(b).toMatchObject({ id: a.id, name: 'Barbell Shrug', muscleGroup: 'shoulders', equipment: 'barbell' });
    expect(b.updatedAt).toBe('2026-02-02T00:00:00.000Z');
    // Renaming to own name with different case is allowed
    expect(updateCustomExercise(list, a, { name: 'SHRUG' }).name).toBe('SHRUG');
    expect(() => updateCustomExercise(list, a, { name: 'Deadlift' })).toThrowError(
      expect.objectContaining({ code: 'DUPLICATE_NAME' }),
    );
    expect(() => updateCustomExercise(list, a, { muscleGroup: 'x' as MuscleGroup })).toThrowError(
      expect.objectContaining({ code: 'INVALID_MUSCLE_GROUP' }),
    );
  });

  it('built-in exercises are read-only', () => {
    const squat = BUILT_IN_EXERCISES.find((e) => e.id === 'bi-squat')!;
    expect(() => updateCustomExercise([], squat, { name: 'Y' })).toThrowError(
      expect.objectContaining({ code: 'BUILT_IN_READONLY' }),
    );
    expect(() => deleteCustomExercise(squat)).toThrowError(expect.objectContaining({ code: 'BUILT_IN_READONLY' }));
  });

  it('getAllExercises ignores custom records that collide with built-in ids', () => {
    const fake: Exercise = { id: 'bi-squat', name: 'Fake', muscleGroup: 'quads', builtIn: false, updatedAt: 'x' };
    const merged = getAllExercises([fake]);
    expect(merged.filter((e) => e.id === 'bi-squat')).toHaveLength(1);
    expect(findExercise(merged, 'bi-squat')?.name).toBe('Squat');
  });
});
