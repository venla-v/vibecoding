/**
 * Statistics over workout history (FR-23..FR-27, TR-5).
 * All functions are pure and run in O(n) / O(n log n) over sessions and sets (NFR-10).
 */
import type { BodyweightEntry, EpochMs, IsoDate } from '../types';
import { estimate1RM } from '../oneRepMax';
import { countedSets, countedWorkouts, liveExercises, type FinishedWorkout } from './history';
import { createBuckets, isInRange, type BucketSize, type TimeRange } from './timeRange';

export interface BucketPoint {
  /** Bucket start (local time). */
  start: EpochMs;
  value: number;
}

/** FR-23: number of finished workouts per bucket in the range (empty buckets = 0). */
export function workoutCountSeries(
  history: readonly FinishedWorkout[],
  range: TimeRange,
  bucket: BucketSize,
): BucketPoint[] {
  const { buckets, get } = createBuckets(range, bucket, () => 0);
  for (const w of countedWorkouts(history)) {
    const b = get(w.session.startedAt);
    if (b) b.value += 1;
  }
  return buckets.map((b) => ({ start: b.start, value: b.value }));
}

/** Total number of finished workouts in the range. */
export function workoutCount(history: readonly FinishedWorkout[], range: TimeRange): number {
  return countedWorkouts(history).filter((w) => isInRange(w.session.startedAt, range)).length;
}

export interface DurationPoint {
  sessionId: string;
  /** Session start time. */
  t: EpochMs;
  minutes: number;
}

/**
 * FR-24: duration in minutes of each finished workout in the range, ascending by start.
 * Sessions without an end time or with end < start are skipped.
 */
export function workoutDurations(history: readonly FinishedWorkout[], range: TimeRange): DurationPoint[] {
  const out: DurationPoint[] = [];
  for (const w of countedWorkouts(history)) {
    const { startedAt, endedAt, id } = w.session;
    if (!isInRange(startedAt, range) || endedAt == null || endedAt < startedAt) continue;
    out.push({ sessionId: id, t: startedAt, minutes: (endedAt - startedAt) / 60000 });
  }
  return out;
}

export interface AverageDurationPoint {
  start: EpochMs;
  /** Average duration in minutes; null when the bucket has no workouts. */
  averageMinutes: number | null;
  totalMinutes: number;
  count: number;
}

/** FR-24: average and total workout duration per bucket. */
export function averageDurationSeries(
  history: readonly FinishedWorkout[],
  range: TimeRange,
  bucket: BucketSize,
): AverageDurationPoint[] {
  const { buckets, get } = createBuckets(range, bucket, () => ({ total: 0, count: 0 }));
  for (const d of workoutDurations(history, range)) {
    const b = get(d.t);
    if (b) {
      b.value.total += d.minutes;
      b.value.count += 1;
    }
  }
  return buckets.map((b) => ({
    start: b.start,
    averageMinutes: b.value.count > 0 ? b.value.total / b.value.count : null,
    totalMinutes: b.value.total,
    count: b.value.count,
  }));
}

export interface SetsRepsPoint {
  start: EpochMs;
  sets: number;
  reps: number;
}

export interface SetsRepsOptions {
  /** Restrict to one exercise (FR-25 per exercise); omit for all exercises. */
  exerciseId?: string;
}

/**
 * FR-25: total sets and reps per bucket, overall or for one exercise.
 * Only counted sets are included (see {@link countedSets}).
 */
export function setsAndRepsSeries(
  history: readonly FinishedWorkout[],
  range: TimeRange,
  bucket: BucketSize,
  opts: SetsRepsOptions = {},
): SetsRepsPoint[] {
  const { buckets, get } = createBuckets(range, bucket, () => ({ sets: 0, reps: 0 }));
  for (const w of countedWorkouts(history)) {
    const b = get(w.session.startedAt);
    if (!b) continue;
    for (const ex of liveExercises(w)) {
      if (opts.exerciseId !== undefined && ex.sessionExercise.exerciseId !== opts.exerciseId) continue;
      for (const s of countedSets(ex.sets)) {
        b.value.sets += 1;
        b.value.reps += s.reps;
      }
    }
  }
  return buckets.map((b) => ({ start: b.start, sets: b.value.sets, reps: b.value.reps }));
}

