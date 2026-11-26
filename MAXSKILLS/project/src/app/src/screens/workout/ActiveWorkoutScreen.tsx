import {
  finishWorkout, discardWorkout, getPreviousPerformance, nowIso, personalBests, sessionDurationMs, sessionToTemplate, setSessionNote,
  TemplateValidationError, type WorkoutSession,
} from '@workout/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, confirmAction, EmptyState, Heading, Screen, TextField } from '../../components';
import { ExerciseCard, type ApplyChange } from '../../components/workout/ExerciseCard';
import { useAppData } from '../../data/AppDataContext';
import { t } from '../../i18n';
import { logError } from '../../logger';
import type { WorkoutScreenProps } from '../../navigation/types';
import { useTheme } from '../../theme';

const DEFAULT_REST_S = 90;

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const pad = (x: number) => String(x).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export default function ActiveWorkoutScreen({ navigation }: WorkoutScreenProps<'ActiveWorkout'>) {
  const { repo, settings, unit, upsert } = useAppData();
  const { colors, spacing, fontSize } = useTheme();
  const session = repo.activeSession();
  const [, setTick] = useState(0);
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);
  const [note, setNote] = useState(session?.note ?? '');
  const [finished, setFinished] = useState<WorkoutSession | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [nameError, setNameError] = useState<string>();
  const queue = useRef(Promise.resolve());
  const restSeconds = settings.restTimerSeconds ?? DEFAULT_REST_S;

  // Re-render every second; times are computed from timestamps, so backgrounding the app does not skew them.
  useEffect(() => {
    const id = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // Changes are queued so each one builds on the previously stored session (no lost updates) and is written at once (NFR-13).
  const apply = useCallback<ApplyChange>((change) => {
    queue.current = queue.current
      .then(async () => {
        const cur = repo.activeSession();
        if (cur) await upsert('sessions', change(cur));
      })
      .catch((err) => logError(err, 'ActiveWorkout.apply'));
  }, [repo, upsert]);

  const onSetCompleted = useCallback(() => {
    if (restSeconds > 0) setRestEndsAt(Date.now() + restSeconds * 1000);
  }, [restSeconds]);

  // History lookups only depend on which exercises are in the session, not on every keystroke (NFR-9).
  const exerciseKey = session ? `${session.id}|${session.exercises.map((e) => e.exerciseId).join(',')}` : '';
  const lookups = useMemo(() => {
    const map = new Map<string, { previous: ReturnType<typeof getPreviousPerformance>; bests: ReturnType<typeof personalBests> | null }>();
    if (!session) return map;
    const history = repo.list('sessions');
    for (const e of session.exercises) {
      if (map.has(e.exerciseId)) continue;
      const previous = getPreviousPerformance(history, e.exerciseId, session.id);
      map.set(e.exerciseId, { previous, bests: previous ? personalBests(history, e.exerciseId, session.id) : null });
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, exerciseKey]);

  async function finish() {
    await queue.current;
    const cur = repo.activeSession();
    if (!cur) return;
    const open = cur.exercises.some((e) => e.sets.some((x) => !x.completed));
    if (open && !(await confirmAction(t('workout.active.finishTitle'), t('workout.active.finishIncomplete'), t('workout.active.finish')))) return;
    const done = finishWorkout(cur);
    await upsert('sessions', done);
    setRestEndsAt(null);
    if (!done.templateId && done.exercises.length) setFinished(done);
    else navigation.navigate('WorkoutHome');
  }

  async function discard() {
    if (!(await confirmAction(t('workout.active.discardTitle'), t('workout.active.discardMessage'), t('workout.active.discard')))) return;
    await queue.current;
    const cur = repo.activeSession();
    if (cur) await upsert('sessions', discardWorkout(cur));
    setRestEndsAt(null);
    navigation.navigate('WorkoutHome');
  }

  async function saveTemplate() {
    try {
      await upsert('templates', sessionToTemplate(finished!, templateName));
    } catch (e) {
      if (!(e instanceof TemplateValidationError)) throw e;
      setNameError(t('workout.active.nameRequired'));
      return;
    }
    setFinished(null);
    navigation.navigate('WorkoutHome');
  }

  if (finished) {
    return (
      <Screen>
        <Heading>{t('workout.active.saveTemplateTitle')}</Heading>
        <Text style={{ color: colors.text, fontSize: fontSize.body }}>{t('workout.active.saveTemplateMessage')}</Text>
        <TextField label={t('workout.active.templateName')} value={templateName} error={nameError} onChangeText={(v) => { setTemplateName(v); setNameError(undefined); }} />
        <Button title={t('workout.active.saveTemplate')} onPress={saveTemplate} />
        <Button variant="secondary" title={t('workout.active.skip')} onPress={() => { setFinished(null); navigation.navigate('WorkoutHome'); }} />
      </Screen>
    );
  }

  if (!session) {
    return (
      <Screen>
        <EmptyState message={t('workout.active.none')} action={<Button title={t('common.back')} onPress={() => navigation.navigate('WorkoutHome')} />} />
      </Screen>
    );
  }

  const restLeft = restEndsAt === null ? 0 : restEndsAt - Date.now();
  const restOn = restSeconds > 0;
  const toggleRest = () => upsert('settings', { ...settings, restTimerSeconds: restOn ? 0 : DEFAULT_REST_S, updatedAt: nowIso() });

  return (
    <Screen>
      <Heading>{t('workout.active.title')}</Heading>
      <Text accessibilityRole="timer" style={{ color: colors.text, fontSize: fontSize.large }}>
        {t('workout.active.elapsed', { time: formatClock(sessionDurationMs(session)) })}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Button title={t('workout.active.finish')} accessibilityLabel={t('workout.active.finishLabel')} onPress={finish} />
        <Button variant="danger" title={t('workout.active.discard')} accessibilityLabel={t('workout.active.discardLabel')} onPress={discard} />
        <Button variant="secondary" title={t('workout.active.restTimer')} selected={restOn} onPress={toggleRest} />
      </View>
      {restLeft > 0 ? (
        <View accessibilityLiveRegion="polite" style={{ gap: spacing.xs, padding: spacing.sm, borderRadius: 8, backgroundColor: colors.surface }}>
          <Text style={{ color: colors.text, fontSize: fontSize.large, fontWeight: '600' }}>{t('workout.active.rest', { time: formatClock(restLeft + 999) })}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            <Button variant="secondary" title={t('workout.active.minus15')} accessibilityLabel={t('workout.active.minus15Label')} onPress={() => setRestEndsAt((x) => x! - 15_000)} />
            <Button variant="secondary" title={t('workout.active.plus15')} accessibilityLabel={t('workout.active.plus15Label')} onPress={() => setRestEndsAt((x) => x! + 15_000)} />
            <Button title={t('workout.active.skipRest')} accessibilityLabel={t('workout.active.skipRestLabel')} onPress={() => setRestEndsAt(null)} />
          </View>
        </View>
      ) : null}
      {session.exercises.length === 0 ? <EmptyState message={t('workout.active.noExercises')} /> : null}
      {session.exercises.map((e, i) => (
        <ExerciseCard key={e.id} exercise={e} index={i} count={session.exercises.length} unit={unit}
          previous={lookups.get(e.exerciseId)?.previous ?? null} bests={lookups.get(e.exerciseId)?.bests ?? null}
          apply={apply} onSetCompleted={onSetCompleted} />
      ))}
      <Button title={t('workout.active.addExercise')} onPress={() => navigation.navigate('ExercisePicker', { mode: 'workout' })} />
      <TextField label={t('workout.active.workoutNote')} value={note} maxLength={500} onChangeText={(v) => { setNote(v); apply((s) => setSessionNote(s, v)); }} />
    </Screen>
  );
}
