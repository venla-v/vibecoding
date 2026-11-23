import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { t } from '../i18n';
import { fontSize, MIN_TOUCH, spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

export interface NumberStepperProps {
  /** Accessible name, e.g. "Weight" or "Reps". */
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  /** Allow decimals (weights) or integers only (reps). */
  decimal?: boolean;
  /** Unit text shown after the field (e.g. "kg"). */
  unit?: string;
  /**
   * Optional: handle −/+ yourself with the signed step (e.g. to step from an unrounded stored value
   * instead of the displayed `value`). Default: onChange(value ± step).
   */
  onStep?: (delta: number) => void;
  testID?: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round(v: number, decimal: boolean): number {
  return decimal ? Math.round(v * 100) / 100 : Math.round(v);
}

/** Numeric input with large −/+ buttons for quick one-handed entry (NFR-2). */
export function NumberStepper({ label, value, onChange, step = 1, min = 0, max = 100000, decimal = false, unit, onStep, testID }: NumberStepperProps) {
  const { colors } = useTheme();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const commit = (raw: string) => {
    const parsed = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || !Number.isFinite(parsed)) {
      setText(String(value));
      return;
    }
    onChange(clamp(round(parsed, decimal), min, max));
  };
  const bump = (delta: number) => (onStep ? onStep(delta) : onChange(clamp(round(value + delta, decimal), min, max)));

  const btn = (sign: '-' | '+') => (
    <Pressable
      testID={testID ? `${testID}-${sign === '-' ? 'dec' : 'inc'}` : undefined}
      accessibilityRole="button"
      accessibilityLabel={t(sign === '-' ? 'common.decrease' : 'common.increase', { label })}
      onPress={() => bump(sign === '-' ? -step : step)}
      style={({ pressed }) => [styles.btn, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}
    >
      <AppText style={[styles.btnText, { color: colors.onSecondary }]}>{sign === '-' ? '−' : '+'}</AppText>
    </Pressable>
  );

  return (
    <View style={styles.row}>
      {btn('-')}
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={text}
        onChangeText={setText}
        onEndEditing={() => commit(text)}
        onBlur={() => commit(text)}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        selectTextOnFocus
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
      />
      {unit ? <AppText variant="muted">{unit}</AppText> : null}
      {btn('+')}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  btn: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: fontSize.title, fontWeight: '700' },
  input: {
    minWidth: 72,
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    fontSize: fontSize.title,
    textAlign: 'center',
  },
});
