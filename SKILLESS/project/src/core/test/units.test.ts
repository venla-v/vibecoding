import { describe, expect, it } from 'vitest';
import {
  KG_PER_LB,
  defaultIncrementKg,
  displayWeight,
  formatWeight,
  fromKg,
  kgToLb,
  lbToKg,
  parseRepsInput,
  parseWeightInput,
  roundTo,
  toKg,
} from '../src';

describe('units (FR-33)', () => {
  it('converts kg <-> lb', () => {
    expect(lbToKg(1)).toBe(KG_PER_LB);
    expect(kgToLb(100)).toBeCloseTo(220.462, 3);
    expect(lbToKg(kgToLb(87.5))).toBeCloseTo(87.5, 10);
    expect(fromKg(50, 'kg')).toBe(50);
    expect(toKg(50, 'kg')).toBe(50);
    expect(toKg(225, 'lb')).toBeCloseTo(102.058, 3);
  });

  it('rounds to steps without float noise', () => {
    expect(roundTo(80.04)).toBe(80);
    expect(roundTo(0.1 + 0.2)).toBe(0.3);
    expect(roundTo(81.3, 2.5)).toBe(82.5);
    expect(roundTo(81.2, 0.5)).toBe(81);
    expect(roundTo(5, 0)).toBe(5);
  });

  it('displays and formats weights', () => {
    expect(displayWeight(100, 'lb')).toBe(220.5);
    expect(displayWeight(lbToKg(225), 'lb')).toBe(225);
    expect(formatWeight(80, 'kg')).toBe('80 kg');
    expect(formatWeight(82.5, 'kg')).toBe('82.5 kg');
    expect(formatWeight(80, 'lb')).toBe('176.4 lb');
    expect(formatWeight(80, 'lb', { withUnit: false, step: 1 })).toBe('176');
  });

  it('parses weight input in the chosen unit', () => {
    expect(parseWeightInput('80', 'kg')).toBe(80);
    expect(parseWeightInput(' 82,5 ', 'kg')).toBe(82.5);
    expect(parseWeightInput('.5', 'kg')).toBe(0.5);
    expect(parseWeightInput('225', 'lb')).toBeCloseTo(102.058, 3);
    expect(parseWeightInput('100 kg', 'lb')).toBe(100);
    expect(parseWeightInput('100lbs', 'kg')).toBeCloseTo(45.359, 3);
    expect(parseWeightInput('', 'kg')).toBeNull();
    expect(parseWeightInput('-5', 'kg')).toBeNull();
    expect(parseWeightInput('abc', 'kg')).toBeNull();
    expect(parseWeightInput('1.2.3', 'kg')).toBeNull();
  });

  it('parses reps', () => {
    expect(parseRepsInput('8')).toBe(8);
    expect(parseRepsInput(' 12 ')).toBe(12);
    expect(parseRepsInput('8.5')).toBeNull();
    expect(parseRepsInput('')).toBeNull();
  });

  it('default increments', () => {
    expect(defaultIncrementKg('kg')).toBe(2.5);
    expect(displayWeight(defaultIncrementKg('lb'), 'lb')).toBe(5);
  });
});
