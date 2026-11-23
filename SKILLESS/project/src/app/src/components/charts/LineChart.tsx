import { memo, useMemo } from 'react';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';
import { ChartFrame, useChartWidth, type LegendItem, type TableSection } from './ChartFrame';
import { Marker, type MarkerShape } from './Marker';
import { DASH, seriesColor } from './palette';
import { downsample, linearScale, niceTicks, strideIndices, type ChartPoint } from './scale';

export interface LineSeries {
  id: string;
  label: string;
  points: readonly ChartPoint[];
  /** Dashed line, e.g. for projected values. */
  dashed?: boolean;
  marker?: MarkerShape;
  /** Index into the series palette (default: series index). */
  colorIndex?: number;
}

export interface LineChartProps {
  title: string;
  series: readonly LineSeries[];
  formatX: (x: number) => string;
  /** Axis tick labels. */
  formatY: (y: number) => string;
  /** Values in the summary and table (default formatY), e.g. with unit. */
  formatValue?: (y: number) => string;
  /** Unit label shown above the y-axis (e.g. "kg"). */
  unit?: string;
  height?: number;
  /** Shade the area from this x to the right edge and label it (projection). */
  estimateFromX?: number;
  estimateLabel?: string;
  /** Include 0 in the y-axis (default false: axis fits the data). */
  includeZero?: boolean;
  /** Max points drawn per series (longer series are downsampled, NFR-10). */
  maxPoints?: number;
  /** Override the generated screen reader summary. */
  accessibilitySummary?: string;
  header?: React.ReactNode;
  testID?: string;
}

const PAD = { top: 16, right: 12, bottom: 24, left: 48 };
const MAX_MARKERS = 24;
const FONT = 11;

function pathFor(pts: readonly ChartPoint[], sx: (v: number) => number, sy: (v: number) => number): string {
  let d = '';
  pts.forEach((p, i) => {
    d += `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`;
  });
  return d;
}

