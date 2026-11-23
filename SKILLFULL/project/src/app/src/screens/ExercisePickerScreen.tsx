import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MUSCLE_GROUPS, ValidationError, type Equipment, type Exercise, type MuscleGroup } from '@gym/core';
import { AppText, Button, ListItem, Screen } from '../components';
import { ExerciseChoiceChips, type ChoiceOption } from '../components/ExerciseChoiceChips';
import { LabeledTextField } from '../components/LabeledTextField';
import { useDbMutation, useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { EQUIPMENT_OPTIONS, equipmentLabel, muscleGroupLabel } from '../utils/exerciseLabels';

type Filter = MuscleGroup | 'all';

const FILTER_OPTIONS: ChoiceOption<Filter>[] = [
  { value: 'all', label: t('muscle.all'), accessibilityLabel: t('picker.filterChip', { group: t('muscle.all') }) },
  ...MUSCLE_GROUPS.map((g) => ({
    value: g,
    label: muscleGroupLabel(g),
    accessibilityLabel: t('picker.filterChip', { group: muscleGroupLabel(g) }),
  })),
];
const MUSCLE_OPTIONS: ChoiceOption<MuscleGroup>[] = MUSCLE_GROUPS.map((g) => ({
  value: g,
  label: muscleGroupLabel(g),
  accessibilityLabel: t('picker.selectOption', { option: muscleGroupLabel(g) }),
}));
const EQUIPMENT_CHOICES: ChoiceOption<Equipment>[] = EQUIPMENT_OPTIONS.map((e) => ({
  value: e,
  label: equipmentLabel(e),
  accessibilityLabel: t('picker.selectOption', { option: equipmentLabel(e) }),
}));

/**
 * Exercise library (FR-1) with custom exercise creation (FR-2). With route param
 * `purpose: 'template' | 'workout'` one tap on an exercise adds it to that template / the
 * active workout and goes back; without it the screen is a browsable library.
 */
export function ExercisePickerScreen({ navigation, route }: RootStackScreenProps<'ExercisePicker'>) {
  const { colors } = useTheme();
  const purpose = route.params?.purpose;
  const templateId = route.params?.templateId;
  const mutate = useDbMutation();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const exercises = useDbQuery((db) => db.exercises.search(query, filter === 'all' ? null : filter), [query, filter]);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState<Equipment>('other');
  const [formError, setFormError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [chooseError, setChooseError] = useState<string | null>(null);

  const choose = (ex: Exercise) => {
    if (!purpose) return;
    if (purpose === 'template') {
      if (!templateId) return;
      mutate((db) => db.templates.addExercise(templateId, ex.id));
    } else {
      const ok = mutate((db) => {
        const active = db.workouts.getActive();
        if (!active) return false;
        db.workouts.addExercise(active.id, ex.id);
        return true;
      });
      if (!ok) {
        setChooseError(t('picker.errorNoActive'));
        return;
      }
    }
    if (navigation.canGoBack()) navigation.goBack();
  };

  const saveCustom = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError(t('picker.errorNameRequired'));
      return;
    }
    try {
      mutate((db) => db.exercises.addCustom({ name: trimmed, muscleGroup: muscle, equipment }));
    } catch (e) {
      if (e instanceof ValidationError) {
        setFormError(t('picker.errorDuplicate', { name: trimmed }));
        return;
      }
      throw e;
    }
    // Make the new exercise visible in the list right away.
    setQuery('');
    setFilter('all');
    setName('');
    setFormError(null);
    setShowForm(false);
    setInfo(t('picker.created', { name: trimmed }));
  };

  return (
    <Screen testID="screen-exercise-picker">
      <LabeledTextField
        label={t('picker.search')}
        placeholder={t('picker.searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        testID="picker-search"
      />
      <ExerciseChoiceChips label={t('picker.filterLabel')} options={FILTER_OPTIONS} selected={filter} onSelect={setFilter} layout="scroll" testID="picker-filter" />

      <Button
        title={t('picker.createCustom')}
        variant="secondary"
        onPress={() => {
          setShowForm((v) => !v);
          setInfo(null);
        }}
        testID="picker-toggle-custom"
      />
      {showForm ? (
        <View style={[styles.form, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="picker-custom-form">
          <LabeledTextField
            label={t('picker.customName')}
            value={name}
            onChangeText={(v) => {
              setName(v);
              setFormError(null);
            }}
            error={formError}
            testID="picker-custom-name"
          />
          <AppText variant="small">{t('picker.customMuscle')}</AppText>
          <ExerciseChoiceChips label={t('picker.customMuscle')} options={MUSCLE_OPTIONS} selected={muscle} onSelect={setMuscle} testID="picker-custom-muscle" />
          <AppText variant="small">{t('picker.customEquipment')}</AppText>
          <ExerciseChoiceChips label={t('picker.customEquipment')} options={EQUIPMENT_CHOICES} selected={equipment} onSelect={setEquipment} testID="picker-custom-equipment" />
          <Button title={t('picker.saveCustom')} onPress={saveCustom} testID="picker-custom-save" />
        </View>
      ) : null}
      {info ? <AppText accessibilityLiveRegion="polite">{info}</AppText> : null}
      {chooseError ? (
        <AppText accessibilityRole="alert" style={{ color: colors.destructive }}>
          {chooseError}
        </AppText>
      ) : null}

      <View testID="picker-list">
        {exercises.length === 0 ? <AppText variant="muted">{t('picker.noResults')}</AppText> : null}
        {exercises.map((ex) => {
          const subtitle = [muscleGroupLabel(ex.muscleGroup), equipmentLabel(ex.equipment), ex.isBuiltIn ? null : t('picker.custom')]
            .filter(Boolean)
            .join(' · ');
          return (
            <ListItem
              key={ex.id}
              testID={`picker-exercise-${ex.id}`}
              title={ex.name}
              subtitle={subtitle}
              onPress={purpose ? () => choose(ex) : undefined}
              accessibilityLabel={purpose ? t('picker.choose', { name: ex.name }) : `${ex.name}, ${subtitle}`}
              accessibilityHint={purpose ? t('picker.chooseHint') : undefined}
            />
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: 12 },
});
