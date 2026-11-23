/**
 * In-memory input model for the analytics functions. The app loads finished
 * workouts from the database and passes them in; analytics never touches the DB.
 */
import type { EpochMs, Exercise, SessionExercise, WorkoutSession, WorkoutSet } from '../types';

export interface FinishedWorkoutExercise {
  sessionExercise: SessionExercise;
  /** Exercise definition, if available (used for names in exports). */
  exercise?: Exercise;
  sets: WorkoutSet[];
}

export interface FinishedWorkout {
  session: WorkoutSession;
  exercises: FinishedWorkoutExercise[];
}

/** Minimal set shape used by the analytics functions. */
export interface SetLike {
  reps: number;
  weightKg: number;
  completed?: boolean;
  deletedAt?: EpochMs | null;
}

function isLive(x: { deletedAt?: EpochMs | null }): boolean {
  return x.deletedAt == null;
}

/** True for a live session with status 'finished'. */
export function isCountedWorkout(w: FinishedWorkout): boolean {
  return isLive(w.session) && w.session.status === 'finished';
}

/** Live, finished workouts sorted by start time (ascending). O(n log n). */
export function countedWorkouts(history: readonly FinishedWorkout[]): FinishedWorkout[] {
  return history.filter(isCountedWorkout).sort((a, b) => a.session.startedAt - b.session.startedAt);
}

/** Live exercises of a workout, sorted by order. */
export function liveExercises(w: FinishedWorkout): FinishedWorkoutExercise[] {
  return w.exercises.filter((e) => isLive(e.sessionExercise)).sort((a, b) => a.sessionExercise.order - b.sessionExercise.order);
}

/**
 * The sets that count for statistics, progress and PRs.
 *
 * Rule: live sets with reps > 0 that are marked completed. If none of the
 * exercise's sets is marked completed, fall back to all live sets with reps > 0,
 * because users often forget to tick sets off in a finished workout.
 */
export function countedSets<S extends SetLike>(sets: readonly S[]): S[] {
  const withReps = sets.filter((s) => isLive(s) && Number.isFinite(s.reps) && s.reps > 0);
  const completed = withReps.filter((s) => s.completed === true);
  return completed.length > 0 ? completed : withReps;
}
