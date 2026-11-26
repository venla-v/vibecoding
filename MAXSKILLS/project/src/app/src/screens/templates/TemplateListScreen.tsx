import { createTemplate, deleteTemplate, duplicateTemplate, startWorkout, TemplateValidationError, type WorkoutTemplate } from '@workout/core';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, confirmAction, EmptyState, Heading, Screen, TextField } from '../../components';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { TemplatesScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

export default function TemplateListScreen({ navigation }: TemplatesScreenProps<'TemplateList'>) {
  const { repo, upsert } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const templates = repo.list('templates');

  async function create() {
    try {
      const tpl = createTemplate(name ?? '');
      await upsert('templates', tpl);
      setName(null);
      navigation.navigate('TemplateEdit', { templateId: tpl.id });
    } catch (e) {
      if (!(e instanceof TemplateValidationError)) throw e;
      setError(t('templates.list.nameRequired'));
    }
  }

  async function remove(tpl: WorkoutTemplate) {
    if (await confirmAction(t('templates.list.deleteTitle'), t('templates.list.deleteMessage', { name: tpl.name }), t('common.delete')))
      await upsert('templates', deleteTemplate(tpl));
  }

  async function start(tpl: WorkoutTemplate) {
    const goActive = () => navigation.getParent()?.navigate('WorkoutTab', { screen: 'ActiveWorkout' });
    if (repo.activeSession()) {
      if (await confirmAction(t('templates.list.activeTitle'), t('templates.list.activeMessage'), t('templates.list.goActive'))) goActive();
      return;
    }
    await upsert('sessions', startWorkout({ template: tpl, exercises: repo.list('exercises'), history: repo.list('sessions') }));
    goActive();
  }

  return (
    <Screen>
      <Heading>{t('templates.list.title')}</Heading>
      {name === null ? (
        <Button title={t('templates.list.new')} onPress={() => setName('')} />
      ) : (
        <View>
          <TextField label={t('templates.list.nameLabel')} value={name} error={error} onChangeText={(v) => { setName(v); setError(undefined); }} />
          <Button title={t('templates.list.create')} onPress={create} />
        </View>
      )}
      <Button variant="secondary" title={t('templates.list.library')} onPress={() => navigation.navigate('ExerciseLibrary')} />
      {templates.length === 0 ? <EmptyState message={t('templates.list.empty')} /> : null}
      {templates.map((tpl) => (
        <View key={tpl.id} style={{ gap: spacing.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: spacing.sm }}>
          <Text style={{ color: colors.text, fontSize: fontSize.body, fontWeight: '600' }}>{tpl.name}</Text>
          <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>{t('templates.list.exercises', { count: tpl.exercises.length })}</Text>
          <Button title={t('templates.list.start')} accessibilityLabel={`${t('templates.list.start')} ${tpl.name}`} onPress={() => start(tpl)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            <Button variant="secondary" title={t('templates.list.edit')} accessibilityLabel={`${t('templates.list.edit')} ${tpl.name}`} onPress={() => navigation.navigate('TemplateEdit', { templateId: tpl.id })} />
            <Button variant="secondary" title={t('templates.list.duplicate')} accessibilityLabel={`${t('templates.list.duplicate')} ${tpl.name}`} onPress={() => upsert('templates', duplicateTemplate(tpl))} />
            <Button variant="danger" title={t('templates.list.delete')} accessibilityLabel={`${t('templates.list.delete')} ${tpl.name}`} onPress={() => remove(tpl)} />
          </View>
        </View>
      ))}
    </Screen>
  );
}
