import { addSessionExercise, addTemplateExercise, type Exercise } from '@workout/core';
import { EmptyState, ExerciseSearchList, Heading, Screen } from '../../components';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { ExercisePickerScreenProps } from '../../navigation/types';

export default function ExercisePickerScreen({ navigation, route }: ExercisePickerScreenProps) {
  const { repo, upsert } = useAppData();
  const { mode, templateId } = route.params;
  const session = mode === 'workout' ? repo.activeSession() : undefined;
  const template = mode === 'template' && templateId ? repo.get('templates', templateId) : undefined;

  async function pick(exercise: Exercise) {
    if (session) await upsert('sessions', addSessionExercise(session, exercise, repo.list('sessions')));
    else if (template) await upsert('templates', addTemplateExercise(template, exercise.id));
    else return;
    navigation.goBack();
  }

  return (
    <Screen>
      <Heading>{t('workout.picker.title')}</Heading>
      {session || template ? <ExerciseSearchList onSelect={pick} onCreated={pick} offerCreateOnNoMatch /> : <EmptyState message={t('workout.picker.noActive')} />}
    </Screen>
  );
}
