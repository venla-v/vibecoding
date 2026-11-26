import { estimate1Rm, finishedSessions, formatWeight, getExerciseHistory, type LoggedSet } from '@workout/core';
import { useMemo } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { EmptyState, Heading, Screen } from '../../components';
import { fmtDate, fmtSet } from '../../components/history/format';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { HistoryScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

const bestOf = (sets: LoggedSet[]) => sets.reduce((b, x) => (estimate1Rm(x.weightKg, x.reps) > estimate1Rm(b.weightKg, b.reps) ? x : b), sets[0]);

export default function ExerciseHistoryScreen({ navigation, route }: HistoryScreenProps<'ExerciseHistory'>) {
  const { repo, version, unit } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  const { exerciseId } = route.params;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { rows, name, allTime } = useMemo(() => {
    const all = repo.list('sessions');
    const rows = getExerciseHistory(all, exerciseId).filter((r) => r.sets.length);
    // Fall back to the name stored in the sessions when the exercise record is gone.
    const stored = finishedSessions(all).flatMap((s) => s.exercises).find((e) => e.exerciseId === exerciseId)?.exerciseName;
    const name = repo.get('exercises', exerciseId)?.name ?? stored ?? t('history.exercise.title');
    const allTime = rows.reduce((m, r) => Math.max(m, estimate1Rm(bestOf(r.sets).weightKg, bestOf(r.sets).reps)), 0);
    return { rows, name, allTime };
  }, [repo, version, exerciseId]);
  const muted = { color: colors.textMuted, fontSize: fontSize.small };

  return (
    <Screen scroll={false}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.sessionId}
        contentContainerStyle={{ gap: spacing.sm }}
        ListHeaderComponent={rows.length ? (
          <View style={{ gap: spacing.xs, paddingBottom: spacing.sm }}>
            <Heading>{name}</Heading>
            <Text style={muted}>{t('history.exercise.best', { value: formatWeight(allTime, unit) })}</Text>
          </View>
        ) : <Heading>{name}</Heading>}
        ListEmptyComponent={<EmptyState message={t('history.exercise.empty')} />}
        renderItem={({ item: r }) => {
          const best = bestOf(r.sets);
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={`${fmtDate(r.date)}, ${name}`} onPress={() => navigation.navigate('SessionDetail', { sessionId: r.sessionId })}
              style={{ minHeight: 48, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 8, gap: spacing.xs }}>
              <Text style={{ color: colors.text, fontSize: fontSize.large, fontWeight: '600' }}>{fmtDate(r.date)}</Text>
              <Text style={{ color: colors.text, fontSize: fontSize.body }}>{t('history.exercise.sets', { value: r.sets.map((x) => fmtSet(x, unit)).join(', ') })}</Text>
              <Text style={muted}>{t('history.exercise.bestSet', { value: fmtSet(best, unit) })}</Text>
              <Text style={muted}>{t('history.exercise.bestE1rm', { value: formatWeight(estimate1Rm(best.weightKg, best.reps), unit) })}</Text>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
