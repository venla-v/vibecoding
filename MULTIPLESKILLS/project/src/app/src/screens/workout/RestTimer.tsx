import { useEffect, useState } from 'react';
import { t } from '../../i18n';

/** Running (endsAt timestamp) or paused (remaining ms). Derived from time, so re-renders do not drift (FR-15). */
export type RestState = { endsAt: number } | { remainingMs: number };

const remainingOf = (r: RestState) => ('endsAt' in r ? r.endsAt - Date.now() : r.remainingMs);

export default function RestTimer({ rest, onChange, onEnd }: { rest: RestState; onChange(r: RestState | null): void; onEnd(): void }) {
  const [, tick] = useState(0);
  const running = 'endsAt' in rest;
  const remaining = remainingOf(rest);

  useEffect(() => {
    if (!running) return;
    const iv = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(iv);
  }, [running]);

  useEffect(() => {
    if (running && remaining <= 0) onEnd();
  });

  const secs = Math.max(0, Math.ceil(remaining / 1000));
  const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  return (
    <div className="rest-timer" role="group" aria-label={t('workout.rest')}>
      <p role="timer" className="rest-time">
        {t('workout.restRemaining', { time })}
      </p>
      <div className="rest-actions">
        <button type="button" onClick={() => onChange(running ? { remainingMs: remaining } : { endsAt: Date.now() + remaining })}>
          {running ? t('workout.restPause') : t('workout.restResume')}
        </button>
        <button
          type="button"
          aria-label={t('workout.restAddLabel')}
          onClick={() => onChange(running ? { endsAt: rest.endsAt + 15000 } : { remainingMs: remaining + 15000 })}
        >
          {t('workout.restAdd')}
        </button>
        <button type="button" onClick={() => onChange(null)}>
          {t('workout.restSkip')}
        </button>
      </div>
    </div>
  );
}
