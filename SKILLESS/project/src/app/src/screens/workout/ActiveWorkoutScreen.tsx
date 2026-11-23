import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import {
  formatDuration,
  setProgress,
  workoutDurationMs,
  type SessionExercise,
  type SetEntry,
  type SetValues,
  type WorkoutSession,
} from '@workout/core';
import { AppText, Button, Card, EmptyState, ErrorText, ScreenContainer, TextField, confirmAction, useToast } from '@/components';
import { ElapsedTime } from '@/features/workout/ElapsedTime';
import { ExerciseCard } from '@/features/workout/ExerciseCard';
import { RestTimerBanner } from '@/features/workout/RestTimerBanner';
import { SaveTemplateForm } from '@/features/workout/SaveTemplateForm';
import { restTimer } from '@/features/workout/restTimer';
import { useWorkoutInsights } from '@/features/workout/useWorkoutInsights';
import { useSettings } from '@/hooks';
import { errorMessage, useT } from '@/i18n';
import { selectActiveSession, selectExerciseMap, selectSession, useAppActions, useAppStore, useAppStoreApi } from '@/store';

/**
 * Active workout (FR-8..FR-20). Reads the unfinished session from the persistent store, so the
 * same workout is shown again after the app was closed or restarted (FR-13, NFR-13).
 */
export function ActiveWorkoutScreen() {
  const t = useT();
  const router = useRouter();
  const active = useAppStore(selectActiveSession);
  const [finishedId, setFinishedId] = useState<string | null>(null);

  if (finishedId) return <FinishedPanel sessionId={finishedId} />;
  if (!active) {
    return (
      <ScreenContainer testID="screen-active-workout">
        <EmptyState
          title={t('workout.noActive')}
          message={t('workout.noActiveMessage')}
          icon="barbell-outline"
          action={<Button label={t('workout.backToHome')} onPress={() => router.replace('/')} />}
        />
      </ScreenContainer>
    );
  }
  return <ActiveWorkout key={active.id} session={active} onFinished={setFinishedId} />;
}

