import { Link } from 'react-router-dom';
import { t } from '../../i18n';

/**
 * Privacy policy (NFR-24, NFR-25, AC-6). English only and kept as page content rather than i18n keys:
 * a legal text is translated and reviewed as a whole document.
 */
export default function PrivacyPolicy() {
  return (
    <article aria-labelledby="screen-title" className="settings privacy">
      <Link to="/settings">{t('settings.back')}</Link>
      <h1 id="screen-title">Privacy policy</h1>
      <p className="notice"><strong>Draft:</strong> this text has not been reviewed by a lawyer yet and must be checked before public release.</p>

      <h2>What we store</h2>
      <ul>
        <li>Your training data: workouts, exercises, sets, repetitions, weights, durations, notes and workout templates.</li>
        <li>Bodyweight entries you choose to log.</li>
        <li>Your settings (weight unit, rest timer).</li>
        <li>Only if you create an account: your email address, a securely hashed password and sign-in sessions.</li>
      </ul>
      <p>
        Training and bodyweight data are personal data and may say something about your health. We treat them with the same
        care as health data.
      </p>

      <h2>Why we store it</h2>
      <p>
        Only to provide the app’s features: logging workouts, showing your history, statistics and predictions, and – with an
        account – backup and sync between your devices. We do not sell your data, do not use it for advertising and do not share
        it with third parties. The app contains no analytics, tracking or advertising code.
      </p>
      <p>
        Legal basis: performance of the service you asked for (Art. 6(1)(b) GDPR) and, for data concerning health, your explicit
        consent (Art. 9(2)(a) GDPR), which you give by entering the data and can withdraw at any time by deleting it.
      </p>

      <h2>Where it is stored</h2>
      <p>
        Without an account, all data stays only on this device, in the app’s local storage. With an account, a copy is stored on
        our servers in the European Union. All data is encrypted in transit (HTTPS) and your training data is encrypted at rest on
        the server.
      </p>

      <h2>How long we keep it</h2>
      <p>
        As long as your account exists. When you delete your account, all data on the server is deleted immediately; backups
        containing it are overwritten within the backup retention period.
      </p>

      <h2>Your rights</h2>
      <ul>
        <li><strong>Access and export:</strong> Settings → Your data → “Export CSV”, “Export all data (JSON)” and, with an account, “Download account data (JSON)”.</li>
        <li><strong>Correction:</strong> edit any workout or bodyweight entry in History and Stats.</li>
        <li><strong>Deletion:</strong> Settings → Account → “Delete account” removes your account and all its data; Settings → Your data → “Delete all data on this device” removes the local copy.</li>
        <li>You can also object to processing, ask for restriction, and complain to your data protection authority.</li>
      </ul>

      <h2>Contact</h2>
      <p>Data controller: [company name, address – to be filled in]. Email: [privacy contact – to be filled in].</p>
    </article>
  );
}
