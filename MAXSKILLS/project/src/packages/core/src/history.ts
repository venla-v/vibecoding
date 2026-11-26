import { type LoggedSet, type WorkoutSession, nowIso } from './models';
import { estimate1Rm } from './oneRepMax';

export class HistoryValidationError extends Error {
  constructor(public code: 'end-before-start' | 'invalid-date', message: string) { super(message); this.name = 'HistoryValidationError'; }
}

export interface ExerciseResult { sessionId: string; date: string; sets: LoggedSet[] }

export const finishedSessions = (sessions: WorkoutSession[]): WorkoutSession[] =>
  sessions.filter((s) => !s.deleted && s.status === 'finished').sort((a, b) => b.startedAt.localeCompare(a.startedAt));

/** Completed sets of the exercise in the session; all sets if none are completed. null if the exercise is absent. */
function resultsIn(s: WorkoutSession, exerciseId: string): LoggedSet[] | null {
  const sets = s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets);
  if (!s.exercises.some((e) => e.exerciseId === exerciseId)) return null;
  const done = sets.filter((x) => x.completed);
  return done.length ? done : sets;
}

export function getExerciseHistory(history: WorkoutSession[], exerciseId: string): ExerciseResult[] {
  const out: ExerciseResult[] = [];
  for (const s of finishedSessions(history)) {
    const sets = resultsIn(s, exerciseId);
    if (sets) out.push({ sessionId: s.id, date: s.startedAt, sets });
  }
  return out;
}

export function getPreviousPerformance(history: WorkoutSession[], exerciseId: string, excludeSessionId?: string): ExerciseResult | null {
  return getExerciseHistory(history.filter((s) => s.id !== excludeSessionId), exerciseId)[0] ?? null;
}

export function updateFinishedSession(
  s: WorkoutSession, patch: Partial<Pick<WorkoutSession, 'exercises' | 'note' | 'startedAt' | 'endedAt'>>,
): WorkoutSession {
  const next = { ...s, ...patch };
  if (next.endedAt !== undefined) {
    const a = Date.parse(next.startedAt), b = Date.parse(next.endedAt);
    if (Number.isNaN(a) || Number.isNaN(b)) throw new HistoryValidationError('invalid-date', 'Invalid date');
    if (b < a) throw new HistoryValidationError('end-before-start', 'End time must not be before start time');
  }
  return { ...next, updatedAt: nowIso() };
}

export const deleteSession = (s: WorkoutSession): WorkoutSession => ({ ...s, deleted: true, updatedAt: nowIso() });

export interface Bests { maxWeightKg: number; maxReps: number; maxEst1RmKg: number }

export function personalBests(history: WorkoutSession[], exerciseId: string, excludeSessionId?: string): Bests {
  const b: Bests = { maxWeightKg: 0, maxReps: 0, maxEst1RmKg: 0 };
  for (const s of finishedSessions(history.filter((x) => x.id !== excludeSessionId)))
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const x of e.sets) {
        if (!x.completed) continue;
        b.maxWeightKg = Math.max(b.maxWeightKg, x.weightKg);
        b.maxReps = Math.max(b.maxReps, x.reps);
        b.maxEst1RmKg = Math.max(b.maxEst1RmKg, estimate1Rm(x.weightKg, x.reps));
      }
    }
  return b;
}

/** Which records the set beats (strictly). Zero-value sets never count. */
export function detectNewBests(set: LoggedSet, bests: Bests): Array<'weight' | 'reps' | 'e1rm'> {
  const out: Array<'weight' | 'reps' | 'e1rm'> = [];
  if (set.weightKg > bests.maxWeightKg) out.push('weight');
  if (set.reps > bests.maxReps) out.push('reps');
  if (estimate1Rm(set.weightKg, set.reps) > bests.maxEst1RmKg) out.push('e1rm');
  return out;
}
