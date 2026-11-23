import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { SessionExerciseWithSets } from '@gym/core';
import { AppText, Button, Screen } from '../components';
import { workoutDisplayName } from '../components/HistorySessionRow';
import { SetRowEditor } from '../components/SetRowEditor';
import { useDbMutation, useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';
import { fontSize, MIN_TOUCH, spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { confirmDestructive } from '../utils/confirm';
import { formatDate, formatDuration, formatTime } from '../utils/format';

/**
 * One past workout (FR-17, FR-21): date, times, duration, note, exercises and sets.
 * Edit mode changes sets, the note and the exercise list through the workouts repository,
 * which works on finished sessions too. Deleting asks for confirmation (NFR-5).
 */
export function SessionDetailScreen({ route, navigation }: RootStackScreenProps<'SessionDetail'>) {
  const { sessionId } = route.params;
  const { colors } = useTheme();
  const mutate = useDbMutation();
  const session = useDbQuery((db) => db.history.getSession(sessionId), [sessionId]);
  const unit = useDbQuery((db) => db.settings.get().unit);
  const exerciseNames = useDbQuery(
    (db) => {
      const names: Record<string, string> = {};
      for (const se of session?.exercises ?? []) {
        names[se.exerciseId] = db.exercises.getById(se.exerciseId)?.name ?? t('sessionDetail.unknownExercise');
      }
      return names;
    },
    [session],
  );
  const [editing, setEditing] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  if (!session || session.deletedAt != null) {
    return (
      <Screen testID="screen-session-detail">
        <AppText variant="muted">{t('sessionDetail.notFound')}</AppText>
      </Screen>
    );
  }

  const saveNote = () => {
    if (noteDraft !== session.note) mutate((db) => db.workouts.updateSession(sessionId, { note: noteDraft }));
  };
  const toggleEditing = () => {
    if (editing) saveNote();
    else setNoteDraft(session.note);
    setEditing(!editing);
  };
  const deleteWorkout = () =>
    confirmDestructive(t('sessionDetail.deleteTitle'), t('sessionDetail.deleteMessage'), () => {
      mutate((db) => db.history.deleteSession(sessionId));
      navigation.goBack();
    });
  const removeExercise = (se: SessionExerciseWithSets) =>
    confirmDestructive(
      t('sessionDetail.removeExerciseTitle'),
      t('sessionDetail.removeExerciseMessage', { name: exerciseNames[se.exerciseId] ?? '' }),
      () => mutate((db) => db.workouts.removeExercise(se.id)),
      t('sessionDetail.removeExercise'),
    );

  const duration = session.endedAt != null ? formatDuration(session.endedAt - session.startedAt) : '—';

  return (
    <Screen testID="screen-session-detail">
      <AppText variant="large">{workoutDisplayName(session.name)}</AppText>
      <View accessible accessibilityLabel={`${formatDate(session.startedAt)}, ${t('sessionDetail.timeRange', {
        start: formatTime(session.startedAt),
        end: session.endedAt != null ? formatTime(session.endedAt) : '—',
      })}, ${t('history.durationA11y', { duration })}`}>
        <AppText testID="session-date">{formatDate(session.startedAt)}</AppText>
        <AppText variant="muted">
          {t('sessionDetail.timeRange', {
            start: formatTime(session.startedAt),
            end: session.endedAt != null ? formatTime(session.endedAt) : '—',
          })}
        </AppText>
        <AppText variant="muted" testID="session-duration">
          {t('sessionDetail.duration', { duration })}
        </AppText>
      </View>

      <Button
        title={editing ? t('sessionDetail.doneEditing') : t('sessionDetail.edit')}
        variant={editing ? 'primary' : 'secondary'}
        onPress={toggleEditing}
        testID="session-edit-toggle"
      />

      <View style={styles.section}>
        <AppText variant="title">{t('sessionDetail.note')}</AppText>
        {editing ? (
          <TextInput
            testID="session-note-input"
            accessibilityLabel={t('sessionDetail.note')}
            value={noteDraft}
            onChangeText={setNoteDraft}
            onBlur={saveNote}
            onEndEditing={saveNote}
            multiline
            placeholder={t('sessionDetail.notePlaceholder')}
            placeholderTextColor={colors.textMuted}
            style={[styles.noteInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
          />
        ) : (
          <AppText variant={session.note ? 'body' : 'muted'} testID="session-note">
            {session.note || t('sessionDetail.noNote')}
          </AppText>
        )}
      </View>

      {session.exercises.length === 0 ? <AppText variant="muted">{t('sessionDetail.noExercises')}</AppText> : null}

      {session.exercises.map((se) => {
        const name = exerciseNames[se.exerciseId] ?? t('sessionDetail.unknownExercise');
        return (
          <View key={se.id} style={[styles.exercise, { borderColor: colors.border }]} testID={`session-exercise-${se.id}`}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={name}
              accessibilityHint={t('sessionDetail.exerciseHistoryHint')}
              onPress={() => navigation.navigate('ExerciseHistory', { exerciseId: se.exerciseId })}
              style={styles.exerciseName}
              testID={`session-exercise-name-${se.id}`}
            >
              <AppText variant="title" style={{ color: colors.primary, textDecorationLine: 'underline' }}>
                {name}
              </AppText>
            </Pressable>
            {se.note ? <AppText variant="muted">{se.note}</AppText> : null}
            {se.sets.length === 0 ? <AppText variant="muted">{t('sessionDetail.noSets')}</AppText> : null}
            {se.sets.map((set, i) => (
              <SetRowEditor
                key={set.id}
                testID={`set-${set.id}`}
                index={i + 1}
                reps={set.reps}
                weightKg={set.weightKg}
                completed={set.completed}
                unit={unit}
                editable={editing}
                onChange={(change) => mutate((db) => db.workouts.updateSet(set.id, change))}
                onToggleCompleted={() => mutate((db) => db.workouts.toggleSetCompleted(set.id))}
                onDelete={() => mutate((db) => db.workouts.deleteSet(set.id))}
              />
            ))}
            {editing ? (
              <View style={styles.row}>
                <Button
                  title={t('sessionDetail.addSet')}
                  accessibilityLabel={t('sessionDetail.addSetLabel', { name })}
                  variant="secondary"
                  onPress={() => mutate((db) => db.workouts.addSet(se.id))}
                  testID={`add-set-${se.id}`}
                />
                <Button
                  title={t('sessionDetail.removeExercise')}
                  accessibilityLabel={t('sessionDetail.removeExerciseLabel', { name })}
                  variant="destructive"
                  onPress={() => removeExercise(se)}
                  testID={`remove-exercise-${se.id}`}
                />
              </View>
            ) : null}
          </View>
        );
      })}

      <Button
        title={t('sessionDetail.deleteWorkout')}
        variant="destructive"
        onPress={deleteWorkout}
        testID="session-delete"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs },
  noteInput: {
    minHeight: MIN_TOUCH * 2,
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing.sm,
    fontSize: fontSize.body,
    textAlignVertical: 'top',
  },
  exercise: { gap: spacing.xs, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  exerciseName: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
