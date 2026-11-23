import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useSession, useSettings } from '../../data/hooks';
import { deleteSession, updateSession } from '../../data/repo';
import { durationMinutes, fromDisplay, toDisplay, type Unit, type WorkoutSession } from '../../domain';
import { t } from '../../i18n';
import { errorMessage } from '../../i18n/errors';
import { formatDate, formatTime, fromLocalInput, setLine, toLocalInput, useNames } from './historyUtils';

// Edit form state keeps numbers as typed strings; origKg lets an untouched weight keep its exact kg value.
interface DraftSet { id: string; reps: string; weight: string; completed: boolean; origKg?: number }
interface Draft {
  start: string;
  end: string;
  note: string;
  exercises: { id: string; exerciseId: string; note: string; sets: DraftSet[] }[];
}

const toDraft = (s: WorkoutSession, unit: Unit): Draft => ({
  start: toLocalInput(s.startedAt),
  end: toLocalInput(s.endedAt ?? s.startedAt),
  note: s.note ?? '',
  exercises: s.exercises.map((e) => ({
    id: e.id,
    exerciseId: e.exerciseId,
    note: e.note ?? '',
    sets: e.sets.map((x) => ({ id: x.id, reps: String(x.reps), weight: String(toDisplay(x.weightKg, unit)), completed: x.completed, origKg: x.weightKg })),
  })),
});

const validNum = (v: string) => v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0;
const validReps = (v: string) => validNum(v) && Number.isInteger(Number(v));

