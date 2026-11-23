import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AppProviders } from '@/AppProviders';
import { MemoryStorage, createAppStore, selectHistory, selectSession, type AppStore } from '@/store';
import { HistoryScreen } from '../HistoryScreen';
import { WorkoutDetailScreen } from '../WorkoutDetailScreen';
import { ExerciseHistoryScreen } from '../ExerciseHistoryScreen';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => mockRouter,
  Stack: { Screen: () => null },
}));

type SetSpec = [reps: number, kg: number, completed?: boolean];
interface WorkoutSpec {
  name?: string;
  start: string;
  minutes: number;
  exercises: Array<{ id: string; sets: SetSpec[] }>;
  notes?: string;
}

function addWorkout(store: AppStore, spec: WorkoutSpec): string {
  const a = store.getState().actions;
  const s = a.startEmptyWorkout(spec.name ? { name: spec.name } : {});
  for (const ex of spec.exercises) a.addSessionExercise(s.id, ex.id, { setCount: ex.sets.length });
  const cur = store.getState().data.sessions[s.id]!;
  cur.exercises.forEach((se, i) => {
    const sets = spec.exercises[i]!.sets;
    se.sets.forEach((set, j) => {
      const [reps, weightKg, completed = true] = sets[j]!;
      a.updateSet(s.id, se.id, set.id, { reps, weightKg });
      a.setSetCompleted(s.id, se.id, set.id, completed);
    });
  });
  if (spec.notes) a.setWorkoutNotes(s.id, spec.notes);
  a.finishWorkout(s.id);
  const startMs = Date.parse(spec.start);
  a.setWorkoutTimes(s.id, { startedAt: startMs, endedAt: startMs + spec.minutes * 60_000 });
  return s.id;
}

async function makeStore() {
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0 });
  await store.getState().actions.hydrate();
  return store;
}

