import { describe, expect, it } from 'vitest';
import { NotFoundError, ValidationError } from '../../src/db';
import { BENCH, makeDb, ROW, SQUAT } from './helpers';

describe('TemplateRepository (FR-3 – FR-6, TR-10)', () => {
  it('creates a template with ordered exercises and default planned sets', () => {
    const { db } = makeDb();
    const t = db.templates.create('Push', [BENCH, SQUAT]);
    expect(t.name).toBe('Push');
    expect(t.exercises.map((e) => [e.exerciseId, e.order, e.plannedSets])).toEqual([
      [BENCH, 0, 3],
      [SQUAT, 1, 3],
    ]);
    expect(db.templates.list().map((x) => x.id)).toEqual([t.id]);
    expect(() => db.templates.create('  ')).toThrow(ValidationError);
    expect(() => db.templates.create('X', ['nope'])).toThrow(NotFoundError);
  });

  it('adds, removes and reorders exercises (FR-4)', () => {
    const { db } = makeDb();
    const t = db.templates.create('A', [BENCH, SQUAT, ROW]);
    const [b, s, r] = t.exercises;
    // move ROW to the front
    expect(db.templates.moveExercise(r!.id, 0).map((e) => e.exerciseId)).toEqual([ROW, BENCH, SQUAT]);
    // move ROW to the end (index beyond length is clamped)
    expect(db.templates.moveExercise(r!.id, 99).map((e) => e.exerciseId)).toEqual([BENCH, SQUAT, ROW]);
    db.templates.moveExercise(b!.id, 1);
    let ex = db.templates.get(t.id)!.exercises;
    expect(ex.map((e) => e.exerciseId)).toEqual([SQUAT, BENCH, ROW]);
    expect(ex.map((e) => e.order)).toEqual([0, 1, 2]);
    db.templates.removeExercise(s!.id);
    ex = db.templates.get(t.id)!.exercises;
    expect(ex.map((e) => [e.exerciseId, e.order])).toEqual([
      [BENCH, 0],
      [ROW, 1],
    ]);
    db.templates.addExercise(t.id, SQUAT, {}, 0);
    expect(db.templates.get(t.id)!.exercises.map((e) => [e.exerciseId, e.order])).toEqual([
      [SQUAT, 0],
      [BENCH, 1],
      [ROW, 2],
    ]);
  });

  it('sets planned sets and targets (FR-5)', () => {
    const { db } = makeDb();
    const t = db.templates.create('A', [BENCH]);
    const te = db.templates.setTargets(t.exercises[0]!.id, { plannedSets: 5, targetReps: 5, targetWeightKg: 100 });
    expect([te.plannedSets, te.targetReps, te.targetWeightKg]).toEqual([5, 5, 100]);
    const cleared = db.templates.setTargets(te.id, { targetReps: null });
    expect(cleared.targetReps).toBeNull();
    expect(db.templates.get(t.id)!.exercises[0]!.targetReps).toBeNull();
    expect(() => db.templates.setTargets(te.id, { plannedSets: 0 })).toThrow(ValidationError);
  });

  it('renames, duplicates (deep copy) and deletes (FR-6)', () => {
    const { db } = makeDb();
    const t = db.templates.create('A', [BENCH, SQUAT]);
    db.templates.update(t.id, { name: 'Leg & Push', note: 'hi' });
    const copy = db.templates.duplicate(t.id);
    expect(copy.name).toBe('Leg & Push (copy)');
    expect(copy.id).not.toBe(t.id);
    expect(copy.exercises.map((e) => e.exerciseId)).toEqual([BENCH, SQUAT]);
    expect(copy.exercises.some((e) => t.exercises.some((o) => o.id === e.id))).toBe(false);
    // editing the copy does not affect the original
    db.templates.removeExercise(copy.exercises[0]!.id);
    expect(db.templates.get(t.id)!.exercises).toHaveLength(2);
    expect(db.templates.delete(t.id)).toBe(true);
    expect(db.templates.get(t.id)).toBeUndefined();
    expect(db.templates.list().map((x) => x.id)).toEqual([copy.id]);
  });

  it('deleting a template keeps workouts based on it (TR-10)', () => {
    const { db, clock } = makeDb();
    const t = db.templates.create('Push', [BENCH]);
    const s = db.workouts.startFromTemplate(t.id);
    clock.advance(60_000);
    db.workouts.finish(s.id);
    db.templates.delete(t.id);
    const hist = db.history.listSessions();
    expect(hist).toHaveLength(1);
    expect(hist[0]!.name).toBe('Push');
    expect(db.history.getSession(s.id)!.exercises).toHaveLength(1);
  });
});
