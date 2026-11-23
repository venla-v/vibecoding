import type { BodyweightEntry, Exercise, Unit, WorkoutSession } from './types';
import { durationMinutes } from './sessions';
import { toDisplay } from './units';
import { dayKey } from './stats';

/** RFC 4180 field escaping. */
export function csvField(v: string | number | boolean | undefined | null): string {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const row = (fields: (string | number | boolean | undefined | null)[]) => fields.map(csvField).join(',');
const toCsv = (rows: string[]) => rows.join('\r\n') + '\r\n';

/** Workouts CSV (one row per set, non-deleted sessions incl. an unfinished one) and bodyweight CSV. */
export function exportCsv(
  data: { exercises: Exercise[]; sessions: WorkoutSession[]; bodyweight: BodyweightEntry[] },
  unit: Unit,
): { workouts: string; bodyweight: string } {
  const names = new Map(data.exercises.map((e) => [e.id, e.name]));
  const workouts = [
    row(['date', 'workout_start', 'workout_end', 'duration_min', 'exercise', 'set_no', 'reps', 'weight', 'unit', 'completed', 'note', 'workout_note']),
  ];
  const sessions = data.sessions
    .filter((s) => !s.deleted)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  for (const s of sessions) {
    for (const e of s.exercises) {
      e.sets.forEach((set, i) => {
        workouts.push(
          row([
            dayKey(new Date(s.startedAt)),
            s.startedAt,
            s.endedAt,
            durationMinutes(s),
            names.get(e.exerciseId) ?? e.exerciseId,
            i + 1,
            set.reps,
            toDisplay(set.weightKg, unit),
            unit,
            set.completed,
            e.note,
            s.note,
          ]),
        );
      });
    }
  }
  const bodyweight = [row(['date', 'weight', 'unit'])];
  for (const b of data.bodyweight.filter((x) => !x.deleted).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    bodyweight.push(row([b.date, toDisplay(b.weightKg, unit), unit]));
  }
  return { workouts: toCsv(workouts), bodyweight: toCsv(bodyweight) };
}
