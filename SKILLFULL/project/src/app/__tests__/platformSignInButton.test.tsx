import { fireEvent, render, screen } from '@testing-library/react-native';
import { t } from '../src/i18n';
import { fakeBackend, harness, openFromSettings } from './accountHelpers';
import { createTestDatabase } from './testDb';

jest.mock('../src/account/platformSignIn', () => ({
  ...jest.requireActual('../src/account/platformSignIn'),
  availablePlatformProviders: jest.fn(() => ['apple']),
  signInWithApple: jest.fn(async () => ({ status: 'success', idToken: 'apple-id-token', nonce: 'raw-nonce-1' })),
}));

describe('platform sign-in (NFR-20)', () => {
  it('Sign in with Apple passes the ID token to the backend and signs in', async () => {
    const h = harness(createTestDatabase());
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await fireEvent.press(screen.getByTestId('signin-apple'));
    expect(await screen.findByText(t('account.signedInAs', { email: 'oauth@example.com' }))).toBeTruthy();
    expect(h.backend.calls.find((c) => c.path === '/auth/oauth/apple')?.body).toEqual({ idToken: 'apple-id-token', nonce: 'raw-nonce-1' });
    // OAuth-only account: no password field for deletion, a note instead
    expect(screen.queryByTestId('delete-password')).toBeNull();
    expect(screen.getByText(t('account.delete.oauthNote'))).toBeTruthy();
  });

  it('shows a clear message when the email already belongs to a password account (T-016)', async () => {
    const backend = fakeBackend({
      'POST /auth/oauth/apple': () => [
        409,
        { error: { code: 'account_exists_sign_in_with_password', message: 'An account with this email already exists' } },
      ],
    });
    const h = harness(createTestDatabase(), { backend });
    await render(h.element);
    await openFromSettings('settings-account', 'screen-account');
    await fireEvent.press(screen.getByTestId('signin-apple'));
    expect(await screen.findByText(t('account.error.accountExistsPassword'))).toBeTruthy();
    expect(await h.auth.isSignedIn()).toBe(false);
  });
});
