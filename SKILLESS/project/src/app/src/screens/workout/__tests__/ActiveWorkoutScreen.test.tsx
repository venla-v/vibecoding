import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { restTimer } from '@/features/workout/restTimer';
import { MemoryStorage, selectActiveSession, selectTemplates, type AppStore } from '@/store';
import { ActiveWorkoutScreen } from '../ActiveWorkoutScreen';
import { BENCH, SQUAT, answerConfirm, makeStore, renderWith, seedFinished } from '../testUtils';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => mockRouter,
  Stack: { Screen: () => null },
}));

afterEach(() => {
  restTimer.stop();
  jest.restoreAllMocks();
  jest.clearAllMocks();
  jest.useRealTimers();
});

const active = (store: AppStore) => selectActiveSession(store.getState())!;

/** Store with one finished bench session (80x8, 80x6) and an active workout containing bench. */
async function setupWithHistory(opts: { storage?: MemoryStorage } = {}) {
  const ctx = await makeStore(opts);
  seedFinished(ctx.store, ctx.clock, BENCH, [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 6 }]);
  const a = ctx.store.getState().actions;
  const s = a.startEmptyWorkout();
  a.addSessionExercise(s.id, BENCH); // what the exercise picker does (pre-filled, FR-19)
  return { ...ctx, sessionId: s.id };
}

