import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRestTimer } from '../hooks/useRestTimer';
import { t } from '../i18n';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { formatCountdown } from '../utils/workoutFormat';
import { AppText } from './AppText';
import { Button } from './Button';

export interface RestRequest {
  /** Changes on every request so the same duration can be restarted. */
  id: number;
  seconds: number;
}

export interface RestTimerBarProps {
  request: RestRequest | null;
  now?: () => number;
}

/**
 * Rest countdown shown after a set is completed (FR-15): remaining time, +15 s, skip.
 * Holds its own ticking state so the rest of the workout screen does not re-render.
 */
export function RestTimerBar({ request, now }: RestTimerBarProps) {
  const { colors } = useTheme();
  const timer = useRestTimer({ now });
  const [finished, setFinished] = useState(false);
  const { start } = timer;
  const skipped = React.useRef(false);

  useEffect(() => {
    if (request) {
      skipped.current = false;
      setFinished(false);
      start(request.seconds);
    }
  }, [request, start]);

  const wasRunning = React.useRef(false);
  useEffect(() => {
    if (wasRunning.current && !timer.running && !skipped.current) setFinished(true);
    wasRunning.current = timer.running;
  }, [timer.running, timer.remaining]);

  if (!timer.running && !finished) return null;
  return (
    <View testID="rest-timer" style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {timer.running ? (
        <>
          <AppText variant="title" accessibilityLiveRegion="polite" testID="rest-timer-remaining">
            {t('restTimer.remaining', { time: formatCountdown(timer.remaining) })}
          </AppText>
          <View style={styles.actions}>
            <Button
              variant="secondary"
              title={t('restTimer.add15')}
              accessibilityLabel={t('restTimer.add15Label')}
              onPress={() => timer.addSeconds(15)}
              testID="rest-timer-add"
            />
            <Button variant="secondary" title={t('restTimer.skip')} onPress={() => {
                skipped.current = true;
                timer.skip();
              }}
              testID="rest-timer-skip" />
          </View>
        </>
      ) : (
        <>
          <AppText accessibilityLiveRegion="polite" testID="rest-timer-done">
            {t('restTimer.done')}
          </AppText>
          <Button variant="secondary" title={t('restTimer.dismiss')} onPress={() => setFinished(false)} testID="rest-timer-dismiss" />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
