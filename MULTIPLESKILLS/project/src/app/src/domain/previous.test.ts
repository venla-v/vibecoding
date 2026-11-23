import { describe, expect, it } from 'vitest';
import { lastPerformance, prefillSets } from './previous';
import { id, session, set } from './testFixtures';

describe('lastPerformance', () => {
  const old = session(new Date(2026, 0, 1), { bench: [set(5, 80), set(5, 80, false)] });
  const recent = session(new Date(2026, 0, 8), { bench: [set(6, 82.5)], squat: [set(5, 100)] });
  const deleted = session(new Date(2026, 0, 10), { bench: [set(1, 200)] }, { deleted: true });
  const current = session(new Date(2026, 0, 12), { bench: [set(3, 150)] }, { active: true });

  it('returns the most recent finished, non-deleted, non-excluded session', () => {
    const r = lastPerformance('bench', [old, recent, deleted, current], current.id);
    expect(r?.sessionId).toBe(recent.id);
    expect(r?.sets.map((s) => s.weightKg)).toEqual([82.5]);
    expect(lastPerformance('bench', [old, recent], recent.id)?.sets).toHaveLength(1); // only completed
  });
  it('falls back to all sets when none completed, null without history', () => {
    const s = session(new Date(2026, 0, 1), { row: [set(8, 40, false), set(8, 40, false)] });
    expect(lastPerformance('row', [s])?.sets).toHaveLength(2);
    expect(lastPerformance('none', [s])).toBeNull();
  });
});

describe('prefillSets', () => {
  const last = session(new Date(2026, 0, 1), { bench: [set(5, 80), set(4, 85)] });
  it('copies last sets uncompleted with fresh ids', () => {
    const r = prefillSets('bench', [last], id);
    expect(r.map((s) => [s.reps, s.weightKg, s.completed])).toEqual([[5, 80, false], [4, 85, false]]);
    expect(r[0].id).not.toBe(last.exercises[0].sets[0].id);
  });
  it('extends with the last set when fewer than planned, keeps all when more', () => {
    expect(prefillSets('bench', [last], id, 4).map((s) => s.weightKg)).toEqual([80, 85, 85, 85]);
    expect(prefillSets('bench', [last], id, 1)).toHaveLength(2);
  });
  it('returns empty sets without history', () => {
    expect(prefillSets('x', [], id)).toEqual([expect.objectContaining({ reps: 0, weightKg: 0, completed: false })]);
    expect(prefillSets('x', [], id, 3)).toHaveLength(3);
  });
});
