import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinishedSessions, useSettings } from '../../data/hooks';
import { completedSets, durationMinutes, formatWeight, type WorkoutSession } from '../../domain';
import { plural, t } from '../../i18n';
import { formatDate, formatMonth, monthKey, useNames, volumeKg } from './historyUtils';

const PAGE = 50;

export default function HistoryList() {
  const sessions = useFinishedSessions();
  const settings = useSettings();
  const names = useNames();
  const [shown, setShown] = useState(PAGE);

  if (!sessions || !settings || !names) return <p>{t('common.loading')}</p>;

  // Group the visible page by month; sessions are already newest first.
  const groups: { key: string; label: string; items: WorkoutSession[] }[] = [];
  for (const s of sessions.slice(0, shown)) {
    const key = monthKey(s.startedAt);
    if (groups.at(-1)?.key !== key) groups.push({ key, label: formatMonth(s.startedAt), items: [] });
    groups.at(-1)!.items.push(s);
  }

  return (
    <section aria-labelledby="screen-title" className="history">
      <h1 id="screen-title">{t('nav.history')}</h1>
      {sessions.length === 0 ? (
        <p>{t('history.empty')}</p>
      ) : (
        <>
          {groups.map((g) => (
            <section key={g.key} aria-label={g.label}>
              <h2 className="month">{g.label}</h2>
              <ul className="card-list">
                {g.items.map((s) => (
                  <li key={s.id}>
                    <Link to={`/history/${s.id}`} className="card history-row">
                      <strong>{formatDate(s.startedAt)}</strong>
                      <span>{(s.templateId && names.template.get(s.templateId)) || t('history.workout')}</span>
                      <span className="muted">
                        {t('history.summary', {
                          duration: durationMinutes(s) ?? 0,
                          exercises: plural(s.exercises.length, 'count.exercises'),
                          sets: plural(completedSets(s).length, 'count.sets'),
                          volume: formatWeight(volumeKg(s), settings.unit),
                        })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {shown < sessions.length && (
            <button type="button" className="show-more" onClick={() => setShown((n) => n + PAGE)}>
              {t('history.showMore')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
