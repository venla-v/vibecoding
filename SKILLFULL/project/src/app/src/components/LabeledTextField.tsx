import React from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { fontSize, MIN_TOUCH, spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

export interface LabeledTextFieldProps extends Omit<TextInputProps, 'style'> {
  /** Visible label above the field; also the default accessible name. */
  label: string;
  /** Error text shown below the field (announced via accessibilityLiveRegion). */
  error?: string | null;
}

/** Themed single-line text input with a visible label, >= 48dp high (NFR-2, NFR-6). */
export function LabeledTextField({ label, error, accessibilityLabel, ...rest }: LabeledTextFieldProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <AppText variant="small">{label}</AppText>
      <TextInput
        accessibilityLabel={accessibilityLabel ?? label}
        placeholderTextColor={colors.textMuted}
        {...rest}
        style={[styles.input, { color: colors.text, borderColor: error ? colors.destructive : colors.border, backgroundColor: colors.background }]}
      />
      {error ? (
        <AppText accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ color: colors.destructive }}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  input: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.sm,
    fontSize: fontSize.body,
  },
});
