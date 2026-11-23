import React, { useEffect, useState } from 'react';
import type { EpochMs } from '@gym/core';
import { t } from '../i18n';
import { formatElapsed } from '../utils/workoutFormat';
import { AppText, type TextVariant } from './AppText';

export interface WorkoutClockProps {
  startedAt: EpochMs;
  variant?: TextVariant;
  /** Wrap the time, e.g. "Elapsed: {time}". */
  format?: (time: string) => string;
  /** Injectable clock for tests. */
  now?: () => number;
  testID?: string;
}

/**
 * Live elapsed time since the workout start (FR-11). Ticks once per second in its own
 * component so only this text re-renders (NFR-9).
 */
export function WorkoutClock({ startedAt, variant = 'title', format, now = Date.now, testID }: WorkoutClockProps) {
  const [current, setCurrent] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setCurrent(now()), 1000);
    return () => clearInterval(id);
  }, [now]);
  const time = formatElapsed(current - startedAt);
  return (
    <AppText variant={variant} testID={testID} accessibilityLabel={t('activeWorkout.elapsedLabel', { time })}>
      {format ? format(time) : time}
    </AppText>
  );
}
