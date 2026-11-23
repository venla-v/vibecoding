import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppProviders } from '@/AppProviders';
import { MemoryStorage, createAppStore, selectActiveSession, selectTemplates, type AppStore } from '@/store';
import { TemplatesScreen } from '../TemplatesScreen';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useRouter: () => mockRouter,
  Stack: { Screen: () => null },
}));

async function setup(prepare?: (store: AppStore) => void) {
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0 });
  await store.getState().actions.hydrate();
  prepare?.(store);
  await render(
    <AppProviders store={store}>
      <TemplatesScreen />
    </AppProviders>,
  );
  await screen.findByTestId('screen-templates');
  return store;
}

const benchId = 'bi-bench-press';

beforeEach(() => jest.clearAllMocks());

describe('TemplatesScreen', () => {
  it('shows a beginner empty state and creates a template by name (FR-3, NFR-3)', async () => {
    const store = await setup();
    expect(screen.getByTestId('templates-empty')).toBeTruthy();
    expect(screen.getByText('No templates yet')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('template-new'));
    await fireEvent.press(screen.getByTestId('template-create'));
    expect(screen.getByText('Please enter a name.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('template-new-name'), 'Push day');
    await fireEvent.press(screen.getByTestId('template-create'));
    const [tpl] = selectTemplates(store.getState());
    expect(tpl?.name).toBe('Push day');
    expect(mockRouter.push).toHaveBeenCalledWith(`/template/${tpl!.id}`);
    expect(screen.getByText('Push day')).toBeTruthy();
  });

  it('lists templates with a summary and opens the editor', async () => {
    let id = '';
    await setup((s) => {
      id = s.getState().actions.createTemplate('Full body', [benchId, 'bi-squat']).id;
    });
    expect(screen.getByText('2 exercises · Bench Press, Squat')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Edit Full body'));
    expect(mockRouter.push).toHaveBeenCalledWith(`/template/${id}`);
  });

  it('duplicates and deletes a template with undo (FR-6, NFR-5)', async () => {
    let id = '';
    const store = await setup((s) => {
      id = s.getState().actions.createTemplate('Legs', ['bi-squat']).id;
    });
    await fireEvent.press(screen.getByLabelText('Duplicate Legs'));
    expect(selectTemplates(store.getState()).map((t) => t.name).sort()).toEqual(['Legs', 'Legs (copy)']);
    expect(screen.getByText('Legs (copy)')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Delete Legs'));
    expect(selectTemplates(store.getState()).map((t) => t.name)).toEqual(['Legs (copy)']);
    expect(screen.getByText('Legs deleted')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Undo'));
    expect(selectTemplates(store.getState()).map((t) => t.id)).toContain(id);
    expect(screen.getByText('Legs')).toBeTruthy();
  });

  it('starts a workout from a template and handles an already active workout (FR-7)', async () => {
    let id = '';
    const store = await setup((s) => {
      id = s.getState().actions.createTemplate('Push', [benchId]).id;
    });
    await fireEvent.press(screen.getByTestId(`template-start-${id}`));
    const active = selectActiveSession(store.getState());
    expect(active?.templateId).toBe(id);
    expect(active?.exercises.map((e) => e.exerciseId)).toEqual([benchId]);
    expect(mockRouter.push).toHaveBeenCalledWith('/workout/active');

    mockRouter.push.mockClear();
    await fireEvent.press(screen.getByTestId(`template-start-${id}`));
    expect(screen.getByText('A workout is already in progress. Finish or discard it first.')).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Resume'));
    expect(mockRouter.push).toHaveBeenCalledWith('/workout/active');
  });
});
