import type { SetEntry, WorkoutSession } from './types';

let n = 0;
export const id = () => `id${++n}`;

export const set = (reps: number, weightKg: number, completed = true): SetEntry => ({ id: id(), reps, weightKg, completed });

/** Finished session at a local date/time; pass endedAt: undefined via `active` for an unfinished one. */
export function session(
  start: Date,
  exercises: Record<string, SetEntry[]>,
  opts: { minutes?: number; active?: boolean; deleted?: boolean; id?: string; note?: string } = {},
): WorkoutSession {
  return {
    id: opts.id ?? id(),
    startedAt: start.toISOString(),
    endedAt: opts.active ? undefined : new Date(start.getTime() + (opts.minutes ?? 60) * 60000).toISOString(),
    note: opts.note,
    exercises: Object.entries(exercises).map(([exerciseId, sets]) => ({ id: id(), exerciseId, sets })),
    updatedAt: start.toISOString(),
    deleted: opts.deleted,
  };
}
