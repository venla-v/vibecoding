import React, { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeProvider';
import { AppText } from '../AppText';
import { ChartFrame } from './ChartFrame';
import { scale, valueDomain, type ChartPoint } from './chartScale';

export interface BarChartProps {
  /** One bar per bucket, in order. */
  bars: readonly ChartPoint[];
  accessibilityLabel: string;
  emptyText: string;
  /** Treat as empty when every bar is 0 (default true). */
  emptyWhenAllZero?: boolean;
  formatValue: (v: number) => string;
  formatTime: (t: number) => string;
  color?: string;
  height?: number;
  testID?: string;
}

const PAD = 4;

/** Simple vertical bar chart drawn with react-native-svg (y axis starts at 0). */
export function BarChart({
  bars,
  accessibilityLabel,
  emptyText,
  emptyWhenAllZero = true,
  formatValue,
  formatTime,
  color,
  height = 160,
  testID,
}: BarChartProps) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(320);
  const yd = useMemo(() => valueDomain(bars, true), [bars]);
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && w !== width) setWidth(w);
  };
  const empty = !yd || (emptyWhenAllZero && bars.every((b) => b.value === 0));
  const slot = bars.length > 0 ? (width - 2 * PAD) / bars.length : 0;
  const barW = Math.max(1, slot * 0.7);
  const first = bars[0];
  const last = bars[bars.length - 1];

  return (
    <ChartFrame testID={testID} accessibilityLabel={accessibilityLabel} empty={empty} emptyText={emptyText}>
      {yd && !empty ? (
        <>
          <AppText variant="small">{formatValue(yd.max)}</AppText>
          <View onLayout={onLayout}>
            <Svg width={width} height={height}>
              {bars.map((b, i) => {
                const y = scale(b.value, yd, height - PAD, PAD);
                return (
                  <Rect
                    key={b.t}
                    x={PAD + i * slot + (slot - barW) / 2}
                    y={y}
                    width={barW}
                    height={Math.max(0, height - PAD - y)}
                    fill={color ?? colors.primary}
                  />
                );
              })}
              <Line x1={0} y1={height - PAD} x2={width} y2={height - PAD} stroke={colors.border} strokeWidth={1} />
            </Svg>
          </View>
          {first && last ? (
            <View style={styles.xLabels}>
              <AppText variant="small">{formatTime(first.t)}</AppText>
              {last !== first ? <AppText variant="small">{formatTime(last.t)}</AppText> : null}
            </View>
          ) : null}
        </>
      ) : null}
    </ChartFrame>
  );
}

const styles = StyleSheet.create({
  xLabels: { flexDirection: 'row', justifyContent: 'space-between' },
});
