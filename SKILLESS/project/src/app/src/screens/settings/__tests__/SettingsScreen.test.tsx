import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppProviders } from '@/AppProviders';
import { MemoryStorage, createAppStore, selectSettings } from '@/store';
import { SettingsScreen } from '../SettingsScreen';

async function setup() {
  const storage = new MemoryStorage();
  const store = createAppStore({ storage, debounceMs: 0 });
  await store.getState().actions.hydrate();
  await render(
    <AppProviders store={store}>
      <SettingsScreen />
    </AppProviders>,
  );
  await screen.findByTestId('screen-settings');
  return { store, storage };
}

describe('SettingsScreen', () => {

  it('switches weight units kg -> lb and shows converted example (FR-33)', async () => {
    const { store } = await setup();
    expect(screen.getByTestId('settings-units-example')).toHaveTextContent('Example: 100 kg');
    await fireEvent.press(screen.getByTestId('settings-units-lb'));
    await waitFor(() => expect(selectSettings(store.getState()).units).toBe('lb'));
    expect(screen.getByTestId('settings-units-example')).toHaveTextContent('Example: 220.5 lb');
    expect(screen.getByTestId('settings-units-lb')).toBeSelected();
  });

  it('changes theme and rest timer via stepper and typing', async () => {
    const { store } = await setup();
    await fireEvent.press(screen.getByTestId('settings-theme-dark'));
    expect(selectSettings(store.getState()).theme).toBe('dark');

    await fireEvent.press(screen.getByLabelText('Increase Default rest time (seconds)'));
    expect(selectSettings(store.getState()).restTimerSeconds).toBe(105);

    await fireEvent.changeText(screen.getByTestId('settings-rest-input'), '60');
    expect(selectSettings(store.getState()).restTimerSeconds).toBe(60);

    await fireEvent.changeText(screen.getByTestId('settings-rest-input'), 'abc');
    expect(screen.getByText('Please enter a valid value.')).toBeTruthy();
    expect(selectSettings(store.getState()).restTimerSeconds).toBe(60);
  });

  it('persists the unit choice to storage', async () => {
    const { store, storage } = await setup();
    await fireEvent.press(screen.getByTestId('settings-units-lb'));
    await store.getState().actions.flush();
    const reopened = createAppStore({ storage });
    await reopened.getState().actions.hydrate();
    expect(selectSettings(reopened.getState()).units).toBe('lb');
  });
});
