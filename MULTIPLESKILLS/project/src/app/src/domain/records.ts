import type { SetEntry, WorkoutSession } from './types';
import { estimate1RM } from './oneRepMax';

export interface PersonalBests {
  maxWeightKg: number;
  maxReps: number;
  maxE1RM: number;
}

/** Best values over completed sets of finished, non-deleted sessions. */
export function personalBests(
  exerciseId: string,
  sessions: WorkoutSession[],
  excludeSessionId?: string,
): PersonalBests | null {
  let bests: PersonalBests | null = null;
  for (const s of sessions) {
    if (!s.endedAt || s.deleted || s.id === excludeSessionId) continue;
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const set of e.sets) {
        if (!set.completed) continue;
        bests ??= { maxWeightKg: 0, maxReps: 0, maxE1RM: 0 };
        bests.maxWeightKg = Math.max(bests.maxWeightKg, set.weightKg);
        bests.maxReps = Math.max(bests.maxReps, set.reps);
        bests.maxE1RM = Math.max(bests.maxE1RM, estimate1RM(set.weightKg, set.reps));
      }
    }
  }
  return bests;
}

export function isNewBest(
  set: Pick<SetEntry, 'reps' | 'weightKg'>,
  bests: PersonalBests | null,
): { weight: boolean; reps: boolean; e1rm: boolean } {
  if (!bests) return { weight: false, reps: false, e1rm: false };
  return {
    weight: set.weightKg > bests.maxWeightKg,
    reps: set.reps > bests.maxReps,
    e1rm: estimate1RM(set.weightKg, set.reps) > bests.maxE1RM,
  };
}
