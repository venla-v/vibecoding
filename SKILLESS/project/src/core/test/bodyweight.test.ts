import { describe, expect, it } from 'vitest';
import {
  activeBodyweightEntries,
  bodyweightSeries,
  createBodyweightEntry,
  deleteBodyweightEntry,
  isValidDateString,
  latestBodyweight,
  updateBodyweightEntry,
  upsertBodyweightEntry,
  type BodyweightEntry,
} from '../src';
import { ctxAt } from './helpers';

describe('bodyweight (FR-26)', () => {
  const ctx = ctxAt('2026-11-17T12:00:00Z', 'bw-');

  it('validates dates and weights', () => {
    expect(isValidDateString('2026-02-28')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('2026-2-3')).toBe(false);
    expect(() => createBodyweightEntry({ date: '2026-11-17', weightKg: 0 }, ctx)).toThrow(/weightKg/);
    expect(() => createBodyweightEntry({ date: '2026-11-17', weightKg: -3 }, ctx)).toThrow();
    expect(() => createBodyweightEntry({ date: '2026-11-17', weightKg: Number.NaN }, ctx)).toThrow();
    expect(() => createBodyweightEntry({ date: 'yesterday', weightKg: 80 }, ctx)).toThrow(/date/);
  });

  it('creates, updates and tombstones entries', () => {
    const e = createBodyweightEntry({ date: '2026-11-17', weightKg: 80 }, ctx);
    expect(e).toEqual({ id: 'bw-1', date: '2026-11-17', weightKg: 80, updatedAt: '2026-11-17T12:00:00.000Z' });
    const u = updateBodyweightEntry(e, { weightKg: 79.5 }, { now: '2026-11-18T00:00:00Z' });
    expect(u).toMatchObject({ id: 'bw-1', weightKg: 79.5, updatedAt: '2026-11-18T00:00:00.000Z' });
    const d = deleteBodyweightEntry(u, ctx);
    expect(d.deleted).toBe(true);
    expect(() => updateBodyweightEntry(d, { weightKg: 70 }, ctx)).toThrow();
  });

  it('upsert keeps one active entry per date', () => {
    let list: BodyweightEntry[] = [];
    ({ entries: list } = upsertBodyweightEntry(list, { date: '2026-11-10', weightKg: 81 }, ctx));
    ({ entries: list } = upsertBodyweightEntry(list, { date: '2026-11-12', weightKg: 80.5 }, ctx));
    const r = upsertBodyweightEntry(list, { date: '2026-11-10', weightKg: 80.8 }, ctx);
    expect(r.entries).toHaveLength(2);
    expect(r.entry.weightKg).toBe(80.8);
    expect(activeBodyweightEntries(r.entries).map((e) => e.date)).toEqual(['2026-11-10', '2026-11-12']);
  });

  it('series sorted by date, filtered by range, ignoring deleted; duplicates resolved by updatedAt', () => {
    const entries: BodyweightEntry[] = [
      { id: 'a', date: '2026-11-15', weightKg: 80, updatedAt: '2026-11-15T08:00:00Z' },
      { id: 'b', date: '2026-11-01', weightKg: 82, updatedAt: '2026-11-01T08:00:00Z' },
      { id: 'c', date: '2026-11-10', weightKg: 81, updatedAt: '2026-11-10T08:00:00Z', deleted: true },
      { id: 'd', date: '2026-11-15', weightKg: 79.8, updatedAt: '2026-11-16T08:00:00Z' },
      { id: 'e', date: '2025-01-01', weightKg: 90, updatedAt: '2025-01-01T08:00:00Z' },
    ];
    expect(bodyweightSeries(entries).map((p) => [p.date, p.weightKg])).toEqual([
      ['2025-01-01', 90],
      ['2026-11-01', 82],
      ['2026-11-15', 79.8],
    ]);
    expect(bodyweightSeries(entries, { range: 'week', now: '2026-11-17T12:00:00Z' }).map((p) => p.id)).toEqual(['d']);
    expect(bodyweightSeries(entries, { range: 'month', now: '2026-11-17T12:00:00Z' })).toHaveLength(2);
    expect(latestBodyweight(entries)!.id).toBe('d');
    expect(latestBodyweight([])).toBeUndefined();
  });
});
