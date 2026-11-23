import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  computeWorkoutStats,
  exerciseProgress,
  formatDuration,
  type TimeRange,
} from '@workout/core';
import { AppText, Card, EmptyState, ListItem, ScreenContainer, SegmentedControl } from '@/components';
import { BarChart, LineChart, type LineSeries } from '@/components/charts';
import { useWeightFormat } from '@/hooks';
import { useT } from '@/i18n';
import { selectAllSessions, selectExerciseMap, useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { ExerciseSelector } from './ExerciseSelector';
import { PredictionSection } from './PredictionSection';
import { formatBucketLabel, formatShortDate, formatValue, localUtcOffsetMinutes, rangeOptions } from './format';

const ALL = '__all__';
type Metric = 'sets' | 'reps';

/** Statistics tab (FR-23..FR-30): all graphs follow one time range selector. */
export function StatsScreen() {
  const t = useT();
  const router = useRouter();
  const { spacing } = useTheme();
  const wf = useWeightFormat();
  const sessions = useAppStore(selectAllSessions);
  const exerciseMap = useAppStore(selectExerciseMap);

  const [range, setRange] = useState<TimeRange>('month');
  const [metric, setMetric] = useState<Metric>('sets');
  const [setsExercise, setSetsExercise] = useState<string>(ALL);
  const [chosenExercise, setChosenExercise] = useState<string | undefined>(undefined);

  // Exercises with any history, most-performed first (independent of the range).
  const exercisesWithData = useMemo(
    () => computeWorkoutStats(sessions, { range: 'all', utcOffsetMinutes: localUtcOffsetMinutes() }).perExercise,
    [sessions],
  );
  const exerciseOptions = useMemo(
    () => exercisesWithData.map((e) => ({ value: e.exerciseId, label: exerciseMap.get(e.exerciseId)?.name ?? e.exerciseId })),
    [exercisesWithData, exerciseMap],
  );
  const progressExercise =
    chosenExercise && exercisesWithData.some((e) => e.exerciseId === chosenExercise) ? chosenExercise : exercisesWithData[0]?.exerciseId;

  const stats = useMemo(
    () =>
      computeWorkoutStats(sessions, {
        range,
        now: Date.now(),
        utcOffsetMinutes: localUtcOffsetMinutes(),
        ...(setsExercise !== ALL ? { exerciseId: setsExercise } : {}),
      }),
    [sessions, range, setsExercise],
  );

  const progress = useMemo(
    () =>
      progressExercise
        ? exerciseProgress(sessions, progressExercise, { range, now: Date.now(), utcOffsetMinutes: localUtcOffsetMinutes() })
        : [],
    [sessions, progressExercise, range],
  );

  const bucket = stats.range.bucket;
  const workoutBars = useMemo(
    () =>
      stats.buckets.map((b) => ({
        label: formatBucketLabel(b.label, bucket),
        shortLabel: formatBucketLabel(b.label, bucket, true),
        value: b.workouts,
      })),
    [stats, bucket],
  );
  const setRepBars = useMemo(
    () =>
      stats.buckets.map((b) => {
        const src = setsExercise !== ALL ? (b.exercise ?? { sets: 0, reps: 0 }) : b;
        return {
          label: formatBucketLabel(b.label, bucket),
          shortLabel: formatBucketLabel(b.label, bucket, true),
          value: metric === 'sets' ? src.sets : src.reps,
        };
      }),
    [stats, bucket, metric, setsExercise],
  );
  const durationSeries = useMemo<LineSeries[]>(
    () => [
      {
        id: 'duration',
        label: t('stats.durationSeries'),
        marker: 'circle',
        points: stats.durations.map((d) => ({ x: new Date(d.date).getTime(), y: d.durationMs / 60_000 })),
      },
    ],
    [stats, t],
  );
  const progressSeries = useMemo<LineSeries[]>(
    () => [
      {
        id: 'top',
        label: t('stats.topSet'),
        marker: 'circle',
        colorIndex: 0,
        points: progress.map((p) => ({ x: new Date(p.date).getTime(), y: wf.toDisplay(p.topSetWeightKg) })),
      },
      {
        id: 'orm',
        label: t('stats.oneRm'),
        marker: 'square',
        colorIndex: 1,
        points: progress.map((p) => ({ x: new Date(p.date).getTime(), y: wf.toDisplay(p.estimatedOneRmKg) })),
      },
    ],
    [progress, wf, t],
  );

  const fmtCount = useCallback((v: number) => formatValue(v, 0), []);
  const fmtNum = useCallback((v: number) => formatValue(v, 1), []);
  const fmtMinutes = useCallback((v: number) => `${formatValue(v, 0)} ${t('stats.durationUnit')}`, [t]);
  const fmtWeight = useCallback((v: number) => `${formatValue(v, 1)} ${wf.unit}`, [wf.unit]);

  const bodyweightLink = (
    <ListItem
      icon="body-outline"
      title={t('stats.bodyweightLink')}
      accessibilityHint={t('stats.bodyweightLinkHint')}
      onPress={() => router.push('/bodyweight')}
      testID="stats-bodyweight-link"
    />
  );

  if (exercisesWithData.length === 0 && !sessions.some((s) => s.endedAt && !s.deleted)) {
    return (
      <ScreenContainer testID="screen-stats">
        <EmptyState icon="stats-chart-outline" title={t('stats.emptyTitle')} message={t('stats.emptyMessage')} testID="stats-empty" />
        {bodyweightLink}
      </ScreenContainer>
    );
  }

  const { totals } = stats;
  const exerciseName = progressExercise ? (exerciseMap.get(progressExercise)?.name ?? progressExercise) : '';

  return (
    <ScreenContainer testID="screen-stats">
      <SegmentedControl label={t('stats.rangeLabel')} options={rangeOptions()} value={range} onChange={setRange} testID="stats-range" />

      <Card>
        <AppText variant="heading">
          {t('stats.summaryTitle')} · {t(`stats.rangeLong.${range}`)}
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg }}>
          <Summary label={t('stats.summaryWorkouts')} value={String(totals.workouts)} testID="stats-total-workouts" />
          <Summary label={t('stats.summarySets')} value={String(totals.sets)} testID="stats-total-sets" />
          <Summary label={t('stats.summaryReps')} value={String(totals.reps)} testID="stats-total-reps" />
          <Summary label={t('stats.summaryAvgDuration')} value={formatDuration(totals.avgDurationMs)} testID="stats-avg-duration" />
        </View>
      </Card>

      <BarChart title={t('stats.workoutsTitle')} seriesLabel={t('stats.workoutsSeries')} data={workoutBars} formatY={fmtCount} testID="stats-workouts-chart" />

      <LineChart
        title={t('stats.durationTitle')}
        series={durationSeries}
        formatX={formatShortDate}
        formatY={fmtCount}
        formatValue={fmtMinutes}
        unit={t('stats.durationUnit')}
        includeZero
        testID="stats-duration-chart"
      />

      <View style={{ gap: spacing.sm }}>
        <ExerciseSelector
          label={t('stats.exerciseLabel')}
          options={[{ value: ALL, label: t('stats.allExercises') }, ...exerciseOptions]}
          value={setsExercise}
          onChange={setSetsExercise}
          testID="stats-sets-exercise"
        />
        <SegmentedControl
          label={t('stats.metricLabel')}
          options={[
            { value: 'sets', label: t('stats.metricSets') },
            { value: 'reps', label: t('stats.metricReps') },
          ]}
          value={metric}
          onChange={setMetric}
          testID="stats-metric"
        />
        <BarChart
          title={t('stats.setsRepsTitle')}
          seriesLabel={metric === 'sets' ? t('stats.metricSets') : t('stats.metricReps')}
          data={setRepBars}
          formatY={fmtCount}
          colorIndex={2}
          testID="stats-setsreps-chart"
        />
      </View>

      {progressExercise ? (
        <View style={{ gap: spacing.sm }}>
          <ExerciseSelector
            label={t('stats.exerciseLabel')}
            options={exerciseOptions}
            value={progressExercise}
            onChange={setChosenExercise}
            testID="stats-progress-exercise"
          />
          {progress.length === 0 ? (
            <AppText tone="muted" testID="stats-progress-empty">
              {t('stats.noExerciseData')}
            </AppText>
          ) : null}
          <LineChart
            title={`${t('stats.progressTitle')}: ${exerciseName}`}
            series={progressSeries}
            formatX={formatShortDate}
            formatY={fmtNum}
            formatValue={fmtWeight}
            unit={wf.unit}
            testID="stats-progress-chart"
          />
          <PredictionSection sessions={sessions} exerciseId={progressExercise} exerciseName={exerciseName} />
        </View>
      ) : null}

      {bodyweightLink}
    </ScreenContainer>
  );
}

function Summary({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ minWidth: 72 }}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="number" testID={testID}>
        {value}
      </AppText>
    </View>
  );
}
