import { describe, expect, it } from 'vitest';
import { addTemplateExercise, createTemplate, deleteTemplate, duplicateTemplate, moveTemplateExercise, removeTemplateExercise, renameTemplate, setTemplateExercisePlan, TemplateValidationError } from './templates';

describe('templates', () => {
  it('creates, rejects empty name, renames', () => {
    const t = createTemplate('  Push ', ['a', 'b']);
    expect(t.name).toBe('Push');
    expect(t.exercises).toHaveLength(2);
    expect(() => createTemplate('  ')).toThrow(TemplateValidationError);
    expect(renameTemplate(t, 'Pull').name).toBe('Pull');
    expect(() => renameTemplate(t, '')).toThrow(TemplateValidationError);
  });
  it('adds, removes, moves immutably; out-of-range is a no-op', () => {
    const t = createTemplate('X', ['a', 'b', 'c']);
    expect(addTemplateExercise(t, 'd').exercises).toHaveLength(4);
    expect(t.exercises).toHaveLength(3);
    expect(removeTemplateExercise(t, 1).exercises.map((e) => e.exerciseId)).toEqual(['a', 'c']);
    expect(removeTemplateExercise(t, 9)).toBe(t);
    expect(moveTemplateExercise(t, 0, 2).exercises.map((e) => e.exerciseId)).toEqual(['b', 'c', 'a']);
    expect(moveTemplateExercise(t, 0, 5)).toBe(t);
  });
  it('sets and validates plan', () => {
    const t = createTemplate('X', ['a']);
    const p = setTemplateExercisePlan(t, 0, { plannedSets: 3, targetReps: 8, targetWeightKg: 62.5 });
    expect(p.exercises[0]).toEqual({ exerciseId: 'a', plannedSets: 3, targetReps: 8, targetWeightKg: 62.5 });
    expect(() => setTemplateExercisePlan(t, 0, { plannedSets: -1 })).toThrow(TemplateValidationError);
    expect(() => setTemplateExercisePlan(t, 0, { targetReps: 1.5 })).toThrow(TemplateValidationError);
    expect(() => setTemplateExercisePlan(t, 0, { targetWeightKg: -2 })).toThrow(TemplateValidationError);
  });
  it('duplicates and tombstones', () => {
    const t = createTemplate('Legs', ['a']);
    const d = duplicateTemplate(t);
    expect(d.id).not.toBe(t.id);
    expect(d.name).toBe('Legs (copy)');
    expect(deleteTemplate(t).deleted).toBe(true);
  });
});
