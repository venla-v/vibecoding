import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppProviders } from '@/AppProviders';
import { MemoryStorage, createAppStore, selectTemplate, selectExercises, type AppStore } from '@/store';
import { ExercisePickerScreen } from '../ExercisePickerScreen';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => mockRouter,
  Stack: { Screen: () => null },
}));

type Props = { templateId?: string; sessionId?: string };

async function setup(prepare?: (store: AppStore) => Props) {
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0 });
  await store.getState().actions.hydrate();
  const props = prepare?.(store) ?? {};
  await render(
    <AppProviders store={store}>
      <ExercisePickerScreen {...props} />
    </AppProviders>,
  );
  await screen.findByTestId('screen-exercises');
  return store;
}

beforeEach(() => jest.clearAllMocks());

describe('ExercisePickerScreen', () => {
  it('lists the built-in library and searches by name (FR-1)', async () => {
    await setup();
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.getByText('Squat')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('exercise-search'), 'bench');
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.queryByText('Squat')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('exercise-search'), 'zzzz');
    expect(screen.getByTestId('exercise-empty')).toBeTruthy();
    expect(screen.getByTestId('exercise-count')).toHaveTextContent('0 exercises');
  });

  it('filters by muscle group with accessible radio chips (FR-1)', async () => {
    await setup();
    await fireEvent.press(screen.getByTestId('exercise-filter-chest'));
    expect(screen.getByTestId('exercise-filter-chest')).toBeSelected();
    expect(screen.getByText('Bench Press')).toBeTruthy();
    expect(screen.queryByText('Squat')).toBeNull();
    await fireEvent.press(screen.getByTestId('exercise-filter-all'));
    expect(screen.getByText('Squat')).toBeTruthy();
  });

  it('adds a custom exercise and shows validation errors (FR-2)', async () => {
    const store = await setup();
    await fireEvent.press(screen.getByTestId('custom-open'));
    await fireEvent.press(screen.getByTestId('custom-save'));
    expect(screen.getByText('Please enter a name.')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('custom-name'), 'bench press');
    await fireEvent.press(screen.getByTestId('custom-save'));
    expect(screen.getByText('Please choose a muscle group.')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('custom-group-chest'));
    await fireEvent.press(screen.getByTestId('custom-save'));
    expect(screen.getByText('That name is already used.')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('custom-name'), 'Landmine Press');
    await fireEvent.press(screen.getByTestId('custom-save'));
    const custom = selectExercises(store.getState()).find((e) => e.name === 'Landmine Press');
    expect(custom).toMatchObject({ muscleGroup: 'chest', builtIn: false });
    expect(screen.getByText('Landmine Press')).toBeTruthy();
    expect(screen.getByLabelText('Landmine Press, Chest · Custom')).toBeTruthy();
  });

  it('browses: tapping an exercise opens its history', async () => {
    await setup();
    await fireEvent.press(screen.getByText('Squat'));
    expect(mockRouter.push).toHaveBeenCalledWith(expect.stringMatching(/^\/exercise\/bi-/));
  });

  it('multi-selects exercises and adds them to a template', async () => {
    let templateId = '';
    const store = await setup((s) => {
      templateId = s.getState().actions.createTemplate('Push').id;
      return { templateId };
    });
    expect(screen.getByTestId('picker-add-selected')).toBeDisabled();
    await fireEvent.press(screen.getByText('Bench Press'));
    await fireEvent.press(screen.getByText('Squat'));
    const row = screen.getByLabelText(/^Bench Press, Chest/);
    expect(row).toBeChecked();
    await fireEvent.press(screen.getByText('Squat')); // unselect
    expect(screen.getByTestId('picker-add-selected')).toHaveTextContent(/Add 1 exercise$/);
    await fireEvent.press(screen.getByTestId('picker-add-selected'));
    const tpl = selectTemplate(templateId)(store.getState())!;
    expect(tpl.exercises.map((e) => e.exerciseId)).toHaveLength(1);
    expect(selectExercises(store.getState()).find((e) => e.id === tpl.exercises[0]!.exerciseId)?.name).toBe('Bench Press');
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('adds exercises to a workout session (pre-filled by the store)', async () => {
    let sessionId = '';
    const store = await setup((s) => {
      sessionId = s.getState().actions.startEmptyWorkout().id;
      return { sessionId };
    });
    await fireEvent.press(screen.getByText('Deadlift'));
    await fireEvent.press(screen.getByTestId('picker-add-selected'));
    const session = store.getState().data.sessions[sessionId]!;
    expect(session.exercises).toHaveLength(1);
    expect(session.exercises[0]!.sets.length).toBeGreaterThan(0);
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
