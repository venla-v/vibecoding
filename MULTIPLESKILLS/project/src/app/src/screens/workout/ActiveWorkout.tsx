import { useEffect, useId, useRef, useState } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog';
import ExercisePicker from '../../components/ExercisePicker';
import {
  formatWeight,
  fromDisplay,
  isNewBest,
  lastPerformance,
  personalBests,
  prefillSets,
  toDisplay,
  type Exercise,
  type SessionExercise,
  type SetEntry,
  type Settings,
  type Unit,
  type WorkoutSession,
} from '../../domain';
import { useFinishedSessions, useNames } from '../../data/hooks';
import { discardSession, finishSession, saveActiveSession } from '../../data/repo';
import { t } from '../../i18n';
import { errorMessage } from '../../i18n/errors';
import RestTimer, { type RestState } from './RestTimer';

const uuid = () => crypto.randomUUID();

interface Props {
  initial: WorkoutSession;
  settings: Settings;
  onFinished(s: WorkoutSession): void;
  onDiscarded(): void;
}

export default function ActiveWorkout({ initial, settings, onFinished, onDiscarded }: Props) {
  const [session, setSession] = useState(initial);
  const current = useRef(initial);
  const [status, setStatus] = useState('');
  const [picking, setPicking] = useState(false);
  const [confirm, setConfirm] = useState<'finish' | 'discard' | null>(null);
  const [toRemove, setToRemove] = useState<SessionExercise>();
  const [rest, setRest] = useState<RestState | null>(null);
  const history = useFinishedSessions() ?? [];
  const names = useNames(); // includes deleted custom exercises, so old entries keep their name
  const unit = settings.unit;
  const nameOf = (id: string) => names?.exercise.get(id) ?? t('workout.unknownExercise');

  /** Every change is persisted immediately (FR-13, NFR-13). */
  const update = (fn: (s: WorkoutSession) => WorkoutSession) => {
    const next = fn(current.current);
    current.current = next;
    setSession(next);
    saveActiveSession(next).catch((e) => setStatus(errorMessage(e)));
  };
  const updateExercise = (id: string, fn: (e: SessionExercise) => SessionExercise) =>
    update((s) => ({ ...s, exercises: s.exercises.map((e) => (e.id === id ? fn(e) : e)) }));

  const addExercise = (x: Exercise) =>
    update((s) => ({ ...s, exercises: [...s.exercises, { id: uuid(), exerciseId: x.id, sets: prefillSets(x.id, history, uuid) }] }));

  const move = (index: number, delta: number) =>
    update((s) => {
      const list = [...s.exercises];
      [list[index], list[index + delta]] = [list[index + delta], list[index]];
      return { ...s, exercises: list };
    });

  const toggleDone = (ex: SessionExercise, set: SetEntry) => {
    const completed = !set.completed;
    updateExercise(ex.id, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === set.id ? { ...x, completed } : x)) }));
    if (!completed) return;
    const kinds = bestKinds(set, ex.exerciseId);
    setStatus(kinds ? t('workout.bestAnnounce', { name: nameOf(ex.exerciseId), kinds }) : '');
    if (typeof settings.restTimerSeconds === 'number' && settings.restTimerSeconds > 0) {
      setRest({ endsAt: Date.now() + settings.restTimerSeconds * 1000 });
    }
  };

  /** "weight, reps" when the set beats the best from earlier workouts (FR-20), else ''. */
  const bestKinds = (set: Pick<SetEntry, 'reps' | 'weightKg'>, exerciseId: string) => {
    const b = isNewBest(set, personalBests(exerciseId, history, session.id));
    return (['weight', 'reps', 'e1rm'] as const)
      .filter((k) => b[k])
      .map((k) => t(`workout.best.${k}`))
      .join(', ');
  };

  const finish = async () => {
    setConfirm(null);
    try {
      onFinished(await finishSession(session.id));
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  const discard = async () => {
    setConfirm(null);
    try {
      await discardSession(session.id);
      onDiscarded();
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  return (
    <section aria-labelledby="screen-title" className="workout">
      <div className="workout-header">
        <h1 id="screen-title">{t('nav.workout')}</h1>
        <Elapsed startedAt={session.startedAt} />
        <div className="workout-header-actions">
          <button type="button" onClick={() => setConfirm('discard')}>
            {t('workout.discard')}
          </button>
          <button type="button" className="primary" onClick={() => setConfirm('finish')}>
            {t('workout.finish')}
          </button>
        </div>
      </div>
      <p role="status" aria-live="polite" className="status">
        {status}
      </p>
      {rest && (
        <RestTimer
          rest={rest}
          onChange={setRest}
          onEnd={() => {
            setRest(null);
            setStatus(t('workout.restOver'));
            navigator.vibrate?.([200, 100, 200]);
          }}
        />
      )}

      <NoteField label={t('workout.workoutNote')} value={session.note} onChange={(note) => update((s) => ({ ...s, note }))} />

      {session.exercises.length === 0 && <p>{t('workout.noExercises')}</p>}
      {session.exercises.map((ex, i) => {
        const name = nameOf(ex.exerciseId);
        const last = lastPerformance(ex.exerciseId, history, session.id);
        return (
          <section key={ex.id} className="exercise-card" aria-labelledby={`ex-${ex.id}`}>
            <div className="exercise-head">
              <h2 id={`ex-${ex.id}`}>{name}</h2>
              <div className="exercise-tools">
                <button type="button" aria-label={t('workout.moveUp', { name })} disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={t('workout.moveDown', { name })}
                  disabled={i === session.exercises.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button type="button" aria-label={t('workout.remove', { name })} onClick={() => setToRemove(ex)}>
                  ✕
                </button>
              </div>
            </div>
            <p className="muted last-time">
              {last ? t('workout.lastTime', { sets: formatSets(last.sets, unit) }) : t('workout.firstTime')}
            </p>
            <ol className="set-list">
              {ex.sets.map((set, n) => (
                <SetRow
                  key={set.id}
                  n={n + 1}
                  set={set}
                  unit={unit}
                  best={set.completed ? bestKinds(set, ex.exerciseId) : ''}
                  onChange={(patch) => updateExercise(ex.id, (e) => ({ ...e, sets: e.sets.map((x) => (x.id === set.id ? { ...x, ...patch } : x)) }))}
                  onToggle={() => toggleDone(ex, set)}
                  onDelete={() => updateExercise(ex.id, (e) => ({ ...e, sets: e.sets.filter((x) => x.id !== set.id) }))}
                />
              ))}
            </ol>
            <button
              type="button"
              className="add-set"
              aria-label={t('workout.addSetTo', { name })}
              onClick={() =>
                updateExercise(ex.id, (e) => {
                  const prev = e.sets[e.sets.length - 1];
                  return { ...e, sets: [...e.sets, { id: uuid(), reps: prev?.reps ?? 0, weightKg: prev?.weightKg ?? 0, completed: false }] };
                })
              }
            >
              + {t('workout.addSet')}
            </button>
            <NoteField label={t('workout.exerciseNote', { name })} value={ex.note} onChange={(note) => updateExercise(ex.id, (e) => ({ ...e, note }))} />
          </section>
        );
      })}

      <button type="button" className="primary add-exercise" onClick={() => setPicking(true)}>
        + {t('workout.addExercise')}
      </button>

      {picking && <ExercisePicker onPick={addExercise} onClose={() => setPicking(false)} />}
      <ConfirmDialog
        open={!!toRemove}
        title={t('workout.removeTitle')}
        message={t('workout.removeMessage', { name: toRemove ? nameOf(toRemove.exerciseId) : '' })}
        confirmLabel={t('workout.removeConfirm')}
        destructive
        onCancel={() => setToRemove(undefined)}
        onConfirm={() => {
          const id = toRemove!.id;
          setToRemove(undefined);
          update((s) => ({ ...s, exercises: s.exercises.filter((e) => e.id !== id) }));
        }}
      />
      <ConfirmDialog
        open={confirm === 'finish'}
        title={t('workout.finishTitle')}
        message={t('workout.finishMessage')}
        confirmLabel={t('workout.finish')}
        onCancel={() => setConfirm(null)}
        onConfirm={finish}
      />
      <ConfirmDialog
        open={confirm === 'discard'}
        title={t('workout.discardTitle')}
        message={t('workout.discardMessage')}
        confirmLabel={t('workout.discard')}
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={discard}
      />
    </section>
  );
}

/** "3 × 8 @ 80 kg, 6 @ 85 kg": consecutive identical sets are grouped. */
export function formatSets(sets: SetEntry[], unit: Unit): string {
  const groups: { n: number; reps: number; kg: number }[] = [];
  for (const s of sets) {
    const g = groups[groups.length - 1];
    if (g && g.reps === s.reps && g.kg === s.weightKg) g.n++;
    else groups.push({ n: 1, reps: s.reps, kg: s.weightKg });
  }
  return groups.map((g) => `${g.n > 1 ? `${g.n} × ` : ''}${g.reps} @ ${formatWeight(g.kg, unit)}`).join(', ');
}

function Elapsed({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, []);
  const total = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const h = Math.floor(total / 3600);
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return (
    <p className="elapsed" aria-label={t('workout.elapsed')}>
      <span aria-hidden="true">⏱ </span>
      <time>{h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`}</time>
    </p>
  );
}

function SetRow(props: {
  n: number;
  set: SetEntry;
  unit: Unit;
  best: string;
  onChange(patch: Partial<SetEntry>): void;
  onToggle(): void;
  onDelete(): void;
}) {
  const { n, set, unit } = props;
  const step = unit === 'lb' ? 5 : 2.5;
  const shown = toDisplay(set.weightKg, unit);
  const setWeight = (v: number) => props.onChange({ weightKg: fromDisplay(Math.max(0, v), unit) });
  return (
    <li className={`set-row${set.completed ? ' completed' : ''}`}>
      <div className="set-head">
        <span className="set-no">
          {t('workout.set')} {n}
        </span>
        <button type="button" className="set-delete" aria-label={t('workout.deleteSet', { n })} onClick={props.onDelete}>
          🗑
        </button>
        <button type="button" className="set-done" aria-pressed={set.completed} aria-label={t('workout.setDone', { n })} onClick={props.onToggle}>
          {set.completed ? '✓' : '○'}
        </button>
      </div>
      <div className="set-fields">
        <div className="step-field">
          <span className="step-label" aria-hidden="true">
            {t('workout.weight', { unit })}
          </span>
          <button type="button" aria-label={t('workout.weightDown', { n, step, unit })} onClick={() => setWeight(shown - step)}>
            −
          </button>
          <NumberInput label={t('workout.setWeight', { n, unit })} value={shown} decimal onChange={setWeight} />
          <button type="button" aria-label={t('workout.weightUp', { n, step, unit })} onClick={() => setWeight(shown + step)}>
            +
          </button>
        </div>
        <div className="step-field">
          <span className="step-label" aria-hidden="true">
            {t('workout.reps')}
          </span>
          <button type="button" aria-label={t('workout.repsDown', { n })} onClick={() => props.onChange({ reps: Math.max(0, set.reps - 1) })}>
            −
          </button>
          <NumberInput label={t('workout.setReps', { n })} value={set.reps} onChange={(reps) => props.onChange({ reps })} />
          <button type="button" aria-label={t('workout.repsUp', { n })} onClick={() => props.onChange({ reps: set.reps + 1 })}>
            +
          </button>
        </div>
      </div>
      {props.best && (
        <p className="best-badge">
          <span aria-hidden="true">🏆 </span>
          {t('workout.newBest', { kinds: props.best })}
        </p>
      )}
    </li>
  );
}

/** Keeps the typed text (e.g. "82.") while only committing valid numbers ≥ 0. */
function NumberInput(props: { label: string; value: number; decimal?: boolean; onChange(v: number): void }) {
  const [draft, setDraft] = useState(String(props.value));
  const parse = (s: string) => Number(s.replace(',', '.'));
  useEffect(() => {
    if (parse(draft) !== props.value) setDraft(String(props.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value]);
  return (
    <input
      aria-label={props.label}
      inputMode={props.decimal ? 'decimal' : 'numeric'}
      value={draft}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        const v = parse(text);
        if (text.trim() !== '' && Number.isFinite(v) && v >= 0 && (props.decimal || Number.isInteger(v))) props.onChange(v);
      }}
    />
  );
}

function NoteField(props: { label: string; value?: string; onChange(v: string): void }) {
  const id = useId();
  return (
    <details className="note-field">
      <summary>
        <span aria-hidden="true">📝 </span>
        {props.label}
        {props.value ? ': ' + props.value : ''}
      </summary>
      <label htmlFor={id} className="visually-hidden">
        {props.label}
      </label>
      <textarea id={id} rows={2} maxLength={500} value={props.value ?? ''} onChange={(e) => props.onChange(e.target.value)} />
    </details>
  );
}
