import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  /** Element on the right (e.g. a value or IconButton). */
  right?: ReactNode;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  /** Show a chevron (navigates somewhere). Defaults to true when onPress is set. */
  chevron?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

/** Row with >= 48dp height; pressable when `onPress` is given. */
export function ListItem({ title, subtitle, right, icon, onPress, chevron, accessibilityLabel, accessibilityHint, testID }: ListItemProps) {
  const { colors, spacing, minTouch } = useTheme();
  const content = (
    <View style={[styles.row, { minHeight: minTouch, paddingVertical: spacing.sm, gap: spacing.md }]}>
      {icon ? <Ionicons name={icon} size={22} color={colors.textMuted} /> : null}
      <View style={styles.text}>
        <AppText variant="bodyStrong">{title}</AppText>
        {subtitle ? <AppText variant="caption" tone="muted">{subtitle}</AppText> : null}
      </View>
      {right}
      {(chevron ?? !!onPress) ? <Ionicons name="chevron-forward" size={20} color={colors.textMuted} /> : null}
    </View>
  );
  if (!onPress) return <View testID={testID}>{content}</View>;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1, gap: 2 },
});
