import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WEEKS_AHEAD,
  MAX_WEEKLY_CHANGE_FRACTION,
  MAX_WEEKS_AHEAD,
  MIN_PREDICTION_SESSIONS,
  MIN_PREDICTION_SPAN_DAYS,
  linearRegressionPredictor,
  predictExerciseProgress,
  type Predictor,
  type WorkoutSession,
} from '../src';
import { session } from './fixtures';

const BENCH = 'bi-bench-press';
const NOW = '2026-11-17T12:00:00Z';
const DAY = 86_400_000;
const WEEK = 7 * DAY;

function weekly(n: number, weight: (i: number) => number, reps = 5, endMs = Date.parse('2026-11-16T10:00:00Z')): WorkoutSession[] {
  return Array.from({ length: n }, (_, i) =>
    session({
      start: new Date(endMs - (n - 1 - i) * WEEK).toISOString(),
      exercises: [{ exerciseId: BENCH, sets: [[reps, weight(i)]] }],
    }),
  );
}

describe('linearRegressionPredictor (TR-6)', () => {
  it('fits a perfect line with r2 = 1 and projects weekly', () => {
    const base = Date.parse('2026-10-01T00:00:00Z');
    const points = [0, 1, 2, 3].map((w) => ({ date: new Date(base + w * WEEK).toISOString(), value: 100 + w }));
    const r = linearRegressionPredictor.predict({ points, now: base + 3 * WEEK, weeksAhead: 4 });
    expect(r.isEstimate).toBe(true);
    expect(r.method).toBe('linear-least-squares');
    expect(r.r2).toBeCloseTo(1);
    expect(r.slopePerWeek).toBeCloseTo(1);
    expect(r.slopeClamped).toBe(false);
    expect(r.fitted.map((p) => p.value)).toEqual([100, 101, 102, 103].map((v) => expect.closeTo(v, 6)));
    expect(r.projected).toHaveLength(4);
    expect(r.projected[0]!.date).toBe(new Date(base + 4 * WEEK).toISOString());
    expect(r.projected[3]!.value).toBeCloseTo(107);
  });

  it('noisy data: 0 <= r2 < 1; flat data: slope 0, r2 1', () => {
    const base = Date.parse('2026-10-01T00:00:00Z');
    const noisy = [100, 104, 99, 105, 101].map((v, i) => ({ date: new Date(base + i * WEEK).toISOString(), value: v }));
    const r = linearRegressionPredictor.predict({ points: noisy, now: base + 5 * WEEK, weeksAhead: 2 });
    expect(r.r2).toBeGreaterThanOrEqual(0);
    expect(r.r2).toBeLessThan(1);
    const flat = [80, 80, 80].map((v, i) => ({ date: new Date(base + i * WEEK).toISOString(), value: v }));
    const f = linearRegressionPredictor.predict({ points: flat, now: base, weeksAhead: 1 });
    expect(f.slopePerWeek).toBe(0);
    expect(f.r2).toBe(1);
  });

  it('clamps implausible slopes and never projects negative values', () => {
    const base = Date.parse('2026-10-01T00:00:00Z');
    const up = [50, 100, 150, 200].map((v, i) => ({ date: new Date(base + i * WEEK).toISOString(), value: v }));
    const r = linearRegressionPredictor.predict({ points: up, now: base + 3 * WEEK, weeksAhead: 2 });
    expect(r.slopeClamped).toBe(true);
    expect(r.slopePerWeek).toBeCloseTo(125 * MAX_WEEKLY_CHANGE_FRACTION);
    const down = [200, 150, 100, 50].map((v, i) => ({ date: new Date(base + i * WEEK).toISOString(), value: v }));
    const d = linearRegressionPredictor.predict({ points: down, now: base + 3 * WEEK, weeksAhead: MAX_WEEKS_AHEAD + 100 });
    expect(d.projected).toHaveLength(MAX_WEEKS_AHEAD);
    expect(d.projected.every((p) => p.value >= 0)).toBe(true);
    expect(linearRegressionPredictor.predict({ points: [], weeksAhead: 3 }).projected).toEqual([]);
  });
});

describe('predictExerciseProgress (FR-28/29, TR-7/8)', () => {
  it('exports the minimum-data rule', () => {
    expect(MIN_PREDICTION_SESSIONS).toBe(4);
    expect(MIN_PREDICTION_SPAN_DAYS).toBe(14);
  });

  it('unavailable with too few sessions', () => {
    const r = predictExerciseProgress(weekly(3, (i) => 80 + i), BENCH, { now: NOW });
    expect(r).toMatchObject({ available: false, reason: 'not-enough-sessions', sessions: 3 });
  });

  it('unavailable when sessions span less than 14 days', () => {
    const s = [0, 2, 4, 6].map((d) =>
      session({ start: new Date(Date.parse('2026-11-08T10:00:00Z') + d * DAY).toISOString(), exercises: [{ exerciseId: BENCH, sets: [[5, 80]] }] }),
    );
    expect(predictExerciseProgress(s, BENCH, { now: NOW })).toMatchObject({ available: false, reason: 'span-too-short' });
  });

  it('unavailable without weight data (bodyweight exercise)', () => {
    expect(predictExerciseProgress(weekly(5, () => 0, 10), BENCH, { now: NOW })).toMatchObject({ available: false, reason: 'no-weight-data' });
  });

  it('ignores sessions outside the lookback window', () => {
    const old = weekly(6, (i) => 80 + i, 5, Date.parse('2025-06-01T10:00:00Z'));
    expect(predictExerciseProgress(old, BENCH, { now: NOW })).toMatchObject({ available: false, sessions: 0 });
    expect(predictExerciseProgress(old, BENCH, { now: NOW, lookbackDays: 3650 }).available).toBe(true);
  });

  it('predicts both est. 1RM and top-set weight, marked as estimate', () => {
    const r = predictExerciseProgress(weekly(6, (i) => 80 + i * 1.25), BENCH, { now: NOW });
    if (!r.available) throw new Error('expected available');
    expect(r.isEstimate).toBe(true);
    expect(r.method).toBe('linear-least-squares');
    expect(r.history).toHaveLength(6);
    expect(r.topSetWeight.projected).toHaveLength(DEFAULT_WEEKS_AHEAD);
    expect(r.topSetWeight.slopePerWeek).toBeCloseTo(1.25);
    expect(r.estimatedOneRm.slopePerWeek).toBeCloseTo(1.25 * (1 + 5 / 30));
    expect(r.topSetWeight.projected[0]!.value).toBeGreaterThan(86.25);
    expect(r.estimatedOneRm.isEstimate).toBe(true);
  });

  it('predictor is swappable (TR-8)', () => {
    const constant: Predictor = {
      method: 'constant',
      predict: (req) => ({
        isEstimate: true,
        method: 'constant',
        r2: 0,
        slopePerWeek: 0,
        slopeClamped: false,
        fitted: req.points.map((p) => ({ ...p })),
        projected: [{ date: NOW, value: 42 }],
      }),
    };
    const r = predictExerciseProgress(weekly(5, () => 80), BENCH, { now: NOW, predictor: constant, weeksAhead: 1 });
    expect(r.available && r.method).toBe('constant');
    expect(r.available && r.topSetWeight.projected[0]!.value).toBe(42);
  });
});
