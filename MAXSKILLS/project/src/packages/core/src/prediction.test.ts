import { describe, expect, it } from 'vitest';
import type { WorkoutSession } from './models';
import { linearTrendPredictor, predictExerciseProgress } from './prediction';

const day = (d: number) => new Date(Date.UTC(2026, 0, 1) + d * 86400_000).toISOString();
const pts = (days: number[], f: (d: number) => number) => days.map((d) => ({ date: day(d), value: f(d) }));

describe('linearTrendPredictor', () => {
  it('too few sessions', () => {
    expect(linearTrendPredictor.predict(pts([0, 10, 20], (d) => d), [28])).toEqual({ status: 'insufficient', reason: 'too-few-sessions' });
  });
  it('too short span', () => {
    expect(linearTrendPredictor.predict(pts([0, 2, 5, 8, 10], (d) => d), [28])).toEqual({ status: 'insufficient', reason: 'too-short-span' });
  });
  it('same-day points do not divide by zero', () => {
    expect(linearTrendPredictor.predict(pts([3, 3, 3, 3], (d) => d), [28])).toEqual({ status: 'insufficient', reason: 'too-short-span' });
  });
  it('exact slope and projection on linear data', () => {
    const r = linearTrendPredictor.predict(pts([0, 7, 14, 21, 28], (d) => 100 + d / 7 * 2.5), [28, 56, 84]);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.slopePerWeek).toBeCloseTo(2.5, 10);
    expect(r.fitted).toHaveLength(5);
    expect(r.fitted[4].value).toBeCloseTo(110, 8);
    expect(r.projected.map((p) => p.date)).toEqual([day(56), day(84), day(112)]);
    expect(r.projected[0].value).toBeCloseTo(120, 8);
    expect(r.projected[2].value).toBeCloseTo(110 + 12 * 2.5, 8);
  });
  it('constant values give ok with slope 0 (no-variation is only emitted if x is degenerate, which span check pre-empts)', () => {
    const r = linearTrendPredictor.predict(pts([0, 7, 14, 21], () => 80), [28]);
    expect(r).toMatchObject({ status: 'ok', slopePerWeek: 0 });
  });
  it('clamps projections at 0', () => {
    const r = linearTrendPredictor.predict(pts([0, 7, 14, 21], (d) => 20 - d / 7 * 5), [28, 84]);
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.projected.every((p) => p.value >= 0)).toBe(true);
    expect(r.projected[1].value).toBe(0);
  });
  it('sorts unsorted input', () => {
    const r = linearTrendPredictor.predict(pts([21, 0, 14, 7], (d) => d), [7]);
    expect(r).toMatchObject({ status: 'ok' });
  });
});

describe('predictExerciseProgress', () => {
  const sess = (d: number, w: number): WorkoutSession => ({
    id: `s${d}`, updatedAt: day(d), startedAt: day(d), endedAt: day(d), status: 'finished',
    exercises: [{ id: 'e', exerciseId: 'bench', exerciseName: 'Bench', sets: [{ id: 'x', reps: 1, weightKg: w, completed: true }] }],
  });
  it('predicts top set and e1rm', () => {
    const s = [0, 7, 14, 21].map((d) => sess(d, 100 + d / 7 * 5));
    const r = predictExerciseProgress(s, 'bench', new Date(day(22)));
    expect(r.topSet).toMatchObject({ status: 'ok' });
    expect(r.e1rm).toMatchObject({ status: 'ok', slopePerWeek: expect.closeTo(5, 8) });
  });
  it('uses a swapped-in predictor', () => {
    const fake = { name: 'fake', predict: () => ({ status: 'insufficient' as const, reason: 'no-variation' as const }) };
    expect(predictExerciseProgress([], 'bench', new Date(), fake).e1rm).toEqual({ status: 'insufficient', reason: 'no-variation' });
  });
  it('insufficient with no data', () => {
    expect(predictExerciseProgress([], 'bench', new Date()).topSet).toMatchObject({ status: 'insufficient', reason: 'too-few-sessions' });
  });
});
