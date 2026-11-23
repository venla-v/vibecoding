import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppProviders } from '@/AppProviders';
import { MemoryStorage, createAppStore, selectTemplate, type AppStore } from '@/store';
import { TemplateEditorScreen } from '../TemplateEditorScreen';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => mockRouter,
  Stack: { Screen: () => null },
}));

const BENCH = 'bi-bench-press';
const SQUAT = 'bi-squat';
const DEADLIFT = 'bi-deadlift';

async function setup(exerciseIds: string[], prepare?: (store: AppStore) => void) {
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0 });
  await store.getState().actions.hydrate();
  prepare?.(store);
  const id = store.getState().actions.createTemplate('Full body', exerciseIds).id;
  await render(
    <AppProviders store={store}>
      <TemplateEditorScreen templateId={id} />
    </AppProviders>,
  );
  await screen.findByTestId('screen-template-editor');
  const tpl = () => selectTemplate(id)(store.getState())!;
  return { store, id, tpl };
}

beforeEach(() => jest.clearAllMocks());

describe('TemplateEditorScreen', () => {
  it('renames the template and validates the name (FR-6)', async () => {
    const { tpl } = await setup([]);
    expect(screen.getByTestId('editor-no-exercises')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('editor-name'), '   ');
    await fireEvent(screen.getByTestId('editor-name'), 'blur');
    expect(screen.getByText('Please enter a name.')).toBeTruthy();
    expect(tpl().name).toBe('Full body');
    await fireEvent.changeText(screen.getByTestId('editor-name'), 'Upper body');
    await fireEvent(screen.getByTestId('editor-name'), 'submitEditing');
    expect(tpl().name).toBe('Upper body');
  });

  it('opens the picker to add exercises (FR-3/FR-4)', async () => {
    const { id } = await setup([]);
    await fireEvent.press(screen.getByTestId('editor-add-exercises'));
    expect(mockRouter.push).toHaveBeenCalledWith(`/exercises?templateId=${id}`);
  });

  it('reorders with accessible up/down buttons and removes with undo (FR-4, NFR-5)', async () => {
    const { tpl } = await setup([BENCH, SQUAT, DEADLIFT]);
    const order = () => tpl().exercises.map((e) => e.exerciseId);
    expect(screen.getByLabelText('Move Bench Press up')).toBeDisabled();
    expect(screen.getByLabelText('Move Deadlift down')).toBeDisabled();

    await fireEvent.press(screen.getByLabelText('Move Squat up'));
    expect(order()).toEqual([SQUAT, BENCH, DEADLIFT]);
    expect(screen.getByTestId('editor-exercise-name-0')).toHaveTextContent('Squat');
    await fireEvent.press(screen.getByLabelText('Move Squat down'));
    await fireEvent.press(screen.getByLabelText('Move Squat down'));
    expect(order()).toEqual([BENCH, DEADLIFT, SQUAT]);

    await fireEvent.changeText(screen.getByTestId('editor-sets-1'), '5');
    await fireEvent.press(screen.getByLabelText('Remove Deadlift'));
    expect(order()).toEqual([BENCH, SQUAT]);
    expect(screen.getByText('Deadlift removed')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Undo'));
    expect(order()).toEqual([BENCH, DEADLIFT, SQUAT]);
    expect(tpl().exercises[1]!.plannedSets).toBe(5);
  });

  it('edits planned sets and optional target reps/weight in the user unit (FR-5, FR-33)', async () => {
    const { tpl } = await setup([BENCH], (s) => s.getState().actions.updateSettings({ units: 'lb' }));
    const te = () => tpl().exercises[0]!;
    expect(screen.getByTestId('editor-sets-0')).toHaveProp('value', '3');

    await fireEvent.press(screen.getByLabelText('Increase Sets'));
    expect(te().plannedSets).toBe(4);
    expect(screen.getByTestId('editor-sets-0')).toHaveProp('value', '4');
    await fireEvent.changeText(screen.getByTestId('editor-sets-0'), '0');
    expect(screen.getByText('Please enter a valid value.')).toBeTruthy();
    expect(te().plannedSets).toBe(4);

    await fireEvent.changeText(screen.getByTestId('editor-reps-0'), '8');
    expect(te().targetReps).toBe(8);
    await fireEvent.changeText(screen.getByTestId('editor-reps-0'), '');
    expect(te().targetReps).toBeUndefined();

    await fireEvent.changeText(screen.getByTestId('editor-weight-0'), '135');
    expect(te().targetWeightKg).toBeCloseTo(61.235, 2);
    expect(screen.getByTestId('editor-weight-0')).toHaveProp('value', '135');
    await fireEvent.press(screen.getByLabelText('Increase Target weight (optional)'));
    expect(te().targetWeightKg).toBeCloseTo(63.503, 2);
    expect(screen.getByTestId('editor-weight-0')).toHaveProp('value', '140');
    await fireEvent.changeText(screen.getByTestId('editor-weight-0'), 'abc');
    // the sets field still shows its own error for '0'
    expect(screen.getAllByText('Please enter a valid value.')).toHaveLength(2);
  });

  it('starts a workout from the editor', async () => {
    const { store, id } = await setup([BENCH]);
    await fireEvent.press(screen.getByTestId('editor-start'));
    expect(Object.values(store.getState().data.sessions).some((s) => s.templateId === id && !s.endedAt)).toBe(true);
    expect(mockRouter.push).toHaveBeenCalledWith('/workout/active');
  });
});
