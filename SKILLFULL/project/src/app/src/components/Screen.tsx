import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { AppText } from './AppText';

export interface ScreenProps {
  children?: React.ReactNode;
  /** Optional in-content heading (navigation headers already show the screen title). */
  title?: string;
  /** Wrap content in a ScrollView (default true). Use false for screens with their own FlatList. */
  scroll?: boolean;
  /** Safe-area edges to pad; top is usually handled by the navigation header. */
  edges?: Edge[];
  testID?: string;
}

/**
 * Screen wrapper: themed background, safe areas, a content column capped at 720 wide so
 * layouts stay usable on tablets and in landscape (NFR-30).
 */
export function Screen({ children, title, scroll = true, edges = ['left', 'right'], testID }: ScreenProps) {
  const { colors } = useTheme();
  const content = (
    <View style={styles.content}>
      {title ? <AppText variant="title">{title}</AppText> : null}
      {children}
    </View>
  );
  return (
    <SafeAreaView testID={testID} edges={edges} style={[styles.root, { backgroundColor: colors.background }]}>
      {scroll ? <ScrollView contentContainerStyle={styles.scroll}>{content}</ScrollView> : content}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: { flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', padding: spacing.md, gap: spacing.md },
});
