import { useEffect, useId, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ExercisePicker from '../../components/ExercisePicker';
import { fromDisplay, toDisplay, type TemplateExercise } from '../../domain';
import { useExercises, useSettings } from '../../data/hooks';
import { getTemplate, saveTemplate } from '../../data/repo';
import { t } from '../../i18n';
import { errorMessage } from '../../i18n/errors';

const MIN_SETS = 1;
const MAX_SETS = 10;

/** Editable row; number fields stay strings so the user can type freely. */
interface Row {
  key: number;
  exerciseId: string;
  plannedSets: number;
  targetReps: string;
  targetWeight: string;
}

let nextKey = 0;

/** '' -> undefined; otherwise a positive number or NaN (invalid). */
const parseOptional = (v: string) => (v.trim() === '' ? undefined : Number(v) > 0 ? Number(v) : NaN);

export default function TemplateEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const formId = useId();
  const settings = useSettings();
  const unit = settings?.unit ?? 'kg';
  const allExercises = useExercises();
  const [loaded, setLoaded] = useState(!id);
  const [notFound, setNotFound] = useState(false);
  const [name, setName] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [picking, setPicking] = useState(false);
  const [status, setStatus] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Load once (not live) so background changes don't overwrite edits. Waits for settings to show weights in the user's unit.
  useEffect(() => {
    if (!id || !settings) return;
    void getTemplate(id).then((tpl) => {
      if (!tpl) return setNotFound(true);
      setName(tpl.name);
      setRows(
        tpl.exercises.map((e) => ({
          key: nextKey++,
          exerciseId: e.exerciseId,
          plannedSets: e.plannedSets,
          targetReps: e.targetReps?.toString() ?? '',
          targetWeight: e.targetWeightKg === undefined ? '' : String(toDisplay(e.targetWeightKg, settings.unit)),
        })),
      );
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!settings]);

  const nameOf = (exerciseId: string) => allExercises?.find((x) => x.id === exerciseId)?.name ?? t('editor.unknownExercise');
  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (index: number, delta: number) => {
    const to = index + delta;
    setRows((rs) => {
      const copy = [...rs];
      [copy[index], copy[to]] = [copy[to], copy[index]];
      return copy;
    });
    setStatus(t('editor.moved', { name: nameOf(rows[index].exerciseId), pos: to + 1 }));
  };

  const nameError = submitted && !name.trim() ? t('error.nameRequired') : '';
  const fieldInvalid = (v: string) => Number.isNaN(parseOptional(v));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim() || rows.some((r) => fieldInvalid(r.targetReps) || fieldInvalid(r.targetWeight))) {
      setSaveError(t('editor.fixErrors'));
      return;
    }
    const exercises: TemplateExercise[] = rows.map((r) => {
      const reps = parseOptional(r.targetReps);
      const weight = parseOptional(r.targetWeight);
      return {
        exerciseId: r.exerciseId,
        plannedSets: r.plannedSets,
        ...(reps !== undefined && { targetReps: Math.round(reps) }),
        ...(weight !== undefined && { targetWeightKg: fromDisplay(weight, unit) }),
      };
    });
    try {
      await saveTemplate({ id, name, exercises });
      navigate('/templates');
    } catch (err) {
      setSaveError(errorMessage(err));
    }
  };

  if (notFound) return <p role="alert">{t('error.notFound')}</p>;
  if (!loaded) return <p>{t('common.loading')}</p>;

  return (
    <section aria-labelledby="screen-title" className="templates">
      <h1 id="screen-title">{t(id ? 'editor.editTitle' : 'editor.newTitle')}</h1>
      <form onSubmit={save} noValidate className="editor">
        <label className="field">
          {t('editor.name')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            aria-invalid={!!nameError}
            aria-describedby={nameError ? `${formId}-name-err` : undefined}
          />
        </label>
        {nameError && (
          <p id={`${formId}-name-err`} className="field-error">
            {nameError}
          </p>
        )}

        <h2>{t('editor.exercises')}</h2>
        <p role="status" aria-live="polite" className="visually-hidden">
          {status}
        </p>
        {rows.length === 0 ? (
          <p className="muted">{t('editor.noExercises')}</p>
        ) : (
          <ol className="card-list">
            {rows.map((r, i) => {
              const exName = nameOf(r.exerciseId);
              return (
                <li key={r.key} className="card">
                  <div className="row-head">
                    <h3>
                      <span className="muted">{i + 1}.</span> {exName}
                    </h3>
                    <div className="row-tools">
                      <button type="button" aria-label={t('editor.moveUp', { name: exName })} disabled={i === 0} onClick={() => move(i, -1)}>
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={t('editor.moveDown', { name: exName })}
                        disabled={i === rows.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={t('editor.remove', { name: exName })}
                        onClick={() => {
                          setRows((rs) => rs.filter((x) => x.key !== r.key));
                          setStatus(t('editor.removed', { name: exName }));
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="stepper" role="group" aria-label={`${t('editor.sets')}: ${exName}`}>
                    <span>{t('editor.sets')}</span>
                    <button
                      type="button"
                      aria-label={t('editor.fewerSets', { name: exName })}
                      disabled={r.plannedSets <= MIN_SETS}
                      onClick={() => update(r.key, { plannedSets: r.plannedSets - 1 })}
                    >
                      −
                    </button>
                    <output aria-live="polite">{r.plannedSets}</output>
                    <button
                      type="button"
                      aria-label={t('editor.moreSets', { name: exName })}
                      disabled={r.plannedSets >= MAX_SETS}
                      onClick={() => update(r.key, { plannedSets: r.plannedSets + 1 })}
                    >
                      +
                    </button>
                  </div>
                  <div className="targets">
                    <NumberField
                      label={t('editor.targetReps')}
                      context={exName}
                      value={r.targetReps}
                      inputMode="numeric"
                      invalid={submitted && fieldInvalid(r.targetReps)}
                      onChange={(v) => update(r.key, { targetReps: v })}
                    />
                    <NumberField
                      label={t('editor.targetWeight', { unit })}
                      context={exName}
                      value={r.targetWeight}
                      inputMode="decimal"
                      invalid={submitted && fieldInvalid(r.targetWeight)}
                      onChange={(v) => update(r.key, { targetWeight: v })}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <button type="button" onClick={() => setPicking(true)}>
          + {t('editor.addExercise')}
        </button>

        {saveError && (
          <p role="alert" className="field-error">
            {saveError}
          </p>
        )}
        <div className="form-actions">
          <button type="button" onClick={() => navigate('/templates')}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="primary">
            {t('common.save')}
          </button>
        </div>
      </form>
      {picking && (
        <ExercisePicker
          multiple
          onClose={() => setPicking(false)}
          onPick={(x) => setRows((rs) => [...rs, { key: nextKey++, exerciseId: x.id, plannedSets: 3, targetReps: '', targetWeight: '' }])}
        />
      )}
    </section>
  );
}

function NumberField(props: {
  label: string;
  context: string;
  value: string;
  inputMode: 'numeric' | 'decimal';
  invalid: boolean;
  onChange(v: string): void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      <input
        id={id}
        type="text"
        inputMode={props.inputMode}
        value={props.value}
        aria-label={`${props.label}: ${props.context}`}
        aria-invalid={props.invalid}
        aria-describedby={props.invalid ? `${id}-err` : undefined}
        onChange={(e) => props.onChange(e.target.value.replace(',', '.'))}
      />
      {props.invalid && (
        <p id={`${id}-err`} className="field-error">
          {t('common.invalidNumber')}
        </p>
      )}
    </div>
  );
}
