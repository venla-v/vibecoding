import type { SetEntry, WorkoutSession } from './types';
import { finishedSessions } from './sessions';

export interface LastPerformance {
  sessionId: string;
  date: string;
  sets: SetEntry[];
}

/** Most recent finished session containing the exercise (completed sets; all sets if none completed). */
export function lastPerformance(
  exerciseId: string,
  sessions: WorkoutSession[],
  excludeSessionId?: string,
): LastPerformance | null {
  const done = finishedSessions(sessions);
  for (let i = done.length - 1; i >= 0; i--) {
    const s = done[i];
    if (s.id === excludeSessionId) continue;
    const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets);
    if (sets.length === 0) continue;
    const completed = sets.filter((x) => x.completed);
    return { sessionId: s.id, date: s.startedAt, sets: completed.length ? completed : sets };
  }
  return null;
}

/** New (uncompleted) sets prefilled from the last performance of the exercise. */
export function prefillSets(
  exerciseId: string,
  sessions: WorkoutSession[],
  newId: () => string,
  plannedSets?: number,
): SetEntry[] {
  const last = lastPerformance(exerciseId, sessions);
  if (!last) {
    return Array.from({ length: plannedSets ?? 1 }, () => ({ id: newId(), reps: 0, weightKg: 0, completed: false }));
  }
  const base = last.sets.map((s) => ({ reps: s.reps, weightKg: s.weightKg }));
  while (plannedSets !== undefined && base.length < plannedSets) base.push(base[base.length - 1]);
  return base.map((s) => ({ id: newId(), reps: s.reps, weightKg: s.weightKg, completed: false }));
}
