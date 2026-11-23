import { describe, expect, it } from 'vitest';
import {
  bodyweightSeries, durationSeries, exerciseProgress, rangeStart, volumeSeries, volumeTotals, workoutCounts,
} from './stats';
import { session, set } from './testFixtures';

// Thursday 2026-11-19 12:00 local
const now = new Date(2026, 10, 19, 12);

describe('rangeStart', () => {
  it('computes local range starts', () => {
    expect(rangeStart('week', now)).toEqual(new Date(2026, 10, 13));
    expect(rangeStart('month', now)).toEqual(new Date(2026, 9, 21));
    expect(rangeStart('6months', now)).toEqual(new Date(2026, 5, 1));
    expect(rangeStart('year', now)).toEqual(new Date(2025, 11, 1));
    expect(rangeStart('all', now)).toBeNull();
  });
});

describe('workoutCounts buckets', () => {
  it('week: 7 daily buckets, boundary at local midnight', () => {
    const s = [
      session(new Date(2026, 10, 12, 23, 59), {}), // just outside
      session(new Date(2026, 10, 13, 0, 0), {}), // first bucket
      session(new Date(2026, 10, 19, 8), {}),
      session(new Date(2026, 10, 19, 9), {}, { active: true }), // unfinished ignored
    ];
    const r = workoutCounts(s, 'week', now);
    expect(r).toHaveLength(7);
    expect(r[0]).toEqual({ bucket: '2026-11-13', count: 1 });
    expect(r[6]).toEqual({ bucket: '2026-11-19', count: 1 });
  });
  it('month: weekly buckets keyed by Monday', () => {
    const r = workoutCounts([session(new Date(2026, 10, 16, 10), {}), session(new Date(2026, 10, 15, 10), {})], 'month', now);
    expect(r[0].bucket).toBe('2026-10-19'); // Monday of week containing Oct 21
    expect(r.at(-1)).toEqual({ bucket: '2026-11-16', count: 1 });
    expect(r.find((x) => x.bucket === '2026-11-09')?.count).toBe(1); // Sunday 15th belongs to week of 9th
  });
  it('year and all: monthly buckets', () => {
    const s = [session(new Date(2024, 2, 31, 23), {}), session(new Date(2026, 3, 1), {})];
    const y = workoutCounts(s, 'year', now);
    expect(y).toHaveLength(12);
    expect(y.find((x) => x.bucket === '2026-04')?.count).toBe(1);
    const all = workoutCounts(s, 'all', now);
    expect(all[0]).toEqual({ bucket: '2024-03', count: 1 });
    expect(all.at(-1)?.bucket).toBe('2026-11');
    expect(workoutCounts([], 'all', now)).toEqual([]);
  });
});

describe('series', () => {
  const a = session(new Date(2026, 10, 10, 10), { bench: [set(5, 80), set(5, 85), set(5, 90, false)], squat: [set(3, 120)] }, { minutes: 50 });
  const b = session(new Date(2026, 10, 17, 10), { bench: [set(8, 82.5)] }, { minutes: 70 });
  const del = session(new Date(2026, 10, 18, 10), { bench: [set(1, 300)] }, { deleted: true });
  const all = [b, a, del];

  it('duration series', () => {
    expect(durationSeries(all, 'month', now)).toEqual([{ date: '2026-11-10', minutes: 50 }, { date: '2026-11-17', minutes: 70 }]);
  });
  it('volume counts completed sets only', () => {
    expect(volumeSeries(all, 'month', now)).toEqual([{ date: '2026-11-10', sets: 3, reps: 13 }, { date: '2026-11-17', sets: 1, reps: 8 }]);
    expect(volumeTotals(all, 'month', now, 'bench')).toEqual({ sets: 3, reps: 18 });
    expect(volumeTotals(all, 'week', now)).toEqual({ sets: 1, reps: 8 });
  });
  it('exercise progress per session', () => {
    const p = exerciseProgress('bench', all, 'all', now);
    expect(p.map((x) => x.topSetKg)).toEqual([85, 82.5]);
    expect(p[1].e1rmKg).toBeCloseTo(82.5 * (1 + 8 / 30));
  });
  it('bodyweight series filters deleted and range, sorts', () => {
    const e = (date: string, weightKg: number, deleted?: boolean) => ({ id: date, date, weightKg, updatedAt: '', deleted });
    expect(bodyweightSeries([e('2026-11-18', 80), e('2026-11-12', 81), e('2026-11-14', 79), e('2026-11-15', 1, true)], 'week', now))
      .toEqual([{ date: '2026-11-14', weightKg: 79 }, { date: '2026-11-18', weightKg: 80 }]);
  });
});

it('handles ~1500 sessions quickly', () => {
  const many = Array.from({ length: 1500 }, (_, i) =>
    session(new Date(2021, 0, 1 + i), { bench: [set(5, 60 + i / 50), set(5, 60), set(5, 60)], squat: [set(5, 100), set(5, 100)] }),
  );
  const t0 = performance.now();
  for (const r of ['week', 'month', '6months', 'year', 'all'] as const) {
    workoutCounts(many, r, now);
    volumeSeries(many, r, now);
    durationSeries(many, r, now);
    exerciseProgress('bench', many, r, now);
  }
  expect(performance.now() - t0).toBeLessThan(1000);
  expect(exerciseProgress('bench', many, 'all', now)).toHaveLength(1500);
});
