export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'legs' | 'glutes' | 'core' | 'calves';
export const MUSCLE_GROUPS: MuscleGroup[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'core', 'calves'];

/** All weights are stored in kg; `deleted` is a sync tombstone. */
export interface BaseRecord { id: string; updatedAt: string; deleted?: boolean }

export interface Exercise extends BaseRecord { name: string; muscleGroup: MuscleGroup; equipment?: string; builtIn: boolean }
export interface TemplateExercise { exerciseId: string; plannedSets?: number; targetReps?: number; targetWeightKg?: number }
export interface WorkoutTemplate extends BaseRecord { name: string; exercises: TemplateExercise[] }
export interface LoggedSet { id: string; reps: number; weightKg: number; completed: boolean }
export interface SessionExercise { id: string; exerciseId: string; exerciseName: string; sets: LoggedSet[]; note?: string }
export interface WorkoutSession extends BaseRecord {
  templateId?: string; startedAt: string; endedAt?: string; status: 'active' | 'finished';
  exercises: SessionExercise[]; note?: string;
}
export interface BodyweightEntry extends BaseRecord { date: string; weightKg: number }
export interface Settings extends BaseRecord { unit: 'kg' | 'lb'; restTimerSeconds?: number }

export const newId = (): string => crypto.randomUUID();
export const nowIso = (clock: () => Date = () => new Date()): string => clock().toISOString();
