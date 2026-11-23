import { describe, expect, it } from 'vitest';
import { linearTrendPredictor, predictExercise, type Predictor } from './prediction';
import { session, set } from './testFixtures';

const now = new Date(2026, 10, 19, 12);
const DAY = 86_400_000;
const pts = (values: number[], gapDays = 7) =>
  values.map((value, i) => ({ t: now.getTime() - (values.length - 1 - i) * gapDays * DAY, value }));

describe('linearTrendPredictor', () => {
  it('needs enough sessions and span', () => {
    expect(linearTrendPredictor.predict(pts([1, 2, 3]), 56, now)).toEqual({
      ok: false, reason: 'not-enough-sessions', needed: { sessions: 4, days: 21 },
    });
    expect(linearTrendPredictor.predict(pts([1, 2, 3, 4], 6), 56, now)).toMatchObject({ ok: false, reason: 'not-enough-span' });
    expect(linearTrendPredictor.predict(pts([1, 2, 3, 4], 7), 56, now).ok).toBe(true); // exactly 21 days
  });
  it('fits a rising trend with weekly projection', () => {
    const r = linearTrendPredictor.predict(pts([100, 102.5, 105, 107.5]), 56, now);
    if (!r.ok) throw new Error('expected ok');
    expect(r.slopePerWeek).toBeCloseTo(2.5);
    expect(r.points).toHaveLength(8);
    expect(r.points[0].value).toBeCloseTo(110);
    expect(r.points[7].value).toBeCloseTo(127.5);
  });
  it('flat trend', () => {
    const r = linearTrendPredictor.predict(pts([80, 80, 80, 80, 80]), 56, now);
    expect(r.ok && r.slopePerWeek).toBe(0);
    expect(r.ok && r.points.every((p) => p.value === 80)).toBe(true);
  });
  it('negative trend is clamped at 0', () => {
    const r = linearTrendPredictor.predict(pts([30, 20, 10, 5]), 56, now);
    if (!r.ok) throw new Error('expected ok');
    expect(r.slopePerWeek).toBeLessThan(0);
    expect(r.points.at(-1)!.value).toBe(0);
    expect(r.points.every((p) => p.value >= 0)).toBe(true);
  });
});

describe('predictExercise', () => {
  it('builds top set and e1RM predictions; predictor is swappable', () => {
    const sessions = [0, 1, 2, 3].map((w) => session(new Date(2026, 9, 1 + w * 7, 10), { bench: [set(5, 80 + w * 2.5), set(5, 70)] }));
    const r = predictExercise('bench', sessions, now);
    expect(r.topSet.ok && r.topSet.slopePerWeek).toBeCloseTo(2.5);
    expect(r.e1rm.ok).toBe(true);
    expect(predictExercise('bench', sessions.slice(0, 2), now).topSet).toMatchObject({ ok: false, reason: 'not-enough-sessions' });
    const fake: Predictor = { name: 'fake', predict: () => ({ ok: true, slopePerWeek: 1, points: [], explanation: 'x' }) };
    expect(predictExercise('bench', [], now, fake).topSet).toMatchObject({ slopePerWeek: 1 });
  });
});
