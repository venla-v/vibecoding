/**
 * Account (FR-31, FR-32, FR-35, NFR-20): optional account for backup/sync.
 * Signed out: explanation + sign in / create account / password reset + Apple/Google sign-in.
 * Signed in: email, sync status, change password, sign out (keeps data), delete account.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { OAuthProvider } from '@gym/core';
import { AppleSignInButton } from '../account/AppleSignInButton';
import { useAccount } from '../account/AccountProvider';
import { authErrorMessage, validateEmail, validateNewPassword } from '../account/authErrors';
import { GoogleSignInButton } from '../account/GoogleSignInButton';
import { availablePlatformProviders, type PlatformSignInResult } from '../account/platformSignIn';
import { AppText, Button, Screen } from '../components';
import { ExerciseChoiceChips } from '../components/ExerciseChoiceChips';
import { LabeledTextField } from '../components/LabeledTextField';
import { t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { SyncStatusPanel } from '../sync/SyncStatusPanel';
import { confirmDestructive } from '../utils/confirm';

type Notice = { kind: 'info' | 'error'; text: string } | null;

function NoticeText({ notice }: { notice: Notice }) {
  const { colors } = useTheme();
  if (!notice) return null;
  return (
    <AppText
      testID={notice.kind === 'error' ? 'account-error' : 'account-message'}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={notice.kind === 'error' ? { color: colors.destructive } : undefined}
    >
      {notice.text}
    </AppText>
  );
}

/** Runs an async action with busy state and error mapping. */
function useAction(setNotice: (n: Notice) => void) {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<string | null | void>) => {
    setBusy(true);
    setNotice(null);
    try {
      const msg = await fn();
      if (msg) setNotice({ kind: 'info', text: msg });
    } catch (err) {
      setNotice({ kind: 'error', text: authErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

type Mode = 'signIn' | 'register' | 'reset';

function SignedOutView({ notice, setNotice }: { notice: Notice; setNotice: (n: Notice) => void }) {
  const account = useAccount();
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [code, setCode] = useState('');
  const { busy, run } = useAction(setNotice);
  const providers = availablePlatformProviders();

  const fail = (text: string) => setNotice({ kind: 'error', text });

  const submit = () => {
    const emailErr = validateEmail(email);
    if (emailErr) return fail(emailErr);
    if (mode === 'register') {
      const pwErr = validateNewPassword(password, confirm);
      if (pwErr) return fail(pwErr);
      void run(async () => {
        return (await account.register(email, password)) ? t('account.signedInDone') : t('account.switch.cancelled');
      });
    } else {
      if (!password) return fail(t('account.error.required'));
      void run(async () => {
        return (await account.login(email, password)) ? t('account.signedInDone') : t('account.switch.cancelled');
      });
    }
  };

  const onPlatformResult = (provider: OAuthProvider) => (r: PlatformSignInResult) => {
    if (r.status === 'success') {
      void run(async () => {
        return (await account.oauthSignIn(provider, r.idToken, r.nonce))
          ? t('account.signedInDone')
          : t('account.switch.cancelled');
      });
    } else if (r.status === 'error') {
      fail(t('account.error.invalidIdToken'));
    } else if (r.status === 'not_configured') {
      fail(t('account.error.providerUnavailable'));
    }
  };

  const requestReset = () => {
    const emailErr = validateEmail(email);
    if (emailErr) return fail(emailErr);
    void run(async () => {
      await account.requestPasswordReset(email);
      setResetStep('confirm');
      return t('account.reset.sent', { email: email.trim() });
    });
  };

  const confirmReset = () => {
    if (!code.trim()) return fail(t('account.error.required'));
    const pwErr = validateNewPassword(password, confirm);
    if (pwErr) return fail(pwErr);
    void run(async () => {
      await account.confirmPasswordReset(code, password);
      setMode('signIn');
      setResetStep('request');
      setPassword('');
      setConfirm('');
      setCode('');
      return t('account.reset.done');
    });
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    setNotice(null);
    setConfirm('');
  };

  const emailField = (
    <LabeledTextField
      testID="account-email"
      label={t('account.email')}
      value={email}
      onChangeText={setEmail}
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType="email-address"
      autoComplete="email"
      textContentType="emailAddress"
    />
  );

  return (
    <View style={styles.section}>
      <AppText variant="large">{t('account.intro.title')}</AppText>
      <AppText>{t('account.intro.body')}</AppText>

      {mode === 'reset' ? (
        <View style={styles.section} testID="account-reset">
          <AppText variant="large">{t('account.reset.title')}</AppText>
          {resetStep === 'request' ? (
            <>
              <AppText variant="muted">{t('account.reset.intro')}</AppText>
              {emailField}
              <Button testID="reset-request" title={t('account.reset.send')} disabled={busy} onPress={requestReset} />
              <Button
                testID="reset-have-code"
                variant="secondary"
                title={t('account.reset.haveCode')}
                onPress={() => setResetStep('confirm')}
              />
            </>
          ) : (
            <>
              <LabeledTextField testID="reset-code" label={t('account.reset.code')} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
              <LabeledTextField testID="reset-password" label={t('account.reset.newPassword')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
              <LabeledTextField testID="reset-password-confirm" label={t('account.passwordConfirm')} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password" />
              <AppText variant="muted">{t('account.passwordHint')}</AppText>
              <Button testID="reset-confirm" title={t('account.reset.confirm')} disabled={busy} onPress={confirmReset} />
            </>
          )}
          <NoticeText notice={notice} />
          <Button testID="reset-back" variant="secondary" title={t('account.backToSignIn')} onPress={() => switchMode('signIn')} />
        </View>
      ) : (
        <View style={styles.section}>
          <ExerciseChoiceChips<Mode>
            testID="account-mode"
            label={t('account.mode.label')}
            selected={mode}
            onSelect={switchMode}
            options={[
              { value: 'signIn', label: t('account.mode.signIn') },
              { value: 'register', label: t('account.mode.register') },
            ]}
          />
          {emailField}
          <LabeledTextField
            testID="account-password"
            label={t('account.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          />
          {mode === 'register' ? (
            <>
              <LabeledTextField
                testID="account-password-confirm"
                label={t('account.passwordConfirm')}
                value={confirm}
                onChangeText={setConfirm}
                secureTextEntry
                autoComplete="new-password"
              />
              <AppText variant="muted">{t('account.passwordHint')}</AppText>
            </>
          ) : null}
          <NoticeText notice={notice} />
          <Button
            testID="account-submit"
            title={busy ? t('account.busy') : mode === 'register' ? t('account.register') : t('account.signIn')}
            disabled={busy}
            onPress={submit}
          />
          {mode === 'signIn' ? (
            <Button testID="account-forgot" variant="secondary" title={t('account.mode.reset')} onPress={() => switchMode('reset')} />
          ) : null}
          {providers.length > 0 ? (
            <View style={styles.section}>
              <AppText variant="muted">{t('account.or')}</AppText>
              {providers.includes('apple') ? <AppleSignInButton disabled={busy} onResult={onPlatformResult('apple')} /> : null}
              {providers.includes('google') ? <GoogleSignInButton disabled={busy} onResult={onPlatformResult('google')} /> : null}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

function SignedInView({ notice, setNotice }: { notice: Notice; setNotice: (n: Notice) => void }) {
  const account = useAccount();
  const { busy, run } = useAction(setNotice);
  const hasPassword = account.user?.hasPassword ?? true;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [nextConfirm, setNextConfirm] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  const changePassword = () => {
    if (!current) return setNotice({ kind: 'error', text: t('account.error.required') });
    const err = validateNewPassword(next, nextConfirm);
    if (err) return setNotice({ kind: 'error', text: err });
    void run(async () => {
      await account.changePassword(current, next);
      setCurrent('');
      setNext('');
      setNextConfirm('');
      return t('account.changePassword.done');
    });
  };

  const signOut = () =>
    confirmDestructive(
      t('account.signOut.confirmTitle'),
      t('account.signOut.confirmMessage'),
      () => {
        void run(async () => {
          await account.signOut();
          return t('account.signedOutDone');
        });
      },
      t('account.signOut'),
    );

  const deleteAccount = () => {
    if (hasPassword && !deletePassword) return setNotice({ kind: 'error', text: t('account.delete.passwordRequired') });
    confirmDestructive(
      t('account.delete.confirmTitle'),
      t('account.delete.confirmMessage'),
      () => {
        void run(async () => {
          await account.deleteAccount(hasPassword ? deletePassword : undefined);
          setDeletePassword('');
          return t('account.delete.done');
        });
      },
      t('account.delete.confirmLabel'),
    );
  };

  return (
    <View style={styles.section}>
      <AppText variant="large" testID="account-signed-in">
        {account.user?.email ? t('account.signedInAs', { email: account.user.email }) : t('account.signedInNoEmail')}
      </AppText>
      <NoticeText notice={notice} />
      <SyncStatusPanel />

      {hasPassword ? (
        <View style={styles.section}>
          <AppText variant="large">{t('account.changePassword.title')}</AppText>
          <LabeledTextField testID="change-current" label={t('account.changePassword.current')} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
          <LabeledTextField testID="change-new" label={t('account.changePassword.new')} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" />
          <LabeledTextField testID="change-new-confirm" label={t('account.passwordConfirm')} value={nextConfirm} onChangeText={setNextConfirm} secureTextEntry autoComplete="new-password" />
          <Button testID="change-submit" variant="secondary" title={t('account.changePassword.submit')} disabled={busy} onPress={changePassword} />
        </View>
      ) : null}

      <Button testID="account-signout" variant="secondary" title={t('account.signOut')} disabled={busy} onPress={signOut} />

      <View style={styles.section}>
        <AppText variant="large">{t('account.delete.title')}</AppText>
        <AppText>{t('account.delete.explain')}</AppText>
        {hasPassword ? (
          <LabeledTextField
            testID="delete-password"
            label={t('account.delete.passwordLabel')}
            value={deletePassword}
            onChangeText={setDeletePassword}
            secureTextEntry
            autoComplete="current-password"
          />
        ) : (
          <AppText variant="muted">{t('account.delete.oauthNote')}</AppText>
        )}
        <Button testID="account-delete" variant="destructive" title={t('account.delete.button')} disabled={busy} onPress={deleteAccount} />
      </View>
    </View>
  );
}

export function AccountScreen(_props: RootStackScreenProps<'Account'>) {
  const { signedIn, ready } = useAccount();
  const [notice, setNotice] = useState<Notice>(null);
  return (
    <Screen testID="screen-account">
      {!ready ? <AppText variant="muted">{t('common.loading')}</AppText> : null}
      {signedIn ? <SignedInView notice={notice} setNotice={setNotice} /> : <SignedOutView notice={notice} setNotice={setNotice} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
});
