import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { fixedClock, setClock, type GymDatabase } from '@gym/core';
import { AppRoot } from '../src/App';
import { computeExerciseBests } from '../src/screens/ExerciseHistoryScreen';
import { t } from '../src/i18n';
import { createTestDatabase } from './testDb';

const DAY = 24 * 3600 * 1000;
const T0 = new Date(2026, 9, 1, 10, 0).getTime();

interface Seed {
  db: GymDatabase;
  older: string;
  newer: string;
  benchId: string;
  squatId: string;
}

/** Two finished workouts (older/newer), one discarded, one still active. */
function seed(): Seed {
  const db = createTestDatabase();
  const clock = fixedClock(T0);
  setClock(clock);
  const [bench, squat] = db.exercises.list();
  const benchId = bench!.id;
  const squatId = squat!.id;

  const s1 = db.workouts.startEmpty('Push day');
  const se1 = db.workouts.addExercise(s1.id, benchId);
  db.workouts.updateSet(se1.sets[0]!.id, { reps: 8, weightKg: 60, completed: true });
  db.workouts.addSet(se1.id, { reps: 6, weightKg: 70, completed: true });
  clock.advance(65 * 60000);
  db.workouts.finish(s1.id);

  clock.set(T0 + DAY);
  const gone = db.workouts.startEmpty('Discarded one');
  db.workouts.discard(gone.id);

  clock.set(T0 + 2 * DAY);
  const s2 = db.workouts.startEmpty('Leg day');
  const se2 = db.workouts.addExercise(s2.id, squatId);
  db.workouts.updateSet(se2.sets[0]!.id, { reps: 5, weightKg: 100, completed: true });
  const se3 = db.workouts.addExercise(s2.id, benchId);
  db.workouts.updateSet(se3.sets[0]!.id, { reps: 10, weightKg: 50, completed: true });
  db.workouts.updateSet(se3.sets[1]!.id, { reps: 3, weightKg: 80, completed: false });
  clock.advance(45 * 60000);
  db.workouts.finish(s2.id);

  clock.set(T0 + 3 * DAY);
  db.workouts.startEmpty('Still running');
  setClock();
  return { db, older: s1.id, newer: s2.id, benchId, squatId };
}

async function openHistory(db: GymDatabase) {
  await render(<AppRoot database={db} />);
  const tabs = await screen.findAllByLabelText(t('tabs.history'));
  await fireEvent.press(tabs[0]!);
  return screen.findByTestId('screen-history');
}

afterEach(() => {
  setClock();
  jest.restoreAllMocks();
});

describe('History list (FR-17, FR-21)', () => {
  it('shows finished workouts newest first and excludes active and discarded ones', async () => {
    const { db, older, newer } = seed();
    await openHistory(db);
    const rows = await screen.findAllByTestId(/^history-row-/);
    expect(rows.map((r) => r.props.testID)).toEqual([`history-row-${newer}`, `history-row-${older}`]);
    expect(screen.queryByText('Still running')).toBeNull();
    expect(screen.queryByText('Discarded one')).toBeNull();
    const first = within(rows[0]!);
    expect(first.getByText('Leg day')).toBeTruthy();
    expect(first.getByText(/45 min/)).toBeTruthy();
    expect(first.getByText('2 ex · 3 sets')).toBeTruthy();
    expect(within(rows[1]!).getByText(/1 h 05 min/)).toBeTruthy();
  });

  it('shows an empty state without finished workouts', async () => {
    await openHistory(createTestDatabase());
    expect(await screen.findByTestId('history-empty')).toHaveTextContent(t('history.empty'));
  });

  it('pages through long histories (NFR-10)', async () => {
    const db = createTestDatabase();
    const clock = fixedClock(T0);
    setClock(clock);
    for (let i = 0; i < 45; i++) {
      clock.set(T0 + i * DAY);
      const s = db.workouts.startEmpty(`W${i}`);
      clock.advance(60000);
      db.workouts.finish(s.id);
    }
    setClock();
    const spy = jest.spyOn(db.history, 'listSessions');
    await openHistory(db);
    await screen.findAllByTestId(/^history-row-/);
    expect(spy).toHaveBeenCalledWith({ limit: 30 });
    await fireEvent(screen.getByTestId('history-list'), 'onEndReached');
    expect(spy).toHaveBeenLastCalledWith({ limit: 60 });
  });
});

