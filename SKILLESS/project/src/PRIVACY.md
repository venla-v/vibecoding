# Privacy Policy: Workout Log

> **DRAFT for legal review. Not yet valid.** This draft was written from the system as it is built on
> 2026-11-17. Before publishing, a lawyer or data protection officer must review it and fill in the
> placeholders in `[brackets]`. It must be published at a public URL that the App Store and Google Play
> listings link to, and it must be reachable inside the app (Settings → Privacy policy; the in-app screen
> shows a summary). Update it whenever the app starts to process new data, for example if analytics are
> added.

Last updated: [date of publication]

## 1. Who is responsible (controller)

[Company / person name]
[Postal address, EU]
Email: [privacy@example.com]
Data protection officer (if one is appointed): [name, contact]
EU representative (if the controller is outside the EU, Art. 27 GDPR): [name, contact]

## 2. Summary

- You can use the app **without an account**. Then all your data stays **only on your phone**, and we
  receive nothing.
- If you **create an account**, we store your data on our servers in the **EU**. We use it only to back up
  your data and sync it between your devices.
- **No advertising, no data selling, no tracking.** This version of the app has **no analytics and no
  crash-reporting tools**.
- You can **export** all your data (CSV or JSON) and **delete** your account at any time in the app.
  Deletion removes all your data from our live database right away.

## 3. What data we process

| Category | Examples | Where it is stored |
|---|---|---|
| Training data | Workout templates, workouts (date, start and end time, duration, notes), exercises including your custom exercises, sets (reps, weight, completed), personal records derived from them | On your device; on our server only if you have an account |
| **Bodyweight** | Date and weight entries | On your device; on our server only if you have an account |
| Settings | Weight unit (kg/lb), rest timer, theme, consent choices | On your device; on our server only if you have an account |
| Account data | Email address, password hash (scrypt; we never store your password itself), account creation time, linked Apple/Google account ID (if you use that sign-in) | Server |
| Session and security data | Session tokens (stored only as hashes), last activity time, password reset tokens (hashed, valid for 1 hour), sync device ID | Server (tokens also in your device's secure storage) |
| Technical logs | Request time, method, path, status code, duration, request ID, IP address (used for rate limiting, not stored in logs) | Server logs. They contain **no** passwords, tokens, email addresses, request contents or training data. |

**Health-related data.** Bodyweight and training data can reveal facts about your health. We treat them as
potentially **special-category data (Art. 9 GDPR)**. We collect them only to provide the app's features
(logging, history, statistics, progress estimates). We don't use them for profiling, advertising or any
other purpose, and we don't share them with anyone (NFR-25).

**Progress predictions** are worked out on your device from your own history. They are simple trend-line
estimates, not medical or training advice. No automated decision with legal effect is made about you.

## 4. Purposes and lawful basis

| Purpose | Data | Lawful basis |
|---|---|---|
| Providing the app's features on your device | Training data, bodyweight, settings | Nothing is sent to us. Processing happens only on your device. |
| Account, backup and sync between your devices | Account, training, bodyweight and settings data | Performance of a contract (Art. 6(1)(b)). For health-related data: your **explicit consent** (Art. 9(2)(a)), which you give when you create an account and can withdraw by deleting your account. *[Legal review: confirm the Art. 9 basis and the consent wording/checkbox at sign-up.]* |
| Password reset emails | Email address | Performance of a contract (Art. 6(1)(b)) |
| Security (rate limiting, abuse prevention, fixing errors) | IP address (in memory only), technical logs | Legitimate interest in a secure, working service (Art. 6(1)(f)) |
| Legal obligations | As required | Art. 6(1)(c) |

## 5. Analytics and crash reporting

The current version has **no analytics or crash-reporting SDK** and sends no usage data. If we add such
tools later:

- they will not include personally identifiable training or bodyweight data (NFR-26),
- where the law requires it (e.g. Art. 6(1)(a) GDPR, § 25 TDDDG / ePrivacy), they will run only after you
  opt in. The account settings already have consent fields for this (`analyticsConsent`,
  `crashReportingConsent`). Both are unset by default, which means no consent,
- this policy will be updated before release.

## 6. Recipients and processors

We don't sell or rent your data. We share it only with processors who work on our behalf under a data
processing agreement (Art. 28 GDPR):

- Hosting / infrastructure provider: [name], data centre in [EU country]
- Email delivery provider for password reset emails: [name, location]
- Apple / Google: only if **you** choose "Sign in with Apple/Google". We then receive a signed token with
  your account ID (and email, if you share it). Their own privacy policies apply to that sign-in.

## 7. Where your data is stored (international transfers)

Server data is stored and processed in the **European Union** ([EU country / region]) (NFR-27). We do
not transfer it outside the EU/EEA. If a processor ever needs to transfer it, we will rely only on an
adequacy decision or EU Standard Contractual Clauses, and we will update this policy.

## 8. How we protect your data

- All traffic between the app and the server is encrypted (HTTPS/TLS, with HSTS). The app refuses
  unencrypted connections in release builds.
- Training and bodyweight records are encrypted at rest on the server (AES-256-GCM). The server disk and
  backups are encrypted as well.
- Passwords are stored only as salted scrypt hashes. Sessions expire after inactivity and can be revoked
  (sign out everywhere; changing your password signs out your other devices).
- Every request is authorised, and you can only access your own data.
- On your phone, your sign-in token is kept in the system's secure storage (Keychain / Keystore).
  Training data on the phone is protected by your device's own encryption and lock screen.

## 9. How long we keep data (retention)

| Data | Retention |
|---|---|
| Account, training, bodyweight and settings data on the server | As long as your account exists (TR-9). Deleted immediately when you delete your account. |
| Items you delete in the app | Kept as a small deletion marker so your other devices also delete them. The content is removed with your account. |
| Encrypted database backups | Rolling, deleted after **30 days**. After you delete your account, your data may stay in backups until they expire. We don't restore it from them except for disaster recovery, and in that case we delete it again. |
| Server logs | [14] days |
| Session tokens / reset tokens | Until expiry or sign-out (sessions: 30 days of inactivity, at most 180 days; reset tokens: 1 hour) |
| Data on your device | Until you delete it in the app ("Delete data on this device") or uninstall the app |

## 10. Your rights

You have the right to:

- **Access and data portability (Art. 15, 20):** in the app, use *Account → Export data*. It gives a CSV
  of your workouts and bodyweight, or a full JSON export of everything stored for your account on the
  server. You can also email us.
- **Correction (Art. 16):** you can edit your workouts, templates, exercises, bodyweight and settings
  directly in the app.
- **Erasure (Art. 17):** in the app, use *Account → Delete account*. It deletes your account and all
  associated server data immediately. Local data can be removed with *Delete data on this device*.
- **Restriction (Art. 18) and objection (Art. 21)**: contact us at [privacy@example.com].
- **Withdraw consent (Art. 7(3))** at any time. This does not affect processing done before you withdraw.
  Withdrawing consent for server storage means deleting your account. You can keep using the app offline.
- **Complain** to a data protection supervisory authority, in particular the one where you live or work,
  or [the controller's lead authority].

We answer requests within one month (Art. 12(3)).

## 11. Children

The app is not intended for children under [16] years. We don't knowingly process children's data.
*[Legal review: age limit per target countries, Art. 8 GDPR.]*

## 12. Changes

We will announce material changes in the app and on this page before they take effect.
