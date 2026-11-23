import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog';
import { plural, t } from '../../i18n';
import { syncNow } from '../../sync/syncEngine';
import { changePassword, deleteAccount, dismissConflicts, signIn, signOut, useAccount, type AccountView } from '../../sync/session';
import { accountError, EmailField, isEmail, MIN_PASSWORD, PasswordField } from './fields';

/** FR-31, FR-35: optional account, sign up / in / out, change password, delete account. */
export default function AccountSection() {
  const account = useAccount();
  const [status, setStatus] = useState('');
  return (
    <section aria-labelledby="account-title" className="settings-section">
      <h2 id="account-title">{t('account.title')}</h2>
      {!account ? (
        <p>{t('common.loading')}</p>
      ) : account.status === 'signedOut' ? (
        <SignedOut account={account} />
      ) : (
        <SignedIn account={account} onStatus={setStatus} />
      )}
      <p role="status" className="status">{status}</p>
    </section>
  );
}

function SignedOut({ account }: { account: AccountView }) {
  const [mode, setMode] = useState<'register' | 'login'>(account.lastError === 'expired' ? 'login' : 'register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs = {
      email: isEmail(email) ? undefined : t('account.err.email'),
      password: mode === 'register' && password.length < MIN_PASSWORD ? t('account.err.passwordShort')
        : !password ? t('account.err.required') : undefined,
    };
    setErrors(errs);
    if (errs.email || errs.password) return;
    setBusy(true);
    try {
      await signIn(mode, email.trim(), password);
    } catch (err) {
      setErrors({ form: accountError(err, mode) });
      setBusy(false);
    }
  }

  return (
    <>
      {account.lastError === 'expired' && <p className="notice" role="alert">{t('account.expired')}</p>}
      <p className="muted">{t('account.optional')}</p>
      <form onSubmit={submit} noValidate className="settings-form" aria-label={mode === 'register' ? t('account.create') : t('account.signIn')}>
        <EmailField label={t('account.email')} value={email} onChange={setEmail} error={errors.email} />
        <PasswordField label={t('account.password')} value={password} onChange={setPassword} error={errors.password}
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <button type="submit" className="primary" disabled={busy}>
          {mode === 'register' ? t('account.create') : t('account.signIn')}
        </button>
        <button type="button" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setErrors({}); }}>
          {mode === 'register' ? t('account.haveAccount') : t('account.noAccount')}
        </button>
        <Link to="/settings/forgot" className="btn">{t('account.forgot')}</Link>
      </form>
    </>
  );
}

function SignedIn({ account, onStatus }: { account: AccountView & { email: string }; onStatus(s: string): void }) {
  const [keepData, setKeepData] = useState(true);
  const [dialog, setDialog] = useState<'signOut' | 'delete' | null>(null);
  const [error, setError] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');

  async function confirmSignOut() {
    setDialog(null);
    try {
      await signOut(keepData);
      onStatus(t('account.signedOut'));
    } catch (e) {
      setError(accountError(e));
    }
  }

  async function confirmDelete() {
    setDialog(null);
    try {
      await deleteAccount(deletePassword);
      onStatus(t('account.deleted'));
    } catch (e) {
      setDeleteError(accountError(e, 'password'));
    }
  }

  const c = account.conflicts;
  return (
    <>
      <p><strong>{t('account.signedInAs', { email: account.email })}</strong></p>
      <p>
        {account.status === 'syncing' ? t('account.syncing')
          : account.lastSyncAt ? t('account.lastSync', { time: new Date(account.lastSyncAt).toLocaleString() })
          : t('account.neverSynced')}
      </p>
      {account.lastError === 'offline' && <p className="notice">{t('account.offline')}</p>}
      {account.lastError === 'server' && <p className="notice">{t('account.serverError')}</p>}
      <button type="button" onClick={() => void syncNow()} disabled={account.status === 'syncing'}>{t('account.syncNow')}</button>

      {c && (c.server > 0 || c.client > 0) && (
        <div className="notice" role="status">
          {c.server > 0 && <p>{plural(c.server, 'account.conflictsServer')}</p>}
          {c.client > 0 && <p>{plural(c.client, 'account.conflictsClient')}</p>}
          <p>{t('account.conflictsKept')}</p>
          <button type="button" onClick={() => void dismissConflicts()}>{t('account.dismiss')}</button>
        </div>
      )}

      <ChangePassword onStatus={onStatus} />

      <fieldset className="settings-form">
        <legend>{t('account.afterSignOut')}</legend>
        <label className="choice">
          <input type="radio" name="keep" checked={keepData} onChange={() => setKeepData(true)} /> {t('account.keepData')}
        </label>
        <label className="choice">
          <input type="radio" name="keep" checked={!keepData} onChange={() => setKeepData(false)} /> {t('account.removeData')}
        </label>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="button" onClick={() => { setError(''); setDialog('signOut'); }}>{t('account.signOut')}</button>
      </fieldset>

      <form className="settings-form danger-zone" aria-label={t('account.delete')}
        onSubmit={(e) => { e.preventDefault(); setDeleteError(deletePassword ? '' : t('account.err.required')); if (deletePassword) setDialog('delete'); }}>
        <p className="muted">{t('account.deleteHint')}</p>
        <PasswordField label={t('account.password')} value={deletePassword} onChange={setDeletePassword} error={deleteError} />
        <button type="submit" className="danger">{t('account.delete')}</button>
      </form>

      <ConfirmDialog open={dialog === 'signOut'} title={t('account.signOutTitle')}
        message={keepData ? t('account.signOutKeep') : t('account.signOutRemove')}
        confirmLabel={t('account.signOut')} destructive={!keepData}
        onConfirm={() => void confirmSignOut()} onCancel={() => setDialog(null)} />
      <ConfirmDialog open={dialog === 'delete'} title={t('account.deleteTitle')} message={t('account.deleteMessage')}
        confirmLabel={t('account.delete')} destructive onConfirm={() => void confirmDelete()} onCancel={() => setDialog(null)} />
    </>
  );
}

function ChangePassword({ onStatus }: { onStatus(s: string): void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next.length < MIN_PASSWORD) return setError(t('account.err.passwordShort'));
    try {
      await changePassword(current, next);
      setError('');
      setCurrent('');
      setNext('');
      onStatus(t('account.passwordChanged'));
    } catch (err) {
      setError(accountError(err, 'password'));
    }
  }

  return (
    <details>
      <summary>{t('account.changePassword')}</summary>
      <form onSubmit={submit} noValidate className="settings-form" aria-label={t('account.changePassword')}>
        <PasswordField label={t('account.currentPassword')} value={current} onChange={setCurrent} />
        <PasswordField label={t('account.newPassword')} value={next} onChange={setNext} autoComplete="new-password" />
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="submit">{t('account.changePassword')}</button>
      </form>
    </details>
  );
}
