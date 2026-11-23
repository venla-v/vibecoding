import type { BodyweightEntry, WorkoutSet } from '../../src/types';
import type { FinishedWorkout } from '../../src/analytics';

let seq = 0;
const id = (p: string) => `${p}-${++seq}`;
const sync = (t = 0) => ({ id: id('x'), createdAt: t, updatedAt: t, deletedAt: null as number | null });

export interface SetSpec {
  reps: number;
  kg: number;
  completed?: boolean;
  deleted?: boolean;
}

export interface WorkoutSpec {
  start: number;
  minutes?: number;
  name?: string;
  note?: string;
  status?: 'active' | 'finished';
  deleted?: boolean;
  exercises?: { exerciseId: string; name?: string; note?: string; sets: SetSpec[]; deleted?: boolean }[];
}

export function workout(spec: WorkoutSpec): FinishedWorkout {
  const sessionId = id('session');
  return {
    session: {
      ...sync(spec.start),
      id: sessionId,
      templateId: null,
      name: spec.name ?? 'Workout',
      startedAt: spec.start,
      endedAt: spec.minutes === undefined ? spec.start + 60 * 60000 : spec.start + spec.minutes * 60000,
      note: spec.note ?? '',
      status: spec.status ?? 'finished',
      deletedAt: spec.deleted ? spec.start : null,
    },
    exercises: (spec.exercises ?? []).map((e, i) => {
      const seId = id('se');
      return {
        sessionExercise: {
          ...sync(spec.start),
          id: seId,
          sessionId,
          exerciseId: e.exerciseId,
          order: i,
          note: e.note ?? '',
          deletedAt: e.deleted ? spec.start : null,
        },
        exercise:
          e.name !== undefined
            ? {
                ...sync(0),
                id: e.exerciseId,
                name: e.name,
                muscleGroup: 'chest',
                equipment: 'barbell',
                isBuiltIn: true,
              }
            : undefined,
        sets: e.sets.map(
          (s, j): WorkoutSet => ({
            ...sync(spec.start),
            sessionExerciseId: seId,
            order: j,
            reps: s.reps,
            weightKg: s.kg,
            completed: s.completed ?? true,
            deletedAt: s.deleted ? spec.start : null,
          }),
        ),
      };
    }),
  };
}

export function bw(date: string, kg: number, opts: { updatedAt?: number; deleted?: boolean } = {}): BodyweightEntry {
  return {
    ...sync(opts.updatedAt ?? 0),
    date,
    weightKg: kg,
    deletedAt: opts.deleted ? 1 : null,
  };
}

/** Local time helper: month is 1-based. */
export const at = (y: number, m: number, d: number, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
