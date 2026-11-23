import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppProviders } from '@/AppProviders';
import { MemorySessionStorage } from '@/api';
import type { AccountConfig } from '@/account';
import { MemoryStorage, createAppStore, selectBodyweight, selectTemplates } from '@/store';
import { FakeServer } from '@/test/fakeServer';
import type { ShareableFile } from '@/export';
import { AccountScreen } from '../AccountScreen';
import { PrivacyScreen } from '../PrivacyScreen';

async function setup(opts: { config?: Partial<AccountConfig>; server?: FakeServer } = {}) {
  const server = opts.server ?? new FakeServer();
  const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0, newDeviceId: () => 'dev-1' });
  await store.getState().actions.hydrate();
  const sessionStorage = new MemorySessionStorage();
  const shared: ShareableFile[] = [];
  await render(
    <AppProviders
      store={store}
      account={{ baseUrl: 'http://localhost:3000', fetch: server.fetch, sessionStorage, autoSync: false, ...opts.config }}
    >
      <AccountScreen sharer={async (f) => void shared.push(f)} />
    </AppProviders>,
  );
  await screen.findByTestId('screen-account');
  return { server, store, sessionStorage, shared };
}

/** Native confirm dialog: press the confirm (last) button. */
function acceptAlerts() {
  return jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
    const b = buttons?.[buttons.length - 1];
    b?.onPress?.();
  });
}

afterEach(() => jest.restoreAllMocks());

