import { toMs, type TimeInput } from './context';
import { CoreValidationError } from './errors';

/**
 * Time ranges and buckets for graphs (FR-23, FR-30).
 *
 * Calendar maths is done in the user's local time given as a fixed
 * `utcOffsetMinutes` (e.g. `-new Date().getTimezoneOffset()` on the device;
 * default 0 = UTC). A fixed offset keeps the functions pure and deterministic;
 * a DST change inside a range can shift a boundary by one hour, which is
 * acceptable for statistics.
 *
 * Ranges are "the last N units including today":
 * - week: today and the 6 previous days
 * - month / 6months / year: from the day after the same date 1 / 6 / 12 months ago
 * - all: from the first data point (or today if there is none)
 * Weeks start on Monday (ISO 8601).
 */

export type TimeRange = 'week' | 'month' | '6months' | 'year' | 'all';
export type BucketSize = 'day' | 'week' | 'month';

export const TIME_RANGES: readonly TimeRange[] = ['week', 'month', '6months', 'year', 'all'];

/** Default bucket size per range. */
export const DEFAULT_BUCKET: Readonly<Record<TimeRange, BucketSize>> = {
  week: 'day',
  month: 'week',
  '6months': 'week',
  year: 'month',
  all: 'month',
};

export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

export interface RangeOptions {
  /** Current time (default: system clock). */
  now?: TimeInput;
  /** Local offset from UTC in minutes, e.g. 60 for CET (default 0). */
  utcOffsetMinutes?: number;
}

export interface ResolvedRange {
  range: TimeRange;
  bucket: BucketSize;
  /** Inclusive start (UTC ms of local midnight). */
  startMs: number;
  /** Exclusive end: `now`. */
  endMs: number;
  utcOffsetMinutes: number;
}

export function isTimeRange(v: unknown): v is TimeRange {
  return typeof v === 'string' && (TIME_RANGES as readonly string[]).includes(v);
}

function offsetMs(off: number): number {
  return off * 60_000;
}

/** UTC ms of the local midnight starting the day containing `ms`. */
export function startOfLocalDay(ms: number, utcOffsetMinutes = 0): number {
  const o = offsetMs(utcOffsetMinutes);
  return Math.floor((ms + o) / DAY_MS) * DAY_MS - o;
}

/** Start (UTC ms) of the bucket containing `ms`. */
export function bucketStart(ms: number, bucket: BucketSize, utcOffsetMinutes = 0): number {
  const o = offsetMs(utcOffsetMinutes);
  const localDay = Math.floor((ms + o) / DAY_MS) * DAY_MS;
  if (bucket === 'day') return localDay - o;
  if (bucket === 'week') {
    const dow = (new Date(localDay).getUTCDay() + 6) % 7; // Monday = 0
    return localDay - dow * DAY_MS - o;
  }
  const d = new Date(localDay);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - o;
}

/** Start of the bucket following the one starting at `start`. */
export function nextBucketStart(start: number, bucket: BucketSize, utcOffsetMinutes = 0): number {
  if (bucket === 'day') return start + DAY_MS;
  if (bucket === 'week') return start + WEEK_MS;
  const o = offsetMs(utcOffsetMinutes);
  const d = new Date(start + o);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - o;
}

/** Local calendar date `YYYY-MM-DD` of an instant. */
export function localDateString(t: TimeInput, utcOffsetMinutes = 0): string {
  return new Date(toMs(t) + offsetMs(utcOffsetMinutes)).toISOString().slice(0, 10);
}

/** Label for a bucket: `YYYY-MM-DD` for day/week (week = its Monday), `YYYY-MM` for month. */
export function bucketLabel(start: number, bucket: BucketSize, utcOffsetMinutes = 0): string {
  const d = localDateString(start, utcOffsetMinutes);
  return bucket === 'month' ? d.slice(0, 7) : d;
}

function addLocalMonths(ms: number, months: number, utcOffsetMinutes: number): number {
  const o = offsetMs(utcOffsetMinutes);
  const d = new Date(ms + o);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  // Clamp the day to the target month's length (e.g. 31 Mar - 1 month → 28/29 Feb).
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const day = Math.min(d.getUTCDate(), lastDay);
  return Date.UTC(y, m, day, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()) - o;
}

/**
 * Resolve a range relative to `now`. For 'all', pass the earliest data time
 * (`earliest`); without it the range starts today.
 */
export function resolveTimeRange(
  range: TimeRange,
  opts: RangeOptions & { bucket?: BucketSize; earliest?: TimeInput } = {},
): ResolvedRange {
  if (!isTimeRange(range)) throw new CoreValidationError('INVALID_VALUE', `Unknown time range ${String(range)}`);
  const off = opts.utcOffsetMinutes ?? 0;
  const nowMs = toMs(opts.now ?? Date.now());
  const today = startOfLocalDay(nowMs, off);
  let startMs: number;
  switch (range) {
    case 'week':
      startMs = today - 6 * DAY_MS;
      break;
    case 'month':
      startMs = startOfLocalDay(addLocalMonths(nowMs, -1, off), off) + DAY_MS;
      break;
    case '6months':
      startMs = startOfLocalDay(addLocalMonths(nowMs, -6, off), off) + DAY_MS;
      break;
    case 'year':
      startMs = startOfLocalDay(addLocalMonths(nowMs, -12, off), off) + DAY_MS;
      break;
    case 'all':
      startMs = opts.earliest !== undefined ? Math.min(today, startOfLocalDay(toMs(opts.earliest), off)) : today;
      break;
  }
  return { range, bucket: opts.bucket ?? DEFAULT_BUCKET[range], startMs, endMs: Math.max(nowMs, startMs), utcOffsetMinutes: off };
}

/** True if `ms` lies within [startMs, endMs]. `now` itself is included. */
export function inRange(ms: number, r: ResolvedRange): boolean {
  return ms >= r.startMs && ms <= r.endMs;
}

export interface BucketGrid {
  /** Start ms of every bucket, contiguous, oldest first. */
  starts: number[];
  labels: string[];
  /** Index of the bucket containing `ms`, or -1 if outside. O(1). */
  indexOf(ms: number): number;
}

/** Contiguous buckets covering a resolved range (empty buckets included). */
export function buildBuckets(r: ResolvedRange): BucketGrid {
  const { bucket, utcOffsetMinutes: off } = r;
  const first = bucketStart(r.startMs, bucket, off);
  const last = bucketStart(r.endMs, bucket, off);
  const starts: number[] = [];
  for (let s = first; s <= last; s = nextBucketStart(s, bucket, off)) starts.push(s);
  const labels = starts.map((s) => bucketLabel(s, bucket, off));
  const o = offsetMs(off);
  const firstMonth = (() => {
    const d = new Date(first + o);
    return d.getUTCFullYear() * 12 + d.getUTCMonth();
  })();
  const indexOf = (ms: number): number => {
    if (ms < first || ms > r.endMs) return -1;
    let i: number;
    if (bucket === 'day') i = Math.floor((ms - first) / DAY_MS);
    else if (bucket === 'week') i = Math.floor((ms - first) / WEEK_MS);
    else {
      const d = new Date(ms + o);
      i = d.getUTCFullYear() * 12 + d.getUTCMonth() - firstMonth;
    }
    return i >= 0 && i < starts.length ? i : -1;
  };
  return { starts, labels, indexOf };
}
