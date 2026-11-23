import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActiveWorkoutExistsError, type WorkoutTemplate } from '@gym/core';
import { AppText, Button, Screen } from '../components';
import { LabeledTextField } from '../components/LabeledTextField';
import { useDbMutation, useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { TabScreenProps } from '../navigation/types';
import { spacing } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';
import { confirmDestructive } from '../utils/confirm';

interface TemplateSummary extends WorkoutTemplate {
  exerciseCount: number;
}

function countLabel(n: number): string {
  return n === 1 ? t('templates.exerciseCountOne') : t('templates.exerciseCount', { count: n });
}

/**
 * Templates tab (FR-3, FR-6, FR-7): list, create, start a workout from, edit, duplicate and
 * delete (with confirmation, NFR-5) workout templates.
 */
export function TemplatesScreen({ navigation }: TabScreenProps<'TemplatesTab'>) {
  const { colors } = useTheme();
  const mutate = useDbMutation();
  const templates = useDbQuery<TemplateSummary[]>((db) =>
    db.templates.list().map((tpl) => ({ ...tpl, exerciseCount: db.templates.listExercises(tpl.id).length })),
  );
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [activeExists, setActiveExists] = useState(false);

  const create = () => {
    const name = newName.trim();
    if (!name) {
      setNameError(t('templates.errorNameRequired'));
      return;
    }
    const tpl = mutate((db) => db.templates.create(name));
    setNewName('');
    setNameError(null);
    navigation.navigate('TemplateEditor', { templateId: tpl.id });
  };

  const start = (tpl: WorkoutTemplate) => {
    try {
      mutate((db) => db.workouts.startFromTemplate(tpl.id));
    } catch (e) {
      if (e instanceof ActiveWorkoutExistsError) {
        setActiveExists(true);
        return;
      }
      throw e;
    }
    setActiveExists(false);
    navigation.navigate('ActiveWorkout');
  };

  const remove = (tpl: WorkoutTemplate) =>
    confirmDestructive(t('templates.deleteTitle'), t('templates.deleteMessage', { name: tpl.name }), () => {
      mutate((db) => db.templates.delete(tpl.id));
    });

  return (
    <Screen testID="screen-templates">
      {activeExists ? (
        <View style={[styles.banner, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="templates-active-exists">
          <AppText accessibilityRole="alert">{t('templates.activeExists')}</AppText>
          <Button
            title={t('templates.resume')}
            onPress={() => {
              setActiveExists(false);
              navigation.navigate('ActiveWorkout');
            }}
            testID="templates-resume"
          />
        </View>
      ) : null}

      {templates.length === 0 ? (
        <AppText variant="muted" testID="templates-empty">
          {t('templates.empty')}
        </AppText>
      ) : null}

      {templates.map((tpl) => (
        <View key={tpl.id} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID={`template-${tpl.id}`}>
          <View accessible accessibilityLabel={`${tpl.name}, ${countLabel(tpl.exerciseCount)}`}>
            <AppText variant="title" accessibilityRole="header">
              {tpl.name}
            </AppText>
            <AppText variant="muted">{countLabel(tpl.exerciseCount)}</AppText>
          </View>
          <Button
            title={t('templates.start')}
            accessibilityLabel={t('templates.startLabel', { name: tpl.name })}
            onPress={() => start(tpl)}
            testID={`template-start-${tpl.id}`}
          />
          <View style={styles.actions}>
            <Button
              style={styles.action}
              variant="secondary"
              title={t('templates.edit')}
              accessibilityLabel={t('templates.editLabel', { name: tpl.name })}
              onPress={() => navigation.navigate('TemplateEditor', { templateId: tpl.id })}
              testID={`template-edit-${tpl.id}`}
            />
            <Button
              style={styles.action}
              variant="secondary"
              title={t('templates.duplicate')}
              accessibilityLabel={t('templates.duplicateLabel', { name: tpl.name })}
              onPress={() => mutate((db) => db.templates.duplicate(tpl.id))}
              testID={`template-duplicate-${tpl.id}`}
            />
            <Button
              style={styles.action}
              variant="destructive"
              title={t('templates.delete')}
              accessibilityLabel={t('templates.deleteLabel', { name: tpl.name })}
              onPress={() => remove(tpl)}
              testID={`template-delete-${tpl.id}`}
            />
          </View>
        </View>
      ))}

      <View style={styles.create}>
        <LabeledTextField
          label={t('templates.newName')}
          placeholder={t('templates.newPlaceholder')}
          value={newName}
          onChangeText={(v) => {
            setNewName(v);
            setNameError(null);
          }}
          onSubmitEditing={create}
          returnKeyType="done"
          error={nameError}
          testID="templates-new-name"
        />
        <Button title={t('templates.create')} onPress={create} testID="templates-create" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: 12 },
  card: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderRadius: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1 },
  create: { gap: spacing.sm },
});
