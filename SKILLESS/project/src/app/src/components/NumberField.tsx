import { StyleSheet, TextInput, View } from 'react-native';
import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';

export interface NumberFieldProps {
  label: string;
  /** Text shown in the field (keep the raw text in state; parse on change/blur). */
  value: string;
  onChangeText: (text: string) => void;
  /** Called with +step / -step when the stepper buttons are pressed. */
  onStep?: (direction: 1 | -1) => void;
  decimal?: boolean;
  /** Unit suffix shown next to the value (e.g. "kg"). */
  unit?: string;
  hideLabel?: boolean;
  error?: string;
  onBlur?: () => void;
  testID?: string;
}

/** Numeric input with optional large +/- steppers for one-handed use (NFR-1, NFR-2). */
export function NumberField({ label, value, onChangeText, onStep, decimal, unit, hideLabel, error, onBlur, testID }: NumberFieldProps) {
  const { colors, radii, spacing, typography, minTouch } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      {hideLabel ? null : <AppText variant="caption" tone="muted">{label}</AppText>}
      <View style={styles.row}>
        {onStep ? <IconButton icon="remove" accessibilityLabel={t('common.decrease', { label })} onPress={() => onStep(-1)} /> : null}
        <TextInput
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          onBlur={onBlur}
          keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
          inputMode={decimal ? 'decimal' : 'numeric'}
          selectTextOnFocus
          accessibilityLabel={unit ? `${label} (${unit})` : label}
          accessibilityHint={error}
          style={[
            typography.number,
            styles.input,
            {
              minHeight: minTouch,
              minWidth: 72,
              color: colors.text,
              backgroundColor: colors.background,
              borderColor: error ? colors.danger : colors.border,
              borderWidth: error ? 2 : 1,
              borderRadius: radii.md,
              paddingHorizontal: spacing.sm,
            },
          ]}
        />
        {unit ? <AppText tone="muted">{unit}</AppText> : null}
        {onStep ? <IconButton icon="add" accessibilityLabel={t('common.increase', { label })} onPress={() => onStep(1)} /> : null}
      </View>
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  input: { textAlign: 'center', flexGrow: 1, flexShrink: 1 },
});
