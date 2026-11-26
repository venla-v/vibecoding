import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { BodyweightEntry } from '@workout/core';
import * as confirm from '../src/components/confirmAction';
import { AppDataProvider } from '../src/data/AppDataContext';
import { Repository } from '../src/data/repository';
import { createMemoryStorage, type KeyValueStorage } from '../src/data/storage';
import AccountScreen from '../src/screens/settings/AccountScreen';
import PrivacyPolicyScreen from '../src/screens/settings/PrivacyPolicyScreen';
import SettingsScreen from '../src/screens/settings/SettingsScreen';
import { ApiError, type ApiClient } from '../src/sync/api';
import * as exportFiles from '../src/sync/exportFiles';
import type { Session, SessionStore } from '../src/sync/session';
import { SyncProvider } from '../src/sync/SyncContext';

jest.mock('../src/sync/exportFiles', () => ({ saveCsvFiles: jest.fn().mockResolvedValue(undefined) }));

const nav = () => ({ navigate: jest.fn(), goBack: jest.fn() }) as any;
const user = { id: 1, email: 'me@example.com' };
const bw: BodyweightEntry = { id: 'bw1', date: '2026-11-01', weightKg: 80, updatedAt: '2026-11-01T08:00:00.000Z' };
const emptySync = { serverTime: '2026-11-24T10:00:00.000Z', cursor: '1', changes: {}, conflicts: [] };

function fakeApi(over: Partial<Record<keyof ApiClient, jest.Mock>> = {}): Record<keyof ApiClient, jest.Mock> {
  return {
    register: jest.fn().mockResolvedValue({ token: 't1', user }),
    login: jest.fn().mockResolvedValue({ token: 't1', user }),
    logout: jest.fn().mockResolvedValue(undefined),
    me: jest.fn().mockResolvedValue({ user }),
    requestReset: jest.fn().mockResolvedValue(undefined),
    confirmReset: jest.fn().mockResolvedValue(undefined),
    changePassword: jest.fn().mockResolvedValue(undefined),
    sync: jest.fn().mockResolvedValue(emptySync),
    exportData: jest.fn(),
    deleteAccount: jest.fn().mockResolvedValue(undefined),
    ...over,
  };
}
function memSessions(initial: Session | null = null): SessionStore & { current: Session | null } {
  const s = { current: initial, load: async () => s.current, save: async (v: Session | null) => void (s.current = v) };
  return s;
}
async function seeded() {
  const storage = createMemoryStorage();
  await (await Repository.load(storage)).upsert('bodyweights', bw);
  return storage;
}
function renderAccount(api: ReturnType<typeof fakeApi>, sessions: SessionStore, storage: KeyValueStorage, navigation = nav()) {
  return render(
    <AppDataProvider storage={storage}>
      <SyncProvider api={api as unknown as ApiClient} sessionStore={sessions}>
        <AccountScreen navigation={navigation} route={{} as any} />
      </SyncProvider>
    </AppDataProvider>,
  );
}
const answer = (v: boolean) => jest.spyOn(confirm, 'confirmAction').mockResolvedValue(v);

afterEach(() => jest.restoreAllMocks());

