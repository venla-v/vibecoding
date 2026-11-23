import { useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { useSettings } from '../../data/hooks';
import { saveSettings } from '../../data/repo';
import type { Settings } from '../../domain';
import { t } from '../../i18n';
import AccountSection from './AccountSection';
import DataSection from './DataSection';
import { ForgotPassword, ResetPassword } from './PasswordReset';
import PrivacyPolicy from './PrivacyPolicy';
import './settings.css';

/** Settings tab: home, /settings/forgot, /settings/reset?token=…, /settings/privacy. */
export default function SettingsScreen() {
  return (
    <Routes>
      <Route index element={<SettingsHome />} />
      <Route path="forgot" element={<ForgotPassword />} />
      <Route path="reset" element={<ResetPassword />} />
      <Route path="privacy" element={<PrivacyPolicy />} />
    </Routes>
  );
}

const REST_OPTIONS = [null, 60, 90, 120, 180];

function SettingsHome() {
  const settings = useSettings();
  const [status, setStatus] = useState('');
  const save = async (patch: Partial<Settings>) => {
    await saveSettings({ ...settings!, ...patch });
    setStatus(t('settings.saved'));
  };

  return (
    <section aria-labelledby="screen-title" className="settings">
      <h1 id="screen-title">{t('nav.settings')}</h1>

      <section aria-labelledby="prefs-title" className="settings-section">
        <h2 id="prefs-title">{t('settings.preferences')}</h2>
        {!settings ? (
          <p>{t('common.loading')}</p>
        ) : (
          <>
            <div role="group" aria-label={t('settings.unit')} className="segmented">
              <span className="group-label" aria-hidden="true">{t('settings.unit')}</span>
              {(['kg', 'lb'] as const).map((u) => (
                <button key={u} type="button" aria-pressed={settings.unit === u} onClick={() => void save({ unit: u })}>{u}</button>
              ))}
            </div>
            <div role="group" aria-label={t('settings.restTimer')} className="segmented">
              <span className="group-label" aria-hidden="true">{t('settings.restTimer')}</span>
              {REST_OPTIONS.map((s) => (
                <button key={String(s)} type="button" aria-pressed={settings.restTimerSeconds === s} onClick={() => void save({ restTimerSeconds: s })}>
                  {s === null ? t('settings.restOff') : t('settings.restSeconds', { s })}
                </button>
              ))}
            </div>
          </>
        )}
        <p role="status" className="status">{status}</p>
      </section>

      <AccountSection />
      <DataSection />

      <section aria-labelledby="about-title" className="settings-section">
        <h2 id="about-title">{t('settings.about')}</h2>
        <p>{t('settings.version', { version: __APP_VERSION__ })}</p>
        <p className="muted">{t('settings.predictionNote')}</p>
        <Link to="/settings/privacy">{t('settings.privacyLink')}</Link>
      </section>
    </section>
  );
}
