import { describe, expect, it } from 'vitest';
import type { BaseRecord } from './models';
import { mergeRecords } from './sync';

type R = BaseRecord & { v: string };
const r = (id: string, updatedAt: string, v: string, deleted?: boolean): R => ({ id, updatedAt, v, ...(deleted ? { deleted } : {}) });

describe('mergeRecords', () => {
  it('unions disjoint records without conflicts', () => {
    const m = mergeRecords([r('a', '1', 'x')], [r('b', '1', 'y')]);
    expect(m.merged.map((x) => x.id)).toEqual(['a', 'b']);
    expect(m.conflicts).toEqual([]);
  });
  it('identical records are not conflicts', () => {
    expect(mergeRecords([r('a', '1', 'x')], [r('a', '1', 'x')]).conflicts).toEqual([]);
  });
  it('newer wins and loser is reported', () => {
    const m = mergeRecords([r('a', '2', 'new')], [r('a', '1', 'old')]);
    expect(m.merged).toEqual([r('a', '2', 'new')]);
    expect(m.conflicts).toEqual([{ id: 'a', kept: r('a', '2', 'new'), discarded: r('a', '1', 'old') }]);
  });
  it('newer delete beats older edit, newer edit beats older delete', () => {
    expect(mergeRecords([r('a', '1', 'x')], [r('a', '2', 'x', true)]).merged[0].deleted).toBe(true);
    expect(mergeRecords([r('a', '2', 'edit')], [r('a', '1', 'x', true)]).merged[0]).toEqual(r('a', '2', 'edit'));
  });
  it('equal updatedAt tie-breaks deterministically and commutes', () => {
    const a = r('a', '1', 'aaa'), b = r('a', '1', 'zzz');
    const m1 = mergeRecords([a], [b]), m2 = mergeRecords([b], [a]);
    expect(m1.merged).toEqual(m2.merged);
    expect(m1.conflicts).toHaveLength(1);
    expect(m2.conflicts).toHaveLength(1);
    expect(m1.merged[0].v).toBe('zzz');
  });
  it('commutes on mixed data and does not mutate inputs', () => {
    const l = [r('a', '3', 'l'), r('b', '1', 'l'), r('c', '1', 'c')], rem = [r('a', '2', 'r'), r('b', '2', 'r'), r('d', '1', 'd')];
    const copy = JSON.stringify([l, rem]);
    expect(mergeRecords(l, rem).merged).toEqual(mergeRecords(rem, l).merged);
    expect(JSON.stringify([l, rem])).toBe(copy);
  });
});
