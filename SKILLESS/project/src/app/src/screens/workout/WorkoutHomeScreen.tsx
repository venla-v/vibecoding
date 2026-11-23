import { useState } from 'react';
import { useRouter } from 'expo-router';
import { setProgress } from '@workout/core';
import { AppText, Button, Card, ErrorText, ListItem, ScreenContainer, SectionHeader } from '@/components';
import { ElapsedTime } from '@/features/workout/ElapsedTime';
import { errorMessage, useT } from '@/i18n';
import { selectActiveSession, selectTemplates, useAppActions, useAppStore } from '@/store';

/** Workout tab: resume the unfinished workout (FR-13) or start a new one (FR-7). */
export function WorkoutHomeScreen() {
  const t = useT();
  const router = useRouter();
  const actions = useAppActions();
  const active = useAppStore(selectActiveSession);
  const templates = useAppStore(selectTemplates);
  const [error, setError] = useState<string | null>(null);

  const openActive = () => router.push('/workout/active');

  const start = (fn: () => void) => {
    try {
      setError(null);
      fn();
      openActive();
    } catch (e) {
      // ACTIVE_WORKOUT_EXISTS (e.g. started on another screen/device): the resume card shows up.
      setError(errorMessage(e));
    }
  };

  if (active) {
    const progress = setProgress(active);
    const name = active.name ?? t('workout.defaultName');
    return (
      <ScreenContainer testID="screen-workout-home">
        <Card testID="workout-resume-card">
          <AppText variant="caption" tone="muted">
            {t('workout.inProgress')}
          </AppText>
          <AppText variant="title">{name}</AppText>
          <ElapsedTime session={active} />
          <AppText tone="muted">{t('workout.progress', { completed: progress.completed, total: progress.total })}</AppText>
          <Button
            testID="workout-resume"
            label={t('workout.resume')}
            icon="play"
            accessibilityHint={t('workout.resumeHint')}
            onPress={openActive}
          />
        </Card>
        <ErrorText>{error}</ErrorText>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer testID="screen-workout-home">
      <Button
        testID="workout-start-empty"
        label={t('workout.startEmpty')}
        icon="add"
        accessibilityHint={t('workout.startEmptyHint')}
        onPress={() => start(() => actions.startEmptyWorkout())}
      />
      <ErrorText>{error}</ErrorText>
      <SectionHeader title={t('workout.quickStart')} />
      {templates.length === 0 ? (
        <Card>
          <AppText tone="muted">{t('workout.noTemplates')}</AppText>
          <Button label={t('workout.goToTemplates')} variant="secondary" onPress={() => router.push('/templates')} />
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {templates.map((tpl) => (
            <ListItem
              key={tpl.id}
              testID={`workout-template-${tpl.id}`}
              icon="play-circle-outline"
              title={tpl.name}
              subtitle={t('workout.exerciseCount', { count: tpl.exercises.length })}
              accessibilityHint={t('workout.startTemplateHint')}
              onPress={() => start(() => actions.startWorkoutFromTemplate(tpl.id))}
            />
          ))}
        </Card>
      )}
    </ScreenContainer>
  );
}
