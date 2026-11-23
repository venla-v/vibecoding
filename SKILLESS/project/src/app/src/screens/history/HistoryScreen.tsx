import { memo, useCallback, useMemo } from 'react';
import { FlatList, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatDuration, workoutDurationMs, type WorkoutSession } from '@workout/core';
import { EmptyState, ListItem, ScreenContainer } from '@/components';
import { formatDate, useT } from '@/i18n';
import { selectHistory, selectTemplates, useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { countPerformedSets, workoutDisplayName } from './historyUtils';

export interface HistoryRowData {
  id: string;
  name: string;
  date: string;
  duration: string;
  exerciseCount: number;
  setCount: number;
}

/** Pure row model (exported for tests); computed once per session object. */
export function toHistoryRow(s: WorkoutSession, templateNames: ReadonlyMap<string, string>, fallbackName: string): HistoryRowData {
  return {
    id: s.id,
    name: workoutDisplayName(s, templateNames, fallbackName),
    date: formatDate(s.startedAt, { dateStyle: 'medium', timeStyle: 'short' }),
    duration: formatDuration(workoutDurationMs(s)),
    exerciseCount: s.exercises.length,
    setCount: countPerformedSets(s),
  };
}

const HistoryRow = memo(function HistoryRow({ row, onOpen }: { row: HistoryRowData; onOpen: (id: string) => void }) {
  const t = useT();
  const subtitle = [
    row.date,
    row.duration,
    t('history.exerciseCount', { count: row.exerciseCount }),
    t('history.setCount', { count: row.setCount }),
  ].join(' · ');
  return (
    <ListItem
      testID={`history-row-${row.id}`}
      title={row.name}
      subtitle={subtitle}
      icon="barbell-outline"
      onPress={() => onOpen(row.id)}
      accessibilityHint={t('history.rowHint')}
    />
  );
});

/** History tab: finished workouts, newest first (FR-17, FR-21). Virtualised for years of data (NFR-10). */
export function HistoryScreen() {
  const t = useT();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const history = useAppStore(selectHistory);
  const templates = useAppStore(selectTemplates);

  const templateNames = useMemo(() => new Map(templates.map((x) => [x.id, x.name])), [templates]);
  const fallback = t('history.untitled');
  const rows = useMemo(() => history.map((s) => toHistoryRow(s, templateNames, fallback)), [history, templateNames, fallback]);

  const onOpen = useCallback((id: string) => router.push(`/workout/${id}`), [router]);
  const renderItem = useCallback(({ item }: { item: HistoryRowData }) => <HistoryRow row={item} onOpen={onOpen} />, [onOpen]);

  return (
    <ScreenContainer scroll={false} padded={false} testID="screen-history">
      {rows.length === 0 ? (
        <EmptyState testID="history-empty" icon="time-outline" title={t('history.emptyTitle')} message={t('history.emptyMessage')} />
      ) : (
        <FlatList
          testID="history-list"
          accessibilityLabel={t('history.listLabel')}
          data={rows}
          keyExtractor={(r) => r.id}
          renderItem={renderItem}
          initialNumToRender={15}
          maxToRenderPerBatch={20}
          windowSize={11}
          removeClippedSubviews
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border }} />}
        />
      )}
    </ScreenContainer>
  );
}
