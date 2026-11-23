/**
 * CSV export of workouts/sets and bodyweight (FR-34), RFC 4180 style:
 * header row, CRLF line endings, fields quoted when they contain a comma,
 * quote, CR/LF or leading/trailing whitespace; quotes are doubled.
 * Weights are converted from stored kg to the user's unit (units.ts).
 * Date/time columns use the device's local time.
 */
import type { BodyweightEntry, EpochMs, WeightUnit } from '../types';
import { toDisplayWeight } from '../units';
import { liveExercises, type FinishedWorkout } from './history';

export type CsvValue = string | number | boolean | null | undefined;

export function csvEscape(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  const s = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : String(value);
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: readonly (readonly CsvValue[])[]): string {
  return rows.map((r) => r.map(csvEscape).join(',')).join('\r\n') + '\r\n';
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local `yyyy-mm-dd`. */
export function formatLocalDate(t: EpochMs): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local `yyyy-mm-dd HH:MM`. */
export function formatLocalDateTime(t: EpochMs): string {
  const d = new Date(t);
  return `${formatLocalDate(t)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const WORKOUT_CSV_HEADER = [
  'date',
  'workout_name',
  'start',
  'end',
  'duration_min',
  'exercise',
  'set_no',
  'reps',
  'weight',
  'unit',
  'completed',
  'notes',
  'workout_note',
] as const;

/**
 * One row per set. Workouts without exercises and exercises without sets still
 * get one row (set columns empty) so nothing is lost. `notes` holds the
 * exercise note, `workout_note` the session note. Tombstoned sessions,
 * exercises and sets are skipped. Sorted by start time, exercise order, set order.
 */
export function exportWorkoutsCsv(history: readonly FinishedWorkout[], unit: WeightUnit): string {
  const rows: CsvValue[][] = [[...WORKOUT_CSV_HEADER]];
  const workouts = history.filter((w) => w.session.deletedAt == null).sort((a, b) => a.session.startedAt - b.session.startedAt);
  for (const w of workouts) {
    const s = w.session;
    const duration = s.endedAt != null && s.endedAt >= s.startedAt ? Math.round((s.endedAt - s.startedAt) / 60000) : null;
    const base: CsvValue[] = [
      formatLocalDate(s.startedAt),
      s.name,
      formatLocalDateTime(s.startedAt),
      s.endedAt != null ? formatLocalDateTime(s.endedAt) : '',
      duration,
    ];
    const exercises = liveExercises(w);
    if (exercises.length === 0) {
      rows.push([...base, '', '', '', '', '', '', '', s.note]);
      continue;
    }
    for (const ex of exercises) {
      const name = ex.exercise?.name ?? ex.sessionExercise.exerciseId;
      const sets = ex.sets.filter((x) => x.deletedAt == null).sort((a, b) => a.order - b.order);
      if (sets.length === 0) {
        rows.push([...base, name, '', '', '', '', '', ex.sessionExercise.note, s.note]);
        continue;
      }
      sets.forEach((set, i) => {
        rows.push([
          ...base,
          name,
          i + 1,
          set.reps,
          toDisplayWeight(set.weightKg, unit),
          unit,
          set.completed,
          ex.sessionExercise.note,
          s.note,
        ]);
      });
    }
  }
  return toCsv(rows);
}

/** Bodyweight CSV: date, weight, unit; ascending by date, tombstones skipped. */
export function exportBodyweightCsv(entries: readonly BodyweightEntry[], unit: WeightUnit): string {
  const rows: CsvValue[][] = [['date', 'weight', 'unit']];
  const live = entries.filter((e) => e.deletedAt == null).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const e of live) rows.push([e.date, toDisplayWeight(e.weightKg, unit), unit]);
  return toCsv(rows);
}
