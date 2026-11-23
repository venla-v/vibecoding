import React from 'react';
import { StyleSheet, View } from 'react-native';
import { formatWeight, type ThemePreference, type WeightUnit } from '@gym/core';
import { useAccount } from '../account/AccountProvider';
import { AppText, ListItem, NumberStepper, Screen } from '../components';
import { ExerciseChoiceChips } from '../components/ExerciseChoiceChips';
import { useDbMutation, useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { TabScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { SyncStatusPanel } from '../sync/SyncStatusPanel';

const THEMES: ThemePreference[] = ['system', 'light', 'dark'];

/** Settings (FR-33, NFR-4, NFR-7): unit, theme, rest timer, language, links, sync status. */
export function SettingsScreen({ navigation }: TabScreenProps<'SettingsTab'>) {
  const settings = useDbQuery((db) => db.settings.get());
  const conflictCount = useDbQuery((db) => db.syncState.listConflicts().length);
  const mutate = useDbMutation();
  const { signedIn } = useAccount();

  return (
    <Screen testID="screen-settings">
      <View style={styles.section}>
        <AppText variant="large">{t('settings.section.general')}</AppText>
        <ExerciseChoiceChips<WeightUnit>
          testID="settings-unit"
          label={t('settings.unit.label')}
          selected={settings.unit}
          onSelect={(unit) => mutate((db) => db.settings.update({ unit }))}
          options={[
            { value: 'kg', label: t('settings.unit.kg') },
            { value: 'lb', label: t('settings.unit.lb') },
          ]}
        />
        <AppText variant="muted" testID="settings-unit-preview">
          {t('settings.unit.preview', { weight: formatWeight(100, settings.unit) })}
        </AppText>

        <AppText>{t('settings.theme.label')}</AppText>
        <ExerciseChoiceChips<ThemePreference>
          testID="settings-theme"
          label={t('settings.theme.label')}
          selected={settings.theme}
          onSelect={(theme) => mutate((db) => db.settings.update({ theme }))}
          options={THEMES.map((v) => ({ value: v, label: t(`settings.theme.${v}`) }))}
        />

        <NumberStepper
          testID="settings-rest"
          label={t('settings.rest.label')}
          value={settings.defaultRestSeconds}
          step={15}
          min={0}
          max={3600}
          unit={t('settings.rest.unit')}
          onChange={(defaultRestSeconds) => mutate((db) => db.settings.update({ defaultRestSeconds }))}
        />
        <AppText variant="muted">{settings.defaultRestSeconds === 0 ? t('settings.rest.off') : t('settings.rest.hint')}</AppText>

        <AppText>{t('settings.language.label')}</AppText>
        <ExerciseChoiceChips<string>
          testID="settings-language"
          label={t('settings.language.label')}
          selected={settings.language}
          onSelect={(language) => mutate((db) => db.settings.update({ language }))}
          options={[{ value: 'en', label: t('settings.language.en') }]}
        />
      </View>

      <View style={styles.section}>
        <AppText variant="large">{t('settings.section.sync')}</AppText>
        <SyncStatusPanel />
        {signedIn || conflictCount > 0 ? (
          <ListItem
            testID="settings-conflicts"
            title={t('settings.link.conflicts', { count: conflictCount })}
            onPress={() => navigation.navigate('SyncConflicts')}
          />
        ) : null}
      </View>

      <View>
        <ListItem testID="settings-account" title={t('screen.settings.account')} onPress={() => navigation.navigate('Account')} />
        <ListItem testID="settings-bodyweight" title={t('screen.settings.bodyweight')} onPress={() => navigation.navigate('Bodyweight')} />
        <ListItem testID="settings-export" title={t('settings.link.export')} onPress={() => navigation.navigate('Export')} />
        <ListItem testID="settings-privacy" title={t('settings.link.privacy')} onPress={() => navigation.navigate('PrivacyPolicy')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
});
