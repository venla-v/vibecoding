import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { t } from '../../i18n';
import { confirmPasswordReset, requestPasswordReset } from '../../sync/session';
import { accountError, EmailField, isEmail, MIN_PASSWORD, PasswordField } from './fields';

/** FR-32 step 1: request a reset code by email. The message never reveals whether the account exists. */
export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!isEmail(email)) return setError(t('account.err.email'));
    try {
      await requestPasswordReset(email.trim());
      setError('');
      setSent(true);
    } catch (err) {
      setError(accountError(err, 'reset'));
    }
  }

  return (
    <section aria-labelledby="screen-title" className="settings">
      <Link to="/settings">{t('settings.back')}</Link>
      <h1 id="screen-title">{t('reset.title')}</h1>
      {sent ? (
        <>
          <p role="status">{t('reset.sent')}</p>
          <Link to="/settings/reset" className="btn primary">{t('reset.haveCode')}</Link>
        </>
      ) : (
        <form onSubmit={submit} noValidate className="settings-form" aria-label={t('reset.title')}>
          <p>{t('reset.intro')}</p>
          <EmailField label={t('account.email')} value={email} onChange={setEmail} error={error} />
          <button type="submit" className="primary">{t('reset.send')}</button>
        </form>
      )}
    </section>
  );
}

/** FR-32 step 2: /settings/reset?token=… (token optional; the email contains the code). */
export function ResetPassword() {
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ code?: string; password?: string; form?: string }>({});
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs = {
      code: code.trim() ? undefined : t('account.err.invalidCode'),
      password: password.length < MIN_PASSWORD ? t('account.err.passwordShort') : undefined,
    };
    setErrors(errs);
    if (errs.code || errs.password) return;
    try {
      await confirmPasswordReset(code.trim(), password);
      setDone(true);
    } catch (err) {
      setErrors({ form: accountError(err, 'reset') });
    }
  }

  return (
    <section aria-labelledby="screen-title" className="settings">
      <Link to="/settings">{t('settings.back')}</Link>
      <h1 id="screen-title">{t('reset.title')}</h1>
      {done ? (
        <p role="status">{t('reset.done')}</p>
      ) : (
        <form onSubmit={submit} noValidate className="settings-form" aria-label={t('reset.submit')}>
          <label className="field">
            {t('reset.code')}
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" aria-invalid={!!errors.code} />
            {errors.code && <p className="field-error">{errors.code}</p>}
          </label>
          <PasswordField label={t('account.newPassword')} value={password} onChange={setPassword} error={errors.password} autoComplete="new-password" />
          {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
          <button type="submit" className="primary">{t('reset.submit')}</button>
        </form>
      )}
    </section>
  );
}
