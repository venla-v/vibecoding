import { useId, useState } from 'react';
import { t } from '../../i18n';
import { ApiError } from '../../sync/api';
import { UnsyncedChangesError } from '../../sync/session';

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
export const MIN_PASSWORD = 8;

/** User-facing message for an account/API failure. */
export function accountError(e: unknown, ctx: 'login' | 'register' | 'password' | 'reset' | 'other' = 'other'): string {
  if (e instanceof UnsyncedChangesError) return t('account.err.unsynced');
  if (!(e instanceof ApiError)) return e instanceof TypeError ? t('account.err.offline') : t('account.err.server');
  if (e.status === 401 && ctx === 'login') return t('account.err.credentials');
  if (e.status === 401) return t('account.expired');
  if (e.status === 409) return t('account.err.emailTaken');
  if (e.status === 429) return t('account.err.tooMany');
  if (e.status === 403) return t('account.err.wrongPassword');
  if (e.status === 400 && ctx === 'reset') return t('account.err.invalidCode');
  if (e.status === 400) return t('account.err.passwordShort');
  return t('account.err.server');
}

interface FieldProps {
  label: string;
  value: string;
  onChange(v: string): void;
  error?: string;
  autoComplete?: string;
}

export function EmailField({ label, value, onChange, error }: FieldProps) {
  const id = useId();
  return (
    <label className="field">
      {label}
      <input type="email" autoComplete="email" value={value} onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} />
      {error && <p id={`${id}-err`} className="field-error">{error}</p>}
    </label>
  );
}

/** Password input with a show/hide toggle. */
export function PasswordField({ label, value, onChange, error, autoComplete = 'current-password' }: FieldProps) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-row">
        <input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value}
          onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} />
        <button type="button" aria-pressed={show} aria-label={t('account.showPassword')} onClick={() => setShow(!show)}>
          {show ? '🙈' : '👁'}
        </button>
      </div>
      {error && <p id={`${id}-err`} className="field-error">{error}</p>}
    </div>
  );
}
