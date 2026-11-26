import { describe, expect, it } from 'vitest';
import type { BodyweightEntry, WorkoutSession } from './models';
import {
  bodyweightSeries, bucketFor, durationSeries, exerciseProgress, rangeStart, volumeSeries,
  workoutCountSeries, workoutCountTotal,
} from './stats';

const NOW = new Date('2026-03-18T12:00:00Z'); // Wednesday
let n = 0;
const sess = (startedAt: string, sets: Array<[number, number, boolean?]> = [[100, 5]], o: Partial<WorkoutSession> = {}, exId = 'bench'): WorkoutSession => ({
  id: `s${n++}`, updatedAt: startedAt, startedAt, endedAt: new Date(Date.parse(startedAt) + 3600_000).toISOString(), status: 'finished',
  exercises: [{ id: 'e', exerciseId: exId, exerciseName: 'Bench', sets: sets.map(([w, r, c], i) => ({ id: `x${i}`, weightKg: w, reps: r, completed: c ?? true })) }], ...o,
});

describe('ranges', () => {
  it('buckets', () => {
    expect(bucketFor('week')).toBe('day');
    expect(bucketFor('month')).toBe('week');
    expect(bucketFor('6months')).toBe('week');
    expect(bucketFor('year')).toBe('month');
    expect(bucketFor('all')).toBe('month');
  });
  it('rangeStart', () => {
    expect(rangeStart('all', NOW)).toBeNull();
    expect(rangeStart('week', NOW)!.toISOString()).toBe('2026-03-12T00:00:00.000Z');
    expect(rangeStart('month', NOW)!.toISOString()).toBe('2026-02-18T00:00:00.000Z');
  });
});

describe('workout counts', () => {
  it('empty data', () => {
    expect(workoutCountSeries([], 'all', NOW)).toEqual([]);
    expect(workoutCountTotal([], 'week', NOW)).toBe(0);
    expect(durationSeries([], 'week', NOW)).toEqual([]);
    expect(volumeSeries([], 'all', NOW)).toEqual({ sets: [], reps: [] });
    expect(bodyweightSeries([], 'all', NOW)).toEqual([]);
    expect(exerciseProgress([], 'bench')).toEqual([]);
  });
  it('week: daily buckets with zeros, boundary included', () => {
    const s = [sess('2026-03-12T00:00:00.000Z'), sess('2026-03-11T23:59:59.000Z'), sess('2026-03-18T08:00:00Z'), sess('2026-03-18T09:00:00Z')];
    const series = workoutCountSeries(s, 'week', NOW);
    expect(series).toHaveLength(7);
    expect(series[0]).toEqual({ date: '2026-03-12', value: 1 });
    expect(series[1]).toEqual({ date: '2026-03-13', value: 0 });
    expect(series[6]).toEqual({ date: '2026-03-18', value: 2 });
    expect(workoutCountTotal(s, 'week', NOW)).toBe(3);
  });
  it('month: weeks start Monday', () => {
    // 2026-03-15 is Sunday, 2026-03-16 Monday
    const s = [sess('2026-03-15T10:00:00Z'), sess('2026-03-16T10:00:00Z'), sess('2026-03-17T10:00:00Z')];
    const m = Object.fromEntries(workoutCountSeries(s, 'month', NOW).map((p) => [p.date, p.value]));
    expect(m['2026-03-09']).toBe(1);
    expect(m['2026-03-16']).toBe(2);
    expect(m['2026-02-16']).toBe(0);
  });
  it('all: monthly from earliest session', () => {
    const series = workoutCountSeries([sess('2025-12-20T10:00:00Z'), sess('2026-03-01T00:00:00Z')], 'all', NOW);
    expect(series.map((p) => p.date)).toEqual(['2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01']);
    expect(series.map((p) => p.value)).toEqual([1, 0, 0, 1]);
  });
  it('ignores active and deleted sessions', () => {
    const s = [sess('2026-03-17T10:00:00Z', undefined, { status: 'active' }), sess('2026-03-17T10:00:00Z', undefined, { deleted: true })];
    expect(workoutCountTotal(s, 'week', NOW)).toBe(0);
  });
});

describe('duration and volume', () => {
  it('duration in minutes per session', () => {
    expect(durationSeries([sess('2026-03-17T10:00:00Z')], 'week', NOW)).toEqual([{ date: '2026-03-17', value: 60 }]);
  });
  it('sums completed sets and reps, overall and per exercise', () => {
    const s = [sess('2026-03-17T10:00:00Z', [[100, 5], [100, 5], [100, 5, false]]), sess('2026-03-17T11:00:00Z', [[50, 10]], {}, 'squat')];
    const all = volumeSeries(s, 'week', NOW);
    expect(all.sets.at(-2)).toEqual({ date: '2026-03-17', value: 3 });
    expect(all.reps.at(-2)).toEqual({ date: '2026-03-17', value: 20 });
    const b = volumeSeries(s, 'week', NOW, 'bench');
    expect(b.sets.at(-2)!.value).toBe(2);
    expect(b.reps.at(-2)!.value).toBe(10);
  });
});

describe('bodyweight series', () => {
  const e = (date: string, w: number, deleted?: boolean): BodyweightEntry => ({ id: date, updatedAt: date, date, weightKg: w, deleted });
  it('sorted, non-deleted, within range', () => {
    const r = bodyweightSeries([e('2026-03-17', 80), e('2026-03-12', 81), e('2026-03-11', 90), e('2026-03-14', 70, true)], 'week', NOW);
    expect(r).toEqual([{ date: '2026-03-12', value: 81 }, { date: '2026-03-17', value: 80 }]);
    expect(bodyweightSeries([e('2020-01-01', 90)], 'all', NOW)).toHaveLength(1);
  });
});

describe('exerciseProgress', () => {
  it('top set and e1rm per session, oldest first, bad data excluded', () => {
    const s = [
      sess('2026-03-10T10:00:00Z', [[100, 5], [110, 1]]),
      sess('2026-03-03T10:00:00Z', [[60, 10]]),
      sess('2026-03-05T10:00:00Z', [[0, 10]]),
      sess('2026-03-06T10:00:00Z', [[200, 5, false]]),
    ];
    const p = exerciseProgress(s, 'bench', 'all', NOW);
    expect(p).toHaveLength(2);
    expect(p[0].date).toBe('2026-03-03T10:00:00Z');
    expect(p[1]).toMatchObject({ topSetKg: 110 });
    expect(p[1].e1rmKg).toBeCloseTo(100 * (1 + 5 / 30));
  });
  it('respects range', () => {
    expect(exerciseProgress([sess('2026-01-01T10:00:00Z')], 'bench', 'week', NOW)).toEqual([]);
  });
});

describe('performance', () => {
  it('handles ~1500 sessions quickly', () => {
    const s: WorkoutSession[] = [];
    for (let i = 0; i < 1500; i++) s.push(sess(new Date(Date.UTC(2022, 0, 1) + i * 86400_000 * 0.9).toISOString(), [[100 + (i % 20), 5], [90, 8]]));
    const t = performance.now();
    workoutCountSeries(s, 'all', NOW); durationSeries(s, 'all', NOW); volumeSeries(s, 'all', NOW, 'bench'); exerciseProgress(s, 'bench', 'all', NOW);
    expect(performance.now() - t).toBeLessThan(200);
  });
});