/** FR-25: total sets and reps in the range, overall or for one exercise. */
export function setsAndRepsTotals(
  history: readonly FinishedWorkout[],
  range: TimeRange,
  opts: SetsRepsOptions = {},
): { sets: number; reps: number } {
  let sets = 0;
  let reps = 0;
  for (const w of countedWorkouts(history)) {
    if (!isInRange(w.session.startedAt, range)) continue;
    for (const ex of liveExercises(w)) {
      if (opts.exerciseId !== undefined && ex.sessionExercise.exerciseId !== opts.exerciseId) continue;
      for (const s of countedSets(ex.sets)) {
        sets += 1;
        reps += s.reps;
      }
    }
  }
  return { sets, reps };
}

export interface BodyweightPoint {
  date: IsoDate;
  /** Local midnight of `date`. */
  t: EpochMs;
  weightKg: number;
}

/** Parses `yyyy-mm-dd` to local midnight; returns null for invalid input. */
export function isoDateToEpoch(date: IsoDate): EpochMs | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
  return dt.getTime();
}

/**
 * FR-26: bodyweight series in the range, ascending by date.
 * Tombstoned entries, invalid dates and non-positive weights are excluded.
 * If several live entries share a date, the most recently updated one wins.
 */
export function bodyweightSeries(entries: readonly BodyweightEntry[], range: TimeRange): BodyweightPoint[] {
  const byDate = new Map<IsoDate, BodyweightEntry>();
  for (const e of entries) {
    if (e.deletedAt != null || !(e.weightKg > 0)) continue;
    const prev = byDate.get(e.date);
    if (!prev || e.updatedAt >= prev.updatedAt) byDate.set(e.date, e);
  }
  const out: BodyweightPoint[] = [];
  for (const e of byDate.values()) {
    const t = isoDateToEpoch(e.date);
    if (t == null || !isInRange(t, range)) continue;
    out.push({ date: e.date, t, weightKg: e.weightKg });
  }
  return out.sort((a, b) => a.t - b.t);
}

export interface ExerciseProgressPoint {
  sessionId: string;
  /** Session start time. */
  t: EpochMs;
  /** Heaviest weight lifted for at least one rep in the session. */
  topSetWeightKg: number;
  /** Reps of the top set (most reps among sets at the top weight). */
  topSetReps: number;
  /** Best Epley-estimated 1RM among the session's sets. */
  bestE1rmKg: number;
}

/**
 * FR-27: per-session progress of one exercise (top-set weight and best e1RM),
 * ascending by session start. Sessions in which the exercise has no counted
 * set with weight > 0 are skipped. If `range` is omitted, all history is used.
 */
export function exerciseProgressSeries(
  history: readonly FinishedWorkout[],
  exerciseId: string,
  range?: TimeRange,
): ExerciseProgressPoint[] {
  const out: ExerciseProgressPoint[] = [];
  for (const w of countedWorkouts(history)) {
    if (range && !isInRange(w.session.startedAt, range)) continue;
    let top = 0;
    let topReps = 0;
    let best = 0;
    for (const ex of liveExercises(w)) {
      if (ex.sessionExercise.exerciseId !== exerciseId) continue;
      for (const s of countedSets(ex.sets)) {
        if (!(s.weightKg > 0)) continue;
        if (s.weightKg > top || (s.weightKg === top && s.reps > topReps)) {
          top = s.weightKg;
          topReps = s.reps;
        }
        const e = estimate1RM(s.weightKg, s.reps);
        if (e > best) best = e;
      }
    }
    if (top > 0) {
      out.push({ sessionId: w.session.id, t: w.session.startedAt, topSetWeightKg: top, topSetReps: topReps, bestE1rmKg: best });
    }
  }
  return out;
}
