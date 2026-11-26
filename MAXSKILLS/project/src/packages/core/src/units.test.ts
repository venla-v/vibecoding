import { describe, expect, it } from 'vitest';
import { formatWeight, fromDisplayWeight, KG_PER_LB, toDisplayWeight } from './units';

describe('units', () => {
  it('converts and rounds for display', () => {
    expect(KG_PER_LB).toBe(0.45359237);
    expect(toDisplayWeight(100, 'kg')).toBe(100);
    expect(toDisplayWeight(100.126, 'kg')).toBe(100.13);
    expect(toDisplayWeight(100, 'lb')).toBe(220.5);
  });
  it('formats', () => {
    expect(formatWeight(100, 'kg')).toBe('100 kg');
    expect(formatWeight(100, 'lb')).toBe('220.5 lb');
  });
  it('round trips 225 lb without drift', () => {
    expect(toDisplayWeight(fromDisplayWeight(225, 'lb'), 'lb')).toBe(225);
    expect(fromDisplayWeight(80, 'kg')).toBe(80);
    for (let lb = 45; lb < 700; lb += 2.5) expect(toDisplayWeight(fromDisplayWeight(lb, 'lb'), 'lb')).toBe(lb);
  });
});
