import { toMs } from './context';
import type { SetEntry, WorkoutSession } from './models';
import { isFinishedSession, performedSets, sessionHasCompletedSets } from './history';
import { DEFAULT_ONE_RM_FORMULA, type OneRmFormula } from './oneRm';

/**
 * Personal record (PR) detection (FR-20).
 *
 * A set is a PR when it strictly beats the best of all *earlier* finished sessions
 * (started before the evaluated session) plus the sets already evaluated earlier in
 * the same session. So two identical record sets in one workout give one PR, and
 * editing an old workout compares it only with what came before it.
 * The first time an exercise is done nothing is flagged (there is no previous best).
 */

export type PrKind =
  /** Heaviest weight ever lifted for the exercise (reps > 0). */
  | 'heaviestWeight'
  /** More reps than ever before at this exact weight. */
  | 'mostRepsAtWeight'
  /** Most reps in a single set at any weight. */
  | 'mostReps'
  /** Best estimated 1RM. */
  | 'bestEstimatedOneRm'
  /** Best single-set volume (reps * weight). */
  | 'bestSetVolume';

export interface PersonalBests {
  heaviestWeightKg: number;
  mostReps: number;
  bestEstimatedOneRmKg: number;
  bestSetVolumeKg: number;
  /** Best total volume of the exercise in one session. */
  bestSessionVolumeKg: number;
  /** Weight key (grams, rounded) → most reps at that weight. */
  repsByWeight: Map<number, number>;
  /** Number of sets that contributed. */
  setCount: number;
}

/** Weight map key: grams, so 100 and 100.0000001 match. */
export function weightKey(weightKg: number): number {
  return Math.round(weightKg * 1000);
}

function emptyBests(): PersonalBests {
  return {
    heaviestWeightKg: 0,
    mostReps: 0,
    bestEstimatedOneRmKg: 0,
    bestSetVolumeKg: 0,
    bestSessionVolumeKg: 0,
    repsByWeight: new Map(),
    setCount: 0,
  };
}

function addSet(b: PersonalBests, x: SetEntry, formula: OneRmFormula): void {
  if (x.reps <= 0) return;
  b.setCount++;
  if (x.weightKg > b.heaviestWeightKg) b.heaviestWeightKg = x.weightKg;
  if (x.reps > b.mostReps) b.mostReps = x.reps;
  const e = formula(x.weightKg, x.reps);
  if (e > b.bestEstimatedOneRmKg) b.bestEstimatedOneRmKg = e;
  const v = x.reps * x.weightKg;
  if (v > b.bestSetVolumeKg) b.bestSetVolumeKg = v;
  const k = weightKey(x.weightKg);
  if ((b.repsByWeight.get(k) ?? 0) < x.reps) b.repsByWeight.set(k, x.reps);
}

export interface BestsOptions {
  /** Ignore this session. */
  excludeSessionId?: string;
  /** Only sessions started strictly before this time (ms or ISO). */
  before?: string | number;
  formula?: OneRmFormula;
}

/** Personal bests for every exercise, in one pass over the history. */
export function buildPersonalBestsIndex(
  sessions: readonly WorkoutSession[],
  opts: BestsOptions = {},
): Map<string, PersonalBests> {
  const formula = opts.formula ?? DEFAULT_ONE_RM_FORMULA;
  const beforeMs = opts.before !== undefined ? toMs(opts.before) : Infinity;
  const index = new Map<string, PersonalBests>();
  for (const s of sessions) {
    if (!isFinishedSession(s) || s.id === opts.excludeSessionId || !(toMs(s.startedAt) < beforeMs)) continue;
    const hasCompleted = sessionHasCompletedSets(s);
    const sessionVolume = new Map<string, number>();
    for (const e of s.exercises) {
      const sets = performedSets(e.sets, hasCompleted);
      if (sets.length === 0) continue;
      let b = index.get(e.exerciseId);
      if (!b) index.set(e.exerciseId, (b = emptyBests()));
      for (const x of sets) addSet(b, x, formula);
      sessionVolume.set(e.exerciseId, (sessionVolume.get(e.exerciseId) ?? 0) + sets.reduce((a, x) => a + x.reps * x.weightKg, 0));
    }
    for (const [id, v] of sessionVolume) {
      const b = index.get(id)!;
      if (v > b.bestSessionVolumeKg) b.bestSessionVolumeKg = v;
    }
  }
  return index;
}

