import { toMs } from './context';
import type { WorkoutSession } from './models';
import { isFinishedSession, performedSets, sessionHasCompletedSets, summarizeSets } from './history';
import { DEFAULT_ONE_RM_FORMULA, type OneRmFormula } from './oneRm';
import {
  buildBuckets,
  inRange,
  resolveTimeRange,
  type BucketSize,
  type RangeOptions,
  type ResolvedRange,
  type TimeRange,
} from './timeRange';
import { workoutDurationMs } from './workouts';

/**
 * Statistics (FR-23, FR-24, FR-25, FR-27, FR-30; TR-5: computed from stored
 * sessions). Only finished, non-deleted sessions count. Sets and reps count
 * "performed" sets (see history.ts: completed sets, or all sets with reps > 0
 * in sessions where nothing was ticked). Every function makes a single pass over
 * sessions and sets (O(n)), so years of history stay fast (NFR-10).
 */

export interface StatsOptions extends RangeOptions {
  range: TimeRange;
  /** Override the default bucket size for the range. */
  bucket?: BucketSize;
  /** Also compute per-bucket sets/reps/volume for this exercise (FR-25 per exercise). */
  exerciseId?: string;
}

export interface SetRepTotals {
  sets: number;
  reps: number;
  /** Sum of reps * weight in kg. */
  volumeKg: number;
}

export interface StatsBucket extends SetRepTotals {
  /** Bucket start, ISO. */
  start: string;
  /** `YYYY-MM-DD` (day/week) or `YYYY-MM` (month). */
  label: string;
  workouts: number;
  totalDurationMs: number;
  /** 0 when there were no workouts. */
  avgDurationMs: number;
  /** Totals for `exerciseId` if requested. */
  exercise?: SetRepTotals;
}

export interface DurationPoint {
  sessionId: string;
  date: string;
  durationMs: number;
}

export interface ExerciseTotals extends SetRepTotals {
  exerciseId: string;
  /** Number of sessions in which the exercise was performed. */
  sessions: number;
}

export interface WorkoutStats {
  range: ResolvedRange;
  buckets: StatsBucket[];
  totals: SetRepTotals & { workouts: number; durationMs: number; avgDurationMs: number };
  /** One point per workout, oldest first (FR-24). */
  durations: DurationPoint[];
  /** Totals per exercise within the range, most sets first. */
  perExercise: ExerciseTotals[];
}

function earliestStart(sessions: readonly WorkoutSession[]): number | undefined {
  let min: number | undefined;
  for (const s of sessions) {
    if (!isFinishedSession(s)) continue;
    const ms = toMs(s.startedAt);
    if (min === undefined || ms < min) min = ms;
  }
  return min;
}

/** Resolve the range, using the earliest finished session for 'all'. */
export function resolveStatsRange(sessions: readonly WorkoutSession[], opts: StatsOptions): ResolvedRange {
  const earliest = opts.range === 'all' ? earliestStart(sessions) : undefined;
  return resolveTimeRange(opts.range, {
    ...(opts.now !== undefined ? { now: opts.now } : {}),
    ...(opts.utcOffsetMinutes !== undefined ? { utcOffsetMinutes: opts.utcOffsetMinutes } : {}),
    ...(opts.bucket ? { bucket: opts.bucket } : {}),
    ...(earliest !== undefined ? { earliest } : {}),
  });
}

