/**
 * Time-range and bucketing helpers for statistics and graphs (FR-23..FR-30).
 *
 * All calendar arithmetic (start of day / week / month) uses the local time zone
 * of the JS runtime, because buckets should match the user's calendar on the
 * device. Weeks start on Monday (ISO 8601).
 */
import type { EpochMs } from '../types';

export type TimeRangeKey = 'week' | 'month' | '6months' | 'year' | 'all';

export const TIME_RANGE_KEYS: readonly TimeRangeKey[] = ['week', 'month', '6months', 'year', 'all'] as const;

export type BucketSize = 'day' | 'week' | 'month';

/** Inclusive time range [from, to] in epoch ms. */
export interface TimeRange {
  from: EpochMs;
  to: EpochMs;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfDay(t: EpochMs): EpochMs {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Monday 00:00 local time of the week containing `t`. */
export function startOfWeek(t: EpochMs): EpochMs {
  const d = new Date(t);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow).getTime();
}

export function startOfMonth(t: EpochMs): EpochMs {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

export function startOfBucket(t: EpochMs, size: BucketSize): EpochMs {
  switch (size) {
    case 'day':
      return startOfDay(t);
    case 'week':
      return startOfWeek(t);
    case 'month':
      return startOfMonth(t);
  }
}

/** Start of the bucket following the one that starts at `bucketStart` (DST-safe). */
export function nextBucketStart(bucketStart: EpochMs, size: BucketSize): EpochMs {
  const d = new Date(bucketStart);
  switch (size) {
    case 'day':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    case 'week':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getTime();
    case 'month':
      return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  }
}

/**
 * Returns the [from, to] range for a range key, ending at `now`.
 * - week: the last 7 calendar days including today
 * - month: from the same day one month ago (start of day)
 * - 6months / year: likewise, 6 / 12 months back
 * - all: from the start of the day of `earliest` (the first data point); if
 *   `earliest` is not given or is after `now`, the range collapses to today.
 */
export function getTimeRange(key: TimeRangeKey, now: EpochMs, earliest?: EpochMs | null): TimeRange {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  let from: EpochMs;
  switch (key) {
    case 'week':
      from = new Date(y, m, day - 6).getTime();
      break;
    case 'month':
      from = new Date(y, m - 1, day).getTime();
      break;
    case '6months':
      from = new Date(y, m - 6, day).getTime();
      break;
    case 'year':
      from = new Date(y - 1, m, day).getTime();
      break;
    case 'all':
      from = earliest != null && earliest <= now ? startOfDay(earliest) : startOfDay(now);
      break;
  }
  return { from, to: now };
}

/** Default bucket size for a range: week→day, month/6months→week, year/all→month. */
export function bucketSizeForRange(key: TimeRangeKey): BucketSize {
  switch (key) {
    case 'week':
      return 'day';
    case 'month':
    case '6months':
      return 'week';
    case 'year':
    case 'all':
      return 'month';
  }
}

export function isInRange(t: EpochMs, range: TimeRange): boolean {
  return t >= range.from && t <= range.to;
}

/** All bucket start times covering the range, in ascending order. */
export function enumerateBuckets(range: TimeRange, size: BucketSize): EpochMs[] {
  const out: EpochMs[] = [];
  if (range.to < range.from) return out;
  for (let b = startOfBucket(range.from, size); b <= range.to; b = nextBucketStart(b, size)) {
    out.push(b);
  }
  return out;
}

/** A bucket of aggregated values. */
export interface Bucket<T> {
  /** Bucket start (local time). */
  start: EpochMs;
  value: T;
}

/**
 * Creates one bucket per period in `range` (including empty ones), each
 * initialised with `init()`. Returns the buckets and an O(1) lookup by timestamp.
 */
export function createBuckets<T>(
  range: TimeRange,
  size: BucketSize,
  init: () => T,
): { buckets: Bucket<T>[]; get: (t: EpochMs) => Bucket<T> | undefined } {
  const buckets = enumerateBuckets(range, size).map((start) => ({ start, value: init() }));
  const byStart = new Map<EpochMs, Bucket<T>>();
  for (const b of buckets) byStart.set(b.start, b);
  return {
    buckets,
    get: (t) => (isInRange(t, range) ? byStart.get(startOfBucket(t, size)) : undefined),
  };
}
