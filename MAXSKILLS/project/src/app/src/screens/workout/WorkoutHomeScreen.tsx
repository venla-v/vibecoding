import { startWorkout, type WorkoutTemplate } from '@workout/core';
import { Text, View } from 'react-native';
import { Button, EmptyState, Heading, Screen } from '../../components';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { WorkoutScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

export default function WorkoutHomeScreen({ navigation }: WorkoutScreenProps<'WorkoutHome'>) {
  const { repo, upsert } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  const active = repo.activeSession();
  const templates = repo.list('templates');
  const card = { gap: spacing.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: spacing.sm };

  async function start(template?: WorkoutTemplate) {
    // Never two active sessions: an existing one is resumed instead.
    if (!repo.activeSession()) await upsert('sessions', startWorkout({ template, exercises: repo.list('exercises'), history: repo.list('sessions') }));
    navigation.navigate('ActiveWorkout');
  }

  return (
    <Screen>
      <Heading>{t('workout.home.title')}</Heading>
      {active ? (
        // Shown after a restart too, so an unfinished workout is never lost (FR-13).
        <View style={card}>
          <Text style={{ color: colors.text, fontSize: fontSize.large, fontWeight: '600' }}>{t('workout.home.resumeTitle')}</Text>
          <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>
            {t('workout.home.startedAt', { time: new Date(active.startedAt).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) })}
            {' · '}
            {t('workout.home.exercises', { count: active.exercises.length })}
          </Text>
          <Button title={t('workout.home.resume')} onPress={() => navigation.navigate('ActiveWorkout')} />
        </View>
      ) : (
        <>
          <EmptyState message={t('workout.home.empty')} />
          <Button title={t('workout.home.startEmpty')} onPress={() => start()} />
          <Heading>{t('workout.home.fromTemplate')}</Heading>
          {templates.length === 0 ? <EmptyState message={t('workout.home.noTemplates')} /> : null}
          {templates.map((tpl) => (
            <View key={tpl.id} style={card}>
              <Text style={{ color: colors.text, fontSize: fontSize.body, fontWeight: '600' }}>{tpl.name}</Text>
              <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>{t('workout.home.exercises', { count: tpl.exercises.length })}</Text>
              <Button title={t('workout.home.startTemplate')} accessibilityLabel={`${t('workout.home.startTemplate')} ${tpl.name}`} onPress={() => start(tpl)} />
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}
