import { useState, type FormEvent } from 'react';
import { completedSets, durationMinutes, type WorkoutSession } from '../../domain';
import { useActiveSession, useSettings, useTemplates } from '../../data/hooks';
import { saveSessionAsTemplate, startSession } from '../../data/repo';
import { plural, t } from '../../i18n';
import { errorMessage } from '../../i18n/errors';
import ActiveWorkout from './ActiveWorkout';
import './workout.css';

export default function WorkoutScreen() {
  const active = useActiveSession();
  const settings = useSettings();
  const [summary, setSummary] = useState<WorkoutSession>();
  const [status, setStatus] = useState('');

  if (summary) return <Summary session={summary} onDone={() => setSummary(undefined)} />;
  if (active && settings)
    return (
      <ActiveWorkout
        key={active.id}
        initial={active}
        settings={settings}
        onFinished={setSummary}
        onDiscarded={() => setStatus(t('workout.discarded'))}
      />
    );
  return <StartView loading={active === undefined} status={status} setStatus={setStatus} />;
}

function StartView({ loading, status, setStatus }: { loading: boolean; status: string; setStatus(s: string): void }) {
  const templates = useTemplates();
  const start = async (templateId?: string) => {
    try {
      await startSession(templateId); // the live active-session query then shows the workout (FR-7)
      setStatus('');
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };
  return (
    <section aria-labelledby="screen-title" className="workout">
      <h1 id="screen-title">{t('nav.workout')}</h1>
      <p role="status" aria-live="polite" className="status">
        {status}
      </p>
      {loading ? (
        <p>{t('common.loading')}</p>
      ) : (
        <>
          <button type="button" className="primary start-empty" onClick={() => start()}>
            ▶ {t('workout.startEmpty')}
          </button>
          <h2>{t('workout.fromTemplate')}</h2>
          {templates?.length === 0 && <p className="muted">{t('workout.noTemplates')}</p>}
          <ul className="template-starts">
            {templates?.map((tpl) => (
              <li key={tpl.id}>
                <button type="button" aria-label={t('templates.startLabel', { name: tpl.name })} onClick={() => start(tpl.id)}>
                  <span>{tpl.name}</span>
                  <small className="muted">
                    {plural(tpl.exercises.length, 'count.exercises')}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Summary({ session, onDone }: { session: WorkoutSession; onDone(): void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const total = session.exercises.reduce((n, e) => n + e.sets.length, 0);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const tpl = await saveSessionAsTemplate(session.id, name.trim());
      setSaved(t('workout.templateSaved', { name: tpl.name }));
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <section aria-labelledby="screen-title" className="workout">
      <h1 id="screen-title">{t('workout.summaryTitle')}</h1>
      <ul className="summary">
        <li>{t('workout.summaryDuration', { min: durationMinutes(session) ?? 0 })}</li>
        <li>{t('workout.summaryExercises', { count: session.exercises.length })}</li>
        <li>{t('workout.summarySets', { done: completedSets(session).length, total })}</li>
      </ul>
      {/* FR-14: only for workouts started empty. */}
      {!session.templateId && session.exercises.length > 0 && (
        <form onSubmit={save} className="save-template" noValidate>
          <h2>{t('workout.saveAsTemplate')}</h2>
          <label>
            {t('workout.templateName')}
            <input value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!error} disabled={!!saved} />
          </label>
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <p role="status" className="status">
            {saved}
          </p>
          {!saved && (
            <button type="submit">{t('workout.saveAsTemplate')}</button>
          )}
        </form>
      )}
      <button type="button" className="primary" onClick={onDone}>
        {t('workout.done')}
      </button>
    </section>
  );
}
