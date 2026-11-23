import type { SetEntry, WorkoutSession } from '../src';

let counter = 0;

/** [reps, weightKg, completed?] */
export type SetSpec = [number, number, boolean?];

export interface SessionSpec {
  id?: string;
  start: string;
  /** Duration in minutes (default 60). null = unfinished. */
  minutes?: number | null;
  deleted?: boolean;
  name?: string;
  templateId?: string;
  notes?: string;
  exercises: Array<{ exerciseId: string; sets: SetSpec[]; notes?: string; id?: string }>;
}

/** Build a session quickly. Sets default to completed = true. */
export function session(spec: SessionSpec): WorkoutSession {
  const id = spec.id ?? `s${++counter}`;
  const startMs = new Date(spec.start).getTime();
  const s: WorkoutSession = {
    id,
    startedAt: new Date(startMs).toISOString(),
    updatedAt: new Date(startMs).toISOString(),
    exercises: spec.exercises.map((e, ei) => ({
      id: e.id ?? `${id}-e${ei}`,
      exerciseId: e.exerciseId,
      ...(e.notes ? { notes: e.notes } : {}),
      sets: e.sets.map(
        ([reps, weightKg, completed = true], si): SetEntry => ({ id: `${id}-e${ei}-x${si}`, reps, weightKg, completed }),
      ),
    })),
  };
  if (spec.minutes !== null) s.endedAt = new Date(startMs + (spec.minutes ?? 60) * 60_000).toISOString();
  if (spec.deleted) s.deleted = true;
  if (spec.name) s.name = spec.name;
  if (spec.templateId) s.templateId = spec.templateId;
  if (spec.notes) s.notes = spec.notes;
  return s;
}
