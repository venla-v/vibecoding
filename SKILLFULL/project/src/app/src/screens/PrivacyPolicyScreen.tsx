/** Privacy policy (NFR-24, NFR-25, NFR-26): plain-language explanation shown in the app. */
import React from 'react';
import { View } from 'react-native';
import { AppText, Screen } from '../components';
import { t, type TranslationKey } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';

/** Section ids; each has `privacy.<id>.title` and `privacy.<id>.body` in en.ts. */
export const PRIVACY_SECTIONS = ['device', 'account', 'health', 'purpose', 'storage', 'rights', 'tracking', 'prediction', 'contact'] as const;

export function PrivacyPolicyScreen(_props: RootStackScreenProps<'PrivacyPolicy'>) {
  return (
    <Screen testID="screen-privacy">
      <AppText>{t('privacy.intro')}</AppText>
      {PRIVACY_SECTIONS.map((id) => (
        <View key={id} style={{ gap: 4 }} testID={`privacy-${id}`}>
          <AppText variant="large">{t(`privacy.${id}.title` as TranslationKey)}</AppText>
          <AppText>{t(`privacy.${id}.body` as TranslationKey)}</AppText>
        </View>
      ))}
      <AppText variant="muted">{t('privacy.updated')}</AppText>
    </Screen>
  );
}
