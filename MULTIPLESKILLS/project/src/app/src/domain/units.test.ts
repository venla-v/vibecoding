import { describe, expect, it } from 'vitest';
import { formatWeight, fromDisplay, toDisplay } from './units';

describe('units', () => {
  it('converts and rounds', () => {
    expect(toDisplay(100, 'kg')).toBe(100);
    expect(toDisplay(12.3456, 'kg')).toBe(12.35);
    expect(toDisplay(100, 'lb')).toBe(220.5);
    expect(fromDisplay(220.5, 'lb')).toBeCloseTo(100.0171, 3);
    expect(formatWeight(100, 'kg')).toBe('100 kg');
    expect(formatWeight(100, 'lb')).toBe('220.5 lb');
  });
  it('lb round-trip is stable', () => {
    for (let lb = 0; lb <= 1000; lb += 0.1) {
      const shown = toDisplay(fromDisplay(Math.round(lb * 10) / 10, 'lb'), 'lb');
      expect(toDisplay(fromDisplay(shown, 'lb'), 'lb')).toBe(shown);
      expect(shown).toBe(Math.round(lb * 10) / 10);
    }
  });
});
