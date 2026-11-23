import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Exercise, WorkoutTemplate } from '@workout/core';
import { Button, Card, EmptyState, ErrorText, IconButton, ListItem, ScreenContainer, TextField, useToast } from '@/components';
import { errorMessage, t as translate, useT } from '@/i18n';
import { selectExerciseMap, selectTemplates, useAppActions, useAppStore } from '@/store';

/** Short summary line: "3 exercises · Squat, Bench Press, …". */
export function templateSummary(template: WorkoutTemplate, exerciseMap: Map<string, Exercise>): string {
  const n = template.exercises.length;
  if (n === 0) return translate('templates.noExercisesShort');
  const names = template.exercises
    .slice(0, 3)
    .map((e) => exerciseMap.get(e.exerciseId)?.name ?? translate('templates.unknownExercise'));
  return `${translate('templates.exerciseCount', { count: n })} · ${names.join(', ')}${n > 3 ? ', …' : ''}`;
}

/** Template list (FR-3, FR-6): create, edit, start, duplicate, delete with undo (NFR-5). */
export function TemplatesScreen() {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const actions = useAppActions();
  const templates = useAppStore(selectTemplates);
  const exerciseMap = useAppStore(selectExerciseMap);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);

  const create = () => {
    try {
      const tpl = actions.createTemplate(name);
      setName('');
      setNameError(undefined);
      setCreating(false);
      router.push(`/template/${tpl.id}`);
    } catch (e) {
      setNameError(errorMessage(e));
    }
  };

  const start = (tpl: WorkoutTemplate) => {
    setError(null);
    try {
      actions.startWorkoutFromTemplate(tpl.id);
      router.push('/workout/active');
    } catch (e) {
      if ((e as { code?: string }).code === 'ACTIVE_WORKOUT_EXISTS') {
        toast.show({
          message: errorMessage(e),
          actionLabel: t('templates.resumeActive'),
          onAction: () => router.push('/workout/active'),
        });
      } else {
        setError(errorMessage(e));
      }
    }
  };

  const duplicate = (tpl: WorkoutTemplate) => {
    setError(null);
    try {
      const copy = actions.duplicateTemplate(tpl.id);
      toast.show({ message: t('templates.duplicated', { name: copy.name }) });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const remove = (tpl: WorkoutTemplate) => {
    setError(null);
    try {
      const previous = actions.deleteTemplate(tpl.id);
      toast.showUndo(t('common.deleted', { name: tpl.name }), () => actions.restoreRecord('templates', previous));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const createForm = creating ? (
    <Card>
      <TextField
        testID="template-new-name"
        label={t('templates.newTemplateName')}
        placeholder={t('templates.newTemplatePlaceholder')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setNameError(undefined);
        }}
        error={nameError}
        autoFocus
        onSubmitEditing={create}
        returnKeyType="done"
      />
      <View style={styles.row}>
        <Button variant="secondary" label={t('common.cancel')} onPress={() => setCreating(false)} style={styles.flex} />
        <Button testID="template-create" label={t('templates.create')} onPress={create} style={styles.flex} />
      </View>
    </Card>
  ) : (
    <Button testID="template-new" icon="add" label={t('templates.newTemplate')} onPress={() => setCreating(true)} />
  );

  return (
    <ScreenContainer testID="screen-templates">
      <ErrorText>{error}</ErrorText>
      {templates.length === 0 && !creating ? (
        <EmptyState
          testID="templates-empty"
          icon="clipboard-outline"
          title={t('templates.emptyTitle')}
          message={t('templates.emptyMessage')}
          action={createForm}
        />
      ) : (
        <>
          {createForm}
          {templates.map((tpl) => (
            <Card key={tpl.id} testID={`template-${tpl.id}`}>
              <ListItem
                testID={`template-open-${tpl.id}`}
                title={tpl.name}
                subtitle={templateSummary(tpl, exerciseMap)}
                onPress={() => router.push(`/template/${tpl.id}`)}
                accessibilityLabel={t('templates.open', { name: tpl.name })}
              />
              <View style={styles.row}>
                <Button
                  testID={`template-start-${tpl.id}`}
                  icon="play"
                  label={t('templates.start')}
                  onPress={() => start(tpl)}
                  accessibilityHint={t('templates.startA11y', { name: tpl.name })}
                  style={styles.flex}
                />
                <IconButton
                  testID={`template-duplicate-${tpl.id}`}
                  icon="copy-outline"
                  accessibilityLabel={t('templates.duplicate', { name: tpl.name })}
                  onPress={() => duplicate(tpl)}
                />
                <IconButton
                  testID={`template-delete-${tpl.id}`}
                  icon="trash-outline"
                  tone="danger"
                  accessibilityLabel={t('templates.deleteA11y', { name: tpl.name })}
                  onPress={() => remove(tpl)}
                />
              </View>
            </Card>
          ))}
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
