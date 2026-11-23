import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import { searchExercises, type Exercise, type MuscleGroup } from '@workout/core';
import { AppText, Button, Card, EmptyState, ErrorText, ScreenContainer, TextField, useToast } from '@/components';
import { errorMessage, useT } from '@/i18n';
import { selectExercises, useAppActions, useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { MuscleGroupChips } from './MuscleGroupChips';

/**
 * Exercise library / picker params (route `/exercises`):
 * - no params: browse the library (FR-1) and add custom exercises (FR-2)
 * - `templateId`: pick exercises to add to that template, then go back
 * - `sessionId`: pick exercises to add to that workout session, then go back
 */
export interface ExercisePickerParams {
  templateId?: string;
  sessionId?: string;
}

/** Library list with search, muscle-group filter, custom exercises and multi-select picking. */
export function ExercisePickerScreen({ templateId, sessionId }: ExercisePickerParams) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const actions = useAppActions();
  const exercises = useAppStore(selectExercises);
  const picking = !!(templateId || sessionId);

  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customGroup, setCustomGroup] = useState<MuscleGroup | null>(null);
  const [customError, setCustomError] = useState<string | undefined>();

  const results = useMemo(
    () => searchExercises(exercises, { query, muscleGroup: group ?? undefined }),
    [exercises, query, group],
  );

  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const onPressExercise = (ex: Exercise) => {
    if (picking) toggle(ex.id);
    else router.push(`/exercise/${ex.id}`);
  };

  const addSelected = () => {
    try {
      setError(null);
      for (const id of selected) {
        if (templateId) actions.addTemplateExercise(templateId, id);
        else if (sessionId) actions.addSessionExercise(sessionId, id);
      }
      setSelected([]);
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const saveCustom = () => {
    if (!customName.trim()) {
      setCustomError(t('errors.NAME_REQUIRED'));
      return;
    }
    if (!customGroup) {
      setCustomError(t('errors.INVALID_MUSCLE_GROUP'));
      return;
    }
    try {
      const ex = actions.addCustomExercise({ name: customName, muscleGroup: customGroup });
      setCustomError(undefined);
      setCustomName('');
      setCustomGroup(null);
      setShowCustom(false);
      setQuery('');
      setGroup(null);
      if (picking) setSelected((cur) => [...cur, ex.id]);
      toast.show({ message: t('exercises.customAdded', { name: ex.name }) });
    } catch (e) {
      setCustomError(errorMessage(e));
    }
  };

  const footer = picking ? (
    <Button
      testID="picker-add-selected"
      label={t('exercises.addSelected', { count: selected.length })}
      icon="add"
      disabled={selected.length === 0}
      onPress={addSelected}
    />
  ) : undefined;

  return (
    <ScreenContainer testID="screen-exercises" footer={footer}>
      <Stack.Screen options={{ title: picking ? t('exercises.pickTitle') : t('exercises.title') }} />
      <ErrorText>{error}</ErrorText>

      <TextField
        testID="exercise-search"
        label={t('exercises.searchLabel')}
        placeholder={t('exercises.searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
      />
      <MuscleGroupChips
        testID="exercise-filter"
        label={t('exercises.filterLabel')}
        value={group}
        onChange={setGroup}
        includeAll
      />

      {showCustom ? (
        <Card>
          <AppText variant="heading">{t('exercises.addCustomTitle')}</AppText>
          <TextField
            testID="custom-name"
            label={t('exercises.customName')}
            value={customName}
            onChangeText={(v) => {
              setCustomName(v);
              setCustomError(undefined);
            }}
            error={customError}
            onSubmitEditing={saveCustom}
          />
          <AppText variant="caption" tone="muted">{t('exercises.customMuscleGroup')}</AppText>
          <MuscleGroupChips
            testID="custom-group"
            label={t('exercises.customMuscleGroup')}
            value={customGroup}
            onChange={(g) => {
              setCustomGroup(g);
              setCustomError(undefined);
            }}
          />
          <View style={styles.row}>
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setShowCustom(false)} style={styles.flex} />
            <Button testID="custom-save" label={t('exercises.saveCustom')} onPress={saveCustom} style={styles.flex} />
          </View>
        </Card>
      ) : (
        <Button
          testID="custom-open"
          variant="secondary"
          icon="create-outline"
          label={t('exercises.addCustomButton')}
          onPress={() => setShowCustom(true)}
        />
      )}

      {picking ? <AppText tone="muted">{t('exercises.selectHint')}</AppText> : null}
      <AppText variant="caption" tone="muted" testID="exercise-count" accessibilityLiveRegion="polite">
        {t('exercises.resultCount', { count: results.length })}
      </AppText>

      {results.length === 0 ? (
        <EmptyState icon="search" title={t('exercises.noResults')} message={t('exercises.noResultsHint')} testID="exercise-empty" />
      ) : (
        <Card>
          {results.map((ex) => (
            <ExerciseRow
              key={ex.id}
              exercise={ex}
              picking={picking}
              selected={selected.includes(ex.id)}
              onPress={() => onPressExercise(ex)}
            />
          ))}
        </Card>
      )}
    </ScreenContainer>
  );
}

function ExerciseRow({ exercise, picking, selected, onPress }: { exercise: Exercise; picking: boolean; selected: boolean; onPress: () => void }) {
  const t = useT();
  const { colors, spacing, minTouch } = useTheme();
  const group = t(`exercises.muscleGroups.${exercise.muscleGroup}`);
  const subtitle = exercise.builtIn ? group : `${group} · ${t('exercises.custom')}`;
  return (
    <Pressable
      testID={`exercise-${exercise.id}`}
      onPress={onPress}
      accessibilityRole={picking ? 'checkbox' : 'button'}
      accessibilityLabel={`${exercise.name}, ${subtitle}`}
      accessibilityHint={picking ? t('exercises.selectA11yHint') : t('exercises.browseA11yHint')}
      accessibilityState={picking ? { checked: selected } : undefined}
      style={({ pressed }) => [styles.row, { minHeight: minTouch, paddingVertical: spacing.sm, opacity: pressed ? 0.7 : 1 }]}
    >
      {picking ? (
        <Ionicons
          name={selected ? 'checkbox' : 'square-outline'}
          size={26}
          color={selected ? colors.primary : colors.textMuted}
        />
      ) : null}
      <View style={styles.flex}>
        <AppText variant={selected ? 'bodyStrong' : 'body'}>{exercise.name}</AppText>
        <AppText variant="caption" tone="muted">{subtitle}</AppText>
      </View>
      {picking ? null : <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
});
