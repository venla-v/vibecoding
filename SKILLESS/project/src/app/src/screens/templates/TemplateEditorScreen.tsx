import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { parseRepsInput, type Exercise, type TemplateExercise, type TemplateTargets } from '@workout/core';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorText,
  IconButton,
  NumberField,
  ScreenContainer,
  SectionHeader,
  TextField,
  useToast,
} from '@/components';
import { useWeightFormat } from '@/hooks';
import { errorMessage, useT } from '@/i18n';
import { selectExerciseMap, selectTemplate, useAppActions, useAppStore } from '@/store';

export const MAX_PLANNED_SETS = 20;

/** Template editor (FR-3..FR-6): rename, add/remove/reorder exercises, planned sets and targets. */
export function TemplateEditorScreen({ templateId }: { templateId: string }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const actions = useAppActions();
  const template = useAppStore(useMemo(() => selectTemplate(templateId), [templateId]));
  const exerciseMap = useAppStore(selectExerciseMap);
  const [name, setName] = useState(template?.name ?? '');
  const [nameError, setNameError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);

  // Follow external changes (e.g. sync) to the stored name.
  useEffect(() => {
    if (template) setName(template.name);
  }, [template?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!template || template.deleted) {
    return (
      <ScreenContainer testID="screen-template-editor">
        <EmptyState icon="alert-circle-outline" title={t('templates.notFound')} />
      </ScreenContainer>
    );
  }

  const run = (fn: () => void) => {
    try {
      setError(null);
      fn();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const commitName = () => {
    if (name === template.name) return;
    try {
      actions.renameTemplate(template.id, name);
      setNameError(undefined);
    } catch (e) {
      setNameError(errorMessage(e));
    }
  };

  const exerciseName = (te: TemplateExercise) => exerciseMap.get(te.exerciseId)?.name ?? t('templates.unknownExercise');

  const removeExercise = (te: TemplateExercise, index: number) =>
    run(() => {
      actions.removeTemplateExercise(template.id, te.id);
      // Undo (NFR-5): re-insert the same entry (targets kept) at its old position.
      toast.showUndo(t('templates.removed', { name: exerciseName(te) }), () =>
        run(() =>
          actions.addTemplateExercise(
            template.id,
            te.exerciseId,
            { plannedSets: te.plannedSets ?? null, targetReps: te.targetReps ?? null, targetWeightKg: te.targetWeightKg ?? null },
            index,
          ),
        ),
      );
    });

  const start = () => {
    commitName();
    try {
      setError(null);
      actions.startWorkoutFromTemplate(template.id);
      router.push('/workout/active');
    } catch (e) {
      if ((e as { code?: string }).code === 'ACTIVE_WORKOUT_EXISTS') {
        toast.show({ message: errorMessage(e), actionLabel: t('templates.resumeActive'), onAction: () => router.push('/workout/active') });
      } else setError(errorMessage(e));
    }
  };

  const total = template.exercises.length;

  return (
    <ScreenContainer
      testID="screen-template-editor"
      footer={
        total > 0 ? <Button testID="editor-start" icon="play" label={t('templates.startWorkout')} onPress={start} /> : undefined
      }
    >
      <Stack.Screen options={{ title: template.name || t('templates.editorTitle') }} />
      <ErrorText>{error}</ErrorText>
      <TextField
        testID="editor-name"
        label={t('templates.nameLabel')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setNameError(undefined);
        }}
        onBlur={commitName}
        onSubmitEditing={commitName}
        returnKeyType="done"
        error={nameError}
      />

      <SectionHeader title={t('templates.exercisesSection')} />
      {total === 0 ? <AppText tone="muted" testID="editor-no-exercises">{t('templates.noExercises')}</AppText> : null}
      {total > 0 ? <AppText variant="caption" tone="muted">{t('templates.targetsHint')}</AppText> : null}

      {template.exercises.map((te, index) => (
        <TemplateExerciseCard
          key={te.id}
          entry={te}
          exercise={exerciseMap.get(te.exerciseId)}
          index={index}
          total={total}
          onMove={(to) => run(() => actions.moveTemplateExercise(template.id, index, to))}
          onRemove={() => removeExercise(te, index)}
          onTargets={(targets) => run(() => actions.setTemplateExerciseTargets(template.id, te.id, targets))}
        />
      ))}

      <Button
        testID="editor-add-exercises"
        variant="secondary"
        icon="add"
        label={t('templates.addExercises')}
        onPress={() => router.push(`/exercises?templateId=${encodeURIComponent(template.id)}`)}
      />
    </ScreenContainer>
  );
}

interface CardProps {
  entry: TemplateExercise;
  exercise: Exercise | undefined;
  index: number;
  total: number;
  onMove: (to: number) => void;
  onRemove: () => void;
  onTargets: (targets: TemplateTargets) => void;
}

function TemplateExerciseCard({ entry, exercise, index, total, onMove, onRemove, onTargets }: CardProps) {
  const t = useT();
  const wf = useWeightFormat();
  const name = exercise?.name ?? t('templates.unknownExercise');
  const stepUnit = wf.unit === 'kg' ? 2.5 : 5;

  const [setsText, setSetsText] = useState(entry.plannedSets === undefined ? '' : String(entry.plannedSets));
  const [repsText, setRepsText] = useState(entry.targetReps === undefined ? '' : String(entry.targetReps));
  const [weightText, setWeightText] = useState(entry.targetWeightKg === undefined ? '' : wf.toInputText(entry.targetWeightKg));
  const [setsError, setSetsError] = useState<string | undefined>();
  const [repsError, setRepsError] = useState<string | undefined>();
  const [weightError, setWeightError] = useState<string | undefined>();

  // Keep fields in sync with stored values (stepper presses, unit change, sync) without
  // overwriting what the user is typing when it already parses to the stored value (e.g. "80.").
  const syncText = (prev: string, stored: number | undefined, parse: (s: string) => number | null, fmt: (n: number) => string) => {
    if (stored === undefined) return prev.trim() === '' ? prev : '';
    return parse(prev) === stored ? prev : fmt(stored);
  };
  useEffect(() => setSetsText((p) => syncText(p, entry.plannedSets, parseRepsInput, String)), [entry.plannedSets]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setRepsText((p) => syncText(p, entry.targetReps, parseRepsInput, String)), [entry.targetReps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => setWeightText((p) => syncText(p, entry.targetWeightKg, wf.parse, wf.toInputText)),
    [entry.targetWeightKg, wf], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const invalid = t('errors.INVALID_VALUE');

  const onSets = (text: string) => {
    setSetsText(text);
    if (text.trim() === '') return; // keep the last value until something valid is typed
    const n = parseRepsInput(text);
    if (n === null || n < 1 || n > MAX_PLANNED_SETS) return setSetsError(invalid);
    setSetsError(undefined);
    if (n !== entry.plannedSets) onTargets({ plannedSets: n });
  };
  const stepSets = (dir: 1 | -1) => {
    const n = Math.max(1, Math.min(MAX_PLANNED_SETS, (entry.plannedSets ?? 0) + dir));
    setSetsError(undefined);
    onTargets({ plannedSets: n });
  };

  const onReps = (text: string) => {
    setRepsText(text);
    if (text.trim() === '') {
      setRepsError(undefined);
      if (entry.targetReps !== undefined) onTargets({ targetReps: null });
      return;
    }
    const n = parseRepsInput(text);
    if (n === null || n < 1) return setRepsError(invalid);
    setRepsError(undefined);
    if (n !== entry.targetReps) onTargets({ targetReps: n });
  };
  const stepReps = (dir: 1 | -1) => {
    setRepsError(undefined);
    const n = Math.max(1, (entry.targetReps ?? 0) + dir);
    onTargets({ targetReps: n });
  };

  const onWeight = (text: string) => {
    setWeightText(text);
    if (text.trim() === '') {
      setWeightError(undefined);
      if (entry.targetWeightKg !== undefined) onTargets({ targetWeightKg: null });
      return;
    }
    const kg = wf.parse(text);
    if (kg === null) return setWeightError(invalid);
    setWeightError(undefined);
    if (kg !== entry.targetWeightKg) onTargets({ targetWeightKg: kg });
  };
  const stepWeight = (dir: 1 | -1) => {
    setWeightError(undefined);
    const current = entry.targetWeightKg === undefined ? 0 : wf.toDisplay(entry.targetWeightKg);
    const next = Math.max(0, current + dir * stepUnit);
    onTargets({ targetWeightKg: wf.toKg(next) });
  };

  return (
    <Card testID={`editor-exercise-${index}`}>
      <View style={styles.header}>
        <View style={styles.title}>
          <AppText variant="bodyStrong" testID={`editor-exercise-name-${index}`}>{name}</AppText>
          <AppText variant="caption" tone="muted">
            {t('templates.position', { index: index + 1, total })}
            {exercise ? ` · ${t(`exercises.muscleGroups.${exercise.muscleGroup}`)}` : ''}
          </AppText>
        </View>
        <IconButton
          testID={`editor-up-${index}`}
          icon="arrow-up"
          accessibilityLabel={t('templates.moveUp', { name })}
          disabled={index === 0}
          onPress={() => onMove(index - 1)}
        />
        <IconButton
          testID={`editor-down-${index}`}
          icon="arrow-down"
          accessibilityLabel={t('templates.moveDown', { name })}
          disabled={index === total - 1}
          onPress={() => onMove(index + 1)}
        />
        <IconButton
          testID={`editor-remove-${index}`}
          icon="trash-outline"
          tone="danger"
          accessibilityLabel={t('templates.removeExercise', { name })}
          onPress={onRemove}
        />
      </View>
      <NumberField
        testID={`editor-sets-${index}`}
        label={t('templates.plannedSets')}
        value={setsText}
        onChangeText={onSets}
        onStep={stepSets}
        error={setsError}
      />
      <View style={styles.targets}>
        <View style={styles.flex}>
          <NumberField
            testID={`editor-reps-${index}`}
            label={`${t('templates.targetReps')} (${t('templates.optional')})`}
            value={repsText}
            onChangeText={onReps}
            onStep={stepReps}
            error={repsError}
          />
        </View>
        <View style={styles.flex}>
          <NumberField
            testID={`editor-weight-${index}`}
            label={`${t('templates.targetWeight')} (${t('templates.optional')})`}
            value={weightText}
            onChangeText={onWeight}
            onStep={stepWeight}
            decimal
            unit={wf.unit}
            error={weightError}
          />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  targets: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  flex: { flex: 1, minWidth: 220 },
  title: { flex: 1 },
});
