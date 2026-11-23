import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { countedSets, type LastPerformance, type SessionExerciseWithSets, type SetPerformance, type WorkoutSet } from '@gym/core';
import { AppText, Button, Screen } from '../components';
import { ActiveExerciseCard } from '../components/ActiveExerciseCard';
import { CommitTextField } from '../components/CommitTextField';
import { workoutDisplayName } from '../components/HistorySessionRow';
import { LabeledTextField } from '../components/LabeledTextField';
import { RestTimerBar, type RestRequest } from '../components/RestTimerBar';
import type { SetRowChange } from '../components/SetRowEditor';
import { WorkoutClock } from '../components/WorkoutClock';
import { useDb, useDbMutation, useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { confirmDestructive } from '../utils/confirm';
import { formatTime } from '../utils/format';
import { prKindsForSets } from '../utils/workoutRecords';

interface ExerciseContext {
  names: Record<string, string>;
  last: Record<string, LastPerformance | undefined>;
  previous: Record<string, SetPerformance[]>;
}

/**
 * The running workout (FR-7 – FR-16, FR-18 – FR-20). Every change goes straight to the
 * database through useDbMutation (NFR-13 / FR-13), so the workout survives the app being
 * closed; only text drafts are local until editing ends.
 */
export function ActiveWorkoutScreen({ navigation }: RootStackScreenProps<'ActiveWorkout'>) {
  const { colors } = useTheme();
  const db = useDb();
  const mutate = useDbMutation();
  const active = useDbQuery((d) => d.workouts.getActive());
  const settings = useDbQuery((d) => d.settings.get());
  const unit = settings.unit;

  // Names, last performance and previous-best sets only change when the exercise list does
  // (finished history is not modified while logging), so they are not re-read per set edit (NFR-9).
  const sessionId = active?.id;
  const exerciseKey = active ? active.exercises.map((e) => e.exerciseId).join('|') : '';
  const context = useMemo<ExerciseContext>(() => {
    const ctx: ExerciseContext = { names: {}, last: {}, previous: {} };
    if (!sessionId) return ctx;
    for (const exId of new Set(exerciseKey.split('|').filter(Boolean))) {
      ctx.names[exId] = db.exercises.getById(exId)?.name ?? t('sessionDetail.unknownExercise');
      ctx.last[exId] = db.workouts.getLastPerformance(exId, { excludeSessionId: sessionId });
      ctx.previous[exId] = db.history
        .getExerciseHistory(exId)
        .flatMap((h) => countedSets(h.sets).map((s) => ({ reps: s.reps, weightKg: s.weightKg })));
    }
    return ctx;
  }, [db, sessionId, exerciseKey]);

  const [restRequest, setRestRequest] = useState<RestRequest | null>(null);
  const restCounter = useRef(0);
  const [saving, setSaving] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateSaved, setTemplateSaved] = useState<string | null>(null);

  if (!active) {
    return (
      <Screen testID="screen-active-workout">
        <AppText variant="muted" testID="active-workout-none">
          {t('activeWorkout.none')}
        </AppText>
        <Button
          variant="secondary"
          title={t('activeWorkout.backToStart')}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs'))}
        />
      </Screen>
    );
  }

  const id = active.id;
  const name = workoutDisplayName(active.name);
  const nameOf = (se: SessionExerciseWithSets) => context.names[se.exerciseId] ?? '';

  const finish = () => {
    const doFinish = () => {
      mutate((d) => d.workouts.finish(id));
      navigation.replace('SessionDetail', { sessionId: id });
    };
    const anyCompleted = active.exercises.some((se) => se.sets.some((s) => s.completed));
    if (anyCompleted) doFinish();
    else confirmDestructive(t('activeWorkout.finishEmptyTitle'), t('activeWorkout.finishEmptyMessage'), doFinish, t('activeWorkout.finishConfirm'));
  };

  const discard = () =>
    confirmDestructive(
      t('activeWorkout.discardTitle'),
      t('activeWorkout.discardMessage'),
      () => {
        mutate((d) => d.workouts.discard(id));
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate('Tabs');
      },
      t('activeWorkout.discardConfirm'),
    );

  const toggleSet = (set: WorkoutSet) => {
    const updated = mutate((d) => d.workouts.toggleSetCompleted(set.id));
    if (updated.completed && settings.defaultRestSeconds > 0) {
      restCounter.current += 1;
      setRestRequest({ id: restCounter.current, seconds: settings.defaultRestSeconds });
    }
  };

  const addSet = (se: SessionExerciseWithSets) => {
    // FR-19: core copies the exercise's current last set; with no set left, seed from last time.
    const seed = se.sets.length === 0 ? context.last[se.exerciseId]?.sets[0] : undefined;
    mutate((d) => d.workouts.addSet(se.id, seed ? { reps: seed.reps, weightKg: seed.weightKg } : {}));
  };

  const removeExercise = (se: SessionExerciseWithSets) =>
    confirmDestructive(
      t('activeWorkout.removeTitle'),
      t('activeWorkout.removeMessage', { name: nameOf(se) }),
      () => mutate((d) => d.workouts.removeExercise(se.id)),
      t('activeWorkout.remove'),
    );

  const saveTemplate = () => {
    const n = templateName.trim();
    if (active.exercises.length === 0) return setTemplateError(t('activeWorkout.templateNoExercises'));
    if (!n) return setTemplateError(t('activeWorkout.templateNameRequired'));
    try {
      mutate((d) => d.workouts.saveAsTemplate(id, n));
    } catch {
      return setTemplateError(t('activeWorkout.templateSaveFailed'));
    }
    setTemplateError(null);
    setSaving(false);
    setTemplateSaved(t('activeWorkout.templateSaved', { name: n }));
  };

  return (
    <Screen testID="screen-active-workout">
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <AppText variant="large" testID="active-workout-name">
          {name}
        </AppText>
        <AppText variant="muted">{t('workoutHome.startedAt', { time: formatTime(active.startedAt) })}</AppText>
        <WorkoutClock startedAt={active.startedAt} testID="active-workout-elapsed" />
        <Button title={t('activeWorkout.finish')} onPress={finish} testID="active-workout-finish" />
      </View>

      <RestTimerBar request={restRequest} />

      {active.exercises.length === 0 ? (
        <AppText variant="muted" testID="active-workout-empty">
          {t('activeWorkout.noExercises')}
        </AppText>
      ) : null}

      {active.exercises.map((se, i) => (
        <ActiveExerciseCard
          key={se.id}
          exercise={se}
          name={nameOf(se)}
          unit={unit}
          lastPerformance={context.last[se.exerciseId]}
          records={prKindsForSets(context.previous[se.exerciseId] ?? [], se.sets)}
          isFirst={i === 0}
          isLast={i === active.exercises.length - 1}
          onMove={(delta) => mutate((d) => d.workouts.moveExercise(se.id, i + delta))}
          onRemove={() => removeExercise(se)}
          onAddSet={() => addSet(se)}
          onChangeSet={(set: WorkoutSet, change: SetRowChange) => mutate((d) => d.workouts.updateSet(set.id, change))}
          onToggleSet={toggleSet}
          onDeleteSet={(set) => mutate((d) => d.workouts.deleteSet(set.id))}
          onNoteCommit={(note) => mutate((d) => d.workouts.setExerciseNote(se.id, note))}
        />
      ))}

      <Button
        title={t('activeWorkout.addExercise')}
        onPress={() => navigation.navigate('ExercisePicker', { purpose: 'workout' })}
        testID="active-workout-add-exercise"
      />

      <CommitTextField
        label={t('activeWorkout.workoutNote')}
        placeholder={t('activeWorkout.notePlaceholder')}
        value={active.note}
        onCommit={(note) => mutate((d) => d.workouts.updateSession(id, { note }))}
        multiline
        testID="active-workout-note"
      />

      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        {saving ? (
          <>
            <LabeledTextField
              label={t('activeWorkout.templateName')}
              value={templateName}
              onChangeText={setTemplateName}
              error={templateError}
              testID="active-workout-template-name"
            />
            <View style={styles.actions}>
              <Button style={styles.action} title={t('common.save')} onPress={saveTemplate} testID="active-workout-template-save" />
              <Button
                style={styles.action}
                variant="secondary"
                title={t('common.cancel')}
                onPress={() => {
                  setSaving(false);
                  setTemplateError(null);
                }}
              />
            </View>
          </>
        ) : (
          <Button
            variant="secondary"
            title={t('activeWorkout.saveAsTemplate')}
            onPress={() => {
              setTemplateName(active.name);
              setTemplateSaved(null);
              setSaving(true);
            }}
            testID="active-workout-save-template"
          />
        )}
        {templateSaved ? (
          <AppText accessibilityLiveRegion="polite" testID="active-workout-template-saved">
            {templateSaved}
          </AppText>
        ) : null}
      </View>

      <Button variant="destructive" title={t('activeWorkout.discard')} onPress={discard} testID="active-workout-discard" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1 },
});
