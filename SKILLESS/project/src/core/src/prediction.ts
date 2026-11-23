import { toMs, type TimeInput } from './context';
import type { WorkoutSession } from './models';
import type { OneRmFormula } from './oneRm';
import { exerciseProgress, type ExerciseProgressPoint } from './stats';
import { DAY_MS, WEEK_MS } from './timeRange';

/**
 * Progress prediction (FR-28, FR-29, TR-6, TR-7, TR-8).
 *
 * The method is hidden behind the `Predictor` interface: the UI only consumes
 * `PredictionResult`, so a more advanced model can replace the default
 * least-squares trend line without UI changes (TR-8, NFR-33).
 *
 * Sanity rules for the default predictor:
 * - weekly slope is clamped to ±MAX_WEEKLY_CHANGE_FRACTION (2.5 %) of the mean
 *   value — beyond that a straight-line extrapolation is not plausible for strength
 *   gains or losses; the clamped line still passes through the data centroid;
 * - projected values are never negative;
 * - horizon is at most MAX_WEEKS_AHEAD weeks.
 */

export interface SeriesPoint {
  /** ISO timestamp. */
  date: string;
  value: number;
}

export interface PredictionRequest {
  points: readonly SeriesPoint[];
  /** Projection starts from here (default: system clock). */
  now?: TimeInput;
  /** Number of weekly projected points after `now`. */
  weeksAhead: number;
}

export interface PredictionResult {
  /** Always true: the UI must label the result as an estimate (FR-29). */
  isEstimate: true;
  /** Identifier of the method, e.g. 'linear-least-squares'. */
  method: string;
  /** Coefficient of determination of the fit (0..1). */
  r2: number;
  /** Trend change per week in the series unit (after clamping). */
  slopePerWeek: number;
  /** True if the slope was limited by the plausibility bounds. */
  slopeClamped: boolean;
  /** Fitted trend value at each input date (oldest first). */
  fitted: SeriesPoint[];
  /** Projected values at now + 1..weeksAhead weeks. */
  projected: SeriesPoint[];
}

export interface Predictor {
  readonly method: string;
  predict(req: PredictionRequest): PredictionResult;
}

export const MIN_PREDICTION_SESSIONS = 4;
export const MIN_PREDICTION_SPAN_DAYS = 14;
/** Only sessions within this many days before `now` feed the prediction. */
export const PREDICTION_LOOKBACK_DAYS = 180;
export const DEFAULT_WEEKS_AHEAD = 8;
export const MAX_WEEKS_AHEAD = 52;
export const MAX_WEEKLY_CHANGE_FRACTION = 0.025;

function clampWeeks(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_WEEKS_AHEAD;
  return Math.max(1, Math.min(MAX_WEEKS_AHEAD, Math.floor(n)));
}

/** Ordinary least-squares straight line through (time, value). */
export const linearRegressionPredictor: Predictor = {
  method: 'linear-least-squares',
  predict(req: PredictionRequest): PredictionResult {
    const pts = req.points
      .map((p) => ({ x: toMs(p.date) / WEEK_MS, y: p.value, date: p.date }))
      .sort((a, b) => a.x - b.x);
    const n = pts.length;
    const nowMs = toMs(req.now ?? Date.now());
    const weeks = clampWeeks(req.weeksAhead);
    if (n === 0) {
      return { isEstimate: true, method: this.method, r2: 0, slopePerWeek: 0, slopeClamped: false, fitted: [], projected: [] };
    }
    let mx = 0;
    let my = 0;
    for (const p of pts) {
      mx += p.x;
      my += p.y;
    }
    mx /= n;
    my /= n;
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (const p of pts) {
      sxx += (p.x - mx) ** 2;
      sxy += (p.x - mx) * (p.y - my);
      syy += (p.y - my) ** 2;
    }
    const rawSlope = sxx > 0 ? sxy / sxx : 0;
    const maxSlope = Math.abs(my) * MAX_WEEKLY_CHANGE_FRACTION;
    const slope = Math.max(-maxSlope, Math.min(maxSlope, rawSlope));
    const slopeClamped = slope !== rawSlope;
    const at = (x: number): number => Math.max(0, my + slope * (x - mx));
    let ssRes = 0;
    for (const p of pts) ssRes += (p.y - (my + slope * (p.x - mx))) ** 2;
    const r2 = syy > 0 ? Math.max(0, 1 - ssRes / syy) : ssRes === 0 ? 1 : 0;
    const fitted = pts.map((p) => ({ date: p.date, value: at(p.x) }));
    const projected: SeriesPoint[] = [];
    for (let k = 1; k <= weeks; k++) {
      const ms = nowMs + k * WEEK_MS;
      projected.push({ date: new Date(ms).toISOString(), value: at(ms / WEEK_MS) });
    }
    return { isEstimate: true, method: this.method, r2, slopePerWeek: slope, slopeClamped, fitted, projected };
  },
};

