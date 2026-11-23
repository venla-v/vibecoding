import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatWeight, parseWeightInput, stepWeightKg, toDisplayWeight, type WeightUnit } from '@gym/core';
import { t } from '../i18n';
import { MIN_TOUCH, spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';
import { Button } from './Button';
import { NumberStepper } from './NumberStepper';

export interface SetRowChange {
  reps?: number;
  /** Always in kg (converted from the user's unit). */
  weightKg?: number;
}

export interface SetRowEditorProps {
  /** 1-based set number shown to the user. */
  index: number;
  reps: number;
  /** Stored weight in kg; shown in `unit`. */
  weightKg: number;
  completed: boolean;
  unit: WeightUnit;
  /** false: read-only text row (default true). */
  editable?: boolean;
  onChange?: (change: SetRowChange) => void;
  onToggleCompleted?: () => void;
  /** Omit to hide the delete button. */
  onDelete?: () => void;
  testID?: string;
  /** Optional text badge, e.g. a PR label (FR-20); rendered as text, never colour alone. */
  badge?: string;
}

/** Weight stepper increments per unit. */
const WEIGHT_STEP: Record<WeightUnit, number> = { kg: 2.5, lb: 5 };

/**
 * One set: reps + weight (in the user's unit) + completed toggle + delete.
 * Completed state is shown as a check mark AND a text label, never colour alone (NFR-6).
 * Reusable for history editing (FR-21) and the active workout (FR-9, FR-10).
 */
export function SetRowEditor({
  index,
  reps,
  weightKg,
  completed,
  unit,
  editable = true,
  onChange,
  onToggleCompleted,
  onDelete,
  testID,
  badge,
}: SetRowEditorProps) {
  const { colors } = useTheme();
  const statusText = completed ? t('set.completed') : t('set.notCompleted');
  const summary = t('set.summary', { reps, weight: formatWeight(weightKg, unit) });
  const setLabel = t('set.number', { n: index });

  const badgeNode = badge ? (
    <AppText
      testID={testID ? `${testID}-badge` : undefined}
      style={[styles.badge, { color: colors.text, borderColor: colors.success }]}
      accessibilityLabel={badge}
    >
      {`★ ${badge}`}
    </AppText>
  ) : null;

  if (!editable) {
    return (
      <View
        testID={testID}
        style={[styles.readRow, { borderBottomColor: colors.border }]}
        accessible
        accessibilityLabel={`${setLabel}: ${summary}, ${statusText}`}
      >
        <AppText variant="muted" style={styles.setNo}>
          {setLabel}
        </AppText>
        <AppText style={styles.flex}>{summary}</AppText>
        <AppText variant="small" style={{ color: completed ? colors.success : colors.textMuted }}>
          {completed ? `✓ ${statusText}` : `○ ${statusText}`}
        </AppText>
        {badgeNode}
      </View>
    );
  }

  const displayWeight = toDisplayWeight(weightKg, unit);
  return (
    <View testID={testID} style={[styles.editRow, { borderBottomColor: colors.border }]}>
      <AppText variant="title" accessibilityRole="header">
        {setLabel}
      </AppText>
      <NumberStepper
        label={t('set.repsLabel', { n: index })}
        value={reps}
        min={0}
        max={10000}
        onChange={(v) => {
          if (v !== reps) onChange?.({ reps: v });
        }}
        testID={testID ? `${testID}-reps` : undefined}
      />
      <NumberStepper
        label={t('set.weightLabel', { n: index, unit })}
        value={displayWeight}
        step={WEIGHT_STEP[unit]}
        decimal
        min={0}
        max={unit === 'kg' ? 10000 : 22000}
        unit={unit}
        onChange={(v) => {
          if (v === displayWeight) return;
          const kg = parseWeightInput(String(v), unit);
          if (kg !== null && kg <= 10000) onChange?.({ weightKg: kg });
        }}
        onStep={(delta) => {
          // Step from the stored kg value, not the rounded display value (51.25 - 2.5 = 48.75).
          const kg = stepWeightKg(weightKg, delta, unit);
          if (kg !== weightKg && kg <= 10000) onChange?.({ weightKg: kg });
        }}
        testID={testID ? `${testID}-weight` : undefined}
      />
      <View style={styles.actions}>
        <Pressable
          testID={testID ? `${testID}-completed` : undefined}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: completed }}
          accessibilityLabel={t('set.completedToggle', { n: index })}
          onPress={onToggleCompleted}
          style={({ pressed }) => [
            styles.toggle,
            {
              borderColor: completed ? colors.success : colors.border,
              backgroundColor: colors.background,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <AppText style={{ color: completed ? colors.success : colors.text }}>
            {completed ? `✓ ${statusText}` : `○ ${statusText}`}
          </AppText>
        </Pressable>
        {onDelete ? (
          <Button
            title={t('set.delete')}
            accessibilityLabel={t('set.deleteLabel', { n: index })}
            variant="destructive"
            onPress={onDelete}
            testID={testID ? `${testID}-delete` : undefined}
          />
        ) : null}
        {badgeNode}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  readRow: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  setNo: { minWidth: 56 },
  flex: { flex: 1 },
  editRow: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  badge: { borderWidth: 2, borderRadius: 8, paddingHorizontal: spacing.sm, paddingVertical: 2, fontWeight: '700' },
  toggle: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
