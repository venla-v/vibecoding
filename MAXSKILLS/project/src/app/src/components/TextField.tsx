import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme';

export interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
}

/** Labelled text input; the visible label doubles as the accessibility label unless one is given. */
export function TextField({ label, error, style, accessibilityLabel, ...rest }: TextFieldProps) {
  const { colors, spacing, fontSize } = useTheme();
  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={{ color: colors.text, fontSize: fontSize.small, marginBottom: spacing.xs }}>{label}</Text>
      <TextInput
        accessibilityLabel={accessibilityLabel ?? label}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: error ? colors.danger : colors.border, backgroundColor: colors.surface, fontSize: fontSize.body }, style]}
        {...rest}
      />
      {error ? <Text style={{ color: colors.danger, fontSize: fontSize.small }}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({ input: { minHeight: 48, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12 } });
