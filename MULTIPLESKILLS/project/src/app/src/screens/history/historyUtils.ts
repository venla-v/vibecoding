import { estimate1RM, type SetEntry, type Unit, type WorkoutSession } from '../../domain';
import { formatWeight } from '../../domain';
import { t } from '../../i18n';

export { useNames } from '../../data/hooks';

// undefined locale = the browser's locale (NFR-7).
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
export const formatDate = (iso: string) => dateFmt.format(new Date(iso));
export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
export const formatMonth = (iso: string) => monthFmt.format(new Date(iso));
export const monthKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}`;
};

/** Volume over completed sets, in kg. */
export const volumeKg = (s: WorkoutSession) =>
  s.exercises.reduce((sum, e) => sum + e.sets.reduce((v, x) => v + (x.completed ? x.reps * x.weightKg : 0), 0), 0);

export const setLine = (s: Pick<SetEntry, 'reps' | 'weightKg'>, unit: Unit) =>
  t('history.setLine', { reps: s.reps, weight: formatWeight(s.weightKg, unit) });

/** Completed set with the highest estimated 1RM. */
export function bestSet(sets: SetEntry[]): SetEntry | undefined {
  let best: SetEntry | undefined;
  for (const s of sets) if (s.completed && (!best || estimate1RM(s.weightKg, s.reps) > estimate1RM(best.weightKg, best.reps))) best = s;
  return best;
}

/** ISO <-> value of <input type="datetime-local"> (local time). */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const fromLocalInput = (v: string) => new Date(v).toISOString();
