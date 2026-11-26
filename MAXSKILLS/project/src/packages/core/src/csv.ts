import { finishedSessions } from './history';
import type { BodyweightEntry, WorkoutSession } from './models';
import { toDisplayWeight, type Unit } from './units';

function cell(v: string | number | boolean): string {
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`; // formula injection guard
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const line = (cells: Array<string | number | boolean>) => cells.map(cell).join(',');

export function exportWorkoutsCsv(sessions: WorkoutSession[], unit: Unit): string {
  const rows = ['date,workout_id,exercise,set_number,reps,weight,unit,completed,duration_min,note'];
  for (const s of finishedSessions(sessions).reverse()) {
    const dur = s.endedAt ? Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 600) / 100 : '';
    for (const e of s.exercises) {
      const note = [s.note, e.note].filter(Boolean).join(' | ');
      e.sets.forEach((x, i) => rows.push(line([s.startedAt.slice(0, 10), s.id, e.exerciseName, i + 1, x.reps, toDisplayWeight(x.weightKg, unit), unit, x.completed, dur, note])));
    }
  }
  return rows.join('\r\n');
}

export function exportBodyweightCsv(entries: BodyweightEntry[], unit: Unit): string {
  const live = entries.filter((e) => !e.deleted).sort((a, b) => a.date.localeCompare(b.date));
  return ['date,weight,unit', ...live.map((e) => line([e.date, toDisplayWeight(e.weightKg, unit), unit]))].join('\r\n');
}
