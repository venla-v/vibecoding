import React, { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';
import { AppText } from '../AppText';
import { ChartFrame, ChartLegend, dashArray, type LineStyle } from './ChartFrame';
import { linePath, scale, timeDomain, valueDomain, type ChartPoint } from './chartScale';

export interface LineSeries {
  id: string;
  /** Legend text (must describe the series without relying on colour). */
  label: string;
  points: readonly ChartPoint[];
  color: string;
  style?: LineStyle;
  /** Draw a marker at each point (default true). */
  showPoints?: boolean;
}

export interface LineChartProps {
  series: readonly LineSeries[];
  accessibilityLabel: string;
  emptyText: string;
  formatValue: (v: number) => string;
  formatTime: (t: number) => string;
  height?: number;
  testID?: string;
}

const PAD = 8;

/** Simple multi-series line chart drawn with react-native-svg. */
export function LineChart({ series, accessibilityLabel, emptyText, formatValue, formatTime, height = 180, testID }: LineChartProps) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(320);
  const all = useMemo(() => series.flatMap((s) => s.points), [series]);
  const xd = useMemo(() => timeDomain(all), [all]);
  const yd = useMemo(() => valueDomain(all), [all]);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== width) setWidth(w);
  };

  const empty = !xd || !yd;
  return (
    <ChartFrame testID={testID} accessibilityLabel={accessibilityLabel} empty={empty} emptyText={emptyText}>
      {xd && yd ? (
        <>
          <AppText variant="small">{formatValue(yd.max)}</AppText>
          <View onLayout={onLayout}>
            <Svg width={width} height={height}>
              <Line x1={0} y1={PAD} x2={width} y2={PAD} stroke={colors.border} strokeWidth={1} />
              <Line x1={0} y1={height - PAD} x2={width} y2={height - PAD} stroke={colors.border} strokeWidth={1} />
              {series.map((s) => {
                const pts = s.points.map((p) => ({
                  x: scale(p.t, xd, PAD, width - PAD),
                  y: scale(p.value, yd, height - PAD, PAD),
                }));
                return (
                  <React.Fragment key={s.id}>
                    {pts.length > 1 ? (
                      <Path
                        d={linePath(pts)}
                        stroke={s.color}
                        strokeWidth={2.5}
                        fill="none"
                        strokeDasharray={dashArray(s.style ?? 'solid')}
                      />
                    ) : null}
                    {s.showPoints !== false
                      ? pts.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={3.5} fill={s.color} />)
                      : null}
                  </React.Fragment>
                );
              })}
            </Svg>
          </View>
          <AppText variant="small">{formatValue(yd.min)}</AppText>
          <View style={styles.xLabels}>
            <AppText variant="small">{formatTime(xd.min)}</AppText>
            <AppText variant="small">{formatTime(xd.max)}</AppText>
          </View>
          <ChartLegend
            testID={testID ? `${testID}-legend` : undefined}
            items={series.filter((s) => s.points.length > 0).map((s) => ({ label: s.label, color: s.color, style: s.style ?? 'solid' }))}
          />
        </>
      ) : null}
    </ChartFrame>
  );
}

const styles = StyleSheet.create({
  xLabels: { flexDirection: 'row', justifyContent: 'space-between' },
});
