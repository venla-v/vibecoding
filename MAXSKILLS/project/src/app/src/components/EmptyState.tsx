import { Text, View } from 'react-native';
import { useTheme } from '../theme';

export function EmptyState({ message, action }: { message: string; action?: React.ReactNode }) {
  const { colors, spacing, fontSize } = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: spacing.lg, gap: spacing.md }}>
      <Text style={{ color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center' }}>{message}</Text>
      {action}
    </View>
  );
}
