import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  LinearTrendPredictor,
  predictExerciseProgress,
  predictProgress,
  PREDICTION_MIN_SESSIONS,
  PREDICTION_MIN_SPAN_DAYS,
  type Predictor,
} from '../../src/analytics';
import { estimate1RM } from '../../src/oneRepMax';
import { at, workout } from './fixtures';

const t0 = at(2026, 1, 5);
const linear = (n: number, everyDays: number, start: number, perDay: number) =>
  Array.from({ length: n }, (_, i) => ({ t: t0 + i * everyDays * DAY_MS, value: start + perDay * i * everyDays }));

describe('predictProgress availability (FR-29, TR-7)', () => {
  it('exports sensible defaults', () => {
    expect(PREDICTION_MIN_SESSIONS).toBe(4);
    expect(PREDICTION_MIN_SPAN_DAYS).toBe(14);
  });
  it('is unavailable with too few sessions', () => {
    const r = predictProgress(linear(3, 10, 100, 0.5));
    expect(r).toMatchObject({ available: false, reason: 'not_enough_sessions', sessions: 3 });
    expect(predictProgress([])).toMatchObject({ available: false, reason: 'not_enough_sessions' });
  });
  it('is unavailable when sessions span less than the minimum days', () => {
    const r = predictProgress(linear(6, 2, 100, 0.5)); // spans 10 days
    expect(r).toMatchObject({ available: false, reason: 'not_enough_time_span' });
  });
  it('counts distinct sessions only and ignores non-positive values', () => {
    const pts = [...linear(3, 7, 100, 1), { t: t0, value: 90 }, { t: t0 + 30 * DAY_MS, value: 0 }];
    expect(predictProgress(pts)).toMatchObject({ available: false, sessions: 3 });
  });
  it('thresholds are configurable', () => {
    expect(predictProgress(linear(3, 2, 100, 1), { minSessions: 3, minSpanDays: 4 }).available).toBe(true);
  });
});

describe('predictProgress projection (FR-28, TR-6)', () => {
  it('projects linear data exactly and is marked as estimate', () => {
    const r = predictProgress(linear(6, 7, 100, 0.25)); // +1.75 kg/week
    if (!r.available) throw new Error('expected available');
    expect(r.isEstimate).toBe(true);
    expect(r.predictorId).toBe('linear-trend');
    expect(r.slopePerDay).toBeCloseTo(0.25, 9);
    expect(r.slopePerWeek).toBeCloseTo(1.75, 9);
    expect(r.intercept).toBeCloseTo(100, 9);
    expect(r.series).toHaveLength(9); // last point + 8 weekly steps
    const last = t0 + 35 * DAY_MS;
    expect(r.series[0]!.t).toBe(last);
    expect(r.series[0]!.value).toBeCloseTo(100 + 0.25 * 35, 9);
    expect(r.series[8]!.t).toBe(last + 56 * DAY_MS);
    expect(r.series[8]!.value).toBeCloseTo(100 + 0.25 * 91, 9);
    expect(r.metadata.r2).toBeCloseTo(1, 9);
    expect(r.fitted).toHaveLength(6);
  });
  it('never predicts below zero', () => {
    const r = predictProgress(linear(5, 7, 40, -1.5), { horizonDays: 365 });
    if (!r.available) throw new Error('expected available');
    expect(r.series.every((p) => p.value >= 0)).toBe(true);
    expect(r.series[r.series.length - 1]!.value).toBe(0);
  });
  it('accepts unsorted input', () => {
    const r = predictProgress(linear(5, 7, 100, 1).reverse());
    if (!r.available) throw new Error('expected available');
    expect(r.slopePerDay).toBeCloseTo(1, 9);
  });
  it('uses a swapped-in predictor without other changes (TR-8)', () => {
    const flat: Predictor = {
      id: 'flat',
      description: 'last value',
      predict: ({ points, targetTimes }) => {
        const v = points[points.length - 1]!.value;
        return { projected: targetTimes.map((t) => ({ t, value: v })), fitted: [], slopePerDay: 0, intercept: v, originT: 0, metadata: {} };
      },
    };
    const r = predictProgress(linear(5, 7, 100, 1), { predictor: flat });
    expect(r).toMatchObject({ available: true, predictorId: 'flat', slopePerDay: 0 });
    const failing: Predictor = { id: 'x', description: '', predict: () => null };
    expect(predictProgress(linear(5, 7, 100, 1), { predictor: failing })).toMatchObject({ available: false, reason: 'model_failed' });
  });
  it('LinearTrendPredictor returns null for degenerate input', () => {
    const p = new LinearTrendPredictor();
    expect(p.predict({ points: [{ t: 1, value: 1 }], targetTimes: [] })).toBeNull();
    expect(p.predict({ points: [{ t: 1, value: 1 }, { t: 1, value: 2 }], targetTimes: [] })).toBeNull();
  });
});

describe('predictExerciseProgress (FR-28)', () => {
  it('predicts both e1RM and top-set weight', () => {
    const history = Array.from({ length: 6 }, (_, i) =>
      workout({
        start: t0 + i * 7 * DAY_MS,
        exercises: [{ exerciseId: 'bench', sets: [{ reps: 5, kg: 80 + 2.5 * i }, { reps: 8, kg: 70 }] }],
      }),
    );
    const r = predictExerciseProgress(history, 'bench');
    if (!r.topSet.available || !r.e1rm.available) throw new Error('expected available');
    expect(r.topSet.slopePerWeek).toBeCloseTo(2.5, 6);
    expect(r.e1rm.history[0]!.value).toBeCloseTo(Math.max(estimate1RM(80, 5), estimate1RM(70, 8)), 9);
    expect(predictExerciseProgress(history.slice(0, 2), 'bench').e1rm.available).toBe(false);
  });
});
