import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { LastPerformance, PrKind, SessionExerciseWithSets, WeightUnit, WorkoutSet } from '@gym/core';
import { t } from '../i18n';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { formatPreviousSets } from '../utils/workoutFormat';
import { prLabel } from '../utils/workoutRecords';
import { AppText } from './AppText';
import { Button } from './Button';
import { CommitTextField } from './CommitTextField';
import { SetRowEditor, type SetRowChange } from './SetRowEditor';

export interface ActiveExerciseCardProps {
  exercise: SessionExerciseWithSets;
  name: string;
  unit: WeightUnit;
  lastPerformance?: LastPerformance;
  /** PR kinds per set id (FR-20). */
  records: Record<string, PrKind[]>;
  isFirst: boolean;
  isLast: boolean;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onAddSet: () => void;
  onChangeSet: (set: WorkoutSet, change: SetRowChange) => void;
  onToggleSet: (set: WorkoutSet) => void;
  onDeleteSet: (set: WorkoutSet) => void;
  onNoteCommit: (note: string) => void;
}

/**
 * One exercise in the running workout (FR-8 – FR-10, FR-16, FR-18, FR-20): name, last-time
 * line, editable set rows with PR badges, add set, reorder, remove and an exercise note.
 */
export function ActiveExerciseCard({
  exercise,
  name,
  unit,
  lastPerformance,
  records,
  isFirst,
  isLast,
  onMove,
  onRemove,
  onAddSet,
  onChangeSet,
  onToggleSet,
  onDeleteSet,
  onNoteCommit,
}: ActiveExerciseCardProps) {
  const { colors } = useTheme();
  const id = exercise.id;
  const lastLine =
    lastPerformance && lastPerformance.sets.length > 0
      ? t('activeWorkout.lastTime', { sets: formatPreviousSets(lastPerformance.sets, unit) })
      : t('activeWorkout.noLastTime');
  return (
    <View testID={`active-exercise-${id}`} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <AppText variant="title" accessibilityRole="header">
        {name}
      </AppText>
      <AppText variant="muted" testID={`active-exercise-${id}-last`}>
        {lastLine}
      </AppText>
      {exercise.sets.map((set, i) => {
        const kinds = records[set.id];
        return (
          <SetRowEditor
            key={set.id}
            index={i + 1}
            reps={set.reps}
            weightKg={set.weightKg}
            completed={set.completed}
            unit={unit}
            onChange={(change) => onChangeSet(set, change)}
            onToggleCompleted={() => onToggleSet(set)}
            onDelete={() => onDeleteSet(set)}
            badge={kinds ? prLabel(kinds) : undefined}
            testID={`set-${set.id}`}
          />
        );
      })}
      <Button
        title={t('activeWorkout.addSet')}
        accessibilityLabel={t('activeWorkout.addSetLabel', { name })}
        onPress={onAddSet}
        testID={`active-exercise-${id}-add-set`}
      />
      <CommitTextField
        label={t('activeWorkout.exerciseNote')}
        accessibilityLabel={t('activeWorkout.exerciseNoteLabel', { name })}
        placeholder={t('activeWorkout.notePlaceholder')}
        value={exercise.note}
        onCommit={onNoteCommit}
        multiline
        testID={`active-exercise-${id}-note`}
      />
      <View style={styles.actions}>
        <Button
          style={styles.action}
          variant="secondary"
          title={t('activeWorkout.moveUp')}
          accessibilityLabel={t('activeWorkout.moveUpLabel', { name })}
          disabled={isFirst}
          onPress={() => onMove(-1)}
          testID={`active-exercise-${id}-up`}
        />
        <Button
          style={styles.action}
          variant="secondary"
          title={t('activeWorkout.moveDown')}
          accessibilityLabel={t('activeWorkout.moveDownLabel', { name })}
          disabled={isLast}
          onPress={() => onMove(1)}
          testID={`active-exercise-${id}-down`}
        />
        <Button
          style={styles.action}
          variant="destructive"
          title={t('activeWorkout.remove')}
          accessibilityLabel={t('activeWorkout.removeLabel', { name })}
          onPress={onRemove}
          testID={`active-exercise-${id}-remove`}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1 },
});