describe('AccountScreen signed out', () => {
  it('explains the account is optional and signs in', async () => {
    const api = fakeApi();
    const sessions = memSessions();
    await renderAccount(api, sessions, createMemoryStorage());
    expect(await screen.findByText(/optional/i)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Email'), 'me@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'password1');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/me@example\.com/)).toBeTruthy();
    expect(api.login).toHaveBeenCalledWith('me@example.com', 'password1');
    expect(sessions.current?.token).toBe('t1');
    await waitFor(() => expect(api.sync).toHaveBeenCalled());
  });

  it('shows the server error message on failed sign-in', async () => {
    const api = fakeApi({ login: jest.fn().mockRejectedValue(new ApiError(401, 'invalid-credentials', 'Invalid email or password')) });
    await renderAccount(api, memSessions(), createMemoryStorage());
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'me@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrongpass');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Invalid email or password')).toBeTruthy();
  });

  it('requires privacy-policy consent to create an account and links to the policy', async () => {
    const api = fakeApi();
    const navigation = nav();
    await renderAccount(api, memSessions(), createMemoryStorage(), navigation);
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'me@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'password1');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(api.register).not.toHaveBeenCalled();
    expect(screen.getByText('To create an account, please accept the privacy policy.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Read the privacy policy' }));
    expect(navigation.navigate).toHaveBeenCalledWith('PrivacyPolicy');
    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(api.register).toHaveBeenCalledWith('me@example.com', 'password1');
    expect(await screen.findByText(/me@example\.com/)).toBeTruthy();
  });

  it('runs the password reset flow: request, then confirm with the code', async () => {
    const api = fakeApi();
    await renderAccount(api, memSessions(), createMemoryStorage());
    await fireEvent.press(await screen.findByRole('button', { name: 'Forgot password?' }));
    await fireEvent.changeText(screen.getByLabelText('Email'), 'me@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Send reset code' }));
    expect(api.requestReset).toHaveBeenCalledWith('me@example.com');
    await fireEvent.changeText(await screen.findByLabelText('Reset code'), 'abc123');
    await fireEvent.changeText(screen.getByLabelText('New password'), 'newpassword1');
    await fireEvent.press(screen.getByRole('button', { name: 'Set new password' }));
    expect(api.confirmReset).toHaveBeenCalledWith('abc123', 'newpassword1');
    expect(await screen.findByText(/password has been changed/i)).toBeTruthy();
  });
});

