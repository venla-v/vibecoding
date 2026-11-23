/** Maps auth/sync errors from @gym/core (ApiError codes from the backend, NetworkError) to UI text. */
import { ApiError, NetworkError } from '@gym/core';
import { t, type TranslationKey } from '../i18n';

const CODE_KEYS: Record<string, TranslationKey> = {
  email_taken: 'account.error.emailTaken',
  account_exists_sign_in_with_password: 'account.error.accountExistsPassword',
  account_exists_sign_in_with_other_provider: 'account.error.accountExistsOtherProvider',
  invalid_credentials: 'account.error.invalidCredentials',
  invalid_reset_token: 'account.error.invalidResetToken',
  invalid_id_token: 'account.error.invalidIdToken',
  rate_limited: 'account.error.rateLimited',
  reauthentication_required: 'account.error.reauthRequired',
  session_expired: 'account.error.sessionExpired',
  not_signed_in: 'account.error.sessionExpired',
  invalid_refresh_token: 'account.error.sessionExpired',
  no_password: 'account.error.noPassword',
};

/** Human-readable message for an error thrown by AuthApiClient. */
export function authErrorMessage(err: unknown): string {
  if (err instanceof NetworkError || (err as { name?: string } | null)?.name === 'NetworkError') return t('account.error.network');
  if (err instanceof ApiError) {
    const key = CODE_KEYS[err.code];
    if (key) return t(key);
    if (err.code === 'validation_error') {
      if (/password/i.test(err.message) && /at least/i.test(err.message)) return t('account.error.passwordTooShort');
      if (/email/i.test(err.message)) return t('account.error.invalidEmail');
      return t('account.error.invalidInput');
    }
    if (err.status === 429) return t('account.error.rateLimited');
    if (err.status >= 500) return t('account.error.server');
  }
  return t('account.error.unknown');
}

export const MIN_PASSWORD_LENGTH = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Client-side checks before calling the backend (the backend validates again). */
export function validateEmail(email: string): string | null {
  return EMAIL_RE.test(email.trim()) ? null : t('account.error.invalidEmail');
}

export function validateNewPassword(password: string, confirm?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return t('account.error.passwordTooShort');
  if (confirm !== undefined && confirm !== password) return t('account.error.passwordMismatch');
  return null;
}
