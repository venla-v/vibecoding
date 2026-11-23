/**
 * Domain types for the gym workout app.
 *
 * Conventions:
 * - Every persistent entity extends {@link SyncFields}: UUID `id`, epoch-ms
 *   `createdAt` / `updatedAt`, and a `deletedAt` tombstone (null = live) used by sync.
 * - Weights are always stored in kilograms (`...Kg` fields). Pounds are a
 *   display/input concern only (see units.ts).
 */

/** Epoch milliseconds. */
export type EpochMs = number;

/** Calendar date in ISO format `yyyy-mm-dd`. */
export type IsoDate = string;

export interface SyncFields {
  id: string;
  createdAt: EpochMs;
  updatedAt: EpochMs;
  /** Tombstone timestamp; null while the record is live. */
  deletedAt: EpochMs | null;
}

export type WeightUnit = 'kg' | 'lb';

export const WEIGHT_UNITS: readonly WeightUnit[] = ['kg', 'lb'] as const;

export type ThemePreference = 'system' | 'light' | 'dark';

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings_glutes',
  'calves',
  'core',
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'bodyweight'
  | 'other';

/** Per-user (or per-device when signed out) settings. */
export interface UserSettings extends SyncFields {
  unit: WeightUnit;
  /** Default rest timer duration in seconds. */
  defaultRestSeconds: number;
  theme: ThemePreference;
  /** BCP-47 language tag, e.g. 'en'. */
  language: string;
}

export interface Exercise extends SyncFields {
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  /** True for entries of the built-in library; false for user-created exercises. */
  isBuiltIn: boolean;
}

export interface WorkoutTemplate extends SyncFields {
  name: string;
  note: string;
}

export interface TemplateExercise extends SyncFields {
  templateId: string;
  exerciseId: string;
  /** 0-based position inside the template. */
  order: number;
  plannedSets: number;
  targetReps: number | null;
  targetWeightKg: number | null;
}

export type SessionStatus = 'active' | 'finished';

export interface WorkoutSession extends SyncFields {
  /** Template the session was started from; null for an empty workout or if the template was removed. */
  templateId: string | null;
  /** Snapshot of the template name at start, so history survives template edits/deletion. */
  name: string;
  startedAt: EpochMs;
  endedAt: EpochMs | null;
  note: string;
  status: SessionStatus;
}

export interface SessionExercise extends SyncFields {
  sessionId: string;
  exerciseId: string;
  order: number;
  note: string;
}

export interface WorkoutSet extends SyncFields {
  sessionExerciseId: string;
  order: number;
  reps: number;
  weightKg: number;
  completed: boolean;
}

export interface BodyweightEntry extends SyncFields {
  date: IsoDate;
  weightKg: number;
}
