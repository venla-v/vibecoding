import { exerciseProgress } from './stats';
import type { WorkoutSession } from './models';

export interface ProgressPoint { date: string; value: number }
export type PredictionResult =
  | { status: 'ok'; method: string; slopePerWeek: number; fitted: ProgressPoint[]; projected: ProgressPoint[] }
  | { status: 'insufficient'; reason: 'too-few-sessions' | 'too-short-span' | 'no-variation' };
export interface Predictor { name: string; predict(points: ProgressPoint[], horizonDays: number[]): PredictionResult }

export const MIN_SESSIONS = 4;
export const MIN_SPAN_DAYS = 14;
const DAY = 86400_000;

/**
 * Least squares of value vs days since first point. Constant values give status 'ok' with slope 0.
 * 'no-variation' (all x identical) is guarded but unreachable here: a zero-day span fails MIN_SPAN_DAYS first.
 */
export const linearTrendPredictor: Predictor = {
  name: 'linear-trend',
  predict(points, horizonDays = [28, 56, 84]) {
    if (points.length < MIN_SESSIONS) return { status: 'insufficient', reason: 'too-few-sessions' };
    const p = [...points].sort((a, b) => a.date.localeCompare(b.date));
    const t0 = Date.parse(p[0].date);
    const xs = p.map((q) => (Date.parse(q.date) - t0) / DAY);
    const span = xs[xs.length - 1];
    if (span < MIN_SPAN_DAYS) return { status: 'insufficient', reason: 'too-short-span' };
    const n = p.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = p.reduce((a, q) => a + q.value, 0) / n;
    let sxx = 0, sxy = 0;
    p.forEach((q, i) => { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (q.value - my); });
    if (sxx === 0) return { status: 'insufficient', reason: 'no-variation' };
    const slope = sxy / sxx, icpt = my - slope * mx;
    const at = (x: number) => icpt + slope * x;
    const iso = (x: number) => new Date(t0 + x * DAY).toISOString();
    return {
      status: 'ok', method: 'linear-trend', slopePerWeek: slope * 7,
      fitted: p.map((q, i) => ({ date: q.date, value: at(xs[i]) })),
      projected: horizonDays.map((h) => ({ date: iso(span + h), value: Math.max(0, at(span + h)) })),
    };
  },
};

export function predictExerciseProgress(
  sessions: WorkoutSession[], exerciseId: string, now: Date, predictor: Predictor = linearTrendPredictor,
): { e1rm: PredictionResult; topSet: PredictionResult } {
  const prog = exerciseProgress(sessions, exerciseId, 'all', now);
  const run = (f: (x: (typeof prog)[number]) => number) => predictor.predict(prog.map((x) => ({ date: x.date, value: f(x) })), [28, 56, 84]);
  return { e1rm: run((x) => x.e1rmKg), topSet: run((x) => x.topSetKg) };
}
