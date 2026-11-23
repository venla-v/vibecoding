import type { BodyweightEntry, WorkoutSession } from './types';
import { durationMinutes, finishedSessions } from './sessions';
import { estimate1RM } from './oneRepMax';

export type Range = 'week' | 'month' | '6months' | 'year' | 'all';

// All bucketing uses the device's local time zone (a workout at 23:30 belongs to that local day).
const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Monday of the week containing d. */
const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
/** Parses a YYYY-MM-DD key as local midnight. */
export const parseDayKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export function rangeStart(range: Range, now: Date): Date | null {
  switch (range) {
    case 'week':
      return addDays(startOfDay(now), -6);
    case 'month':
      return addDays(startOfDay(now), -29);
    case '6months':
      return new Date(now.getFullYear(), now.getMonth() - 5, 1);
    case 'year':
      return new Date(now.getFullYear(), now.getMonth() - 11, 1);
    case 'all':
      return null;
  }
}

/** Finished, non-deleted sessions started within the range, ascending. */
function inRange(sessions: WorkoutSession[], range: Range, now: Date): WorkoutSession[] {
  const start = rangeStart(range, now)?.getTime() ?? -Infinity;
  return finishedSessions(sessions).filter((s) => Date.parse(s.startedAt) >= start);
}

type Bucketing = { key: (d: Date) => string; floor: (d: Date) => Date; next: (d: Date) => Date };
const byDay: Bucketing = { key: dayKey, floor: startOfDay, next: (d) => addDays(d, 1) };
const byWeek: Bucketing = { key: (d) => dayKey(startOfWeek(d)), floor: startOfWeek, next: (d) => addDays(d, 7) };
const byMonth: Bucketing = {
  key: monthKey,
  floor: (d) => new Date(d.getFullYear(), d.getMonth(), 1),
  next: (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1),
};
const bucketingFor = (range: Range) => (range === 'week' ? byDay : range === 'month' ? byWeek : byMonth);

/**
 * Workout count per bucket (day for week, week (Monday key) for month, month otherwise),
 * including empty buckets from range start (or first workout for 'all') up to now.
 */
export function workoutCounts(sessions: WorkoutSession[], range: Range, now: Date): { bucket: string; count: number }[] {
  const list = inRange(sessions, range, now);
  const b = bucketingFor(range);
  const start = rangeStart(range, now) ?? (list.length ? new Date(list[0].startedAt) : null);
  if (!start) return [];
  const counts = new Map<string, number>();
  for (let d = b.floor(start); d <= now; d = b.next(d)) counts.set(b.key(d), 0);
  for (const s of list) {
    const k = b.key(new Date(s.startedAt));
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].map(([bucket, count]) => ({ bucket, count }));
}

export function durationSeries(sessions: WorkoutSession[], range: Range, now: Date): { date: string; minutes: number }[] {
  return inRange(sessions, range, now).map((s) => ({
    date: dayKey(new Date(s.startedAt)),
    minutes: durationMinutes(s) ?? 0,
  }));
}

/** Completed sets and reps per day, optionally for one exercise. */
export function volumeSeries(
  sessions: WorkoutSession[],
  range: Range,
  now: Date,
  exerciseId?: string,
): { date: string; sets: number; reps: number }[] {
  const days = new Map<string, { date: string; sets: number; reps: number }>();
  for (const s of inRange(sessions, range, now)) {
    const date = dayKey(new Date(s.startedAt));
    let row = days.get(date);
    for (const e of s.exercises) {
      if (exerciseId && e.exerciseId !== exerciseId) continue;
      for (const set of e.sets) {
        if (!set.completed) continue;
        if (!row) days.set(date, (row = { date, sets: 0, reps: 0 }));
        row.sets++;
        row.reps += set.reps;
      }
    }
  }
  return [...days.values()];
}

export function volumeTotals(
  sessions: WorkoutSession[],
  range: Range,
  now: Date,
  exerciseId?: string,
): { sets: number; reps: number } {
  return volumeSeries(sessions, range, now, exerciseId).reduce(
    (t, r) => ({ sets: t.sets + r.sets, reps: t.reps + r.reps }),
    { sets: 0, reps: 0 },
  );
}

/** Per finished session with completed sets of the exercise: heaviest weight and best e1RM. */
export function exerciseProgress(
  exerciseId: string,
  sessions: WorkoutSession[],
  range: Range,
  now: Date,
): { date: string; topSetKg: number; e1rmKg: number }[] {
  const out: { date: string; topSetKg: number; e1rmKg: number }[] = [];
  for (const s of inRange(sessions, range, now)) {
    let top = -1;
    let e1rm = 0;
    for (const e of s.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      for (const set of e.sets) {
        if (!set.completed) continue;
        top = Math.max(top, set.weightKg);
        e1rm = Math.max(e1rm, estimate1RM(set.weightKg, set.reps));
      }
    }
    if (top >= 0) out.push({ date: dayKey(new Date(s.startedAt)), topSetKg: top, e1rmKg: e1rm });
  }
  return out;
}

export function bodyweightSeries(
  entries: BodyweightEntry[],
  range: Range,
  now: Date,
): { date: string; weightKg: number }[] {
  const start = rangeStart(range, now);
  const startKey = start ? dayKey(start) : '';
  return entries
    .filter((e) => !e.deleted && e.date >= startKey)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((e) => ({ date: e.date, weightKg: e.weightKg }));
}
