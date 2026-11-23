import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme';

export interface CardProps extends ViewProps {
  style?: StyleProp<ViewStyle>;
}

/** Surface container with padding and rounded corners. */
export function Card({ style, ...rest }: CardProps) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View
      {...rest}
      style={[{ backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.sm }, style]}
    />
  );
}
