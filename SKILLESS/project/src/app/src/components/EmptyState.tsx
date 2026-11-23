import type { ReactNode } from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Optional action, e.g. a Button. */
  action?: ReactNode;
  testID?: string;
}

export function EmptyState({ title, message, icon = 'albums-outline', action, testID }: EmptyStateProps) {
  const { colors, spacing } = useTheme();
  return (
    <View testID={testID} style={{ alignItems: 'center', padding: spacing.xl, gap: spacing.md }}>
      <Ionicons name={icon} size={48} color={colors.textMuted} accessibilityElementsHidden importantForAccessibility="no" />
      <AppText variant="heading" style={{ textAlign: 'center' }}>{title}</AppText>
      {message ? <AppText tone="muted" style={{ textAlign: 'center' }}>{message}</AppText> : null}
      {action}
    </View>
  );
}
