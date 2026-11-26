import { finishedSessions, sessionDurationMs, type WorkoutSession } from '@workout/core';
import { useMemo } from 'react';
import { FlatList, Pressable, Text } from 'react-native';
import { EmptyState, Screen } from '../../components';
import { fmtDate, fmtDuration } from '../../components/history/format';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { HistoryScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

export default function HistoryListScreen({ navigation }: HistoryScreenProps<'HistoryList'>) {
  const { repo, version } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sessions = useMemo(() => finishedSessions(repo.list('sessions')), [repo, version]);
  const nameOf = (s: WorkoutSession) => (s.templateId && repo.get('templates', s.templateId)?.name) || t('history.list.defaultName');

  return (
    <Screen scroll={false}>
      <FlatList
        data={sessions}
        keyExtractor={(s) => s.id}
        ListEmptyComponent={<EmptyState message={t('history.list.empty')} />}
        contentContainerStyle={{ gap: spacing.sm }}
        renderItem={({ item: s }) => {
          const name = nameOf(s);
          const sets = s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.completed).length, 0);
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={t('history.list.open', { name, date: fmtDate(s.startedAt) })}
              onPress={() => navigation.navigate('SessionDetail', { sessionId: s.id })}
              style={{ minHeight: 48, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 8, gap: spacing.xs }}>
              <Text style={{ color: colors.text, fontSize: fontSize.large, fontWeight: '600' }}>{name}</Text>
              <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>{fmtDate(s.startedAt)} · {fmtDuration(sessionDurationMs(s))}</Text>
              <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>
                {t('history.list.exercises', { count: s.exercises.length })} · {t('history.list.sets', { count: sets })}
              </Text>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
