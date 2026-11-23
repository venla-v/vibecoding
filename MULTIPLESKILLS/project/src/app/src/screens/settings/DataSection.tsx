import { useState } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog';
import { db, SYNC_TABLES } from '../../data/db';
import { getSettings, listBodyweight, wipeLocalData } from '../../data/repo';
import { exportCsv } from '../../domain/csv';
import { t } from '../../i18n';
import { exportServerData, useAccount } from '../../sync/session';
import { accountError } from './fields';

/** Save text as a file via Blob + <a download>. */
export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const stamp = () => new Date().toISOString().slice(0, 10);

/** FR-34 CSV export, NFR-24 full JSON export (access/portability) and local deletion. */
export default function DataSection() {
  const account = useAccount();
  const [status, setStatus] = useState('');
  const [confirmWipe, setConfirmWipe] = useState(false);

  async function run(fn: () => Promise<void>, done: string) {
    try {
      await fn();
      setStatus(done);
    } catch (e) {
      setStatus(accountError(e));
    }
  }

  const csv = () => run(async () => {
    // All exercises (incl. deleted custom ones) so old sets keep their names; exportCsv skips deleted sessions.
    const [exercises, sessions, bodyweight, settings] = await Promise.all([db.exercises.toArray(), db.sessions.toArray(), listBodyweight(), getSettings()]);
    const out = exportCsv({ exercises, sessions, bodyweight }, settings.unit);
    download('workouts.csv', out.workouts, 'text/csv');
    download('bodyweight.csv', out.bodyweight, 'text/csv');
  }, t('data.exported'));

  const json = () => run(async () => {
    const data = Object.fromEntries(await Promise.all(SYNC_TABLES.map(async (n) => [n, await db.table(n).toArray()] as const)));
    download(`workout-data-${stamp()}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2), 'application/json');
  }, t('data.exported'));

  const server = () => run(async () => {
    download(`workout-account-${stamp()}.json`, JSON.stringify(await exportServerData(), null, 2), 'application/json');
  }, t('data.exported'));

  return (
    <section aria-labelledby="data-title" className="settings-section">
      <h2 id="data-title">{t('data.title')}</h2>
      <p className="muted">{t('data.exportCsvHint')}</p>
      <div className="settings-actions">
        <button type="button" onClick={() => void csv()}>{t('data.exportCsv')}</button>
        <button type="button" onClick={() => void json()}>{t('data.exportJson')}</button>
        {account && account.status !== 'signedOut' && (
          <button type="button" onClick={() => void server()}>{t('data.exportServer')}</button>
        )}
        <button type="button" className="danger" onClick={() => setConfirmWipe(true)}>{t('data.wipe')}</button>
      </div>
      <p role="status" className="status">{status}</p>
      <ConfirmDialog open={confirmWipe} title={t('data.wipeTitle')} message={t('data.wipeMessage')} confirmLabel={t('common.delete')} destructive
        onCancel={() => setConfirmWipe(false)}
        onConfirm={() => { setConfirmWipe(false); void run(wipeLocalData, t('data.wiped')); }} />
    </section>
  );
}
