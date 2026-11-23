import { newId, nowIso, type OpContext } from './context';
import { CoreValidationError } from './errors';
import type { TemplateExercise, WorkoutTemplate } from './models';
import { assertNonNegativeInt, assertNonNegativeNumber, moveItem, requireName } from './util';

/** Default number of planned sets for an exercise added to a template. */
export const DEFAULT_PLANNED_SETS = 3;

function touch(t: WorkoutTemplate, ctx: OpContext | undefined, patch: Partial<WorkoutTemplate>): WorkoutTemplate {
  return { ...t, ...patch, updatedAt: nowIso(ctx) };
}

function indexOfExercise(t: WorkoutTemplate, templateExerciseId: string): number {
  const i = t.exercises.findIndex((e) => e.id === templateExerciseId);
  if (i < 0) throw new CoreValidationError('NOT_FOUND', `Template exercise ${templateExerciseId} not found`);
  return i;
}

export interface TemplateTargets {
  plannedSets?: number | null;
  targetReps?: number | null;
  targetWeightKg?: number | null;
}

function applyTargets(te: TemplateExercise, targets: TemplateTargets): TemplateExercise {
  const next: TemplateExercise = { ...te };
  if (targets.plannedSets !== undefined) {
    if (targets.plannedSets === null) delete next.plannedSets;
    else {
      assertNonNegativeInt(targets.plannedSets, 'plannedSets');
      next.plannedSets = targets.plannedSets;
    }
  }
  if (targets.targetReps !== undefined) {
    if (targets.targetReps === null) delete next.targetReps;
    else {
      assertNonNegativeInt(targets.targetReps, 'targetReps');
      next.targetReps = targets.targetReps;
    }
  }
  if (targets.targetWeightKg !== undefined) {
    if (targets.targetWeightKg === null) delete next.targetWeightKg;
    else {
      assertNonNegativeNumber(targets.targetWeightKg, 'targetWeightKg');
      next.targetWeightKg = targets.targetWeightKg;
    }
  }
  return next;
}

/** Create a template (FR-3). Name is required; optional initial exercise ids. */
export function createTemplate(name: string, exerciseIds: readonly string[] = [], ctx?: OpContext): WorkoutTemplate {
  const now = nowIso(ctx);
  return {
    id: newId(ctx),
    name: requireName(name),
    exercises: exerciseIds.map((exerciseId) => ({ id: newId(ctx), exerciseId, plannedSets: DEFAULT_PLANNED_SETS })),
    createdAt: now,
    updatedAt: now,
  };
}

/** Rename (FR-6 edit). */
export function renameTemplate(t: WorkoutTemplate, name: string, ctx?: OpContext): WorkoutTemplate {
  return touch(t, ctx, { name: requireName(name) });
}

/** Add an exercise at the end, or at `index` (FR-3/FR-4). */
export function addTemplateExercise(
  t: WorkoutTemplate,
  exerciseId: string,
  targets: TemplateTargets = {},
  ctx?: OpContext,
  index?: number,
): WorkoutTemplate {
  const te = applyTargets({ id: newId(ctx), exerciseId, plannedSets: DEFAULT_PLANNED_SETS }, targets);
  const exercises = t.exercises.slice();
  const at = index === undefined ? exercises.length : index;
  if (!Number.isInteger(at) || at < 0 || at > exercises.length) {
    throw new CoreValidationError('INVALID_INDEX', `Invalid index ${at}`);
  }
  exercises.splice(at, 0, te);
  return touch(t, ctx, { exercises });
}

/** Remove an exercise entry (FR-4). */
export function removeTemplateExercise(t: WorkoutTemplate, templateExerciseId: string, ctx?: OpContext): WorkoutTemplate {
  indexOfExercise(t, templateExerciseId);
  return touch(t, ctx, { exercises: t.exercises.filter((e) => e.id !== templateExerciseId) });
}

/** Move an exercise from one position to another (FR-4). */
export function moveTemplateExercise(t: WorkoutTemplate, from: number, to: number, ctx?: OpContext): WorkoutTemplate {
  return touch(t, ctx, { exercises: moveItem(t.exercises, from, to) });
}

/** Set planned sets and optional target reps/weight (FR-5). `null` clears a value. */
export function setTemplateExerciseTargets(
  t: WorkoutTemplate,
  templateExerciseId: string,
  targets: TemplateTargets,
  ctx?: OpContext,
): WorkoutTemplate {
  const i = indexOfExercise(t, templateExerciseId);
  const exercises = t.exercises.slice();
  exercises[i] = applyTargets(exercises[i]!, targets);
  return touch(t, ctx, { exercises });
}

/** Duplicate with new ids and " (copy)" suffix (FR-6). */
export function duplicateTemplate(t: WorkoutTemplate, ctx?: OpContext, name?: string): WorkoutTemplate {
  const now = nowIso(ctx);
  const copy: WorkoutTemplate = {
    id: newId(ctx),
    name: name !== undefined ? requireName(name) : `${t.name} (copy)`,
    exercises: t.exercises.map((e) => ({ ...e, id: newId(ctx) })),
    createdAt: now,
    updatedAt: now,
  };
  return copy;
}

/**
 * Delete a template (FR-6) by tombstoning it. Sessions hold their own copy of
 * exercises and sets, so past workouts are unaffected (TR-10).
 */
export function deleteTemplate(t: WorkoutTemplate, ctx?: OpContext): WorkoutTemplate {
  return touch(t, ctx, { deleted: true });
}

/** Non-deleted templates sorted by name. */
export function activeTemplates(templates: readonly WorkoutTemplate[]): WorkoutTemplate[] {
  return templates
    .filter((t) => !t.deleted)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}
