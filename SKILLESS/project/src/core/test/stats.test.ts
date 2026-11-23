import { describe, expect, it } from 'vitest';
import {
  buildBuckets,
  bucketStart,
  computeWorkoutStats,
  exerciseProgress,
  localDateString,
  resolveTimeRange,
  type WorkoutSession,
} from '../src';
import { session } from './fixtures';

const BENCH = 'bi-bench-press';
const SQUAT = 'bi-squat';
const NOW = '2026-11-17T12:00:00Z'; // Tuesday

describe('time ranges (FR-30)', () => {
  it('resolves ranges relative to now', () => {
    const iso = (r: ReturnType<typeof resolveTimeRange>) => new Date(r.startMs).toISOString().slice(0, 10);
    expect(iso(resolveTimeRange('week', { now: NOW }))).toBe('2026-11-11');
    expect(iso(resolveTimeRange('month', { now: NOW }))).toBe('2026-10-18');
    expect(iso(resolveTimeRange('6months', { now: NOW }))).toBe('2026-05-18');
    expect(iso(resolveTimeRange('year', { now: NOW }))).toBe('2025-11-18');
    expect(iso(resolveTimeRange('all', { now: NOW, earliest: '2024-01-05T10:00:00Z' }))).toBe('2024-01-05');
    expect(iso(resolveTimeRange('all', { now: NOW }))).toBe('2026-11-17');
    expect(resolveTimeRange('month', { now: '2026-03-31T12:00:00Z' }).startMs).toBe(Date.UTC(2026, 2, 1));
    expect(() => resolveTimeRange('decade' as never, { now: NOW })).toThrow();
  });

  it('default bucket per range', () => {
    expect(resolveTimeRange('week', { now: NOW }).bucket).toBe('day');
    expect(resolveTimeRange('month', { now: NOW }).bucket).toBe('week');
    expect(resolveTimeRange('year', { now: NOW }).bucket).toBe('month');
    expect(resolveTimeRange('year', { now: NOW, bucket: 'day' }).bucket).toBe('day');
  });

  it('buckets: weeks start Monday, months on the 1st, local offset honoured', () => {
    expect(new Date(bucketStart(Date.parse(NOW), 'week')).toISOString()).toBe('2026-11-16T00:00:00.000Z');
    expect(new Date(bucketStart(Date.parse(NOW), 'month')).toISOString()).toBe('2026-11-01T00:00:00.000Z');
    // 23:30 UTC on Sunday is Monday 00:30 in CET (+60)
    expect(localDateString('2026-11-15T23:30:00Z', 60)).toBe('2026-11-16');
    expect(new Date(bucketStart(Date.parse('2026-11-15T23:30:00Z'), 'week', 60)).toISOString()).toBe('2026-11-15T23:00:00.000Z');
    const grid = buildBuckets(resolveTimeRange('year', { now: NOW }));
    expect(grid.labels[0]).toBe('2025-11');
    expect(grid.labels[grid.labels.length - 1]).toBe('2026-11');
    expect(grid.starts).toHaveLength(13);
    expect(grid.indexOf(Date.parse('2026-02-14T10:00:00Z'))).toBe(3);
    expect(grid.indexOf(Date.parse('2030-01-01T00:00:00Z'))).toBe(-1);
  });
});

