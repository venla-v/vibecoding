import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ActiveWorkoutExistsError, ValidationError } from '../../src/db';
import { BENCH, makeDb, ROW, SQUAT, T0 } from './helpers';

const sets = (s: { sets: { reps: number; weightKg: number }[] }) => s.sets.map((x) => [x.reps, x.weightKg]);

describe('WorkoutRepository – running a workout (FR-7 – FR-13)', () => {
  it('starts an empty workout with automatic start time and only one active at a time', () => {
    const { db } = makeDb();
    const s = db.workouts.startEmpty();
    expect(s.status).toBe('active');
    expect(s.startedAt).toBe(T0);
    expect(s.exercises).toEqual([]);
    expect(db.workouts.getActive()!.id).toBe(s.id);
    expect(() => db.workouts.startEmpty()).toThrow(ActiveWorkoutExistsError);
  });

  it('adds, edits, completes and deletes sets (FR-9, FR-10)', () => {
    const { db } = makeDb();
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, BENCH);
    expect(sets(se)).toEqual([[0, 0]]); // no history: one empty set
    const first = se.sets[0]!;
    db.workouts.updateSet(first.id, { reps: 8, weightKg: 60 });
    const second = db.workouts.addSet(se.id); // copies previous set
    expect([second.reps, second.weightKg, second.order]).toEqual([8, 60, 1]);
    const third = db.workouts.addSet(se.id, { reps: 6, weightKg: 70 });
    expect(db.workouts.toggleSetCompleted(first.id).completed).toBe(true);
    expect(db.workouts.toggleSetCompleted(first.id).completed).toBe(false);
    db.workouts.updateSet(first.id, { completed: true });
    db.workouts.deleteSet(second.id);
    const after = db.workouts.listSets(se.id);
    expect(after.map((x) => [x.id, x.order, x.completed])).toEqual([
      [first.id, 0, true],
      [third.id, 1, false],
    ]);
    expect(() => db.workouts.updateSet(first.id, { reps: -1 })).toThrow(ValidationError);
    expect(() => db.workouts.updateSet(first.id, { weightKg: Number.NaN })).toThrow(ValidationError);
  });

  it('adds, removes and reorders exercises regardless of how it started (FR-8)', () => {
    const { db } = makeDb();
    const t = db.templates.create('T', [BENCH, SQUAT]);
    const s = db.workouts.startFromTemplate(t.id);
    const row = db.workouts.addExercise(s.id, ROW);
    db.workouts.moveExercise(row.id, 0);
    let d = db.workouts.getDetail(s.id)!;
    expect(d.exercises.map((e) => [e.exerciseId, e.order])).toEqual([
      [ROW, 0],
      [BENCH, 1],
      [SQUAT, 2],
    ]);
    db.workouts.removeExercise(d.exercises[1]!.id);
    d = db.workouts.getDetail(s.id)!;
    expect(d.exercises.map((e) => [e.exerciseId, e.order])).toEqual([
      [ROW, 0],
      [SQUAT, 1],
    ]);
    // the template itself is unchanged
    expect(db.templates.get(t.id)!.exercises.map((e) => e.exerciseId)).toEqual([BENCH, SQUAT]);
  });

  it('finishes with end time and duration (FR-11, FR-12, FR-17)', () => {
    const { db, clock } = makeDb();
    const s = db.workouts.startEmpty();
    db.workouts.addExercise(s.id, BENCH);
    clock.advance(45 * 60_000);
    const f = db.workouts.finish(s.id);
    expect(f.status).toBe('finished');
    expect(f.endedAt).toBe(T0 + 45 * 60_000);
    expect(db.workouts.getActive()).toBeUndefined();
    const [summary] = db.history.listSessions();
    expect(summary!.durationMs).toBe(45 * 60_000);
    expect(summary!.exerciseCount).toBe(1);
    expect(summary!.setCount).toBe(1);
    expect(() => db.workouts.finish(s.id)).toThrow(ValidationError);
  });

  it('discards a workout with all its children (FR-12)', () => {
    const { db } = makeDb();
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, BENCH);
    expect(db.workouts.discard(s.id)).toBe(true);
    expect(db.workouts.getActive()).toBeUndefined();
    expect(db.workouts.getDetail(s.id)).toBeUndefined();
    expect(db.workouts.listSets(se.id)).toEqual([]);
    expect(db.history.listSessions()).toEqual([]);
    // a new workout can be started afterwards
    expect(db.workouts.startEmpty().status).toBe('active');
  });

  it('keeps notes on workout and exercise (FR-16)', () => {
    const { db } = makeDb();
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, BENCH);
    db.workouts.updateSession(s.id, { note: 'felt strong' });
    db.workouts.setExerciseNote(se.id, 'pause reps');
    const d = db.workouts.getDetail(s.id)!;
    expect(d.note).toBe('felt strong');
    expect(d.exercises[0]!.note).toBe('pause reps');
  });

  it('survives an app restart: the active workout is resumed from disk (FR-13, NFR-13)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymdb-'));
    const file = join(dir, 'gym.db');
    try {
      const a = makeDb(file);
      const s = a.db.workouts.startEmpty();
      const se = a.db.workouts.addExercise(s.id, BENCH);
      a.db.workouts.updateSet(se.sets[0]!.id, { reps: 5, weightKg: 100, completed: true });
      a.db.workouts.addSet(se.id, { reps: 4 });
      a.driver.close(); // simulate the app being killed

      const b = makeDb(file);
      const resumed = b.db.workouts.getActive();
      expect(resumed?.id).toBe(s.id);
      expect(resumed!.exercises[0]!.sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([
        [5, 100, true],
        [4, 100, false],
      ]);
      b.db.workouts.finish(s.id);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('saves a workout as a new template (FR-14)', () => {
    const { db } = makeDb();
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, SQUAT);
    db.workouts.addSet(se.id);
    db.workouts.addSet(se.id);
    db.workouts.addExercise(s.id, BENCH);
    const t = db.workouts.saveAsTemplate(s.id, 'My Day');
    expect(t.name).toBe('My Day');
    expect(t.exercises.map((e) => [e.exerciseId, e.plannedSets, e.order])).toEqual([
      [SQUAT, 3, 0],
      [BENCH, 1, 1],
    ]);
  });
});

