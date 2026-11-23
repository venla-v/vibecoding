import { expect, it } from 'vitest';
import { estimate1RM } from './oneRepMax';

it('Epley estimate with edge cases', () => {
  expect(estimate1RM(100, 1)).toBe(100);
  expect(estimate1RM(100, 0)).toBe(0);
  expect(estimate1RM(0, 5)).toBe(0);
  expect(estimate1RM(100, 10)).toBeCloseTo(133.333, 2);
});