describe('computeWorkoutStats (FR-23/24/25)', () => {
  const sessions: WorkoutSession[] = [
    session({ start: '2026-11-16T10:00:00Z', minutes: 60, exercises: [{ exerciseId: BENCH, sets: [[5, 80], [5, 80], [5, 80, false]] }] }),
    session({
      start: '2026-11-17T08:00:00Z',
      minutes: 30,
      exercises: [
        { exerciseId: SQUAT, sets: [[5, 100]] },
        { exerciseId: BENCH, sets: [[3, 85]] },
      ],
    }),
    session({ start: '2026-11-12T10:00:00Z', minutes: 90, exercises: [{ exerciseId: SQUAT, sets: [[8, 90, false], [8, 90, false]] }] }),
    session({ start: '2026-11-01T10:00:00Z', minutes: 45, exercises: [{ exerciseId: SQUAT, sets: [[5, 90]] }] }),
    session({ start: '2026-11-16T18:00:00Z', minutes: null, exercises: [{ exerciseId: BENCH, sets: [[5, 100]] }] }),
    session({ start: '2026-11-15T18:00:00Z', deleted: true, exercises: [{ exerciseId: BENCH, sets: [[5, 100]] }] }),
  ];

  it('week range: daily buckets with counts, durations, sets/reps', () => {
    const st = computeWorkoutStats(sessions, { range: 'week', now: NOW });
    expect(st.buckets.map((b) => b.label)).toEqual([
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
      '2026-11-16',
      '2026-11-17',
    ]);
    expect(st.buckets.map((b) => b.workouts)).toEqual([0, 1, 0, 0, 0, 1, 1]);
    expect(st.totals.workouts).toBe(3);
    expect(st.totals.durationMs).toBe((60 + 30 + 90) * 60_000);
    expect(st.totals.avgDurationMs).toBe(60 * 60_000);
    // 11-12: nothing ticked → both sets with reps count; 11-16: only completed sets
    expect(st.buckets[1]).toMatchObject({ sets: 2, reps: 16, volumeKg: 1440 });
    expect(st.buckets[5]).toMatchObject({ sets: 2, reps: 10, volumeKg: 800, avgDurationMs: 3_600_000 });
    expect(st.totals).toMatchObject({ sets: 6, reps: 34 });
    expect(st.durations.map((d) => d.durationMs / 60_000)).toEqual([90, 60, 30]);
    expect(st.perExercise[0]).toMatchObject({ exerciseId: BENCH, sets: 3, reps: 13, sessions: 2 });
    expect(st.perExercise[1]).toMatchObject({ exerciseId: SQUAT, sets: 3, reps: 21, sessions: 2 });
  });

  it('per-exercise series (FR-25)', () => {
    const st = computeWorkoutStats(sessions, { range: 'week', now: NOW, exerciseId: SQUAT });
    expect(st.buckets.map((b) => b.exercise!.reps)).toEqual([0, 16, 0, 0, 0, 0, 5]);
    expect(computeWorkoutStats(sessions, { range: 'week', now: NOW }).buckets[0]!.exercise).toBeUndefined();
  });

  it('month range with weekly buckets; all range starts at first workout', () => {
    const m = computeWorkoutStats(sessions, { range: 'month', now: NOW });
    expect(m.totals.workouts).toBe(4);
    expect(m.buckets.reduce((a, b) => a + b.workouts, 0)).toBe(4);
    expect(m.buckets[m.buckets.length - 1]!.label).toBe('2026-11-16');
    const all = computeWorkoutStats(sessions, { range: 'all', now: NOW });
    expect(all.buckets.map((b) => b.label)).toEqual(['2026-11']);
    expect(all.totals.workouts).toBe(4);
    expect(computeWorkoutStats([], { range: 'all', now: NOW }).totals.workouts).toBe(0);
  });

  it('excludes sessions outside the range', () => {
    const old = session({ start: '2026-11-10T10:00:00Z', exercises: [] });
    expect(computeWorkoutStats([old], { range: 'week', now: NOW }).totals.workouts).toBe(0);
  });
});

describe('exerciseProgress (FR-27)', () => {
  const sessions = [
    session({ start: '2026-11-10T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[5, 80], [10, 70]] }] }),
    session({ start: '2026-11-03T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[5, 75]] }] }),
    session({ start: '2026-11-05T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[0, 0, false]] }, { exerciseId: SQUAT, sets: [[1, 1]] }] }),
    session({ start: '2025-01-01T10:00:00Z', exercises: [{ exerciseId: BENCH, sets: [[5, 50]] }] }),
  ];
  it('top set & est. 1RM per session, oldest first', () => {
    const p = exerciseProgress(sessions, BENCH, { now: NOW });
    expect(p.map((x) => x.topSetWeightKg)).toEqual([50, 75, 80]);
    const last = p[2]!;
    expect(last.topSetReps).toBe(5);
    // best e1RM: max(80*(1+5/30)=93.33, 70*(1+10/30)=93.33)
    expect(last.estimatedOneRmKg).toBeCloseTo(93.333, 2);
    expect(last.volumeKg).toBe(1100);
  });
  it('respects the time range', () => {
    expect(exerciseProgress(sessions, BENCH, { now: NOW, range: 'month' })).toHaveLength(2);
  });
});

describe('performance (NFR-10)', () => {
  it('3 years x 4 workouts/week computes quickly', () => {
    const exercises = ['bi-bench-press', 'bi-squat', 'bi-deadlift', 'bi-barbell-row', 'bi-pull-up', 'bi-overhead-press'];
    const sessions: WorkoutSession[] = [];
    const start = Date.parse('2023-11-20T08:00:00Z');
    for (let w = 0; w < 156; w++) {
      for (let d = 0; d < 4; d++) {
        const t = start + (w * 7 + d * 2) * 86_400_000;
        sessions.push(
          session({
            start: new Date(t).toISOString(),
            minutes: 70,
            exercises: exercises.slice(0, 5).map((ex, i) => ({
              exerciseId: exercises[(i + d) % exercises.length]!,
              sets: [
                [5, 60 + w * 0.3],
                [5, 60 + w * 0.3],
                [5, 60 + w * 0.3],
                [8, 50 + w * 0.2],
              ],
            })),
          }),
        );
      }
    }
    expect(sessions).toHaveLength(624);
    const t0 = Date.now();
    for (const range of ['week', 'month', '6months', 'year', 'all'] as const) {
      computeWorkoutStats(sessions, { range, now: NOW, exerciseId: BENCH });
    }
    const prog = exerciseProgress(sessions, BENCH, { now: NOW });
    const elapsed = Date.now() - t0;
    expect(prog.length).toBeGreaterThan(300);
    expect(computeWorkoutStats(sessions, { range: 'all', now: NOW }).totals.workouts).toBe(624);
    expect(elapsed).toBeLessThan(200);
  });
});
