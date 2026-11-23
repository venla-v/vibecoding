import type { Equipment, Exercise, MuscleGroup } from './types';

/**
 * Built-in exercise library (FR-1): 2–5 popular exercises per muscle group,
 * name + muscle group + equipment only (no instructions/images).
 *
 * To update the library, edit BUILT_IN_EXERCISE_DEFS. IDs are derived
 * deterministically from the slug ('builtin-<slug>') so they stay stable across
 * devices and app versions; never change an existing slug (it would orphan history).
 * Bump LIBRARY_VERSION when entries change so the app can re-seed.
 */
export const LIBRARY_VERSION = 1;

export interface ExerciseDef {
  slug: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
}

export const BUILT_IN_EXERCISE_DEFS: readonly ExerciseDef[] = [
  // chest
  { slug: 'bench-press', name: 'Bench Press', muscleGroup: 'chest', equipment: 'barbell' },
  { slug: 'incline-dumbbell-press', name: 'Incline Dumbbell Press', muscleGroup: 'chest', equipment: 'dumbbell' },
  { slug: 'dumbbell-fly', name: 'Dumbbell Fly', muscleGroup: 'chest', equipment: 'dumbbell' },
  { slug: 'push-up', name: 'Push-Up', muscleGroup: 'chest', equipment: 'bodyweight' },
  // back
  { slug: 'deadlift', name: 'Deadlift', muscleGroup: 'back', equipment: 'barbell' },
  { slug: 'pull-up', name: 'Pull-Up', muscleGroup: 'back', equipment: 'bodyweight' },
  { slug: 'barbell-row', name: 'Barbell Row', muscleGroup: 'back', equipment: 'barbell' },
  { slug: 'lat-pulldown', name: 'Lat Pulldown', muscleGroup: 'back', equipment: 'cable' },
  { slug: 'seated-cable-row', name: 'Seated Cable Row', muscleGroup: 'back', equipment: 'cable' },
  // shoulders
  { slug: 'overhead-press', name: 'Overhead Press', muscleGroup: 'shoulders', equipment: 'barbell' },
  { slug: 'dumbbell-shoulder-press', name: 'Dumbbell Shoulder Press', muscleGroup: 'shoulders', equipment: 'dumbbell' },
  { slug: 'lateral-raise', name: 'Lateral Raise', muscleGroup: 'shoulders', equipment: 'dumbbell' },
  { slug: 'face-pull', name: 'Face Pull', muscleGroup: 'shoulders', equipment: 'cable' },
  // biceps
  { slug: 'barbell-curl', name: 'Barbell Curl', muscleGroup: 'biceps', equipment: 'barbell' },
  { slug: 'dumbbell-curl', name: 'Dumbbell Curl', muscleGroup: 'biceps', equipment: 'dumbbell' },
  { slug: 'hammer-curl', name: 'Hammer Curl', muscleGroup: 'biceps', equipment: 'dumbbell' },
  // triceps
  { slug: 'triceps-pushdown', name: 'Triceps Pushdown', muscleGroup: 'triceps', equipment: 'cable' },
  { slug: 'skull-crusher', name: 'Skull Crusher', muscleGroup: 'triceps', equipment: 'barbell' },
  { slug: 'dip', name: 'Dip', muscleGroup: 'triceps', equipment: 'bodyweight' },
  { slug: 'overhead-triceps-extension', name: 'Overhead Triceps Extension', muscleGroup: 'triceps', equipment: 'dumbbell' },
  // quads
  { slug: 'back-squat', name: 'Back Squat', muscleGroup: 'quads', equipment: 'barbell' },
  { slug: 'leg-press', name: 'Leg Press', muscleGroup: 'quads', equipment: 'machine' },
  { slug: 'leg-extension', name: 'Leg Extension', muscleGroup: 'quads', equipment: 'machine' },
  { slug: 'bulgarian-split-squat', name: 'Bulgarian Split Squat', muscleGroup: 'quads', equipment: 'dumbbell' },
  // hamstrings & glutes
  { slug: 'romanian-deadlift', name: 'Romanian Deadlift', muscleGroup: 'hamstrings_glutes', equipment: 'barbell' },
  { slug: 'hip-thrust', name: 'Hip Thrust', muscleGroup: 'hamstrings_glutes', equipment: 'barbell' },
  { slug: 'lying-leg-curl', name: 'Lying Leg Curl', muscleGroup: 'hamstrings_glutes', equipment: 'machine' },
  // calves
  { slug: 'standing-calf-raise', name: 'Standing Calf Raise', muscleGroup: 'calves', equipment: 'machine' },
  { slug: 'seated-calf-raise', name: 'Seated Calf Raise', muscleGroup: 'calves', equipment: 'machine' },
  // core
  { slug: 'plank', name: 'Plank', muscleGroup: 'core', equipment: 'bodyweight' },
  { slug: 'hanging-leg-raise', name: 'Hanging Leg Raise', muscleGroup: 'core', equipment: 'bodyweight' },
  { slug: 'cable-crunch', name: 'Cable Crunch', muscleGroup: 'core', equipment: 'cable' },
  { slug: 'ab-wheel-rollout', name: 'Ab Wheel Rollout', muscleGroup: 'core', equipment: 'other' },
];

export const BUILT_IN_ID_PREFIX = 'builtin-';

export function builtInId(slug: string): string {
  return `${BUILT_IN_ID_PREFIX}${slug}`;
}

export function isBuiltInId(id: string): boolean {
  return id.startsWith(BUILT_IN_ID_PREFIX);
}

/** Built-in exercises as full entities. Timestamps are 0 (fixed, identical on all devices). */
export const BUILT_IN_EXERCISES: readonly Exercise[] = BUILT_IN_EXERCISE_DEFS.map((d) => ({
  id: builtInId(d.slug),
  name: d.name,
  muscleGroup: d.muscleGroup,
  equipment: d.equipment,
  isBuiltIn: true,
  createdAt: 0,
  updatedAt: 0,
  deletedAt: null,
}));

/**
 * Case-insensitive substring search by name, optionally filtered by muscle group.
 * Tombstoned (deleted) exercises are excluded. Results are sorted by name.
 * An empty/whitespace query matches everything.
 */
export function searchExercises<T extends Pick<Exercise, 'name' | 'muscleGroup' | 'deletedAt'>>(
  list: readonly T[],
  query: string,
  muscleGroup?: MuscleGroup | null,
): T[] {
  const q = query.trim().toLocaleLowerCase();
  return list
    .filter((e) => e.deletedAt === null)
    .filter((e) => !muscleGroup || e.muscleGroup === muscleGroup)
    .filter((e) => q === '' || e.name.toLocaleLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
}
