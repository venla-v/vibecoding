import type { WeightUnit } from './types';

/** Exact international avoirdupois pound. */
export const KG_PER_LB = 0.45359237;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

/** Round to a fixed number of decimals, avoiding -0. */
export function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  const r = Math.round(value * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Display precision per unit: kg to 0.01 (so 1.25 kg plates show exactly, e.g. 51.25), lb to 0.1.
 */
export const DISPLAY_DECIMALS: Record<WeightUnit, number> = { kg: 2, lb: 1 };

/** Converts a stored kg value to the display unit (kg rounded to 0.01, lb to 0.1). */
export function toDisplayWeight(kg: number, unit: WeightUnit): number {
  return roundTo(unit === 'kg' ? kg : kgToLb(kg), DISPLAY_DECIMALS[unit]);
}

/**
 * Adds `delta` (in the display unit, e.g. +2.5 kg or -5 lb) to a stored kg value and returns the new
 * kg value (>= 0, rounded to 0.001 kg). Steppers use this so a bump starts from the stored value, not
 * from a rounded display value (T-016: 51.25 kg - 2.5 = 48.75, not 48.8).
 */
export function stepWeightKg(kg: number, delta: number, unit: WeightUnit): number {
  return Math.max(0, roundTo(kg + (unit === 'kg' ? delta : lbToKg(delta)), 3));
}

/**
 * Formats a kg value for display in the user's unit, e.g. `formatWeight(100, 'lb') === '220.5 lb'`.
 * kg with up to two decimals, lb with up to one; trailing zeros are dropped (51.25, 52.5, 50).
 */
export function formatWeight(kg: number, unit: WeightUnit, opts: { withUnit?: boolean } = {}): string {
  const { withUnit = true } = opts;
  const v = toDisplayWeight(kg, unit);
  const s = String(v); // v is already rounded, so String() gives the shortest form without trailing zeros
  return withUnit ? `${s} ${unit}` : s;
}

/**
 * Parses a user-entered weight in the display unit and returns kg.
 * Accepts comma or dot as decimal separator. Returns null for empty, non-numeric,
 * negative or non-finite input. Result is rounded to 0.001 kg to avoid float noise.
 */
export function parseWeightInput(input: string, unit: WeightUnit): number | null {
  const trimmed = input.trim().replace(',', '.');
  if (trimmed === '' || !/^\d*\.?\d+$|^\d+\.$/.test(trimmed)) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return roundTo(unit === 'kg' ? n : lbToKg(n), 3);
}
