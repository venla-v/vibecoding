import type { Equipment, Exercise, MuscleGroup } from '../domain';
import { db } from './db';

const e = (slug: string, name: string, muscleGroup: MuscleGroup, equipment: Equipment) => ({
  id: `builtin-${slug}`,
  name,
  muscleGroup,
  equipment,
  custom: false as const,
});

/** Built-in library (FR-1, NFR-33). Add entries freely; ensureSeeded inserts missing ids only. */
export const BUILTIN_EXERCISES = [
  e('bench-press', 'Bench Press', 'chest', 'barbell'),
  e('incline-dumbbell-press', 'Incline Dumbbell Press', 'chest', 'dumbbell'),
  e('dumbbell-fly', 'Dumbbell Fly', 'chest', 'dumbbell'),
  e('push-up', 'Push-up', 'chest', 'bodyweight'),
  e('deadlift', 'Deadlift', 'back', 'barbell'),
  e('pull-up', 'Pull-up', 'back', 'bodyweight'),
  e('barbell-row', 'Barbell Row', 'back', 'barbell'),
  e('lat-pulldown', 'Lat Pulldown', 'back', 'cable'),
  e('seated-cable-row', 'Seated Cable Row', 'back', 'cable'),
  e('overhead-press', 'Overhead Press', 'shoulders', 'barbell'),
  e('dumbbell-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', 'dumbbell'),
  e('lateral-raise', 'Lateral Raise', 'shoulders', 'dumbbell'),
  e('face-pull', 'Face Pull', 'shoulders', 'cable'),
  e('barbell-curl', 'Barbell Curl', 'biceps', 'barbell'),
  e('dumbbell-curl', 'Dumbbell Curl', 'biceps', 'dumbbell'),
  e('hammer-curl', 'Hammer Curl', 'biceps', 'dumbbell'),
  e('triceps-pushdown', 'Triceps Pushdown', 'triceps', 'cable'),
  e('skull-crusher', 'Skull Crusher', 'triceps', 'barbell'),
  e('dips', 'Dips', 'triceps', 'bodyweight'),
  e('overhead-triceps-extension', 'Overhead Triceps Extension', 'triceps', 'dumbbell'),
  e('squat', 'Squat', 'legs', 'barbell'),
  e('leg-press', 'Leg Press', 'legs', 'machine'),
  e('romanian-deadlift', 'Romanian Deadlift', 'legs', 'barbell'),
  e('leg-curl', 'Leg Curl', 'legs', 'machine'),
  e('leg-extension', 'Leg Extension', 'legs', 'machine'),
  e('hip-thrust', 'Hip Thrust', 'glutes', 'barbell'),
  e('bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'),
  e('glute-bridge', 'Glute Bridge', 'glutes', 'bodyweight'),
  e('plank', 'Plank', 'core', 'bodyweight'),
  e('hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'),
  e('cable-crunch', 'Cable Crunch', 'core', 'cable'),
];

/**
 * Insert built-ins whose ids are missing. Idempotent. Built-ins are not added to the
 * sync outbox: every device seeds them itself.
 */
export async function ensureSeeded(): Promise<void> {
  await db.transaction('rw', db.exercises, async () => {
    const existing = new Set(await db.exercises.bulkGet(BUILTIN_EXERCISES.map((x) => x.id)).then((r) => r.map((x) => x?.id)));
    const updatedAt = new Date(0).toISOString();
    const missing: Exercise[] = BUILTIN_EXERCISES.filter((x) => !existing.has(x.id)).map((x) => ({ ...x, updatedAt }));
    if (missing.length) await db.exercises.bulkAdd(missing);
  });
}
