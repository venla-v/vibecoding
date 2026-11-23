import React, { useCallback, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { AppText, Screen } from '../components';
import { HistorySessionRow } from '../components/HistorySessionRow';
import { useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { TabScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';

/** Sessions loaded per page; more are fetched when the list nears its end (NFR-10). */
export const HISTORY_PAGE_SIZE = 30;

/** History tab: finished workouts, newest first, paginated (FR-17, FR-21). */
export function HistoryScreen({ navigation }: TabScreenProps<'HistoryTab'>) {
  const [pages, setPages] = useState(1);
  const limit = pages * HISTORY_PAGE_SIZE;
  // Re-querying the first `limit` rows keeps the list consistent after edits/deletes.
  const sessions = useDbQuery((db) => db.history.listSessions({ limit }), [limit]);
  const hasMore = sessions.length >= limit;
  const loadMore = useCallback(() => {
    if (hasMore) setPages((p) => p + 1);
  }, [hasMore]);

  return (
    <Screen testID="screen-history" scroll={false}>
      <FlatList
        testID="history-list"
        data={sessions}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => (
          <HistorySessionRow
            session={item}
            testID={`history-row-${item.id}`}
            onPress={() => navigation.navigate('SessionDetail', { sessionId: item.id })}
          />
        )}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        initialNumToRender={15}
        windowSize={11}
        ListEmptyComponent={
          <View style={styles.empty}>
            <AppText variant="muted" testID="history-empty">
              {t('history.empty')}
            </AppText>
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: { paddingVertical: spacing.lg },
});
