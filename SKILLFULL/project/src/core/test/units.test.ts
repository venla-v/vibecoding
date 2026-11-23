import { describe, expect, it } from 'vitest';
import { formatWeight, kgToLb, lbToKg, parseWeightInput, stepWeightKg, toDisplayWeight } from '../src';

describe('unit conversion', () => {
  it('converts kg <-> lb', () => {
    expect(kgToLb(1)).toBeCloseTo(2.20462, 4);
    expect(lbToKg(1)).toBeCloseTo(0.45359237, 8);
    expect(kgToLb(100)).toBeCloseTo(220.462, 2);
  });

  it('round-trips', () => {
    for (const v of [0, 1, 2.5, 20, 62.5, 100, 315.7]) {
      expect(lbToKg(kgToLb(v))).toBeCloseTo(v, 9);
      expect(kgToLb(lbToKg(v))).toBeCloseTo(v, 9);
    }
  });

  it('displays rounded weights', () => {
    expect(toDisplayWeight(100, 'kg')).toBe(100);
    expect(toDisplayWeight(100, 'lb')).toBe(220.5);
    expect(formatWeight(100, 'kg')).toBe('100 kg');
    expect(formatWeight(62.5, 'kg')).toBe('62.5 kg');
    expect(formatWeight(100, 'lb')).toBe('220.5 lb');
    expect(formatWeight(lbToKg(225), 'lb')).toBe('225 lb');
    expect(formatWeight(0, 'lb', { withUnit: false })).toBe('0');
  });

  it('parses user input to kg', () => {
    expect(parseWeightInput('100', 'kg')).toBe(100);
    expect(parseWeightInput(' 62,5 ', 'kg')).toBe(62.5);
    expect(parseWeightInput('.5', 'kg')).toBe(0.5);
    expect(parseWeightInput('225', 'lb')).toBeCloseTo(102.058, 3);
    // entering a displayed lb value gives back the same display value
    expect(formatWeight(parseWeightInput('135', 'lb')!, 'lb')).toBe('135 lb');
  });

  it('rejects invalid input', () => {
    for (const s of ['', '  ', 'abc', '-5', '1.2.3', '5kg', 'NaN', 'Infinity']) {
      expect(parseWeightInput(s, 'kg'), s).toBeNull();
    }
  });

describe('1.25 kg increments (T-016)', () => {
  it('shows kg with up to two decimals and lb with up to one, without trailing zeros', () => {
    const kg = parseWeightInput('51.25', 'kg')!;
    expect(kg).toBe(51.25);
    expect(toDisplayWeight(kg, 'kg')).toBe(51.25);
    expect(formatWeight(kg, 'kg')).toBe('51.25 kg');
    expect(formatWeight(52.5, 'kg')).toBe('52.5 kg');
    expect(formatWeight(50, 'kg')).toBe('50 kg');
    expect(formatWeight(51.255, 'kg')).toBe('51.26 kg');
    expect(formatWeight(lbToKg(102.25), 'lb')).toBe('102.3 lb');
  });

  it('steps from the stored kg value', () => {
    expect(stepWeightKg(51.25, -2.5, 'kg')).toBe(48.75);
    expect(stepWeightKg(48.75, 2.5, 'kg')).toBe(51.25);
    expect(stepWeightKg(1, -2.5, 'kg')).toBe(0);
    let k = parseWeightInput('225', 'lb')!;
    for (let i = 0; i < 100; i++) k = stepWeightKg(stepWeightKg(k, 5, 'lb'), -5, 'lb');
    expect(formatWeight(k, 'lb')).toBe('225 lb');
    expect(formatWeight(stepWeightKg(parseWeightInput('225', 'lb')!, 5, 'lb'), 'lb')).toBe('230 lb');
  });
});
});
