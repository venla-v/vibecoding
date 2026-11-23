import type { WorkoutSession } from './types';
import { exerciseProgress, parseDayKey, dayKey } from './stats';

export type PredictionResult =
  | { ok: true; slopePerWeek: number; points: { date: string; value: number }[]; explanation: string }
  | { ok: false; reason: 'not-enough-sessions' | 'not-enough-span'; needed: { sessions: number; days: number } };

export interface Predictor {
  name: string;
  predict(points: { t: number; value: number }[], horizonDays: number, now: Date): PredictionResult;
}

export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 21;
export const DEFAULT_HORIZON_DAYS = 56;
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

/** Ordinary least squares of value over time; projects weekly points over the horizon, never below 0. */
export const linearTrendPredictor: Predictor = {
  name: 'linear-trend',
  predict(points, horizonDays = DEFAULT_HORIZON_DAYS, now) {
    const needed = { sessions: MIN_SESSIONS, days: MIN_SPAN_DAYS };
    if (points.length < MIN_SESSIONS) return { ok: false, reason: 'not-enough-sessions', needed };
    let minT = Infinity;
    let maxT = -Infinity;
    for (const p of points) {
      minT = Math.min(minT, p.t);
      maxT = Math.max(maxT, p.t);
    }
    if (maxT - minT < MIN_SPAN_DAYS * DAY_MS) return { ok: false, reason: 'not-enough-span', needed };

    const n = points.length;
    // Work in weeks relative to the first point for numeric stability.
    const xs = points.map((p) => (p.t - minT) / WEEK_MS);
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = points.reduce((a, p) => a + p.value, 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < n; i++) {
      sxy += (xs[i] - meanX) * (points[i].value - meanY);
      sxx += (xs[i] - meanX) ** 2;
    }
    const slope = sxx === 0 ? 0 : sxy / sxx;
    const intercept = meanY - slope * meanX;
    const at = (t: number) => Math.max(0, intercept + slope * ((t - minT) / WEEK_MS));

    const out: { date: string; value: number }[] = [];
    for (let d = 7; d <= horizonDays; d += 7) {
      const t = now.getTime() + d * DAY_MS;
      out.push({ date: dayKey(new Date(t)), value: at(t) });
    }
    const weeks = Math.round(horizonDays / 7);
    return {
      ok: true,
      slopePerWeek: slope,
      points: out,
      explanation: `Linear trend over ${n} sessions: ${slope >= 0 ? '+' : ''}${slope.toFixed(2)} kg per week, projected ${weeks} weeks ahead. An estimate, not a guarantee.`,
    };
  },
};

export function predictExercise(
  exerciseId: string,
  sessions: WorkoutSession[],
  now: Date,
  predictor: Predictor = linearTrendPredictor,
  horizonDays = DEFAULT_HORIZON_DAYS,
): { topSet: PredictionResult; e1rm: PredictionResult } {
  const progress = exerciseProgress(exerciseId, sessions, 'all', now);
  const t = progress.map((p) => parseDayKey(p.date).getTime());
  return {
    topSet: predictor.predict(progress.map((p, i) => ({ t: t[i], value: p.topSetKg })), horizonDays, now),
    e1rm: predictor.predict(progress.map((p, i) => ({ t: t[i], value: p.e1rmKg })), horizonDays, now),
  };
}
