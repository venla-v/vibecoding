import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { formatWeight, parseWeightInput, type TemplateExercise, type WeightUnit } from '@gym/core';
import { t } from '../i18n';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Button } from './Button';
import { LabeledTextField } from './LabeledTextField';
import { NumberStepper } from './NumberStepper';

export interface TemplateExerciseTargetsPatch {
  plannedSets?: number;
  targetReps?: number | null;
  targetWeightKg?: number | null;
}

export interface TemplateExerciseRowProps {
  item: TemplateExercise;
  exerciseName: string;
  /** Subtitle such as the muscle group. */
  detail?: string;
  unit: WeightUnit;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onChangeTargets: (patch: TemplateExerciseTargetsPatch) => void;
}

/** Parses an optional non-negative integer; '' → null, invalid → undefined. */
function parseOptionalInt(raw: string): number | null | undefined {
  const s = raw.trim();
  if (s === '') return null;
  if (!/^\d+$/.test(s)) return undefined;
  return Number(s);
}

/**
 * One exercise inside the template editor (FR-4, FR-5): move up / down buttons (accessible
 * alternative to drag-and-drop), remove, planned-sets stepper and optional, clearable target
 * reps / weight. Weight is shown and typed in the user's unit and reported in kg.
 */
export function TemplateExerciseRow({
  item,
  exerciseName: name,
  detail,
  unit,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onRemove,
  onChangeTargets,
}: TemplateExerciseRowProps) {
  const { colors } = useTheme();
  const repsText = item.targetReps == null ? '' : String(item.targetReps);
  const weightText = item.targetWeightKg == null ? '' : formatWeight(item.targetWeightKg, unit, { withUnit: false });
  const [reps, setReps] = useState(repsText);
  const [weight, setWeight] = useState(weightText);
  const [repsError, setRepsError] = useState<string | null>(null);
  const [weightError, setWeightError] = useState<string | null>(null);
  useEffect(() => setReps(repsText), [repsText]);
  useEffect(() => setWeight(weightText), [weightText]);

  const commitReps = () => {
    const v = parseOptionalInt(reps);
    if (v === undefined) {
      setRepsError(t('templateEditor.invalidNumber'));
      return;
    }
    setRepsError(null);
    if (v !== item.targetReps) onChangeTargets({ targetReps: v });
  };
  const commitWeight = () => {
    const trimmed = weight.trim();
    const kg = trimmed === '' ? null : parseWeightInput(trimmed, unit);
    if (trimmed !== '' && kg === null) {
      setWeightError(t('templateEditor.invalidNumber'));
      return;
    }
    setWeightError(null);
    if (kg !== item.targetWeightKg) onChangeTargets({ targetWeightKg: kg });
  };

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`te-row-${item.id}`}>
      <View accessible accessibilityLabel={detail ? `${item.order + 1}. ${name}, ${detail}` : `${item.order + 1}. ${name}`}>
        <AppText variant="title">{`${item.order + 1}. ${name}`}</AppText>
        {detail ? <AppText variant="muted">{detail}</AppText> : null}
      </View>
      <View style={styles.actions}>
        <Button
          style={styles.action}
          variant="secondary"
          title={t('templateEditor.moveUp')}
          accessibilityLabel={t('templateEditor.moveUpLabel', { name })}
          onPress={onMoveUp}
          disabled={isFirst}
          testID={`te-up-${item.id}`}
        />
        <Button
          style={styles.action}
          variant="secondary"
          title={t('templateEditor.moveDown')}
          accessibilityLabel={t('templateEditor.moveDownLabel', { name })}
          onPress={onMoveDown}
          disabled={isLast}
          testID={`te-down-${item.id}`}
        />
        <Button
          style={styles.action}
          variant="destructive"
          title={t('templateEditor.remove')}
          accessibilityLabel={t('templateEditor.removeLabel', { name })}
          onPress={onRemove}
          testID={`te-remove-${item.id}`}
        />
      </View>
      <AppText variant="small">{t('templateEditor.plannedSets')}</AppText>
      <NumberStepper
        label={t('templateEditor.plannedSetsLabel', { name })}
        value={item.plannedSets}
        min={1}
        max={50}
        onChange={(v) => {
          if (v !== item.plannedSets) onChangeTargets({ plannedSets: v });
        }}
        testID={`te-sets-${item.id}`}
      />
      <LabeledTextField
        label={t('templateEditor.targetReps')}
        accessibilityLabel={t('templateEditor.targetRepsLabel', { name })}
        value={reps}
        onChangeText={setReps}
        onBlur={commitReps}
        onEndEditing={commitReps}
        onSubmitEditing={commitReps}
        keyboardType="number-pad"
        error={repsError}
        testID={`te-reps-${item.id}`}
      />
      <LabeledTextField
        label={t('templateEditor.targetWeight', { unit })}
        accessibilityLabel={t('templateEditor.targetWeightLabel', { name, unit })}
        value={weight}
        onChangeText={setWeight}
        onBlur={commitWeight}
        onEndEditing={commitWeight}
        onSubmitEditing={commitWeight}
        keyboardType="decimal-pad"
        error={weightError}
        testID={`te-weight-${item.id}`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1 },
});
