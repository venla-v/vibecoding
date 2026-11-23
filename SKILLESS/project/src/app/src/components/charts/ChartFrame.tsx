import { memo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { AppText, Button } from '@/components';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';
import { Marker, type MarkerShape } from './Marker';
import { DASH } from './palette';

export interface LegendItem {
  label: string;
  color: string;
  dashed?: boolean;
  marker?: MarkerShape;
  /** Bar series are drawn as a filled square. */
  bar?: boolean;
}

export interface TableSection {
  /** Header (e.g. series name); omitted for single-series charts. */
  title?: string;
  rows: Array<{ label: string; value: string }>;
}

export const DEFAULT_CHART_WIDTH = 320;

/** Width state from onLayout (responsive charts). */
export function useChartWidth(initial = DEFAULT_CHART_WIDTH): [number, (e: LayoutChangeEvent) => void] {
  const [width, setWidth] = useState(initial);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - width) > 1) setWidth(w);
  };
  return [width, onLayout];
}

export const Legend = memo(function Legend({ items }: { items: LegendItem[] }) {
  const t = useT();
  const { colors, spacing } = useTheme();
  if (items.length === 0) return null;
  return (
    <View style={[styles.legend, { gap: spacing.md }]} accessibilityLabel={t('stats.chart.legend')}>
      {items.map((it) => {
        const style = it.bar ? '' : `, ${t(it.dashed ? 'stats.chart.styleDashed' : 'stats.chart.styleSolid')}`;
        const markerKey = (
          {
            circle: 'stats.chart.markerCircle',
            square: 'stats.chart.markerSquare',
            triangle: 'stats.chart.markerTriangle',
            diamond: 'stats.chart.markerDiamond',
            none: 'stats.chart.markerNone',
          } as const
        )[it.marker ?? 'none'];
        const marker = it.bar ? '' : `, ${t(markerKey)}`;
        return (
          <View key={it.label} style={styles.legendItem} accessible accessibilityLabel={`${it.label}${style}${marker}`}>
            <Svg width={28} height={14}>
              {it.bar ? (
                <Line x1={8} y1={7} x2={20} y2={7} stroke={it.color} strokeWidth={10} />
              ) : (
                <>
                  <Line x1={1} y1={7} x2={27} y2={7} stroke={it.color} strokeWidth={2} strokeDasharray={it.dashed ? DASH : undefined} />
                  <Marker shape={it.marker ?? 'none'} x={14} y={7} color={it.color} fill={colors.background} size={3.5} />
                </>
              )}
            </Svg>
            <AppText variant="caption">{it.label}</AppText>
          </View>
        );
      })}
    </View>
  );
});

export interface ChartFrameProps {
  title: string;
  /** Axis unit, e.g. "kg" (shown above the y-axis). */
  unit?: string;
  summary: string;
  legend: LegendItem[];
  table: TableSection[];
  onLayout: (e: LayoutChangeEvent) => void;
  /** Extra content above the chart (e.g. an estimate notice). */
  header?: ReactNode;
  children: ReactNode;
  testID?: string;
}

/**
 * Common chart chrome: title, unit, the drawing as one accessible image with a text summary,
 * legend and an optional data table for screen readers / exact values (NFR-6).
 */
export function ChartFrame({ title, unit, summary, legend, table, onLayout, header, children, testID }: ChartFrameProps) {
  const t = useT();
  const { colors, spacing } = useTheme();
  const [showTable, setShowTable] = useState(false);
  return (
    <View style={{ gap: spacing.sm }} testID={testID}>
      <AppText variant="heading">{title}</AppText>
      {header}
      {unit ? (
        <AppText variant="caption" tone="muted">
          {unit}
        </AppText>
      ) : null}
      <View
        onLayout={onLayout}
        accessible
        accessibilityRole="image"
        accessibilityLabel={summary}
        testID={testID ? `${testID}-image` : undefined}
      >
        {children}
      </View>
      <Legend items={legend} />
      <Button
        variant="ghost"
        icon={showTable ? 'chevron-up' : 'list'}
        label={showTable ? t('stats.chart.hideTable') : t('stats.chart.showTable')}
        accessibilityHint={t('stats.chart.tableHint')}
        onPress={() => setShowTable((v) => !v)}
        testID={testID ? `${testID}-table-toggle` : undefined}
      />
      {showTable ? (
        <View testID={testID ? `${testID}-table` : undefined} style={{ gap: spacing.sm }}>
          {table.map((sec, si) => (
            <View key={si}>
              {sec.title ? <AppText variant="bodyStrong">{sec.title}</AppText> : null}
              <View style={[styles.row, { borderBottomColor: colors.border }]}>
                <AppText variant="caption" tone="muted" style={styles.cell}>
                  {t('stats.chart.date')}
                </AppText>
                <AppText variant="caption" tone="muted" style={[styles.cell, styles.right]}>
                  {t('stats.chart.value')}
                </AppText>
              </View>
              {sec.rows.map((r, i) => (
                <View
                  key={i}
                  style={[styles.row, { borderBottomColor: colors.separator }]}
                  accessible
                  accessibilityLabel={`${r.label}: ${r.value}`}
                >
                  <AppText style={styles.cell}>{r.label}</AppText>
                  <AppText style={[styles.cell, styles.right]}>{r.value}</AppText>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  row: { flexDirection: 'row', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { flex: 1 },
  right: { textAlign: 'right' },
});
