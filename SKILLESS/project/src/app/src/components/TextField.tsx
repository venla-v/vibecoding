import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  /** Visible label; also used as accessibilityLabel unless one is given. */
  label: string;
  /** Hide the visible label (still announced by screen readers). */
  hideLabel?: boolean;
  error?: string;
  hint?: string;
}

/** Labelled text input with error text (error is text, not colour only — NFR-6). */
export function TextField({ label, hideLabel, error, hint, accessibilityLabel, ...rest }: TextFieldProps) {
  const { colors, radii, spacing, typography, minTouch } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      {hideLabel ? null : <AppText variant="caption" tone="muted">{label}</AppText>}
      <TextInput
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.textMuted}
        {...rest}
        style={[
          typography.body,
          styles.input,
          {
            minHeight: minTouch,
            color: colors.text,
            backgroundColor: colors.background,
            borderColor: error ? colors.danger : colors.border,
            borderWidth: error ? 2 : 1,
            borderRadius: radii.md,
            paddingHorizontal: spacing.md,
          },
        ]}
      />
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">{hint}</AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ input: { paddingVertical: 8 } });
