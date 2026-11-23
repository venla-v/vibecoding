import { describe, expect, it } from 'vitest';
import {
  addSessionExercise,
  addSet,
  buildInitialSets,
  createTemplate,
  deleteSet,
  discardWorkout,
  finishWorkout,
  formatDuration,
  isActive,
  moveSessionExercise,
  removeSessionExercise,
  renameWorkout,
  saveWorkoutAsTemplate,
  setExerciseNotes,
  setProgress,
  setSetCompleted,
  setTemplateExerciseTargets,
  setWorkoutNotes,
  setWorkoutTimes,
  startEmptyWorkout,
  startWorkoutFromTemplate,
  toggleSetCompleted,
  updateSet,
  workoutDurationMs,
  type PrefillProvider,
} from '../src';
import { ctxAt } from './helpers';

const START = '2026-04-01T17:00:00.000Z';
const LATER = '2026-04-01T18:05:30.000Z';

describe('starting workouts (FR-7, FR-11)', () => {
  it('starts an empty workout with startedAt recorded', () => {
    const s = startEmptyWorkout(ctxAt(START, 's'));
    expect(s).toEqual({ id: 's1', startedAt: START, updatedAt: START, exercises: [] });
    expect(isActive(s)).toBe(true);
    expect(startEmptyWorkout(ctxAt(START), { name: ' Morning ' }).name).toBe('Morning');
  });

  it('starts from a template, copying exercises and planned sets', () => {
    const ctx = ctxAt(START, 'k');
    let t = createTemplate('Push', ['bi-bench-press', 'bi-dips'], ctx);
    t = setTemplateExerciseTargets(t, t.exercises[0]!.id, { plannedSets: 4, targetReps: 8, targetWeightKg: 60 }, ctx);
    const s = startWorkoutFromTemplate(t, ctx);
    expect(s.templateId).toBe(t.id);
    expect(s.name).toBe('Push');
    expect(s.startedAt).toBe(START);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['bi-bench-press', 'bi-dips']);
    expect(s.exercises[0]!.sets).toHaveLength(4);
    expect(s.exercises[0]!.sets.every((x) => x.reps === 8 && x.weightKg === 60 && !x.completed)).toBe(true);
    expect(s.exercises[1]!.sets).toHaveLength(3);
    expect(s.exercises[1]!.sets[0]).toMatchObject({ reps: 0, weightKg: 0, completed: false });
    // ids unique
    const ids = [s.id, ...s.exercises.flatMap((e) => [e.id, ...e.sets.map((x) => x.id)])];
    expect(new Set(ids).size).toBe(ids.length);
    // template changes after start do not affect session
    expect(s.exercises).not.toBe(t.exercises);
  });

  it('uses prefill provider over targets; plannedSets controls count', () => {
    const ctx = ctxAt(START);
    let t = createTemplate('Legs', ['bi-squat', 'bi-leg-press'], ctx);
    t = setTemplateExerciseTargets(t, t.exercises[0]!.id, { plannedSets: 3, targetReps: 5, targetWeightKg: 100 }, ctx);
    t = setTemplateExerciseTargets(t, t.exercises[1]!.id, { plannedSets: null }, ctx);
    const prefill: PrefillProvider = (id) =>
      id === 'bi-squat'
        ? [
            { reps: 5, weightKg: 110 },
            { reps: 4, weightKg: 112.5 },
          ]
        : id === 'bi-leg-press'
          ? [{ reps: 12, weightKg: 200 }, { reps: 10, weightKg: 200 }]
          : undefined;
    const s = startWorkoutFromTemplate(t, ctx, { prefill });
    expect(s.exercises[0]!.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [5, 110],
      [4, 112.5],
      [4, 112.5],
    ]);
    // no plannedSets -> count from history
    expect(s.exercises[1]!.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [12, 200],
      [10, 200],
    ]);
  });

  it('buildInitialSets falls back to one empty set', () => {
    const sets = buildInitialSets(undefined, undefined, ctxAt(START));
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ reps: 0, weightKg: 0, completed: false });
    expect(buildInitialSets([], { plannedSets: 0 }, ctxAt(START))).toEqual([]);
  });
});

