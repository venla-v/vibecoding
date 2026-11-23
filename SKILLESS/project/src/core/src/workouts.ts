import { newId, nowIso, toMs, type OpContext, type TimeInput } from './context';
import { CoreValidationError } from './errors';
import type { SessionExercise, SetEntry, TemplateExercise, WorkoutSession, WorkoutTemplate } from './models';
import { DEFAULT_PLANNED_SETS } from './templates';
import { assertNonNegativeInt, assertNonNegativeNumber, cleanNote, moveItem, requireName } from './util';

/** Values used to pre-fill a set. */
export interface SetValues {
  reps: number;
  weightKg: number;
}

/**
 * Supplies pre-fill values for an exercise, typically the sets from the last time
 * the user did it (FR-19; implemented in the history module). Return undefined or [] if none.
 */
export type PrefillProvider = (exerciseId: string) => readonly SetValues[] | undefined;

function touch(s: WorkoutSession, ctx: OpContext | undefined, patch: Partial<WorkoutSession>): WorkoutSession {
  return { ...s, ...patch, updatedAt: nowIso(ctx) };
}

function exIndex(s: WorkoutSession, sessionExerciseId: string): number {
  const i = s.exercises.findIndex((e) => e.id === sessionExerciseId);
  if (i < 0) throw new CoreValidationError('NOT_FOUND', `Session exercise ${sessionExerciseId} not found`);
  return i;
}

function setIndex(e: SessionExercise, setId: string): number {
  const i = e.sets.findIndex((x) => x.id === setId);
  if (i < 0) throw new CoreValidationError('NOT_FOUND', `Set ${setId} not found`);
  return i;
}

function replaceExercise(
  s: WorkoutSession,
  sessionExerciseId: string,
  fn: (e: SessionExercise) => SessionExercise,
  ctx?: OpContext,
): WorkoutSession {
  const i = exIndex(s, sessionExerciseId);
  const exercises = s.exercises.slice();
  exercises[i] = fn(exercises[i]!);
  return touch(s, ctx, { exercises });
}

function validateValues(v: Partial<SetValues>): void {
  if (v.reps !== undefined) assertNonNegativeInt(v.reps, 'reps');
  if (v.weightKg !== undefined) assertNonNegativeNumber(v.weightKg, 'weightKg');
}

function makeSet(values: SetValues, ctx?: OpContext): SetEntry {
  validateValues(values);
  return { id: newId(ctx), reps: values.reps, weightKg: values.weightKg, completed: false };
}

/**
 * Build the initial sets for an exercise. Precedence per set: previous values
 * (prefill, FR-19) → template targets (FR-5) → 0. Count: plannedSets if given,
 * else number of previous sets, else `fallbackCount`.
 */
export function buildInitialSets(
  prefill: readonly SetValues[] | undefined,
  target: Pick<TemplateExercise, 'plannedSets' | 'targetReps' | 'targetWeightKg'> | undefined,
  ctx?: OpContext,
  fallbackCount = 1,
): SetEntry[] {
  const prev = prefill ?? [];
  const count = target?.plannedSets ?? (prev.length > 0 ? prev.length : fallbackCount);
  const sets: SetEntry[] = [];
  for (let i = 0; i < count; i++) {
    const p = prev[i] ?? prev[prev.length - 1];
    sets.push(
      makeSet(
        {
          reps: p?.reps ?? target?.targetReps ?? 0,
          weightKg: p?.weightKg ?? target?.targetWeightKg ?? 0,
        },
        ctx,
      ),
    );
  }
  return sets;
}

export interface StartOptions {
  prefill?: PrefillProvider;
  name?: string;
}

/** Start an empty workout (FR-7). startedAt is recorded automatically (FR-11). */
export function startEmptyWorkout(ctx?: OpContext, opts: { name?: string } = {}): WorkoutSession {
  const now = nowIso(ctx);
  const s: WorkoutSession = { id: newId(ctx), startedAt: now, exercises: [], updatedAt: now };
  const name = opts.name?.trim();
  if (name) s.name = name;
  return s;
}

/**
 * Start a workout from a template (FR-7). Exercises are copied, so later template
 * changes or deletion do not affect the session (TR-10).
 */
export function startWorkoutFromTemplate(
  template: WorkoutTemplate,
  ctx?: OpContext,
  opts: StartOptions = {},
): WorkoutSession {
  if (template.deleted) throw new CoreValidationError('DELETED', 'Template is deleted');
  const now = nowIso(ctx);
  return {
    id: newId(ctx),
    templateId: template.id,
    name: opts.name?.trim() || template.name,
    startedAt: now,
    updatedAt: now,
    exercises: template.exercises.map((te) => ({
      id: newId(ctx),
      exerciseId: te.exerciseId,
      sets: buildInitialSets(opts.prefill?.(te.exerciseId), te, ctx),
    })),
  };
}