/** Multi-series line chart (SVG) with legend, accessible summary and table view. */
export const LineChart = memo(function LineChart({
  title,
  series,
  formatX,
  formatY,
  formatValue,
  unit,
  height = 200,
  estimateFromX,
  estimateLabel,
  includeZero,
  maxPoints = 120,
  accessibilitySummary,
  header,
  testID,
}: LineChartProps) {
  const t = useT();
  const { colors } = useTheme();
  const [width, onLayout] = useChartWidth();
  const fmtV = formatValue ?? formatY;

  const prepared = useMemo(
    () =>
      series.map((s, i) => ({
        ...s,
        color: seriesColor(colors, s.colorIndex ?? i),
        drawn: downsample(s.points, maxPoints),
      })),
    [series, colors, maxPoints],
  );

  const geom = useMemo(() => {
    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (const s of series)
      for (const p of s.points) {
        xMin = Math.min(xMin, p.x);
        xMax = Math.max(xMax, p.x);
        yMin = Math.min(yMin, p.y);
        yMax = Math.max(yMax, p.y);
      }
    if (!Number.isFinite(xMin)) return null;
    if (includeZero) {
      yMin = Math.min(0, yMin);
      yMax = Math.max(0, yMax);
    }
    const yTicks = niceTicks(yMin, yMax, 4);
    const sx = linearScale(xMin, xMax, PAD.left, width - PAD.right);
    const sy = linearScale(yTicks[0]!, yTicks[yTicks.length - 1]!, height - PAD.bottom, PAD.top);
    const xTicks = xMin === xMax ? [xMin] : [xMin, (xMin + xMax) / 2, xMax];
    return { xMin, xMax, yMin, yMax, yTicks, xTicks, sx, sy };
  }, [series, width, height, includeZero]);

  const summary = useMemo(() => {
    if (accessibilitySummary) return accessibilitySummary;
    if (!geom) return t('stats.chart.summaryLineEmpty', { title });
    const parts = [title + '.'];
    for (const s of series) {
      if (s.points.length === 0) continue;
      parts.push(
        t('stats.chart.summarySeries', {
          name: s.label,
          count: s.points.length,
          first: `${fmtV(s.points[0]!.y)} (${formatX(s.points[0]!.x)})`,
          last: `${fmtV(s.points[s.points.length - 1]!.y)} (${formatX(s.points[s.points.length - 1]!.x)})`,
        }),
      );
    }
    if (estimateFromX !== undefined) parts.push(t('stats.chart.estimateFrom', { date: formatX(estimateFromX) }));
    return parts.join(' ');
  }, [accessibilitySummary, geom, series, title, formatX, fmtV, estimateFromX, t]);

  const legend: LegendItem[] = prepared.map((s) => ({ label: s.label, color: s.color, dashed: s.dashed, marker: s.marker ?? 'none' }));
  const table: TableSection[] = useMemo(
    () =>
      series.map((s) => ({
        title: series.length > 1 ? s.label : undefined,
        rows: s.points.map((p) => ({ label: formatX(p.x), value: fmtV(p.y) })),
      })),
    [series, formatX, fmtV],
  );

  return (
    <ChartFrame title={title} unit={unit} summary={summary} legend={legend} table={table} onLayout={onLayout} header={header} testID={testID}>
      <Svg width={width} height={height}>
        {geom ? (
          <>
            {estimateFromX !== undefined && estimateFromX <= geom.xMax ? (
              <G>
                <Rect
                  x={geom.sx(Math.max(estimateFromX, geom.xMin))}
                  y={PAD.top}
                  width={Math.max(0, width - PAD.right - geom.sx(Math.max(estimateFromX, geom.xMin)))}
                  height={height - PAD.top - PAD.bottom}
                  fill={colors.surfaceAlt}
                  opacity={0.7}
                />
                <Line
                  x1={geom.sx(Math.max(estimateFromX, geom.xMin))}
                  x2={geom.sx(Math.max(estimateFromX, geom.xMin))}
                  y1={PAD.top}
                  y2={height - PAD.bottom}
                  stroke={colors.border}
                  strokeDasharray="3,3"
                />
                {estimateLabel ? (
                  <SvgText x={geom.sx(Math.max(estimateFromX, geom.xMin)) + 4} y={PAD.top - 4} fontSize={FONT} fill={colors.text} fontWeight="bold">
                    {estimateLabel}
                  </SvgText>
                ) : null}
              </G>
            ) : null}
            {geom.yTicks.map((v) => (
              <G key={`y${v}`}>
                <Line x1={PAD.left} x2={width - PAD.right} y1={geom.sy(v)} y2={geom.sy(v)} stroke={colors.separator} strokeWidth={1} />
                <SvgText x={PAD.left - 4} y={geom.sy(v) + 4} fontSize={FONT} fill={colors.textMuted} textAnchor="end">
                  {formatY(v)}
                </SvgText>
              </G>
            ))}
            <Line x1={PAD.left} x2={width - PAD.right} y1={height - PAD.bottom} y2={height - PAD.bottom} stroke={colors.border} />
            {geom.xTicks.map((v, i) => (
              <SvgText
                key={`x${i}`}
                x={geom.sx(v)}
                y={height - 6}
                fontSize={FONT}
                fill={colors.textMuted}
                textAnchor={geom.xTicks.length === 1 ? 'middle' : i === 0 ? 'start' : i === geom.xTicks.length - 1 ? 'end' : 'middle'}
              >
                {formatX(v)}
              </SvgText>
            ))}
            {prepared.map((s) => (
              <G key={s.id}>
                {s.drawn.length > 1 ? (
                  <Path
                    d={pathFor(s.drawn, geom.sx, geom.sy)}
                    stroke={s.color}
                    strokeWidth={2.5}
                    fill="none"
                    strokeDasharray={s.dashed ? DASH : undefined}
                  />
                ) : null}
                {strideIndices(s.drawn.length, s.drawn.length === 1 ? 1 : MAX_MARKERS).map((i) => (
                  <Marker
                    key={i}
                    shape={s.marker ?? (s.drawn.length === 1 ? 'circle' : 'none')}
                    x={geom.sx(s.drawn[i]!.x)}
                    y={geom.sy(s.drawn[i]!.y)}
                    color={s.color}
                    fill={colors.background}
                  />
                ))}
              </G>
            ))}
          </>
        ) : (
          <SvgText x={width / 2} y={height / 2} fontSize={13} fill={colors.textMuted} textAnchor="middle">
            {t('stats.chart.noData')}
          </SvgText>
        )}
      </Svg>
    </ChartFrame>
  );
});
