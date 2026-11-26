import {
  addSet, detectNewBests, formatWeight, fromDisplayWeight, moveSessionExercise, removeSessionExercise, removeSet, setExerciseNote,
  toDisplayWeight, toggleSetCompleted, updateSet, type Bests, type ExerciseResult, type LoggedSet, type SessionExercise, type Unit,
  type WorkoutSession,
} from '@workout/core';
import { memo, useState } from 'react';
import { Text, View } from 'react-native';
import { t } from '../../i18n';
import { useTheme } from '../../theme';
import { Button } from '../Button';
import { confirmAction } from '../confirmAction';
import { NumberField } from '../NumberField';
import { TextField } from '../TextField';

export type ApplyChange = (change: (s: WorkoutSession) => WorkoutSession) => void;

export interface ExerciseCardProps {
  exercise: SessionExercise;
  index: number;
  count: number;
  unit: Unit;
  previous: ExerciseResult | null;
  /** null when there is no history, so a first-ever set is not called a "best". */
  bests: Bests | null;
  apply: ApplyChange;
  onSetCompleted: () => void;
}

export function formatPrevious(sets: LoggedSet[], unit: Unit): string {
  const same = sets.every((x) => x.reps === sets[0].reps && x.weightKg === sets[0].weightKg);
  if (same) return `${sets.length} × ${sets[0].reps} @ ${formatWeight(sets[0].weightKg, unit)}`;
  return sets.map((x) => `${x.reps} × ${formatWeight(x.weightKg, unit)}`).join(', ');
}

export const ExerciseCard = memo(function ExerciseCard({ exercise: se, index, count, unit, previous, bests, apply, onSetCompleted }: ExerciseCardProps) {
  const { colors, spacing, fontSize } = useTheme();
  const [note, setNote] = useState(se.note ?? '');
  const name = se.exerciseName;

  async function remove() {
    if (await confirmAction(t('workout.active.removeTitle'), t('workout.active.removeMessage', { name }), t('workout.active.remove')))
      apply((s) => removeSessionExercise(s, se.id));
  }

  return (
    <View style={{ gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: spacing.sm }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: fontSize.large, fontWeight: '600' }}>{name}</Text>
      <Text style={{ color: colors.textMuted, fontSize: fontSize.small }}>
        {previous ? t('workout.active.lastTime', { value: formatPrevious(previous.sets, unit) }) : t('workout.active.noPrevious')}
      </Text>
      {se.sets.map((set, i) => (
        <SetRow key={set.id} set={set} n={i + 1} name={name} unit={unit} bests={bests}
          onChange={(patch) => apply((s) => updateSet(s, se.id, set.id, patch))}
          onToggle={() => { apply((s) => toggleSetCompleted(s, se.id, set.id)); if (!set.completed) onSetCompleted(); }}
          onDelete={() => apply((s) => removeSet(s, se.id, set.id))} />
      ))}
      <Button variant="secondary" title={t('workout.active.addSet')} accessibilityLabel={t('workout.active.addSetLabel', { name })} onPress={() => apply((s) => addSet(s, se.id))} />
      <TextField label={t('workout.active.exerciseNote')} accessibilityLabel={t('workout.active.exerciseNoteLabel', { name })} value={note} maxLength={500}
        onChangeText={(v) => { setNote(v); apply((s) => setExerciseNote(s, se.id, v)); }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Button variant="secondary" title={t('workout.active.moveUp')} accessibilityLabel={`${t('workout.active.moveUp')} ${name}`} disabled={index === 0} onPress={() => apply((s) => moveSessionExercise(s, index, index - 1))} />
        <Button variant="secondary" title={t('workout.active.moveDown')} accessibilityLabel={`${t('workout.active.moveDown')} ${name}`} disabled={index === count - 1} onPress={() => apply((s) => moveSessionExercise(s, index, index + 1))} />
        <Button variant="danger" title={t('workout.active.remove')} accessibilityLabel={`${t('workout.active.remove')} ${name}`} onPress={remove} />
      </View>
    </View>
  );
});

interface SetRowProps {
  set: LoggedSet; n: number; name: string; unit: Unit; bests: Bests | null;
  onChange: (patch: Partial<Pick<LoggedSet, 'reps' | 'weightKg'>>) => void;
  onToggle: () => void;
  onDelete: () => void;
}

function SetRow({ set, n, name, unit, bests, onChange, onToggle, onDelete }: SetRowProps) {
  const { colors, spacing, fontSize } = useTheme();
  // Raw text stays local so invalid or partial input never overwrites the stored value.
  const [reps, setReps] = useState(String(set.reps));
  const [weight, setWeight] = useState(String(toDisplayWeight(set.weightKg, unit)));
  const [repsError, setRepsError] = useState<string>();
  const [weightError, setWeightError] = useState<string>();
  const kinds = set.completed && bests ? detectNewBests(set, bests) : [];

  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs }}>
        <Text style={{ color: colors.text, fontSize: fontSize.body, minWidth: 48, paddingBottom: spacing.md }}>{t('workout.active.set', { n })}</Text>
        <View style={{ flex: 1 }}>
          <NumberField label={t('common.reps')} accessibilityLabel={t('workout.active.repsLabel', { n, name })} text={reps} error={repsError}
            onChangeValue={(text, v) => {
              setReps(text);
              const ok = v !== null && Number.isInteger(v);
              setRepsError(ok ? undefined : t('workout.active.invalidReps'));
              if (ok) onChange({ reps: v });
            }} />
        </View>
        <View style={{ flex: 1 }}>
          <NumberField label={t('workout.active.weight', { unit })} accessibilityLabel={t('workout.active.weightLabel', { n, unit, name })} text={weight} error={weightError}
            onChangeValue={(text, v) => {
              setWeight(text);
              setWeightError(v === null ? t('workout.active.invalidWeight') : undefined);
              if (v !== null) onChange({ weightKg: fromDisplayWeight(v, unit) });
            }} />
        </View>
        <View style={{ paddingBottom: spacing.sm, flexDirection: 'row', gap: spacing.xs }}>
          <Button title={set.completed ? t('workout.active.done') : t('workout.active.notDone')} selected={set.completed}
            accessibilityLabel={t('workout.active.completeLabel', { n, name })} onPress={onToggle} />
          <Button variant="secondary" title="✕" accessibilityLabel={t('workout.active.deleteSetLabel', { n, name })} onPress={onDelete} />
        </View>
      </View>
      {kinds.length ? (
        <Text style={{ color: colors.success, fontSize: fontSize.small, fontWeight: '600' }}>
          {t('workout.active.newBest', { kinds: kinds.map((k) => t(`workout.active.best.${k}`)).join(', ') })}
        </Text>
      ) : null}
    </View>
  );
}
