import { describe, expect, it } from 'vitest';
import {
  addSessionExercise,
  brzyckiOneRm,
  createPrefillProvider,
  createTemplate,
  epleyOneRm,
  estimateOneRm,
  getExerciseHistory,
  getLastPerformance,
  listHistory,
  performedSets,
  prefillFor,
  setTemplateExerciseTargets,
  startEmptyWorkout,
  startWorkoutFromTemplate,
  summarizeSets,
} from '../src';
import { session } from './fixtures';
import { ctxAt } from './helpers';

const BENCH = 'bi-bench-press';
const SQUAT = 'bi-squat';

describe('estimated 1RM', () => {
  it('Epley: w*(1+r/30), 1 rep = weight, 0 → 0', () => {
    expect(epleyOneRm(100, 1)).toBe(100);
    expect(epleyOneRm(100, 10)).toBeCloseTo(133.333, 3);
    expect(epleyOneRm(100, 0)).toBe(0);
    expect(epleyOneRm(0, 5)).toBe(0);
    expect(epleyOneRm(-5, 5)).toBe(0);
    expect(epleyOneRm(Number.NaN, 5)).toBe(0);
  });
  it('formula is swappable', () => {
    expect(estimateOneRm(100, 5)).toBeCloseTo(116.667, 3);
    expect(estimateOneRm(100, 5, brzyckiOneRm)).toBeCloseTo(112.5, 3);
    expect(brzyckiOneRm(100, 40)).toBe(epleyOneRm(100, 40));
    expect(estimateOneRm(100, 5, (w, r) => w + r)).toBe(105);
  });
});

describe('history', () => {
  const old = session({ id: 'a', start: '2026-10-01T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[8, 60], [8, 60]] }] });
  const recent = session({
    id: 'b',
    start: '2026-10-08T10:00:00Z',
    exercises: [{ exerciseId: BENCH, sets: [[8, 62.5], [7, 62.5], [5, 70, false]], notes: 'felt good' }],
  });
  const unfinished = session({ id: 'c', start: '2026-10-10T10:00:00Z', minutes: null, exercises: [{ exerciseId: BENCH, sets: [[1, 200]] }] });
  const deleted = session({ id: 'd', start: '2026-10-09T10:00:00Z', deleted: true, exercises: [{ exerciseId: BENCH, sets: [[1, 150]] }] });
  const squatOnly = session({ id: 'e', start: '2026-10-09T12:00:00Z', exercises: [{ exerciseId: SQUAT, sets: [[5, 100]] }] });
  const all = [old, unfinished, recent, deleted, squatOnly];

  it('lists finished, non-deleted sessions newest first (FR-17)', () => {
    expect(listHistory(all).map((s) => s.id)).toEqual(['e', 'b', 'a']);
  });

  it('performed sets: completed only if the session has any completed set, else reps > 0', () => {
    const sets = recent.exercises[0]!.sets;
    expect(performedSets(sets, true)).toHaveLength(2);
    expect(performedSets([...sets, { id: 'z', reps: 0, weightKg: 10, completed: false }], false)).toHaveLength(3);
  });

  it('getLastPerformance returns sets of the most recent finished session (FR-18)', () => {
    const last = getLastPerformance(all, BENCH)!;
    expect(last.sessionId).toBe('b');
    expect(last.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [8, 62.5],
      [7, 62.5],
    ]);
    expect(last.notes).toBe('felt good');
    expect(getLastPerformance(all, BENCH, { excludeSessionId: 'b' })!.sessionId).toBe('a');
    expect(getLastPerformance(all, BENCH, { before: '2026-10-05T00:00:00Z' })!.sessionId).toBe('a');
    expect(getLastPerformance(all, 'bi-unknown')).toBeUndefined();
  });

  it('skips a session where the exercise had no performed set', () => {
    const skipped = session({
      id: 'f',
      start: '2026-10-12T10:00:00Z',
      exercises: [
        { exerciseId: SQUAT, sets: [[5, 100, true]] },
        { exerciseId: BENCH, sets: [[8, 65, false]] },
      ],
    });
    expect(getLastPerformance([...all, skipped], BENCH)!.sessionId).toBe('b');
  });

  it('merges sets when the exercise appears twice in a session', () => {
    const twice = session({
      id: 'g',
      start: '2026-10-13T10:00:00Z',
      exercises: [
        { exerciseId: BENCH, sets: [[5, 70]] },
        { exerciseId: BENCH, sets: [[10, 50]] },
      ],
    });
    expect(getLastPerformance([twice], BENCH)!.sets.map((x) => x.reps)).toEqual([5, 10]);
  });

  it('prefill provider pre-fills startWorkoutFromTemplate (FR-19)', () => {
    const ctx = ctxAt('2026-10-20T10:00:00Z');
    let t = createTemplate('Push', [BENCH, SQUAT, 'bi-deadlift'], ctx);
    t = setTemplateExerciseTargets(t, t.exercises[2]!.id, { plannedSets: 2, targetReps: 5, targetWeightKg: 120 }, ctx);
    const s = startWorkoutFromTemplate(t, ctx, { prefill: createPrefillProvider(all) });
    // template default plannedSets = 3; values come from last time (last set repeated)
    expect(s.exercises[0]!.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [8, 62.5],
      [7, 62.5],
      [7, 62.5],
    ]);
    expect(s.exercises[1]!.sets[0]).toMatchObject({ reps: 5, weightKg: 100, completed: false });
    expect(s.exercises[2]!.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [5, 120],
      [5, 120],
    ]);
  });

  it('prefillFor works with addSessionExercise (FR-18/19)', () => {
    const ctx = ctxAt('2026-10-20T10:00:00Z');
    let s = startEmptyWorkout(ctx);
    s = addSessionExercise(s, BENCH, ctx, { prefill: prefillFor(all, BENCH, { excludeSessionId: s.id }) });
    expect(s.exercises[0]!.sets.map((x) => [x.reps, x.weightKg])).toEqual([
      [8, 62.5],
      [7, 62.5],
    ]);
    expect(prefillFor(all, 'nope')).toBeUndefined();
  });

  it('summarizeSets: top set, est 1RM, volume', () => {
    const sum = summarizeSets(recent.exercises[0]!.sets.filter((x) => x.completed));
    expect(sum.topSet).toEqual({ weightKg: 62.5, reps: 8 });
    expect(sum.estimatedOneRmKg).toBeCloseTo(62.5 * (1 + 8 / 30));
    expect(sum.volumeKg).toBe(8 * 62.5 + 7 * 62.5);
    expect(sum.totalReps).toBe(15);
    expect(summarizeSets([]).topSet).toBeUndefined();
  });

  it('full history of a single exercise, newest first (FR-22)', () => {
    const h = getExerciseHistory(all, BENCH);
    expect(h.map((e) => e.sessionId)).toEqual(['b', 'a']);
    expect(h[0]).toMatchObject({ topSet: { weightKg: 62.5, reps: 8 }, setCount: 2, notes: 'felt good' });
    expect(h[1]!.volumeKg).toBe(960);
    expect(getExerciseHistory(all, SQUAT)).toHaveLength(1);
  });
});