/** Add an exercise to a running workout (FR-8), pre-filled from previous values if given (FR-19). */
export function addSessionExercise(
  s: WorkoutSession,
  exerciseId: string,
  ctx?: OpContext,
  opts: { prefill?: readonly SetValues[]; setCount?: number; index?: number } = {},
): WorkoutSession {
  const sets = buildInitialSets(
    opts.prefill,
    opts.setCount !== undefined ? { plannedSets: opts.setCount } : undefined,
    ctx,
  );
  const ex: SessionExercise = { id: newId(ctx), exerciseId, sets };
  const exercises = s.exercises.slice();
  const at = opts.index ?? exercises.length;
  if (!Number.isInteger(at) || at < 0 || at > exercises.length) {
    throw new CoreValidationError('INVALID_INDEX', `Invalid index ${at}`);
  }
  exercises.splice(at, 0, ex);
  return touch(s, ctx, { exercises });
}

/** Remove an exercise (and its sets) from a workout (FR-8). */
export function removeSessionExercise(s: WorkoutSession, sessionExerciseId: string, ctx?: OpContext): WorkoutSession {
  exIndex(s, sessionExerciseId);
  return touch(s, ctx, { exercises: s.exercises.filter((e) => e.id !== sessionExerciseId) });
}

/** Reorder exercises in a workout (FR-8). */
export function moveSessionExercise(s: WorkoutSession, from: number, to: number, ctx?: OpContext): WorkoutSession {
  return touch(s, ctx, { exercises: moveItem(s.exercises, from, to) });
}

/**
 * Add a set (FR-9). Without explicit values the new set copies the last set of
 * the exercise (fewest taps, NFR-1), or 0/0 if there is none.
 */
export function addSet(
  s: WorkoutSession,
  sessionExerciseId: string,
  values?: Partial<SetValues>,
  ctx?: OpContext,
): WorkoutSession {
  return replaceExercise(
    s,
    sessionExerciseId,
    (e) => {
      const last = e.sets[e.sets.length - 1];
      const set = makeSet(
        { reps: values?.reps ?? last?.reps ?? 0, weightKg: values?.weightKg ?? last?.weightKg ?? 0 },
        ctx,
      );
      return { ...e, sets: [...e.sets, set] };
    },
    ctx,
  );
}

/** Edit reps and/or weight of a set (FR-9). */
export function updateSet(
  s: WorkoutSession,
  sessionExerciseId: string,
  setId: string,
  values: Partial<SetValues>,
  ctx?: OpContext,
): WorkoutSession {
  validateValues(values);
  return replaceExercise(
    s,
    sessionExerciseId,
    (e) => {
      const i = setIndex(e, setId);
      const sets = e.sets.slice();
      const cur = sets[i]!;
      sets[i] = {
        ...cur,
        reps: values.reps ?? cur.reps,
        weightKg: values.weightKg ?? cur.weightKg,
      };
      return { ...e, sets };
    },
    ctx,
  );
}

/** Delete a set (FR-9). */
export function deleteSet(s: WorkoutSession, sessionExerciseId: string, setId: string, ctx?: OpContext): WorkoutSession {
  return replaceExercise(
    s,
    sessionExerciseId,
    (e) => {
      setIndex(e, setId);
      return { ...e, sets: e.sets.filter((x) => x.id !== setId) };
    },
    ctx,
  );
}

/** Mark a set completed or not (FR-10). Toggles when `completed` is omitted. */
export function setSetCompleted(
  s: WorkoutSession,
  sessionExerciseId: string,
  setId: string,
  completed?: boolean,
  ctx?: OpContext,
): WorkoutSession {
  const now = nowIso(ctx);
  return replaceExercise(
    s,
    sessionExerciseId,
    (e) => {
      const i = setIndex(e, setId);
      const sets = e.sets.slice();
      const cur = sets[i]!;
      const value = completed ?? !cur.completed;
      const next: SetEntry = { ...cur, completed: value };
      if (value) next.completedAt = cur.completed && cur.completedAt ? cur.completedAt : now;
      else delete next.completedAt;
      sets[i] = next;
      return { ...e, sets };
    },
    ctx,
  );
}

/** Convenience alias: toggle completion. */
export function toggleSetCompleted(
  s: WorkoutSession,
  sessionExerciseId: string,
  setId: string,
  ctx?: OpContext,
): WorkoutSession {
  return setSetCompleted(s, sessionExerciseId, setId, undefined, ctx);
}

/** Set or clear the workout note (FR-16). */
export function setWorkoutNotes(s: WorkoutSession, notes: string | undefined, ctx?: OpContext): WorkoutSession {
  const n = cleanNote(notes);
  const next = touch(s, ctx, {});
  if (n) next.notes = n;
  else delete next.notes;
  return next;
}

