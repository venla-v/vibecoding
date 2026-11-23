import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LastPerformance, PrKind, SessionExercise, SetValues } from '@workout/core';
import { AppText, Button, Card, IconButton, TextField } from '@/components';
import { useWeightFormat } from '@/hooks';
import { formatDate, useT } from '@/i18n';
import { useTheme } from '@/theme';
import { SetRow } from './SetRow';

export interface ExerciseCardProps {
  exercise: SessionExercise;
  name: string;
  index: number;
  count: number;
  last?: LastPerformance;
  prBySetId: Map<string, PrKind[]>;
  onMove: (from: number, to: number) => void;
  onRemove: (exercise: SessionExercise, index: number) => void;
  onNotes: (seId: string, notes: string) => void;
  onAddSet: (seId: string) => void;
  onChangeSet: (seId: string, setId: string, values: Partial<SetValues>) => void;
  onToggleSet: (seId: string, setId: string, completed: boolean) => void;
  onDeleteSet: (seId: string, setId: string) => void;
}

/** One exercise of the active workout: last-time results, note, sets (FR-8, FR-9, FR-16, FR-18). */
export const ExerciseCard = memo(function ExerciseCard(props: ExerciseCardProps) {
  const { exercise, name, index, count, last, prBySetId } = props;
  const t = useT();
  const wf = useWeightFormat();
  const { spacing } = useTheme();
  const [notes, setNotes] = useState(exercise.notes ?? '');
  const [showNotes, setShowNotes] = useState(!!exercise.notes);
  const n = index + 1;

  const lastText = last
    ? t('workout.lastTime', {
        date: formatDate(last.date),
        sets: last.sets.map((s) => t('workout.setSummary', { weight: wf.format(s.weightKg), reps: s.reps })).join(', '),
      })
    : t('workout.lastTimeNone');

  return (
    <Card testID={`exercise-card-${n}`}>
      <View style={[styles.header, { gap: spacing.xs }]}>
        <AppText variant="heading" style={styles.grow}>
          {name}
        </AppText>
        <IconButton
          testID={`exercise-up-${n}`}
          icon="arrow-up"
          accessibilityLabel={t('workout.moveUp', { name })}
          disabled={index === 0}
          onPress={() => props.onMove(index, index - 1)}
        />
        <IconButton
          testID={`exercise-down-${n}`}
          icon="arrow-down"
          accessibilityLabel={t('workout.moveDown', { name })}
          disabled={index >= count - 1}
          onPress={() => props.onMove(index, index + 1)}
        />
        <IconButton
          testID={`exercise-remove-${n}`}
          icon="close"
          tone="danger"
          accessibilityLabel={t('workout.removeExercise', { name })}
          onPress={() => props.onRemove(exercise, index)}
        />
      </View>
      <AppText variant="caption" tone="muted" testID={`exercise-last-${n}`}>
        {lastText}
      </AppText>
      {showNotes ? (
        <TextField
          testID={`exercise-note-${n}`}
          label={t('workout.exerciseNote', { name })}
          hideLabel
          placeholder={t('workout.addNote')}
          value={notes}
          maxLength={500}
          onChangeText={(text) => {
            setNotes(text);
            props.onNotes(exercise.id, text);
          }}
        />
      ) : (
        <Button
          testID={`exercise-add-note-${n}`}
          label={t('workout.addNote')}
          accessibilityHint={t('workout.exerciseNote', { name })}
          variant="ghost"
          icon="create-outline"
          onPress={() => setShowNotes(true)}
          style={styles.start}
        />
      )}
      {exercise.sets.length > 0 ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.columns, { gap: spacing.sm }]}>
          <AppText variant="caption" tone="muted" style={styles.grow}>
            {`${t('workout.weightColumn')} (${wf.unit})`}
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.grow}>
            {t('workout.repsColumn')}
          </AppText>
        </View>
      ) : null}
      {exercise.sets.map((s, i) => (
        <SetRow
          key={s.id}
          set={s}
          index={i}
          prKinds={prBySetId.get(s.id)}
          onChange={(setId, values) => props.onChangeSet(exercise.id, setId, values)}
          onToggle={(setId, completed) => props.onToggleSet(exercise.id, setId, completed)}
          onDelete={(setId) => props.onDeleteSet(exercise.id, setId)}
        />
      ))}
      <Button
        testID={`exercise-add-set-${n}`}
        label={t('workout.addSet')}
        accessibilityHint={t('workout.addSetHint')}
        variant="secondary"
        icon="add"
        onPress={() => props.onAddSet(exercise.id)}
      />
    </Card>
  );
});

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  grow: { flexGrow: 1, flexShrink: 1 },
  start: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  columns: { flexDirection: 'row' },
});
