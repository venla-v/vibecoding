import { Text } from 'react-native';
import { useTheme } from '../theme';

export function Heading({ children }: { children: string }) {
  const { colors, fontSize } = useTheme();
  return <Text accessibilityRole="header" style={{ color: colors.text, fontSize: fontSize.title, fontWeight: '700' }}>{children}</Text>;
}
