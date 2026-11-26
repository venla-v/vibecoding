import { finishedSessions } from './history';
import type { BodyweightEntry, WorkoutSession } from './models';
import { estimate1Rm } from './oneRepMax';

export type StatsRange = 'week' | 'month' | '6months' | 'year' | 'all';
export interface SeriesPoint { date: string; value: number }
type Bucket = 'day' | 'week' | 'month';

const DAY = 86400_000;
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
const startOfDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** Start of the UTC day that opens the range (week = today and the 6 days before). null = no limit. */
export function rangeStart(range: StatsRange, now: Date): Date | null {
  if (range === 'all') return null;
  const d = new Date(startOfDay(now));
  if (range === 'week') d.setUTCDate(d.getUTCDate() - 6);
  else if (range === 'month') d.setUTCMonth(d.getUTCMonth() - 1);
  else if (range === '6months') d.setUTCMonth(d.getUTCMonth() - 6);
  else d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d;
}

export const bucketFor = (range: StatsRange): Bucket => (range === 'week' ? 'day' : range === 'month' || range === '6months' ? 'week' : 'month');

/** Start (ms) of the bucket containing t; weeks start Monday. */
function bucketStart(t: number, b: Bucket): number {
  const d = startOfDay(new Date(t));
  if (b === 'day') return d;
  if (b === 'week') return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY;
  const x = new Date(d);
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1);
}
const nextBucket = (t: number, b: Bucket): number => {
  if (b === 'day') return t + DAY;
  if (b === 'week') return t + 7 * DAY;
  const x = new Date(t);
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 1);
};

/** Finished sessions in range, oldest first. */
function inRange(sessions: WorkoutSession[], range: StatsRange, now: Date): WorkoutSession[] {
  const lo = rangeStart(range, now)?.getTime() ?? -Infinity;
  return finishedSessions(sessions).filter((s) => Date.parse(s.startedAt) >= lo).reverse();
}

/** Zero-filled bucketed series; `add` maps a session to its contribution(s) as parallel arrays. */
function bucketed(list: WorkoutSession[], range: StatsRange, now: Date, values: Array<(s: WorkoutSession) => number>): SeriesPoint[][] {
  const b = bucketFor(range);
  const lo = rangeStart(range, now)?.getTime() ?? (list.length ? Date.parse(list[0].startedAt) : null);
  if (lo === null) return values.map(() => []);
  const sums = values.map(() => new Map<number, number>());
  for (const s of list) {
    const k = bucketStart(Date.parse(s.startedAt), b);
    values.forEach((f, i) => sums[i].set(k, (sums[i].get(k) ?? 0) + f(s)));
  }
  const out: SeriesPoint[][] = values.map(() => []);
  const end = bucketStart(now.getTime(), b);
  for (let k = bucketStart(lo, b); k <= end; k = nextBucket(k, b))
    sums.forEach((m, i) => out[i].push({ date: dayKey(k), value: m.get(k) ?? 0 }));
  return out;
}

export const workoutCountSeries = (sessions: WorkoutSession[], range: StatsRange, now: Date): SeriesPoint[] =>
  bucketed(inRange(sessions, range, now), range, now, [() => 1])[0];

export const workoutCountTotal = (sessions: WorkoutSession[], range: StatsRange, now: Date): number => inRange(sessions, range, now).length;

export const durationSeries = (sessions: WorkoutSession[], range: StatsRange, now: Date): SeriesPoint[] =>
  inRange(sessions, range, now).filter((s) => s.endedAt).map((s) => ({
    date: s.startedAt.slice(0, 10), value: (Date.parse(s.endedAt!) - Date.parse(s.startedAt)) / 60000,
  }));

const doneSets = (s: WorkoutSession, exerciseId?: string) =>
  s.exercises.filter((e) => !exerciseId || e.exerciseId === exerciseId).flatMap((e) => e.sets).filter((x) => x.completed);

export function volumeSeries(sessions: WorkoutSession[], range: StatsRange, now: Date, exerciseId?: string): { sets: SeriesPoint[]; reps: SeriesPoint[] } {
  const [sets, reps] = bucketed(inRange(sessions, range, now), range, now, [
    (s) => doneSets(s, exerciseId).length,
    (s) => doneSets(s, exerciseId).reduce((a, x) => a + x.reps, 0),
  ]);
  return { sets, reps };
}

export function bodyweightSeries(entries: BodyweightEntry[], range: StatsRange, now: Date): SeriesPoint[] {
  const lo = rangeStart(range, now)?.toISOString().slice(0, 10) ?? '';
  return entries.filter((e) => !e.deleted && e.date >= lo).sort((a, b) => a.date.localeCompare(b.date)).map((e) => ({ date: e.date, value: e.weightKg }));
}

export function exerciseProgress(sessions: WorkoutSession[], exerciseId: string, range: StatsRange = 'all', now: Date = new Date()): Array<{ date: string; topSetKg: number; e1rmKg: number }> {
  const out: Array<{ date: string; topSetKg: number; e1rmKg: number }> = [];
  for (const s of inRange(sessions, range, now)) {
    let top = 0, e1 = 0;
    for (const x of doneSets(s, exerciseId)) { top = Math.max(top, x.weightKg); e1 = Math.max(e1, estimate1Rm(x.weightKg, x.reps)); }
    if (top > 0 && e1 > 0) out.push({ date: s.startedAt, topSetKg: top, e1rmKg: e1 });
  }
  return out;
}
