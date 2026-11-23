import { useMemo, useState, type FormEvent } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog';
import LineChart from '../../components/charts/LineChart';
import { addBodyweight, deleteBodyweight } from '../../data/repo';
import { useBodyweight } from '../../data/hooks';
import { bodyweightSeries, dayKey, formatWeight, fromDisplay, parseDayKey, toDisplay, type BodyweightEntry, type Range, type Unit } from '../../domain';
import { t } from '../../i18n';
import { fmtDay } from './format';

/** FR-26: log bodyweight (stored in kg) and chart it over the selected range. */
export default function BodyweightSection({ range, unit }: { range: Range; unit: Unit }) {
  const entries = useBodyweight();
  const [date, setDate] = useState(() => dayKey(new Date()));
  const [weight, setWeight] = useState('');
  const [error, setError] = useState(false);
  const [status, setStatus] = useState('');
  const [toDelete, setToDelete] = useState<BodyweightEntry>();

  const points = useMemo(
    () => bodyweightSeries(entries ?? [], range, new Date()).map((e) => ({ x: parseDayKey(e.date).getTime(), y: toDisplay(e.weightKg, unit) })),
    [entries, range, unit],
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = Number(weight.replace(',', '.'));
    if (!weight.trim() || !(value > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError(true);
    setError(false);
    const saved = await addBodyweight(date, fromDisplay(value, unit));
    setWeight('');
    setStatus(t('stats.bwSaved', { weight: formatWeight(saved.weightKg, unit), date: fmtDay(parseDayKey(date).getTime()) }));
  }

  const recent = (entries ?? []).slice(-10).reverse();

  return (
    <section aria-labelledby="stats-bw">
      <h2 id="stats-bw">{t('stats.bodyweight')}</h2>
      <form onSubmit={submit} className="stats-bw-form" noValidate>
        <label className="field">
          {t('stats.bwDate')}
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="field">
          {t('stats.bwWeight', { unit })}
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            aria-invalid={error}
            aria-describedby={error ? 'bw-error' : undefined}
          />
        </label>
        {error && (
          <p id="bw-error" className="field-error">
            {t('common.invalidNumber')}
          </p>
        )}
        <button type="submit" className="primary">
          {t('stats.bwAdd')}
        </button>
      </form>
      <p role="status" className="visually-hidden">
        {status}
      </p>

      <LineChart title={t('stats.bwChart', { unit })} series={[{ name: t('stats.bodyweight'), points }]} formatX={fmtDay} formatY={(v) => String(+v.toFixed(1))} />

      <h3>{t('stats.bwRecent')}</h3>
      {recent.length === 0 ? (
        <p>{t('stats.bwEmpty')}</p>
      ) : (
        <ul className="stats-bw-list">
          {recent.map((e) => {
            const label = fmtDay(parseDayKey(e.date).getTime());
            return (
              <li key={e.id}>
                <span>
                  {label} · {formatWeight(e.weightKg, unit)}
                </span>
                <button type="button" aria-label={t('stats.bwDeleteLabel', { date: label })} onClick={() => setToDelete(e)}>
                  {t('common.delete')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={!!toDelete}
        title={t('stats.bwDeleteTitle')}
        message={toDelete ? t('stats.bwDeleteMessage', { date: fmtDay(parseDayKey(toDelete.date).getTime()) }) : ''}
        confirmLabel={t('common.delete')}
        destructive
        onCancel={() => setToDelete(undefined)}
        onConfirm={async () => {
          if (toDelete) await deleteBodyweight(toDelete.id);
          setToDelete(undefined);
        }}
      />
    </section>
  );
}
