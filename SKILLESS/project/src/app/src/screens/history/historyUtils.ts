import { performedSets, sessionHasCompletedSets, type WorkoutSession } from '@workout/core';

/** Display name of a workout: own name, else template name, else the fallback ("Workout"). */
export function workoutDisplayName(s: WorkoutSession, templateNames: ReadonlyMap<string, string>, fallback: string): string {
  const own = s.name?.trim();
  if (own) return own;
  const tpl = s.templateId ? templateNames.get(s.templateId) : undefined;
  return tpl?.trim() || fallback;
}

/**
 * Number of performed sets (same rule as history/stats in core: completed sets if any set was
 * ticked in the session, else all sets with reps > 0).
 */
export function countPerformedSets(s: WorkoutSession): number {
  const hasCompleted = sessionHasCompletedSets(s);
  let n = 0;
  for (const e of s.exercises) n += performedSets(e.sets, hasCompleted).length;
  return n;
}

export const MINUTE_MS = 60_000;