describe('previous results and pre-fill (FR-18, FR-19)', () => {
  function logBench(db: ReturnType<typeof makeDb>['db'], clock: ReturnType<typeof makeDb>['clock'], values: [number, number][]) {
    const s = db.workouts.startEmpty('Bench day');
    const se = db.workouts.addExercise(s.id, BENCH);
    values.forEach(([reps, kg], i) => {
      if (i < se.sets.length) db.workouts.updateSet(se.sets[i]!.id, { reps, weightKg: kg, completed: true });
      else db.workouts.addSet(se.id, { reps, weightKg: kg, completed: true });
    });
    // remove surplus pre-filled sets
    db.workouts.listSets(se.id).slice(values.length).forEach((x) => db.workouts.deleteSet(x.id));
    clock.advance(3600_000);
    db.workouts.finish(s.id);
    clock.advance(86_400_000);
    return s.id;
  }

  it('returns the sets from the most recent finished session', () => {
    const { db, clock } = makeDb();
    expect(db.workouts.getLastPerformance(BENCH)).toBeUndefined();
    logBench(db, clock, [[5, 80], [5, 80]]);
    const second = logBench(db, clock, [[5, 85], [4, 85], [3, 85]]);
    const last = db.workouts.getLastPerformance(BENCH)!;
    expect(last.sessionId).toBe(second);
    expect(last.sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([
      [5, 85, true],
      [4, 85, true],
      [3, 85, true],
    ]);
    // excluding the newest falls back to the previous one
    expect(db.workouts.getLastPerformance(BENCH, { excludeSessionId: second })!.sets).toHaveLength(2);
  });

  it('ignores active and deleted sessions', () => {
    const { db, clock } = makeDb();
    const first = logBench(db, clock, [[5, 80]]);
    const second = logBench(db, clock, [[5, 90]]);
    db.history.deleteSession(second);
    expect(db.workouts.getLastPerformance(BENCH)!.sessionId).toBe(first);
    const active = db.workouts.startEmpty();
    db.workouts.addExercise(active.id, BENCH);
    expect(db.workouts.getLastPerformance(BENCH)!.sessionId).toBe(first);
  });

  it('prefers completed sets and falls back to unticked sets with reps only if none is ticked (T-016)', () => {
    const { db, clock } = makeDb();
    const s = db.workouts.startEmpty('Mixed');
    const se = db.workouts.addExercise(s.id, BENCH);
    db.workouts.updateSet(se.sets[0]!.id, { reps: 5, weightKg: 100, completed: true });
    db.workouts.addSet(se.id, { reps: 3, weightKg: 110, completed: false });
    clock.advance(3600_000);
    db.workouts.finish(s.id);
    clock.advance(86_400_000);
    expect(db.workouts.getLastPerformance(BENCH)!.sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([[5, 100, true]]);

    // A newer session whose sets were never ticked: its sets with reps are used as the fallback.
    const u = db.workouts.startEmpty('Unticked');
    const ue = db.workouts.addExercise(u.id, BENCH);
    db.workouts.updateSet(ue.sets[0]!.id, { reps: 6, weightKg: 90, completed: false });
    db.workouts.addSet(ue.id, { reps: 0, weightKg: 90, completed: false });
    clock.advance(3600_000);
    db.workouts.finish(u.id);
    const last = db.workouts.getLastPerformance(BENCH)!;
    expect(last.sessionId).toBe(u.id);
    expect(last.sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([[6, 90, false]]);
  });

  it('skips a newer session with no real sets for the exercise and uses the older one (T-016)', () => {
    const { db, clock } = makeDb();
    const first = logBench(db, clock, [[5, 80]]);
    // newer session: exercise added, all sets deleted
    const s = db.workouts.startEmpty('Empty bench');
    const se = db.workouts.addExercise(s.id, BENCH);
    db.workouts.listSets(se.id).forEach((x) => db.workouts.deleteSet(x.id));
    clock.advance(3600_000);
    db.workouts.finish(s.id);
    clock.advance(86_400_000);
    // newer still: sets left at 0 reps
    const z = db.workouts.startEmpty('Zero reps');
    const ze = db.workouts.addExercise(z.id, BENCH);
    db.workouts.listSets(ze.id).forEach((x) => db.workouts.updateSet(x.id, { reps: 0 }));
    clock.advance(3600_000);
    db.workouts.finish(z.id);
    const last = db.workouts.getLastPerformance(BENCH)!;
    expect(last.sessionId).toBe(first);
    expect(last.sets.map((x) => [x.reps, x.weightKg])).toEqual([[5, 80]]);
  });

  it('pre-fills sets when adding an exercise to a workout', () => {
    const { db, clock } = makeDb();
    logBench(db, clock, [[8, 60], [6, 70]]);
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, BENCH);
    expect(sets(se)).toEqual([[8, 60], [6, 70]]);
    expect(se.sets.every((x) => !x.completed)).toBe(true);
  });

  it('pre-fills planned sets from history, then template targets, else zero', () => {
    const { db, clock } = makeDb();
    logBench(db, clock, [[5, 100], [4, 100]]);
    const t = db.templates.create('Plan', [BENCH, SQUAT, ROW]);
    const [b, s, r] = t.exercises;
    db.templates.setTargets(b!.id, { plannedSets: 4, targetReps: 10, targetWeightKg: 50 });
    db.templates.setTargets(s!.id, { plannedSets: 2, targetReps: 5, targetWeightKg: 120 });
    db.templates.setTargets(r!.id, { plannedSets: 2 });
    const w = db.workouts.startFromTemplate(t.id);
    expect(w.name).toBe('Plan');
    expect(w.templateId).toBe(t.id);
    expect(w.exercises.map(sets)).toEqual([
      [[5, 100], [4, 100], [10, 50], [10, 50]], // history first, then targets for extra sets
      [[5, 120], [5, 120]], // no history: targets
      [[0, 0], [0, 0]], // nothing known: blank
    ]);
  });
});
