import { useMemo, useState } from 'react';
import BarChart from '../../components/charts/BarChart';
import LineChart from '../../components/charts/LineChart';
import { useExercises, useFinishedSessions, useSettings } from '../../data/hooks';
import { durationSeries, parseDayKey, volumeSeries, volumeTotals, workoutCounts, type Range } from '../../domain';
import { plural, t, type MessageKey } from '../../i18n';
import { fmtDay } from './format';
import BodyweightSection from './BodyweightSection';
import ProgressSection from './ProgressSection';
import './stats.css';

const RANGES: Range[] = ['week', 'month', '6months', 'year', 'all'];

/** Bucket keys are YYYY-MM-DD (day / week Monday) or YYYY-MM (month). */
function bucketLabel(bucket: string, range: Range): string {
  const d = parseDayKey(bucket.length === 7 ? `${bucket}-01` : bucket);
  if (range === 'week') return d.toLocaleDateString(undefined, { weekday: 'short' });
  if (range === 'month') return fmtDay(d.getTime());
  return d.toLocaleDateString(undefined, range === 'all' ? { month: 'short', year: '2-digit' } : { month: 'short' });
}

export default function StatsScreen() {
  const [range, setRange] = useState<Range>('month');
  const [volumeExercise, setVolumeExercise] = useState('');
  const sessions = useFinishedSessions();
  const exercises = useExercises();
  const settings = useSettings();
  const unit = settings?.unit ?? 'kg';
  // "now" is refreshed whenever the data changes.
  const now = useMemo(() => new Date(), [sessions]);

  const names = useMemo(() => new Map((exercises ?? []).map((e) => [e.id, e.name])), [exercises]);
  /** Exercises that have at least one completed set, by name. */
  const withHistory = useMemo(() => {
    const ids = new Set<string>();
    for (const s of sessions ?? []) for (const e of s.exercises) if (e.sets.some((x) => x.completed)) ids.add(e.exerciseId);
    return [...ids]
      .map((id) => ({ id, name: names.get(id) ?? id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [sessions, names]);

  const overview = useMemo(() => {
    if (!sessions) return undefined;
    const counts = workoutCounts(sessions, range, now);
    const filter = volumeExercise || undefined;
    return {
      counts: counts.map((c) => ({ label: bucketLabel(c.bucket, range), value: c.count })),
      total: counts.reduce((a, c) => a + c.count, 0),
      duration: durationSeries(sessions, range, now).map((d) => ({ x: parseDayKey(d.date).getTime(), y: d.minutes })),
      volume: volumeSeries(sessions, range, now, filter),
      totals: volumeTotals(sessions, range, now, filter),
    };
  }, [sessions, range, now, volumeExercise]);

  return (
    <section aria-labelledby="screen-title" className="stats">
      <h1 id="screen-title">{t('nav.stats')}</h1>

      <div role="group" aria-label={t('stats.range')} className="segmented">
        {RANGES.map((r) => (
          <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>
            {t(`stats.range.${r}` as MessageKey)}
          </button>
        ))}
      </div>

      {!sessions || !overview ? (
        <p>{t('common.loading')}</p>
      ) : sessions.length === 0 ? (
        <p className="stats-empty">{t('stats.empty')}</p>
      ) : (
        <>
          <section aria-labelledby="stats-overview">
            <h2 id="stats-overview">{t('stats.overview')}</h2>
            <p className="stats-total">
              {t('stats.workoutTotal', { workouts: plural(overview.total, 'count.workouts') })}
            </p>
            <BarChart title={t('stats.workoutsChart')} name={t('stats.workouts')} bars={overview.counts} />
            <LineChart
              title={t('stats.durationChart')}
              series={[{ name: t('stats.minutes'), points: overview.duration }]}
              formatX={fmtDay}
              formatY={String}
            />
            <label className="field">
              {t('stats.volumeExercise')}
              <select value={volumeExercise} onChange={(e) => setVolumeExercise(e.target.value)}>
                <option value="">{t('stats.allExercises')}</option>
                {withHistory.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <p>{t('stats.volumeTotals', { sets: plural(overview.totals.sets, 'count.sets'), reps: plural(overview.totals.reps, 'count.reps') })}</p>
            <LineChart
              title={t('stats.volumeChart')}
              series={[
                { name: t('stats.sets'), points: overview.volume.map((v) => ({ x: parseDayKey(v.date).getTime(), y: v.sets })) },
                { name: t('stats.reps'), points: overview.volume.map((v) => ({ x: parseDayKey(v.date).getTime(), y: v.reps })) },
              ]}
              formatX={fmtDay}
              formatY={String}
            />
          </section>

          <ProgressSection exercises={withHistory} sessions={sessions} range={range} now={now} unit={unit} />
        </>
      )}

      <BodyweightSection range={range} unit={unit} />
    </section>
  );
}
