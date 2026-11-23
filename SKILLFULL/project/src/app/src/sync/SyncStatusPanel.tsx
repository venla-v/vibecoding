/** Sync status (NFR-12): state, last sync time, pending changes, "Sync now". */
import React from 'react';
import { View } from 'react-native';
import { useAccount } from '../account/AccountProvider';
import { AppText, Button } from '../components';
import { t } from '../i18n';
import { formatDate, formatTime } from '../utils/format';

export function SyncNowButton() {
  const { syncNow, syncStatus } = useAccount();
  return (
    <Button
      testID="sync-now"
      variant="secondary"
      title={syncStatus.state === 'syncing' ? t('sync.state.syncing') : t('sync.now')}
      disabled={syncStatus.state === 'syncing'}
      onPress={() => {
        void syncNow();
      }}
    />
  );
}

export function SyncStatusPanel() {
  const { signedIn, syncStatus, pendingChanges } = useAccount();
  if (!signedIn) {
    return (
      <AppText variant="muted" testID="sync-status">
        {t('sync.signedOut')}
      </AppText>
    );
  }
  const last = syncStatus.lastSyncedAt;
  return (
    <View style={{ gap: 8 }} testID="sync-panel">
      <AppText testID="sync-status" accessibilityLiveRegion="polite">
        {t(`sync.state.${syncStatus.state}`)}
      </AppText>
      <AppText variant="muted" testID="sync-last">
        {last ? t('sync.lastSynced', { time: `${formatDate(last)}, ${formatTime(last)}` }) : t('sync.never')}
      </AppText>
      <AppText variant="muted" testID="sync-pending">
        {t('sync.pending', { count: pendingChanges })}
      </AppText>
      <SyncNowButton />
    </View>
  );
}
