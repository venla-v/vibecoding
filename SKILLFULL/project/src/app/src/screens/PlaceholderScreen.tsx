import React from 'react';
import { AppText, Screen } from '../components';
import { t } from '../i18n';

/** Shared body for screens that later tasks will implement. */
export function PlaceholderScreen({ testID }: { testID: string }) {
  return (
    <Screen testID={testID}>
      <AppText variant="muted">{t('common.comingSoon')}</AppText>
    </Screen>
  );
}
