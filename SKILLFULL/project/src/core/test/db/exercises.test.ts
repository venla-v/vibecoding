import { describe, expect, it } from 'vitest';
import { BUILT_IN_EXERCISES } from '../../src/exerciseLibrary';
import { ValidationError } from '../../src/db';
import { BENCH, makeDb } from './helpers';

describe('ExerciseRepository (FR-1, FR-2)', () => {
  it('lists built-ins merged with custom exercises', () => {
    const { db } = makeDb();
    expect(db.exercises.list()).toHaveLength(BUILT_IN_EXERCISES.length);
    const c = db.exercises.addCustom({ name: '  Cable Fly ', muscleGroup: 'chest', equipment: 'cable' });
    expect(c.name).toBe('Cable Fly');
    expect(c.isBuiltIn).toBe(false);
    expect(db.exercises.list()).toHaveLength(BUILT_IN_EXERCISES.length + 1);
    expect(db.exercises.getById(c.id)).toEqual(c);
    expect(db.exercises.getById(BENCH)?.name).toBe('Bench Press');
  });

  it('searches by name and filters by muscle group including custom ones', () => {
    const { db } = makeDb();
    db.exercises.addCustom({ name: 'Landmine Press', muscleGroup: 'shoulders' });
    expect(db.exercises.search('press', 'shoulders').map((e) => e.name)).toEqual([
      'Dumbbell Shoulder Press',
      'Landmine Press',
      'Overhead Press',
    ]);
    expect(db.exercises.search('', 'calves')).toHaveLength(2);
  });

  it('validates names and rejects duplicates', () => {
    const { db } = makeDb();
    expect(() => db.exercises.addCustom({ name: ' ', muscleGroup: 'chest' })).toThrow(ValidationError);
    expect(() => db.exercises.addCustom({ name: 'bench press', muscleGroup: 'chest' })).toThrow(/already exists/);
  });

  it('soft-deletes custom exercises but keeps them resolvable by id', () => {
    const { db } = makeDb();
    const c = db.exercises.addCustom({ name: 'Zercher Squat', muscleGroup: 'quads' });
    expect(db.exercises.deleteCustom(c.id)).toBe(true);
    expect(db.exercises.search('zercher')).toHaveLength(0);
    expect(db.exercises.getById(c.id)?.deletedAt).not.toBeNull();
    expect(db.exercises.exists(c.id)).toBe(false);
    expect(() => db.exercises.deleteCustom(BENCH)).toThrow(ValidationError);
  });

  it('renames a custom exercise and bumps updatedAt', () => {
    const { db, clock } = makeDb();
    const c = db.exercises.addCustom({ name: 'Thing', muscleGroup: 'core' });
    clock.advance(1000);
    const u = db.exercises.updateCustom(c.id, { name: 'Other' });
    expect(u.name).toBe('Other');
    expect(u.updatedAt).toBe(c.updatedAt + 1000);
  });
});
