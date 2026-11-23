import { newId, nowIso, type OpContext } from './context';
import { CoreValidationError } from './errors';
import type { BodyweightEntry } from './models';
import { localDateString, resolveTimeRange, type RangeOptions, type TimeRange } from './timeRange';

/**
 * Bodyweight log (FR-26). One active entry per calendar date is the intended use
 * (`upsertBodyweightEntry`), but the series tolerates duplicates (e.g. after a
 * sync merge) by keeping the most recently updated entry per date.
 */

/** Plausibility bound for a bodyweight in kg. */
export const MAX_BODYWEIGHT_KG = 700;

export interface BodyweightInput {
  /** Calendar date `YYYY-MM-DD`. */
  date: string;
  weightKg: number;
}

/** Valid calendar date `YYYY-MM-DD` (rejects e.g. 2026-02-30). */
export function isValidDateString(date: string): boolean {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

function validate(input: Partial<BodyweightInput>): void {
  if (input.date !== undefined && !isValidDateString(input.date)) {
    throw new CoreValidationError('INVALID_VALUE', 'date must be a valid YYYY-MM-DD date');
  }
  if (input.weightKg !== undefined) {
    const w = input.weightKg;
    if (typeof w !== 'number' || !Number.isFinite(w) || w <= 0 || w > MAX_BODYWEIGHT_KG) {
      throw new CoreValidationError('INVALID_VALUE', `weightKg must be > 0 and <= ${MAX_BODYWEIGHT_KG}`);
    }
  }
}

export function createBodyweightEntry(input: BodyweightInput, ctx?: OpContext): BodyweightEntry {
  validate(input);
  return { id: newId(ctx), date: input.date, weightKg: input.weightKg, updatedAt: nowIso(ctx) };
}

export function updateBodyweightEntry(
  entry: BodyweightEntry,
  patch: Partial<BodyweightInput>,
  ctx?: OpContext,
): BodyweightEntry {
  if (entry.deleted) throw new CoreValidationError('DELETED', 'Entry is deleted');
  validate(patch);
  return {
    ...entry,
    date: patch.date ?? entry.date,
    weightKg: patch.weightKg ?? entry.weightKg,
    updatedAt: nowIso(ctx),
  };
}

/** Delete: returns a tombstone so the deletion syncs. */
export function deleteBodyweightEntry(entry: BodyweightEntry, ctx?: OpContext): BodyweightEntry {
  return { ...entry, deleted: true, updatedAt: nowIso(ctx) };
}

/**
 * Add an entry, or update the existing active entry for the same date.
 * Returns the new list and the created/updated entry.
 */
export function upsertBodyweightEntry(
  entries: readonly BodyweightEntry[],
  input: BodyweightInput,
  ctx?: OpContext,
): { entries: BodyweightEntry[]; entry: BodyweightEntry } {
  validate(input);
  const i = entries.findIndex((e) => !e.deleted && e.date === input.date);
  if (i >= 0) {
    const entry = updateBodyweightEntry(entries[i]!, { weightKg: input.weightKg }, ctx);
    const next = entries.slice();
    next[i] = entry;
    return { entries: next, entry };
  }
  const entry = createBodyweightEntry(input, ctx);
  return { entries: [...entries, entry], entry };
}

/** Active entries, one per date (latest update wins), sorted by date ascending. */
export function activeBodyweightEntries(entries: readonly BodyweightEntry[]): BodyweightEntry[] {
  const byDate = new Map<string, BodyweightEntry>();
  for (const e of entries) {
    if (e.deleted) continue;
    const cur = byDate.get(e.date);
    if (!cur || e.updatedAt > cur.updatedAt || (e.updatedAt === cur.updatedAt && e.id > cur.id)) byDate.set(e.date, e);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export interface BodyweightPoint {
  id: string;
  date: string;
  weightKg: number;
}

/** Bodyweight graph series within a time range (FR-26, FR-30). */
export function bodyweightSeries(
  entries: readonly BodyweightEntry[],
  opts: RangeOptions & { range?: TimeRange } = {},
): BodyweightPoint[] {
  const active = activeBodyweightEntries(entries);
  const range = opts.range ?? 'all';
  let from = '';
  let to = '9999-12-31';
  if (range !== 'all') {
    const r = resolveTimeRange(range, opts);
    from = localDateString(r.startMs, r.utcOffsetMinutes);
    to = localDateString(r.endMs, r.utcOffsetMinutes);
  }
  return active
    .filter((e) => e.date >= from && e.date <= to)
    .map((e) => ({ id: e.id, date: e.date, weightKg: e.weightKg }));
}

/** Most recent active entry by date. */
export function latestBodyweight(entries: readonly BodyweightEntry[]): BodyweightEntry | undefined {
  const a = activeBodyweightEntries(entries);
  return a[a.length - 1];
}
