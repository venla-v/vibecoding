import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { setClock, type GymDatabase } from '@gym/core';
import { AppRoot } from '../src/App';
import { t } from '../src/i18n';
import { createTestDatabase } from './testDb';

const HOUR = 3600 * 1000;

/** Confirm every destructive Alert by pressing its destructive button. */
function mockConfirm() {
  return jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
    buttons?.find((b) => b.style === 'destructive')?.onPress?.();
  });
}

function exerciseId(db: GymDatabase, name: string): string {
  const ex = db.exercises.list().find((e) => e.name === name);
  if (!ex) throw new Error(`no exercise ${name}`);
  return ex.id;
}

/** A finished workout two hours ago with the given sets for one exercise. */
function seedHistory(db: GymDatabase, exName: string, sets: { reps: number; weightKg: number }[]) {
  const start = Date.now() - 2 * HOUR;
  setClock(() => start);
  const s = db.workouts.startEmpty('Old workout');
  const se = db.workouts.addExercise(s.id, exerciseId(db, exName));
  db.workouts.deleteSet(se.sets[0]!.id);
  for (const v of sets) db.workouts.addSet(se.id, { ...v, completed: true });
  setClock(() => start + HOUR);
  db.workouts.finish(s.id);
  setClock();
}

/** Database with the rest timer disabled (timer behaviour is tested separately). */
function freshDb(): GymDatabase {
  const db = createTestDatabase();
  db.settings.update({ defaultRestSeconds: 0 });
  return db;
}

async function openActive(db: GymDatabase) {
  await render(<AppRoot database={db} />);
  await fireEvent.press(await screen.findByTestId(db.workouts.getActive() ? 'resume-workout' : 'start-workout'));
  await screen.findByTestId('screen-active-workout');
}

function activeSets(db: GymDatabase, i = 0) {
  return db.workouts.getActive()!.exercises[i]!.sets;
}

afterEach(() => {
  jest.restoreAllMocks();
  setClock();
});

