import { Text } from 'react-native';
import { Heading, Screen } from '../../components';
import { t } from '../../i18n';
import type { SettingsScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

const SECTION_COUNT = 8; // entries in i18n/en/privacy.json "sections"

/** Plain-language GDPR privacy policy (NFR-24..27). */
export default function PrivacyPolicyScreen(_props: SettingsScreenProps<'PrivacyPolicy'>) {
  const { colors, fontSize } = useTheme();
  const body = { color: colors.text, fontSize: fontSize.body };
  return (
    <Screen>
      <Heading>{t('settings.privacy.title')}</Heading>
      <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>{t('privacy.lastUpdated')}</Text>
      <Text style={body}>{t('privacy.intro')}</Text>
      {Array.from({ length: SECTION_COUNT }, (_, i) => [
        <Text key={`h${i}`} accessibilityRole="header" style={{ color: colors.text, fontSize: fontSize.large, fontWeight: '700' }}>{t(`privacy.sections.${i}.title`)}</Text>,
        <Text key={`b${i}`} style={body}>{t(`privacy.sections.${i}.body`)}</Text>,
      ])}
    </Screen>
  );
}
