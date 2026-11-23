/** Workout templates (FR-3 – FR-6). Deleting a template never touches sessions (TR-10). */
import type { TemplateExercise, WorkoutTemplate } from '../types';
import type { ExerciseRepository } from './exerciseRepository';
import { moveItem, NotFoundError, q, Store, ValidationError } from './store';

export interface TemplateWithExercises extends WorkoutTemplate {
  exercises: TemplateExercise[];
}

export interface TemplateExerciseTargets {
  plannedSets?: number;
  targetReps?: number | null;
  targetWeightKg?: number | null;
}

export const DEFAULT_PLANNED_SETS = 3;

function validateTargets(t: TemplateExerciseTargets): void {
  if (t.plannedSets !== undefined && (!Number.isInteger(t.plannedSets) || t.plannedSets < 1 || t.plannedSets > 50)) {
    throw new ValidationError('plannedSets must be an integer between 1 and 50');
  }
  if (t.targetReps != null && (!Number.isInteger(t.targetReps) || t.targetReps < 0)) {
    throw new ValidationError('targetReps must be a non-negative integer');
  }
  if (t.targetWeightKg != null && (!Number.isFinite(t.targetWeightKg) || t.targetWeightKg < 0)) {
    throw new ValidationError('targetWeightKg must be a non-negative number');
  }
}

export class TemplateRepository {
  constructor(
    private readonly store: Store,
    private readonly exercises: ExerciseRepository,
  ) {}

  /** Live templates sorted by name. */
  list(): WorkoutTemplate[] {
    return this.store.select('templates', '1', [], `${q('name')} COLLATE NOCASE ASC`);
  }

  get(id: string): TemplateWithExercises | undefined {
    const t = this.store.get('templates', id);
    if (!t) return undefined;
    return { ...t, exercises: this.listExercises(id) };
  }

  listExercises(templateId: string): TemplateExercise[] {
    return this.store.select('template_exercises', `${q('templateId')} = ?`, [templateId], `${q('order')} ASC, ${q('createdAt')} ASC`);
  }

  /** FR-3: create a template with a name and optionally an initial list of exercise ids. */
  create(name: string, exerciseIds: readonly string[] = [], note = ''): TemplateWithExercises {
    const n = name.trim();
    if (!n) throw new ValidationError('Template name is required');
    return this.store.tx(() => {
      const t = this.store.insert('templates', { name: n, note });
      for (const exId of exerciseIds) this.addExercise(t.id, exId);
      return this.get(t.id)!;
    });
  }

  /** FR-6: rename / edit note. */
  update(id: string, patch: { name?: string; note?: string }): WorkoutTemplate {
    const name = patch.name?.trim();
    if (patch.name !== undefined && !name) throw new ValidationError('Template name is required');
    return this.store.patch('templates', id, { name, note: patch.note });
  }

  /** FR-4: append an exercise (or insert at `index`). */
  addExercise(templateId: string, exerciseId: string, targets: TemplateExerciseTargets = {}, index?: number): TemplateExercise {
    this.store.require('templates', templateId);
    if (!this.exercises.exists(exerciseId)) throw new NotFoundError('exercise', exerciseId);
    validateTargets(targets);
    return this.store.tx(() => {
      const current = this.listExercises(templateId);
      const te = this.store.insert('template_exercises', {
        templateId,
        exerciseId,
        order: current.length,
        plannedSets: targets.plannedSets ?? DEFAULT_PLANNED_SETS,
        targetReps: targets.targetReps ?? null,
        targetWeightKg: targets.targetWeightKg ?? null,
      });
      if (index !== undefined && index < current.length) {
        this.moveExercise(te.id, index);
        return this.store.require('template_exercises', te.id);
      }
      return te;
    });
  }

  /** FR-4: remove an exercise from a template and close the gap in ordering. */
  removeExercise(templateExerciseId: string): void {
    const te = this.store.require('template_exercises', templateExerciseId);
    this.store.tx(() => {
      this.store.softDelete('template_exercises', te.id);
      this.store.renumber('template_exercises', this.listExercises(te.templateId).map((x) => x.id));
    });
  }

  /** FR-4: move an exercise to position `toIndex` (0-based, clamped). */
  moveExercise(templateExerciseId: string, toIndex: number): TemplateExercise[] {
    const te = this.store.require('template_exercises', templateExerciseId);
    return this.store.tx(() => {
      const list = this.listExercises(te.templateId);
      const from = list.findIndex((x) => x.id === te.id);
      this.store.renumber('template_exercises', moveItem(list, from, toIndex).map((x) => x.id));
      return this.listExercises(te.templateId);
    });
  }

  /** FR-5: set planned sets and optional target reps / weight (null clears a target). */
  setTargets(templateExerciseId: string, targets: TemplateExerciseTargets): TemplateExercise {
    validateTargets(targets);
    return this.store.patch('template_exercises', templateExerciseId, targets);
  }

  /** FR-6: deep copy with new ids. */
  duplicate(id: string, newName?: string): TemplateWithExercises {
    const src = this.get(id);
    if (!src) throw new NotFoundError('template', id);
    return this.store.tx(() => {
      const copy = this.store.insert('templates', { name: (newName ?? `${src.name} (copy)`).trim(), note: src.note });
      for (const te of src.exercises) {
        this.store.insert('template_exercises', {
          templateId: copy.id,
          exerciseId: te.exerciseId,
          order: te.order,
          plannedSets: te.plannedSets,
          targetReps: te.targetReps,
          targetWeightKg: te.targetWeightKg,
        });
      }
      return this.get(copy.id)!;
    });
  }

  /** FR-6 / TR-10: soft-delete the template and its exercise rows; sessions are untouched. */
  delete(id: string): boolean {
    return this.store.tx(() => {
      const ok = this.store.softDelete('templates', id);
      if (ok) this.store.softDeleteWhere('template_exercises', `${q('templateId')} = ?`, [id]);
      return ok;
    });
  }
}
