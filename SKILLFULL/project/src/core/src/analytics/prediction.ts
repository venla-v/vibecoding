/**
 * Progress prediction (FR-28, FR-29, TR-6..TR-8, NFR-33).
 *
 * The UI only depends on {@link predictProgress} / {@link predictExerciseProgress}
 * and their result types. The fitting method is a pluggable {@link Predictor};
 * the first version is {@link LinearTrendPredictor} (ordinary least squares
 * trend line), which can be replaced by a more advanced model without UI changes.
 */
import type { EpochMs } from '../types';
import type { FinishedWorkout } from './history';
import { exerciseProgressSeries } from './stats';
import { DAY_MS } from './timeRange';

export interface PredictionPoint {
  t: EpochMs;
  value: number;
}

export interface PredictorInput {
  /** Historical points, ascending by t, one per session, all values > 0. */
  points: readonly PredictionPoint[];
  /** Times at which projected values are wanted. */
  targetTimes: readonly EpochMs[];
}

export interface PredictorOutput {
  /** Projected values at `targetTimes` (never negative). */
  projected: PredictionPoint[];
  /** Trend value at each historical point (for drawing the fitted line). */
  fitted: PredictionPoint[];
  /** Trend slope in value units per day (0 for non-linear models if not meaningful). */
  slopePerDay: number;
  /** Trend value at `originT`. */
  intercept: number;
  /** Reference time for `intercept` (time of the first historical point). */
  originT: EpochMs;
  /** Free-form model metadata, e.g. r². */
  metadata: Record<string, number | string>;
}

/** A swappable prediction model (TR-8). */
export interface Predictor {
  readonly id: string;
  /** Short human-readable explanation of the method (TR-6: explainable). */
  readonly description: string;
  /** Returns null if the model cannot be fitted to the given points. */
  predict(input: PredictorInput): PredictorOutput | null;
}

/** Ordinary least squares straight line through (time, value); results clamped at 0. */
export class LinearTrendPredictor implements Predictor {
  readonly id = 'linear-trend';
  readonly description = 'Straight trend line fitted to your past sessions (least squares).';

  predict(input: PredictorInput): PredictorOutput | null {
    const pts = input.points;
    const n = pts.length;
    if (n < 2) return null;
    const first = pts[0];
    if (!first) return null;
    const originT = first.t;
    // x in days since origin keeps numbers small and well conditioned.
    let sx = 0;
    let sy = 0;
    for (const p of pts) {
      sx += (p.t - originT) / DAY_MS;
      sy += p.value;
    }
    const mx = sx / n;
    const my = sy / n;
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (const p of pts) {
      const dx = (p.t - originT) / DAY_MS - mx;
      const dy = p.value - my;
      sxx += dx * dx;
      sxy += dx * dy;
      syy += dy * dy;
    }
    if (!(sxx > 0)) return null; // all points at the same time
    const slope = sxy / sxx;
    const intercept = my - slope * mx;
    const at = (t: EpochMs) => Math.max(0, intercept + slope * ((t - originT) / DAY_MS));
    const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
    return {
      projected: input.targetTimes.map((t) => ({ t, value: at(t) })),
      fitted: pts.map((p) => ({ t: p.t, value: at(p.t) })),
      slopePerDay: slope,
      intercept: Math.max(0, intercept),
      originT,
      metadata: { method: 'ols', n, r2 },
    };
  }
}

/** Minimum history before a prediction is shown (TR-7). Configurable per call. */
export const PREDICTION_MIN_SESSIONS = 4;
export const PREDICTION_MIN_SPAN_DAYS = 14;
/** Default projection horizon and step. */
export const PREDICTION_HORIZON_DAYS = 56; // 8 weeks
export const PREDICTION_STEP_DAYS = 7;

export const defaultPredictor: Predictor = new LinearTrendPredictor();

export interface PredictionOptions {
  predictor?: Predictor;
  minSessions?: number;
  minSpanDays?: number;
  horizonDays?: number;
  stepDays?: number;
}

export type PredictionUnavailableReason = 'not_enough_sessions' | 'not_enough_time_span' | 'model_failed';

