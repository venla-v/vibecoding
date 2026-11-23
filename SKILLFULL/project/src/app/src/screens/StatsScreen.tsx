import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  averageDurationSeries,
  bucketSizeForRange,
  countedSets,
  exerciseProgressSeries,
  getTimeRange,
  predictExerciseProgress,
  roundTo,
  setsAndRepsSeries,
  setsAndRepsTotals,
  toDisplayWeight,
  workoutCount,
  workoutCountSeries,
  workoutDurations,
  type BucketSize,
  type FinishedWorkout,
  type PredictionResult,
  type TimeRange,
  type TimeRangeKey,
  type WeightUnit,
} from '@gym/core';
import { AppText, Button, Screen } from '../components';
import { BarChart, ExerciseSelector, LineChart, TimeRangeSelector, type ExerciseOption, type LineSeries } from '../components/charts';
import { useDbQuery } from '../db/DatabaseProvider';
import { useFinishedWorkouts, useNow, useWeightUnit } from '../hooks/useHistoryData';
import { getLocale, t, type TranslationKey } from '../i18n';
import type { TabScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { formatDuration } from '../utils/format';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Axis label for a bucket start: "Nov 3" for day/week buckets, "Nov 2026" for months. */
export function formatBucketLabel(ms: number, bucket: BucketSize): string {
  const opts: Intl.DateTimeFormatOptions = bucket === 'month' ? { month: 'short', year: 'numeric' } : { month: 'short', day: 'numeric' };
  return new Date(ms).toLocaleDateString(getLocale(), opts);
}

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric', year: '2-digit' });
}

/** Number already in the display unit → "102.5 kg". */
function formatDisplay(v: number, unit: WeightUnit): string {
  const r = roundTo(v, 1);
  return `${Number.isInteger(r) ? r : r.toFixed(1)} ${unit}`;
}

/** Exercises that occur in the history: all of them (sets/reps) and those with weighted sets (progress). */
export function exercisesInHistory(history: readonly FinishedWorkout[]): { all: Set<string>; weighted: Set<string> } {
  const all = new Set<string>();
  const weighted = new Set<string>();
  for (const w of history) {
    if (w.session.deletedAt != null) continue;
    for (const ex of w.exercises) {
      if (ex.sessionExercise.deletedAt != null) continue;
      const sets = countedSets(ex.sets);
      if (sets.length === 0) continue;
      all.add(ex.sessionExercise.exerciseId);
      if (sets.some((s) => s.weightKg > 0)) weighted.add(ex.sessionExercise.exerciseId);
    }
  }
  return { all, weighted };
}

/** Translated reason why no prediction is shown (FR-29 / TR-7), using the result's metadata. */
export function predictionUnavailableText(r: Extract<PredictionResult, { available: false }>): string {
  const params = {
    minSessions: r.minSessions,
    minSpanWeeks: Math.ceil(r.minSpanDays / 7),
    sessions: r.sessions,
    spanDays: Math.floor(r.spanDays),
  };
  if (r.reason === 'not_enough_sessions') return t('stats.prediction.notEnoughSessions', params);
  if (r.reason === 'not_enough_time_span') return t('stats.prediction.notEnoughSpan', params);
  return t('stats.prediction.failed');
}

