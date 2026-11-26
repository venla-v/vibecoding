/** Epley estimate of one-rep max; 1 rep is the weight itself, 0 reps is 0. */
export function estimate1Rm(weightKg: number, reps: number): number {
  if (reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}