describe('editing a running workout (FR-8, FR-9, FR-10)', () => {
  function base() {
    const ctx = ctxAt(START, 'w');
    let s = startEmptyWorkout(ctx);
    s = addSessionExercise(s, 'bi-squat', ctx, { prefill: [{ reps: 5, weightKg: 100 }] });
    s = addSessionExercise(s, 'bi-bench-press', ctx);
    s = addSessionExercise(s, 'bi-barbell-row', ctx, { setCount: 2 });
    return { s, ctx };
  }

  it('adds exercises with prefill and set counts', () => {
    const { s } = base();
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['bi-squat', 'bi-bench-press', 'bi-barbell-row']);
    expect(s.exercises[0]!.sets.map((x) => [x.reps, x.weightKg])).toEqual([[5, 100]]);
    expect(s.exercises[1]!.sets).toHaveLength(1);
    expect(s.exercises[2]!.sets).toHaveLength(2);
  });

  it('adds at an index, removes and reorders exercises in a template-started workout too', () => {
    const ctx = ctxAt(START, 'q');
    const t = createTemplate('T', ['bi-squat', 'bi-deadlift'], ctx);
    let s = startWorkoutFromTemplate(t, ctx);
    s = addSessionExercise(s, 'bi-plank', ctx, { index: 0 });
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['bi-plank', 'bi-squat', 'bi-deadlift']);
    s = moveSessionExercise(s, 2, 0, ctx);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['bi-deadlift', 'bi-plank', 'bi-squat']);
    s = removeSessionExercise(s, s.exercises[1]!.id, ctx);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual(['bi-deadlift', 'bi-squat']);
    expect(() => removeSessionExercise(s, 'nope')).toThrowError(expect.objectContaining({ code: 'NOT_FOUND' }));
    expect(() => moveSessionExercise(s, 0, 5)).toThrowError(expect.objectContaining({ code: 'INVALID_INDEX' }));
    expect(() => addSessionExercise(s, 'x', ctx, { index: 7 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_INDEX' }),
    );
  });

  it('adds sets copying the previous set, or explicit values', () => {
    const { s, ctx } = base();
    const exId = s.exercises[0]!.id;
    let n = addSet(s, exId, undefined, ctx);
    expect(n.exercises[0]!.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [5, 100],
      [5, 100],
    ]);
    n = addSet(n, exId, { weightKg: 105 }, ctx);
    expect(n.exercises[0]!.sets[2]).toMatchObject({ reps: 5, weightKg: 105, completed: false });
    // original untouched
    expect(s.exercises[0]!.sets).toHaveLength(1);
    // empty exercise -> 0/0
    let e = removeSessionExercise(s, s.exercises[1]!.id, ctx);
    e = addSessionExercise(e, 'bi-dips', ctx, { setCount: 0 });
    e = addSet(e, e.exercises[2]!.id, undefined, ctx);
    expect(e.exercises[2]!.sets[0]).toMatchObject({ reps: 0, weightKg: 0 });
    expect(() => addSet(s, exId, { reps: -1 }, ctx)).toThrowError(expect.objectContaining({ code: 'INVALID_VALUE' }));
  });

  it('edits and deletes sets', () => {
    const { s, ctx } = base();
    const ex = s.exercises[2]!;
    let n = updateSet(s, ex.id, ex.sets[1]!.id, { reps: 10, weightKg: 60 }, ctx);
    expect(n.exercises[2]!.sets[1]).toMatchObject({ reps: 10, weightKg: 60 });
    n = updateSet(n, ex.id, ex.sets[1]!.id, { reps: 8 }, ctx);
    expect(n.exercises[2]!.sets[1]).toMatchObject({ reps: 8, weightKg: 60 });
    n = deleteSet(n, ex.id, ex.sets[0]!.id, ctx);
    expect(n.exercises[2]!.sets.map((x) => x.id)).toEqual([ex.sets[1]!.id]);
    expect(() => updateSet(s, ex.id, 'nope', { reps: 1 })).toThrowError(expect.objectContaining({ code: 'NOT_FOUND' }));
    expect(() => updateSet(s, ex.id, ex.sets[0]!.id, { reps: 1.5 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_VALUE' }),
    );
    expect(() => updateSet(s, ex.id, ex.sets[0]!.id, { weightKg: Number.NaN })).toThrow();
    expect(() => deleteSet(s, ex.id, 'nope')).toThrow();
  });

  it('marks sets completed with timestamp and toggles back', () => {
    const { s } = base();
    const ex = s.exercises[0]!;
    const setId = ex.sets[0]!.id;
    let n = toggleSetCompleted(s, ex.id, setId, ctxAt('2026-04-01T17:10:00Z'));
    expect(n.exercises[0]!.sets[0]).toMatchObject({ completed: true, completedAt: '2026-04-01T17:10:00.000Z' });
    // setting completed=true again keeps the original timestamp
    n = setSetCompleted(n, ex.id, setId, true, ctxAt('2026-04-01T17:20:00Z'));
    expect(n.exercises[0]!.sets[0]!.completedAt).toBe('2026-04-01T17:10:00.000Z');
    expect(setProgress(n)).toEqual({ completed: 1, total: 4 });
    n = toggleSetCompleted(n, ex.id, setId);
    expect(n.exercises[0]!.sets[0]!.completed).toBe(false);
    expect(n.exercises[0]!.sets[0]!.completedAt).toBeUndefined();
  });

  it('records notes on workout and exercise (FR-16)', () => {
    const { s, ctx } = base();
    let n = setWorkoutNotes(s, '  felt strong ', ctx);
    expect(n.notes).toBe('felt strong');
    n = setWorkoutNotes(n, '   ', ctx);
    expect('notes' in n).toBe(false);
    n = setExerciseNotes(n, s.exercises[0]!.id, 'belt on', ctx);
    expect(n.exercises[0]!.notes).toBe('belt on');
    n = setExerciseNotes(n, s.exercises[0]!.id, undefined, ctx);
    expect('notes' in n.exercises[0]!).toBe(false);
  });

  it('renames', () => {
    const { s, ctx } = base();
    expect(renameWorkout(s, 'Leg day', ctx).name).toBe('Leg day');
    expect(() => renameWorkout(s, ' ')).toThrow();
  });
});

