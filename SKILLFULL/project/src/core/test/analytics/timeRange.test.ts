import { describe, expect, it } from 'vitest';
import {
  bucketSizeForRange,
  enumerateBuckets,
  getTimeRange,
  nextBucketStart,
  startOfBucket,
  TIME_RANGE_KEYS,
} from '../../src/analytics';
import { at } from './fixtures';

describe('getTimeRange', () => {
  const now = at(2026, 11, 18, 15);
  it('week covers the last 7 calendar days including today', () => {
    expect(getTimeRange('week', now)).toEqual({ from: at(2026, 11, 12, 0), to: now });
  });
  it('month / 6months / year go back by calendar months', () => {
    expect(getTimeRange('month', now).from).toBe(at(2026, 10, 18, 0));
    expect(getTimeRange('6months', now).from).toBe(at(2026, 5, 18, 0));
    expect(getTimeRange('year', now).from).toBe(at(2025, 11, 18, 0));
  });
  it('all starts at the day of the earliest data point, or today without data', () => {
    expect(getTimeRange('all', now, at(2023, 2, 3, 9)).from).toBe(at(2023, 2, 3, 0));
    expect(getTimeRange('all', now).from).toBe(at(2026, 11, 18, 0));
  });
  it('has a bucket size for every key', () => {
    expect(TIME_RANGE_KEYS.map(bucketSizeForRange)).toEqual(['day', 'week', 'week', 'month', 'month']);
  });
});

describe('buckets', () => {
  it('weeks start on Monday', () => {
    // 2026-11-18 is a Wednesday
    expect(startOfBucket(at(2026, 11, 18, 15), 'week')).toBe(at(2026, 11, 16, 0));
    expect(startOfBucket(at(2026, 11, 22, 23), 'week')).toBe(at(2026, 11, 16, 0));
  });
  it('month buckets and next bucket', () => {
    expect(startOfBucket(at(2026, 2, 28), 'month')).toBe(at(2026, 2, 1, 0));
    expect(nextBucketStart(at(2026, 12, 1, 0), 'month')).toBe(at(2027, 1, 1, 0));
  });
  it('enumerates all buckets covering the range', () => {
    const b = enumerateBuckets({ from: at(2026, 1, 15), to: at(2026, 4, 2) }, 'month');
    expect(b).toEqual([at(2026, 1, 1, 0), at(2026, 2, 1, 0), at(2026, 3, 1, 0), at(2026, 4, 1, 0)]);
    expect(enumerateBuckets(getTimeRange('week', at(2026, 11, 18)), 'day')).toHaveLength(7);
    expect(enumerateBuckets({ from: 10, to: 5 }, 'day')).toEqual([]);
  });
});