/** Set or clear an exercise note (FR-16). */
export function setExerciseNotes(
  s: WorkoutSession,
  sessionExerciseId: string,
  notes: string | undefined,
  ctx?: OpContext,
): WorkoutSession {
  const n = cleanNote(notes);
  return replaceExercise(
    s,
    sessionExerciseId,
    (e) => {
      const next = { ...e };
      if (n) next.notes = n;
      else delete next.notes;
      return next;
    },
    ctx,
  );
}

/** Rename a workout. */
export function renameWorkout(s: WorkoutSession, name: string, ctx?: OpContext): WorkoutSession {
  return touch(s, ctx, { name: requireName(name) });
}

export function isActive(s: WorkoutSession): boolean {
  return !s.endedAt && !s.deleted;
}

export interface FinishOptions {
  /** Drop sets that were not marked completed (default false: keep everything as logged). */
  dropIncompleteSets?: boolean;
  /** Drop exercises that end up with no sets (default false). */
  dropEmptyExercises?: boolean;
}

/**
 * Finish a workout (FR-12): records endedAt (FR-11). The caller then stores the
 * returned session in history. endedAt is never earlier than startedAt.
 */
export function finishWorkout(s: WorkoutSession, ctx?: OpContext, opts: FinishOptions = {}): WorkoutSession {
  if (s.deleted) throw new CoreValidationError('DELETED', 'Workout was discarded');
  if (s.endedAt) throw new CoreValidationError('ALREADY_FINISHED', 'Workout is already finished');
  const nowMs = Math.max(toMs(nowIso(ctx)), toMs(s.startedAt));
  let exercises = s.exercises;
  if (opts.dropIncompleteSets) exercises = exercises.map((e) => ({ ...e, sets: e.sets.filter((x) => x.completed) }));
  if (opts.dropEmptyExercises) exercises = exercises.filter((e) => e.sets.length > 0);
  return touch(s, ctx, { exercises, endedAt: new Date(nowMs).toISOString() });
}

/**
 * Discard a workout (FR-12). For a session that was never stored the caller can
 * simply drop it; this returns a tombstone so a persisted/synced copy is removed too.
 */
export function discardWorkout(s: WorkoutSession, ctx?: OpContext): WorkoutSession {
  return touch(s, ctx, { deleted: true });
}

/** Edit start/end time of a (finished) workout, e.g. from history (FR-21). */
export function setWorkoutTimes(
  s: WorkoutSession,
  times: { startedAt?: TimeInput; endedAt?: TimeInput | null },
  ctx?: OpContext,
): WorkoutSession {
  const startedAt = times.startedAt !== undefined ? new Date(toMs(times.startedAt)).toISOString() : s.startedAt;
  const next = touch(s, ctx, { startedAt });
  if (times.endedAt === null) delete next.endedAt;
  else if (times.endedAt !== undefined) next.endedAt = new Date(toMs(times.endedAt)).toISOString();
  if (next.endedAt && toMs(next.endedAt) < toMs(next.startedAt)) {
    throw new CoreValidationError('INVALID_VALUE', 'endedAt must not be before startedAt');
  }
  return next;
}

/**
 * Duration in milliseconds (FR-11). For an active workout, measured up to `now`
 * (defaults to the system clock).
 */
export function workoutDurationMs(s: WorkoutSession, now?: TimeInput): number {
  const end = s.endedAt ? toMs(s.endedAt) : toMs(now ?? Date.now());
  return Math.max(0, end - toMs(s.startedAt));
}

/** Format a duration: `45:07` under an hour, `1:05:07` otherwise. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

/**
 * Save a workout as a new template (FR-14). Intended for workouts started empty,
 * but works for any session. Planned sets = number of logged sets; targets are
 * not copied (history pre-fill covers that).
 */
export function saveWorkoutAsTemplate(s: WorkoutSession, name: string, ctx?: OpContext): WorkoutTemplate {
  const now = nowIso(ctx);
  return {
    id: newId(ctx),
    name: requireName(name),
    exercises: s.exercises.map((e) => ({
      id: newId(ctx),
      exerciseId: e.exerciseId,
      plannedSets: e.sets.length > 0 ? e.sets.length : DEFAULT_PLANNED_SETS,
    })),
    createdAt: now,
    updatedAt: now,
  };
}

/** Count of completed sets and total sets. */
export function setProgress(s: WorkoutSession): { completed: number; total: number } {
  let completed = 0;
  let total = 0;
  for (const e of s.exercises) {
    for (const x of e.sets) {
      total++;
      if (x.completed) completed++;
    }
  }
  return { completed, total };
}
