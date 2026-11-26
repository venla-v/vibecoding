import { type Exercise, type MuscleGroup, newId, nowIso } from './models';

export { BUILT_IN_EXERCISES } from './builtInExercises';

export class ExerciseValidationError extends Error {
  constructor(public code: 'empty-name' | 'duplicate-name', message: string) { super(message); this.name = 'ExerciseValidationError'; }
}

export function searchExercises(list: Exercise[], f: { query?: string; muscleGroup?: MuscleGroup }): Exercise[] {
  const q = f.query?.trim().toLowerCase();
  return list
    .filter((e) => !e.deleted && (!q || e.name.toLowerCase().includes(q)) && (!f.muscleGroup || e.muscleGroup === f.muscleGroup))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function createCustomExercise(
  list: Exercise[], input: { name: string; muscleGroup: MuscleGroup; equipment?: string },
): { list: Exercise[]; exercise: Exercise } {
  const name = input.name.trim();
  if (!name) throw new ExerciseValidationError('empty-name', 'Exercise name is required');
  if (list.some((e) => !e.deleted && e.name.toLowerCase() === name.toLowerCase()))
    throw new ExerciseValidationError('duplicate-name', `Exercise "${name}" already exists`);
  const exercise: Exercise = { id: newId(), name, muscleGroup: input.muscleGroup, equipment: input.equipment, builtIn: false, updatedAt: nowIso() };
  return { list: [...list, exercise], exercise };
}
