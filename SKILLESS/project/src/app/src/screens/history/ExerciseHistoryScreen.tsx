import { memo, useCallback, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { getExerciseHistory, getPersonalBests, type ExerciseHistoryEntry, type PersonalBests } from '@workout/core';
import { AppText, Card, EmptyState, ScreenContainer } from '@/components';
import { useWeightFormat, type WeightFormat } from '@/hooks';
import { formatDate, useT } from '@/i18n';
import { selectAllSessions, selectExerciseMap, useAppStore } from '@/store';
import { useTheme } from '@/theme';

/** Full history of one exercise per workout + personal bests summary (FR-22). */
export function ExerciseHistoryScreen({ exerciseId }: { exerciseId: string }) {
  const t = useT();
  const router = useRouter();
  const wf = useWeightFormat();
  const { spacing } = useTheme();
  const sessions = useAppStore(selectAllSessions);
  const exerciseMap = useAppStore(selectExerciseMap);
  const name = exerciseMap.get(exerciseId)?.name ?? t('history.unknownExercise');

  const entries = useMemo(() => getExerciseHistory(sessions, exerciseId), [sessions, exerciseId]);
  const bests = useMemo(() => getPersonalBests(sessions, exerciseId), [sessions, exerciseId]);

  const onOpen = useCallback((id: string) => router.push(`/workout/${id}`), [router]);
  const renderItem = useCallback(
    ({ item }: { item: ExerciseHistoryEntry }) => <EntryCard entry={item} wf={wf} onOpen={onOpen} />,
    [wf, onOpen],
  );

  return (
    <ScreenContainer scroll={false} padded={false} testID="screen-exercise-history">
      <Stack.Screen options={{ title: name }} />
      <FlatList
        testID="exercise-history-list"
        data={entries}
        keyExtractor={(e) => e.sessionId}
        renderItem={renderItem}
        initialNumToRender={8}
        windowSize={9}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
        ListHeaderComponent={
          <View style={{ gap: spacing.md }}>
            <AppText variant="title">{name}</AppText>
            {bests && entries.length > 0 ? <BestsCard bests={bests} wf={wf} /> : null}
            {entries.length > 0 ? <AppText variant="heading">{t('history.sessions')}</AppText> : null}
          </View>
        }
        ListEmptyComponent={<EmptyState testID="exercise-history-empty" icon="stats-chart-outline" title={t('history.noExerciseHistory')} />}
      />
    </ScreenContainer>
  );
}

function BestsCard({ bests, wf }: { bests: PersonalBests; wf: WeightFormat }) {
  const t = useT();
  const rows: Array<[string, string, string]> = [
    ['heaviest', t('history.heaviestWeight'), wf.format(bests.heaviestWeightKg)],
    ['reps', t('history.mostReps'), String(bests.mostReps)],
    ['onerm', t('history.bestOneRm'), wf.format(bests.bestEstimatedOneRmKg)],
    ['setvolume', t('history.bestSetVolume'), wf.format(bests.bestSetVolumeKg)],
    ['sessionvolume', t('history.bestSessionVolume'), wf.format(bests.bestSessionVolumeKg)],
  ];
  return (
    <Card testID="exercise-bests">
      <AppText variant="heading">{t('history.personalBests')}</AppText>
      {rows.map(([key, label, value]) => (
        <View key={key} style={styles.infoRow} accessible accessibilityLabel={`${label}: ${value}`}>
          <AppText tone="muted">{label}</AppText>
          <AppText testID={`best-${key}`} variant="bodyStrong">
            {value}
          </AppText>
        </View>
      ))}
      <AppText variant="caption" tone="muted">
        {t('history.estimateNote')}
      </AppText>
    </Card>
  );
}

const EntryCard = memo(function EntryCard({ entry, wf, onOpen }: { entry: ExerciseHistoryEntry; wf: WeightFormat; onOpen: (id: string) => void }) {
  const t = useT();
  const { spacing, minTouch } = useTheme();
  const date = formatDate(entry.date, { dateStyle: 'medium' });
  return (
    <Card testID={`exercise-entry-${entry.sessionId}`}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={entry.sessionName ? `${date}, ${entry.sessionName}` : date}
        accessibilityHint={t('history.openWorkout', { date })}
        onPress={() => onOpen(entry.sessionId)}
        style={{ minHeight: minTouch, justifyContent: 'center' }}
      >
        <AppText variant="bodyStrong" tone="primary">
          {date}
          {entry.sessionName ? ` · ${entry.sessionName}` : ''}
        </AppText>
      </Pressable>
      <View style={{ gap: spacing.xs }}>
        {entry.sets.map((s, i) => (
          <AppText key={s.id}>{t('history.setLine', { index: i + 1, reps: s.reps, weight: wf.format(s.weightKg) })}</AppText>
        ))}
      </View>
      {entry.topSet ? (
        <AppText variant="caption" tone="muted">
          {t('history.topSet', { reps: entry.topSet.reps, weight: wf.format(entry.topSet.weightKg) })}
        </AppText>
      ) : null}
      <AppText variant="caption" tone="muted">
        {t('history.estOneRm', { weight: wf.format(entry.estimatedOneRmKg) })} · {t('history.volume', { weight: wf.format(entry.volumeKg) })}
      </AppText>
      {entry.notes ? <AppText tone="muted">{entry.notes}</AppText> : null}
    </Card>
  );
});

const styles = StyleSheet.create({
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
});
