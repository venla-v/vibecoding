import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, confirmAction, Heading, Screen, TextField } from '../../components';
import { t } from '../../i18n';
import type { SettingsScreenProps } from '../../navigation/types';
import { UnsyncedChangesError, useSync } from '../../sync/SyncContext';
import type { ConflictEntry } from '../../sync/syncService';
import { useTheme } from '../../theme';

function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  const { colors, spacing, fontSize } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked }} onPress={() => onChange(!checked)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 }}>
      <View style={{ width: 24, height: 24, borderWidth: 2, borderRadius: 4, borderColor: colors.primary, backgroundColor: checked ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {checked ? <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>✓</Text> : null}
      </View>
      <Text style={{ flex: 1, color: colors.text, fontSize: fontSize.body }}>{label}</Text>
    </Pressable>
  );
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const when = (iso: string) => new Date(iso).toLocaleString();
/** Human label of a record: name (exercise/template), date (bodyweight), start day (workout), else id. */
const recordLabel = (r: ConflictEntry['discarded']) => {
  const x = r as { name?: string; date?: string; startedAt?: string };
  return x.name ?? x.date ?? x.startedAt?.slice(0, 10) ?? r.id;
};

export default function AccountScreen({ navigation }: SettingsScreenProps<'Account'>) {
  const sync = useSync();
  const { colors, fontSize } = useTheme();
  const [mode, setMode] = useState<'signIn' | 'reset'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePw, setDeletePw] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [consent, setConsent] = useState(false);
  const [wipeLocal, setWipeLocal] = useState(false);
  const [unsynced, setUnsynced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [info, setInfo] = useState<string>();

  // Signed out (incl. account deletion): drop typed credentials and consent.
  useEffect(() => {
    if (sync.user) return;
    setEmail(''); setPassword(''); setNewPassword(''); setDeletePw(''); setResetCode(''); setResetSent(false); setConsent(false); setMode('signIn'); setUnsynced(false);
  }, [sync.user]);

  const text = { color: colors.text, fontSize: fontSize.body };
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true); setError(undefined); setInfo(undefined);
    try { await fn(); if (done) setInfo(done); } catch (err) { setError(message(err)); } finally { setBusy(false); }
  };
  const needPassword = (pw: string, fn: () => Promise<unknown>) => (pw.length < 8 ? Promise.reject(new Error(t('settings.account.passwordTooShort'))) : fn());
  const feedback = (
    <>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: fontSize.body }}>{error}</Text> : null}
      {info ? <Text accessibilityLiveRegion="polite" style={text}>{info}</Text> : null}
    </>
  );

  if (!sync.user) {
    return (
      <Screen>
        <Heading>{t('settings.account.title')}</Heading>
        <Text style={text}>{t('settings.account.optional')}</Text>
        {sync.lastError ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: fontSize.body }}>{sync.lastError}</Text> : null}
        <TextField label={t('settings.account.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />
        {mode === 'signIn' ? (
          <>
            <TextField label={t('settings.account.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
            {feedback}
            <Button title={t('settings.account.signIn')} disabled={busy} onPress={() => run(() => sync.signIn(email, password))} />
            <Checkbox label={t('settings.account.consent')} checked={consent} onChange={setConsent} />
            <Button title={t('settings.account.readPolicy')} variant="secondary" onPress={() => navigation.navigate('PrivacyPolicy')} />
            <Button title={t('settings.account.register')} variant="secondary" disabled={busy}
              onPress={() => (consent ? run(() => needPassword(password, () => sync.register(email, password))) : setError(t('settings.account.consentRequired')))} />
            <Button title={t('settings.account.forgot')} variant="secondary" onPress={() => { setMode('reset'); setError(undefined); setInfo(undefined); }} />
          </>
        ) : (
          <>
            <Text style={text}>{t('settings.account.resetIntro')}</Text>
            <Button title={t('settings.account.sendReset')} disabled={busy} onPress={() => run(async () => { await sync.requestReset(email); setResetSent(true); }, t('settings.account.resetSent'))} />
            {resetSent ? (
              <>
                <TextField label={t('settings.account.resetCode')} value={resetCode} onChangeText={setResetCode} autoCapitalize="none" />
                <TextField label={t('settings.account.newPassword')} value={newPassword} onChangeText={setNewPassword} secureTextEntry autoComplete="new-password" />
                <Button title={t('settings.account.confirmReset')} disabled={busy}
                  onPress={() => run(() => needPassword(newPassword, () => sync.confirmReset(resetCode, newPassword)), t('settings.account.passwordChanged'))} />
              </>
            ) : null}
            {feedback}
            <Button title={t('settings.account.backToSignIn')} variant="secondary" onPress={() => setMode('signIn')} />
          </>
        )}
      </Screen>
    );
  }

  const signOut = async () => {
    const ok = await confirmAction(t('settings.account.signOutTitle'), t(wipeLocal ? 'settings.account.signOutWipeMessage' : 'settings.account.signOutMessage'), t('settings.account.signOut'));
    if (!ok) return;
    setUnsynced(false);
    await run(() => sync.signOut({ wipeLocal }).catch((err) => { if (err instanceof UnsyncedChangesError) setUnsynced(true); throw err; }));
  };
  const wipeAnyway = async () => {
    const ok = await confirmAction(t('settings.account.wipeAnywayTitle'), t('settings.account.wipeAnywayMessage'), t('settings.account.wipeAnyway'));
    if (ok) await run(() => sync.signOut({ wipeLocal: true, force: true }));
  };
  const deleteAccount = async () => {
    if (!deletePw) { setError(t('settings.account.deletePassword')); return; }
    const ok = await confirmAction(t('settings.account.deleteConfirmTitle'), t('settings.account.deleteConfirmMessage'), t('common.delete'));
    if (ok) await run(() => sync.deleteAccount(deletePw));
  };

  return (
    <Screen>
      <Heading>{t('settings.account.title')}</Heading>
      <Text style={text}>{t('settings.account.signedInAs')}</Text>
      <Text style={[text, { fontWeight: '700' }]}>{sync.user.email}</Text>
      <Text style={text}>{t(`settings.account.status.${sync.status}`)}</Text>
      {sync.lastError ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: fontSize.body }}>{sync.lastError}</Text> : null}
      <Text style={text}>{sync.lastSyncAt ? t('settings.account.lastSync', { time: new Date(sync.lastSyncAt).toLocaleString() }) : t('settings.account.neverSynced')}</Text>
      <Button title={t('settings.account.syncNow')} disabled={sync.status === 'syncing'} onPress={() => void sync.syncNow()} />
      <Text style={text}>{t('settings.account.conflicts', { count: sync.conflictsCount })}</Text>
      {sync.conflictsCount > 0 ? (
        <>
          <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>{t('settings.account.conflictsHint')}</Text>
          <Heading>{t('settings.account.conflictsTitle')}</Heading>
          {sync.conflicts.map((c) => (
            <View key={`${c.at}/${c.collection}/${c.id}`}>
              <Text style={[text, { fontWeight: '700' }]}>{t('settings.account.conflictItem', { collection: t(`settings.account.collections.${c.collection}`), name: recordLabel(c.discarded) })}</Text>
              <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>
                {t('settings.account.conflictDetail', { time: when(c.at), kept: when(c.kept.updatedAt), discarded: when(c.discarded.updatedAt) })}
              </Text>
              <Button title={t('settings.account.restoreConflict')} variant="secondary" disabled={busy} onPress={() => run(() => sync.restoreConflict(c))} />
            </View>
          ))}
        </>
      ) : null}

      {feedback}

      <Heading>{t('settings.account.changePassword')}</Heading>
      <TextField label={t('settings.account.currentPassword')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
      <TextField label={t('settings.account.newPassword')} value={newPassword} onChangeText={setNewPassword} secureTextEntry autoComplete="new-password" />
      <Button title={t('settings.account.changePassword')} disabled={busy}
        onPress={() => run(() => needPassword(newPassword, () => sync.changePassword(password, newPassword)), t('settings.account.passwordChanged'))} />

      <Checkbox label={t('settings.account.wipeOnSignOut')} checked={wipeLocal} onChange={setWipeLocal} />
      <Button title={t('settings.account.signOut')} variant="secondary" disabled={busy} onPress={signOut} />
      {unsynced ? (
        <>
          <Button title={t('settings.account.signOutKeep')} disabled={busy} onPress={() => { setUnsynced(false); void run(() => sync.signOut({ wipeLocal: false })); }} />
          <Button title={t('settings.account.wipeAnyway')} variant="danger" disabled={busy} onPress={wipeAnyway} />
        </>
      ) : null}

      <Heading>{t('settings.account.deleteTitle')}</Heading>
      <Text style={text}>{t('settings.account.deleteExplain')}</Text>
      <TextField label={t('settings.account.deletePassword')} value={deletePw} onChangeText={setDeletePw} secureTextEntry autoComplete="password" />
      <Button title={t('settings.account.deleteTitle')} variant="danger" disabled={busy} onPress={deleteAccount} />
    </Screen>
  );
}
