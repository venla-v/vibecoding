/**
 * PR badges for the active workout (FR-20).
 *
 * A completed set (reps >= 1) gets a badge when it beats the exercise's previous bests from
 * finished workouts AND the earlier completed sets of the same exercise in this workout
 * (so repeating the same PR set twice only badges the first one). Uses core's
 * detectPersonalRecords definitions (weight / reps at >= weight / estimated 1RM).
 */
import { detectPersonalRecords, type PrKind, type SetPerformance, type WorkoutSet } from '@gym/core';
import { t } from '../i18n';

export function prKindsForSets(previous: readonly SetPerformance[], sets: readonly WorkoutSet[]): Record<string, PrKind[]> {
  const out: Record<string, PrKind[]> = {};
  // No finished history yet: nothing to beat (a first-ever workout produces no badges).
  if (previous.length === 0) return out;
  const seen: SetPerformance[] = [...previous];
  for (const s of sets) {
    if (!s.completed || s.reps < 1) continue;
    const kinds = detectPersonalRecords(seen, s);
    if (kinds.length > 0) out[s.id] = kinds;
    seen.push({ reps: s.reps, weightKg: s.weightKg });
  }
  return out;
}

const KIND_KEY = { weight: 'activeWorkout.prWeight', reps: 'activeWorkout.prReps', e1rm: 'activeWorkout.prE1rm' } as const;

/** Text label (never colour alone, NFR-6), e.g. "PR: weight, est. 1RM". */
export function prLabel(kinds: readonly PrKind[]): string {
  return t('activeWorkout.prBadge', { kinds: kinds.map((k) => t(KIND_KEY[k])).join(', ') });
}
