import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatDuration } from '@workout/core';
import { AppText, Button } from '@/components';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';
import { restTimer, useRestTimer } from './restTimer';

/** Visible rest countdown with skip / +15 s (FR-15). Renders nothing while no rest runs. */
export function RestTimerBanner() {
  const t = useT();
  const { colors, radii, spacing } = useTheme();
  const { running, remainingMs } = useRestTimer();
  if (!running) return null;
  const time = formatDuration(Math.ceil(remainingMs / 1000) * 1000);
  return (
    <View
      testID="rest-timer"
      accessibilityLabel={t('workout.restLabel', { time })}
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.primary, borderRadius: radii.md, padding: spacing.sm, gap: spacing.sm }]}
    >
      <Ionicons name="timer-outline" size={24} color={colors.text} />
      <AppText variant="number" style={styles.grow} testID="rest-timer-time">
        {t('workout.rest', { time })}
      </AppText>
      <Button
        label={t('workout.restAdd')}
        accessibilityHint={t('workout.restAddLabel')}
        variant="secondary"
        onPress={() => restTimer.extend(15)}
        testID="rest-timer-add"
      />
      <Button label={t('workout.restSkip')} variant="ghost" onPress={() => restTimer.stop()} testID="rest-timer-skip" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 2, flexWrap: 'wrap' },
  grow: { flexGrow: 1 },
});
