import type { WeightUnit } from './models';

/** Exact international avoirdupois pound in kilograms. */
export const KG_PER_LB = 0.45359237;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

/** Convert a canonical kg value into the given display unit (no rounding). */
export function fromKg(kg: number, unit: WeightUnit): number {
  return unit === 'kg' ? kg : kgToLb(kg);
}

/** Convert a value expressed in `unit` into canonical kg (no rounding). */
export function toKg(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : lbToKg(value);
}

/** Round to a step (e.g. 0.1, 0.5, 2.5), avoiding float noise like 80.00000001. */
export function roundTo(value: number, step = 0.1): number {
  if (step <= 0) return value;
  const frac = String(step).split('.')[1] ?? '';
  const decimals = Math.min(10, frac.length);
  return Number((Math.round(value / step) * step).toFixed(decimals));
}

/** Display value of a kg weight in the chosen unit, rounded to `step` (default 0.1). */
export function displayWeight(kg: number, unit: WeightUnit, step = 0.1): number {
  return roundTo(fromKg(kg, unit), step);
}

export interface FormatWeightOptions {
  step?: number;
  /** Append the unit label (default true). */
  withUnit?: boolean;
}

/** Format a kg weight for display, e.g. `80 kg`, `176.4 lb`. Trailing zeros are dropped. */
export function formatWeight(kg: number, unit: WeightUnit, opts: FormatWeightOptions = {}): string {
  const v = displayWeight(kg, unit, opts.step ?? 0.1);
  const text = String(v);
  return opts.withUnit === false ? text : `${text} ${unit}`;
}

/**
 * Parse user input in the chosen unit and return kg. Accepts "80", "80.5", "80,5",
 * and an optional trailing unit ("80 kg", "175lb" — an explicit unit overrides `unit`).
 * Returns null for empty, invalid or negative input.
 */
export function parseWeightInput(input: string, unit: WeightUnit): number | null {
  const m = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*(kg|kgs|lb|lbs)?\s*$/i.exec(input ?? '');
  if (!m) return null;
  const value = Number(m[1]!.replace(',', '.'));
  if (!Number.isFinite(value) || value < 0) return null;
  const suffix = m[2]?.toLowerCase();
  const u: WeightUnit = suffix ? (suffix.startsWith('kg') ? 'kg' : 'lb') : unit;
  return toKg(value, u);
}

/** Parse a reps input: non-negative integer, else null. */
export function parseRepsInput(input: string): number | null {
  const m = /^\s*(\d+)\s*$/.exec(input ?? '');
  return m ? Number(m[1]) : null;
}

/** Default weight increment for +/- buttons in the given unit (2.5 kg / 5 lb), returned in kg. */
export function defaultIncrementKg(unit: WeightUnit): number {
  return unit === 'kg' ? 2.5 : lbToKg(5);
}
