/**
 * Data export (FR-34, NFR-24): builds the export files from the local database. Pure apart from
 * the DB read, so it is unit-tested; sharing/saving happens in shareFile.ts.
 */
import { exportBodyweightCsv, exportWorkoutsCsv, type FinishedWorkout, type GymDatabase, type WeightUnit } from '@gym/core';
import { toFinishedWorkouts } from '../hooks/useHistoryData';

export interface ExportFile {
  filename: string;
  mimeType: string;
  content: string;
}

/** yyyy-mm-dd of `t` in local time, used in file names. */
function stamp(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Attach exercise definitions so the CSV shows names (also of deleted custom exercises), not ids. */
function withExerciseNames(db: GymDatabase, workouts: FinishedWorkout[]): FinishedWorkout[] {
  return workouts.map((w) => ({
    ...w,
    exercises: w.exercises.map((e) => ({ ...e, exercise: e.exercise ?? db.exercises.getById(e.sessionExercise.exerciseId) })),
  }));
}

export function buildWorkoutsCsvFile(db: GymDatabase, unit: WeightUnit, at: number): ExportFile {
  return {
    filename: `gym-workouts-${stamp(at)}.csv`,
    mimeType: 'text/csv',
    content: exportWorkoutsCsv(withExerciseNames(db, toFinishedWorkouts(db.history.listFinishedDetails())), unit),
  };
}

export function buildBodyweightCsvFile(db: GymDatabase, unit: WeightUnit, at: number): ExportFile {
  return {
    filename: `gym-bodyweight-${stamp(at)}.csv`,
    mimeType: 'text/csv',
    content: exportBodyweightCsv(db.bodyweight.list(), unit),
  };
}

export function buildServerJsonFile(data: unknown, at: number): ExportFile {
  return { filename: `gym-account-export-${stamp(at)}.json`, mimeType: 'application/json', content: JSON.stringify(data, null, 2) };
}
