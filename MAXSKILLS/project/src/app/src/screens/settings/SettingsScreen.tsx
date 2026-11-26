import { exportBodyweightCsv, exportWorkoutsCsv } from '@workout/core';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, confirmAction, Heading, Screen } from '../../components';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import { logError } from '../../logger';
import type { SettingsScreenProps } from '../../navigation/types';
import { saveCsvFiles } from '../../sync/exportFiles';
import { useTheme } from '../../theme';

export default function SettingsScreen({ navigation }: SettingsScreenProps<'Settings'>) {
  const { repo, unit, setUnit, upsertMany } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  const [status, setStatus] = useState<string>();

  // FR-34: works without an account, from local data in the user's unit.
  const exportCsv = async () => {
    const day = new Date().toISOString().slice(0, 10);
    try {
      await saveCsvFiles([
        { name: `gymlog-workouts-${day}.csv`, content: exportWorkoutsCsv(repo.list('sessions'), unit) },
        { name: `gymlog-bodyweight-${day}.csv`, content: exportBodyweightCsv(repo.list('bodyweights'), unit) },
      ]);
      setStatus(t('settings.data.exportDone'));
    } catch (err) {
      logError(err, 'settings.export');
      setStatus(t('settings.data.exportFailed'));
    }
  };
  const deleteLocal = async () => {
    if (!(await confirmAction(t('settings.data.deleteLocalTitle'), t('settings.data.deleteLocalMessage'), t('common.delete')))) return;
    await repo.clearAll();
    await upsertMany('settings', []); // version bump so screens re-read the cleared repository
    setStatus(t('settings.data.deleteLocalDone'));
  };

  return (
    <Screen>
      <Heading>{t('settings.title')}</Heading>
      <Text style={{ color: colors.text, fontSize: fontSize.large }}>{t('settings.units')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Button title={t('settings.unitKg')} variant="secondary" selected={unit === 'kg'} onPress={() => setUnit('kg')} />
        <Button title={t('settings.unitLb')} variant="secondary" selected={unit === 'lb'} onPress={() => setUnit('lb')} />
      </View>
      <Button title={t('settings.account.title')} variant="secondary" onPress={() => navigation.navigate('Account')} />
      <Button title={t('settings.privacy.title')} variant="secondary" onPress={() => navigation.navigate('PrivacyPolicy')} />
      <Text style={{ color: colors.text, fontSize: fontSize.large }}>{t('settings.data.title')}</Text>
      <Button title={t('settings.data.export')} accessibilityHint={t('settings.data.exportHint')} variant="secondary" onPress={exportCsv} />
      <Button title={t('settings.data.deleteLocal')} variant="danger" onPress={deleteLocal} />
      {status ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: fontSize.body }}>{status}</Text> : null}
    </Screen>
  );
}
