import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH, spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  /** Short text on the right (e.g. a date or a value). */
  trailing?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

/** Full-width row, >= 48dp high; pressable rows announce themselves as buttons. */
export function ListItem({ title, subtitle, trailing, onPress, onLongPress, accessibilityLabel, accessibilityHint, testID }: ListItemProps) {
  const { colors } = useTheme();
  const label = accessibilityLabel ?? [title, subtitle, trailing].filter(Boolean).join(', ');
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.border, backgroundColor: pressed ? colors.surface : colors.background },
      ]}
    >
      <View style={styles.main}>
        <AppText>{title}</AppText>
        {subtitle ? <AppText variant="muted">{subtitle}</AppText> : null}
      </View>
      {trailing ? <AppText variant="muted">{trailing}</AppText> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH + 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: { flex: 1, gap: 2 },
});
