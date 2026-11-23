import { memo, useCallback, useMemo } from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  PREDICTION_LOOKBACK_DAYS,
  predictExerciseProgress,
  type PredictionResult,
  type WorkoutSession,
} from '@workout/core';
import { AppText, Card } from '@/components';
import { LineChart, type LineSeries } from '@/components/charts';
import { useWeightFormat } from '@/hooks';
import { useT } from '@/i18n';
import { useTheme } from '@/theme';
import { formatShortDate, formatValue } from './format';

export interface PredictionSectionProps {
  sessions: readonly WorkoutSession[];
  exerciseId: string;
  exerciseName: string;
}

/**
 * Prediction (FR-28, FR-29, TR-8): consumes only core's PredictionResult, so the method can be
 * swapped in core without UI changes. Shown only when core says there is enough data; otherwise the
 * reason is explained. Always labelled as an estimate (text + dashed lines + shaded area).
 */
export const PredictionSection = memo(function PredictionSection({ sessions, exerciseId, exerciseName }: PredictionSectionProps) {
  const t = useT();
  const wf = useWeightFormat();
  const { colors, spacing } = useTheme();
  const nowMs = useMemo(() => Date.now(), [sessions, exerciseId]); // eslint-disable-line react-hooks/exhaustive-deps
  const prediction = useMemo(() => predictExerciseProgress(sessions, exerciseId, { now: nowMs }), [sessions, exerciseId, nowMs]);

  const series = useMemo<LineSeries[]>(() => {
    if (!prediction.available) return [];
    const toPts = (r: PredictionResult, key: 'topSetWeightKg' | 'estimatedOneRmKg') => ({
      hist: prediction.history.map((p) => ({ x: new Date(p.date).getTime(), y: wf.toDisplay(p[key]) })),
      proj: [
        ...(r.fitted.length ? [{ x: nowMs, y: wf.toDisplay(r.fitted[r.fitted.length - 1]!.value) }] : []),
        ...r.projected.map((p) => ({ x: new Date(p.date).getTime(), y: wf.toDisplay(p.value) })),
      ],
    });
    const top = toPts(prediction.topSetWeight, 'topSetWeightKg');
    const orm = toPts(prediction.estimatedOneRm, 'estimatedOneRmKg');
    return [
      { id: 'top', label: t('stats.topSet'), marker: 'circle', colorIndex: 0, points: top.hist },
      { id: 'orm', label: t('stats.oneRm'), marker: 'square', colorIndex: 1, points: orm.hist },
      { id: 'top-proj', label: t('stats.projectedTopSet'), marker: 'triangle', dashed: true, colorIndex: 0, points: top.proj },
      { id: 'orm-proj', label: t('stats.projectedOneRm'), marker: 'diamond', dashed: true, colorIndex: 1, points: orm.proj },
    ];
  }, [prediction, wf, t, nowMs]);

  const fmtNum = useCallback((v: number) => formatValue(v, 1), []);
  const fmtWeight = useCallback((v: number) => `${formatValue(v, 1)} ${wf.unit}`, [wf.unit]);

  if (!prediction.available) {
    return (
      <Card testID="stats-prediction-unavailable">
        <AppText variant="heading">{t('stats.predictionTitle')}</AppText>
        <AppText variant="bodyStrong">{t('stats.predictionUnavailable')}</AppText>
        <AppText tone="muted" testID="stats-prediction-reason">
          {t(`stats.reason.${prediction.reason}`, {
            min: prediction.reason === 'span-too-short' ? prediction.minSpanDays : prediction.minSessions,
            sessions: prediction.sessions,
            days: Math.floor(prediction.spanDays),
          })}
        </AppText>
      </Card>
    );
  }

  const weeks = prediction.topSetWeight.projected.length;
  const trend = (metric: string, r: PredictionResult) => {
    const slope = wf.toDisplay(Math.abs(r.slopePerWeek));
    const sign = r.slopePerWeek > 0 ? '+' : r.slopePerWeek < 0 ? '−' : '±';
    const last = r.projected[r.projected.length - 1];
    return t('stats.predictionTrend', {
      metric,
      value: `${sign}${formatValue(slope, 2)} ${wf.unit}`,
      weeks,
      target: last ? wf.format(last.value) : '–',
    });
  };

  const notice = (
    <View
      testID="stats-estimate-label"
      accessibilityRole="text"
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.warning, borderRadius: 8, padding: spacing.sm }}
    >
      <Ionicons name="information-circle-outline" size={20} color={colors.warning} />
      <AppText variant="bodyStrong" style={{ flex: 1 }}>
        {t('stats.estimateLabel')}
      </AppText>
    </View>
  );

  return (
    <View style={{ gap: spacing.sm }} testID="stats-prediction">
      <LineChart
        title={`${t('stats.predictionTitle')}: ${exerciseName}`}
        header={notice}
        series={series}
        formatX={formatShortDate}
        formatY={fmtNum}
        formatValue={fmtWeight}
        unit={wf.unit}
        estimateFromX={nowMs}
        estimateLabel={t('stats.estimateArea')}
        testID="stats-prediction-chart"
      />
      <AppText tone="muted">
        {t('stats.predictionExplain', { days: PREDICTION_LOOKBACK_DAYS, sessions: prediction.history.length, weeks })}
      </AppText>
      <AppText testID="stats-prediction-trend-top">{trend(t('stats.topSet'), prediction.topSetWeight)}</AppText>
      <AppText testID="stats-prediction-trend-orm">{trend(t('stats.oneRm'), prediction.estimatedOneRm)}</AppText>
      {prediction.topSetWeight.slopeClamped || prediction.estimatedOneRm.slopeClamped ? (
        <AppText variant="caption" tone="muted">
          {t('stats.predictionClamped')}
        </AppText>
      ) : null}
    </View>
  );
});
