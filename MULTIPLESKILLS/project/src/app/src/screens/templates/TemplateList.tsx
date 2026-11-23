import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog';
import type { WorkoutTemplate } from '../../domain';
import { useTemplates } from '../../data/hooks';
import { deleteTemplate, duplicateTemplate, startSession } from '../../data/repo';
import { plural, t } from '../../i18n';
import { errorMessage } from '../../i18n/errors';

export default function TemplateList() {
  const templates = useTemplates();
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [toDelete, setToDelete] = useState<WorkoutTemplate>();

  const run = async (action: () => Promise<string | void>) => {
    try {
      setStatus((await action()) ?? '');
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  return (
    <section aria-labelledby="screen-title" className="templates">
      <div className="screen-header">
        <h1 id="screen-title">{t('nav.templates')}</h1>
        <Link to="new" className="btn primary">
          + {t('templates.new')}
        </Link>
      </div>
      <p role="status" aria-live="polite" className="status">
        {status}
      </p>
      {templates === undefined ? (
        <p>{t('common.loading')}</p>
      ) : templates.length === 0 ? (
        <p>{t('templates.empty')}</p>
      ) : (
        <ul className="card-list">
          {templates.map((tpl) => (
            <li key={tpl.id} className="card">
              <h2>{tpl.name}</h2>
              <p className="muted">{plural(tpl.exercises.length, 'count.exercises')}</p>
              <div className="card-actions">
                <button
                  type="button"
                  className="primary"
                  aria-label={t('templates.startLabel', { name: tpl.name })}
                  onClick={() =>
                    run(async () => {
                      await startSession(tpl.id);
                      navigate('/workout');
                    })
                  }
                >
                  ▶ {t('templates.start')}
                </button>
                <Link to={tpl.id} className="btn" aria-label={t('templates.editLabel', { name: tpl.name })}>
                  {t('templates.edit')}
                </Link>
                <button
                  type="button"
                  aria-label={t('templates.duplicateLabel', { name: tpl.name })}
                  onClick={() => run(async () => t('templates.duplicated', { name: (await duplicateTemplate(tpl.id)).name }))}
                >
                  {t('templates.duplicate')}
                </button>
                <button type="button" aria-label={t('templates.deleteLabel', { name: tpl.name })} onClick={() => setToDelete(tpl)}>
                  {t('common.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!toDelete}
        title={t('templates.deleteTitle')}
        message={t('templates.deleteMessage', { name: toDelete?.name ?? '' })}
        confirmLabel={t('common.delete')}
        destructive
        onCancel={() => setToDelete(undefined)}
        onConfirm={() => {
          const tpl = toDelete!;
          setToDelete(undefined);
          void run(async () => {
            await deleteTemplate(tpl.id);
            return t('templates.deleted', { name: tpl.name });
          });
        }}
      />
    </section>
  );
}
