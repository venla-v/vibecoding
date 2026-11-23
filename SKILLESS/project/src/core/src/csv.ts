import { nowIso, toMs, type OpContext } from './context';
import { getAllExercises } from './library';
import type { BodyweightEntry, Exercise, WeightUnit, WorkoutSession, WorkoutTemplate } from './models';
import { activeBodyweightEntries } from './bodyweight';
import { isFinishedSession } from './history';
import { localDateString } from './timeRange';
import { displayWeight } from './units';
import { workoutDurationMs } from './workouts';

/**
 * CSV export (FR-34, supports NFR-24 data access/export).
 *
 * - RFC 4180: fields containing `,` `"` CR or LF are quoted, quotes doubled,
 *   records separated by CRLF, header row first.
 * - Text fields starting with `=`, `+`, `-`, `@`, TAB or CR are prefixed with `'`
 *   so spreadsheet apps do not execute them as formulas (CSV injection). Numbers
 *   are written as plain numbers.
 * - Weights are converted to the user's unit (rounded to 0.01) and the unit is
 *   part of the header (e.g. `weight_kg`, `weight_lb`).
 * - Only finished, non-deleted workouts and non-deleted bodyweight entries are exported.
 */

export type CsvValue = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

/** Escape a single CSV field. */
export function csvField(v: CsvValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  let s = v;
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Build a CSV document from rows (first row = header). Ends with CRLF. */
export function toCsv(rows: readonly (readonly CsvValue[])[]): string {
  return rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

export interface CsvExportOptions {
  unit: WeightUnit;
  /** Custom (or all) exercises for name lookup; built-ins are always known. */
  exercises?: readonly Exercise[];
  /** Templates (including deleted ones) for template names (TR-10). */
  templates?: readonly WorkoutTemplate[];
  /** Local offset for the `date` column (default 0 = UTC). */
  utcOffsetMinutes?: number;
}

export function workoutsCsvHeader(unit: WeightUnit): string[] {
  return [
    'date',
    'workout_id',
    'workout_name',
    'template_name',
    'started_at',
    'ended_at',
    'duration_min',
    'exercise_id',
    'exercise_name',
    'set_number',
    'reps',
    `weight_${unit}`,
    'completed',
    'exercise_notes',
    'workout_notes',
  ];
}

/** One row per set; workouts/exercises without sets get one row with empty set columns. */
export function exportWorkoutsCsv(sessions: readonly WorkoutSession[], opts: CsvExportOptions): string {
  const names = new Map<string, string>();
  for (const e of getAllExercises(opts.exercises?.filter((e) => !e.builtIn) ?? [])) names.set(e.id, e.name);
  const templates = new Map<string, string>();
  for (const t of opts.templates ?? []) templates.set(t.id, t.name);
  const off = opts.utcOffsetMinutes ?? 0;
  const rows: CsvValue[][] = [workoutsCsvHeader(opts.unit)];
  const finished = sessions.filter(isFinishedSession).sort((a, b) => toMs(a.startedAt) - toMs(b.startedAt));
  for (const s of finished) {
    const base: CsvValue[] = [
      localDateString(s.startedAt, off),
      s.id,
      s.name ?? '',
      s.templateId ? (templates.get(s.templateId) ?? '') : '',
      s.startedAt,
      s.endedAt ?? '',
      Math.round(workoutDurationMs(s) / 600) / 100,
    ];
    if (s.exercises.length === 0) {
      rows.push([...base, '', '', '', '', '', '', '', s.notes ?? '']);
      continue;
    }
    for (const e of s.exercises) {
      const exBase: CsvValue[] = [...base, e.exerciseId, names.get(e.exerciseId) ?? e.exerciseId];
      if (e.sets.length === 0) {
        rows.push([...exBase, '', '', '', '', e.notes ?? '', s.notes ?? '']);
        continue;
      }
      e.sets.forEach((x, i) => {
        rows.push([
          ...exBase,
          i + 1,
          x.reps,
          displayWeight(x.weightKg, opts.unit, 0.01),
          x.completed,
          e.notes ?? '',
          s.notes ?? '',
        ]);
      });
    }
  }
  return toCsv(rows);
}

export function exportBodyweightCsv(entries: readonly BodyweightEntry[], opts: { unit: WeightUnit }): string {
  const rows: CsvValue[][] = [['date', `weight_${opts.unit}`]];
  for (const e of activeBodyweightEntries(entries)) rows.push([e.date, displayWeight(e.weightKg, opts.unit, 0.01)]);
  return toCsv(rows);
}

export interface ExportFile {
  filename: string;
  mimeType: 'text/csv';
  content: string;
}

export interface DataExport {
  exportedAt: string;
  unit: WeightUnit;
  files: ExportFile[];
}

export interface ExportData {
  sessions: readonly WorkoutSession[];
  bodyweight: readonly BodyweightEntry[];
  exercises?: readonly Exercise[];
  templates?: readonly WorkoutTemplate[];
}

/** Combined export: `workouts.csv` and `bodyweight.csv`. */
export function exportAllCsv(
  data: ExportData,
  opts: Omit<CsvExportOptions, 'exercises' | 'templates'>,
  ctx?: OpContext,
): DataExport {
  const wOpts: CsvExportOptions = { ...opts };
  if (data.exercises) wOpts.exercises = data.exercises;
  if (data.templates) wOpts.templates = data.templates;
  return {
    exportedAt: nowIso(ctx),
    unit: opts.unit,
    files: [
      { filename: 'workouts.csv', mimeType: 'text/csv', content: exportWorkoutsCsv(data.sessions, wOpts) },
      { filename: 'bodyweight.csv', mimeType: 'text/csv', content: exportBodyweightCsv(data.bodyweight, opts) },
    ],
  };
}
