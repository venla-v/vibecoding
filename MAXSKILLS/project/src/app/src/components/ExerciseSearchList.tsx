import { MUSCLE_GROUPS, createCustomExercise, ExerciseValidationError, searchExercises, type Exercise, type MuscleGroup } from '@workout/core';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAppData } from '../data/AppDataContext';
import { t } from '../i18n';
import { logError } from '../logger';
import { useTheme } from '../theme';
import { Button } from './Button';
import { confirmAction } from './confirmAction';
import { EmptyState } from './EmptyState';
import { TextField } from './TextField';

/**
 * Search box + muscle-group chips + exercise rows + custom-exercise form (FR-1, FR-2).
 * shortcut: rows are mapped inside the parent ScrollView, not virtualised; fine for a few hundred exercises.
 */
export function ExerciseSearchList({ onSelect, onCreated, offerCreateOnNoMatch, alwaysShowAdd, allowDelete }: {
  onSelect?: (e: Exercise) => void;
  onCreated?: (e: Exercise) => void;
  offerCreateOnNoMatch?: boolean;
  alwaysShowAdd?: boolean;
  allowDelete?: boolean;
}) {
  const { repo, upsert } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<MuscleGroup | undefined>();
  const [form, setForm] = useState<{ name: string; muscle: MuscleGroup; equipment: string; error?: string } | null>(null);

  const all = repo.list('exercises');
  const shown = searchExercises(all, { query, muscleGroup: group });
  const openForm = (name: string) => setForm({ name, muscle: group ?? 'chest', equipment: '' });

  async function save() {
    if (!form) return;
    try {
      const { exercise } = createCustomExercise(all, { name: form.name, muscleGroup: form.muscle, equipment: form.equipment.trim() || undefined });
      await upsert('exercises', exercise);
      setForm(null);
      onCreated?.(exercise);
    } catch (err) {
      if (!(err instanceof ExerciseValidationError)) { logError(err, 'ExerciseSearchList.save'); throw err; }
      setForm({ ...form, error: t(err.code === 'empty-name' ? 'templates.library.emptyName' : 'templates.library.duplicateName') });
    }
  }

  async function remove(e: Exercise) {
    if (await confirmAction(t('templates.library.deleteTitle'), t('templates.library.deleteMessage', { name: e.name }), t('common.delete')))
      await upsert('exercises', { ...e, deleted: true, updatedAt: new Date().toISOString() });
  }

  const muscleLabel = (m: MuscleGroup) => t(`common.muscle.${m}`);
  return (
    <View style={{ gap: spacing.sm }}>
      <TextField label={t('templates.library.search')} value={query} onChangeText={setQuery} autoCorrect={false} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Button variant="secondary" title={t('templates.library.all')} selected={!group} onPress={() => setGroup(undefined)} />
        {MUSCLE_GROUPS.map((m) => (
          <Button key={m} variant="secondary" title={muscleLabel(m)} selected={group === m} onPress={() => setGroup(m)} />
        ))}
      </View>
      {alwaysShowAdd && !form ? <Button title={t('templates.library.addCustom')} onPress={() => openForm('')} /> : null}
      {form ? (
        <View style={{ gap: spacing.xs }}>
          <TextField label={t('templates.library.name')} value={form.name} error={form.error} onChangeText={(name) => setForm({ ...form, name, error: undefined })} />
          <TextField label={t('templates.library.equipment')} value={form.equipment} onChangeText={(equipment) => setForm({ ...form, equipment })} />
          <Text style={{ color: colors.text, fontSize: fontSize.small }}>{t('templates.library.muscle')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {MUSCLE_GROUPS.map((m) => (
              <Button key={m} variant="secondary" title={muscleLabel(m)} accessibilityLabel={`${t('templates.library.muscle')} ${muscleLabel(m)}`} selected={form.muscle === m} onPress={() => setForm({ ...form, muscle: m })} />
            ))}
          </View>
          <Button title={t('templates.library.save')} onPress={save} />
          <Button variant="secondary" title={t('common.cancel')} onPress={() => setForm(null)} />
        </View>
      ) : null}
      {shown.map((e) => {
        const label = `${e.name} · ${muscleLabel(e.muscleGroup)}`;
        return (
          <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <View style={{ flex: 1 }}>
              {onSelect ? (
                <Button variant="secondary" title={label} accessibilityLabel={label} onPress={() => onSelect(e)} />
              ) : (
                <Text style={{ color: colors.text, fontSize: fontSize.body, minHeight: 48, textAlignVertical: 'center' }}>{label}</Text>
              )}
            </View>
            {allowDelete && !e.builtIn ? <Button variant="danger" title={t('common.delete')} accessibilityLabel={t('templates.library.delete', { name: e.name })} onPress={() => remove(e)} /> : null}
          </View>
        );
      })}
      {shown.length === 0 ? (
        <EmptyState
          message={t('templates.library.empty')}
          action={offerCreateOnNoMatch && query.trim() && !form ? <Button title={t('templates.library.create', { query: query.trim() })} onPress={() => openForm(query.trim())} /> : undefined}
        />
      ) : null}
    </View>
  );
}
