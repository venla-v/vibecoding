import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLANNED_SETS,
  activeTemplates,
  addTemplateExercise,
  createTemplate,
  deleteTemplate,
  duplicateTemplate,
  moveTemplateExercise,
  removeTemplateExercise,
  renameTemplate,
  setTemplateExerciseTargets,
  startWorkoutFromTemplate,
  finishWorkout,
} from '../src';
import { ctxAt } from './helpers';

const T0 = '2026-03-01T08:00:00.000Z';
const T1 = '2026-03-01T09:00:00.000Z';

describe('templates (FR-3..FR-6)', () => {
  it('creates a template with a required name and exercises', () => {
    const ctx = ctxAt(T0, 't-');
    const t = createTemplate(' Push day ', ['bi-bench-press', 'bi-overhead-press'], ctx);
    expect(t).toEqual({
      id: 't-1',
      name: 'Push day',
      createdAt: T0,
      updatedAt: T0,
      exercises: [
        { id: 't-2', exerciseId: 'bi-bench-press', plannedSets: DEFAULT_PLANNED_SETS },
        { id: 't-3', exerciseId: 'bi-overhead-press', plannedSets: DEFAULT_PLANNED_SETS },
      ],
    });
    expect(() => createTemplate('  ')).toThrowError(expect.objectContaining({ code: 'NAME_REQUIRED' }));
  });

  it('renames immutably and bumps updatedAt', () => {
    const t = createTemplate('A', [], ctxAt(T0));
    const r = renameTemplate(t, 'B', ctxAt(T1));
    expect(r.name).toBe('B');
    expect(r.updatedAt).toBe(T1);
    expect(r.createdAt).toBe(T0);
    expect(t.name).toBe('A');
    expect(() => renameTemplate(t, '')).toThrow();
  });

  it('adds, removes and reorders exercises (FR-4)', () => {
    const ctx = ctxAt(T0, 'x');
    let t = createTemplate('Legs', ['bi-squat'], ctx);
    t = addTemplateExercise(t, 'bi-leg-press', {}, ctx);
    t = addTemplateExercise(t, 'bi-lunge', { plannedSets: 2 }, ctx, 0);
    expect(t.exercises.map((e) => e.exerciseId)).toEqual(['bi-lunge', 'bi-squat', 'bi-leg-press']);
    expect(t.exercises[0]!.plannedSets).toBe(2);

    const moved = moveTemplateExercise(t, 0, 2, ctx);
    expect(moved.exercises.map((e) => e.exerciseId)).toEqual(['bi-squat', 'bi-leg-press', 'bi-lunge']);
    expect(t.exercises.map((e) => e.exerciseId)).toEqual(['bi-lunge', 'bi-squat', 'bi-leg-press']);

    const removed = removeTemplateExercise(moved, moved.exercises[1]!.id, ctx);
    expect(removed.exercises.map((e) => e.exerciseId)).toEqual(['bi-squat', 'bi-lunge']);

    expect(() => moveTemplateExercise(t, 0, 3)).toThrowError(expect.objectContaining({ code: 'INVALID_INDEX' }));
    expect(() => moveTemplateExercise(t, -1, 0)).toThrowError(expect.objectContaining({ code: 'INVALID_INDEX' }));
    expect(() => addTemplateExercise(t, 'bi-squat', {}, ctx, 9)).toThrowError(
      expect.objectContaining({ code: 'INVALID_INDEX' }),
    );
    expect(() => removeTemplateExercise(t, 'nope')).toThrowError(expect.objectContaining({ code: 'NOT_FOUND' }));
  });

  it('allows the same exercise twice (distinct entries)', () => {
    const ctx = ctxAt(T0);
    const t = addTemplateExercise(createTemplate('X', ['bi-squat'], ctx), 'bi-squat', {}, ctx);
    expect(t.exercises).toHaveLength(2);
    expect(t.exercises[0]!.id).not.toBe(t.exercises[1]!.id);
  });

  it('sets planned sets and target reps/weight, null clears (FR-5)', () => {
    const ctx = ctxAt(T0);
    let t = createTemplate('X', ['bi-squat'], ctx);
    const id = t.exercises[0]!.id;
    t = setTemplateExerciseTargets(t, id, { plannedSets: 5, targetReps: 5, targetWeightKg: 100 }, ctx);
    expect(t.exercises[0]).toMatchObject({ plannedSets: 5, targetReps: 5, targetWeightKg: 100 });
    t = setTemplateExerciseTargets(t, id, { targetWeightKg: null, targetReps: null }, ctx);
    expect(t.exercises[0]).toEqual({ id, exerciseId: 'bi-squat', plannedSets: 5 });
    t = setTemplateExerciseTargets(t, id, { plannedSets: null }, ctx);
    expect(t.exercises[0]!.plannedSets).toBeUndefined();
    expect(() => setTemplateExerciseTargets(t, id, { plannedSets: 1.5 })).toThrowError(
      expect.objectContaining({ code: 'INVALID_VALUE' }),
    );
    expect(() => setTemplateExerciseTargets(t, id, { targetWeightKg: -1 })).toThrow();
    expect(() => setTemplateExerciseTargets(t, id, { targetReps: -2 })).toThrow();
    expect(() => setTemplateExerciseTargets(t, 'nope', {})).toThrowError(expect.objectContaining({ code: 'NOT_FOUND' }));
  });

  it('duplicates with new ids and a copy name (FR-6)', () => {
    const t = createTemplate('Pull', ['bi-deadlift', 'bi-pull-up'], ctxAt(T0, 'a'));
    const d = duplicateTemplate(t, ctxAt(T1, 'b'));
    expect(d.name).toBe('Pull (copy)');
    expect(d.id).not.toBe(t.id);
    expect(d.exercises.map((e) => e.exerciseId)).toEqual(['bi-deadlift', 'bi-pull-up']);
    expect(d.exercises.every((e, i) => e.id !== t.exercises[i]!.id)).toBe(true);
    expect(d.createdAt).toBe(T1);
    expect(duplicateTemplate(t, ctxAt(T1, 'c'), 'Pull B').name).toBe('Pull B');
    // mutating copy does not affect original
    d.exercises[0]!.plannedSets = 9;
    expect(t.exercises[0]!.plannedSets).toBe(DEFAULT_PLANNED_SETS);
  });

  it('deletes via tombstone and does not affect past sessions (FR-6, TR-10)', () => {
    const ctx = ctxAt(T0);
    const t = createTemplate('Full body', ['bi-squat', 'bi-bench-press'], ctx);
    const session = finishWorkout(startWorkoutFromTemplate(t, ctx), ctxAt(T1));
    const deleted = deleteTemplate(t, ctxAt(T1));
    expect(deleted.deleted).toBe(true);
    expect(deleted.updatedAt).toBe(T1);
    expect(t.deleted).toBeUndefined();
    // session still intact and self-contained
    expect(session.templateId).toBe(t.id);
    expect(session.exercises.map((e) => e.exerciseId)).toEqual(['bi-squat', 'bi-bench-press']);
    expect(session.deleted).toBeUndefined();
    expect(activeTemplates([deleted])).toEqual([]);
    expect(() => startWorkoutFromTemplate(deleted)).toThrowError(expect.objectContaining({ code: 'DELETED' }));
  });

  it('lists active templates sorted by name', () => {
    const ctx = ctxAt(T0);
    const list = [createTemplate('b', [], ctx), createTemplate('A', [], ctx), deleteTemplate(createTemplate('c', [], ctx))];
    expect(activeTemplates(list).map((t) => t.name)).toEqual(['A', 'b']);
  });
});
