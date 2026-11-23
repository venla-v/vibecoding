import { describe, expect, it } from 'vitest';
import {
  averageDurationSeries,
  bodyweightSeries,
  countedSets,
  exerciseProgressSeries,
  setsAndRepsSeries,
  setsAndRepsTotals,
  workoutCount,
  workoutCountSeries,
  workoutDurations,
} from '../../src/analytics';
import { estimate1RM } from '../../src/oneRepMax';
import { at, bw, workout } from './fixtures';

const range = { from: at(2026, 11, 2, 0), to: at(2026, 11, 30, 23) };

const history = [
  workout({
    start: at(2026, 11, 2, 18),
    minutes: 60,
    exercises: [
      { exerciseId: 'bench', sets: [{ reps: 5, kg: 80 }, { reps: 5, kg: 85 }, { reps: 3, kg: 85 }] },
      { exerciseId: 'squat', sets: [{ reps: 5, kg: 100 }] },
    ],
  }),
  workout({
    start: at(2026, 11, 4, 18),
    minutes: 90,
    exercises: [{ exerciseId: 'bench', sets: [{ reps: 8, kg: 80 }, { reps: 0, kg: 90 }] }],
  }),
  workout({ start: at(2026, 11, 10, 18), minutes: 30, exercises: [] }),
  workout({ start: at(2026, 11, 11, 18), deleted: true, exercises: [{ exerciseId: 'bench', sets: [{ reps: 1, kg: 200 }] }] }),
  workout({ start: at(2026, 11, 12, 18), status: 'active' }),
  workout({ start: at(2026, 10, 30, 18) }), // outside range
];

describe('countedSets', () => {
  it('uses completed sets with reps > 0', () => {
    const sets = [
      { reps: 5, weightKg: 50, completed: true, deletedAt: null },
      { reps: 5, weightKg: 60, completed: false, deletedAt: null },
      { reps: 0, weightKg: 70, completed: true, deletedAt: null },
      { reps: 5, weightKg: 70, completed: true, deletedAt: 1 },
    ];
    expect(countedSets(sets).map((s) => s.weightKg)).toEqual([50]);
  });
  it('falls back to all sets with reps > 0 when none is completed', () => {
    const sets = [
      { reps: 5, weightKg: 50, completed: false },
      { reps: 0, weightKg: 60, completed: false },
    ];
    expect(countedSets(sets).map((s) => s.weightKg)).toEqual([50]);
  });
});

describe('workout counts (FR-23)', () => {
  it('counts finished, live workouts per week', () => {
    const series = workoutCountSeries(history, range, 'week');
    expect(series[0]).toEqual({ start: at(2026, 11, 2, 0), value: 2 }); // week of Mon Nov 2: Nov 2 & Nov 4
    expect(series[1]!.value).toBe(1);
    expect(series.reduce((a, b) => a + b.value, 0)).toBe(3);
    expect(workoutCount(history, range)).toBe(3);
  });
});

describe('durations (FR-24)', () => {
  it('lists minutes per session and averages per bucket', () => {
    expect(workoutDurations(history, range).map((d) => d.minutes)).toEqual([60, 90, 30]);
    const avg = averageDurationSeries(history, range, 'week');
    expect(avg[0]).toMatchObject({ averageMinutes: 75, totalMinutes: 150, count: 2 });
    expect(avg[1]).toMatchObject({ averageMinutes: 30, count: 1 });
    expect(avg[2]).toMatchObject({ averageMinutes: null, count: 0 });
  });
  it('skips sessions without end time', () => {
    const w = workout({ start: at(2026, 11, 3) });
    w.session.endedAt = null;
    expect(workoutDurations([w], range)).toEqual([]);
  });
});

describe('sets and reps (FR-25)', () => {
  it('totals overall and per exercise', () => {
    expect(setsAndRepsTotals(history, range)).toEqual({ sets: 5, reps: 26 });
    expect(setsAndRepsTotals(history, range, { exerciseId: 'bench' })).toEqual({ sets: 4, reps: 21 });
    const series = setsAndRepsSeries(history, range, 'week', { exerciseId: 'squat' });
    expect(series[0]).toMatchObject({ sets: 1, reps: 5 });
    expect(series[1]).toMatchObject({ sets: 0, reps: 0 });
  });
});

describe('bodyweight (FR-26)', () => {
  it('sorts, filters tombstones and range, latest edit per date wins', () => {
    const entries = [
      bw('2026-11-10', 80),
      bw('2026-11-03', 81, { updatedAt: 1 }),
      bw('2026-11-03', 81.5, { updatedAt: 2 }),
      bw('2026-11-05', 99, { deleted: true }),
      bw('2026-10-01', 82),
      bw('bad', 70),
    ];
    expect(bodyweightSeries(entries, range).map((p) => [p.date, p.weightKg])).toEqual([
      ['2026-11-03', 81.5],
      ['2026-11-10', 80],
    ]);
  });
});

describe('exercise progress (FR-27)', () => {
  it('gives top-set weight and best e1RM per session', () => {
    const p = exerciseProgressSeries(history, 'bench');
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ topSetWeightKg: 85, topSetReps: 5, bestE1rmKg: estimate1RM(85, 5) });
    expect(p[1]).toMatchObject({ topSetWeightKg: 80, topSetReps: 8, bestE1rmKg: estimate1RM(80, 8) });
  });
  it('respects range and unknown exercises', () => {
    expect(exerciseProgressSeries(history, 'bench', { from: at(2026, 11, 3), to: at(2026, 11, 30) })).toHaveLength(1);
    expect(exerciseProgressSeries(history, 'deadlift')).toEqual([]);
  });
});