describe('AccountScreen', () => {
  it('explains that the account is optional; social buttons are disabled without native setup', async () => {
    await setup();
    expect(await screen.findByText('An account is optional')).toBeTruthy();
    expect(screen.getByTestId('account-social-unavailable')).toBeTruthy();
    expect(screen.getByTestId('account-apple')).toBeDisabled();
    expect(screen.getByTestId('account-google')).toBeDisabled();
  });

  it('validates input, registers, syncs, and signs out', async () => {
    const { store, server, sessionStorage } = await setup();
    await act(async () => {
      store.getState().actions.createTemplate('Local only');
    });
    await fireEvent.press(screen.getByTestId('account-mode-register'));
    await fireEvent.changeText(screen.getByTestId('account-email'), 'not-an-email');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'short');
    await fireEvent.press(screen.getByTestId('account-submit'));
    expect(screen.getByText('Please enter a valid email address.')).toBeTruthy();
    expect(screen.getByText('The password must have at least 8 characters.')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('account-email'), 'me@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'password1');
    await fireEvent.press(screen.getByTestId('account-submit'));
    expect(await screen.findByText('Signed in as me@example.com')).toBeTruthy();
    expect((await sessionStorage.load())?.token).toBeTruthy();

    await fireEvent.press(screen.getByTestId('account-sync-now'));
    await waitFor(() => expect(screen.getByTestId('account-sync-status')).toHaveTextContent(/Up to date/));
    expect([...server.userByEmail('me@example.com')!.records.keys()].some((k) => k.startsWith('templates:'))).toBe(true);

    await fireEvent.press(screen.getByTestId('account-sign-out'));
    expect(await screen.findByText('An account is optional')).toBeTruthy();
    expect(await sessionStorage.load()).toBeNull();
    expect(selectTemplates(store.getState())).toHaveLength(1);
  });

  it('shows a server error for a wrong password', async () => {
    const server = new FakeServer();
    server.createUser('me@example.com', 'password1');
    await setup({ server });
    await fireEvent.changeText(screen.getByTestId('account-email'), 'me@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'wrongpass');
    await fireEvent.press(screen.getByTestId('account-submit'));
    expect(await screen.findByText('Email or password is wrong.')).toBeTruthy();
  });

  it('forgot password: request code, then set a new password (FR-32)', async () => {
    const server = new FakeServer();
    server.createUser('me@example.com', 'oldpassword');
    await setup({ server });
    await fireEvent.press(screen.getByTestId('account-forgot'));
    await fireEvent.changeText(screen.getByTestId('account-email'), 'me@example.com');
    await fireEvent.press(screen.getByTestId('account-submit'));
    expect(await screen.findByTestId('account-reset-code')).toBeTruthy();
    expect(screen.getByTestId('account-info')).toHaveTextContent(/reset code is on its way/);

    const code = [...server.resetTokens.keys()][0]!;
    await fireEvent.changeText(screen.getByTestId('account-reset-code'), code);
    await fireEvent.changeText(screen.getByTestId('account-password'), 'newpassword');
    await fireEvent.press(screen.getByTestId('account-submit'));
    expect(await screen.findByText('Your password was changed. Please sign in.')).toBeTruthy();
    expect(server.userByEmail('me@example.com')!.password).toBe('newpassword');
  });

  it('deletes the account after confirmation and clears local data (FR-35)', async () => {
    const server = new FakeServer();
    server.createUser('me@example.com', 'password1');
    const { store } = await setup({ server });
    await act(async () => {
      store.getState().actions.logBodyweight({ date: '2026-11-01', weightKg: 80 });
    });
    await fireEvent.changeText(screen.getByTestId('account-email'), 'me@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'password1');
    await fireEvent.press(screen.getByTestId('account-submit'));
    await screen.findByText('Signed in as me@example.com');

    await fireEvent.press(screen.getByTestId('account-delete'));
    expect(screen.getByText('Please fill in this field.')).toBeTruthy();

    const alert = acceptAlerts();
    await fireEvent.changeText(screen.getByTestId('account-delete-confirm'), 'password1');
    await fireEvent.press(screen.getByTestId('account-delete'));
    expect(await screen.findByText('An account is optional')).toBeTruthy();
    expect(alert).toHaveBeenCalled();
    expect(server.userByEmail('me@example.com')).toBeUndefined();
    expect(selectBodyweight(store.getState())).toHaveLength(0);
  });

  it('exports CSV without an account, in the user unit (FR-34)', async () => {
    const { store, shared } = await setup();
    await act(async () => {
      store.getState().actions.updateSettings({ units: 'lb' });
    });
    await act(async () => {
      store.getState().actions.logBodyweight({ date: '2026-11-01', weightKg: 100 });
    });
    await fireEvent.press(screen.getByTestId('account-export-csv'));
    await waitFor(() => expect(shared).toHaveLength(2));
    expect(shared.map((f) => f.filename)).toEqual(['workouts.csv', 'bodyweight.csv']);
    expect(shared[0]!.content).toMatch(/weight_lb/);
    expect(shared[1]!.content).toMatch(/2026-11-01/);
    expect(shared[1]!.content).toMatch(/220\.46/);
  });

  it('exports the server JSON backup when signed in', async () => {
    const { shared } = await setup();
    await fireEvent.press(screen.getByTestId('account-mode-register'));
    await fireEvent.changeText(screen.getByTestId('account-email'), 'j@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'password1');
    await fireEvent.press(screen.getByTestId('account-submit'));
    await fireEvent.press(await screen.findByTestId('account-export-json'));
    await waitFor(() => expect(shared).toHaveLength(1));
    expect(shared[0]!.filename).toMatch(/\.json$/);
    expect(JSON.parse(shared[0]!.content).format).toBe('json');
  });

  it('deletes local data after confirmation when signed out', async () => {
    const { store } = await setup();
    await act(async () => {
      store.getState().actions.createTemplate('Push');
    });
    const alert = acceptAlerts();
    await fireEvent.press(screen.getByTestId('account-delete-local'));
    await waitFor(() => expect(selectTemplates(store.getState())).toHaveLength(0));
    expect(alert).toHaveBeenCalled();
  });

  it('keeps data when the confirmation is cancelled', async () => {
    const { store } = await setup();
    await act(async () => {
      store.getState().actions.createTemplate('Push');
    });
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[0]?.onPress?.());
    await fireEvent.press(screen.getByTestId('account-delete-local'));
    expect(selectTemplates(store.getState())).toHaveLength(1);
  });

  it('shows a session-expired message after a 401 (NFR-22)', async () => {
    const { server, store } = await setup();
    await fireEvent.press(screen.getByTestId('account-mode-register'));
    await fireEvent.changeText(screen.getByTestId('account-email'), 'k@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'password1');
    await fireEvent.press(screen.getByTestId('account-submit'));
    await screen.findByText('Signed in as k@example.com');
    server.tokens.clear();
    await act(async () => {
      store.getState().actions.createTemplate('X');
    });
    await fireEvent.press(screen.getByTestId('account-sync-now'));
    expect(await screen.findByTestId('account-session-expired')).toBeTruthy();
  });
});

describe('PrivacyScreen', () => {
  it('shows the privacy summary', async () => {
    const store = createAppStore({ storage: new MemoryStorage(), debounceMs: 0 });
    await store.getState().actions.hydrate();
    await render(
      <AppProviders store={store} account={{ sessionStorage: new MemorySessionStorage(), autoSync: false }}>
        <PrivacyScreen />
      </AppProviders>,
    );
    expect(await screen.findByText(/We do not sell your data/)).toBeTruthy();
  });
});
