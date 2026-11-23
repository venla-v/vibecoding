import React from 'react';
import type { SessionSummary } from '@gym/core';
import { t } from '../i18n';
import { formatDate, formatDuration } from '../utils/format';
import { ListItem } from './ListItem';

export interface HistorySessionRowProps {
  session: SessionSummary;
  onPress: () => void;
  testID?: string;
}

/** Display name of a workout; empty-started workouts have no name. */
export function workoutDisplayName(name: string): string {
  return name.trim() !== '' ? name : t('history.untitledWorkout');
}

/** One finished workout in the history list (FR-21): name, date, duration, counts. */
export function HistorySessionRow({ session, onPress, testID }: HistorySessionRowProps) {
  const name = workoutDisplayName(session.name);
  const date = formatDate(session.startedAt);
  const duration = formatDuration(session.durationMs);
  const counts = t('history.counts', { exercises: session.exerciseCount, sets: session.setCount });
  return (
    <ListItem
      testID={testID}
      title={name}
      subtitle={`${date} · ${duration}`}
      trailing={counts}
      onPress={onPress}
      accessibilityLabel={`${name}, ${date}, ${t('history.durationA11y', { duration })}, ${counts}`}
      accessibilityHint={t('history.openHint')}
    />
  );
}
