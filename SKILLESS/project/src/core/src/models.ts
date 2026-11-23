/**
 * Data model (requirements §5.3). All weights are stored canonically in kilograms.
 * Every syncable record carries `updatedAt` (ISO 8601) and an optional `deleted`
 * tombstone so that deletions can be synced (NFR-12/14) instead of silently removed.
 */

export type WeightUnit = 'kg' | 'lb';

export interface SyncMeta {
  /** ISO 8601 timestamp of the last change; used for last-writer-wins sync. */
  updatedAt: string;
  /** Tombstone flag: record is deleted but kept for sync. */
  deleted?: boolean;
}

export type ThemePreference = 'system' | 'light' | 'dark';

/** User settings (§5.3 "User": settings). Account details live in the backend. */
export interface UserSettings extends SyncMeta {
  units: WeightUnit;
  theme: ThemePreference;
  /** Default rest timer in seconds (FR-15); 0 = off. */
  restTimerSeconds: number;
}

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'core';

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'bodyweight'
  | 'kettlebell'
  | 'other';

export interface Exercise extends SyncMeta {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment?: Equipment;
  /** true for the built-in library, false for user-created exercises. */
  builtIn: boolean;
}

export interface TemplateExercise {
  id: string;
  exerciseId: string;
  /** Planned number of sets (FR-5). */
  plannedSets?: number;
  /** Optional target reps per set (FR-5). */
  targetReps?: number;
  /** Optional target weight in kg (FR-5). */
  targetWeightKg?: number;
}

export interface WorkoutTemplate extends SyncMeta {
  id: string;
  name: string;
  /** Ordered list of exercises. */
  exercises: TemplateExercise[];
  createdAt: string;
}

export interface SetEntry {
  id: string;
  reps: number;
  weightKg: number;
  completed: boolean;
  completedAt?: string;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  notes?: string;
  /** Ordered list of sets. */
  sets: SetEntry[];
}

export interface WorkoutSession extends SyncMeta {
  id: string;
  /** Template the session was started from, if any. May reference a deleted template (TR-10). */
  templateId?: string;
  /** Display name (copied from template, or user-given). */
  name?: string;
  startedAt: string;
  /** Set when the workout is finished; undefined = active/unfinished. */
  endedAt?: string;
  notes?: string;
  /** Ordered list of exercises. */
  exercises: SessionExercise[];
}

export interface BodyweightEntry extends SyncMeta {
  id: string;
  /** Calendar date, YYYY-MM-DD. */
  date: string;
  weightKg: number;
}
