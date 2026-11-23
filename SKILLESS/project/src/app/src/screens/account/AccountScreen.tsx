import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Card, ErrorText, ListItem, ScreenContainer, SectionHeader, SegmentedControl, TextField, confirmAction, useToast } from '@/components';
import { useAccount, useAccountService } from '@/account';
import { isApiError } from '@/api';
import { buildLocalCsvExport, shareFile, type FileSharer } from '@/export';
import { useSettings } from '@/hooks';
import { errorMessage, formatDate, t, useT, type TranslationKey } from '@/i18n';
import { useAppStore, useAppStoreApi } from '@/store';
import { useTheme } from '@/theme';

/** Error text for API errors (account.errors.*) and store/core errors. */
export function accountErrorMessage(e: unknown): string {
  if (isApiError(e)) return t(`account.errors.${e.code}` as TranslationKey);
  return errorMessage(e);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

/** Runs an async action with busy flag + error text. */
function useAsyncAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (name: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(accountErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, setError, run };
}

/**
 * Account screen (FR-31, FR-32, FR-34, FR-35, NFR-12, NFR-20, NFR-22, NFR-24).
 * Signed out: account is optional; sign in / register / password reset; export + delete local data.
 * Signed in: sync status, change password, sign out (all devices), export, delete account.
 */
export function AccountScreen({ sharer = shareFile }: { sharer?: FileSharer }) {
  const account = useAccount();
  const router = useRouter();
  const t = useT();
  return (
    <ScreenContainer testID="screen-account">
      {account.status === 'loading' ? (
        <AppText tone="muted">{t('common.loading')}</AppText>
      ) : account.status === 'signedIn' ? (
        <SignedInView />
      ) : (
        <SignedOutView />
      )}
      <ExportCard sharer={sharer} />
      {account.status === 'signedOut' ? <DeleteLocalCard /> : null}
      {account.status === 'signedIn' ? <DeleteAccountCard /> : null}
      <Card>
        <ListItem
          testID="account-privacy"
          icon="shield-checkmark-outline"
          title={t('account.privacy')}
          subtitle={t('account.privacyHint')}
          onPress={() => router.push('/privacy')}
        />
      </Card>
    </ScreenContainer>
  );
}

type Mode = 'signIn' | 'register' | 'forgot' | 'reset';

function SignedOutView() {
  const t = useT();
  const service = useAccountService();
  const account = useAccount();
  const toast = useToast();
  const { spacing } = useTheme();
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string; code?: string }>({});
  const { busy, error, setError, run } = useAsyncAction();

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
    setFieldErrors({});
    if (m === 'signIn' || m === 'register') setInfo(null);
  };

  const validate = (fields: { email?: boolean; password?: boolean; code?: boolean }) => {
    const errs: typeof fieldErrors = {};
    if (fields.email && !EMAIL_RE.test(email.trim())) errs.email = t('account.invalidEmail');
    if (fields.password) {
      if (mode === 'signIn') {
        if (password.length === 0) errs.password = t('account.required');
      } else if (password.length < MIN_PASSWORD) errs.password = t('account.passwordTooShort');
    }
    if (fields.code && code.trim() === '') errs.code = t('account.required');
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const submit = () => {
    if (mode === 'signIn') {
      if (!validate({ email: true, password: true })) return;
      void run('submit', async () => {
        await service.signIn(email, password);
        setPassword('');
        toast.show({ message: t('account.welcome') });
      });
    } else if (mode === 'register') {
      if (!validate({ email: true, password: true })) return;
      void run('submit', async () => {
        await service.register(email, password);
        setPassword('');
        toast.show({ message: t('account.welcome') });
      });
    } else if (mode === 'forgot') {
      if (!validate({ email: true })) return;
      void run('submit', async () => {
        await service.requestPasswordReset(email);
        setInfo(t('account.resetSent', { email: email.trim() }));
        setMode('reset');
      });
    } else {
      if (!validate({ code: true, password: true })) return;
      void run('submit', async () => {
        await service.resetPassword(code, password);
        setCode('');
        setPassword('');
        setInfo(t('account.resetDone'));
        setMode('signIn');
      });
    }
  };

  const social = (provider: 'apple' | 'google') =>
    void run(provider, async () => {
      await service.socialSignIn(provider);
      toast.show({ message: t('account.welcome') });
    });

  const socialAvailable = service.hasSocialProvider('apple') || service.hasSocialProvider('google');
  const submitLabel =
    mode === 'signIn'
      ? t('account.signIn')
      : mode === 'register'
        ? t('account.register')
        : mode === 'forgot'
          ? t('account.sendResetLink')
          : t('account.setNewPassword');

  return (
    <>
      <Card>
        <SectionHeader title={t('account.optionalTitle')} />
        <AppText>{t('account.optionalText')}</AppText>
      </Card>
      {account.notice === 'sessionExpired' ? (
        <Card>
          <AppText tone="danger" accessibilityLiveRegion="polite" testID="account-session-expired">
            {t('account.sessionExpired')}
          </AppText>
        </Card>
      ) : null}
      <Card>
        {mode === 'signIn' || mode === 'register' ? (
          <SegmentedControl<Mode>
            testID="account-mode"
            label={t('account.title')}
            value={mode}
            onChange={switchMode}
            options={[
              { value: 'signIn', label: t('account.modeSignIn') },
              { value: 'register', label: t('account.modeRegister') },
            ]}
          />
        ) : (
          <>
            <SectionHeader title={t('account.forgotTitle')} />
            {mode === 'forgot' ? <AppText>{t('account.forgotText')}</AppText> : null}
          </>
        )}
        {info ? (
          <AppText tone="success" accessibilityLiveRegion="polite" testID="account-info">
            {info}
          </AppText>
        ) : null}
        {mode !== 'reset' ? (
          <TextField
            testID="account-email"
            label={t('account.email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            error={fieldErrors.email}
          />
        ) : (
          <TextField
            testID="account-reset-code"
            label={t('account.resetCode')}
            value={code}
            onChangeText={setCode}
            autoCapitalize="none"
            autoCorrect={false}
            error={fieldErrors.code}
          />
        )}
        {mode !== 'forgot' ? (
          <TextField
            testID="account-password"
            label={mode === 'reset' ? t('account.newPassword') : t('account.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
            textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
            hint={mode === 'signIn' ? undefined : t('account.passwordHint')}
            error={fieldErrors.password}
          />
        ) : null}
        <ErrorText>{error}</ErrorText>
        <Button testID="account-submit" label={submitLabel} onPress={submit} loading={busy === 'submit'} />
        <View style={{ gap: spacing.xs }}>
          {mode === 'signIn' ? (
            <Button testID="account-forgot" variant="ghost" label={t('account.forgotPassword')} onPress={() => switchMode('forgot')} />
          ) : null}
          {mode === 'forgot' ? (
            <Button testID="account-have-code" variant="ghost" label={t('account.haveCode')} onPress={() => switchMode('reset')} />
          ) : null}
          {mode === 'forgot' || mode === 'reset' ? (
            <Button testID="account-back" variant="ghost" label={t('account.backToSignIn')} onPress={() => switchMode('signIn')} />
          ) : null}
        </View>
      </Card>
      <Card>
        <SectionHeader title={t('account.socialTitle')} />
        <Button
          testID="account-apple"
          variant="secondary"
          icon="logo-apple"
          label={t('account.signInApple')}
          disabled={!service.hasSocialProvider('apple')}
          loading={busy === 'apple'}
          onPress={() => social('apple')}
        />
        <Button
          testID="account-google"
          variant="secondary"
          icon="logo-google"
          label={t('account.signInGoogle')}
          disabled={!service.hasSocialProvider('google')}
          loading={busy === 'google'}
          onPress={() => social('google')}
        />
        {!socialAvailable ? (
          <AppText variant="caption" tone="muted" testID="account-social-unavailable">
            {t('account.socialUnavailable')}
          </AppText>
        ) : null}
      </Card>
    </>
  );
}

function SyncStatusText() {
  const t = useT();
  const { sync } = useAccount();
  const pending = useAppStore((s) => Object.keys(s.sync.dirty).length);
  let text: string;
  if (sync.phase === 'syncing') text = t('account.syncSyncing');
  else if (sync.phase === 'offline') text = t('account.syncOffline');
  else if (sync.phase === 'error')
    text = t('account.syncError', { message: t(`account.errors.${sync.lastErrorCode ?? 'unknown'}` as TranslationKey) });
  else if (sync.lastSyncedAt)
    text = `${t('account.syncIdle')} · ${t('account.lastSynced', { time: formatDate(sync.lastSyncedAt, { dateStyle: 'short', timeStyle: 'short' }) })}`;
  else text = t('account.syncNever');
  return (
    <View>
      <AppText testID="account-sync-status" accessibilityLiveRegion="polite" tone={sync.phase === 'error' ? 'danger' : 'default'}>
        {text}
      </AppText>
      {pending > 0 && sync.phase !== 'syncing' ? (
        <AppText variant="caption" tone="muted" testID="account-pending">
          {t('account.pendingChanges', { count: pending })}
        </AppText>
      ) : null}
      {sync.conflicts > 0 ? (
        <AppText variant="caption" tone="muted" testID="account-conflicts">
          {t('account.conflicts', { count: sync.conflicts })}
        </AppText>
      ) : null}
      {sync.rejected > 0 ? (
        <AppText variant="caption" tone="danger" testID="account-rejected">
          {t('account.rejected', { count: sync.rejected })}
        </AppText>
      ) : null}
    </View>
  );
}

function SignedInView() {
  const t = useT();
  const service = useAccountService();
  const account = useAccount();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [pwError, setPwError] = useState<string | undefined>();
  const { busy, error, run } = useAsyncAction();
  const user = account.user;
  const hasPassword = user?.hasPassword !== false;

  const changePassword = () => {
    if (next.length < MIN_PASSWORD) {
      setPwError(t('account.passwordTooShort'));
      return;
    }
    setPwError(undefined);
    void run('password', async () => {
      await service.changePassword(current, next);
      setCurrent('');
      setNext('');
      toast.show({ message: t('account.passwordChanged') });
    });
  };

  return (
    <>
      <Card>
        <SectionHeader title={t('account.title')} />
        <AppText testID="account-email-label">
          {user?.email
            ? t('account.signedInAs', { email: user.email })
            : t('account.signedInSocial', { provider: user?.providers.join(', ') ?? '' })}
        </AppText>
      </Card>
      <Card>
        <SectionHeader title={t('account.syncSection')} />
        <SyncStatusText />
        <Button
          testID="account-sync-now"
          variant="secondary"
          icon="sync-outline"
          label={t('account.syncNow')}
          loading={account.sync.phase === 'syncing'}
          onPress={() => void service.syncNow()}
        />
      </Card>
      <ErrorText>{error}</ErrorText>
      {hasPassword ? (
        <Card>
          <SectionHeader title={t('account.changePasswordSection')} />
          <TextField
            testID="account-current-password"
            label={t('account.currentPassword')}
            value={current}
            onChangeText={setCurrent}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />
          <TextField
            testID="account-new-password"
            label={t('account.newPassword')}
            value={next}
            onChangeText={setNext}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            hint={t('account.passwordHint')}
            error={pwError}
          />
          <Button
            testID="account-change-password"
            variant="secondary"
            label={t('account.changePassword')}
            loading={busy === 'password'}
            onPress={changePassword}
          />
        </Card>
      ) : null}
      <Card>
        <SectionHeader title={t('account.sessionsSection')} />
        <Button
          testID="account-sign-out"
          variant="secondary"
          icon="log-out-outline"
          label={t('account.signOut')}
          accessibilityHint={t('account.signOutHint')}
          loading={busy === 'signOut'}
          onPress={() =>
            void run('signOut', async () => {
              await service.signOut();
              toast.show({ message: t('account.signedOut') });
            })
          }
        />
        <Button
          testID="account-sign-out-all"
          variant="ghost"
          label={t('account.signOutAll')}
          loading={busy === 'signOutAll'}
          onPress={() =>
            void run('signOutAll', async () => {
              const ok = await confirmAction({
                title: t('account.signOutAllConfirm'),
                message: t('account.signOutAllMessage'),
                confirmLabel: t('account.signOutAll'),
                destructive: false,
              });
              if (!ok) return;
              await service.signOutAll();
              toast.show({ message: t('account.signedOut') });
            })
          }
        />
      </Card>
    </>
  );
}

function ExportCard({ sharer }: { sharer: FileSharer }) {
  const t = useT();
  const store = useAppStoreApi();
  const service = useAccountService();
  const account = useAccount();
  const settings = useSettings();
  const toast = useToast();
  const { busy, error, run } = useAsyncAction();
  return (
    <Card>
      <SectionHeader title={t('account.exportSection')} />
      <AppText>{t('account.exportText', { unit: settings.units })}</AppText>
      <ErrorText>{error}</ErrorText>
      <Button
        testID="account-export-csv"
        variant="secondary"
        icon="download-outline"
        label={t('account.exportCsv')}
        loading={busy === 'csv'}
        onPress={() =>
          void run('csv', async () => {
            const exp = buildLocalCsvExport(store.getState());
            for (const f of exp.files) await sharer(f);
            toast.show({ message: t('account.exportDone') });
          })
        }
      />
      {account.status === 'signedIn' ? (
        <Button
          testID="account-export-json"
          variant="ghost"
          icon="cloud-download-outline"
          label={t('account.exportJson')}
          loading={busy === 'json'}
          onPress={() =>
            void run('json', async () => {
              const data = await service.exportServerJson();
              const date = new Date().toISOString().slice(0, 10);
              await sharer({ filename: `workout-backup-${date}.json`, mimeType: 'application/json', content: JSON.stringify(data, null, 2) });
              toast.show({ message: t('account.exportDone') });
            })
          }
        />
      ) : null}
    </Card>
  );
}

function DeleteLocalCard() {
  const t = useT();
  const service = useAccountService();
  const toast = useToast();
  const { busy, error, run } = useAsyncAction();
  return (
    <Card>
      <SectionHeader title={t('account.dangerSection')} />
      <AppText>{t('account.deleteLocalText')}</AppText>
      <ErrorText>{error}</ErrorText>
      <Button
        testID="account-delete-local"
        variant="danger"
        icon="trash-outline"
        label={t('account.deleteLocal')}
        loading={busy === 'local'}
        onPress={() =>
          void run('local', async () => {
            const ok = await confirmAction({ title: t('account.deleteLocalConfirm'), message: t('account.deleteLocalMessage') });
            if (!ok) return;
            await service.deleteLocalData();
            toast.show({ message: t('account.localDeleted') });
          })
        }
      />
    </Card>
  );
}

function DeleteAccountCard() {
  const t = useT();
  const service = useAccountService();
  const hasPassword = useAccount().user?.hasPassword !== false;
  const toast = useToast();
  const [value, setValue] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const { busy, error, run } = useAsyncAction();
  const onDelete = () => {
    if (value.trim() === '') {
      setFieldError(t('account.required'));
      return;
    }
    if (!hasPassword && value.trim() !== 'DELETE') {
      setFieldError(t('account.typeDeleteError'));
      return;
    }
    setFieldError(undefined);
    void run('delete', async () => {
      const ok = await confirmAction({
        title: t('account.deleteAccountConfirm'),
        message: t('account.deleteAccountMessage'),
        confirmLabel: t('account.deleteAccount'),
      });
      if (!ok) return;
      await service.deleteAccount(hasPassword ? { password: value } : { confirm: 'DELETE' });
      setValue('');
      toast.show({ message: t('account.accountDeleted') });
    });
  };
  return (
    <Card>
      <SectionHeader title={t('account.dangerSection')} />
      <AppText>{t('account.deleteAccountText')}</AppText>
      <TextField
        testID="account-delete-confirm"
        label={hasPassword ? t('account.deleteAccountPassword') : t('account.deleteAccountTypeDelete')}
        value={value}
        onChangeText={setValue}
        secureTextEntry={hasPassword}
        autoCapitalize="none"
        error={fieldError}
      />
      <ErrorText>{error}</ErrorText>
      <Button testID="account-delete" variant="danger" icon="trash-outline" label={t('account.deleteAccount')} loading={busy === 'delete'} onPress={onDelete} />
    </Card>
  );
}
