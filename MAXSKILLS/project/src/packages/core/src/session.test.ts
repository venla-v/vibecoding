import { describe, expect, it } from 'vitest';
import { addSessionExercise, addSet, discardWorkout, finishWorkout, moveSessionExercise, parseNumberInput, removeSessionExercise, removeSet, sessionDurationMs, sessionToTemplate, setExerciseNote, setSessionNote, SessionValidationError, startWorkout, toggleSetCompleted, updateSet } from './session';
import { createTemplate, deleteTemplate, setTemplateExercisePlan } from './templates';
import type { Exercise, WorkoutSession } from './models';

const ex = (id: string): Exercise => ({ id, name: id.toUpperCase(), muscleGroup: 'chest', builtIn: true, updatedAt: 'x' });
const exercises = [ex('a'), ex('b')];
const prevSession: WorkoutSession = {
  id: 'p', startedAt: '2026-01-01T10:00:00Z', endedAt: '2026-01-01T11:00:00Z', status: 'finished', updatedAt: 'x',
  exercises: [{ id: 'pe', exerciseId: 'a', exerciseName: 'A', sets: [
    { id: '1', reps: 8, weightKg: 60, completed: true }, { id: '2', reps: 6, weightKg: 62.5, completed: true }] }],
};
const t0 = new Date('2026-02-01T10:00:00Z');

describe('startWorkout', () => {
  it('empty workout has no exercises', () => {
    const s = startWorkout({ exercises, history: [], now: () => t0 });
    expect(s.exercises).toEqual([]);
    expect(s.status).toBe('active');
    expect(s.startedAt).toBe(t0.toISOString());
  });
  it('pre-fills from previous session (AC-3)', () => {
    const s = startWorkout({ template: createTemplate('T', ['a']), exercises, history: [prevSession] });
    expect(s.exercises[0].sets.map((x) => [x.reps, x.weightKg, x.completed])).toEqual([[8, 60, false], [6, 62.5, false]]);
  });
  it('plannedSets > previous repeats last set; fewer truncates', () => {
    let t = setTemplateExercisePlan(createTemplate('T', ['a']), 0, { plannedSets: 4 });
    expect(startWorkout({ template: t, exercises, history: [prevSession] }).exercises[0].sets.map((x) => x.weightKg)).toEqual([60, 62.5, 62.5, 62.5]);
    t = setTemplateExercisePlan(t, 0, { plannedSets: 1 });
    expect(startWorkout({ template: t, exercises, history: [prevSession] }).exercises[0].sets).toHaveLength(1);
  });
  it('without history uses targets or 0, one set by default', () => {
    const t = setTemplateExercisePlan(createTemplate('T', ['a', 'b']), 0, { plannedSets: 3, targetReps: 10, targetWeightKg: 20 });
    const s = startWorkout({ template: t, exercises, history: [] });
    expect(s.exercises[0].sets.map((x) => [x.reps, x.weightKg])).toEqual([[10, 20], [10, 20], [10, 20]]);
    expect(s.exercises[1].sets.map((x) => [x.reps, x.weightKg])).toEqual([[0, 0]]);
  });
  it('deleting template does not alter sessions (TR-10)', () => {
    const t = createTemplate('T', ['a']);
    const s = startWorkout({ template: t, exercises, history: [] });
    const before = JSON.stringify(s);
    deleteTemplate(t);
    expect(JSON.stringify(s)).toBe(before);
    expect(s.exercises[0].exerciseName).toBe('A');
  });
});

describe('editing a session', () => {
  const base = () => startWorkout({ template: createTemplate('T', ['a', 'b']), exercises, history: [] });
  it('adds, removes, moves exercises', () => {
    let s = addSessionExercise(base(), ex('c'), [prevSession]);
    expect(s.exercises).toHaveLength(3);
    const ids = s.exercises.map((e) => e.exerciseId);
    s = moveSessionExercise(s, 0, 2);
    expect(s.exercises.map((e) => e.exerciseId)).toEqual([ids[1], ids[2], ids[0]]);
    expect(moveSessionExercise(s, 0, 9)).toBe(s);
    expect(removeSessionExercise(s, s.exercises[0].id).exercises).toHaveLength(2);
    expect(addSessionExercise(base(), ex('a'), [prevSession]).exercises[2].sets).toHaveLength(2);
  });
  it('set operations', () => {
    let s = base();
    const e = s.exercises[0];
    s = addSet(s, e.id, { reps: 5, weightKg: 80 });
    s = addSet(s, e.id);
    expect(s.exercises[0].sets.map((x) => x.weightKg)).toEqual([0, 80, 80]);
    const sid = s.exercises[0].sets[0].id;
    s = updateSet(s, e.id, sid, { reps: 10, weightKg: 62.5 });
    s = toggleSetCompleted(s, e.id, sid);
    expect(s.exercises[0].sets[0]).toMatchObject({ reps: 10, weightKg: 62.5, completed: true });
    expect(() => updateSet(s, e.id, sid, { reps: -1 })).toThrow(SessionValidationError);
    expect(() => updateSet(s, e.id, sid, { reps: 1.5 })).toThrow(SessionValidationError);
    expect(() => updateSet(s, e.id, sid, { weightKg: NaN })).toThrow(SessionValidationError);
    expect(() => addSet(s, e.id, { reps: 1, weightKg: -1 })).toThrow(SessionValidationError);
    expect(removeSet(s, e.id, sid).exercises[0].sets).toHaveLength(2);
  });
  it('notes are trimmed and limited', () => {
    const s = base();
    expect(setSessionNote(s, ' hi ').note).toBe('hi');
    expect(setExerciseNote(s, s.exercises[0].id, 'x').exercises[0].note).toBe('x');
    expect(() => setSessionNote(s, 'x'.repeat(501))).toThrow(SessionValidationError);
  });
  it('finish sets endedAt and duration; discard tombstones; to-template', () => {
    const s = base();
    const f = finishWorkout(s, () => new Date(s.startedAt).getTime() + 90_000 > 0 ? new Date(Date.parse(s.startedAt) + 90_000) : t0);
    expect(f.status).toBe('finished');
    expect(sessionDurationMs(f)).toBe(90_000);
    expect(sessionDurationMs(s, () => new Date(Date.parse(s.startedAt) + 5000))).toBe(5000);
    expect(() => finishWorkout(f)).toThrow(SessionValidationError);
    expect(discardWorkout(s).deleted).toBe(true);
    expect(sessionToTemplate(addSet(s, s.exercises[0].id), 'New').exercises).toEqual([{ exerciseId: 'a', plannedSets: 2 }, { exerciseId: 'b', plannedSets: 1 }]);
  });
});

describe('parseNumberInput', () => {
  it.each([['62.5', 62.5], ['62,5', 62.5], [' 8 ', 8], ['0', 0], ['abc', null], ['-5', null], ['', null], ['1.2.3', null], ['1e3', null]])('%s', (i, o) =>
    expect(parseNumberInput(i)).toBe(o));
});
