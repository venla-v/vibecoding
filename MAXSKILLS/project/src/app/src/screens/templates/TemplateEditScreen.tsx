import {
  fromDisplayWeight, moveTemplateExercise, removeTemplateExercise, renameTemplate, setTemplateExercisePlan, TemplateValidationError, toDisplayWeight,
  type TemplateExercise, type Unit, type WorkoutTemplate,
} from '@workout/core';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, EmptyState, Heading, NumberField, Screen, TextField } from '../../components';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { TemplatesScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

const initial = (n: number | undefined) => (n === undefined ? '' : String(n));

/** Keyed by index + exercise in the parent, so raw text re-initialises after a reorder. */
function PlanFields({ tpl, index, te, name, unit, save }: {
  tpl: WorkoutTemplate; index: number; te: TemplateExercise; name: string; unit: Unit; save: (t: WorkoutTemplate) => Promise<void>;
}) {
  const [text, setText] = useState({ sets: initial(te.plannedSets), reps: initial(te.targetReps), weight: initial(te.targetWeightKg === undefined ? undefined : toDisplayWeight(te.targetWeightKg, unit)) });
  const [error, setError] = useState(false);

  async function change(field: 'sets' | 'reps' | 'weight', raw: string, value: number | null) {
    const next = { ...text, [field]: raw };
    setText(next);
    if (raw.trim() !== '' && value === null) return; // partial input such as "8," — wait for a valid number
    const num = (f: 'sets' | 'reps' | 'weight') => (f === field ? value : next[f].trim() === '' ? null : Number(next[f].replace(',', '.')));
    const w = num('weight');
    try {
      await save(setTemplateExercisePlan(tpl, index, {
        plannedSets: num('sets') ?? undefined, targetReps: num('reps') ?? undefined, targetWeightKg: w === null ? undefined : fromDisplayWeight(w, unit),
      }));
      setError(false);
    } catch (e) {
      if (!(e instanceof TemplateValidationError)) throw e;
      setError(true);
    }
  }

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <View style={{ flex: 1, minWidth: 90 }}>
        <NumberField label={t('templates.edit.sets')} accessibilityLabel={`${t('templates.edit.sets')} for ${name}`} text={text.sets} onChangeValue={(r, v) => change('sets', r, v)} />
      </View>
      <View style={{ flex: 1, minWidth: 90 }}>
        <NumberField label={t('templates.edit.reps')} accessibilityLabel={`${t('templates.edit.reps')} for ${name}`} text={text.reps} onChangeValue={(r, v) => change('reps', r, v)} />
      </View>
      <View style={{ flex: 1, minWidth: 90 }}>
        <NumberField label={t('templates.edit.weight', { unit })} accessibilityLabel={`${t('templates.edit.weight', { unit })} for ${name}`} text={text.weight} onChangeValue={(r, v) => change('weight', r, v)} />
      </View>
      {error ? <Text accessibilityRole="alert">{t('templates.edit.invalidPlan')}</Text> : null}
    </View>
  );
}

export default function TemplateEditScreen({ navigation, route }: TemplatesScreenProps<'TemplateEdit'>) {
  const { repo, upsert, unit } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  const tpl = repo.get('templates', route.params.templateId);
  const [name, setName] = useState<string | undefined>();
  const [nameError, setNameError] = useState<string>();

  if (!tpl) return <Screen><Heading>{t('templates.edit.title')}</Heading><EmptyState message={t('templates.edit.notFound')} /><Button title={t('templates.edit.backToList')} onPress={() => navigation.navigate('TemplateList')} /></Screen>;
  const save = (next: WorkoutTemplate) => upsert('templates', next);

  async function rename() {
    try { await save(renameTemplate(tpl!, name ?? tpl!.name)); setNameError(undefined); }
    catch (e) { if (!(e instanceof TemplateValidationError)) throw e; setNameError(t('templates.edit.nameRequired')); }
  }

  return (
    <Screen>
      <Heading>{t('templates.edit.title')}</Heading>
      <TextField label={t('templates.edit.nameLabel')} value={name ?? tpl.name} error={nameError} onChangeText={setName} />
      <Button variant="secondary" title={t('templates.edit.saveName')} onPress={rename} />
      {tpl.exercises.length === 0 ? <EmptyState message={t('templates.edit.noExercises')} /> : null}
      {tpl.exercises.map((te, i) => {
        const ex = repo.get('exercises', te.exerciseId);
        const exName = ex && !ex.deleted ? ex.name : t('templates.edit.deletedExercise');
        const lbl = (k: string) => `${t(k)} ${exName}`;
        return (
          <View key={`${i}-${te.exerciseId}`} style={{ gap: spacing.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: spacing.sm }}>
            <Text style={{ color: colors.text, fontSize: fontSize.body, fontWeight: '600' }}>{exName}</Text>
            <PlanFields tpl={tpl} index={i} te={te} name={exName} unit={unit} save={save} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              <Button variant="secondary" title={t('templates.edit.up')} accessibilityLabel={lbl('templates.edit.up')} disabled={i === 0} onPress={() => save(moveTemplateExercise(tpl, i, i - 1))} />
              <Button variant="secondary" title={t('templates.edit.down')} accessibilityLabel={lbl('templates.edit.down')} disabled={i === tpl.exercises.length - 1} onPress={() => save(moveTemplateExercise(tpl, i, i + 1))} />
              <Button variant="danger" title={t('templates.edit.remove')} accessibilityLabel={lbl('templates.edit.remove')} onPress={() => save(removeTemplateExercise(tpl, i))} />
            </View>
          </View>
        );
      })}
      <Button title={t('templates.edit.add')} onPress={() => navigation.navigate('ExercisePicker', { mode: 'template', templateId: tpl.id })} />
    </Screen>
  );
}
