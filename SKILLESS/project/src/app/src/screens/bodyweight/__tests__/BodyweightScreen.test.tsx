import { fireEvent, render, screen } from '@testing-library/react-native';
import { localDateString } from '@workout/core';
import { AppProviders } from '@/AppProviders';
import { MemoryStorage, createAppStore, selectBodyweight, type AppStore } from '@/store';
import { BodyweightScreen } from '../BodyweightScreen';

const DAY = 86_400_000;
const off = -new Date().getTimezoneOffset();
const daysAgo = (n: number) => localDateString(Date.now() - n * DAY, off);

async function setup(seed?: (s: AppStore) => void) {
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0 });
  await store.getState().actions.hydrate();
  seed?.(store);
  await render(
    <AppProviders store={store}>
      <BodyweightScreen />
    </AppProviders>,
  );
  await screen.findByTestId('screen-bodyweight');
  return { store };
}

describe('BodyweightScreen (FR-26)', () => {
  it('logs a bodyweight for today and shows it in list and chart', async () => {
    const { store } = await setup();
    expect(screen.getByTestId('bodyweight-empty')).toBeTruthy();
    expect(screen.getByTestId('bodyweight-date').props.value).toBe(daysAgo(0));

    await fireEvent.changeText(screen.getByTestId('bodyweight-weight'), '81.5');
    await fireEvent.press(screen.getByTestId('bodyweight-save'));

    const entries = selectBodyweight(store.getState());
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ date: daysAgo(0), weightKg: 81.5 });
    expect(screen.getByTestId(`bodyweight-entry-${daysAgo(0)}`)).toHaveTextContent(/81\.5 kg/);
    expect(screen.getByTestId('bodyweight-chart-image').props.accessibilityLabel).toContain('Bodyweight: 1 point');
  });

  it('validates date and weight', async () => {
    const { store } = await setup();
    await fireEvent.changeText(screen.getByTestId('bodyweight-date'), '2026-02-30');
    await fireEvent.changeText(screen.getByTestId('bodyweight-weight'), 'abc');
    await fireEvent.press(screen.getByTestId('bodyweight-save'));
    expect(screen.getByText('Enter a valid date as YYYY-MM-DD.')).toBeTruthy();
    expect(screen.getByText('Enter a weight greater than 0.')).toBeTruthy();
    expect(selectBodyweight(store.getState())).toHaveLength(0);
  });

  it('edits an entry (date and weight)', async () => {
    const { store } = await setup((s) => s.getState().actions.logBodyweight({ date: daysAgo(3), weightKg: 80 }));
    await fireEvent.press(screen.getByTestId(`bodyweight-edit-${daysAgo(3)}`));
    expect(screen.getByTestId('bodyweight-date').props.value).toBe(daysAgo(3));
    expect(screen.getByTestId('bodyweight-weight').props.value).toBe('80');
    await fireEvent.changeText(screen.getByTestId('bodyweight-date'), daysAgo(2));
    await fireEvent.changeText(screen.getByTestId('bodyweight-weight'), '79');
    await fireEvent.press(screen.getByTestId('bodyweight-save'));
    const entries = selectBodyweight(store.getState());
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ date: daysAgo(2), weightKg: 79 });
    expect(screen.queryByTestId('bodyweight-cancel')).toBeNull();
  });

  it('deletes an entry with undo (NFR-5)', async () => {
    const { store } = await setup((s) => s.getState().actions.logBodyweight({ date: daysAgo(1), weightKg: 82 }));
    await fireEvent.press(screen.getByTestId(`bodyweight-delete-${daysAgo(1)}`));
    expect(selectBodyweight(store.getState())).toHaveLength(0);
    expect(screen.getByTestId('bodyweight-empty')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Undo'));
    expect(selectBodyweight(store.getState())).toHaveLength(1);
    expect(screen.getByTestId(`bodyweight-entry-${daysAgo(1)}`)).toBeTruthy();
  });

  it('filters the chart by time range and shows values in the user unit (FR-30, FR-33)', async () => {
    await setup((s) => {
      const a = s.getState().actions;
      a.logBodyweight({ date: daysAgo(2), weightKg: 80 });
      a.logBodyweight({ date: daysAgo(20), weightKg: 81 });
      a.logBodyweight({ date: daysAgo(300), weightKg: 85 });
      a.updateSettings({ units: 'lb' });
    });
    const label = () => screen.getByTestId('bodyweight-chart-image').props.accessibilityLabel as string;
    expect(label()).toContain('Bodyweight: 2 points'); // default 6 months
    await fireEvent.press(screen.getByTestId('bodyweight-range-week'));
    expect(label()).toContain('Bodyweight: 1 point');
    expect(label()).toContain('176.4 lb');
    await fireEvent.press(screen.getByTestId('bodyweight-range-all'));
    expect(label()).toContain('Bodyweight: 3 points');
    await fireEvent.press(screen.getByTestId('bodyweight-chart-table-toggle'));
    expect(screen.getByTestId('bodyweight-chart-table')).toHaveTextContent(/187\.4 lb/);
  });
});
