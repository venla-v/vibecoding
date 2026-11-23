import { useMemo, useState } from 'react';
import LineChart, { type Series } from '../../components/charts/LineChart';
import { exerciseProgress, parseDayKey, predictExercise, toDisplay, type PredictionResult, type Range, type Unit, type WorkoutSession } from '../../domain';
import { t } from '../../i18n';
import { fmtDay } from './format';

interface Props {
  exercises: { id: string; name: string }[];
  sessions: WorkoutSession[];
  range: Range;
  now: Date;
  unit: Unit;
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** FR-27 progress chart and FR-28/29 prediction. The UI only reads PredictionResult (TR-8). */
export default function ProgressSection({ exercises, sessions, range, now, unit }: Props) {
  const [picked, setPicked] = useState('');
  const exercise = exercises.find((e) => e.id === picked) ?? exercises[0];
  const id = exercise?.id;
  const show = (kg: number) => toDisplay(kg, unit);

  const data = useMemo(() => {
    if (!id) return undefined;
    const progress = exerciseProgress(id, sessions, range, now);
    const allTime = exerciseProgress(id, sessions, 'all', now);
    return { progress, last: allTime[allTime.length - 1], prediction: predictExercise(id, sessions, now) };
  }, [id, sessions, range, now]);

  if (!exercise || !data) return null;
  const { progress, last, prediction } = data;
  const history = (key: 'topSetKg' | 'e1rmKg') => progress.map((p) => ({ x: parseDayKey(p.date).getTime(), y: show(p[key]) }));
  const projection = (r: PredictionResult & { ok: true }, lastKg: number) => [
    // Start the dashed line at the latest real result so it reads as a continuation.
    { x: parseDayKey(last.date).getTime(), y: show(lastKg) },
    ...r.points.map((p) => ({ x: parseDayKey(p.date).getTime(), y: show(p.value) })),
  ];
  const { topSet, e1rm } = prediction;
  const formatY = (v: number) => String(+v.toFixed(1));

  const progressSeries: Series[] = [
    { name: t('stats.e1rm'), points: history('e1rmKg'), style: 0 },
    { name: t('stats.topSet'), points: history('topSetKg'), style: 1 },
  ];

  return (
    <section aria-labelledby="stats-progress">
      <h2 id="stats-progress">{t('stats.progress')}</h2>
      <label className="field">
        {t('stats.progressExercise')}
        <select value={exercise.id} onChange={(e) => setPicked(e.target.value)}>
          {exercises.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </select>
      </label>
      <LineChart title={t('stats.progressChart', { name: exercise.name, unit })} series={progressSeries} formatX={fmtDay} formatY={formatY} />

      <section aria-labelledby="stats-prediction" className="stats-prediction">
        <h3 id="stats-prediction">{t('stats.prediction', { name: exercise.name })}</h3>
        {!e1rm.ok ? (
          <p>{t('stats.predictionNeeded', e1rm.needed)}</p>
        ) : !topSet.ok ? (
          <p>{t('stats.predictionNeeded', topSet.needed)}</p>
        ) : (
          <>
            <p>
              <strong className="badge">{t('stats.estimate')}</strong> {t('stats.predictionDisclaimer')}
            </p>
            <p>
              {t('stats.predictionTrend', {
                change: signed(show(e1rm.slopePerWeek)),
                topChange: signed(show(topSet.slopePerWeek)),
                unit,
              })}
            </p>
            <LineChart
              title={t('stats.predictionChart', { name: exercise.name, unit })}
              series={[
                ...progressSeries,
                { name: t('stats.e1rmProjection'), points: projection(e1rm, last.e1rmKg), style: 0, projection: true },
                { name: t('stats.topSetProjection'), points: projection(topSet, last.topSetKg), style: 1, projection: true },
              ]}
              formatX={fmtDay}
              formatY={formatY}
            />
          </>
        )}
      </section>
    </section>
  );
}
