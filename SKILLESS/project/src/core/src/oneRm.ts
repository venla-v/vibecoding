/**
 * Estimated one-repetition maximum (1RM).
 *
 * The default is the Epley formula `weight * (1 + reps / 30)`: simple, widely used,
 * well-behaved for every rep count (Brzycki diverges at 37 reps) and easy to explain
 * to users (TR-6). All statistics/prediction functions take an optional
 * `formula` so the estimator can be swapped without touching callers (NFR-33, TR-8).
 */

/** Estimate a 1RM in kg from a set's weight (kg) and reps. */
export type OneRmFormula = (weightKg: number, reps: number) => number;

function invalid(weightKg: number, reps: number): boolean {
  return !Number.isFinite(weightKg) || !Number.isFinite(reps) || weightKg <= 0 || reps <= 0;
}

/** Epley: w * (1 + r/30); r == 1 → w; r or w <= 0 → 0. */
export const epleyOneRm: OneRmFormula = (weightKg, reps) => {
  if (invalid(weightKg, reps)) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
};

/** Brzycki: w * 36 / (37 - r). Falls back to Epley for r >= 37 where it is undefined. */
export const brzyckiOneRm: OneRmFormula = (weightKg, reps) => {
  if (invalid(weightKg, reps)) return 0;
  if (reps === 1) return weightKg;
  if (reps >= 37) return epleyOneRm(weightKg, reps);
  return (weightKg * 36) / (37 - reps);
};

/** Formula used when none is passed. */
export const DEFAULT_ONE_RM_FORMULA: OneRmFormula = epleyOneRm;

/** Estimate a 1RM with the given (default: Epley) formula. */
export function estimateOneRm(weightKg: number, reps: number, formula: OneRmFormula = DEFAULT_ONE_RM_FORMULA): number {
  return formula(weightKg, reps);
}