describe('Workout tab (FR-7, FR-13)', () => {
  it('offers templates to start from and shows a resume card with name and start time', async () => {
    const db = freshDb();
    const tpl = db.templates.create('Leg day', [exerciseId(db, 'Back Squat')]);
    await render(<AppRoot database={db} />);
    expect(await screen.findByTestId(`workout-start-template-${tpl.id}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`workout-start-template-${tpl.id}`));
    await screen.findByTestId('screen-active-workout');
    expect(db.workouts.getActive()!.name).toBe('Leg day');
    expect(screen.getByTestId('active-workout-name')).toHaveTextContent('Leg day');
  });

  it('shows the resume card for an unfinished workout', async () => {
    const db = freshDb();
    db.workouts.startEmpty('Evening');
    await render(<AppRoot database={db} />);
    expect(await screen.findByTestId('workout-active-card')).toHaveTextContent(/Evening/);
    expect(screen.getByTestId('workout-active-elapsed')).toHaveTextContent(/^Elapsed: 0:0\d$/);
  });
});

describe('ActiveWorkoutScreen', () => {
  it('start empty → add exercise via picker → log a set → finish → appears in history (FR-7–FR-12, FR-17)', async () => {
    const db = freshDb();
    await openActive(db);
    expect(screen.getByTestId('active-workout-empty')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('active-workout-add-exercise'));
    await fireEvent.changeText(await screen.findByTestId('picker-search'), 'Bench Press');
    await fireEvent.press(screen.getByLabelText(t('picker.choose', { name: 'Bench Press' })));
    await screen.findByTestId('screen-active-workout');
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.getByText(t('activeWorkout.noLastTime'))).toBeTruthy();

    const set = activeSets(db)[0]!;
    // 2 taps on +reps, 2 on +weight, 1 on "done".
    await fireEvent.press(screen.getByTestId(`set-${set.id}-reps-inc`));
    await fireEvent.press(screen.getByTestId(`set-${set.id}-reps-inc`));
    await fireEvent.press(screen.getByTestId(`set-${set.id}-weight-inc`));
    await fireEvent.press(screen.getByTestId(`set-${set.id}-weight-inc`));
    await fireEvent.press(screen.getByTestId(`set-${set.id}-completed`));
    expect(activeSets(db)[0]).toMatchObject({ reps: 2, weightKg: 5, completed: true });

    // "Add set" pre-fills from the previous set (FR-19).
    const se = db.workouts.getActive()!.exercises[0]!;
    await fireEvent.press(screen.getByTestId(`active-exercise-${se.id}-add-set`));
    expect(activeSets(db)[1]).toMatchObject({ reps: 2, weightKg: 5, completed: false });
    // Delete it again.
    await fireEvent.press(screen.getByTestId(`set-${activeSets(db)[1]!.id}-delete`));
    expect(activeSets(db)).toHaveLength(1);

    const sessionId = db.workouts.getActive()!.id;
    await fireEvent.press(screen.getByTestId('active-workout-finish'));
    expect(await screen.findByTestId('screen-session-detail')).toBeTruthy();
    expect(db.workouts.getActive()).toBeUndefined();
    const session = db.workouts.getSession(sessionId)!;
    expect(session.status).toBe('finished');
    expect(session.endedAt).toBeGreaterThanOrEqual(session.startedAt);

    // History lists it (fresh app start: the stack header back button is native-only).
    await screen.unmount();
    await render(<AppRoot database={db} />);
    expect(await screen.findByTestId('start-workout')).toBeTruthy();
    await fireEvent.press(await screen.findByLabelText(t('tabs.history')));
    expect(await screen.findByTestId(`history-row-${sessionId}`)).toBeTruthy();
  });

  it('asks before finishing a workout without completed sets', async () => {
    const db = freshDb();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await openActive(db);
    await fireEvent.press(screen.getByTestId('active-workout-finish'));
    expect(alert).toHaveBeenCalledWith(t('activeWorkout.finishEmptyTitle'), expect.any(String), expect.any(Array));
    expect(db.workouts.getActive()).toBeDefined();
  });

  it('start from template pre-fills sets from last time and shows the "Last time" line in lb (FR-18, FR-19)', async () => {
    const db = freshDb();
    db.settings.update({ unit: 'lb' });
    seedHistory(db, 'Bench Press', [
      { reps: 8, weightKg: 80 },
      { reps: 8, weightKg: 80 },
      { reps: 6, weightKg: 80 },
    ]);
    const tpl = db.templates.create('Push', [exerciseId(db, 'Bench Press')]);
    db.templates.setTargets(db.templates.listExercises(tpl.id)[0]!.id, { plannedSets: 3 });
    await render(<AppRoot database={db} />);
    await fireEvent.press(await screen.findByTestId(`workout-start-template-${tpl.id}`));
    await screen.findByTestId('screen-active-workout');

    const se = db.workouts.getActive()!.exercises[0]!;
    expect(se.sets.map((s) => [s.reps, s.weightKg])).toEqual([
      [8, 80],
      [8, 80],
      [6, 80],
    ]);
    expect(screen.getByTestId(`active-exercise-${se.id}-last`)).toHaveTextContent('Last time: 2 × 8 @ 176.4 lb, 1 × 6 @ 176.4 lb');
    expect(screen.getByTestId(`set-${se.sets[0]!.id}-weight`).props.value).toBe('176.4');
    expect(screen.getByTestId(`set-${se.sets[2]!.id}-reps`).props.value).toBe('6');
  });

  it('shows 1.25 kg steps exactly and steps from the stored value (T-016)', async () => {
    const db = freshDb();
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, exerciseId(db, 'Bench Press'));
    db.workouts.updateSet(se.sets[0]!.id, { reps: 5, weightKg: 51.25 });
    await openActive(db);
    const id = se.sets[0]!.id;
    expect(screen.getByTestId(`set-${id}-weight`).props.value).toBe('51.25');
    await fireEvent.press(screen.getByTestId(`set-${id}-weight-dec`));
    expect(activeSets(db)[0]!.weightKg).toBe(48.75);
    expect(screen.getByTestId(`set-${id}-weight`).props.value).toBe('48.75');
    await fireEvent.press(screen.getByTestId(`set-${id}-weight-inc`));
    expect(activeSets(db)[0]!.weightKg).toBe(51.25);
  });

  it('reorders and removes exercises (remove asks for confirmation)', async () => {
    const db = freshDb();
    const s = db.workouts.startEmpty();
    db.workouts.addExercise(s.id, exerciseId(db, 'Bench Press'));
    db.workouts.addExercise(s.id, exerciseId(db, 'Overhead Press'));
    await openActive(db);
    const names = () => db.workouts.getActive()!.exercises.map((e) => db.exercises.getById(e.exerciseId)!.name);

    expect(screen.getByLabelText(t('activeWorkout.moveUpLabel', { name: 'Bench Press' }))).toBeDisabled();
    await fireEvent.press(screen.getByLabelText(t('activeWorkout.moveUpLabel', { name: 'Overhead Press' })));
    expect(names()).toEqual(['Overhead Press', 'Bench Press']);
    await fireEvent.press(screen.getByLabelText(t('activeWorkout.moveDownLabel', { name: 'Overhead Press' })));
    expect(names()).toEqual(['Bench Press', 'Overhead Press']);

    const cancel = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByLabelText(t('activeWorkout.removeLabel', { name: 'Bench Press' })));
    expect(cancel).toHaveBeenCalled();
    expect(names()).toHaveLength(2);
    cancel.mockRestore();

    mockConfirm();
    await fireEvent.press(screen.getByLabelText(t('activeWorkout.removeLabel', { name: 'Bench Press' })));
    expect(names()).toEqual(['Overhead Press']);
    expect(screen.queryByText('Bench Press')).toBeNull();
  });

  it('discards the workout only after confirmation (NFR-5)', async () => {
    const db = freshDb();
    await openActive(db);
    const cancel = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByTestId('active-workout-discard'));
    expect(db.workouts.getActive()).toBeDefined();
    cancel.mockRestore();

    mockConfirm();
    await fireEvent.press(screen.getByTestId('active-workout-discard'));
    expect(db.workouts.getActive()).toBeUndefined();
    expect(await screen.findByTestId('start-workout')).toBeTruthy();
    expect(db.history.listSessions()).toHaveLength(0);
  });

  it('keeps the workout after the app is closed and resumes it (FR-13, NFR-13)', async () => {
    const db = freshDb();
    const s = db.workouts.startEmpty('Morning');
    db.workouts.addExercise(s.id, exerciseId(db, 'Bench Press'));
    await openActive(db);
    const set = activeSets(db)[0]!;
    await fireEvent.press(screen.getByTestId(`set-${set.id}-reps-inc`));
    await fireEvent.press(screen.getByTestId(`set-${set.id}-completed`));
    await screen.unmount();

    await render(<AppRoot database={db} />);
    await fireEvent.press(await screen.findByTestId('resume-workout'));
    await screen.findByTestId('screen-active-workout');
    expect(screen.getByTestId('active-workout-name')).toHaveTextContent('Morning');
    expect(screen.getByTestId(`set-${set.id}-reps`).props.value).toBe('1');
    expect(screen.getByTestId(`set-${set.id}-completed`)).toBeChecked();
  });

  it('saves the workout as a template (FR-14)', async () => {
    const db = freshDb();
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, exerciseId(db, 'Bench Press'));
    db.workouts.addSet(se.id);
    await openActive(db);

    await fireEvent.press(screen.getByTestId('active-workout-save-template'));
    await fireEvent.press(screen.getByTestId('active-workout-template-save'));
    expect(screen.getByText(t('activeWorkout.templateNameRequired'))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('active-workout-template-name'), 'My new plan');
    await fireEvent.press(screen.getByTestId('active-workout-template-save'));
    expect(screen.getByTestId('active-workout-template-saved')).toHaveTextContent('Saved as template "My new plan".');
    const tpl = db.templates.list().find((x) => x.name === 'My new plan')!;
    const items = db.templates.get(tpl.id)!.exercises;
    expect(items).toHaveLength(1);
    expect(items[0]!.plannedSets).toBe(2);
  });

  it('shows a PR badge with a text label when a completed set beats the previous best (FR-20)', async () => {
    const db = freshDb();
    seedHistory(db, 'Bench Press', [{ reps: 5, weightKg: 100 }]);
    const s = db.workouts.startEmpty();
    db.workouts.addExercise(s.id, exerciseId(db, 'Bench Press'));
    await openActive(db);
    const set = activeSets(db)[0]!;
    expect(set).toMatchObject({ reps: 5, weightKg: 100 });

    // Equal to the previous best: no badge.
    await fireEvent.press(screen.getByTestId(`set-${set.id}-completed`));
    expect(screen.queryByTestId(`set-${set.id}-badge`)).toBeNull();
    // Heavier: weight and e1RM PR.
    await fireEvent.press(screen.getByTestId(`set-${set.id}-weight-inc`));
    expect(screen.getByTestId(`set-${set.id}-badge`)).toHaveTextContent(/PR: weight, est\. 1RM$/);
  });

  it('persists the workout note and exercise notes when editing ends (FR-16)', async () => {
    const db = freshDb();
    const s = db.workouts.startEmpty();
    const se = db.workouts.addExercise(s.id, exerciseId(db, 'Bench Press'));
    await openActive(db);

    const note = screen.getByTestId('active-workout-note');
    await fireEvent.changeText(note, 'Felt strong');
    expect(db.workouts.getSession(s.id)!.note).toBe('');
    await fireEvent(note, 'blur');
    expect(db.workouts.getSession(s.id)!.note).toBe('Felt strong');

    const exNote = screen.getByLabelText(t('activeWorkout.exerciseNoteLabel', { name: 'Bench Press' }));
    await fireEvent.changeText(exNote, 'Use a wider grip');
    await fireEvent(exNote, 'endEditing');
    expect(db.workouts.getActive()!.exercises.find((e) => e.id === se.id)!.note).toBe('Use a wider grip');
  });
});

describe('Rest timer in the active workout (FR-15)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('starts after a completed set and counts down with +15 s and skip', async () => {
    const db = createTestDatabase();
    db.settings.update({ defaultRestSeconds: 60 });
    const s = db.workouts.startEmpty();
    db.workouts.addExercise(s.id, exerciseId(db, 'Bench Press'));
    await openActive(db);
    const [first] = activeSets(db);

    expect(screen.queryByTestId('rest-timer')).toBeNull();
    await fireEvent.press(screen.getByTestId(`set-${first!.id}-completed`));
    expect(screen.getByTestId('rest-timer-remaining')).toHaveTextContent('Rest: 1:00 left');

    await act(async () => {
      jest.advanceTimersByTime(20_000);
    });
    expect(screen.getByTestId('rest-timer-remaining')).toHaveTextContent('Rest: 0:40 left');
    await fireEvent.press(screen.getByTestId('rest-timer-add'));
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    expect(screen.getByTestId('rest-timer-remaining')).toHaveTextContent('Rest: 0:55 left');

    await act(async () => {
      jest.advanceTimersByTime(55_000);
    });
    expect(screen.getByTestId('rest-timer-done')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('rest-timer-dismiss'));
    expect(screen.queryByTestId('rest-timer')).toBeNull();

    // Un-ticking a set does not start the timer; ticking again does, and skip stops it.
    await fireEvent.press(screen.getByTestId(`set-${first!.id}-completed`));
    expect(screen.queryByTestId('rest-timer')).toBeNull();
    await fireEvent.press(screen.getByTestId(`set-${first!.id}-completed`));
    expect(screen.getByTestId('rest-timer')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('rest-timer-skip'));
    expect(screen.queryByTestId('rest-timer')).toBeNull();
  });
});