describe('ActiveWorkoutScreen', () => {
  it('shows "no active workout" when nothing is running', async () => {
    const { store } = await makeStore();
    await renderWith(store, <ActiveWorkoutScreen />);
    expect(screen.getByText('No workout in progress')).toBeTruthy();
  });

  it('shows last time results and pre-filled set values (FR-18, FR-19)', async () => {
    const { store } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.getByTestId('exercise-last-1')).toHaveTextContent(/Last time \(.+\): 80 kg × 8, 80 kg × 6/);
    expect(screen.getByTestId('set-weight-1').props.value).toBe('80');
    expect(screen.getByTestId('set-reps-1').props.value).toBe('8');
    expect(screen.getByTestId('set-reps-2').props.value).toBe('6');
    expect(screen.getByTestId('workout-progress')).toHaveTextContent('0 of 2 sets done');
  });

  it('shows "first time" when there is no history', async () => {
    const { store } = await makeStore();
    const s = store.getState().actions.startEmptyWorkout();
    store.getState().actions.addSessionExercise(s.id, SQUAT);
    await renderWith(store, <ActiveWorkoutScreen />);
    expect(screen.getByTestId('exercise-last-1')).toHaveTextContent('First time — no previous results');
  });

  it('toggles a set completed with an accessible checkbox (FR-10)', async () => {
    const { store } = await setupWithHistory();
    store.getState().actions.updateSettings({ restTimerSeconds: 0 });
    await renderWith(store, <ActiveWorkoutScreen />);
    const box = screen.getByRole('checkbox', { name: 'Set 1 done' });
    expect(box).not.toBeChecked();
    await fireEvent.press(box);
    expect(active(store).exercises[0]!.sets[0]!.completed).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'Set 1 done' })).toBeChecked();
    expect(screen.getByText('Done')).toBeTruthy(); // state as text, not only colour
    expect(screen.queryByTestId('rest-timer')).toBeNull(); // rest timer disabled (0 s)
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Set 1 done' }));
    expect(active(store).exercises[0]!.sets[0]!.completed).toBe(false);
  });

  it('edits weight and reps by typing and steppers (FR-9, NFR-1)', async () => {
    const { store } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    await fireEvent.changeText(screen.getByTestId('set-weight-1'), '82.5');
    expect(active(store).exercises[0]!.sets[0]!.weightKg).toBe(82.5);
    await fireEvent.press(screen.getByLabelText('Increase Set 1 reps'));
    expect(active(store).exercises[0]!.sets[0]!.reps).toBe(9);
    await fireEvent.press(screen.getByLabelText('Increase Set 2 weight'));
    expect(active(store).exercises[0]!.sets[1]!.weightKg).toBe(82.5);
    expect(screen.getByTestId('set-weight-2').props.value).toBe('82.5');
    await fireEvent.changeText(screen.getByTestId('set-reps-1'), 'x');
    expect(screen.getByText('Please enter a valid value.')).toBeTruthy();
    expect(active(store).exercises[0]!.sets[0]!.reps).toBe(9);
  });

  it('adds a set copying the previous one, deletes a set and undoes the delete (FR-9, NFR-5)', async () => {
    const { store } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    await fireEvent.press(screen.getByTestId('exercise-add-set-1'));
    let sets = active(store).exercises[0]!.sets;
    expect(sets).toHaveLength(3);
    expect(sets[2]).toMatchObject({ weightKg: 80, reps: 6 });

    const deletedId = sets[0]!.id;
    await fireEvent.press(screen.getByRole('button', { name: 'Delete set 1' }));
    expect(active(store).exercises[0]!.sets.map((s) => s.id)).not.toContain(deletedId);
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    sets = active(store).exercises[0]!.sets;
    expect(sets).toHaveLength(3);
    expect(sets[0]!.id).toBe(deletedId);
  });

  it('reorders and removes exercises (FR-8)', async () => {
    const { store, sessionId } = await setupWithHistory();
    store.getState().actions.addSessionExercise(sessionId, SQUAT);
    await renderWith(store, <ActiveWorkoutScreen />);
    expect(screen.getByRole('button', { name: 'Move Bench Press up' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Move Squat up' }));
    expect(active(store).exercises.map((e) => e.exerciseId)).toEqual([SQUAT, BENCH]);
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Squat' }));
    expect(active(store).exercises.map((e) => e.exerciseId)).toEqual([BENCH]);
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(active(store).exercises.map((e) => e.exerciseId)).toEqual([SQUAT, BENCH]);
  });

  it('opens the exercise picker for this session', async () => {
    const { store, sessionId } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    await fireEvent.press(screen.getByTestId('workout-add-exercise'));
    expect(mockRouter.push).toHaveBeenCalledWith(`/exercises?sessionId=${sessionId}`);
  });

  it('saves workout and exercise notes (FR-16)', async () => {
    const { store } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    await fireEvent.changeText(screen.getByTestId('workout-note'), 'Felt strong');
    expect(active(store).notes).toBe('Felt strong');
    await fireEvent.press(screen.getByTestId('exercise-add-note-1'));
    await fireEvent.changeText(screen.getByLabelText('Note for Bench Press'), 'Pause reps');
    expect(active(store).exercises[0]!.notes).toBe('Pause reps');
  });

  it('shows a PR badge with text when a completed set beats the previous best (FR-20)', async () => {
    const { store } = await setupWithHistory();
    store.getState().actions.updateSettings({ restTimerSeconds: 0 });
    await renderWith(store, <ActiveWorkoutScreen />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Set 2 done' }));
    expect(screen.queryByTestId('set-pr-2')).toBeNull(); // 80x6 is no record
    await fireEvent.changeText(screen.getByTestId('set-weight-1'), '85');
    expect(screen.queryByTestId('set-pr-1')).toBeNull(); // not completed yet
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Set 1 done' }));
    const badge = screen.getByTestId('set-pr-1');
    expect(badge).toHaveTextContent(/PR/);
    expect(badge.props.accessibilityLabel).toMatch(/^Personal record: heaviest weight/);
  });

  it('runs the rest timer after completing a set: countdown, +15 s, skip (FR-15)', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-17T10:00:00Z') });
    const { store } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Set 1 done' }));
    expect(screen.getByTestId('rest-timer-time')).toHaveTextContent('Rest 1:30');
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId('rest-timer-time')).toHaveTextContent('Rest 1:00');
    await fireEvent.press(screen.getByTestId('rest-timer-add'));
    expect(screen.getByTestId('rest-timer-time')).toHaveTextContent('Rest 1:15');
    await fireEvent.press(screen.getByTestId('rest-timer-skip'));
    expect(screen.queryByTestId('rest-timer')).toBeNull();

    // Runs out by itself.
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Set 2 done' }));
    expect(screen.getByTestId('rest-timer')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(91_000);
    });
    expect(screen.queryByTestId('rest-timer')).toBeNull();
  });

  it('shows live elapsed time since the start (FR-11)', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-17T10:00:00Z') });
    const { store } = await makeStore();
    store.getState().actions.startEmptyWorkout();
    await renderWith(store, <ActiveWorkoutScreen />);
    expect(screen.getByTestId('workout-elapsed')).toHaveTextContent('0:00');
    await act(async () => {
      jest.advanceTimersByTime(65_000);
    });
    expect(screen.getByTestId('workout-elapsed')).toHaveTextContent('1:05');
  });

  it('finishes a template workout: saved with end time and duration, opens detail (FR-11, FR-12)', async () => {
    const { store, clock } = await makeStore();
    const tpl = store.getState().actions.createTemplate('Legs', [SQUAT]);
    const s = store.getState().actions.startWorkoutFromTemplate(tpl.id);
    clock.now += 45 * 60_000;
    await renderWith(store, <ActiveWorkoutScreen />);
    answerConfirm(true);
    await fireEvent.press(screen.getByTestId('workout-finish'));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith(`/workout/${s.id}`));
    const saved = store.getState().data.sessions[s.id]!;
    expect(saved.endedAt).toBeDefined();
    expect(Date.parse(saved.endedAt!) - Date.parse(saved.startedAt)).toBe(45 * 60_000);
    expect(selectActiveSession(store.getState())).toBeUndefined();
  });

  it('does not finish when the confirmation is cancelled', async () => {
    const { store } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    answerConfirm(false);
    await fireEvent.press(screen.getByTestId('workout-finish'));
    expect(active(store)).toBeDefined();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('after finishing an empty-started workout offers "Save as template" (FR-14)', async () => {
    const { store, sessionId } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    answerConfirm(true);
    await fireEvent.press(screen.getByTestId('workout-finish'));
    expect(await screen.findByTestId('screen-workout-finished')).toBeTruthy();
    expect(store.getState().data.sessions[sessionId]!.endedAt).toBeDefined();
    await fireEvent.changeText(screen.getByTestId('template-name-input'), 'My bench day');
    await fireEvent.press(screen.getByTestId('template-save'));
    const tpl = selectTemplates(store.getState()).find((x) => x.name === 'My bench day');
    expect(tpl?.exercises.map((e) => e.exerciseId)).toEqual([BENCH]);
    expect(screen.queryByTestId('template-save')).toBeNull();
    await fireEvent.press(screen.getByTestId('workout-view'));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/workout/${sessionId}`);
  });

  it('saves the running workout as a template from the menu action (FR-14)', async () => {
    const { store } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    await fireEvent.press(screen.getByTestId('workout-save-template'));
    await fireEvent.changeText(screen.getByTestId('template-name-input'), 'Bench only');
    await fireEvent.press(screen.getByTestId('template-save'));
    expect(selectTemplates(store.getState()).map((x) => x.name)).toContain('Bench only');
    expect(active(store)).toBeDefined(); // still running
  });

  it('discards only after confirmation and can be undone (FR-12, NFR-5)', async () => {
    const { store, sessionId } = await setupWithHistory();
    await renderWith(store, <ActiveWorkoutScreen />);
    const spy = answerConfirm(false);
    await fireEvent.press(screen.getByTestId('workout-discard'));
    expect(spy).toHaveBeenCalledWith('Discard this workout?', expect.any(String), expect.any(Array), expect.any(Object));
    expect(active(store)?.id).toBe(sessionId);

    spy.mockRestore();
    answerConfirm(true);
    await fireEvent.press(screen.getByTestId('workout-discard'));
    await waitFor(() => expect(selectActiveSession(store.getState())).toBeUndefined());
    expect(store.getState().data.sessions[sessionId]!.deleted).toBe(true);
    expect(mockRouter.back).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(active(store)?.id).toBe(sessionId);
  });

  it('restores the unfinished workout after an app restart (FR-13, NFR-13)', async () => {
    const storage = new MemoryStorage();
    const first = await setupWithHistory({ storage });
    const a = first.store.getState().actions;
    const se = active(first.store).exercises[0]!;
    a.updateSet(first.sessionId, se.id, se.sets[0]!.id, { weightKg: 90 });
    a.setSetCompleted(first.sessionId, se.id, se.sets[0]!.id, true);
    await a.flush();

    // "Restart": a new store reading the same storage.
    const { store } = await makeStore({ storage });
    expect(active(store).id).toBe(first.sessionId);
    await renderWith(store, <ActiveWorkoutScreen />);
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.getByTestId('set-weight-1').props.value).toBe('90');
    expect(screen.getByRole('checkbox', { name: 'Set 1 done' })).toBeChecked();
  });
});