function ActiveWorkout({ session, onFinished }: { session: WorkoutSession; onFinished: (id: string) => void }) {
  const t = useT();
  const router = useRouter();
  const actions = useAppActions();
  const storeApi = useAppStoreApi();
  const toast = useToast();
  const settings = useSettings();
  const exerciseMap = useAppStore(selectExerciseMap);
  const { lastPerformance, prs } = useWorkoutInsights(session);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState(session.notes ?? '');
  const [showTemplateForm, setShowTemplateForm] = useState(false);
  const sessionId = session.id;
  const title = session.name ?? t('workout.defaultName');

  const run = useCallback((fn: () => void) => {
    try {
      setError(null);
      fn();
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  /** Current version of this session in the store (for undo after further edits). */
  const current = useCallback((): WorkoutSession | undefined => {
    const s = storeApi.getState().data.sessions[sessionId];
    return s && !s.deleted ? s : undefined;
  }, [storeApi, sessionId]);

  const nameOf = useCallback((exerciseId: string) => exerciseMap.get(exerciseId)?.name ?? t('workout.unknownExercise'), [exerciseMap, t]);

  const onMove = useCallback((from: number, to: number) => run(() => actions.moveSessionExercise(sessionId, from, to)), [actions, run, sessionId]);

  const onRemove = useCallback(
    (ex: SessionExercise, index: number) =>
      run(() => {
        actions.removeSessionExercise(sessionId, ex.id);
        toast.showUndo(t('workout.exerciseRemoved', { name: nameOf(ex.exerciseId) }), () => {
          const cur = current();
          if (!cur || cur.exercises.some((e) => e.id === ex.id)) return;
          const exercises = cur.exercises.slice();
          exercises.splice(Math.min(index, exercises.length), 0, ex);
          run(() => actions.restoreRecord('sessions', { ...cur, exercises }));
        });
      }),
    [actions, current, nameOf, run, sessionId, t, toast],
  );

  const onNotes = useCallback((seId: string, text: string) => run(() => actions.setExerciseNotes(sessionId, seId, text)), [actions, run, sessionId]);
  const onAddSet = useCallback((seId: string) => run(() => actions.addSet(sessionId, seId)), [actions, run, sessionId]);
  const onChangeSet = useCallback(
    (seId: string, setId: string, values: Partial<SetValues>) => run(() => actions.updateSet(sessionId, seId, setId, values)),
    [actions, run, sessionId],
  );
  const restSeconds = settings.restTimerSeconds;
  const onToggleSet = useCallback(
    (seId: string, setId: string, completed: boolean) =>
      run(() => {
        actions.setSetCompleted(sessionId, seId, setId, completed);
        if (completed) restTimer.start(restSeconds);
      }),
    [actions, restSeconds, run, sessionId],
  );
  const onDeleteSet = useCallback(
    (seId: string, setId: string) =>
      run(() => {
        const ex = current()?.exercises.find((e) => e.id === seId);
        const index = ex?.sets.findIndex((s) => s.id === setId) ?? -1;
        const removed: SetEntry | undefined = ex?.sets[index];
        actions.deleteSet(sessionId, seId, setId);
        if (!removed) return;
        toast.showUndo(t('workout.setDeleted'), () => {
          const cur = current();
          const target = cur?.exercises.find((e) => e.id === seId);
          if (!cur || !target || target.sets.some((s) => s.id === setId)) return;
          const sets = target.sets.slice();
          sets.splice(Math.min(index, sets.length), 0, removed);
          run(() =>
            actions.restoreRecord('sessions', { ...cur, exercises: cur.exercises.map((e) => (e.id === seId ? { ...e, sets } : e)) }),
          );
        });
      }),
    [actions, current, run, sessionId, t, toast],
  );

  const finish = async () => {
    const { completed, total } = setProgress(session);
    const open = total - completed;
    const ok = await confirmAction({
      title: t('workout.finishConfirmTitle'),
      message: open > 0 ? t('workout.finishConfirmIncomplete', { count: open }) : t('workout.finishConfirmMessage'),
      confirmLabel: t('workout.finishConfirm'),
      destructive: false,
    });
    if (!ok) return;
    run(() => {
      const done = actions.finishWorkout(sessionId);
      restTimer.stop();
      if (!done.templateId && done.exercises.length > 0) onFinished(done.id);
      else router.replace(`/workout/${done.id}`);
    });
  };

  const discard = async () => {
    const ok = await confirmAction({
      title: t('workout.discardConfirmTitle'),
      message: t('workout.discardConfirmMessage'),
      confirmLabel: t('common.discard'),
    });
    if (!ok) return;
    run(() => {
      const previous = actions.discardWorkout(sessionId);
      restTimer.stop();
      toast.showUndo(t('workout.discarded'), () => run(() => actions.restoreRecord('sessions', previous)));
      if (router.canGoBack()) router.back();
      else router.replace('/');
    });
  };

  const progress = setProgress(session);

  return (
    <ScreenContainer
      testID="screen-active-workout"
      footer={
        <View style={{ gap: 8 }}>
          <RestTimerBanner />
          <Button testID="workout-finish" label={t('workout.finish')} icon="checkmark-done" onPress={() => void finish()} />
        </View>
      }
    >
      <Stack.Screen options={{ title }} />
      <Card>
        <AppText variant="title">{title}</AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <ElapsedTime session={session} testID="workout-elapsed" />
          <AppText tone="muted" testID="workout-progress">
            {t('workout.progress', { completed: progress.completed, total: progress.total })}
          </AppText>
        </View>
        <TextField
          testID="workout-note"
          label={t('workout.workoutNote')}
          placeholder={t('workout.workoutNotePlaceholder')}
          value={notes}
          multiline
          maxLength={1000}
          onChangeText={(text) => {
            setNotes(text);
            run(() => actions.setWorkoutNotes(sessionId, text));
          }}
        />
      </Card>

      <ErrorText>{error}</ErrorText>

      {session.exercises.length === 0 ? (
        <EmptyState title={t('workout.emptyWorkout')} message={t('workout.emptyWorkoutMessage')} icon="barbell-outline" />
      ) : null}

      {session.exercises.map((ex, i) => (
        <ExerciseCard
          key={ex.id}
          exercise={ex}
          name={nameOf(ex.exerciseId)}
          index={i}
          count={session.exercises.length}
          last={lastPerformance.get(ex.exerciseId)}
          prBySetId={prs.bySetId}
          onMove={onMove}
          onRemove={onRemove}
          onNotes={onNotes}
          onAddSet={onAddSet}
          onChangeSet={onChangeSet}
          onToggleSet={onToggleSet}
          onDeleteSet={onDeleteSet}
        />
      ))}

      <Button
        testID="workout-add-exercise"
        label={t('workout.addExercise')}
        icon="add-circle-outline"
        variant="secondary"
        onPress={() => router.push(`/exercises?sessionId=${encodeURIComponent(sessionId)}`)}
      />

      {session.exercises.length > 0 ? (
        showTemplateForm ? (
          <Card>
            <SaveTemplateForm sessionId={sessionId} defaultName={title} onSaved={() => setShowTemplateForm(false)} />
          </Card>
        ) : (
          <Button
            testID="workout-save-template"
            label={t('workout.saveAsTemplate')}
            icon="bookmark-outline"
            variant="ghost"
            onPress={() => setShowTemplateForm(true)}
          />
        )
      ) : null}

      <Button testID="workout-discard" label={t('workout.discard')} icon="trash-outline" variant="danger" onPress={() => void discard()} />
    </ScreenContainer>
  );
}

/** Shown after finishing a workout that was started empty: offer to save it as a template (FR-14). */
function FinishedPanel({ sessionId }: { sessionId: string }) {
  const t = useT();
  const router = useRouter();
  const session = useAppStore(useMemo(() => selectSession(sessionId), [sessionId]));
  const [saved, setSaved] = useState(false);
  const duration = session ? formatDuration(workoutDurationMs(session)) : '';
  return (
    <ScreenContainer testID="screen-workout-finished">
      <Stack.Screen options={{ title: t('workout.finishedTitle') }} />
      <Card>
        <AppText variant="title" accessibilityLiveRegion="polite">
          {t('workout.finishedTitle')}
        </AppText>
        <AppText tone="muted">{t('workout.finishedMessage', { duration })}</AppText>
        {session && !saved ? (
          <SaveTemplateForm sessionId={sessionId} defaultName={session.name ?? t('workout.defaultName')} onSaved={() => setSaved(true)} />
        ) : null}
      </Card>
      <Button testID="workout-view" label={t('workout.viewWorkout')} variant="secondary" onPress={() => router.replace(`/workout/${sessionId}`)} />
      <Button testID="workout-done" label={t('common.done')} onPress={() => router.replace('/')} />
    </ScreenContainer>
  );
}
