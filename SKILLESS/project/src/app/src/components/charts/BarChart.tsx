import { memo, useMemo } from 'react';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';
import { ChartFrame, useChartWidth, type TableSection } from './ChartFrame';
import { seriesColor } from './palette';
import { linearScale, niceTicks, strideIndices } from './scale';

export interface BarDatum {
  /** Full label (table / summary), e.g. a formatted date. */
  label: string;
  /** Short axis label (defaults to label). */
  shortLabel?: string;
  value: number;
}

export interface BarChartProps {
  title: string;
  /** Legend text for the bars. */
  seriesLabel: string;
  data: readonly BarDatum[];
  formatY: (y: number) => string;
  unit?: string;
  height?: number;
  colorIndex?: number;
  header?: React.ReactNode;
  testID?: string;
}

const PAD = { top: 12, right: 12, bottom: 24, left: 40 };
const FONT = 11;
const MAX_X_LABELS = 6;

/** Single-series bar chart with y-axis from 0, value labels in the table view and an accessible summary. */
export const BarChart = memo(function BarChart({ title, seriesLabel, data, formatY, unit, height = 180, colorIndex = 0, header, testID }: BarChartProps) {
  const t = useT();
  const { colors } = useTheme();
  const [width, onLayout] = useChartWidth();
  const color = seriesColor(colors, colorIndex);

  const geom = useMemo(() => {
    const max = data.reduce((m, d) => Math.max(m, d.value), 0);
    const yTicks = niceTicks(0, Math.max(max, 1), 4);
    const sy = linearScale(0, yTicks[yTicks.length - 1]!, height - PAD.bottom, PAD.top);
    const slot = (width - PAD.left - PAD.right) / Math.max(1, data.length);
    const barW = Math.max(1, slot * 0.7);
    return { yTicks, sy, slot, barW };
  }, [data, width, height]);

  const summary = useMemo(() => {
    if (data.length === 0) return t('stats.chart.summaryLineEmpty', { title });
    let maxI = 0;
    let total = 0;
    data.forEach((d, i) => {
      total += d.value;
      if (d.value > data[maxI]!.value) maxI = i;
    });
    return t('stats.chart.summaryBar', {
      title,
      count: data.length,
      total: formatY(total),
      max: formatY(data[maxI]!.value),
      maxLabel: data[maxI]!.label,
    });
  }, [data, title, formatY, t]);

  const table: TableSection[] = useMemo(() => [{ rows: data.map((d) => ({ label: d.label, value: formatY(d.value) })) }], [data, formatY]);
  const labelIdx = useMemo(() => strideIndices(data.length, MAX_X_LABELS), [data.length]);

  return (
    <ChartFrame
      title={title}
      unit={unit}
      summary={summary}
      legend={[{ label: seriesLabel, color, bar: true }]}
      table={table}
      onLayout={onLayout}
      header={header}
      testID={testID}
    >
      <Svg width={width} height={height}>
        {geom.yTicks.map((v) => (
          <G key={`y${v}`}>
            <Line x1={PAD.left} x2={width - PAD.right} y1={geom.sy(v)} y2={geom.sy(v)} stroke={colors.separator} />
            <SvgText x={PAD.left - 4} y={geom.sy(v) + 4} fontSize={FONT} fill={colors.textMuted} textAnchor="end">
              {formatY(v)}
            </SvgText>
          </G>
        ))}
        {data.map((d, i) =>
          d.value > 0 ? (
            <Rect
              key={i}
              x={PAD.left + i * geom.slot + (geom.slot - geom.barW) / 2}
              y={geom.sy(d.value)}
              width={geom.barW}
              height={Math.max(0, height - PAD.bottom - geom.sy(d.value))}
              fill={color}
            />
          ) : null,
        )}
        <Line x1={PAD.left} x2={width - PAD.right} y1={height - PAD.bottom} y2={height - PAD.bottom} stroke={colors.border} />
        {labelIdx.map((i) => (
          <SvgText key={`x${i}`} x={PAD.left + i * geom.slot + geom.slot / 2} y={height - 6} fontSize={FONT} fill={colors.textMuted} textAnchor="middle">
            {data[i]!.shortLabel ?? data[i]!.label}
          </SvgText>
        ))}
      </Svg>
    </ChartFrame>
  );
});
