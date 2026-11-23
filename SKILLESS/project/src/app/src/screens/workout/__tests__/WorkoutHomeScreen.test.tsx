import { fireEvent, screen } from '@testing-library/react-native';
import { selectActiveSession } from '@/store';
import { WorkoutHomeScreen } from '../WorkoutHomeScreen';
import { BENCH, makeStore, renderWith, seedFinished } from '../testUtils';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => mockRouter,
  Stack: { Screen: () => null },
}));

beforeEach(() => jest.clearAllMocks());

describe('WorkoutHomeScreen', () => {
  it('starts an empty workout and opens the active screen (FR-7)', async () => {
    const { store } = await makeStore();
    await renderWith(store, <WorkoutHomeScreen />);
    expect(screen.getByText('No templates yet. Create one in the Templates tab.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('workout-start-empty'));
    const active = selectActiveSession(store.getState());
    expect(active).toBeDefined();
    expect(active!.exercises).toHaveLength(0);
    expect(mockRouter.push).toHaveBeenCalledWith('/workout/active');
  });

  it('quick-starts a template with sets pre-filled from history (FR-7, FR-19)', async () => {
    const { store, clock } = await makeStore();
    seedFinished(store, clock, BENCH, [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 6 }]);
    const tpl = store.getState().actions.createTemplate('Push day', [BENCH]);
    await renderWith(store, <WorkoutHomeScreen />);
    expect(screen.getByText('1 exercise')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`workout-template-${tpl.id}`));
    const active = selectActiveSession(store.getState())!;
    expect(active.templateId).toBe(tpl.id);
    expect(active.exercises[0]!.sets.slice(0, 2).map((s) => [s.weightKg, s.reps])).toEqual([
      [80, 8],
      [80, 6],
    ]);
    expect(active.exercises[0]!.sets[0]).toMatchObject({ weightKg: 80, reps: 8 });
    expect(mockRouter.push).toHaveBeenCalledWith('/workout/active');
  });

  it('shows a prominent resume card when a workout is unfinished (FR-13)', async () => {
    const { store } = await makeStore();
    store.getState().actions.startEmptyWorkout({ name: 'Evening' });
    await renderWith(store, <WorkoutHomeScreen />);
    expect(screen.getByText('Workout in progress')).toBeTruthy();
    expect(screen.getByText('Evening')).toBeTruthy();
    expect(screen.queryByTestId('workout-start-empty')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Resume workout' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/workout/active');
  });

  it('shows the ACTIVE_WORKOUT_EXISTS message if a workout was started elsewhere meanwhile', async () => {
    const { store } = await makeStore();
    await renderWith(store, <WorkoutHomeScreen />);
    // Simulate a race: the store already has an active workout when the start button is handled.
    const start = store.getState().actions.startEmptyWorkout;
    store.getState().actions.startEmptyWorkout = () => {
      start();
      return start();
    };
    await fireEvent.press(screen.getByTestId('workout-start-empty'));
    expect(screen.getByText('A workout is already in progress. Finish or discard it first.')).toBeTruthy();
    expect(screen.getByTestId('workout-resume')).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});
