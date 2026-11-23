/**
 * Data hooks for statistics / graphs (FR-23..FR-30, NFR-10).
 * Every read goes through useDbQuery, so it is memoised on the DB change version and
 * re-runs only after a write — never on each render.
 */
import type { DependencyList } from 'react';
import { now, type EpochMs, type FinishedWorkout, type SessionDetail, type WeightUnit } from '@gym/core';
import { useDbQuery } from '../db/DatabaseProvider';

/** Adapts DB session details to the analytics input model of @gym/core. */
export function toFinishedWorkouts(details: readonly SessionDetail[]): FinishedWorkout[] {
  return details.map((d) => {
    const { exercises, ...session } = d;
    return {
      session,
      exercises: exercises.map(({ sets, ...sessionExercise }) => ({ sessionExercise, sets })),
    };
  });
}

/** All finished workouts (ascending by start), recomputed only after DB changes. */
export function useFinishedWorkouts(): FinishedWorkout[] {
  return useDbQuery((db) => toFinishedWorkouts(db.history.listFinishedDetails()));
}

/** The user's display unit (FR-31). */
export function useWeightUnit(): WeightUnit {
  return useDbQuery((db) => db.settings.get().unit);
}

/**
 * "Now" for range calculations. Uses core's injectable clock (tests use fixedClock) and is
 * refreshed whenever the data or one of `deps` changes, so ranges stay stable between renders.
 */
export function useNow(deps: DependencyList = []): EpochMs {
  return useDbQuery(() => now(), deps);
}

/** Local calendar date of `t` as yyyy-mm-dd. */
export function toIsoDate(t: EpochMs): string {
  const d = new Date(t);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}