describe('Session detail (FR-21)', () => {
  it('opens from the list and shows sets in lb when the unit is lb', async () => {
    const { db, older } = seed();
    db.settings.update({ unit: 'lb' });
    await openHistory(db);
    await fireEvent.press(await screen.findByTestId(`history-row-${older}`));
    await screen.findByTestId('screen-session-detail');
    expect(screen.getByText('Push day')).toBeTruthy();
    expect(screen.getByText('8 × 132.3 lb')).toBeTruthy();
    expect(screen.getByText('6 × 154.3 lb')).toBeTruthy();
    expect(screen.getByTestId('session-duration')).toHaveTextContent('Duration: 1 h 05 min');
    // completed status is text, not colour only (NFR-6)
    expect(screen.getAllByText(`✓ ${t('set.completed')}`)).toHaveLength(2);
  });

  it('edits a set weight in lb and persists it in kg; edits the note; adds and deletes sets', async () => {
    const { db, older } = seed();
    db.settings.update({ unit: 'lb' });
    await openHistory(db);
    await fireEvent.press(await screen.findByTestId(`history-row-${older}`));
    await fireEvent.press(await screen.findByTestId('session-edit-toggle'));

    const detail = db.history.getSession(older)!;
    const se = detail.exercises[0]!;
    const set0 = se.sets[0]!;
    const weight = screen.getByTestId(`set-${set0.id}-weight`);
    await fireEvent.changeText(weight, '100');
    await fireEvent(weight, 'endEditing');
    expect(db.history.getSession(older)!.exercises[0]!.sets[0]!.weightKg).toBeCloseTo(45.359, 3);

    const reps = screen.getByTestId(`set-${set0.id}-reps`);
    await fireEvent.changeText(reps, '12');
    await fireEvent(reps, 'endEditing');
    expect(db.history.getSession(older)!.exercises[0]!.sets[0]!.reps).toBe(12);

    await fireEvent.press(screen.getByTestId(`set-${set0.id}-completed`));
    expect(db.history.getSession(older)!.exercises[0]!.sets[0]!.completed).toBe(false);

    await fireEvent.press(screen.getByTestId(`add-set-${se.id}`));
    expect(db.history.getSession(older)!.exercises[0]!.sets).toHaveLength(3);
    await fireEvent.press(screen.getByTestId(`set-${set0.id}-delete`));
    const sets = db.history.getSession(older)!.exercises[0]!.sets;
    expect(sets).toHaveLength(2);
    expect(sets.map((s) => s.id)).not.toContain(set0.id);

    const note = screen.getByTestId('session-note-input');
    await fireEvent.changeText(note, 'Felt strong');
    await fireEvent.press(screen.getByTestId('session-edit-toggle'));
    expect(db.history.getSession(older)!.note).toBe('Felt strong');
    expect(screen.getByTestId('session-note')).toHaveTextContent('Felt strong');
  });

  it('removes an exercise from the session after confirmation', async () => {
    const { db, newer } = seed();
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _msg, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    await openHistory(db);
    await fireEvent.press(await screen.findByTestId(`history-row-${newer}`));
    await fireEvent.press(await screen.findByTestId('session-edit-toggle'));
    const se = db.history.getSession(newer)!.exercises[0]!;
    await fireEvent.press(screen.getByTestId(`remove-exercise-${se.id}`));
    expect(db.history.getSession(newer)!.exercises).toHaveLength(1);
  });

  it('deletes a workout only after confirmation (NFR-5) and it disappears from the list', async () => {
    const { db, older, newer } = seed();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await openHistory(db);
    await fireEvent.press(await screen.findByTestId(`history-row-${older}`));
    await fireEvent.press(await screen.findByTestId('session-delete'));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(db.history.getSession(older)).toBeDefined(); // cancelled / not yet confirmed

    const buttons = alert.mock.calls[0]![2]!;
    await fireEvent.press(screen.getByTestId('session-delete'));
    const confirm = alert.mock.calls[1]![2]!.find((b) => b.style === 'destructive')!;
    expect(buttons.some((b) => b.style === 'cancel')).toBe(true);
    await act(() => confirm.onPress!());
    expect(db.history.listSessions().map((s) => s.id)).toEqual([newer]);
    await screen.findByTestId('screen-history');
    expect(screen.queryByTestId(`history-row-${older}`)).toBeNull();
    expect(screen.getByTestId(`history-row-${newer}`)).toBeTruthy();
  });
});

describe('Exercise history (FR-22)', () => {
  it('opens from session detail and lists sessions newest first with bests in the user unit', async () => {
    const { db, newer, older } = seed();
    await openHistory(db);
    await fireEvent.press(await screen.findByTestId(`history-row-${newer}`));
    const benchSe = db.history.getSession(newer)!.exercises[1]!;
    await fireEvent.press(await screen.findByTestId(`session-exercise-name-${benchSe.id}`));
    await screen.findByTestId('screen-exercise-history');

    const entries = screen.getAllByTestId(/^exercise-history-entry-/);
    expect(entries).toHaveLength(2);
    expect(within(entries[0]!).getByText('Leg day')).toBeTruthy();
    expect(within(entries[1]!).getByText('Push day')).toBeTruthy();
    expect(within(entries[1]!).getByText('8 × 60 kg')).toBeTruthy();
    expect(db.history.getExerciseHistory(benchSe.exerciseId).map((e) => e.sessionId)).toEqual([newer, older]);

    // Counted sets only: 80 kg x 3 in the newer session was not completed → excluded.
    expect(screen.getByTestId('best-heaviest')).toHaveTextContent(/6 × 70 kg$/);
    expect(screen.getByTestId('best-1rm')).toHaveTextContent(/84 kg$/); // 70 * (1 + 6/30)
    expect(screen.getByTestId('best-reps')).toHaveTextContent(/10 × 50 kg$/);
  });

  it('shows bests in lb; exercises without history have no bests', async () => {
    const { db, newer, squatId } = seed();
    db.settings.update({ unit: 'lb' });
    await openHistory(db);
    await fireEvent.press(await screen.findByTestId(`history-row-${newer}`));
    const squatSe = db.history.getSession(newer)!.exercises[0]!;
    expect(squatSe.exerciseId).toBe(squatId);
    await fireEvent.press(await screen.findByTestId(`session-exercise-name-${squatSe.id}`));
    await screen.findByTestId('screen-exercise-history');
    expect(screen.getByTestId('best-heaviest')).toHaveTextContent(/5 × 220.5 lb$/);
    expect(screen.getByTestId('best-1rm')).toHaveTextContent(/257.2 lb$/); // 100 * (1 + 5/30) kg
    expect(screen.getAllByText('5 × 220.5 lb').length).toBeGreaterThan(0);
    const unused = db.exercises.list()[5]!.id;
    expect(computeExerciseBests(db.history.getExerciseHistory(unused))).toBeNull();
  });
});