describe('finishing and discarding (FR-11, FR-12)', () => {
  it('finish records endedAt and duration', () => {
    const s = startEmptyWorkout(ctxAt(START));
    expect(workoutDurationMs(s, '2026-04-01T17:30:00Z')).toBe(30 * 60 * 1000);
    const f = finishWorkout(s, ctxAt(LATER));
    expect(f.endedAt).toBe(LATER);
    expect(isActive(f)).toBe(false);
    expect(workoutDurationMs(f)).toBe(65 * 60 * 1000 + 30 * 1000);
    expect(formatDuration(workoutDurationMs(f))).toBe('1:05:30');
    expect(() => finishWorkout(f, ctxAt(LATER))).toThrowError(expect.objectContaining({ code: 'ALREADY_FINISHED' }));
  });

  it('endedAt never precedes startedAt (clock skew)', () => {
    const s = startEmptyWorkout(ctxAt(START));
    const f = finishWorkout(s, ctxAt('2026-04-01T16:00:00Z'));
    expect(f.endedAt).toBe(START);
    expect(workoutDurationMs(f)).toBe(0);
  });

  it('can drop incomplete sets and empty exercises on finish', () => {
    const ctx = ctxAt(START);
    let s = startEmptyWorkout(ctx);
    s = addSessionExercise(s, 'bi-squat', ctx, { setCount: 2 });
    s = addSessionExercise(s, 'bi-plank', ctx, { setCount: 1 });
    s = setSetCompleted(s, s.exercises[0]!.id, s.exercises[0]!.sets[0]!.id, true, ctx);
    const keep = finishWorkout(s, ctxAt(LATER));
    expect(keep.exercises).toHaveLength(2);
    const f = finishWorkout(s, ctxAt(LATER), { dropIncompleteSets: true, dropEmptyExercises: true });
    expect(f.exercises.map((e) => e.exerciseId)).toEqual(['bi-squat']);
    expect(f.exercises[0]!.sets).toHaveLength(1);
  });

  it('discard tombstones; discarded workout cannot be finished', () => {
    const s = startEmptyWorkout(ctxAt(START));
    const d = discardWorkout(s, ctxAt(LATER));
    expect(d.deleted).toBe(true);
    expect(d.updatedAt).toBe(LATER);
    expect(isActive(d)).toBe(false);
    expect(() => finishWorkout(d)).toThrowError(expect.objectContaining({ code: 'DELETED' }));
  });

  it('edits times of a finished workout', () => {
    const f = finishWorkout(startEmptyWorkout(ctxAt(START)), ctxAt(LATER));
    const e = setWorkoutTimes(f, { endedAt: '2026-04-01T18:00:00Z' });
    expect(workoutDurationMs(e)).toBe(60 * 60 * 1000);
    expect(setWorkoutTimes(f, { endedAt: null }).endedAt).toBeUndefined();
    expect(setWorkoutTimes(f, { startedAt: '2026-04-01T17:30:00Z' }).startedAt).toBe('2026-04-01T17:30:00.000Z');
    expect(() => setWorkoutTimes(f, { endedAt: '2026-04-01T16:00:00Z' })).toThrowError(
      expect.objectContaining({ code: 'INVALID_VALUE' }),
    );
  });

  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(59_999)).toBe('0:59');
    expect(formatDuration(45 * 60_000 + 7_000)).toBe('45:07');
    expect(formatDuration(-5)).toBe('0:00');
  });
});

describe('save empty workout as template (FR-14)', () => {
  it('creates a template from the session exercises', () => {
    const ctx = ctxAt(START, 'e');
    let s = startEmptyWorkout(ctx);
    s = addSessionExercise(s, 'bi-squat', ctx, { setCount: 5 });
    s = addSessionExercise(s, 'bi-plank', ctx, { setCount: 0 });
    const t = saveWorkoutAsTemplate(s, 'My new routine', ctxAt(LATER, 'n'));
    expect(t.name).toBe('My new routine');
    expect(t.createdAt).toBe(LATER);
    expect(t.exercises).toEqual([
      { id: 'n2', exerciseId: 'bi-squat', plannedSets: 5 },
      { id: 'n3', exerciseId: 'bi-plank', plannedSets: 3 },
    ]);
    expect(() => saveWorkoutAsTemplate(s, '')).toThrowError(expect.objectContaining({ code: 'NAME_REQUIRED' }));
    // round trip: start from the new template
    const s2 = startWorkoutFromTemplate(t, ctx);
    expect(s2.exercises[0]!.sets).toHaveLength(5);
  });
});