describe('AccountScreen signed in', () => {
  it('shows sync status and the conflicts count', async () => {
    const api = fakeApi({ sync: jest.fn().mockResolvedValue({ ...emptySync, changes: { bodyweights: [{ ...bw, weightKg: 70, updatedAt: '2030-01-01T00:00:00.000Z' }] }, conflicts: [{ collection: 'bodyweights', id: 'bw1', kept: { ...bw, weightKg: 70 }, discarded: bw }] }) });
    await renderAccount(api, memSessions({ token: 't1', user }), await seeded());
    expect(await screen.findByText('me@example.com')).toBeTruthy();
    expect(await screen.findByText(/Last sync/)).toBeTruthy();
    expect(await screen.findByText(/Conflicts kept: 1/)).toBeTruthy();
  });

  it('treats 401 during sync as signed out and keeps local data', async () => {
    const storage = await seeded();
    const sessions = memSessions({ token: 't1', user });
    const api = fakeApi({ sync: jest.fn().mockRejectedValue(new ApiError(401, 'unauthorized', 'Authentication required')) });
    await renderAccount(api, sessions, storage);
    expect(await screen.findByText('Session expired, please sign in again')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(sessions.current).toBeNull();
    expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(1);
  });

  it('shows an error status when offline and keeps data', async () => {
    const storage = await seeded();
    const api = fakeApi({ sync: jest.fn().mockRejectedValue(new ApiError(0, 'network', 'Cannot reach the server')) });
    await renderAccount(api, memSessions({ token: 't1', user }), storage);
    expect(await screen.findByText(/Cannot reach the server/)).toBeTruthy();
    expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(1);
  });

  it('deletes the account after confirmation and clears local data', async () => {
    const storage = await seeded();
    const sessions = memSessions({ token: 't1', user });
    const api = fakeApi();
    const ask = answer(true);
    await renderAccount(api, sessions, storage);
    await fireEvent.changeText(await screen.findByLabelText('Current password'), 'secretpw1');
    await fireEvent.changeText(await screen.findByLabelText('Password to delete account'), 'password1');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    expect(ask).toHaveBeenCalled();
    await waitFor(() => expect(api.deleteAccount).toHaveBeenCalledWith('t1', 'password1'));
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByLabelText('Password').props.value).toBe(''); // form cleared after deletion
    expect(sessions.current).toBeNull();
    expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(0);
  });

  it('does not delete the account when the confirmation is cancelled', async () => {
    const api = fakeApi();
    answer(false);
    await renderAccount(api, memSessions({ token: 't1', user }), await seeded());
    await fireEvent.changeText(await screen.findByLabelText('Password to delete account'), 'password1');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });

  it('signs out and can also remove the data from this device', async () => {
    const storage = await seeded();
    const sessions = memSessions({ token: 't1', user });
    const api = fakeApi();
    answer(true);
    await renderAccount(api, sessions, storage);
    await fireEvent.press(await screen.findByRole('checkbox', { name: /also remove data/i }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(api.logout).toHaveBeenCalledWith('t1');
    expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(0);
  });

  it('after sign-out, signing in (maybe another account) does a full push+pull without since', async () => {
    const storage = await seeded();
    const api = fakeApi();
    answer(true);
    await renderAccount(api, memSessions({ token: 't1', user }), storage);
    await waitFor(() => expect(api.sync).toHaveBeenCalledTimes(1));
    await waitFor(async () => expect((await Repository.load(storage)).getSyncState().cursor).toBe('1'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign out' }));
    await fireEvent.changeText(await screen.findByLabelText('Email'), 'other@example.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'password1');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(api.sync).toHaveBeenCalledTimes(2));
    const [, body] = api.sync.mock.calls[1];
    expect(body.since).toBeUndefined();
    expect(body.changes.bodyweights).toHaveLength(1);
  });

  it('forgets the sync cursor when the session expires (401)', async () => {
    const storage = createMemoryStorage();
    const repo = await Repository.load(storage);
    await repo.upsert('bodyweights', bw);
    await repo.setSyncState({ cursor: '9', dirty: false });
    const api = fakeApi({ sync: jest.fn().mockRejectedValue(new ApiError(401, 'unauthorized', 'Authentication required')) });
    await renderAccount(api, memSessions({ token: 't1', user }), storage);
    expect(await screen.findByText('Session expired, please sign in again')).toBeTruthy();
    await waitFor(async () => expect((await Repository.load(storage)).getSyncState().cursor).toBeUndefined());
  });

  it('does not wipe unsynced changes on "sign out and remove data"; can sign out keeping data', async () => {
    const storage = await seeded();
    const sessions = memSessions({ token: 't1', user });
    const api = fakeApi({ sync: jest.fn().mockRejectedValue(new ApiError(0, 'network', 'Cannot reach the server')) });
    answer(true);
    await renderAccount(api, sessions, storage);
    await fireEvent.press(await screen.findByRole('checkbox', { name: /also remove data/i }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(/not backed up yet/i)).toBeTruthy();
    expect(sessions.current).not.toBeNull();
    expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out and keep data on this device' }));
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(sessions.current).toBeNull();
    expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(1);
  });

  it('removes unsynced data only after a second explicit confirmation', async () => {
    const storage = await seeded();
    const api = fakeApi({ sync: jest.fn().mockRejectedValue(new ApiError(0, 'network', 'Cannot reach the server')) });
    const ask = answer(true);
    await renderAccount(api, memSessions({ token: 't1', user }), storage);
    await fireEvent.press(await screen.findByRole('checkbox', { name: /also remove data/i }));
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove anyway' }));
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(ask).toHaveBeenCalledTimes(2);
    expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(0);
  });

  it('lists sync conflicts and restores the discarded version', async () => {
    const storage = await seeded();
    const api = fakeApi({ sync: jest.fn()
      .mockResolvedValueOnce({ ...emptySync, changes: { bodyweights: [{ ...bw, weightKg: 70, updatedAt: '2026-11-20T00:00:00.000Z' }] }, conflicts: [{ collection: 'bodyweights', id: 'bw1', kept: { ...bw, weightKg: 70, updatedAt: '2026-11-20T00:00:00.000Z' }, discarded: bw }] })
      .mockResolvedValue(emptySync) });
    await renderAccount(api, memSessions({ token: 't1', user }), storage);
    expect(await screen.findByText(/Conflicts kept: 1/)).toBeTruthy();
    expect(screen.getByText(/Bodyweight · 2026-11-01/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Restore this version' }));
    expect(await screen.findByText(/Conflicts kept: 0/)).toBeTruthy();
    const repo = await Repository.load(storage);
    expect(repo.get('bodyweights', 'bw1')!.weightKg).toBe(80);
    expect(repo.get('bodyweights', 'bw1')!.updatedAt > '2026-11-20T00:00:00.000Z').toBe(true);
  });

  it('changes the password', async () => {
    const api = fakeApi();
    await renderAccount(api, memSessions({ token: 't1', user }), createMemoryStorage());
    await fireEvent.changeText(await screen.findByLabelText('Current password'), 'password1');
    await fireEvent.changeText(screen.getByLabelText('New password'), 'password2');
    await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
    expect(api.changePassword).toHaveBeenCalledWith('t1', 'password1', 'password2');
    expect(await screen.findByText(/password has been changed/i)).toBeTruthy();
  });
});

describe('SettingsScreen data controls', () => {
  it('exports workouts and bodyweight CSV in the user unit', async () => {
    const storage = createMemoryStorage();
    const repo = await Repository.load(storage);
    await repo.upsert('bodyweights', bw);
    await repo.upsert('settings', { ...repo.getSettings(), unit: 'lb', updatedAt: new Date().toISOString() });
    await render(<AppDataProvider storage={storage}><SettingsScreen navigation={nav()} route={{} as any} /></AppDataProvider>);
    await fireEvent.press(await screen.findByRole('button', { name: 'Export data (CSV)' }));
    await waitFor(() => expect(exportFiles.saveCsvFiles).toHaveBeenCalled());
    const files = (exportFiles.saveCsvFiles as jest.Mock).mock.calls[0][0] as { name: string; content: string }[];
    expect(files.map((f) => f.name)).toEqual([expect.stringMatching(/^gymlog-workouts-.*\.csv$/), expect.stringMatching(/^gymlog-bodyweight-.*\.csv$/)]);
    expect(files[0].content).toMatch(/^date,workout_id/);
    expect(files[1].content).toMatch(/2026-11-01,176\.\d+,lb/);
  });

  it('deletes all data on this device after confirmation', async () => {
    const storage = await seeded();
    answer(true);
    await render(<AppDataProvider storage={storage}><SettingsScreen navigation={nav()} route={{} as any} /></AppDataProvider>);
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete all data on this device' }));
    await waitFor(async () => expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(0));
  });

  it('keeps data when deletion is cancelled', async () => {
    const storage = await seeded();
    answer(false);
    await render(<AppDataProvider storage={storage}><SettingsScreen navigation={nav()} route={{} as any} /></AppDataProvider>);
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete all data on this device' }));
    expect((await Repository.load(storage)).list('bodyweights')).toHaveLength(1);
  });
});

describe('PrivacyPolicyScreen', () => {
  it('renders the key sections', async () => {
    await render(<PrivacyPolicyScreen navigation={nav()} route={{} as any} />);
    for (const h of ['What we collect', 'Why we use it', 'Legal basis', 'Where it is stored', 'How long we keep it', 'Your rights', 'Contact']) expect(screen.getByRole('header', { name: h })).toBeTruthy();
    expect(screen.getByText(/can be health-related data/)).toBeTruthy();
    expect(screen.getByText(/privacy@example\.com/)).toBeTruthy();
    expect(screen.getByText(/no analytics/i)).toBeTruthy();
    expect(screen.getByText(/Last updated/)).toBeTruthy();
  });
});
