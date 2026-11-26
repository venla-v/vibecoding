import type { Exercise, MuscleGroup } from './models';

// Edit this table to update the library (NFR-33): [slug, name, group, equipment]
const DATA: [string, string, MuscleGroup, string][] = [
  ['bench-press', 'Bench Press', 'chest', 'barbell'],
  ['incline-dumbbell-press', 'Incline Dumbbell Press', 'chest', 'dumbbell'],
  ['chest-fly', 'Chest Fly', 'chest', 'cable'],
  ['push-up', 'Push-Up', 'chest', 'bodyweight'],
  ['deadlift', 'Deadlift', 'back', 'barbell'],
  ['pull-up', 'Pull-Up', 'back', 'bodyweight'],
  ['barbell-row', 'Barbell Row', 'back', 'barbell'],
  ['lat-pulldown', 'Lat Pulldown', 'back', 'machine'],
  ['overhead-press', 'Overhead Press', 'shoulders', 'barbell'],
  ['lateral-raise', 'Lateral Raise', 'shoulders', 'dumbbell'],
  ['face-pull', 'Face Pull', 'shoulders', 'cable'],
  ['barbell-curl', 'Barbell Curl', 'biceps', 'barbell'],
  ['hammer-curl', 'Hammer Curl', 'biceps', 'dumbbell'],
  ['preacher-curl', 'Preacher Curl', 'biceps', 'machine'],
  ['triceps-pushdown', 'Triceps Pushdown', 'triceps', 'cable'],
  ['skull-crusher', 'Skull Crusher', 'triceps', 'barbell'],
  ['dip', 'Dip', 'triceps', 'bodyweight'],
  ['squat', 'Squat', 'legs', 'barbell'],
  ['leg-press', 'Leg Press', 'legs', 'machine'],
  ['romanian-deadlift', 'Romanian Deadlift', 'legs', 'barbell'],
  ['leg-curl', 'Leg Curl', 'legs', 'machine'],
  ['hip-thrust', 'Hip Thrust', 'glutes', 'barbell'],
  ['glute-bridge', 'Glute Bridge', 'glutes', 'bodyweight'],
  ['bulgarian-split-squat', 'Bulgarian Split Squat', 'glutes', 'dumbbell'],
  ['plank', 'Plank', 'core', 'bodyweight'],
  ['crunch', 'Crunch', 'core', 'bodyweight'],
  ['hanging-leg-raise', 'Hanging Leg Raise', 'core', 'bodyweight'],
  ['standing-calf-raise', 'Standing Calf Raise', 'calves', 'machine'],
  ['seated-calf-raise', 'Seated Calf Raise', 'calves', 'machine'],
];

export const BUILT_IN_EXERCISES: Exercise[] = DATA.map(([slug, name, muscleGroup, equipment]) => ({
  id: `builtin-${slug}`, name, muscleGroup, equipment, builtIn: true, updatedAt: '2026-01-01T00:00:00.000Z',
}));
