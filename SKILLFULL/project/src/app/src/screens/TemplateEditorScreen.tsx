import React, { useEffect, useState } from 'react';
import { AppText, Button, Screen } from '../components';
import { LabeledTextField } from '../components/LabeledTextField';
import { TemplateExerciseRow, type TemplateExerciseTargetsPatch } from '../components/TemplateExerciseRow';
import { useDbMutation, useDbQuery } from '../db/DatabaseProvider';
import { t } from '../i18n';
import type { RootStackScreenProps } from '../navigation/types';
import { confirmDestructive } from '../utils/confirm';
import { muscleGroupLabel } from '../utils/exerciseLabels';

/**
 * Template editor (FR-3 – FR-6): rename, add exercises via the picker, reorder with up/down
 * buttons, remove, and set planned sets / target reps / target weight. Every change is written
 * to the database immediately.
 */
export function TemplateEditorScreen({ navigation, route }: RootStackScreenProps<'TemplateEditor'>) {
  const templateId = route.params?.templateId;
  const mutate = useDbMutation();
  const template = useDbQuery((db) => (templateId ? db.templates.get(templateId) : undefined), [templateId]);
  const unit = useDbQuery((db) => db.settings.get().unit);
  const exerciseInfo = useDbQuery(
    (db) => new Map((template?.exercises ?? []).map((te) => [te.exerciseId, db.exercises.getById(te.exerciseId)])),
    [template],
  );

  const [name, setName] = useState(template?.name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  useEffect(() => setName(template?.name ?? ''), [template?.name]);

  if (!template) {
    return (
      <Screen testID="screen-template-editor">
        <AppText>{t('templateEditor.notFound')}</AppText>
      </Screen>
    );
  }

  const commitName = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(t('templates.errorNameRequired'));
      return;
    }
    setNameError(null);
    if (trimmed !== template.name) mutate((db) => db.templates.update(template.id, { name: trimmed }));
  };

  const count = template.exercises.length;
  return (
    <Screen testID="screen-template-editor">
      <LabeledTextField
        label={t('templateEditor.name')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setNameError(null);
        }}
        onBlur={commitName}
        onEndEditing={commitName}
        onSubmitEditing={commitName}
        returnKeyType="done"
        error={nameError}
        testID="template-name"
      />
      {count === 0 ? <AppText variant="muted">{t('templateEditor.noExercises')}</AppText> : null}
      {template.exercises.map((te, i) => {
        const ex = exerciseInfo.get(te.exerciseId);
        const exName = ex?.name ?? te.exerciseId;
        return (
          <TemplateExerciseRow
            key={te.id}
            item={te}
            exerciseName={exName}
            detail={ex ? muscleGroupLabel(ex.muscleGroup) : undefined}
            unit={unit}
            isFirst={i === 0}
            isLast={i === count - 1}
            onMoveUp={() => mutate((db) => db.templates.moveExercise(te.id, i - 1))}
            onMoveDown={() => mutate((db) => db.templates.moveExercise(te.id, i + 1))}
            onRemove={() =>
              confirmDestructive(
                t('templateEditor.removeTitle'),
                t('templateEditor.removeMessage', { name: exName }),
                () => mutate((db) => db.templates.removeExercise(te.id)),
                t('templateEditor.remove'),
              )
            }
            onChangeTargets={(patch: TemplateExerciseTargetsPatch) => mutate((db) => db.templates.setTargets(te.id, patch))}
          />
        );
      })}
      <Button
        title={t('templateEditor.addExercise')}
        onPress={() => navigation.navigate('ExercisePicker', { purpose: 'template', templateId: template.id })}
        testID="template-add-exercise"
      />
    </Screen>
  );
}
