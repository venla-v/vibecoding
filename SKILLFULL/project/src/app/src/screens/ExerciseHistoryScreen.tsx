import React, { useMemo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { countedSets, estimate1RM, formatWeight, type ExerciseHistoryEntry, type WeightUnit } from '@gym/core';
import { AppText, Screen } from '../components';
import { workoutDisplayName } from '../components/HistorySessionRow';
import { SetRowEditor } from '../components/SetRowEditor';
import { useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { formatDate } from '../utils/format';

export interface ExerciseBests {
  heaviestKg: number;
  heaviestReps: number;
  best1RMKg: number;
  mostReps: number;
  mostRepsWeightKg: number;
}

/**
 * Simple bests across the history. Uses core's countedSets rule per session (completed sets
 * with reps > 0; falls back to all sets with reps > 0 if none were ticked off).
 */
export function computeExerciseBests(entries: readonly ExerciseHistoryEntry[]): ExerciseBests | null {
  let best: ExerciseBests | null = null;
  for (const e of entries) {
    for (const s of countedSets(e.sets)) {
      const b: ExerciseBests = best ?? { heaviestKg: -1, heaviestReps: 0, best1RMKg: 0, mostReps: -1, mostRepsWeightKg: 0 };
      if (s.weightKg > b.heaviestKg || (s.weightKg === b.heaviestKg && s.reps > b.heaviestReps)) {
        b.heaviestKg = s.weightKg;
        b.heaviestReps = s.reps;
      }
      b.best1RMKg = Math.max(b.best1RMKg, estimate1RM(s.weightKg, s.reps));
      if (s.reps > b.mostReps || (s.reps === b.mostReps && s.weightKg > b.mostRepsWeightKg)) {
        b.mostReps = s.reps;
        b.mostRepsWeightKg = s.weightKg;
      }
      best = b;
    }
  }
  return best;
}

function BestTile({ label, value, testID }: { label: string; value: string; testID: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessible
      accessibilityLabel={`${label}: ${value}`}
      testID={testID}
    >
      <AppText variant="small" style={{ color: colors.textMuted }}>
        {label}
      </AppText>
      <AppText variant="title">{value}</AppText>
    </View>
  );
}

function Bests({ bests, unit }: { bests: ExerciseBests; unit: WeightUnit }) {
  return (
    <View style={styles.tiles}>
      <BestTile
        testID="best-heaviest"
        label={t('exerciseHistory.heaviest')}
        value={t('set.summary', { reps: bests.heaviestReps, weight: formatWeight(bests.heaviestKg, unit) })}
      />
      <BestTile testID="best-1rm" label={t('exerciseHistory.best1RM')} value={formatWeight(bests.best1RMKg, unit)} />
      <BestTile
        testID="best-reps"
        label={t('exerciseHistory.mostReps')}
        value={t('set.summary', { reps: bests.mostReps, weight: formatWeight(bests.mostRepsWeightKg, unit) })}
      />
    </View>
  );
}

/** FR-22: every finished performance of one exercise, newest first, with bests at the top. */
export function ExerciseHistoryScreen({ route, navigation }: RootStackScreenProps<'ExerciseHistory'>) {
  const { exerciseId } = route.params;
  const exercise = useDbQuery((db) => db.exercises.getById(exerciseId), [exerciseId]);
  const unit = useDbQuery((db) => db.settings.get().unit);
  const entries = useDbQuery((db) => db.history.getExerciseHistory(exerciseId), [exerciseId]);
  const bests = useMemo(() => computeExerciseBests(entries), [entries]);
  const { colors } = useTheme();

  return (
    <Screen testID="screen-exercise-history" scroll={false}>
      <FlatList
        testID="exercise-history-list"
        data={entries}
        keyExtractor={(e) => e.sessionExerciseId}
        initialNumToRender={10}
        windowSize={11}
        ListHeaderComponent={
          <View style={styles.header}>
            <AppText variant="large">{exercise?.name ?? t('sessionDetail.unknownExercise')}</AppText>
            {bests ? <Bests bests={bests} unit={unit} /> : null}
          </View>
        }
        ListEmptyComponent={
          <AppText variant="muted" testID="exercise-history-empty">
            {t('exerciseHistory.empty')}
          </AppText>
        }
        renderItem={({ item }) => (
          <View style={[styles.entry, { borderColor: colors.border }]} testID={`exercise-history-entry-${item.sessionExerciseId}`}>
            <AppText
              variant="title"
              accessibilityRole="link"
              accessibilityHint={t('history.openHint')}
              onPress={() => navigation.navigate('SessionDetail', { sessionId: item.sessionId })}
              style={styles.entryTitle}
            >
              {formatDate(item.startedAt)}
            </AppText>
            <AppText variant="muted">{workoutDisplayName(item.sessionName)}</AppText>
            {item.note ? <AppText variant="muted">{item.note}</AppText> : null}
            {item.sets.map((s, i) => (
              <SetRowEditor
                key={i}
                index={i + 1}
                reps={s.reps}
                weightKg={s.weightKg}
                completed={s.completed}
                unit={unit}
                editable={false}
              />
            ))}
          </View>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm, paddingBottom: spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexGrow: 1, flexBasis: 140, padding: spacing.sm, borderRadius: 10, borderWidth: 1, gap: 2 },
  entry: { paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: 2 },
  entryTitle: { minHeight: 48, textAlignVertical: 'center' },
});
