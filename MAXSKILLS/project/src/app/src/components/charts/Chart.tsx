import { useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { t } from '../../i18n';
import { useTheme } from '../../theme';
import { Button } from '../Button';

export interface ChartPoint { x: number; y: number }
export interface ChartSeries {
  id: string;
  label: string;
  points: ChartPoint[];
  dashed?: boolean;
  /** Palette slot; defaults to the series index. Lets an estimate share its source series' hue. */
  slot?: number;
}
export interface ChartProps {
  title: string;
  series: ChartSeries[];
  formatX?: (x: number) => string;
  formatY?: (y: number) => string;
  height?: number;
}

// dataviz reference palette, slots 1–3, validated against the app surfaces (#FFFFFF light, #101214 dark).
// Aqua is < 3:1 on white, so the table view is the required relief.
const PALETTE = { light: ['#2a78d6', '#eb6834', '#1baf7a'], dark: ['#3987e5', '#d95926', '#199e70'] };
const DASH = '6 4';
const PAD = { left: 44, right: 12, top: 10, bottom: 22 };

export const fromSeries = (points: Array<{ date: string; value: number }>, map: (v: number) => number = (v) => v): ChartPoint[] =>
  points.map((p) => ({ x: Date.parse(p.date), y: map(p.value) }));
export const defaultFormatX = (x: number) => new Date(x).toLocaleDateString([], { year: '2-digit', month: 'short', day: 'numeric' });
const defaultFormatY = (y: number) => String(Math.round(y * 10) / 10);

/** Marker shape per slot, so series differ by shape as well as colour (NFR-6). */
function Marker({ slot, x, y, color, fill }: { slot: number; x: number; y: number; color: string; fill: string }) {
  if (slot % 3 === 1) return <Rect x={x - 4} y={y - 4} width={8} height={8} fill={fill} stroke={color} strokeWidth={2} />;
  if (slot % 3 === 2) return <Path d={`M${x} ${y - 5}L${x + 5} ${y + 4}L${x - 5} ${y + 4}Z`} fill={fill} stroke={color} strokeWidth={2} />;
  return <Circle cx={x} cy={y} r={4} fill={fill} stroke={color} strokeWidth={2} />;
}

export function Chart({ kind, title, series, formatX = defaultFormatX, formatY = defaultFormatY, height = 180 }: ChartProps & { kind: 'line' | 'bar' }) {
  const theme = useTheme();
  const { colors, spacing, fontSize } = theme;
  const palette = theme.dark ? PALETTE.dark : PALETTE.light;
  const [width, setWidth] = useState(320);
  const [table, setTable] = useState(false);
  const all = series.flatMap((s) => s.points);
  const colorOf = (s: ChartSeries, i: number) => palette[(s.slot ?? i) % palette.length];

  const summary = `${title}. ${series.map((s) => {
    if (!s.points.length) return t('stats.chart.summaryEmpty', { label: s.label });
    const latest = s.points[s.points.length - 1].y;
    const max = Math.max(...s.points.map((p) => p.y));
    return t('stats.chart.summary', { label: s.label, count: s.points.length, latest: formatY(latest), max: formatY(max) });
  }).join('; ')}`;

  let plot = null;
  if (all.length) {
    const ys = all.map((p) => p.y);
    let lo = kind === 'bar' ? 0 : Math.min(...ys);
    let hi = Math.max(...ys);
    if (hi === lo) { hi += 1; lo = kind === 'bar' ? 0 : lo - 1; }
    const xs = all.map((p) => p.x);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    const w = width - PAD.left - PAD.right, h = height - PAD.top - PAD.bottom;
    const sy = (y: number) => PAD.top + h - ((y - lo) / (hi - lo)) * h;
    const sx = (x: number) => PAD.left + (x1 === x0 ? w / 2 : ((x - x0) / (x1 - x0)) * w);
    const base = PAD.top + h;
    const muted = colors.textMuted;
    const marks = series.map((s, i) => {
      const c = colorOf(s, i);
      if (kind === 'bar') {
        // Bars sit on an index scale: buckets are evenly spaced. Second+ series are outlined, not filled.
        const n = Math.max(1, s.points.length), slotW = w / n, bw = Math.max(1, (slotW - 2) / series.length);
        return s.points.map((p, j) => {
          const top = sy(p.y);
          return <Rect key={`${s.id}${j}`} x={PAD.left + j * slotW + 1 + i * bw} y={top} width={Math.max(1, bw - (series.length > 1 ? 2 : 0))} height={Math.max(0, base - top)}
            rx={bw > 8 ? 2 : 0} fill={i === 0 ? c : colors.background} stroke={c} strokeWidth={i === 0 ? 0 : 2} />;
        });
      }
      const pts = s.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ');
      return (
        <G key={s.id}>
          <Polyline points={pts} fill="none" stroke={c} strokeWidth={2} strokeDasharray={s.dashed ? DASH : undefined} />
          {s.points.length <= 60 && s.points.map((p, j) => <Marker key={j} slot={s.slot ?? i} x={sx(p.x)} y={sy(p.y)} color={c} fill={s.dashed ? colors.background : c} />)}
        </G>
      );
    });
    const firstX = kind === 'bar' ? series[0]?.points[0]?.x ?? x0 : x0;
    const lastX = kind === 'bar' ? series[0]?.points[series[0].points.length - 1]?.x ?? x1 : x1;
    plot = (
      <Svg width={width} height={height}>
        <Line x1={PAD.left} x2={width - PAD.right} y1={base} y2={base} stroke={colors.border} strokeWidth={1} />
        <Line x1={PAD.left} x2={width - PAD.right} y1={PAD.top} y2={PAD.top} stroke={colors.border} strokeWidth={0.5} strokeDasharray="2 4" />
        <SvgText x={PAD.left - 6} y={PAD.top + 4} fontSize={11} fill={muted} textAnchor="end">{formatY(hi)}</SvgText>
        <SvgText x={PAD.left - 6} y={base} fontSize={11} fill={muted} textAnchor="end">{formatY(lo)}</SvgText>
        <SvgText x={PAD.left} y={height - 4} fontSize={11} fill={muted}>{formatX(firstX)}</SvgText>
        <SvgText x={width - PAD.right} y={height - 4} fontSize={11} fill={muted} textAnchor="end">{formatX(lastX)}</SvgText>
        {marks}
      </Svg>
    );
  }

  const text = { color: colors.text, fontSize: fontSize.small };
  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={{ color: colors.text, fontSize: fontSize.body, fontWeight: '600' }}>{title}</Text>
      <View accessible accessibilityRole="image" accessibilityLabel={summary} onLayout={(e) => setWidth(Math.max(160, e.nativeEvent.layout.width))}>
        {plot ?? <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>{t('stats.chart.noData')}</Text>}
      </View>
      {series.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {series.map((s, i) => (
            <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Svg width={28} height={12}>
                <Line x1={0} x2={28} y1={6} y2={6} stroke={colorOf(s, i)} strokeWidth={2} strokeDasharray={s.dashed ? DASH : undefined} />
                {kind === 'line' && <Marker slot={s.slot ?? i} x={14} y={6} color={colorOf(s, i)} fill={s.dashed ? colors.background : colorOf(s, i)} />}
              </Svg>
              <Text style={text}>{s.label}</Text>
            </View>
          ))}
        </View>
      )}
      {all.length > 0 && (
        <Button variant="secondary" title={table ? t('stats.chart.hideTable') : t('stats.chart.showTable')}
          accessibilityLabel={`${table ? t('stats.chart.hideTable') : t('stats.chart.showTable')}: ${title}`} onPress={() => setTable(!table)} />
      )}
      {table && series.map((s) => s.points.map((p, j) => (
        <View key={`${s.id}${j}`} accessible style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={text}>{formatX(p.x)}</Text>
          <Text style={text}>{`${s.label}: ${formatY(p.y)}`}</Text>
        </View>
      )))}
    </View>
  );
}