async function renderWith(store: AppStore, ui: React.ReactElement) {
  await render(<AppProviders store={store}>{ui}</AppProviders>);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('HistoryScreen (FR-17, FR-21)', () => {
  it('shows an empty state without workouts', async () => {
    const store = await makeStore();
    await renderWith(store, <HistoryScreen />);
    expect(await screen.findByTestId('history-empty')).toBeTruthy();
    expect(screen.getByText('No workouts yet')).toBeTruthy();
  });

  it('lists finished workouts newest first with name, duration, exercise and set counts', async () => {
    const store = await makeStore();
    const older = addWorkout(store, {
      name: 'Push Day',
      start: '2026-01-05T10:00:00Z',
      minutes: 45,
      exercises: [{ id: 'bi-bench-press', sets: [[8, 80], [8, 80], [6, 85]] }],
    });
    const newer = addWorkout(store, {
      start: '2026-01-08T10:00:00Z',
      minutes: 65,
      exercises: [
        { id: 'bi-bench-press', sets: [[5, 90]] },
        { id: 'bi-push-up', sets: [[20, 0], [15, 0]] },
      ],
    });
    // an active (unfinished) workout is not part of history
    store.getState().actions.startEmptyWorkout({ name: 'Running' });

    await renderWith(store, <HistoryScreen />);
    const list = await screen.findByTestId('history-list');
    const rows = within(list).getAllByTestId(/^history-row-/);
    expect(rows.map((r) => r.props.testID)).toEqual([`history-row-${newer}`, `history-row-${older}`]);

    const newerRow = within(rows[0]!);
    expect(newerRow.getByText('Workout')).toBeTruthy();
    expect(newerRow.getByText(/1:05:00 · 2 exercises · 3 sets/)).toBeTruthy();
    const olderRow = within(rows[1]!);
    expect(olderRow.getByText('Push Day')).toBeTruthy();
    expect(olderRow.getByText(/45:00 · 1 exercise · 3 sets/)).toBeTruthy();
    expect(screen.queryByText('Running')).toBeNull();

    await fireEvent.press(rows[1]!);
    expect(mockRouter.push).toHaveBeenCalledWith(`/workout/${older}`);
  });
});

describe('WorkoutDetailScreen (FR-21, NFR-5)', () => {
  async function setup() {
    const store = await makeStore();
    const id = addWorkout(store, {
      name: 'Leg Day',
      start: '2026-02-02T08:00:00Z',
      minutes: 50,
      notes: 'Felt strong',
      exercises: [
        { id: 'bi-bench-press', sets: [[8, 80], [6, 85, false]] },
        { id: 'bi-push-up', sets: [[20, 0]] },
      ],
    });
    await renderWith(store, <WorkoutDetailScreen sessionId={id} />);
    await screen.findByTestId('screen-workout-detail');
    const session = () => selectSession(id)(store.getState());
    return { store, id, session };
  }

  it('shows exercises with sets, notes and duration', async () => {
    const { session } = await setup();
    expect(screen.getByText('Leg Day')).toBeTruthy();
    expect(screen.getByTestId('workout-duration')).toHaveTextContent('50:00');
    expect(screen.getByTestId('workout-notes')).toHaveTextContent('Felt strong');
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.getByText('Push-Up')).toBeTruthy();
    const firstSet = session()!.exercises[0]!.sets[0]!;
    expect(screen.getByTestId(`set-row-${firstSet.id}`)).toHaveTextContent(/1\. 8 × 80 kg/);
    expect(screen.getByText('2. 6 × 85 kg')).toBeTruthy();
    expect(screen.getByLabelText('2. 6 × 85 kg, not done')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('History of Bench Press'));
    expect(mockRouter.push).toHaveBeenCalledWith('/exercise/bi-bench-press');
  });

  it('edits a set, adds and deletes sets, changes notes/times and saves', async () => {
    const { session, id } = await setup();
    const se = session()!.exercises[0]!;
    const set = se.sets[0]!;
    const startBefore = Date.parse(session()!.startedAt);

    await fireEvent.press(screen.getByTestId('workout-edit'));
    await fireEvent.changeText(screen.getByTestId(`set-reps-${set.id}`), '10');
    await fireEvent.changeText(screen.getByTestId(`set-weight-${set.id}`), '82.5');
    expect(session()!.exercises[0]!.sets[0]).toMatchObject({ reps: 10, weightKg: 82.5 });

    await fireEvent.changeText(screen.getByTestId(`set-weight-${set.id}`), 'abc');
    expect(screen.getByText('Please enter a valid value.')).toBeTruthy();
    expect(session()!.exercises[0]!.sets[0]!.weightKg).toBe(82.5);

    await fireEvent.press(screen.getByTestId(`set-completed-${se.sets[1]!.id}`));
    expect(session()!.exercises[0]!.sets[1]!.completed).toBe(true);

    await fireEvent.press(screen.getByTestId(`exercise-add-set-${se.id}`));
    expect(session()!.exercises[0]!.sets).toHaveLength(3);
    await fireEvent.press(screen.getByLabelText('Delete set 3'));
    expect(session()!.exercises[0]!.sets).toHaveLength(2);

    await fireEvent.press(screen.getByTestId('workout-start-earlier'));
    expect(Date.parse(session()!.startedAt)).toBe(startBefore - 15 * 60_000);
    await fireEvent.press(screen.getByTestId('workout-duration-longer'));
    expect(screen.getByTestId('workout-duration')).toHaveTextContent('55:00');

    await fireEvent.changeText(screen.getByTestId('workout-notes-input'), 'Edited notes');
    await fireEvent.press(screen.getByTestId('workout-add-exercise'));
    expect(mockRouter.push).toHaveBeenCalledWith(`/exercises?sessionId=${id}`);

    await fireEvent.press(screen.getByTestId('workout-edit-save'));
    expect(session()!.notes).toBe('Edited notes');
    expect(screen.getByTestId('workout-notes')).toHaveTextContent('Edited notes');
    expect(screen.getByText('1. 10 × 82.5 kg')).toBeTruthy();
  });

  it('cancel restores the workout as it was before editing', async () => {
    const { session } = await setup();
    const before = session()!;
    await fireEvent.press(screen.getByTestId('workout-edit'));
    await fireEvent.changeText(screen.getByTestId(`set-reps-${before.exercises[0]!.sets[0]!.id}`), '3');
    expect(session()!.exercises[0]!.sets[0]!.reps).toBe(3);
    await fireEvent.press(screen.getByTestId('workout-edit-cancel'));
    expect(session()!.exercises).toEqual(before.exercises);
    expect(screen.getByTestId('workout-edit')).toBeTruthy();
  });

  it('removes an exercise after confirmation', async () => {
    const { session } = await setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await fireEvent.press(screen.getByTestId('workout-edit'));
    await fireEvent.press(screen.getByLabelText('Remove Push-Up'));
    await waitFor(() => expect(session()!.exercises).toHaveLength(1));
    expect(alert).toHaveBeenCalledWith('Remove Push-Up?', expect.any(String), expect.any(Array), expect.anything());
    alert.mockRestore();
  });

  it('does not delete when the confirmation is cancelled', async () => {
    const { store } = await setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[0]?.onPress?.());
    await fireEvent.press(screen.getByTestId('workout-delete'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(selectHistory(store.getState())).toHaveLength(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('deletes after confirmation and can be undone', async () => {
    const { store, session } = await setup();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await fireEvent.press(screen.getByTestId('workout-delete'));
    await waitFor(() => expect(selectHistory(store.getState())).toHaveLength(0));
    expect(alert).toHaveBeenCalledWith('Delete this workout?', expect.any(String), expect.any(Array), expect.anything());
    expect(mockRouter.back).toHaveBeenCalled();
    expect(await screen.findByTestId('workout-detail-missing')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Undo'));
    expect(selectHistory(store.getState())).toHaveLength(1);
    expect(session()!.name).toBe('Leg Day');
    alert.mockRestore();
  });
});

describe('ExerciseHistoryScreen (FR-22)', () => {
  it('shows an empty state for an exercise never done', async () => {
    const store = await makeStore();
    await renderWith(store, <ExerciseHistoryScreen exerciseId="bi-bench-press" />);
    expect(await screen.findByTestId('exercise-history-empty')).toBeTruthy();
    expect(screen.queryByTestId('exercise-bests')).toBeNull();
  });

  it('lists every workout with the exercise (sets, top set, 1RM, volume) and personal bests', async () => {
    const store = await makeStore();
    const w1 = addWorkout(store, {
      start: '2026-03-01T10:00:00Z',
      minutes: 40,
      exercises: [{ id: 'bi-bench-press', sets: [[10, 60], [8, 70]] }],
    });
    const w2 = addWorkout(store, {
      name: 'Heavy',
      start: '2026-03-08T10:00:00Z',
      minutes: 40,
      exercises: [
        { id: 'bi-bench-press', sets: [[5, 90], [12, 50]] },
        { id: 'bi-push-up', sets: [[30, 0]] },
      ],
    });
    addWorkout(store, { start: '2026-03-10T10:00:00Z', minutes: 30, exercises: [{ id: 'bi-push-up', sets: [[25, 0]] }] });

    await renderWith(store, <ExerciseHistoryScreen exerciseId="bi-bench-press" />);
    await screen.findByTestId('screen-exercise-history');
    expect(screen.getByText('Bench Press')).toBeTruthy();

    const list = screen.getByTestId('exercise-history-list');
    const entries = within(list).getAllByTestId(/^exercise-entry-/);
    expect(entries.map((e) => e.props.testID)).toEqual([`exercise-entry-${w2}`, `exercise-entry-${w1}`]);

    const e2 = within(entries[0]!);
    expect(e2.getByText('1. 5 × 90 kg')).toBeTruthy();
    expect(e2.getByText('2. 12 × 50 kg')).toBeTruthy();
    expect(e2.getByText('Top set: 5 × 90 kg')).toBeTruthy();
    // Epley: 90 * (1 + 5/30) = 105; volume 5*90 + 12*50 = 1050
    expect(e2.getByText(/Est\. 1RM: 105 kg/)).toBeTruthy();
    expect(e2.getByText(/Volume: 1050 kg/)).toBeTruthy();
    const e1 = within(entries[1]!);
    expect(e1.getByText('Top set: 8 × 70 kg')).toBeTruthy();
    expect(e1.getByText(/Volume: 1160 kg/)).toBeTruthy();

    expect(screen.getByTestId('best-heaviest')).toHaveTextContent('90 kg');
    expect(screen.getByTestId('best-reps')).toHaveTextContent('12');
    expect(screen.getByTestId('best-onerm')).toHaveTextContent('105 kg');
    expect(screen.getByTestId('best-setvolume')).toHaveTextContent('600 kg');
    expect(screen.getByTestId('best-sessionvolume')).toHaveTextContent('1160 kg');

    await fireEvent.press(e2.getByRole('link'));
    expect(mockRouter.push).toHaveBeenCalledWith(`/workout/${w2}`);
  });

  it('shows weights in the user unit (FR-33)', async () => {
    const store = await makeStore();
    addWorkout(store, { start: '2026-03-01T10:00:00Z', minutes: 40, exercises: [{ id: 'bi-bench-press', sets: [[5, 100]] }] });
    store.getState().actions.updateSettings({ units: 'lb' });
    await renderWith(store, <ExerciseHistoryScreen exerciseId="bi-bench-press" />);
    expect(await screen.findByText('1. 5 × 220.5 lb')).toBeTruthy();
    expect(screen.getByTestId('best-heaviest')).toHaveTextContent('220.5 lb');
  });
});
