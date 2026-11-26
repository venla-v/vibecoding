import { bucketFor, durationSeries, finishedSessions, volumeSeries, workoutCountSeries, workoutCountTotal, type StatsRange } from '@workout/core';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, EmptyState, Heading, Screen } from '../../components';
import { BarChart } from '../../components/charts/BarChart';
import { fromSeries } from '../../components/charts/Chart';
import { LineChart } from '../../components/charts/LineChart';
import { RangeSelector } from '../../components/charts/RangeSelector';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { StatsScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

export default function StatsHomeScreen({ navigation }: StatsScreenProps<'StatsHome'>) {
  const { repo, version } = useAppData();
  const { colors, fontSize, spacing } = useTheme();
  const [range, setRange] = useState<StatsRange>('month');
  const [exerciseId, setExerciseId] = useState<string | undefined>();

  // Exercises that appear in finished workouts, by name (record name first, stored name as fallback).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const exercises = useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of finishedSessions(repo.list('sessions')))
      for (const e of s.exercises) if (!seen.has(e.exerciseId)) seen.set(e.exerciseId, repo.get('exercises', e.exerciseId)?.name ?? e.exerciseName);
    return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [repo, version]);

  // NFR-10: recompute only when data, range or filter changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => {
    const sessions = repo.list('sessions'), now = new Date();
    const vol = volumeSeries(sessions, range, now, exerciseId);
    return {
      total: workoutCountTotal(sessions, range, now),
      counts: fromSeries(workoutCountSeries(sessions, range, now)),
      durations: fromSeries(durationSeries(sessions, range, now)),
      sets: fromSeries(vol.sets),
      reps: fromSeries(vol.reps),
    };
  }, [repo, version, range, exerciseId]);

  const bodyweight = <Button variant="secondary" title={t('stats.home.bodyweight')} onPress={() => navigation.navigate('Bodyweight')} />;
  if (!exercises.length) {
    return (
      <Screen>
        <Heading>{t('stats.home.title')}</Heading>
        <EmptyState message={t('stats.home.empty')} />
        {bodyweight}
      </Screen>
    );
  }

  const bucket = t(`stats.bucket.${bucketFor(range)}`);
  const sub = { color: colors.text, fontSize: fontSize.large, fontWeight: '600' as const };
  return (
    <Screen>
      <Heading>{t('stats.home.title')}</Heading>
      <RangeSelector value={range} onChange={setRange} />
      <Text style={sub}>{t('stats.home.total', { count: data.total })}</Text>
      <BarChart title={t('stats.home.workoutsPer', { bucket })} series={[{ id: 'count', label: t('stats.home.workouts'), points: data.counts }]} />
      <LineChart title={t('stats.home.duration')} series={[{ id: 'dur', label: t('stats.home.minutes'), points: data.durations }]} formatY={(y) => String(Math.round(y))} />

      <Text accessibilityRole="header" style={sub}>{t('stats.home.volume')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {[{ id: undefined, name: t('stats.home.allExercises') }, ...exercises].map((e) => (
          <Button key={e.id ?? 'all'} variant="secondary" title={e.name} accessibilityLabel={t('stats.home.filter', { name: e.name })}
            selected={exerciseId === e.id} onPress={() => setExerciseId(e.id)} />
        ))}
      </View>
      <BarChart title={t('stats.home.setsPer', { bucket })} series={[{ id: 'sets', label: t('stats.home.sets'), points: data.sets }]} />
      <BarChart title={t('stats.home.repsPer', { bucket })} series={[{ id: 'reps', label: t('stats.home.reps'), points: data.reps }]} />

      <Text accessibilityRole="header" style={sub}>{t('stats.home.exercises')}</Text>
      {exercises.map((e) => (
        <Button key={e.id} variant="secondary" title={e.name} accessibilityLabel={t('stats.home.progressFor', { name: e.name })}
          onPress={() => navigation.navigate('ExerciseProgress', { exerciseId: e.id })} />
      ))}
      {bodyweight}
    </Screen>
  );
}
