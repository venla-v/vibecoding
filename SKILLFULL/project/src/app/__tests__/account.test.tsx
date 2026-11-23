import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AutoSync } from '@gym/core';
import { t } from '../src/i18n';
import { fakeBackend, harness, makeUser, openFromSettings, openSettings } from './accountHelpers';
import { createTestDatabase } from './testDb';

/** Make the next confirmDestructive() pick its destructive button. */
function acceptNextConfirm() {
  return jest.spyOn(Alert, 'alert').mockImplementationOnce((_title, _msg, buttons) => {
    buttons?.find((b) => b.style === 'destructive')?.onPress?.();
  });
}

afterEach(() => jest.restoreAllMocks());

/** Let background sync work finish inside act(). */
async function settle(ms = 30) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

describe('Account screen – signed out', () => {
  it('explains that the app works without an account', async () => {
    const h = harness(createTestDatabase());
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    expect(screen.getByText(t('account.intro.body'))).toBeTruthy();
    expect(screen.queryByTestId('signin-apple')).toBeNull(); // not configured => hidden
    expect(screen.queryByTestId('signin-google')).toBeNull();
  });

  it('register -> signed in (sync uploads local data) -> sign out keeps local data', async () => {
    const db = createTestDatabase();
    db.templates.create('Push day');
    const h = harness(db);
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');

    await fireEvent.press(screen.getByTestId('account-mode-register'));
    await fireEvent.changeText(screen.getByTestId('account-email'), 'new@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'longpassword');
    await fireEvent.changeText(screen.getByTestId('account-password-confirm'), 'longpassword');
    await fireEvent.press(screen.getByTestId('account-submit'));

    expect(await screen.findByText(t('account.signedInAs', { email: 'new@example.com' }))).toBeTruthy();
    expect(h.backend.calls.find((c) => c.path === '/auth/register')?.body).toEqual({ email: 'new@example.com', password: 'longpassword' });
    // First sync after sign-in pushes the data that existed before the account.
    await waitFor(() => expect(h.sync.push).toHaveBeenCalled());
    const pushed = h.sync.push.mock.calls[0]![0].changes.map((c) => c.table);
    expect(pushed).toContain('templates');

    acceptNextConfirm();
    await fireEvent.press(screen.getByTestId('account-signout'));
    expect(await screen.findByText(t('account.signedOutDone'))).toBeTruthy();
    expect(h.backend.calls.some((c) => c.path === '/auth/logout')).toBe(true);
    expect(await h.auth.isSignedIn()).toBe(false);
    expect(db.templates.list().map((x) => x.name)).toEqual(['Push day']);
  });

  it('validates the form before calling the backend', async () => {
    const h = harness(createTestDatabase());
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await fireEvent.press(screen.getByTestId('account-mode-register'));
    await fireEvent.changeText(screen.getByTestId('account-email'), 'new@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'short');
    await fireEvent.changeText(screen.getByTestId('account-password-confirm'), 'short');
    await fireEvent.press(screen.getByTestId('account-submit'));
    expect(screen.getByText(t('account.error.passwordTooShort'))).toBeTruthy();
    expect(h.backend.fetch).not.toHaveBeenCalled();
  });

  it('shows a mapped message for a login error', async () => {
    const backend = fakeBackend({
      'POST /auth/login': () => [401, { error: { code: 'invalid_credentials', message: 'Invalid email or password' } }],
    });
    const h = harness(createTestDatabase(), { backend });
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await fireEvent.changeText(screen.getByTestId('account-email'), 'me@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'wrongpassword');
    await fireEvent.press(screen.getByTestId('account-submit'));
    expect(await screen.findByText(t('account.error.invalidCredentials'))).toBeTruthy();
    expect(screen.queryByTestId('account-signed-in')).toBeNull();
  });

  it('maps email_taken on register', async () => {
    const backend = fakeBackend({
      'POST /auth/register': () => [409, { error: { code: 'email_taken', message: 'exists' } }],
    });
    const h = harness(createTestDatabase(), { backend });
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await fireEvent.press(screen.getByTestId('account-mode-register'));
    await fireEvent.changeText(screen.getByTestId('account-email'), 'me@example.com');
    await fireEvent.changeText(screen.getByTestId('account-password'), 'longpassword');
    await fireEvent.changeText(screen.getByTestId('account-password-confirm'), 'longpassword');
    await fireEvent.press(screen.getByTestId('account-submit'));
    expect(await screen.findByText(t('account.error.emailTaken'))).toBeTruthy();
  });

  it('password reset: request a code, then set a new password', async () => {
    const h = harness(createTestDatabase());
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await fireEvent.press(screen.getByTestId('account-forgot'));
    await fireEvent.changeText(screen.getByTestId('account-email'), ' me@example.com ');
    await fireEvent.press(screen.getByTestId('reset-request'));
    expect(await screen.findByText(t('account.reset.sent', { email: 'me@example.com' }))).toBeTruthy();
    expect(h.backend.calls.find((c) => c.path === '/auth/password-reset/request')?.body).toEqual({ email: 'me@example.com' });

    await fireEvent.changeText(screen.getByTestId('reset-code'), 'CODE123');
    await fireEvent.changeText(screen.getByTestId('reset-password'), 'brandnewpass');
    await fireEvent.changeText(screen.getByTestId('reset-password-confirm'), 'brandnewpass');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(await screen.findByText(t('account.reset.done'))).toBeTruthy();
    expect(h.backend.calls.find((c) => c.path === '/auth/password-reset/confirm')?.body).toEqual({
      token: 'CODE123',
      newPassword: 'brandnewpass',
    });
    // back on the sign-in form
    expect(screen.getByTestId('account-submit')).toBeTruthy();
  });

  it('maps an invalid reset code', async () => {
    const backend = fakeBackend({
      'POST /auth/password-reset/confirm': () => [400, { error: { code: 'invalid_reset_token', message: 'bad' } }],
    });
    const h = harness(createTestDatabase(), { backend });
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await fireEvent.press(screen.getByTestId('account-forgot'));
    await fireEvent.press(screen.getByTestId('reset-have-code'));
    await fireEvent.changeText(screen.getByTestId('reset-code'), 'nope');
    await fireEvent.changeText(screen.getByTestId('reset-password'), 'brandnewpass');
    await fireEvent.changeText(screen.getByTestId('reset-password-confirm'), 'brandnewpass');
    await fireEvent.press(screen.getByTestId('reset-confirm'));
    expect(await screen.findByText(t('account.error.invalidResetToken'))).toBeTruthy();
  });
});

describe('Account screen – signed in', () => {
  it('restores a stored session and shows the email', async () => {
    const h = harness(createTestDatabase(), { signedInAs: makeUser('stored@example.com') });
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    expect(await screen.findByText(t('account.signedInAs', { email: 'stored@example.com' }))).toBeTruthy();
  });

  it('delete account: confirmation + password -> API call -> local data wiped -> signed out', async () => {
    const db = createTestDatabase();
    db.templates.create('Legs');
    db.bodyweight.add('2026-11-01', 80);
    const h = harness(db, { signedInAs: makeUser() });
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await screen.findByTestId('account-signed-in');

    // Without the password nothing happens.
    const alert = jest.spyOn(Alert, 'alert');
    await fireEvent.press(screen.getByTestId('account-delete'));
    expect(alert).not.toHaveBeenCalled();
    expect(screen.getByText(t('account.delete.passwordRequired'))).toBeTruthy();
    alert.mockRestore();

    await fireEvent.changeText(screen.getByTestId('delete-password'), 'mypassword');
    const confirm = acceptNextConfirm();
    await fireEvent.press(screen.getByTestId('account-delete'));
    expect(confirm).toHaveBeenCalledWith(t('account.delete.confirmTitle'), expect.any(String), expect.any(Array));
    expect(await screen.findByText(t('account.delete.done'))).toBeTruthy();

    const del = h.backend.calls.find((c) => c.method === 'DELETE' && c.path === '/me');
    expect(del?.body).toEqual({ password: 'mypassword' });
    expect(db.templates.list()).toEqual([]);
    expect(db.bodyweight.list()).toEqual([]);
    expect(await h.auth.isSignedIn()).toBe(false);
    expect(screen.getByTestId('account-submit')).toBeTruthy(); // signed-out form
  });

  it('delete account failure keeps data and shows the reason', async () => {
    const backend = fakeBackend({
      'DELETE /me': () => [401, { error: { code: 'invalid_credentials', message: 'Password confirmation failed' } }],
      'POST /auth/refresh': () => [200, { accessToken: 'a2', refreshToken: 'r2', tokenType: 'Bearer', expiresIn: 900, user: makeUser() }],
    });
    const db = createTestDatabase();
    db.templates.create('Legs');
    const h = harness(db, { signedInAs: makeUser(), backend });
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await screen.findByTestId('account-signed-in');
    await fireEvent.changeText(screen.getByTestId('delete-password'), 'wrong');
    acceptNextConfirm();
    await fireEvent.press(screen.getByTestId('account-delete'));
    expect(await screen.findByText(t('account.error.invalidCredentials'))).toBeTruthy();
    expect(db.templates.list()).toHaveLength(1);
  });

  it('does not notify AutoSync for DB mutations while signed out', async () => {
    const spy = jest.spyOn(AutoSync.prototype, 'notifyLocalChange');
    const h = harness(createTestDatabase());
    await render(h.element);
    await openSettings();
    await fireEvent.press(screen.getByTestId('settings-unit-lb'));
    expect(spy).not.toHaveBeenCalled();
    expect(h.sync.push).not.toHaveBeenCalled();
  });

  it('notifies AutoSync after a DB mutation while signed in and pushes the change', async () => {
    const spy = jest.spyOn(AutoSync.prototype, 'notifyLocalChange');
    const h = harness(createTestDatabase(), { signedInAs: makeUser() });
    await render(h.element);
    await openSettings();
    await waitFor(() => expect(h.sync.pull).toHaveBeenCalled()); // initial sync after session restore
    await settle();
    h.sync.push.mockClear();
    await fireEvent.press(screen.getByTestId('settings-unit-lb'));
    expect(spy).toHaveBeenCalled();
    await waitFor(() => expect(h.sync.push).toHaveBeenCalled());
    expect(h.sync.push.mock.calls.at(-1)![0].changes.some((c) => c.table === 'settings')).toBe(true);
    await settle();
  });
});