/** Personal bests for one exercise (undefined if never performed). */
export function getPersonalBests(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
  opts: BestsOptions = {},
): PersonalBests | undefined {
  return buildPersonalBestsIndex(
    sessions.filter((s) => s.exercises.some((e) => e.exerciseId === exerciseId)),
    opts,
  ).get(exerciseId);
}

/** Which records a single set beats, compared with `bests` (empty if no previous data). */
export function detectSetPrs(
  bests: PersonalBests | undefined,
  set: Pick<SetEntry, 'reps' | 'weightKg'>,
  formula: OneRmFormula = DEFAULT_ONE_RM_FORMULA,
): PrKind[] {
  if (!bests || bests.setCount === 0 || set.reps <= 0) return [];
  const kinds: PrKind[] = [];
  if (set.weightKg > bests.heaviestWeightKg) kinds.push('heaviestWeight');
  const prevAtWeight = bests.repsByWeight.get(weightKey(set.weightKg));
  if (prevAtWeight !== undefined && set.reps > prevAtWeight) kinds.push('mostRepsAtWeight');
  if (set.reps > bests.mostReps) kinds.push('mostReps');
  if (formula(set.weightKg, set.reps) > bests.bestEstimatedOneRmKg) kinds.push('bestEstimatedOneRm');
  if (set.reps * set.weightKg > bests.bestSetVolumeKg) kinds.push('bestSetVolume');
  return kinds;
}

export interface SetPr {
  sessionExerciseId: string;
  exerciseId: string;
  setId: string;
  kinds: PrKind[];
}

export interface SessionPrs {
  /** Sets that beat at least one record. */
  sets: SetPr[];
  /** Exercises whose total session volume beats the previous best session. */
  sessionVolume: Array<{ exerciseId: string; volumeKg: number; previousBestKg: number }>;
  /** Fast lookup: setId → kinds. */
  bySetId: Map<string, PrKind[]>;
}

export interface SessionPrOptions {
  formula?: OneRmFormula;
  /**
   * Evaluate only completed sets. Default: true for an active session (sets
   * become records when ticked), the "performed" rule for finished sessions.
   */
  onlyCompleted?: boolean;
}

/**
 * Detect PRs in a session (active or finished) against all finished sessions
 * that started before it.
 */
export function detectSessionPrs(
  history: readonly WorkoutSession[],
  session: WorkoutSession,
  opts: SessionPrOptions = {},
): SessionPrs {
  const formula = opts.formula ?? DEFAULT_ONE_RM_FORMULA;
  const index = buildPersonalBestsIndex(history, { excludeSessionId: session.id, before: session.startedAt, formula });
  const onlyCompleted = opts.onlyCompleted ?? !session.endedAt;
  const hasCompleted = onlyCompleted || sessionHasCompletedSets(session);
  const result: SessionPrs = { sets: [], sessionVolume: [], bySetId: new Map() };
  const volume = new Map<string, number>();
  const running = new Map<string, PersonalBests>();
  for (const e of session.exercises) {
    const prev = index.get(e.exerciseId);
    let b = running.get(e.exerciseId);
    if (!b) {
      b = prev ? { ...prev, repsByWeight: new Map(prev.repsByWeight) } : emptyBests();
      running.set(e.exerciseId, b);
    }
    for (const x of performedSets(e.sets, hasCompleted)) {
      // Only previous sessions establish a baseline: the first time an exercise is done nothing is a PR.
      const kinds = prev ? detectSetPrs(b, x, formula) : [];
      if (kinds.length) {
        result.sets.push({ sessionExerciseId: e.id, exerciseId: e.exerciseId, setId: x.id, kinds });
        result.bySetId.set(x.id, kinds);
      }
      addSet(b, x, formula);
      volume.set(e.exerciseId, (volume.get(e.exerciseId) ?? 0) + x.reps * x.weightKg);
    }
  }
  for (const [exerciseId, v] of volume) {
    const prev = index.get(exerciseId);
    if (prev && v > prev.bestSessionVolumeKg) {
      result.sessionVolume.push({ exerciseId, volumeKg: v, previousBestKg: prev.bestSessionVolumeKg });
    }
  }
  return result;
}
