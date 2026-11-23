export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'legs' | 'glutes' | 'core';
export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'other';
export type Unit = 'kg' | 'lb';

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  custom: boolean;
  updatedAt: string;
  deleted?: boolean;
}

export interface TemplateExercise {
  exerciseId: string;
  plannedSets: number;
  targetReps?: number;
  targetWeightKg?: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  exercises: TemplateExercise[];
  updatedAt: string;
  deleted?: boolean;
}

export interface SetEntry {
  id: string;
  reps: number;
  weightKg: number;
  completed: boolean;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  sets: SetEntry[];
  note?: string;
}

/** A session without endedAt is the active/unfinished one. */
export interface WorkoutSession {
  id: string;
  templateId?: string;
  startedAt: string;
  endedAt?: string;
  note?: string;
  exercises: SessionExercise[];
  updatedAt: string;
  deleted?: boolean;
}

export interface BodyweightEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  weightKg: number;
  updatedAt: string;
  deleted?: boolean;
}

export interface Settings {
  unit: Unit;
  restTimerSeconds: number | null;
}
