import { describe, expect, it } from 'vitest';
import { estimate1RM } from '../src';

describe('estimate1RM (Epley)', () => {
  it('returns the weight for a single', () => {
    expect(estimate1RM(100, 1)).toBe(100);
  });
  it('applies Epley for multiple reps', () => {
    expect(estimate1RM(100, 10)).toBeCloseTo(133.333, 3);
    expect(estimate1RM(60, 5)).toBeCloseTo(70, 9);
    expect(estimate1RM(100, 30)).toBe(200);
  });
  it('returns 0 for zero/negative/invalid input', () => {
    expect(estimate1RM(100, 0)).toBe(0);
    expect(estimate1RM(0, 5)).toBe(0);
    expect(estimate1RM(-10, 5)).toBe(0);
    expect(estimate1RM(100, -1)).toBe(0);
    expect(estimate1RM(Number.NaN, 5)).toBe(0);
  });
});
