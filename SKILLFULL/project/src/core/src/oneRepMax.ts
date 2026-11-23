/**
 * Estimated one-rep max using the Epley formula: w * (1 + reps / 30).
 * - reps === 1 → the weight itself
 * - reps <= 0 or weight <= 0 → 0
 */
export function estimate1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return 0;
  if (reps <= 0 || weightKg <= 0) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
