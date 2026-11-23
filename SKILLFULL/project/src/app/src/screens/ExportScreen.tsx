/** Export data (FR-34, NFR-24): workouts + bodyweight as CSV; server copy as JSON when signed in. */
import React, { useState } from 'react';
import { ApiError, NetworkError, now } from '@gym/core';
import { useAccount } from '../account/AccountProvider';
import { authErrorMessage } from '../account/authErrors';
import { AppText, Button, Screen } from '../components';
import { useDb, useDbQuery } from '../db/DatabaseProvider';
import { buildBodyweightCsvFile, buildServerJsonFile, buildWorkoutsCsvFile, type ExportFile } from '../export/exportData';
import { shareExportFile } from '../export/shareFile';
import { t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';

export function ExportScreen(_props: RootStackScreenProps<'Export'>) {
  const db = useDb();
  const { signedIn, fetchServerExport } = useAccount();
  const unit = useDbQuery((d) => d.settings.get().unit);
  const counts = useDbQuery((d) => ({ workouts: d.history.listFinishedDetails().length, bodyweight: d.bodyweight.list().length }));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const share = async (make: () => Promise<ExportFile> | ExportFile) => {
    setBusy(true);
    setMessage(null);
    try {
      const file = await make();
      const outcome = await shareExportFile(file);
      setMessage(
        outcome === 'unavailable'
          ? t('export.unavailable')
          : t(outcome === 'downloaded' ? 'export.done.downloaded' : 'export.done.shared', { file: file.filename }),
      );
    } catch (err) {
      setMessage(t('export.failed', {
          message: err instanceof ApiError || err instanceof NetworkError || !(err instanceof Error) ? authErrorMessage(err) : err.message,
        }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="screen-export">
      <AppText>{t('export.intro', { unit })}</AppText>
      <AppText variant="muted">{t('export.summary', { workouts: counts.workouts, bodyweight: counts.bodyweight })}</AppText>
      <Button testID="export-workouts" title={t('export.workouts')} disabled={busy} onPress={() => void share(() => buildWorkoutsCsvFile(db, unit, now()))} />
      <Button testID="export-bodyweight" title={t('export.bodyweight')} disabled={busy} onPress={() => void share(() => buildBodyweightCsvFile(db, unit, now()))} />
      {signedIn ? (
        <>
          <Button
            testID="export-server"
            variant="secondary"
            title={t('export.server')}
            disabled={busy}
            onPress={() => void share(async () => buildServerJsonFile(await fetchServerExport(), now()))}
          />
          <AppText variant="muted">{t('export.serverHint')}</AppText>
        </>
      ) : null}
      {message ? (
        <AppText testID="export-message" accessibilityRole="alert" accessibilityLiveRegion="polite">
          {message}
        </AppText>
      ) : null}
    </Screen>
  );
}
