import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import {
  formatDuration,
  parseRepsInput,
  workoutDurationMs,

  type SessionExercise,
  type SetEntry,
  type WorkoutSession,
} from '@workout/core';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorText,
  IconButton,
  NumberField,
  ScreenContainer,
  TextField,
  confirmAction,
  useToast,
} from '@/components';
import { useWeightFormat, type WeightFormat } from '@/hooks';
import { errorMessage, formatDate, useT } from '@/i18n';
import { selectExerciseMap, selectSession, selectTemplates, useAppActions, useAppStore } from '@/store';
import { useTheme } from '@/theme';
import { MINUTE_MS, workoutDisplayName } from './historyUtils';

type Actions = ReturnType<typeof useAppActions>;

/** Finished workout: view and edit (FR-21), delete with confirmation + undo (NFR-5). */
export function WorkoutDetailScreen({ sessionId }: { sessionId: string }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const actions = useAppActions();
  const wf = useWeightFormat();
  const { spacing } = useTheme();

  const sessionSelector = useMemo(() => selectSession(sessionId), [sessionId]);
  const session = useAppStore(sessionSelector);
  const exerciseMap = useAppStore(selectExerciseMap);
  const templates = useAppStore(selectTemplates);
  const templateNames = useMemo(() => new Map(templates.map((x) => [x.id, x.name])), [templates]);

  const [editing, setEditing] = useState(false);
  const snapshot = useRef<WorkoutSession | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [error, setError] = useState<string | undefined>();

  const run = useCallback((fn: () => void) => {
    try {
      fn();
      setError(undefined);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }, []);

  if (!session) {
    return (
      <ScreenContainer testID="screen-workout-detail">
        <Stack.Screen options={{ title: t('history.detailTitle') }} />
        <EmptyState testID="workout-detail-missing" icon="alert-circle-outline" title={t('history.notFound')} />
      </ScreenContainer>
    );
  }

  const title = workoutDisplayName(session, templateNames, t('history.untitled'));
  const exerciseName = (id: string) => exerciseMap.get(id)?.name ?? t('history.unknownExercise');

  const startEdit = () => {
    snapshot.current = session;
    setNameDraft(session.name ?? title);
    setNotesDraft(session.notes ?? '');
    setError(undefined);
    setEditing(true);
  };

  const save = () => {
    const ok = run(() => {
      const name = nameDraft.trim();
      if (name !== (session.name ?? title)) actions.renameWorkout(session.id, name);
      const notes = notesDraft.trim();
      if (notes !== (session.notes ?? '')) actions.setWorkoutNotes(session.id, notes || undefined);
    });
    if (ok) {
      snapshot.current = null;
      setEditing(false);
    }
  };

  const cancel = () => {
    const prev = snapshot.current;
    if (prev && prev !== session) run(() => actions.restoreRecord('sessions', prev));
    snapshot.current = null;
    setError(undefined);
    setEditing(false);
  };

  const onDelete = async () => {
    const ok = await confirmAction({ title: t('history.confirmDeleteWorkout'), message: t('history.confirmDeleteWorkoutMessage') });
    if (!ok) return;
    let previous: WorkoutSession | undefined;
    if (!run(() => (previous = actions.deleteSession(session.id)))) return;
    const prev = previous;
    toast.showUndo(t('history.workoutDeleted'), () => {
      if (prev) run(() => actions.restoreRecord('sessions', prev));
    });
    if (router.canGoBack()) router.back();
  };

  const shiftStart = (deltaMs: number) =>
    run(() => {
      const start = Date.parse(session.startedAt) + deltaMs;
      const end = session.endedAt ? Date.parse(session.endedAt) + deltaMs : undefined;
      actions.setWorkoutTimes(session.id, end === undefined ? { startedAt: start } : { startedAt: start, endedAt: end });
    });
  const changeDuration = (deltaMs: number) =>
    run(() => {
      if (!session.endedAt) return;
      const end = Math.max(Date.parse(session.startedAt), Date.parse(session.endedAt) + deltaMs);
      actions.setWorkoutTimes(session.id, { endedAt: end });
    });

  const footer = editing ? (
    <View style={[styles.row, { gap: spacing.sm }]}>
      <Button testID="workout-edit-cancel" variant="secondary" label={t('history.cancelEdit')} onPress={cancel} style={styles.flex} />
      <Button testID="workout-edit-save" label={t('history.saveChanges')} icon="checkmark" onPress={save} style={styles.flex} />
    </View>
  ) : undefined;

  return (
    <ScreenContainer testID="screen-workout-detail" footer={footer}>
      <Stack.Screen options={{ title }} />
      <ErrorText>{error}</ErrorText>

      <Card testID="workout-summary">
        {editing ? (
          <TextField testID="workout-name-input" label={t('history.workoutName')} value={nameDraft} onChangeText={setNameDraft} />
        ) : (
          <AppText variant="title">{title}</AppText>
        )}
        <InfoRow label={t('history.started')} value={formatDate(session.startedAt, { dateStyle: 'full', timeStyle: 'short' })} testID="workout-started" />
        {session.endedAt ? (
          <InfoRow label={t('history.ended')} value={formatDate(session.endedAt, { dateStyle: 'medium', timeStyle: 'short' })} testID="workout-ended" />
        ) : null}
        <InfoRow label={t('history.duration')} value={formatDuration(workoutDurationMs(session))} testID="workout-duration" />
        {editing ? (
          <View style={[styles.row, { gap: spacing.sm, flexWrap: 'wrap' }]}>
            <IconButton testID="workout-start-earlier" icon="play-back" accessibilityLabel={t('history.startEarlier')} onPress={() => shiftStart(-15 * MINUTE_MS)} />
            <IconButton testID="workout-start-later" icon="play-forward" accessibilityLabel={t('history.startLater')} onPress={() => shiftStart(15 * MINUTE_MS)} />
            <IconButton testID="workout-duration-shorter" icon="remove-circle-outline" accessibilityLabel={t('history.durationShorter')} onPress={() => changeDuration(-5 * MINUTE_MS)} />
            <IconButton testID="workout-duration-longer" icon="add-circle-outline" accessibilityLabel={t('history.durationLonger')} onPress={() => changeDuration(5 * MINUTE_MS)} />
          </View>
        ) : null}
      </Card>

      {session.exercises.map((se) => (
        <ExerciseCard
          key={se.id}
          session={session}
          se={se}
          name={exerciseName(se.exerciseId)}
          editing={editing}
          wf={wf}
          actions={actions}
          run={run}
          onOpenHistory={() => router.push(`/exercise/${se.exerciseId}`)}
        />
      ))}

      {editing ? (
        <Button
          testID="workout-add-exercise"
          variant="secondary"
          icon="add"
          label={t('history.addExercise')}
          onPress={() => router.push(`/exercises?sessionId=${encodeURIComponent(session.id)}`)}
        />
      ) : null}

      <Card>
        <AppText variant="heading">{t('history.notes')}</AppText>
        {editing ? (
          <TextField testID="workout-notes-input" label={t('history.notes')} hideLabel multiline value={notesDraft} onChangeText={setNotesDraft} />
        ) : (
          <AppText testID="workout-notes" tone={session.notes ? 'default' : 'muted'}>
            {session.notes || t('history.noNotes')}
          </AppText>
        )}
      </Card>

      {!editing ? (
        <View style={{ gap: spacing.sm }}>
          <Button testID="workout-edit" icon="create-outline" label={t('history.edit')} accessibilityHint={t('history.editHint')} onPress={startEdit} />
          <Button testID="workout-delete" variant="danger" icon="trash-outline" label={t('history.deleteWorkout')} onPress={onDelete} />
        </View>
      ) : null}
    </ScreenContainer>
  );
}

function InfoRow({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View style={styles.infoRow} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText tone="muted">{label}</AppText>
      <AppText testID={testID} variant="bodyStrong" style={styles.infoValue}>
        {value}
      </AppText>
    </View>
  );
}

interface ExerciseCardProps {
  session: WorkoutSession;
  se: SessionExercise;
  name: string;
  editing: boolean;
  wf: WeightFormat;
  actions: Actions;
  run: (fn: () => void) => boolean;
  onOpenHistory: () => void;
}

function ExerciseCard({ session, se, name, editing, wf, actions, run, onOpenHistory }: ExerciseCardProps) {
  const t = useT();
  const { colors, spacing, minTouch } = useTheme();

  const onRemove = async () => {
    const ok = await confirmAction({
      title: t('history.confirmRemoveExercise', { name }),
      message: t('history.confirmRemoveExerciseMessage'),
      confirmLabel: t('common.remove'),
    });
    if (ok) run(() => actions.removeSessionExercise(session.id, se.id));
  };

  return (
    <Card testID={`exercise-card-${se.id}`}>
      <View style={[styles.row, { gap: spacing.sm }]}>
        <Pressable
          testID={`exercise-link-${se.id}`}
          accessibilityRole="link"
          accessibilityLabel={t('history.viewExerciseHistory', { name })}
          onPress={onOpenHistory}
          style={[styles.flex, styles.row, { minHeight: minTouch, gap: spacing.xs }]}
        >
          <AppText variant="heading" tone="primary" style={styles.flexShrink}>
            {name}
          </AppText>
          <Ionicons name="stats-chart-outline" size={18} color={colors.primary} />
        </Pressable>
        {editing ? (
          <IconButton testID={`exercise-remove-${se.id}`} icon="trash-outline" tone="danger" accessibilityLabel={t('history.removeExercise', { name })} onPress={onRemove} />
        ) : null}
      </View>
      {se.notes ? <AppText tone="muted">{se.notes}</AppText> : null}
      {se.sets.length === 0 ? <AppText tone="muted">{t('history.noSets')}</AppText> : null}
      {se.sets.map((set, i) =>
        editing ? (
          <SetEditRow key={set.id} sessionId={session.id} seId={se.id} set={set} index={i + 1} wf={wf} actions={actions} run={run} />
        ) : (
          <SetViewRow key={set.id} set={set} index={i + 1} wf={wf} />
        ),
      )}
      {editing ? (
        <Button
          testID={`exercise-add-set-${se.id}`}
          variant="ghost"
          icon="add"
          label={t('history.addSet')}
          onPress={() => run(() => actions.addSet(session.id, se.id))}
        />
      ) : null}
    </Card>
  );
}

function SetViewRow({ set, index, wf }: { set: SetEntry; index: number; wf: WeightFormat }) {
  const t = useT();
  const { colors, spacing } = useTheme();
  const line = t('history.setLine', { index, reps: set.reps, weight: wf.format(set.weightKg) });
  const status = set.completed ? t('history.setDone') : t('history.setNotDone');
  return (
    <View testID={`set-row-${set.id}`} style={[styles.row, { gap: spacing.sm }]} accessible accessibilityLabel={`${line}, ${status}`}>
      <Ionicons
        name={set.completed ? 'checkmark-circle' : 'ellipse-outline'}
        size={20}
        color={set.completed ? colors.success : colors.textMuted}
      />
      <AppText style={styles.flex}>{line}</AppText>
      <AppText variant="caption" tone={set.completed ? 'success' : 'muted'}>
        {status}
      </AppText>
    </View>
  );
}

interface SetEditRowProps {
  sessionId: string;
  seId: string;
  set: SetEntry;
  index: number;
  wf: WeightFormat;
  actions: Actions;
  run: (fn: () => void) => boolean;
}

/** Inline editor for one set; valid input is applied immediately (Cancel restores the snapshot). */
function SetEditRow({ sessionId, seId, set, index, wf, actions, run }: SetEditRowProps) {
  const t = useT();
  const { colors, spacing, minTouch } = useTheme();
  const [repsText, setRepsText] = useState(String(set.reps));
  const [weightText, setWeightText] = useState(wf.toInputText(set.weightKg));
  const [repsError, setRepsError] = useState(false);
  const [weightError, setWeightError] = useState(false);
  const invalid = t('errors.INVALID_VALUE');

  const onReps = (text: string) => {
    setRepsText(text);
    const reps = parseRepsInput(text);
    setRepsError(reps === null);
    if (reps !== null && reps !== set.reps) run(() => actions.updateSet(sessionId, seId, set.id, { reps }));
  };
  const onWeight = (text: string) => {
    setWeightText(text);
    const kg = wf.parse(text);
    setWeightError(kg === null);
    if (kg !== null && kg !== set.weightKg) run(() => actions.updateSet(sessionId, seId, set.id, { weightKg: kg }));
  };

  return (
    <View testID={`set-edit-${set.id}`} style={{ gap: spacing.xs }}>
      <AppText variant="caption" tone="muted">
        {t('history.setLabel', { index })}
      </AppText>
      <View style={[styles.row, { gap: spacing.sm }]}>
        <View style={styles.flex}>
          <NumberField
            testID={`set-reps-${set.id}`}
            label={t('history.repsOfSet', { index })}
            hideLabel
            value={repsText}
            onChangeText={onReps}
            unit={t('history.reps')}
            error={repsError ? invalid : undefined}
          />
        </View>
        <View style={styles.flex}>
          <NumberField
            testID={`set-weight-${set.id}`}
            label={t('history.weightOfSet', { index })}
            hideLabel
            decimal
            value={weightText}
            onChangeText={onWeight}
            unit={wf.unit}
            error={weightError ? invalid : undefined}
          />
        </View>
        <Pressable
          testID={`set-completed-${set.id}`}
          accessibilityRole="checkbox"
          accessibilityLabel={t('history.completedOfSet', { index })}
          accessibilityState={{ checked: set.completed }}
          onPress={() => run(() => actions.setSetCompleted(sessionId, seId, set.id, !set.completed))}
          style={{ minWidth: minTouch, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name={set.completed ? 'checkbox' : 'square-outline'} size={26} color={set.completed ? colors.success : colors.text} />
        </Pressable>
        <IconButton
          testID={`set-delete-${set.id}`}
          icon="close"
          tone="danger"
          accessibilityLabel={t('history.deleteSetOf', { index })}
          onPress={() => run(() => actions.deleteSet(sessionId, seId, set.id))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  infoValue: { flexShrink: 1, textAlign: 'right' },
});