export const DEFAULT_PREDICTOR: Predictor = linearRegressionPredictor;

export type PredictionUnavailableReason = 'not-enough-sessions' | 'span-too-short' | 'no-weight-data';

export interface PredictionAvailable {
  available: true;
  exerciseId: string;
  isEstimate: true;
  method: string;
  /** Data the prediction is based on (oldest first). */
  history: ExerciseProgressPoint[];
  estimatedOneRm: PredictionResult;
  topSetWeight: PredictionResult;
}

export interface PredictionUnavailable {
  available: false;
  exerciseId: string;
  reason: PredictionUnavailableReason;
  /** Sessions found in the lookback window. */
  sessions: number;
  /** Days between first and last of those sessions. */
  spanDays: number;
  minSessions: number;
  minSpanDays: number;
}

export type ExercisePrediction = PredictionAvailable | PredictionUnavailable;

export interface PredictOptions {
  now?: TimeInput;
  weeksAhead?: number;
  predictor?: Predictor;
  formula?: OneRmFormula;
  lookbackDays?: number;
}

/**
 * Predict future top-set weight and estimated 1RM for an exercise. Shown only
 * with enough data (TR-7): at least MIN_PREDICTION_SESSIONS sessions spanning at
 * least MIN_PREDICTION_SPAN_DAYS days within the lookback window.
 */
export function predictExerciseProgress(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
  opts: PredictOptions = {},
): ExercisePrediction {
  const nowMs = toMs(opts.now ?? Date.now());
  const lookback = (opts.lookbackDays ?? PREDICTION_LOOKBACK_DAYS) * DAY_MS;
  const all = exerciseProgress(sessions, exerciseId, opts.formula ? { formula: opts.formula } : {});
  const history = all.filter((p) => {
    const ms = toMs(p.date);
    return ms <= nowMs && ms >= nowMs - lookback;
  });
  const spanDays = history.length > 1 ? (toMs(history[history.length - 1]!.date) - toMs(history[0]!.date)) / DAY_MS : 0;
  const base = {
    available: false as const,
    exerciseId,
    sessions: history.length,
    spanDays,
    minSessions: MIN_PREDICTION_SESSIONS,
    minSpanDays: MIN_PREDICTION_SPAN_DAYS,
  };
  if (history.length < MIN_PREDICTION_SESSIONS) return { ...base, reason: 'not-enough-sessions' };
  if (spanDays < MIN_PREDICTION_SPAN_DAYS) return { ...base, reason: 'span-too-short' };
  if (history.every((p) => p.topSetWeightKg <= 0)) return { ...base, reason: 'no-weight-data' };

  const predictor = opts.predictor ?? DEFAULT_PREDICTOR;
  const weeksAhead = opts.weeksAhead ?? DEFAULT_WEEKS_AHEAD;
  const req = (value: (p: ExerciseProgressPoint) => number): PredictionRequest => ({
    points: history.map((p) => ({ date: p.date, value: value(p) })),
    now: nowMs,
    weeksAhead,
  });
  return {
    available: true,
    exerciseId,
    isEstimate: true,
    method: predictor.method,
    history,
    estimatedOneRm: predictor.predict(req((p) => p.estimatedOneRmKg)),
    topSetWeight: predictor.predict(req((p) => p.topSetWeightKg)),
  };
}
