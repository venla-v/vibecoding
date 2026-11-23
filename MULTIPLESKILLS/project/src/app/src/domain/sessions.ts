import type { SetEntry, WorkoutSession } from './types';

export function durationMinutes(session: WorkoutSession): number | null {
  if (!session.endedAt) return null;
  return Math.max(0, Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000));
}

export function completedSets(session: WorkoutSession): SetEntry[] {
  return session.exercises.flatMap((e) => e.sets.filter((s) => s.completed));
}

/** Finished (endedAt set), non-deleted sessions sorted by startedAt ascending. */
export function finishedSessions(sessions: WorkoutSession[]): WorkoutSession[] {
  return sessions
    .filter((s) => s.endedAt && !s.deleted)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}
