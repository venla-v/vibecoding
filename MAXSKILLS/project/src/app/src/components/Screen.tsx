import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

/** Screen wrapper: safe area, themed background, padding. Pass scroll={false} when the child is a FlatList. */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const { colors, spacing } = useTheme();
  const pad = { padding: spacing.md, gap: spacing.md };
  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      {scroll ? <ScrollView contentContainerStyle={pad}>{children}</ScrollView> : <View style={[{ flex: 1 }, pad]}>{children}</View>}
    </SafeAreaView>
  );
}
