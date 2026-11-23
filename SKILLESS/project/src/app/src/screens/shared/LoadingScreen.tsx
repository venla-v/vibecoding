import { ActivityIndicator, View } from 'react-native';
import { AppText, Button } from '@/components';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';

/** Shown while the local database loads (NFR-8) or when loading failed. */
export function LoadingScreen({ error, onRetry }: { error?: string; onRetry?: () => void }) {
  const t = useT();
  const { colors, spacing } = useTheme();
  return (
    <View
      testID="loading-screen"
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl, backgroundColor: colors.background }}
    >
      {error ? (
        <>
          <AppText variant="heading" accessibilityRole="alert">{t('common.storageLoadFailed')}</AppText>
          <AppText tone="muted">{error}</AppText>
          {onRetry ? <Button label={t('common.retry')} onPress={onRetry} /> : null}
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={colors.primary} accessibilityLabel={t('common.loading')} />
          <AppText tone="muted">{t('common.loading')}</AppText>
        </>
      )}
    </View>
  );
}
