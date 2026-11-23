/** Exercise library: built-in constant merged with user-created (custom) exercises (FR-1, FR-2). */
import { BUILT_IN_EXERCISES, isBuiltInId, searchExercises } from '../exerciseLibrary';
import type { Equipment, Exercise, MuscleGroup } from '../types';
import { MUSCLE_GROUPS } from '../types';
import { NotFoundError, Store, ValidationError } from './store';

export interface NewCustomExercise {
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: Equipment;
}

const EQUIPMENT: readonly Equipment[] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'other'];

export class ExerciseRepository {
  constructor(private readonly store: Store) {}

  /** All live exercises (built-in + custom), sorted by name. */
  list(): Exercise[] {
    return searchExercises([...BUILT_IN_EXERCISES, ...this.listCustom()], '');
  }

  listCustom(): Exercise[] {
    return this.store.select('exercises');
  }

  /** Case-insensitive name search with optional muscle-group filter (FR-1). */
  search(query: string, muscleGroup?: MuscleGroup | null): Exercise[] {
    return searchExercises([...BUILT_IN_EXERCISES, ...this.listCustom()], query, muscleGroup);
  }

  /**
   * Look up an exercise by id. Deleted custom exercises are still returned (with deletedAt set)
   * so history can show their names.
   */
  getById(id: string): Exercise | undefined {
    if (isBuiltInId(id)) return BUILT_IN_EXERCISES.find((e) => e.id === id);
    return this.store.get('exercises', id, { includeDeleted: true });
  }

  /** True if the id refers to a live (non-deleted) exercise. */
  exists(id: string): boolean {
    const e = this.getById(id);
    return !!e && e.deletedAt === null;
  }

  /** FR-2: add a custom exercise. Names must be non-empty and unique (case-insensitive) among live exercises. */
  addCustom(input: NewCustomExercise): Exercise {
    const name = this.validate(input.name, input.muscleGroup, input.equipment ?? 'other');
    return this.store.insert('exercises', {
      name,
      muscleGroup: input.muscleGroup,
      equipment: input.equipment ?? 'other',
      isBuiltIn: false,
    });
  }

  updateCustom(id: string, patch: Partial<NewCustomExercise>): Exercise {
    if (isBuiltInId(id)) throw new ValidationError('Built-in exercises cannot be edited');
    const cur = this.store.get('exercises', id);
    if (!cur) throw new NotFoundError('exercise', id);
    const name = this.validate(
      patch.name ?? cur.name,
      patch.muscleGroup ?? cur.muscleGroup,
      patch.equipment ?? cur.equipment,
      id,
    );
    return this.store.patch('exercises', id, { ...patch, name });
  }

  /** Soft-delete a custom exercise. Past sessions keep referencing it (history stays intact). */
  deleteCustom(id: string): boolean {
    if (isBuiltInId(id)) throw new ValidationError('Built-in exercises cannot be deleted');
    return this.store.softDelete('exercises', id);
  }

  private validate(rawName: string, muscleGroup: MuscleGroup, equipment: Equipment, selfId?: string): string {
    const name = rawName.trim();
    if (!name) throw new ValidationError('Exercise name is required');
    if (!MUSCLE_GROUPS.includes(muscleGroup)) throw new ValidationError(`Unknown muscle group: ${muscleGroup}`);
    if (!EQUIPMENT.includes(equipment)) throw new ValidationError(`Unknown equipment: ${equipment}`);
    const lower = name.toLocaleLowerCase();
    if (this.list().some((e) => e.id !== selfId && e.name.toLocaleLowerCase() === lower)) {
      throw new ValidationError(`An exercise named "${name}" already exists`);
    }
    return name;
  }
}
