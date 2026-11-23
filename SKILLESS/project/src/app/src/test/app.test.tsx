import path from 'path';
import { act, fireEvent, renderRouter, screen, testRouter } from 'expo-router/testing-library';

// Renders the real route tree in src/app (root layout with the AsyncStorage-backed store; AsyncStorage
// is the official in-memory mock, see setup.ts). Note: expo-router keeps global navigation state, so
// this file uses a single renderRouter call.
describe('app shell', () => {
  afterEach(() => {
    act(() => jest.runOnlyPendingTimers());
    jest.useRealTimers();
  });

  it('loads data, renders the five tabs and the stack routes', async () => {
    await renderRouter(path.resolve(__dirname, '../app'), { initialUrl: '/' });
    expect(await screen.findByTestId('screen-workout-home')).toBeTruthy();
    for (const id of ['tab-workout', 'tab-templates', 'tab-history', 'tab-stats', 'tab-settings']) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    expect(screen.getAllByText('Templates').length).toBeGreaterThan(0);

    await fireEvent.press(screen.getByTestId('tab-settings'));
    expect(await screen.findByTestId('screen-settings')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('settings-account'));
    expect(await screen.findByTestId('screen-account')).toBeTruthy();

    const routes: Array<[string, string]> = [
      ['/template/abc', 'screen-template-editor'],
      ['/workout/active', 'screen-active-workout'],
      ['/workout/s1', 'screen-workout-detail'],
      ['/exercise/bi-bench', 'screen-exercise-history'],
      ['/exercises', 'screen-exercises'],
      ['/bodyweight', 'screen-bodyweight'],
    ];
    for (const [url, testID] of routes) {
      await testRouter.push(url);
      expect(await screen.findByTestId(testID)).toBeTruthy();
    }
  });
});
