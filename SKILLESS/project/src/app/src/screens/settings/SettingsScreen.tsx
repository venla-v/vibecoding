import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import type { ThemePreference, WeightUnit } from '@workout/core';
import { AppText, Card, ErrorText, ListItem, NumberField, ScreenContainer, SectionHeader, SegmentedControl } from '@/components';
import { useSettings, useWeightFormat } from '@/hooks';
import { errorMessage, useT } from '@/i18n';
import { useAppActions } from '@/store';
import { useAccount } from '@/account';

export const MAX_REST_SECONDS = 600;
const REST_STEP = 15;

/** Settings / profile (FR-33 units, NFR-4 theme, FR-15 default rest timer, account entry). */
export function SettingsScreen() {
  const t = useT();
  const router = useRouter();
  const settings = useSettings();
  const actions = useAppActions();
  const wf = useWeightFormat();
  const account = useAccount();
  const [restText, setRestText] = useState(String(settings.restTimerSeconds));
  const [restError, setRestError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);

  // Keep the field in sync when the value changes elsewhere (e.g. sync).
  useEffect(() => setRestText(String(settings.restTimerSeconds)), [settings.restTimerSeconds]);

  const run = (fn: () => void) => {
    try {
      setError(null);
      fn();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const commitRest = (seconds: number) => {
    const clamped = Math.max(0, Math.min(MAX_REST_SECONDS, Math.round(seconds)));
    setRestError(undefined);
    setRestText(String(clamped));
    if (clamped !== settings.restTimerSeconds) run(() => actions.updateSettings({ restTimerSeconds: clamped }));
  };

  const onRestText = (text: string) => {
    setRestText(text);
    if (text.trim() === '') return;
    const n = /^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN;
    if (!Number.isFinite(n) || n > MAX_REST_SECONDS) {
      setRestError(t('errors.INVALID_VALUE'));
      return;
    }
    commitRest(n);
  };

  return (
    <ScreenContainer testID="screen-settings">
      <ErrorText>{error}</ErrorText>

      <Card>
        <SectionHeader title={t('settings.unitsSection')} />
        <SegmentedControl<WeightUnit>
          testID="settings-units"
          label={t('settings.unitsSection')}
          value={settings.units}
          onChange={(units) => run(() => actions.updateSettings({ units }))}
          options={[
            { value: 'kg', label: t('settings.unitKgShort'), accessibilityLabel: t('settings.unitKg') },
            { value: 'lb', label: t('settings.unitLbShort'), accessibilityLabel: t('settings.unitLb') },
          ]}
        />
        <AppText variant="caption" tone="muted" testID="settings-units-example">
          {t('settings.exampleWeight', { value: wf.format(100) })}
        </AppText>
        <AppText variant="caption" tone="muted">{t('settings.unitsHint')}</AppText>
      </Card>

      <Card>
        <SectionHeader title={t('settings.themeSection')} />
        <SegmentedControl<ThemePreference>
          testID="settings-theme"
          label={t('settings.themeSection')}
          value={settings.theme}
          onChange={(theme) => run(() => actions.updateSettings({ theme }))}
          options={[
            { value: 'system', label: t('settings.themeSystem') },
            { value: 'light', label: t('settings.themeLight') },
            { value: 'dark', label: t('settings.themeDark') },
          ]}
        />
      </Card>

      <Card>
        <SectionHeader title={t('settings.restTimerSection')} />
        <NumberField
          testID="settings-rest-input"
          label={t('settings.restTimerLabel')}
          value={restText}
          onChangeText={onRestText}
          onBlur={() => {
            if (restText.trim() === '' || restError) {
              setRestError(undefined);
              setRestText(String(settings.restTimerSeconds));
            }
          }}
          onStep={(dir) => commitRest(settings.restTimerSeconds + dir * REST_STEP)}
          unit="s"
          error={restError}
        />
        <AppText variant="caption" tone="muted">{t('settings.restTimerHint')}</AppText>
      </Card>

      <Card>
        <SectionHeader title={t('settings.accountSection')} />
        <ListItem
          testID="settings-account"
          icon="person-circle-outline"
          title={t('settings.accountRow')}
          subtitle={
            account.status === 'signedIn'
              ? t('account.signedInAs', { email: account.user?.email ?? account.user?.providers.join(', ') ?? '' })
              : t('settings.accountRowHint')
          }
          onPress={() => router.push('/account')}
        />
        <ListItem
          testID="settings-privacy"
          icon="shield-checkmark-outline"
          title={t('account.privacy')}
          subtitle={t('account.privacyHint')}
          onPress={() => router.push('/privacy')}
        />
      </Card>
    </ScreenContainer>
  );
}
