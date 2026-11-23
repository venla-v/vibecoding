import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '@/theme';

export interface ScreenContainerProps {
  children: ReactNode;
  /** Wrap content in a ScrollView (default true). Use false for screens with their own FlatList. */
  scroll?: boolean;
  /** Safe-area edges to pad. Headers/tab bars already handle top/bottom. */
  edges?: Edge[];
  /** Content padding (default true). */
  padded?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Pinned element below the content (e.g. a primary action), outside the scroll area. */
  footer?: ReactNode;
  testID?: string;
}

/** Max content width so layouts stay readable on tablets / landscape (NFR-30). */
export const MAX_CONTENT_WIDTH = 720;

export function ScreenContainer({ children, scroll = true, edges = ['left', 'right'], padded = true, contentStyle, footer, testID }: ScreenContainerProps) {
  const { colors, spacing } = useTheme();
  const inner: StyleProp<ViewStyle> = [
    styles.inner,
    { padding: padded ? spacing.lg : 0, gap: spacing.lg },
    contentStyle,
  ];
  return (
    <SafeAreaView edges={edges} style={[styles.root, { backgroundColor: colors.background }]} testID={testID}>
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={inner}>
          {children}
        </ScrollView>
      ) : (
        <View style={[inner, styles.fill]}>{children}</View>
      )}
      {footer ? <View style={[styles.inner, { padding: spacing.lg, paddingTop: spacing.sm }]}>{footer}</View> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  inner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
});
