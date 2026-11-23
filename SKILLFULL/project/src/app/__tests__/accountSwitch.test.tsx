/** T-016: account switch must not upload another account's local data silently; wipes abort in-flight syncs. */
import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { PullResponse, PushRequest, PushResponse, SyncTransport } from '@gym/core';
import { SYNC_ACCOUNT_KEY } from '../src/account/AccountProvider';
import { MemoryStorage } from '../src/account/secureStorage';
import { t } from '../src/i18n';
import { chooseAccountSwitch } from '../src/utils/confirm';
import { harness, makeUser, openFromSettings } from './accountHelpers';
import { createTestDatabase } from './testDb';

afterEach(() => jest.restoreAllMocks());

async function settle(ms = 30) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

async function previousAccountStorage(id = 'user-0') {
  const storage = new MemoryStorage();
  await storage.setItem(SYNC_ACCOUNT_KEY, id);
  return storage;
}

async function signIn() {
  await openFromSettings('settings-account', 'screen-account');
  await fireEvent.changeText(screen.getByTestId('account-email'), 'me@example.com');
  await fireEvent.changeText(screen.getByTestId('account-password'), 'longpassword');
  await fireEvent.press(screen.getByTestId('account-submit'));
}

describe('signing in to a different account than the last synced one (NFR-21/25)', () => {
  it('cancel: does not sign in and uploads nothing', async () => {
    const db = createTestDatabase();
    db.templates.create('Previous user plan');
    const choose = jest.fn(async () => 'cancel' as const);
    const h = harness(db, { storage: await previousAccountStorage(), chooseAccountSwitch: choose });
    await render(h.element);
    await signIn();
    expect(await screen.findByText(t('account.switch.cancelled'))).toBeTruthy();
    expect(choose).toHaveBeenCalledTimes(1);
    await settle();
    expect(h.sync.push).not.toHaveBeenCalled();
    expect(await h.auth.isSignedIn()).toBe(false);
    expect(h.backend.calls.some((c) => c.path === '/auth/logout')).toBe(true);
    expect(db.templates.list().map((x) => x.name)).toEqual(['Previous user plan']);
  });

  it('wipe: deletes local data, then signs in without uploading the old data', async () => {
    const db = createTestDatabase();
    db.templates.create('Previous user plan');
    db.bodyweight.add('2026-11-01', 80);
    const h = harness(db, { storage: await previousAccountStorage(), chooseAccountSwitch: async () => 'wipe' });
    await render(h.element);
    await signIn();
    expect(await screen.findByText(t('account.signedInAs', { email: 'me@example.com' }))).toBeTruthy();
    await waitFor(() => expect(h.sync.pull).toHaveBeenCalled());
    await settle();
    expect(db.templates.list()).toEqual([]);
    expect(db.bodyweight.list()).toEqual([]);
    const pushedTables = h.sync.push.mock.calls.flatMap((c) => c[0].changes.map((x) => x.table));
    expect(pushedTables).not.toContain('templates');
    expect(pushedTables).not.toContain('bodyweight');
  });

  it('keep and upload: uploads the local data to the new account after explicit consent', async () => {
    const db = createTestDatabase();
    db.templates.create('Shared plan');
    const h = harness(db, { storage: await previousAccountStorage(), chooseAccountSwitch: async () => 'upload' });
    await render(h.element);
    await signIn();
    expect(await screen.findByText(t('account.signedInAs', { email: 'me@example.com' }))).toBeTruthy();
    await waitFor(() => expect(h.sync.push).toHaveBeenCalled());
    expect(h.sync.push.mock.calls[0]![0].changes.map((c) => c.table)).toContain('templates');
    await settle();
  });

  it('first sign-in on a device that never synced uploads local data without asking', async () => {
    const db = createTestDatabase();
    db.templates.create('Offline plan');
    const choose = jest.fn(async () => 'cancel' as const);
    const h = harness(db, { chooseAccountSwitch: choose });
    await render(h.element);
    await signIn();
    expect(await screen.findByText(t('account.signedInAs', { email: 'me@example.com' }))).toBeTruthy();
    await waitFor(() => expect(h.sync.push).toHaveBeenCalled());
    expect(h.sync.push.mock.calls[0]![0].changes.map((c) => c.table)).toContain('templates');
    expect(choose).not.toHaveBeenCalled();
    await settle();
  });

  it('switching accounts on an empty device does not ask', async () => {
    const choose = jest.fn(async () => 'cancel' as const);
    const h = harness(createTestDatabase(), { storage: await previousAccountStorage(), chooseAccountSwitch: choose });
    await render(h.element);
    await signIn();
    expect(await screen.findByText(t('account.signedInAs', { email: 'me@example.com' }))).toBeTruthy();
    expect(choose).not.toHaveBeenCalled();
    await settle();
  });
});

describe('chooseAccountSwitch dialog', () => {
  it('offers cancel / upload / wipe and resolves the pressed choice; dismissing cancels', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons) => {
      expect(buttons!.map((b) => b.text)).toEqual([t('common.cancel'), t('account.switch.upload'), t('account.switch.wipe')]);
      buttons![2]!.onPress?.();
    });
    await expect(chooseAccountSwitch()).resolves.toBe('wipe');
    alert.mockImplementationOnce((_t, _m, _b, options) => options?.onDismiss?.());
    await expect(chooseAccountSwitch()).resolves.toBe('cancel');
  });
});

describe('delete account while a sync is in flight (T-016)', () => {
  it('a pull page arriving after the delete is discarded; local data stays wiped', async () => {
    const db = createTestDatabase();
    db.templates.create('Legs');
    let releasePull: () => void = () => {};
    let pullStarted = false;
    const late = { id: 'b-late', createdAt: 1, updatedAt: 1, deletedAt: null, date: '2026-01-01', weightKg: 80 };
    const transport: SyncTransport = {
      push: async (req: PushRequest): Promise<PushResponse> => ({ accepted: req.changes.length, conflicts: [], serverSeq: 1 }),
      pull: (): Promise<PullResponse> => {
        pullStarted = true;
        return new Promise((resolve) => {
          releasePull = () => resolve({ changes: [{ table: 'bodyweight', row: late, serverSeq: 2 }], nextSince: 2, hasMore: false });
        });
      },
    };
    const h = harness(db, { signedInAs: makeUser(), syncTransport: transport });
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await screen.findByTestId('account-signed-in');
    await waitFor(() => expect(pullStarted).toBe(true)); // initial sync is waiting for its pull page

    await fireEvent.changeText(screen.getByTestId('delete-password'), 'mypassword');
    jest.spyOn(Alert, 'alert').mockImplementationOnce((_title, _msg, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    await fireEvent.press(screen.getByTestId('account-delete'));
    await settle();
    releasePull(); // the server's answer arrives late
    expect(await screen.findByText(t('account.delete.done'))).toBeTruthy();
    await settle();
    expect(db.templates.list()).toEqual([]);
    expect(db.bodyweight.list()).toEqual([]);
    expect(db.syncState.getCursor()).toBe(0);
  });
});
