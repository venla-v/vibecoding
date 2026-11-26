import { describe, expect, it } from 'vitest';
import { BodyweightValidationError, deleteBodyweight, upsertBodyweight } from './bodyweight';

describe('bodyweight', () => {
  it('adds and replaces per date', () => {
    const a = upsertBodyweight([], '2026-01-01', 80);
    const b = upsertBodyweight(a, '2026-01-01', 81);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ id: a[0].id, weightKg: 81, date: '2026-01-01' });
    expect(upsertBodyweight(b, '2026-01-02', 80)).toHaveLength(2);
  });
  it('validates', () => {
    expect(() => upsertBodyweight([], '2026-1-1', 80)).toThrow(BodyweightValidationError);
    expect(() => upsertBodyweight([], '2026-02-30', 80)).toThrow(BodyweightValidationError);
    expect(() => upsertBodyweight([], '2026-13-01', 80)).toThrow(BodyweightValidationError);
    expect(() => upsertBodyweight([], '2026-01-01', 19)).toThrow(BodyweightValidationError);
    expect(() => upsertBodyweight([], '2026-01-01', 501)).toThrow(BodyweightValidationError);
    expect(() => upsertBodyweight([], '2026-01-01', 20)).not.toThrow();
  });
  it('tombstones on delete and revives on upsert', () => {
    const a = upsertBodyweight([], '2026-01-01', 80);
    const d = deleteBodyweight(a, a[0].id);
    expect(d[0].deleted).toBe(true);
    const r = upsertBodyweight(d, '2026-01-01', 82);
    expect(r).toHaveLength(1);
    expect(r[0].deleted).toBeFalsy();
  });
});