export type PredictionResult =
  | {
      available: false;
      reason: PredictionUnavailableReason;
      /** Distinct sessions with data. */
      sessions: number;
      spanDays: number;
      minSessions: number;
      minSpanDays: number;
    }
  | {
      available: true;
      /** Always true: the UI must label the prediction as an estimate (FR-29). */
      isEstimate: true;
      predictorId: string;
      predictorDescription: string;
      /** Historical points used (one per session, ascending). */
      history: PredictionPoint[];
      /** Trend values at the historical points. */
      fitted: PredictionPoint[];
      /** Projected series starting at the last data point (k = 0) and stepping into the future. */
      series: PredictionPoint[];
      slopePerDay: number;
      /** Slope expressed per week, for display ("+1.2 kg / week"). */
      slopePerWeek: number;
      intercept: number;
      originT: EpochMs;
      metadata: Record<string, number | string>;
    };

/**
 * Normalises raw points: drops non-finite / non-positive values and keeps the
 * best value per distinct timestamp (session). O(n log n).
 */
function normalisePoints(points: readonly PredictionPoint[]): PredictionPoint[] {
  const best = new Map<EpochMs, number>();
  for (const p of points) {
    if (!Number.isFinite(p.t) || !Number.isFinite(p.value) || p.value <= 0) continue;
    const prev = best.get(p.t);
    if (prev === undefined || p.value > prev) best.set(p.t, p.value);
  }
  return [...best.entries()].map(([t, value]) => ({ t, value })).sort((a, b) => a.t - b.t);
}

/**
 * Predicts future progress from per-session points (FR-28/FR-29, TR-6/TR-7).
 * Unavailable unless there are ≥ minSessions distinct sessions spanning ≥ minSpanDays.
 */
export function predictProgress(points: readonly PredictionPoint[], opts: PredictionOptions = {}): PredictionResult {
  const predictor = opts.predictor ?? defaultPredictor;
  const minSessions = opts.minSessions ?? PREDICTION_MIN_SESSIONS;
  const minSpanDays = opts.minSpanDays ?? PREDICTION_MIN_SPAN_DAYS;
  const horizonDays = opts.horizonDays ?? PREDICTION_HORIZON_DAYS;
  const stepDays = opts.stepDays ?? PREDICTION_STEP_DAYS;

  const hist = normalisePoints(points);
  const firstT = hist[0]?.t;
  const lastT = hist[hist.length - 1]?.t;
  const spanDays = firstT !== undefined && lastT !== undefined ? (lastT - firstT) / DAY_MS : 0;
  const base = { sessions: hist.length, spanDays, minSessions, minSpanDays };
  if (hist.length < minSessions || hist.length < 2) return { available: false, reason: 'not_enough_sessions', ...base };
  if (spanDays < minSpanDays) return { available: false, reason: 'not_enough_time_span', ...base };

  const targetTimes: EpochMs[] = [];
  const step = Math.max(1, stepDays) * DAY_MS;
  const end = (lastT as number) + Math.max(0, horizonDays) * DAY_MS;
  for (let t = lastT as number; t <= end; t += step) targetTimes.push(t);

  const out = predictor.predict({ points: hist, targetTimes });
  if (!out) return { available: false, reason: 'model_failed', ...base };
  const clamp = (p: PredictionPoint): PredictionPoint => ({ t: p.t, value: Math.max(0, p.value) });
  return {
    available: true,
    isEstimate: true,
    predictorId: predictor.id,
    predictorDescription: predictor.description,
    history: hist,
    fitted: out.fitted.map(clamp),
    series: out.projected.map(clamp),
    slopePerDay: out.slopePerDay,
    slopePerWeek: out.slopePerDay * 7,
    intercept: out.intercept,
    originT: out.originT,
    metadata: out.metadata,
  };
}

export interface ExercisePrediction {
  exerciseId: string;
  /** Prediction of the best estimated 1RM per session. */
  e1rm: PredictionResult;
  /** Prediction of the top-set weight per session. */
  topSet: PredictionResult;
}

/** FR-28: predictions for both estimated 1RM and top-set weight of one exercise (all history). */
export function predictExerciseProgress(
  history: readonly FinishedWorkout[],
  exerciseId: string,
  opts: PredictionOptions = {},
): ExercisePrediction {
  const progress = exerciseProgressSeries(history, exerciseId);
  return {
    exerciseId,
    e1rm: predictProgress(
      progress.map((p) => ({ t: p.t, value: p.bestE1rmKg })),
      opts,
    ),
    topSet: predictProgress(
      progress.map((p) => ({ t: p.t, value: p.topSetWeightKg })),
      opts,
    ),
  };
}
