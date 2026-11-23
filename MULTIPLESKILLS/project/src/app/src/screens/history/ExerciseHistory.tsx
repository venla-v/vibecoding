import { Link, useParams } from 'react-router-dom';
import { useFinishedSessions, useSettings } from '../../data/hooks';
import { estimate1RM, formatWeight, personalBests } from '../../domain';
import { t } from '../../i18n';
import { bestSet, formatDate, setLine, useNames } from './historyUtils';

/** FR-22: every finished workout containing one exercise, newest first, with personal bests. */
export default function ExerciseHistory() {
  const { exerciseId = '' } = useParams();
  const sessions = useFinishedSessions();
  const settings = useSettings();
  const names = useNames();

  if (!sessions || !settings || !names) return <p>{t('common.loading')}</p>;
  const unit = settings.unit;
  const name = names.exercise.get(exerciseId) ?? t('editor.unknownExercise');
  const entries = sessions.flatMap((s) => s.exercises.filter((e) => e.exerciseId === exerciseId).map((e) => ({ s, e })));
  const bests = personalBests(exerciseId, sessions);

  return (
    <section aria-labelledby="screen-title" className="history">
      <Link to="/history" className="btn back">
        ← {t('history.back')}
      </Link>
      <h1 id="screen-title">{t('history.exerciseHistoryOf', { name })}</h1>
      {bests && (
        <section aria-labelledby="bests-title" className="card">
          <h2 id="bests-title">{t('history.bests')}</h2>
          <dl className="facts">
            <dt>{t('history.maxWeight')}</dt>
            <dd>{formatWeight(bests.maxWeightKg, unit)}</dd>
            <dt>{t('history.maxReps')}</dt>
            <dd>{bests.maxReps}</dd>
            <dt>{t('history.maxE1RM')}</dt>
            <dd>{formatWeight(bests.maxE1RM, unit)}</dd>
          </dl>
        </section>
      )}
      {entries.length === 0 ? (
        <p>{t('history.exerciseEmpty')}</p>
      ) : (
        <ul className="card-list">
          {entries.map(({ s, e }) => {
            const best = bestSet(e.sets);
            return (
              <li key={e.id} className="card">
                <h2>
                  <Link to={`/history/${s.id}`}>{formatDate(s.startedAt)}</Link>
                </h2>
                <ol className="sets">
                  {e.sets.map((x) => (
                    <li key={x.id} className={x.completed ? '' : 'muted'}>
                      {setLine(x, unit)} {x.completed ? '' : `(${t('history.notDone')})`}
                    </li>
                  ))}
                </ol>
                {best && (
                  <p className="muted">
                    {t('history.bestSet', { set: setLine(best, unit) })} ·{' '}
                    {t('history.e1rm', { value: formatWeight(estimate1RM(best.weightKg, best.reps), unit) })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
