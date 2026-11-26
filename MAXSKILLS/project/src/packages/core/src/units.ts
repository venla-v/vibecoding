export type Unit = 'kg' | 'lb';
export const KG_PER_LB = 0.45359237;

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

export const toDisplayWeight = (kg: number, unit: Unit): number => (unit === 'lb' ? round(kg / KG_PER_LB, 1) : round(kg, 2));
// Not rounded: storing full precision is what keeps lb entries from drifting.
export const fromDisplayWeight = (value: number, unit: Unit): number => (unit === 'lb' ? value * KG_PER_LB : value);
export const formatWeight = (kg: number, unit: Unit): string => `${toDisplayWeight(kg, unit)} ${unit}`;
