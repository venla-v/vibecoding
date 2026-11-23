import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { spacing } from '../../theme/palettes';
import { useTheme } from '../../theme/ThemeProvider';
import { AppText } from '../AppText';

export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'dashdot';

/** strokeDasharray for a line style; styles differ by shape, not only colour (NFR-6). */
export function dashArray(style: LineStyle): string | undefined {
  switch (style) {
    case 'dashed':
      return '8 4';
    case 'dotted':
      return '2 4';
    case 'dashdot':
      return '10 4 2 4';
    default:
      return undefined;
  }
}

export interface LegendItem {
  label: string;
  color: string;
  style: LineStyle;
}

/** Legend: a sample of each series' line style next to its text label. */
export function ChartLegend({ items, testID }: { items: readonly LegendItem[]; testID?: string }) {
  if (items.length === 0) return null;
  return (
    <View style={styles.legend} testID={testID}>
      {items.map((it) => (
        <View key={it.label} style={styles.legendItem}>
          <Svg width={28} height={12}>
            <Line x1={1} y1={6} x2={27} y2={6} stroke={it.color} strokeWidth={3} strokeDasharray={dashArray(it.style)} />
          </Svg>
          <AppText variant="small">{it.label}</AppText>
        </View>
      ))}
    </View>
  );
}

export interface ChartFrameProps {
  /** Text summary announced by screen readers instead of the drawing (NFR-6). */
  accessibilityLabel: string;
  /** Shown instead of the chart when there is no data. */
  empty: boolean;
  emptyText: string;
  testID?: string;
  children: React.ReactNode;
}

/**
 * Wrapper for a chart: exposes one accessible element with a text summary, and an empty
 * state with text (never a blank area).
 */
export function ChartFrame({ accessibilityLabel, empty, emptyText, testID, children }: ChartFrameProps) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole={empty ? 'text' : 'image'}
      accessibilityLabel={empty ? emptyText : accessibilityLabel}
      style={[styles.frame, { borderColor: colors.border, backgroundColor: colors.surface }]}
    >
      {empty ? (
        <AppText variant="muted" testID={testID ? `${testID}-empty` : undefined}>
          {emptyText}
        </AppText>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 1, borderRadius: 10, padding: spacing.sm, gap: spacing.xs },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
