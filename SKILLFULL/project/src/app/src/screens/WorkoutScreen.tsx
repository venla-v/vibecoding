import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ActiveWorkoutExistsError, type GymDatabase } from '@gym/core';
import { AppText, Button, Screen } from '../components';
import { workoutDisplayName } from '../components/HistorySessionRow';
import { WorkoutClock } from '../components/WorkoutClock';
import { useDbMutation, useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { TabScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { formatTime } from '../utils/format';

/** How many templates are offered directly on the Workout tab. */
const QUICK_TEMPLATES = 5;

/**
 * Workout tab: resume the unfinished workout (FR-13) or start a new one, empty or from a
 * template (FR-7).
 */
export function WorkoutScreen({ navigation }: TabScreenProps<'WorkoutTab'>) {
  const { colors } = useTheme();
  const mutate = useDbMutation();
  const active = useDbQuery((db) => {
    const a = db.workouts.getActive();
    return a ? { id: a.id, name: a.name, startedAt: a.startedAt } : undefined;
  });
  const templates = useDbQuery((db) => (active ? [] : db.templates.list()), [active?.id]);

  const start = (fn: (db: GymDatabase) => unknown) => {
    try {
      mutate(fn);
    } catch (e) {
      // Another workout is already running (e.g. started elsewhere): open that one instead.
      if (!(e instanceof ActiveWorkoutExistsError)) throw e;
    }
    navigation.navigate('ActiveWorkout');
  };

  if (active) {
    return (
      <Screen testID="screen-workout">
        <View style={[styles.card, { borderColor: colors.primary, backgroundColor: colors.surface }]} testID="workout-active-card">
          <AppText variant="muted">{t('workoutHome.inProgress')}</AppText>
          <AppText variant="large">{workoutDisplayName(active.name)}</AppText>
          <AppText>{t('workoutHome.startedAt', { time: formatTime(active.startedAt) })}</AppText>
          <WorkoutClock
            startedAt={active.startedAt}
            variant="body"
            format={(time) => t('workoutHome.elapsed', { time })}
            testID="workout-active-elapsed"
          />
          <Button title={t('screen.workout.resume')} onPress={() => navigation.navigate('ActiveWorkout')} testID="resume-workout" />
        </View>
      </Screen>
    );
  }

  return (
    <Screen testID="screen-workout">
      <AppText variant="muted">{t('screen.workout.noActive')}</AppText>
      <Button
        title={t('screen.workout.start')}
        testID="start-workout"
        onPress={() => start((db) => db.workouts.startEmpty())}
      />
      <AppText variant="title">{t('workoutHome.fromTemplate')}</AppText>
      {templates.length === 0 ? (
        <AppText variant="muted" testID="workout-no-templates">
          {t('workoutHome.noTemplates')}
        </AppText>
      ) : null}
      {templates.slice(0, QUICK_TEMPLATES).map((tpl) => (
        <Button
          key={tpl.id}
          variant="secondary"
          title={tpl.name}
          accessibilityLabel={t('templates.startLabel', { name: tpl.name })}
          onPress={() => start((db) => db.workouts.startFromTemplate(tpl.id))}
          testID={`workout-start-template-${tpl.id}`}
        />
      ))}
      {templates.length > QUICK_TEMPLATES ? (
        <Button variant="secondary" title={t('workoutHome.moreTemplates')} onPress={() => navigation.navigate('TemplatesTab')} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.md, borderWidth: 2, borderRadius: 12 },
});
