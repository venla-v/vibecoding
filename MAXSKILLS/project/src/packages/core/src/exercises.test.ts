import { describe, it, expect } from 'vitest';
import { BUILT_IN_EXERCISES, searchExercises, createCustomExercise, ExerciseValidationError, MUSCLE_GROUPS } from './index';

describe('library', () => {
  it('has 2-5 built-ins per muscle group and unique ids', () => {
    for (const g of MUSCLE_GROUPS) {
      const n = BUILT_IN_EXERCISES.filter((e) => e.muscleGroup === g).length;
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(5);
    }
    expect(new Set(BUILT_IN_EXERCISES.map((e) => e.id)).size).toBe(BUILT_IN_EXERCISES.length);
  });
});

describe('searchExercises', () => {
  const L = BUILT_IN_EXERCISES;
  it('filters by query case-insensitively', () => {
    const r = searchExercises(L, { query: 'BENCH' });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((e) => e.name.toLowerCase().includes('bench'))).toBe(true);
  });
  it('filters by group', () => {
    const r = searchExercises(L, { muscleGroup: 'legs' });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((e) => e.muscleGroup === 'legs')).toBe(true);
  });
  it('combines query and group', () => {
    expect(searchExercises(L, { query: 'bench', muscleGroup: 'legs' })).toEqual([]);
    expect(searchExercises(L, { query: 'bench', muscleGroup: 'chest' }).length).toBeGreaterThan(0);
  });
  it('returns empty for no match and sorts by name', () => {
    expect(searchExercises(L, { query: 'zzzz' })).toEqual([]);
    const names = searchExercises(L, {}).map((e) => e.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
  it('excludes deleted', () => {
    const list = [{ ...L[0], deleted: true }, L[1]];
    expect(searchExercises(list, {}).map((e) => e.id)).toEqual([L[1].id]);
  });
});

describe('createCustomExercise', () => {
  it('adds a trimmed custom exercise', () => {
    const { list, exercise } = createCustomExercise(BUILT_IN_EXERCISES, { name: '  Zercher Squat ', muscleGroup: 'legs', equipment: 'barbell' });
    expect(exercise.name).toBe('Zercher Squat');
    expect(exercise.builtIn).toBe(false);
    expect(list).toContain(exercise);
    expect(list.length).toBe(BUILT_IN_EXERCISES.length + 1);
  });
  it('rejects empty names', () => {
    expect(() => createCustomExercise([], { name: '   ', muscleGroup: 'core' })).toThrow(ExerciseValidationError);
  });
  it('rejects duplicates case-insensitively', () => {
    expect(() => createCustomExercise(BUILT_IN_EXERCISES, { name: ' bench PRESS', muscleGroup: 'chest' })).toThrow(ExerciseValidationError);
  });
});