/** Workout counts, durations and set/rep totals over a time range, bucketed. */
export function computeWorkoutStats(sessions: readonly WorkoutSession[], opts: StatsOptions): WorkoutStats {
  const range = resolveStatsRange(sessions, opts);
  const grid = buildBuckets(range);
  const buckets: StatsBucket[] = grid.starts.map((s, i) => {
    const b: StatsBucket = {
      start: new Date(s).toISOString(),
      label: grid.labels[i]!,
      workouts: 0,
      totalDurationMs: 0,
      avgDurationMs: 0,
      sets: 0,
      reps: 0,
      volumeKg: 0,
    };
    if (opts.exerciseId !== undefined) b.exercise = { sets: 0, reps: 0, volumeKg: 0 };
    return b;
  });
  const totals = { workouts: 0, durationMs: 0, avgDurationMs: 0, sets: 0, reps: 0, volumeKg: 0 };
  const durations: DurationPoint[] = [];
  const perExercise = new Map<string, ExerciseTotals>();

  for (const s of sessions) {
    if (!isFinishedSession(s)) continue;
    const ms = toMs(s.startedAt);
    if (!inRange(ms, range)) continue;
    const i = grid.indexOf(ms);
    if (i < 0) continue;
    const b = buckets[i]!;
    const dur = workoutDurationMs(s);
    b.workouts++;
    b.totalDurationMs += dur;
    totals.workouts++;
    totals.durationMs += dur;
    durations.push({ sessionId: s.id, date: s.startedAt, durationMs: dur });

    const hasCompleted = sessionHasCompletedSets(s);
    const seen = new Set<string>();
    for (const e of s.exercises) {
      const sets = performedSets(e.sets, hasCompleted);
      if (sets.length === 0) continue;
      let reps = 0;
      let vol = 0;
      for (const x of sets) {
        reps += x.reps;
        vol += x.reps * x.weightKg;
      }
      b.sets += sets.length;
      b.reps += reps;
      b.volumeKg += vol;
      if (b.exercise && e.exerciseId === opts.exerciseId) {
        b.exercise.sets += sets.length;
        b.exercise.reps += reps;
        b.exercise.volumeKg += vol;
      }
      let t = perExercise.get(e.exerciseId);
      if (!t) perExercise.set(e.exerciseId, (t = { exerciseId: e.exerciseId, sets: 0, reps: 0, volumeKg: 0, sessions: 0 }));
      t.sets += sets.length;
      t.reps += reps;
      t.volumeKg += vol;
      if (!seen.has(e.exerciseId)) {
        seen.add(e.exerciseId);
        t.sessions++;
      }
    }
  }
  for (const b of buckets) {
    b.avgDurationMs = b.workouts ? b.totalDurationMs / b.workouts : 0;
    totals.sets += b.sets;
    totals.reps += b.reps;
    totals.volumeKg += b.volumeKg;
  }
  totals.avgDurationMs = totals.workouts ? totals.durationMs / totals.workouts : 0;
  durations.sort((a, b) => toMs(a.date) - toMs(b.date));
  const perEx = [...perExercise.values()].sort((a, b) => b.sets - a.sets || a.exerciseId.localeCompare(b.exerciseId));
  return { range, buckets, totals, durations, perExercise: perEx };
}

export interface ExerciseProgressPoint {
  sessionId: string;
  /** startedAt of the session. */
  date: string;
  /** Heaviest weight lifted for reps > 0 (kg). */
  topSetWeightKg: number;
  topSetReps: number;
  /** Best estimated 1RM of the session (kg). */
  estimatedOneRmKg: number;
  volumeKg: number;
  sets: number;
  reps: number;
}

export interface ProgressOptions extends RangeOptions {
  /** Default 'all'. */
  range?: TimeRange;
  formula?: OneRmFormula;
}

/**
 * Top-set weight and estimated 1RM per session for one exercise, oldest first
 * (FR-27). Sessions where the exercise has no performed set with reps > 0 are skipped.
 */
export function exerciseProgress(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
  opts: ProgressOptions = {},
): ExerciseProgressPoint[] {
  const formula = opts.formula ?? DEFAULT_ONE_RM_FORMULA;
  const rangeName = opts.range ?? 'all';
  const range = rangeName === 'all' ? undefined : resolveStatsRange(sessions, { ...opts, range: rangeName });
  const points: Array<ExerciseProgressPoint & { ms: number }> = [];
  for (const s of sessions) {
    if (!isFinishedSession(s)) continue;
    const ms = toMs(s.startedAt);
    if (range && !inRange(ms, range)) continue;
    let hasCompleted: boolean | undefined;
    const sets = [];
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      hasCompleted ??= sessionHasCompletedSets(s);
      sets.push(...performedSets(e.sets, hasCompleted));
    }
    if (sets.length === 0) continue;
    const sum = summarizeSets(sets, formula);
    if (!sum.topSet) continue;
    points.push({
      ms,
      sessionId: s.id,
      date: s.startedAt,
      topSetWeightKg: sum.topSet.weightKg,
      topSetReps: sum.topSet.reps,
      estimatedOneRmKg: sum.estimatedOneRmKg,
      volumeKg: sum.volumeKg,
      sets: sum.setCount,
      reps: sum.totalReps,
    });
  }
  points.sort((a, b) => a.ms - b.ms);
  return points.map(({ ms: _ms, ...p }) => p);
}
