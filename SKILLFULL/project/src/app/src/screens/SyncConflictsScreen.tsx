/** Sync conflicts (NFR-14): versions replaced by last-writer-wins, shown readably, dismissable. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, Screen } from '../components';
import { useDatabase, useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';
import { describeConflict } from '../sync/conflictFormat';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';

export function SyncConflictsScreen(_props: RootStackScreenProps<'SyncConflicts'>) {
  const { colors } = useTheme();
  const items = useDbQuery((db) => {
    const unit = db.settings.get().unit;
    return db.syncState.listConflicts().map((c) => describeConflict(db, c, unit));
  });
  const { db, refresh } = useDatabase();

  return (
    <Screen testID="screen-sync-conflicts">
      <AppText>{t('conflicts.intro')}</AppText>
      {items.length === 0 ? <AppText variant="muted" testID="conflicts-empty">{t('conflicts.empty')}</AppText> : null}
      {items.map((c) => (
        <View key={c.id} testID={`conflict-${c.id}`} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <AppText variant="large">{c.title}</AppText>
          <AppText>{c.kept}</AppText>
          <AppText>{c.replaced}</AppText>
          {c.changes.length === 0 ? (
            <AppText variant="muted">{t('conflicts.noChanges')}</AppText>
          ) : (
            c.changes.map((ch) => (
              <AppText key={ch.field} variant="muted">
                {t('conflicts.change', { field: ch.field, kept: ch.kept, replaced: ch.replaced })}
              </AppText>
            ))
          )}
          <Button
            testID={`conflict-dismiss-${c.id}`}
            variant="secondary"
            title={t('conflicts.dismiss')}
            accessibilityLabel={t('conflicts.dismissA11y', { title: c.title })}
            onPress={() => {
              // Local bookkeeping only (not synced data): refresh without triggering a sync.
              db.syncState.resolveConflict(c.id);
              refresh();
            }}
          />
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 10, padding: spacing.md, gap: spacing.xs },
});
