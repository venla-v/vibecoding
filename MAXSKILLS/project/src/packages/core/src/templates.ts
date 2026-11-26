import { type TemplateExercise, type WorkoutTemplate, newId, nowIso } from './models';

export class TemplateValidationError extends Error {
  constructor(public code: 'empty-name' | 'invalid-plan', message: string) { super(message); this.name = 'TemplateValidationError'; }
}

const touch = (t: WorkoutTemplate, patch: Partial<WorkoutTemplate>): WorkoutTemplate => ({ ...t, ...patch, updatedAt: nowIso() });

function cleanName(name: string): string {
  const n = name.trim();
  if (!n) throw new TemplateValidationError('empty-name', 'Template name is required');
  return n;
}

export function createTemplate(name: string, exerciseIds: string[] = []): WorkoutTemplate {
  return { id: newId(), name: cleanName(name), exercises: exerciseIds.map((exerciseId) => ({ exerciseId })), updatedAt: nowIso() };
}

export const renameTemplate = (t: WorkoutTemplate, name: string): WorkoutTemplate => touch(t, { name: cleanName(name) });

export const addTemplateExercise = (t: WorkoutTemplate, exerciseId: string): WorkoutTemplate =>
  touch(t, { exercises: [...t.exercises, { exerciseId }] });

/** Out-of-range indices are a no-op (the same template object is returned). */
export function removeTemplateExercise(t: WorkoutTemplate, index: number): WorkoutTemplate {
  if (!t.exercises[index]) return t;
  return touch(t, { exercises: t.exercises.filter((_, i) => i !== index) });
}

export function moveTemplateExercise(t: WorkoutTemplate, from: number, to: number): WorkoutTemplate {
  const n = t.exercises.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= n || to >= n || from === to) return t;
  const list = [...t.exercises];
  list.splice(to, 0, ...list.splice(from, 1));
  return touch(t, { exercises: list });
}

export function setTemplateExercisePlan(
  t: WorkoutTemplate, index: number, plan: { plannedSets?: number; targetReps?: number; targetWeightKg?: number },
): WorkoutTemplate {
  const cur = t.exercises[index];
  if (!cur) return t;
  for (const k of ['plannedSets', 'targetReps'] as const)
    if (plan[k] !== undefined && !(Number.isInteger(plan[k]) && plan[k]! >= 0)) throw new TemplateValidationError('invalid-plan', `${k} must be a non-negative integer`);
  if (plan.targetWeightKg !== undefined && !(Number.isFinite(plan.targetWeightKg) && plan.targetWeightKg >= 0))
    throw new TemplateValidationError('invalid-plan', 'targetWeightKg must be a non-negative number');
  const next: TemplateExercise = { ...cur, ...plan };
  return touch(t, { exercises: t.exercises.map((e, i) => (i === index ? next : e)) });
}

export const duplicateTemplate = (t: WorkoutTemplate): WorkoutTemplate =>
  ({ ...t, id: newId(), name: `${t.name} (copy)`, exercises: t.exercises.map((e) => ({ ...e })), deleted: undefined, updatedAt: nowIso() });

export const deleteTemplate = (t: WorkoutTemplate): WorkoutTemplate => touch(t, { deleted: true });
