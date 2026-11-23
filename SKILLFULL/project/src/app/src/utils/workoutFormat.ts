/** Formatting helpers for the active workout screen (FR-11, FR-15, FR-18). */
import { formatWeight, type PreviousSet, type WeightUnit } from '@gym/core';
import { t } from '../i18n';

/** Clock-style elapsed time: "4:05", "1:02:03". Negative input counts as 0. */
export function formatElapsed(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Countdown "1:30" for the rest timer. */
export function formatCountdown(seconds: number): string {
  return formatElapsed(seconds * 1000);
}

/**
 * Compact previous-performance summary (FR-18): consecutive identical sets are grouped,
 * e.g. "3 × 8 @ 80 kg, 1 × 6 @ 80 kg". Weights are shown in the user's unit.
 */
export function formatPreviousSets(sets: readonly PreviousSet[], unit: WeightUnit): string {
  const groups: { count: number; reps: number; weightKg: number }[] = [];
  for (const s of sets) {
    const last = groups[groups.length - 1];
    if (last && last.reps === s.reps && Math.abs(last.weightKg - s.weightKg) < 1e-9) last.count += 1;
    else groups.push({ count: 1, reps: s.reps, weightKg: s.weightKg });
  }
  return groups
    .map((g) => t('activeWorkout.setGroup', { count: g.count, reps: g.reps, weight: formatWeight(g.weightKg, unit) }))
    .join(', ');
}
