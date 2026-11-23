import { memo, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { parseRepsInput, type PrKind, type SetEntry, type SetValues } from '@workout/core';
import { AppText, IconButton, NumberField } from '@/components';
import { useWeightFormat } from '@/hooks';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';

export interface SetRowProps {
  set: SetEntry;
  index: number;
  prKinds?: readonly PrKind[];
  onChange: (setId: string, values: Partial<SetValues>) => void;
  onToggle: (setId: string, completed: boolean) => void;
  onDelete: (setId: string) => void;
}

/**
 * One set: weight (user unit) and reps with +/- steppers, a done checkbox and delete
 * (FR-9, FR-10, NFR-1). Values arrive pre-filled from history (FR-19), so usually logging a
 * set is a single tap on the checkbox.
 */
export const SetRow = memo(function SetRow({ set, index, prKinds, onChange, onToggle, onDelete }: SetRowProps) {
  const t = useT();
  const wf = useWeightFormat();
  const { colors, spacing, radii, minTouch } = useTheme();
  const n = index + 1;

  const [weightText, setWeightText] = useState(() => wf.toInputText(set.weightKg));
  const [repsText, setRepsText] = useState(() => String(set.reps));
  const [weightError, setWeightError] = useState<string | undefined>();
  const [repsError, setRepsError] = useState<string | undefined>();

  // Follow store changes (steppers, unit switch) without clobbering what the user is typing.
  useEffect(() => {
    setWeightText((cur) => (wf.parse(cur) === set.weightKg ? cur : wf.toInputText(set.weightKg)));
  }, [set.weightKg, wf]);
  useEffect(() => {
    setRepsText((cur) => (parseRepsInput(cur) === set.reps ? cur : String(set.reps)));
  }, [set.reps]);

  const onWeightText = (text: string) => {
    setWeightText(text);
    if (text.trim() === '') return setWeightError(undefined);
    const kg = wf.parse(text);
    if (kg === null) return setWeightError(t('errors.INVALID_VALUE'));
    setWeightError(undefined);
    if (kg !== set.weightKg) onChange(set.id, { weightKg: kg });
  };
  const onRepsText = (text: string) => {
    setRepsText(text);
    if (text.trim() === '') return setRepsError(undefined);
    const reps = parseRepsInput(text);
    if (reps === null) return setRepsError(t('errors.INVALID_VALUE'));
    setRepsError(undefined);
    if (reps !== set.reps) onChange(set.id, { reps });
  };
  const stepWeight = (dir: 1 | -1) => {
    const next = Math.max(0, Math.round((set.weightKg + dir * wf.incrementKg) * 1000) / 1000);
    setWeightError(undefined);
    setWeightText(wf.toInputText(next));
    onChange(set.id, { weightKg: next });
  };
  const stepReps = (dir: 1 | -1) => {
    const next = Math.max(0, set.reps + dir);
    setRepsError(undefined);
    setRepsText(String(next));
    onChange(set.id, { reps: next });
  };

  const prText = prKinds?.length
    ? t('workout.prLabel', { kinds: prKinds.map((k) => t(`workout.prKinds.${k}`)).join(', ') })
    : undefined;

  return (
    <View
      testID={`set-row-${n}`}
      style={[
        styles.root,
        { gap: spacing.xs, paddingVertical: spacing.sm, borderTopColor: colors.separator },
        set.completed ? { borderLeftWidth: 4, borderLeftColor: colors.success, paddingLeft: spacing.sm } : null,
      ]}
    >
      <View style={[styles.header, { gap: spacing.sm }]}>
        <AppText variant="bodyStrong">{t('workout.setLabel', { n })}</AppText>
        {set.completed ? (
          <AppText variant="caption" tone="success">
            {t('workout.completedState')}
          </AppText>
        ) : null}
        {prText ? (
          <View
            testID={`set-pr-${n}`}
            accessible
            accessibilityLabel={prText}
            style={[styles.badge, { borderColor: colors.warning, borderRadius: radii.pill, paddingHorizontal: spacing.sm }]}
          >
            <Ionicons name="trophy" size={16} color={colors.warning} />
            <AppText variant="caption" style={{ color: colors.warning, fontWeight: '700' }}>
              {t('workout.pr')}
            </AppText>
          </View>
        ) : null}
        <View style={styles.grow} />
        <Pressable
          testID={`set-done-${n}`}
          accessibilityRole="checkbox"
          accessibilityLabel={t('workout.completedLabel', { n })}
          accessibilityState={{ checked: set.completed }}
          onPress={() => onToggle(set.id, !set.completed)}
          hitSlop={4}
          style={[styles.check, { minWidth: minTouch, minHeight: minTouch }]}
        >
          <Ionicons
            name={set.completed ? 'checkmark-circle' : 'ellipse-outline'}
            size={34}
            color={set.completed ? colors.success : colors.border}
          />
        </Pressable>
        <IconButton
          testID={`set-delete-${n}`}
          icon="trash-outline"
          tone="danger"
          accessibilityLabel={t('workout.deleteSet', { n })}
          onPress={() => onDelete(set.id)}
        />
      </View>
      <View style={[styles.fields, { gap: spacing.sm }]}>
        <View style={styles.field}>
          <NumberField
            testID={`set-weight-${n}`}
            label={t('workout.weightLabel', { n })}
            hideLabel
            decimal
            unit={wf.unit}
            value={weightText}
            onChangeText={onWeightText}
            onStep={stepWeight}
            onBlur={() => {
              setWeightError(undefined);
              setWeightText(wf.toInputText(set.weightKg));
            }}
            error={weightError}
          />
        </View>
        <View style={styles.field}>
          <NumberField
            testID={`set-reps-${n}`}
            label={t('workout.repsLabel', { n })}
            hideLabel
            value={repsText}
            onChangeText={onRepsText}
            onStep={stepReps}
            onBlur={() => {
              setRepsError(undefined);
              setRepsText(String(set.reps));
            }}
            error={repsError}
          />
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: { borderTopWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, paddingVertical: 2 },
  grow: { flexGrow: 1 },
  check: { alignItems: 'center', justifyContent: 'center' },
  fields: { flexDirection: 'row', flexWrap: 'wrap' },
  field: { flexGrow: 1, flexBasis: 150 },
});
