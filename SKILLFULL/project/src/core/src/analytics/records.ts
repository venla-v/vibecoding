/**
 * Personal record (PR) detection (FR-20).
 *
 * Definitions (all compared against the exercise's *previous* counted sets):
 * - weight: the set's weight is strictly heavier than any previous set.
 * - reps:   the set has strictly more reps than any previous set done at the
 *           same or a heavier weight (and at least one such set exists).
 * - e1rm:   the set's Epley-estimated 1RM is strictly higher than any previous set's.
 *
 * With no previous history nothing is reported: a first-ever set does not
 * "beat" a previous best. Sets with reps < 1 or weight <= 0 never produce a
 * weight or e1RM PR (bodyweight exercises logged at 0 kg can still get a reps PR).
 */
import { estimate1RM } from '../oneRepMax';
import { countedSets, countedWorkouts, liveExercises, type FinishedWorkout, type SetLike } from './history';

export type PrKind = 'weight' | 'reps' | 'e1rm';

export interface SetPerformance {
  weightKg: number;
  reps: number;
}

/** Relative tolerance for float comparisons (e.g. lb→kg conversions). */
const EPS = 1e-9;

function valid(s: SetPerformance): boolean {
  return Number.isFinite(s.weightKg) && Number.isFinite(s.reps) && s.reps >= 1 && s.weightKg >= 0;
}

export function isWeightPR(previous: readonly SetPerformance[], set: SetPerformance): boolean {
  if (!valid(set) || set.weightKg <= 0) return false;
  let max = -Infinity;
  for (const p of previous) if (valid(p) && p.weightKg > max) max = p.weightKg;
  return max > -Infinity && set.weightKg > max + EPS;
}

export function isRepsPR(previous: readonly SetPerformance[], set: SetPerformance): boolean {
  if (!valid(set)) return false;
  let max = -Infinity;
  for (const p of previous) {
    if (valid(p) && p.weightKg >= set.weightKg - EPS && p.reps > max) max = p.reps;
  }
  return max > -Infinity && set.reps > max;
}

export function isE1rmPR(previous: readonly SetPerformance[], set: SetPerformance): boolean {
  if (!valid(set) || set.weightKg <= 0) return false;
  let max = -Infinity;
  for (const p of previous) if (valid(p)) max = Math.max(max, estimate1RM(p.weightKg, p.reps));
  return max > -Infinity && estimate1RM(set.weightKg, set.reps) > max + EPS;
}

/** Returns all PR kinds the new set achieves versus the previous sets. O(n). */
export function detectPersonalRecords(previous: readonly SetPerformance[], set: SetPerformance): PrKind[] {
  const kinds: PrKind[] = [];
  if (isWeightPR(previous, set)) kinds.push('weight');
  if (isRepsPR(previous, set)) kinds.push('reps');
  if (isE1rmPR(previous, set)) kinds.push('e1rm');
  return kinds;
}

/**
 * Previous counted sets of an exercise from finished workouts, optionally
 * excluding one session (e.g. the active one being logged). Feed the result to
 * {@link detectPersonalRecords}.
 */
export function previousSetsForExercise(
  history: readonly FinishedWorkout[],
  exerciseId: string,
  opts: { excludeSessionId?: string } = {},
): SetPerformance[] {
  const out: SetPerformance[] = [];
  for (const w of countedWorkouts(history)) {
    if (w.session.id === opts.excludeSessionId) continue;
    for (const ex of liveExercises(w)) {
      if (ex.sessionExercise.exerciseId !== exerciseId) continue;
      for (const s of countedSets<SetLike>(ex.sets)) out.push({ weightKg: s.weightKg, reps: s.reps });
    }
  }
  return out;
}

export interface PersonalBests {
  /** Heaviest weight lifted for ≥ 1 rep, or null. */
  maxWeightKg: number | null;
  /** Best estimated 1RM, or null. */
  bestE1rmKg: number | null;
  /** Most reps in one set, or null. */
  maxReps: number | null;
}

/** Summary of the best values in a list of sets. */
export function personalBests(sets: readonly SetPerformance[]): PersonalBests {
  let w: number | null = null;
  let e: number | null = null;
  let r: number | null = null;
  for (const s of sets) {
    if (!valid(s)) continue;
    if (s.weightKg > 0) {
      if (w === null || s.weightKg > w) w = s.weightKg;
      const est = estimate1RM(s.weightKg, s.reps);
      if (e === null || est > e) e = est;
    }
    if (r === null || s.reps > r) r = s.reps;
  }
  return { maxWeightKg: w, bestE1rmKg: e, maxReps: r };
}
