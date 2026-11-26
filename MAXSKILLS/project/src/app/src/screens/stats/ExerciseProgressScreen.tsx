import {
  exerciseProgress, finishedSessions, MIN_SESSIONS, MIN_SPAN_DAYS, predictExerciseProgress, toDisplayWeight,
  type PredictionResult, type StatsRange,
} from '@workout/core';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { EmptyState, Heading, Screen } from '../../components';
import type { ChartSeries } from '../../components/charts/Chart';
import { LineChart } from '../../components/charts/LineChart';
import { RangeSelector } from '../../components/charts/RangeSelector';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { StatsScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

export default function ExerciseProgressScreen({ route }: StatsScreenProps<'ExerciseProgress'>) {
  const { repo, version, unit } = useAppData();
  const { colors, fontSize, spacing } = useTheme();
  const { exerciseId } = route.params;
  const [range, setRange] = useState<StatsRange>('all');
  const w = (kg: number) => toDisplayWeight(kg, unit);
  const fmt = (v: number) => `${Math.round(v * 10) / 10} ${unit}`;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { name, history, prediction } = useMemo(() => {
    const sessions = repo.list('sessions'), now = new Date();
    const stored = finishedSessions(sessions).flatMap((s) => s.exercises).find((e) => e.exerciseId === exerciseId)?.exerciseName;
    return {
      name: repo.get('exercises', exerciseId)?.name ?? stored ?? t('stats.progress.title'),
      history: exerciseProgress(sessions, exerciseId, 'all', now),
      // TR-8: the UI only calls predictExerciseProgress, which always uses the whole history.
      prediction: predictExerciseProgress(sessions, exerciseId, now),
    };
  }, [repo, version, exerciseId]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const inRange = useMemo(() => exerciseProgress(repo.list('sessions'), exerciseId, range, new Date()), [repo, version, exerciseId, range]);
  const pts = (list: typeof history, f: (p: (typeof history)[number]) => number) => list.map((p) => ({ x: Date.parse(p.date), y: w(f(p)) }));

  const metrics: Array<{ key: string; label: string; estimate: string; slot: number; result: PredictionResult; actual: (p: (typeof history)[number]) => number }> = [
    { key: 'top', label: t('stats.progress.topSet'), estimate: t('stats.progress.topSetEstimate'), slot: 0, result: prediction.topSet, actual: (p) => p.topSetKg },
    { key: 'e1rm', label: t('stats.progress.e1rm'), estimate: t('stats.progress.e1rmEstimate'), slot: 1, result: prediction.e1rm, actual: (p) => p.e1rmKg },
  ];
  const ok = metrics.filter((m) => m.result.status === 'ok');
  const predictionSeries: ChartSeries[] = ok.flatMap((m) => {
    const r = m.result as Extract<PredictionResult, { status: 'ok' }>;
    return [
      { id: m.key, label: m.label, slot: m.slot, points: pts(history, m.actual) },
      { id: `${m.key}-est`, label: m.estimate, slot: m.slot, dashed: true, points: [...r.fitted, ...r.projected].map((p) => ({ x: Date.parse(p.date), y: w(p.value) })) },
    ];
  });
  const text = { color: colors.text, fontSize: fontSize.body };
  const muted = { color: colors.textMuted, fontSize: fontSize.small };

  return (
    <Screen>
      <Heading>{name}</Heading>
      {!history.length ? <EmptyState message={t('stats.progress.empty')} /> : (
        <>
          <RangeSelector value={range} onChange={setRange} />
          <LineChart title={t('stats.progress.chart')} formatY={fmt} series={metrics.map((m) => ({ id: m.key, label: m.label, slot: m.slot, points: pts(inRange, m.actual) }))} />
          <Text accessibilityRole="header" style={{ ...text, fontSize: fontSize.large, fontWeight: '600' }}>{t('stats.progress.prediction')}</Text>
          {ok.length ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={{ ...text, fontWeight: '700' }}>{t('stats.progress.disclaimer')}</Text>
              <LineChart title={t('stats.progress.predictionChart')} formatY={fmt} series={predictionSeries} />
              {ok.map((m) => {
                const r = m.result as Extract<PredictionResult, { status: 'ok' }>;
                const perWeek = w(Math.abs(r.slopePerWeek)) * Math.sign(r.slopePerWeek);
                return (
                  <View key={m.key} style={{ gap: spacing.xs }}>
                    <Text style={text}>{t('stats.progress.projected', { label: m.estimate, values: `${r.projected.map((p) => Math.round(w(p.value) * 10) / 10).join(' / ')} ${unit}` })}</Text>
                    <Text style={muted}>{t('stats.progress.trend', { label: m.label, value: `${perWeek >= 0 ? '+' : ''}${fmt(perWeek)}` })}</Text>
                  </View>
                );
              })}
              <Text style={muted}>{t('stats.progress.allHistory')}</Text>
            </View>
          ) : (
            <Text style={text}>{t('stats.progress.notEnough', { sessions: MIN_SESSIONS, days: MIN_SPAN_DAYS })}</Text>
          )}
        </>
      )}
    </Screen>
  );
}
