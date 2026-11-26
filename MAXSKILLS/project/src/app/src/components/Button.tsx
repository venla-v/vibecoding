import { Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  /** For toggle/choice buttons; shown with a check mark, not by colour alone. */
  selected?: boolean;
  testID?: string;
}

export function Button({ title, onPress, variant = 'primary', accessibilityLabel, accessibilityHint, disabled, selected, testID }: ButtonProps) {
  const { colors, spacing, fontSize } = useTheme();
  const filled = selected ?? variant !== 'secondary';
  const tone = variant === 'danger' ? colors.danger : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, ...(selected !== undefined && { selected }) }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        { paddingHorizontal: spacing.md, borderColor: tone, backgroundColor: filled ? tone : 'transparent' },
        (pressed || disabled) && { opacity: disabled ? 0.5 : 0.8 },
      ]}
    >
      <Text style={{ color: filled ? colors.onPrimary : tone, fontSize: fontSize.body, fontWeight: '600' }}>
        {selected ? '✓ ' : ''}
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 48, minWidth: 48, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
