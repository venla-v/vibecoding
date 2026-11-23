import { useEffect, useState } from 'react';
import { formatDuration, workoutDurationMs, type WorkoutSession } from '@workout/core';
import { AppText, type AppTextProps } from '@/components';
import { useT } from '@/i18n';

/**
 * Live elapsed time since the workout started (FR-11). Computed from `startedAt`, so it is
 * correct after a restart; only this small component re-renders every second (NFR-9).
 */
export function ElapsedTime({ session, ...rest }: { session: Pick<WorkoutSession, 'startedAt' | 'endedAt'> } & AppTextProps) {
  const t = useT();
  const [, setTick] = useState(0);
  useEffect(() => {
    if (session.endedAt) return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [session.endedAt]);
  const time = formatDuration(workoutDurationMs(session as WorkoutSession));
  return (
    <AppText variant="number" accessibilityLabel={t('workout.elapsedLabel', { time })} {...rest}>
      {time}
    </AppText>
  );
}
