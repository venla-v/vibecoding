import { describe, expect, it } from 'vitest';
import {
  averageDurationSeries,
  bucketSizeForRange,
  DAY_MS,
  exerciseProgressSeries,
  exportWorkoutsCsv,
  getTimeRange,
  predictExerciseProgress,
  previousSetsForExercise,
  setsAndRepsSeries,
  workoutCountSeries,
  type FinishedWorkout,
} from '../../src/analytics';
import { at, workout } from './fixtures';

// NFR-10: ~5 years, 4 sessions/week x 6 exercises x 4 sets ≈ 25k sets.
describe('analytics performance (NFR-10)', () => {
  const start = at(2021, 11, 1);
  const exerciseIds = ['bench', 'squat', 'deadlift', 'ohp', 'row', 'curl'];
  const history: FinishedWorkout[] = [];
  for (let week = 0; week < 52 * 5; week++) {
    for (const day of [0, 1, 3, 4]) {
      const t = start + (week * 7 + day) * DAY_MS;
      history.push(
        workout({
          start: t,
          minutes: 60 + (week % 30),
          exercises: exerciseIds.map((exerciseId, i) => ({
            exerciseId,
            sets: [0, 1, 2, 3].map((s) => ({ reps: 5 + s, kg: 40 + i * 10 + week * 0.1 })),
          })),
        }),
      );
    }
  }
  const now = start + 52 * 5 * 7 * DAY_MS;

  it('computes all statistics for all-time and yearly ranges well under 1 s', () => {
    expect(history.length).toBe(1040);
    const t0 = performance.now();
    for (const key of ['all', 'year'] as const) {
      const range = getTimeRange(key, now, start);
      const size = bucketSizeForRange(key);
      workoutCountSeries(history, range, size);
      averageDurationSeries(history, range, size);
      setsAndRepsSeries(history, range, size);
      setsAndRepsSeries(history, range, size, { exerciseId: 'bench' });
      exerciseProgressSeries(history, 'bench', range);
    }
    const pred = predictExerciseProgress(history, 'squat');
    previousSetsForExercise(history, 'deadlift');
    const csv = exportWorkoutsCsv(history, 'kg');
    const elapsed = performance.now() - t0;
    expect(pred.e1rm.available).toBe(true);
    expect(csv.split('\r\n').length).toBe(1040 * 24 + 2);
    expect(elapsed).toBeLessThan(1000);
  });
});
