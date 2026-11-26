import { addSet, deleteSession, removeSet, SessionValidationError, HistoryValidationError, updateFinishedSession, updateSet, sessionDurationMs, type WorkoutSession } from '@workout/core';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, confirmAction, EmptyState, Heading, Screen, TextField } from '../../components';
import { fmtDate, fmtDuration, fmtSet, fmtTime } from '../../components/history/format';
import { SetEditor } from '../../components/history/SetEditor';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import type { HistoryScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

export default function SessionDetailScreen({ navigation, route }: HistoryScreenProps<'SessionDetail'>) {
  const { repo, unit, upsert } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  const stored = repo.get('sessions', route.params.sessionId);
  const [draft, setDraft] = useState<WorkoutSession | null>(null);
  const [error, setError] = useState<string>();
  if (!stored) return <Screen><EmptyState message={t('history.detail.notFound')} /></Screen>;

  const s = draft ?? stored;
  const apply = (f: (x: WorkoutSession) => WorkoutSession) => setDraft((d) => f(d ?? stored));

  async function save() {
    try {
      const { exercises, note } = draft!;
      await upsert('sessions', updateFinishedSession(stored!, { exercises, note }));
      setDraft(null);
      setError(undefined);
    } catch (e) {
      if (e instanceof HistoryValidationError || e instanceof SessionValidationError) setError(e.message);
      else throw e;
    }
  }
  async function remove() {
    if (!(await confirmAction(t('history.detail.deleteTitle'), t('history.detail.deleteMessage'), t('history.detail.delete')))) return;
    await upsert('sessions', deleteSession(stored!));
    navigation.goBack();
  }

  const muted = { color: colors.textMuted, fontSize: fontSize.small };
  return (
    <Screen>
      <Heading>{fmtDate(s.startedAt)}</Heading>
      <Text style={muted}>{t('history.detail.time', { start: fmtTime(s.startedAt), end: s.endedAt ? fmtTime(s.endedAt) : '' })}</Text>
      <Text style={muted}>{t('history.detail.duration', { value: fmtDuration(sessionDurationMs(s)) })}</Text>
      {draft ? (
        <TextField label={t('history.detail.noteField')} accessibilityLabel={t('history.detail.noteField')} value={draft.note ?? ''} maxLength={500}
          onChangeText={(v) => setDraft((d) => ({ ...d!, note: v }))} />
      ) : s.note ? <Text style={{ color: colors.text, fontSize: fontSize.body }}>{t('history.detail.note', { note: s.note })}</Text> : null}

      {s.exercises.map((se) => (
        <View key={se.id} style={{ gap: spacing.xs, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: spacing.sm }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('history.detail.exerciseHistory', { name: se.exerciseName })} style={{ minHeight: 48, justifyContent: 'center' }}
            onPress={() => navigation.navigate('ExerciseHistory', { exerciseId: se.exerciseId })}>
            <Text style={{ color: colors.primary, fontSize: fontSize.large, fontWeight: '600' }}>{se.exerciseName}</Text>
          </Pressable>
          {draft ? (
            <>
              {se.sets.map((set, i) => (
                <SetEditor key={set.id} set={set} n={i + 1} name={se.exerciseName} unit={unit}
                  onChange={(patch) => apply((x) => updateSet(x, se.id, set.id, patch))}
                  onDelete={() => apply((x) => removeSet(x, se.id, set.id))} />
              ))}
              <Button variant="secondary" title={t('history.detail.addSet')} accessibilityLabel={t('history.detail.addSetLabel', { name: se.exerciseName })} onPress={() => apply((x) => addSet(x, se.id))} />
            </>
          ) : se.sets.map((set, i) => (
            <Text key={set.id} style={{ color: colors.text, fontSize: fontSize.body }}>
              {t('history.detail.set', { n: i + 1, value: fmtSet(set, unit), status: set.completed ? t('history.detail.done') : t('history.detail.notDone') })}
            </Text>
          ))}
        </View>
      ))}

      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: fontSize.small }}>{error}</Text> : null}
      {draft ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button title={t('history.detail.save')} accessibilityLabel={t('history.detail.saveLabel')} onPress={save} />
          <Button variant="secondary" title={t('history.detail.cancel')} accessibilityLabel={t('history.detail.cancelLabel')} onPress={() => { setDraft(null); setError(undefined); }} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button variant="secondary" title={t('history.detail.edit')} accessibilityLabel={t('history.detail.editLabel')} onPress={() => setDraft(stored)} />
          <Button variant="danger" title={t('history.detail.delete')} onPress={remove} />
        </View>
      )}
    </Screen>
  );
}
