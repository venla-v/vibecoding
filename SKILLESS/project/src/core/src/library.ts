import { nowIso, newId, type OpContext } from './context';
import { CoreValidationError } from './errors';
import type { Equipment, Exercise, MuscleGroup } from './models';
import { normalizeName, requireName } from './util';

/** All muscle groups in display order, with English labels (UI may localise by id). */
export const MUSCLE_GROUPS: ReadonlyArray<{ id: MuscleGroup; label: string }> = [
  { id: 'chest', label: 'Chest' },
  { id: 'back', label: 'Back' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'biceps', label: 'Biceps' },
  { id: 'triceps', label: 'Triceps' },
  { id: 'quads', label: 'Quads' },
  { id: 'hamstrings', label: 'Hamstrings' },
  { id: 'glutes', label: 'Glutes' },
  { id: 'calves', label: 'Calves' },
  { id: 'core', label: 'Core' },
];

export function isMuscleGroup(value: unknown): value is MuscleGroup {
  return MUSCLE_GROUPS.some((g) => g.id === value);
}

/** Fixed timestamp for built-in records so they never "win" a sync over user data. */
export const BUILT_IN_UPDATED_AT = '1970-01-01T00:00:00.000Z';

type BuiltInDef = [id: string, name: string, muscleGroup: MuscleGroup, equipment: Equipment];

// Data-only table: edit here to update the library (NFR-33). Ids are stable and must never change.
const BUILT_IN_DEFS: BuiltInDef[] = [
  ['bi-bench-press', 'Bench Press', 'chest', 'barbell'],
  ['bi-incline-bench-press', 'Incline Bench Press', 'chest', 'barbell'],
  ['bi-dumbbell-bench-press', 'Dumbbell Bench Press', 'chest', 'dumbbell'],
  ['bi-push-up', 'Push-Up', 'chest', 'bodyweight'],
  ['bi-cable-fly', 'Cable Fly', 'chest', 'cable'],

  ['bi-deadlift', 'Deadlift', 'back', 'barbell'],
  ['bi-pull-up', 'Pull-Up', 'back', 'bodyweight'],
  ['bi-barbell-row', 'Barbell Row', 'back', 'barbell'],
  ['bi-lat-pulldown', 'Lat Pulldown', 'back', 'cable'],
  ['bi-seated-cable-row', 'Seated Cable Row', 'back', 'cable'],

  ['bi-overhead-press', 'Overhead Press', 'shoulders', 'barbell'],
  ['bi-dumbbell-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', 'dumbbell'],
  ['bi-lateral-raise', 'Lateral Raise', 'shoulders', 'dumbbell'],
  ['bi-face-pull', 'Face Pull', 'shoulders', 'cable'],

  ['bi-barbell-curl', 'Barbell Curl', 'biceps', 'barbell'],
  ['bi-dumbbell-curl', 'Dumbbell Curl', 'biceps', 'dumbbell'],
  ['bi-hammer-curl', 'Hammer Curl', 'biceps', 'dumbbell'],

  ['bi-triceps-pushdown', 'Triceps Pushdown', 'triceps', 'cable'],
  ['bi-skull-crusher', 'Skull Crusher', 'triceps', 'barbell'],
  ['bi-dips', 'Dips', 'triceps', 'bodyweight'],
  ['bi-overhead-triceps-extension', 'Overhead Triceps Extension', 'triceps', 'dumbbell'],

  ['bi-squat', 'Squat', 'quads', 'barbell'],
  ['bi-leg-press', 'Leg Press', 'quads', 'machine'],
  ['bi-leg-extension', 'Leg Extension', 'quads', 'machine'],
  ['bi-lunge', 'Lunge', 'quads', 'dumbbell'],

  ['bi-romanian-deadlift', 'Romanian Deadlift', 'hamstrings', 'barbell'],
  ['bi-lying-leg-curl', 'Lying Leg Curl', 'hamstrings', 'machine'],
  ['bi-seated-leg-curl', 'Seated Leg Curl', 'hamstrings', 'machine'],

  ['bi-hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['bi-bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],
  ['bi-glute-bridge', 'Glute Bridge', 'glutes', 'bodyweight'],

  ['bi-standing-calf-raise', 'Standing Calf Raise', 'calves', 'machine'],
  ['bi-seated-calf-raise', 'Seated Calf Raise', 'calves', 'machine'],

  ['bi-plank', 'Plank', 'core', 'bodyweight'],
  ['bi-hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'],
  ['bi-cable-crunch', 'Cable Crunch', 'core', 'cable'],
  ['bi-crunch', 'Crunch', 'core', 'bodyweight'],
];