function Section({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  return (
    <View style={styles.section} testID={testID}>
      <AppText variant="title">{title}</AppText>
      {children}
    </View>
  );
}

interface RangeProps {
  history: FinishedWorkout[];
  range: TimeRange;
  bucket: BucketSize;
}

/** FR-23 */
function WorkoutsSection({ history, range, bucket }: RangeProps) {
  const series = useMemo(() => workoutCountSeries(history, range, bucket), [history, range, bucket]);
  const total = useMemo(() => workoutCount(history, range), [history, range]);
  const bucketName = t(`stats.bucket.${bucket}` as TranslationKey);
  const latest = series[series.length - 1]?.value ?? 0;
  return (
    <Section title={t('stats.workouts.title')} testID="stats-workouts">
      <AppText testID="stats-workout-total">{t('stats.workouts.total', { count: total })}</AppText>
      <BarChart
        testID="chart-workouts"
        bars={series.map((p) => ({ t: p.start, value: p.value }))}
        accessibilityLabel={t('stats.workouts.a11y', { bucket: bucketName, latest, total })}
        emptyText={t('stats.workouts.empty')}
        formatValue={(v) => String(Math.round(v))}
        formatTime={(ms) => formatBucketLabel(ms, bucket)}
      />
    </Section>
  );
}

/** FR-24 */
function DurationSection({ history, range, bucket }: RangeProps) {
  const { colors } = useTheme();
  const series = useMemo(() => averageDurationSeries(history, range, bucket), [history, range, bucket]);
  const stats = useMemo(() => {
    const d = workoutDurations(history, range);
    const sum = d.reduce((a, p) => a + p.minutes, 0);
    return { count: d.length, avg: d.length ? sum / d.length : 0, max: d.reduce((m, p) => Math.max(m, p.minutes), 0) };
  }, [history, range]);
  const bucketName = t(`stats.bucket.${bucket}` as TranslationKey);
  const avg = formatDuration(stats.avg * 60000);
  const max = formatDuration(stats.max * 60000);
  return (
    <Section title={t('stats.duration.title')} testID="stats-duration">
      {stats.count > 0 ? <AppText testID="stats-duration-summary">{t('stats.duration.summary', { avg, max })}</AppText> : null}
      <AppText variant="small">{t('stats.duration.chart', { bucket: bucketName })}</AppText>
      <BarChart
        testID="chart-duration"
        color={colors.success}
        bars={series.map((p) => ({ t: p.start, value: p.averageMinutes ?? 0 }))}
        accessibilityLabel={t('stats.duration.a11y', { bucket: bucketName, avg, max, count: stats.count })}
        emptyText={t('stats.duration.empty')}
        formatValue={(v) => formatDuration(v * 60000)}
        formatTime={(ms) => formatBucketLabel(ms, bucket)}
      />
    </Section>
  );
}

/** FR-25 */
function SetsRepsSection({ history, range, bucket, exercises }: RangeProps & { exercises: ExerciseOption[] }) {
  const [exerciseId, setExerciseId] = useState('');
  const selected = exercises.some((e) => e.id === exerciseId) ? exerciseId : '';
  const opts = useMemo(() => (selected ? { exerciseId: selected } : {}), [selected]);
  const series = useMemo(() => setsAndRepsSeries(history, range, bucket, opts), [history, range, bucket, opts]);
  const totals = useMemo(() => setsAndRepsTotals(history, range, opts), [history, range, opts]);
  const bucketName = t(`stats.bucket.${bucket}` as TranslationKey);
  const exerciseName = exercises.find((e) => e.id === selected)?.name ?? t('stats.setsReps.all');
  const last = series[series.length - 1];
  return (
    <Section title={t('stats.setsReps.title')} testID="stats-sets-reps">
      <ExerciseSelector testID="sets-reps-exercise" exercises={exercises} value={selected} onChange={setExerciseId} allLabel={t('stats.setsReps.all')} />
      <AppText testID="stats-sets-reps-totals">{t('stats.setsReps.totals', totals)}</AppText>
      <AppText variant="small">{t('stats.setsReps.setsChart', { bucket: bucketName })}</AppText>
      <BarChart
        testID="chart-sets"
        bars={series.map((p) => ({ t: p.start, value: p.sets }))}
        accessibilityLabel={t('stats.setsReps.setsA11y', { bucket: bucketName, exercise: exerciseName, latest: last?.sets ?? 0, total: totals.sets })}
        emptyText={t('stats.setsReps.empty')}
        formatValue={(v) => String(Math.round(v))}
        formatTime={(ms) => formatBucketLabel(ms, bucket)}
      />
      <AppText variant="small">{t('stats.setsReps.repsChart', { bucket: bucketName })}</AppText>
      <BarChart
        testID="chart-reps"
        bars={series.map((p) => ({ t: p.start, value: p.reps }))}
        accessibilityLabel={t('stats.setsReps.repsA11y', { bucket: bucketName, exercise: exerciseName, latest: last?.reps ?? 0, total: totals.reps })}
        emptyText={t('stats.setsReps.empty')}
        formatValue={(v) => String(Math.round(v))}
        formatTime={(ms) => formatBucketLabel(ms, bucket)}
      />
    </Section>
  );
}

/** FR-27 */
function ProgressChart({ history, range, exercise, unit }: { history: FinishedWorkout[]; range: TimeRange; exercise: ExerciseOption; unit: WeightUnit }) {
  const { colors } = useTheme();
  const progress = useMemo(() => exerciseProgressSeries(history, exercise.id, range), [history, exercise.id, range]);
  const series: LineSeries[] = useMemo(
    () => [
      {
        id: 'top',
        label: t('stats.progress.topSet'),
        color: colors.success,
        style: 'solid',
        points: progress.map((p) => ({ t: p.t, value: toDisplayWeight(p.topSetWeightKg, unit) })),
      },
      {
        id: 'e1rm',
        label: t('stats.progress.e1rm'),
        color: colors.primary,
        style: 'dashed',
        points: progress.map((p) => ({ t: p.t, value: toDisplayWeight(p.bestE1rmKg, unit) })),
      },
    ],
    [progress, unit, colors],
  );
  const last = progress[progress.length - 1];
  const top = last ? formatDisplay(toDisplayWeight(last.topSetWeightKg, unit), unit) : '';
  const e1rm = last ? formatDisplay(toDisplayWeight(last.bestE1rmKg, unit), unit) : '';
  const best = formatDisplay(toDisplayWeight(progress.reduce((m, p) => Math.max(m, p.bestE1rmKg), 0), unit), unit);
  return (
    <>
      {last ? <AppText testID="stats-progress-latest">{t('stats.progress.latest', { top, e1rm })}</AppText> : null}
      <LineChart
        testID="chart-progress"
        series={series}
        accessibilityLabel={t('stats.progress.a11y', { name: exercise.name, count: progress.length, top, e1rm, best })}
        emptyText={t('stats.progress.empty', { name: exercise.name })}
        formatValue={(v) => formatDisplay(v, unit)}
        formatTime={formatShortDate}
      />
    </>
  );
}

/**
 * FR-28 / FR-29 / TR-8: renders only from core's PredictionResult objects, so the predictor
 * can be swapped in core without changing this component.
 */
function PredictionPanel({ history, exercise, unit }: { history: FinishedWorkout[]; exercise: ExerciseOption; unit: WeightUnit }) {
  const { colors } = useTheme();
  const prediction = useMemo(() => predictExerciseProgress(history, exercise.id), [history, exercise.id]);
  const { e1rm, topSet } = prediction;
  if (!e1rm.available) {
    return (
      <AppText variant="muted" testID="prediction-unavailable">
        {predictionUnavailableText(e1rm)}
      </AppText>
    );
  }
  const disp = (pts: readonly { t: number; value: number }[]) => pts.map((p) => ({ t: p.t, value: toDisplayWeight(p.value, unit) }));
  const series: LineSeries[] = [
    { id: 'e1rm-h', label: t('stats.prediction.e1rmHistory'), color: colors.primary, style: 'dashed', points: disp(e1rm.history) },
    { id: 'e1rm-p', label: t('stats.prediction.e1rmProjection'), color: colors.primary, style: 'dashdot', points: disp(e1rm.series), showPoints: false },
  ];
  if (topSet.available) {
    series.unshift({ id: 'top-h', label: t('stats.prediction.topSetHistory'), color: colors.success, style: 'solid', points: disp(topSet.history) });
    series.push({ id: 'top-p', label: t('stats.prediction.topSetProjection'), color: colors.success, style: 'dotted', points: disp(topSet.series), showPoints: false });
  }
  const endE1rm = e1rm.series[e1rm.series.length - 1];
  const startE1rm = e1rm.series[0];
  const endTop = topSet.available ? topSet.series[topSet.series.length - 1] : undefined;
  const weeks = endE1rm && startE1rm ? Math.round((endE1rm.t - startE1rm.t) / (7 * DAY_MS)) : 0;
  const e1rmText = endE1rm ? formatDisplay(toDisplayWeight(endE1rm.value, unit), unit) : '–';
  const topText = endTop ? formatDisplay(toDisplayWeight(endTop.value, unit), unit) : '–';
  const slopeDisplay = toDisplayWeight(Math.abs(e1rm.slopePerWeek), unit);
  const slopeText = `${e1rm.slopePerWeek < 0 ? '−' : '+'}${formatDisplay(slopeDisplay, unit)}`;
  const methodKey = `stats.prediction.method.${e1rm.predictorId}` as TranslationKey;
  const method = t(methodKey);
  return (
    <View style={styles.section} testID="prediction-available">
      <View style={[styles.badge, { borderColor: colors.destructive }]}>
        <AppText testID="prediction-estimate-label" style={{ fontWeight: '700' }}>
          {t('stats.prediction.estimate')}
        </AppText>
      </View>
      <AppText testID="prediction-summary">{t('stats.prediction.summary', { weeks, e1rm: e1rmText, top: topText })}</AppText>
      <AppText variant="small">{t('stats.prediction.trend', { e1rmSlope: slopeText })}</AppText>
      <LineChart
        testID="chart-prediction"
        series={series}
        accessibilityLabel={t('stats.prediction.a11y', { name: exercise.name, weeks, e1rm: e1rmText, top: topText })}
        emptyText={t('stats.prediction.failed')}
        formatValue={(v) => formatDisplay(v, unit)}
        formatTime={formatShortDate}
      />
      {method !== methodKey ? <AppText variant="small">{method}</AppText> : null}
    </View>
  );
}

/** Statistics tab: FR-23..FR-30. */
export function StatsScreen({ navigation }: TabScreenProps<'StatsTab'>) {
  const [rangeKey, setRangeKey] = useState<TimeRangeKey>('month');
  const history = useFinishedWorkouts();
  const unit = useWeightUnit();
  const nowMs = useNow([rangeKey]);
  const earliest = history[0]?.session.startedAt ?? null;
  const range = useMemo(() => getTimeRange(rangeKey, nowMs, earliest), [rangeKey, nowMs, earliest]);
  const bucket = bucketSizeForRange(rangeKey);

  const exerciseIds = useMemo(() => exercisesInHistory(history), [history]);
  const names = useDbQuery((db) => new Map(db.exercises.list().map((e) => [e.id, e.name])));
  const toOptions = (ids: Set<string>): ExerciseOption[] =>
    [...ids].map((id) => ({ id, name: names.get(id) ?? t('sessionDetail.unknownExercise') })).sort((a, b) => a.name.localeCompare(b.name));
  const allExercises = useMemo(() => toOptions(exerciseIds.all), [exerciseIds, names]); // eslint-disable-line react-hooks/exhaustive-deps
  const weighted = useMemo(() => toOptions(exerciseIds.weighted), [exerciseIds, names]); // eslint-disable-line react-hooks/exhaustive-deps

  const [progressId, setProgressId] = useState('');
  const progressExercise = weighted.find((e) => e.id === progressId) ?? weighted[0];

  return (
    <Screen testID="screen-stats">
      <TimeRangeSelector value={rangeKey} onChange={setRangeKey} />
      <WorkoutsSection history={history} range={range} bucket={bucket} />
      <DurationSection history={history} range={range} bucket={bucket} />
      <SetsRepsSection history={history} range={range} bucket={bucket} exercises={allExercises} />
      <Section title={t('stats.progress.title')} testID="stats-progress">
        {progressExercise ? (
          <>
            <ExerciseSelector testID="progress-exercise" exercises={weighted} value={progressExercise.id} onChange={setProgressId} />
            <ProgressChart history={history} range={range} exercise={progressExercise} unit={unit} />
          </>
        ) : (
          <AppText variant="muted" testID="stats-progress-none">
            {t('stats.progress.noExercises')}
          </AppText>
        )}
      </Section>
      {progressExercise ? (
        <Section title={t('stats.prediction.title')} testID="stats-prediction">
          <PredictionPanel history={history} exercise={progressExercise} unit={unit} />
        </Section>
      ) : null}
      <Button
        testID="stats-bodyweight-link"
        variant="secondary"
        title={t('stats.bodyweightLink')}
        accessibilityHint={t('stats.bodyweightHint')}
        onPress={() => navigation.navigate('Bodyweight')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  badge: { borderWidth: 2, borderRadius: 8, padding: spacing.sm, alignSelf: 'flex-start' },
});
