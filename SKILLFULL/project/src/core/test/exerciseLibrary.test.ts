import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_EXERCISES,
  MUSCLE_GROUPS,
  builtInId,
  isBuiltInId,
  searchExercises,
  type Exercise,
} from '../src';

describe('built-in exercise library', () => {
  it('has 2–5 exercises for every muscle group', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n, g).toBeGreaterThanOrEqual(2);
      expect(n, g).toBeLessThanOrEqual(5);
    }
  });

  it('only uses known muscle groups', () => {
    for (const e of BUILT_IN_EXERCISES) expect(MUSCLE_GROUPS).toContain(e.muscleGroup);
  });

  it('has unique, stable, deterministic ids and unique names', () => {
    const ids = BUILT_IN_EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = BUILT_IN_EXERCISES.map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(ids).toContain('builtin-bench-press');
    for (const e of BUILT_IN_EXERCISES) {
      expect(isBuiltInId(e.id)).toBe(true);
      expect(e.isBuiltIn).toBe(true);
      expect(e.deletedAt).toBeNull();
    }
  });

  it('builtInId / isBuiltInId', () => {
    expect(builtInId('squat')).toBe('builtin-squat');
    expect(isBuiltInId('9b2c...uuid')).toBe(false);
  });
});

describe('searchExercises', () => {
  it('matches case-insensitive substrings', () => {
    const r = searchExercises(BUILT_IN_EXERCISES, 'PRESS');
    expect(r.length).toBeGreaterThan(2);
    for (const e of r) expect(e.name.toLowerCase()).toContain('press');
  });

  it('filters by muscle group', () => {
    const r = searchExercises(BUILT_IN_EXERCISES, '', 'chest');
    expect(r.length).toBeGreaterThanOrEqual(2);
    expect(r.every((e) => e.muscleGroup === 'chest')).toBe(true);
  });

  it('combines query and muscle group', () => {
    const r = searchExercises(BUILT_IN_EXERCISES, 'press', 'shoulders');
    expect(r.map((e) => e.name)).toEqual(['Dumbbell Shoulder Press', 'Overhead Press']);
  });

  it('empty query returns everything sorted by name', () => {
    const r = searchExercises(BUILT_IN_EXERCISES, '   ');
    expect(r.length).toBe(BUILT_IN_EXERCISES.length);
    const names = r.map((e) => e.name);
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
  });

  it('returns nothing for no match and does not mutate input', () => {
    const copy = [...BUILT_IN_EXERCISES];
    expect(searchExercises(BUILT_IN_EXERCISES, 'zzz')).toEqual([]);
    expect(BUILT_IN_EXERCISES).toEqual(copy);
  });

  it('includes custom exercises and skips deleted ones', () => {
    const custom: Exercise = {
      id: 'c1', name: 'Zercher Squat', muscleGroup: 'quads', equipment: 'barbell', isBuiltIn: false,
      createdAt: 1, updatedAt: 1, deletedAt: null,
    };
    const deleted: Exercise = { ...custom, id: 'c2', name: 'Zercher Deadlift', deletedAt: 5 };
    const r = searchExercises([...BUILT_IN_EXERCISES, custom, deleted], 'zercher');
    expect(r.map((e) => e.id)).toEqual(['c1']);
  });
});