export default function SessionDetail() {
  const { id } = useParams();
  const session = useSession(id);
  const settings = useSettings();
  const names = useNames();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>();
  const [submitted, setSubmitted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [status, setStatus] = useState('');

  if (!settings || !names) return <p>{t('common.loading')}</p>;
  if (!session)
    return (
      <section className="history">
        <p>{t('history.notFound')}</p>
        <Link to="/history" className="btn">
          {t('history.back')}
        </Link>
      </section>
    );

  const unit = settings.unit;
  const exName = (exerciseId: string) => names.exercise.get(exerciseId) ?? t('editor.unknownExercise');
  const title = (session.templateId && names.template.get(session.templateId)) || t('history.workout');

  const patch = (fn: (d: Draft) => void) =>
    setDraft((d) => {
      const copy: Draft = structuredClone(d!);
      fn(copy);
      return copy;
    });

  // datetime-local values (YYYY-MM-DDTHH:mm) sort as strings; empty while the user is typing.
  const endInvalid = !!draft && !!draft.start && !!draft.end && draft.end < draft.start;

  const save = async () => {
    setSubmitted(true);
    const d = draft!;
    const bad = endInvalid || !d.start || !d.end || d.exercises.some((e) => e.sets.some((x) => !validReps(x.reps) || !validNum(x.weight)));
    if (bad) return setStatus(t('editor.fixErrors'));
    const updated: WorkoutSession = {
      ...session,
      startedAt: fromLocalInput(d.start),
      endedAt: fromLocalInput(d.end),
      note: d.note.trim() || undefined,
      exercises: d.exercises.map((e) => ({
        id: e.id,
        exerciseId: e.exerciseId,
        note: e.note.trim() || undefined,
        sets: e.sets.map((x) => ({
          id: x.id,
          reps: Number(x.reps),
          weightKg: x.origKg !== undefined && x.weight === String(toDisplay(x.origKg, unit)) ? x.origKg : fromDisplay(Number(x.weight), unit),
          completed: x.completed,
        })),
      })),
    };
    try {
      await updateSession(updated);
      setDraft(undefined);
      setSubmitted(false);
      setStatus(t('history.saved'));
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  return (
    <section aria-labelledby="screen-title" className="history">
      <Link to="/history" className="btn back">
        ← {t('history.back')}
      </Link>
      <h1 id="screen-title">
        {title} · {formatDate(session.startedAt)}
      </h1>
      <p role="status" aria-live="polite" className="status">
        {status}
      </p>

      {!draft ? (
        <>
          <dl className="facts">
            <dt>{t('history.start')}</dt>
            <dd>{formatTime(session.startedAt)}</dd>
            <dt>{t('history.end')}</dt>
            <dd>{session.endedAt ? formatTime(session.endedAt) : '–'}</dd>
            <dt>{t('history.duration')}</dt>
            <dd>{t('history.minutes', { count: durationMinutes(session) ?? 0 })}</dd>
          </dl>
          {session.note && <p className="note">{session.note}</p>}
          <ul className="card-list">
            {session.exercises.map((e) => (
              <li key={e.id} className="card">
                <h2>
                  <Link to={`/history/exercise/${e.exerciseId}`}>{exName(e.exerciseId)}</Link>
                </h2>
                {e.note && <p className="note">{e.note}</p>}
                {e.sets.length === 0 ? (
                  <p className="muted">{t('history.noSets')}</p>
                ) : (
                  <ol className="sets">
                    {e.sets.map((x) => (
                      <li key={x.id} className={x.completed ? '' : 'muted'}>
                        <span aria-hidden="true">{x.completed ? '✓ ' : '○ '}</span>
                        {setLine(x, unit)} <span className="visually-hidden">({x.completed ? t('history.done') : t('history.notDone')})</span>
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ul>
          <div className="card-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                setStatus('');
                setDraft(toDraft(session, unit));
              }}
            >
              {t('history.edit')}
            </button>
            <button type="button" className="danger" onClick={() => setConfirmDelete(true)}>
              {t('history.deleteWorkout')}
            </button>
          </div>
        </>
      ) : (
        <form
          className="editor"
          onSubmit={(ev) => {
            ev.preventDefault();
            void save();
          }}
        >
          <div className="targets">
            <label className="field">
              {t('history.start')}
              <input type="datetime-local" value={draft.start} required onChange={(ev) => patch((d) => void (d.start = ev.target.value))} />
            </label>
            <label className="field">
              {t('history.end')}
              <input
                type="datetime-local"
                value={draft.end}
                required
                aria-invalid={submitted && endInvalid}
                aria-describedby={submitted && endInvalid ? 'end-error' : undefined}
                onChange={(ev) => patch((d) => void (d.end = ev.target.value))}
              />
            </label>
          </div>
          {submitted && endInvalid && (
            <p id="end-error" className="error">
              {t('history.endBeforeStart')}
            </p>
          )}
          <label className="field">
            {t('history.note')}
            <textarea value={draft.note} onChange={(ev) => patch((d) => void (d.note = ev.target.value))} />
          </label>
          {draft.exercises.map((e, ei) => {
            const name = exName(e.exerciseId);
            return (
              <fieldset key={e.id} className="card">
                <legend>{name}</legend>
                {e.sets.map((x, si) => {
                  const n = si + 1;
                  const repsBad = submitted && !validReps(x.reps);
                  const weightBad = submitted && !validNum(x.weight);
                  return (
                    <div key={x.id} className="set-edit">
                      <span className="set-no">{t('history.set', { n })}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        aria-label={t('history.reps', { n, name })}
                        aria-invalid={repsBad}
                        value={x.reps}
                        onChange={(ev) => patch((d) => void (d.exercises[ei].sets[si].reps = ev.target.value))}
                      />
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        aria-label={t('history.weight', { n, name, unit })}
                        aria-invalid={weightBad}
                        value={x.weight}
                        onChange={(ev) => patch((d) => void (d.exercises[ei].sets[si].weight = ev.target.value))}
                      />
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={x.completed}
                          aria-label={t('history.completed', { n, name })}
                          onChange={(ev) => patch((d) => void (d.exercises[ei].sets[si].completed = ev.target.checked))}
                        />
                        <span aria-hidden="true">✓</span>
                      </label>
                      <button
                        type="button"
                        aria-label={t('history.deleteSet', { n, name })}
                        onClick={() => patch((d) => void d.exercises[ei].sets.splice(si, 1))}
                      >
                        ✕
                      </button>
                      {(repsBad || weightBad) && <p className="error set-error">{t('history.invalidNumber')}</p>}
                    </div>
                  );
                })}
                <button
                  type="button"
                  aria-label={t('history.addSet', { name })}
                  onClick={() =>
                    patch((d) => {
                      const last = d.exercises[ei].sets.at(-1);
                      d.exercises[ei].sets.push({ id: crypto.randomUUID(), reps: last?.reps ?? '0', weight: last?.weight ?? '0', completed: true });
                    })
                  }
                >
                  + {t('history.addSetShort')}
                </button>
                <label className="field">
                  {t('history.exerciseNote', { name })}
                  <textarea value={e.note} onChange={(ev) => patch((d) => void (d.exercises[ei].note = ev.target.value))} />
                </label>
              </fieldset>
            );
          })}
          <div className="form-actions">
            <button
              type="button"
              onClick={() => {
                setDraft(undefined);
                setSubmitted(false);
                setStatus('');
              }}
            >
              {t('common.cancel')}
            </button>
            <button type="submit" className="primary">
              {t('common.save')}
            </button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={t('history.deleteTitle')}
        message={t('history.deleteMessage', { date: formatDate(session.startedAt) })}
        confirmLabel={t('common.delete')}
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          try {
            await deleteSession(session.id);
            navigate('/history');
          } catch (e) {
            setStatus(errorMessage(e));
          }
        }}
      />
    </section>
  );
}
