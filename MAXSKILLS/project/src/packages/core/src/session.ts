import { type Exercise, type LoggedSet, type SessionExercise, type WorkoutSession, type WorkoutTemplate, newId } from './models';
import { createTemplate } from './templates';
import { getPreviousPerformance } from './history';

export class SessionValidationError extends Error {
  constructor(public code: 'invalid-reps' | 'invalid-weight' | 'note-too-long' | 'not-active', message: string) { super(message); this.name = 'SessionValidationError'; }
}

type Clock = () => Date;
const defaultClock: Clock = () => new Date();
const MAX_NOTE = 500;
const touch = (s: WorkoutSession, patch: Partial<WorkoutSession>): WorkoutSession => ({ ...s, ...patch, updatedAt: new Date().toISOString() });

function checkSet(reps: number, weightKg: number): void {
  if (!Number.isInteger(reps) || reps < 0) throw new SessionValidationError('invalid-reps', 'Reps must be a non-negative integer');
  if (!Number.isFinite(weightKg) || weightKg < 0) throw new SessionValidationError('invalid-weight', 'Weight must be a non-negative number');
}

const mkSet = (reps: number, weightKg: number): LoggedSet => ({ id: newId(), reps, weightKg, completed: false });

function mkSessionExercise(
  exercise: Exercise, history: WorkoutSession[], plan?: { plannedSets?: number; targetReps?: number; targetWeightKg?: number },
): SessionExercise {
  const prev = getPreviousPerformance(history, exercise.id)?.sets ?? [];
  let sets: LoggedSet[];
  if (prev.length) {
    const count = plan?.plannedSets && plan.plannedSets > 0 ? plan.plannedSets : prev.length;
    sets = Array.from({ length: count }, (_, i) => { const p = prev[Math.min(i, prev.length - 1)]; return mkSet(p.reps, p.weightKg); });
  } else {
    const count = plan?.plannedSets && plan.plannedSets > 0 ? plan.plannedSets : 1;
    sets = Array.from({ length: count }, () => mkSet(plan?.targetReps ?? 0, plan?.targetWeightKg ?? 0));
  }
  return { id: newId(), exerciseId: exercise.id, exerciseName: exercise.name, sets };
}

export function startWorkout(opts: { template?: WorkoutTemplate; exercises: Exercise[]; history: WorkoutSession[]; now?: Clock }): WorkoutSession {
  const t = opts.template;
  const exercises: SessionExercise[] = [];
  for (const te of t?.exercises ?? []) {
    const ex = opts.exercises.find((e) => e.id === te.exerciseId);
    if (ex) exercises.push(mkSessionExercise(ex, opts.history, te));
  }
  const at = (opts.now ?? defaultClock)().toISOString();
  return { id: newId(), templateId: t?.id, startedAt: at, status: 'active', exercises, updatedAt: at };
}

const mapExercises = (s: WorkoutSession, f: (e: SessionExercise) => SessionExercise, id?: string): WorkoutSession =>
  touch(s, { exercises: s.exercises.map((e) => (id === undefined || e.id === id ? f(e) : e)) });

export const addSessionExercise = (s: WorkoutSession, exercise: Exercise, history: WorkoutSession[]): WorkoutSession =>
  touch(s, { exercises: [...s.exercises, mkSessionExercise(exercise, history)] });

export const removeSessionExercise = (s: WorkoutSession, id: string): WorkoutSession =>
  touch(s, { exercises: s.exercises.filter((e) => e.id !== id) });

/** Out-of-range or equal indices are a no-op (same object returned). */
export function moveSessionExercise(s: WorkoutSession, from: number, to: number): WorkoutSession {
  const n = s.exercises.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= n || to >= n || from === to) return s;
  const list = [...s.exercises];
  list.splice(to, 0, ...list.splice(from, 1));
  return touch(s, { exercises: list });
}

export function addSet(s: WorkoutSession, seId: string, set?: { reps: number; weightKg: number }): WorkoutSession {
  if (set) checkSet(set.reps, set.weightKg);
  return mapExercises(s, (e) => {
    const last = e.sets[e.sets.length - 1];
    const src = set ?? last ?? { reps: 0, weightKg: 0 };
    return { ...e, sets: [...e.sets, mkSet(src.reps, src.weightKg)] };
  }, seId);
}

export function updateSet(s: WorkoutSession, seId: string, setId: string, patch: Partial<Pick<LoggedSet, 'reps' | 'weightKg' | 'completed'>>): WorkoutSession {
  if (patch.reps !== undefined) checkSet(patch.reps, 0);
  if (patch.weightKg !== undefined) checkSet(0, patch.weightKg);
  return mapExercises(s, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === setId ? { ...x, ...patch } : x)) }), seId);
}

export const removeSet = (s: WorkoutSession, seId: string, setId: string): WorkoutSession =>
  mapExercises(s, (e) => ({ ...e, sets: e.sets.filter((x) => x.id !== setId) }), seId);

export const toggleSetCompleted = (s: WorkoutSession, seId: string, setId: string): WorkoutSession =>
  mapExercises(s, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === setId ? { ...x, completed: !x.completed } : x)) }), seId);

function cleanNote(note: string): string | undefined {
  const n = note.trim();
  if (n.length > MAX_NOTE) throw new SessionValidationError('note-too-long', `Note must be at most ${MAX_NOTE} characters`);
  return n || undefined;
}

export const setSessionNote = (s: WorkoutSession, note: string): WorkoutSession => touch(s, { note: cleanNote(note) });

export const setExerciseNote = (s: WorkoutSession, seId: string, note: string): WorkoutSession => {
  const n = cleanNote(note);
  return mapExercises(s, (e) => ({ ...e, note: n }), seId);
};

export function finishWorkout(s: WorkoutSession, now: Clock = defaultClock): WorkoutSession {
  if (s.status !== 'active') throw new SessionValidationError('not-active', 'Workout is not active');
  return touch(s, { status: 'finished', endedAt: now().toISOString() });
}

export const sessionDurationMs = (s: WorkoutSession, now: Clock = defaultClock): number =>
  (s.endedAt ? Date.parse(s.endedAt) : now().getTime()) - Date.parse(s.startedAt);

export const discardWorkout = (s: WorkoutSession): WorkoutSession => touch(s, { deleted: true });

export function sessionToTemplate(s: WorkoutSession, name: string): WorkoutTemplate {
  const t = createTemplate(name);
  return { ...t, exercises: s.exercises.map((e) => ({ exerciseId: e.exerciseId, plannedSets: e.sets.length })) };
}

/** Accepts "62.5" and "62,5"; null for empty, invalid or negative input. */
export function parseNumberInput(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
