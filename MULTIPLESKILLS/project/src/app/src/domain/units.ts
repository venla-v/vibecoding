import type { Unit } from './types';

export const KG_PER_LB = 0.45359237;

const round = (n: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
};

/** kg -> display value: lb rounded to 1 decimal, kg to at most 2 decimals. */
export function toDisplay(kg: number, unit: Unit): number {
  return unit === 'lb' ? round(kg / KG_PER_LB, 1) : round(kg, 2);
}

/** display value -> kg (unrounded so the lb round-trip is stable). */
export function fromDisplay(value: number, unit: Unit): number {
  return unit === 'lb' ? value * KG_PER_LB : value;
}

export function formatWeight(kg: number, unit: Unit): string {
  return `${toDisplay(kg, unit)} ${unit}`;
}
