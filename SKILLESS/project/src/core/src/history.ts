import { toMs, type TimeInput } from './context';
import type { SetEntry, WorkoutSession } from './models';
import { DEFAULT_ONE_RM_FORMULA, type OneRmFormula } from './oneRm';
import type { PrefillProvider, SetValues } from './workouts';

/**
 * History (FR-17, FR-18, FR-19, FR-22).
 *
 * Only finished (`endedAt` set), non-deleted sessions count as history.
 *
 * "Performed" sets: if the session has at least one set marked completed, only
 * completed sets count (unticked sets were planned but not done). If the session
 * has no completed set at all (user never ticks, or imported data), every set with
 * reps > 0 counts. The rule is per session, not per exercise, so an exercise the
 * user skipped in a session where they ticked other sets is not counted with its
 * pre-filled values.
 */

/** Finished, non-deleted session. */
export function isFinishedSession(s: WorkoutSession): boolean {
  return !!s.endedAt && !s.deleted;
}

function newestFirst(a: WorkoutSession, b: WorkoutSession): number {
  const d = toMs(b.startedAt) - toMs(a.startedAt);
  return d !== 0 ? d : a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

/** Finished sessions, newest first (FR-17, FR-21). */
export function listHistory(sessions: readonly WorkoutSession[]): WorkoutSession[] {
  return sessions.filter(isFinishedSession).sort(newestFirst);
}

/** True if any set in the session is marked completed. */
export function sessionHasCompletedSets(s: WorkoutSession): boolean {
  for (const e of s.exercises) for (const x of e.sets) if (x.completed) return true;
  return false;
}

/** Sets that count as performed (see module doc). */
export function performedSets(sets: readonly SetEntry[], sessionHasCompleted: boolean): SetEntry[] {
  return sessionHasCompleted ? sets.filter((x) => x.completed) : sets.filter((x) => x.reps > 0);
}

/** Performed sets of one exercise in a session (all occurrences, in order). */
export function performedSetsForExercise(s: WorkoutSession, exerciseId: string, hasCompleted = sessionHasCompletedSets(s)): SetEntry[] {
  const out: SetEntry[] = [];
  for (const e of s.exercises) if (e.exerciseId === exerciseId) out.push(...performedSets(e.sets, hasCompleted));
  return out;
}

export interface SetSummary {
  /** Heaviest set with reps > 0 (ties: more reps). Undefined if no such set. */
  topSet?: { weightKg: number; reps: number };
  /** Best estimated 1RM over all sets (kg). */
  estimatedOneRmKg: number;
  /** Sum of reps * weight (kg). */
  volumeKg: number;
  totalReps: number;
  setCount: number;
}

/** Summarise a list of (performed) sets. */
export function summarizeSets(sets: readonly SetEntry[], formula: OneRmFormula = DEFAULT_ONE_RM_FORMULA): SetSummary {
  let top: { weightKg: number; reps: number } | undefined;
  let e1rm = 0;
  let volume = 0;
  let reps = 0;
  for (const x of sets) {
    reps += x.reps;
    volume += x.reps * x.weightKg;
    if (x.reps > 0) {
      if (!top || x.weightKg > top.weightKg || (x.weightKg === top.weightKg && x.reps > top.reps)) {
        top = { weightKg: x.weightKg, reps: x.reps };
      }
      const est = formula(x.weightKg, x.reps);
      if (est > e1rm) e1rm = est;
    }
  }
  const summary: SetSummary = { estimatedOneRmKg: e1rm, volumeKg: volume, totalReps: reps, setCount: sets.length };
  if (top) summary.topSet = top;
  return summary;
}

export interface LastPerformance {
  sessionId: string;
  /** startedAt of that session. */
  date: string;
  /** Performed sets, in order. */
  sets: SetEntry[];
  /** Exercise note from that session, if any. */
  notes?: string;
}

export interface LastPerformanceOptions {
  /** Ignore this session (typically the active one). */
  excludeSessionId?: string;
  /** Only consider sessions started strictly before this time. */
  before?: TimeInput;
}

/**
 * Index exerciseId → most recent performance, built in one pass over the sessions
 * (O(total sets)). Sessions where the exercise has no performed set are skipped,
 * so the previous real result is found.
 */
export function buildLastPerformanceIndex(
  sessions: readonly WorkoutSession[],
  opts: LastPerformanceOptions = {},
): Map<string, LastPerformance> {
  const beforeMs = opts.before !== undefined ? toMs(opts.before) : Infinity;
  const best = new Map<string, { ms: number; perf: LastPerformance }>();
  for (const s of sessions) {
    if (!isFinishedSession(s) || s.id === opts.excludeSessionId) continue;
    const ms = toMs(s.startedAt);
    if (!(ms < beforeMs)) continue;
    const hasCompleted = sessionHasCompletedSets(s);
    const perSession = new Map<string, LastPerformance>();
    for (const e of s.exercises) {
      const sets = performedSets(e.sets, hasCompleted);
      if (sets.length === 0) continue;
      const cur = perSession.get(e.exerciseId);
      if (cur) cur.sets.push(...sets);
      else {
        const perf: LastPerformance = { sessionId: s.id, date: s.startedAt, sets: sets.slice() };
        if (e.notes) perf.notes = e.notes;
        perSession.set(e.exerciseId, perf);
      }
    }
    for (const [exerciseId, perf] of perSession) {
      const prev = best.get(exerciseId);
      if (!prev || ms > prev.ms || (ms === prev.ms && s.id > prev.perf.sessionId)) best.set(exerciseId, { ms, perf });
    }
  }
  const out = new Map<string, LastPerformance>();
  for (const [k, v] of best) out.set(k, v.perf);
  return out;
}

/** Sets from the most recent finished session containing the exercise (FR-18). */
export function getLastPerformance(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
  opts: LastPerformanceOptions = {},
): LastPerformance | undefined {
  const only = sessions.filter((s) => s.exercises.some((e) => e.exerciseId === exerciseId));
  return buildLastPerformanceIndex(only, opts).get(exerciseId);
}

function toValues(sets: readonly SetEntry[]): SetValues[] {
  return sets.map((x) => ({ reps: x.reps, weightKg: x.weightKg }));
}

/** Pre-fill values for one exercise (for `addSessionExercise(..., { prefill })`, FR-19). */
export function prefillFor(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
  opts: LastPerformanceOptions = {},
): SetValues[] | undefined {
  const last = getLastPerformance(sessions, exerciseId, opts);
  return last ? toValues(last.sets) : undefined;
}

/**
 * Pre-fill provider for `startWorkoutFromTemplate(t, ctx, { prefill })` (FR-19).
 * The index is built once; each lookup is O(1).
 */
export function createPrefillProvider(
  sessions: readonly WorkoutSession[],
  opts: LastPerformanceOptions = {},
): PrefillProvider {
  const index = buildLastPerformanceIndex(sessions, opts);
  return (exerciseId) => {
    const last = index.get(exerciseId);
    return last ? toValues(last.sets) : undefined;
  };
}

export interface ExerciseHistoryEntry extends SetSummary {
  sessionId: string;
  sessionName?: string;
  templateId?: string;
  /** startedAt of the session. */
  date: string;
  endedAt?: string;
  /** Performed sets, in order. */
  sets: SetEntry[];
  /** Exercise notes of that session (joined if the exercise appears twice). */
  notes?: string;
}

/** Full history of a single exercise, newest first (FR-22). */
export function getExerciseHistory(
  sessions: readonly WorkoutSession[],
  exerciseId: string,
  formula: OneRmFormula = DEFAULT_ONE_RM_FORMULA,
): ExerciseHistoryEntry[] {
  const out: ExerciseHistoryEntry[] = [];
  for (const s of listHistory(sessions)) {
    const occurrences = s.exercises.filter((e) => e.exerciseId === exerciseId);
    if (occurrences.length === 0) continue;
    const hasCompleted = sessionHasCompletedSets(s);
    const sets: SetEntry[] = [];
    for (const e of occurrences) sets.push(...performedSets(e.sets, hasCompleted));
    if (sets.length === 0) continue;
    const entry: ExerciseHistoryEntry = { sessionId: s.id, date: s.startedAt, sets, ...summarizeSets(sets, formula) };
    if (s.name) entry.sessionName = s.name;
    if (s.templateId) entry.templateId = s.templateId;
    if (s.endedAt) entry.endedAt = s.endedAt;
    const notes = occurrences.map((e) => e.notes).filter((n): n is string => !!n);
    if (notes.length) entry.notes = notes.join('\n');
    out.push(entry);
  }
  return out;
}