/** The built-in exercise library (FR-1): 2–5 popular exercises per muscle group, names only. */
export const BUILT_IN_EXERCISES: ReadonlyArray<Readonly<Exercise>> = Object.freeze(
  BUILT_IN_DEFS.map(([id, name, muscleGroup, equipment]) =>
    Object.freeze({ id, name, muscleGroup, equipment, builtIn: true, updatedAt: BUILT_IN_UPDATED_AT }),
  ),
);

/** Built-in exercises plus custom ones (custom records with a built-in id are ignored). */
export function getAllExercises(custom: readonly Exercise[] = []): Exercise[] {
  const builtInIds = new Set(BUILT_IN_EXERCISES.map((e) => e.id));
  return [...BUILT_IN_EXERCISES, ...custom.filter((e) => !builtInIds.has(e.id))];
}

export function findExercise(exercises: readonly Exercise[], id: string): Exercise | undefined {
  return exercises.find((e) => e.id === id);
}

export interface ExerciseQuery {
  /** Case-insensitive substring of the name. Empty/whitespace = no name filter. */
  query?: string;
  /** Restrict to one muscle group. */
  muscleGroup?: MuscleGroup;
  /** Include tombstoned exercises (default false). */
  includeDeleted?: boolean;
}

/** Search by name and/or filter by muscle group (FR-1). Results sorted by name. */
export function searchExercises(exercises: readonly Exercise[], q: ExerciseQuery = {}): Exercise[] {
  const needle = normalizeName(q.query ?? '').toLowerCase();
  return exercises
    .filter((e) => q.includeDeleted || !e.deleted)
    .filter((e) => !q.muscleGroup || e.muscleGroup === q.muscleGroup)
    .filter((e) => !needle || e.name.toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/** Group (non-deleted) exercises by muscle group, in MUSCLE_GROUPS order. */
export function groupByMuscle(exercises: readonly Exercise[]): Array<{ muscleGroup: MuscleGroup; exercises: Exercise[] }> {
  return MUSCLE_GROUPS.map((g) => ({
    muscleGroup: g.id,
    exercises: searchExercises(exercises, { muscleGroup: g.id }),
  })).filter((g) => g.exercises.length > 0);
}

function assertUniqueName(all: readonly Exercise[], name: string, exceptId?: string): void {
  const lower = name.toLowerCase();
  if (all.some((e) => !e.deleted && e.id !== exceptId && e.name.toLowerCase() === lower)) {
    throw new CoreValidationError('DUPLICATE_NAME', `An exercise named "${name}" already exists`);
  }
}

export interface CustomExerciseInput {
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: Equipment;
}

/**
 * Create a custom exercise (FR-2). `existing` should contain all exercises
 * (built-in + custom) so duplicate names are detected case-insensitively.
 */
export function createCustomExercise(
  existing: readonly Exercise[],
  input: CustomExerciseInput,
  ctx?: OpContext,
): Exercise {
  const name = requireName(input.name);
  if (!isMuscleGroup(input.muscleGroup)) {
    throw new CoreValidationError('INVALID_MUSCLE_GROUP', `Unknown muscle group ${String(input.muscleGroup)}`);
  }
  assertUniqueName(existing, name);
  const ex: Exercise = {
    id: newId(ctx),
    name,
    muscleGroup: input.muscleGroup,
    builtIn: false,
    updatedAt: nowIso(ctx),
  };
  if (input.equipment) ex.equipment = input.equipment;
  return ex;
}

/** Update name/muscle group/equipment of a custom exercise. Built-in exercises are read-only. */
export function updateCustomExercise(
  existing: readonly Exercise[],
  exercise: Exercise,
  changes: Partial<CustomExerciseInput>,
  ctx?: OpContext,
): Exercise {
  if (exercise.builtIn) throw new CoreValidationError('BUILT_IN_READONLY', 'Built-in exercises cannot be changed');
  const next: Exercise = { ...exercise, updatedAt: nowIso(ctx) };
  if (changes.name !== undefined) {
    next.name = requireName(changes.name);
    assertUniqueName(existing, next.name, exercise.id);
  }
  if (changes.muscleGroup !== undefined) {
    if (!isMuscleGroup(changes.muscleGroup)) {
      throw new CoreValidationError('INVALID_MUSCLE_GROUP', `Unknown muscle group ${String(changes.muscleGroup)}`);
    }
    next.muscleGroup = changes.muscleGroup;
  }
  if (changes.equipment !== undefined) next.equipment = changes.equipment;
  return next;
}

/** Tombstone a custom exercise. Past sessions keep referencing it by id, so history is unaffected. */
export function deleteCustomExercise(exercise: Exercise, ctx?: OpContext): Exercise {
  if (exercise.builtIn) throw new CoreValidationError('BUILT_IN_READONLY', 'Built-in exercises cannot be deleted');
  return { ...exercise, deleted: true, updatedAt: nowIso(ctx) };
}
