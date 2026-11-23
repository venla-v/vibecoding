# Operations guide

This guide covers how to run the Workout Log backend and release the app: environments, TLS, encryption
keys, backups, availability, monitoring, scaling, releases and security checks. It describes the target
setup. In the dev container, only the parts marked *verified* were actually run.

## 1. Environments (TR-12)

All configuration comes from environment variables. The full list with comments is in
[`backend/.env.example`](../backend/.env.example). `NODE_ENV` selects the environment, and
`backend/src/config.ts` validates it at startup (unknown environments and bad numbers fail fast).

| | development | test | production |
|---|---|---|---|
| Purpose | local work (`npm run dev`) | automated tests (vitest, CI) and a shared staging server | live service |
| Database | `./data/workout.dev.sqlite` | `:memory:` in automated tests; a staging DB file on a staging server | `DATABASE_PATH` (required) on an encrypted volume |
| Encryption key | fixed insecure dev key | fixed insecure test key | `DATA_ENCRYPTION_KEY` + `DATA_ENCRYPTION_KEY_ID` (required, from a secret store) |
| HTTPS | not enforced | not enforced | enforced (`X-Forwarded-Proto: https`) + HSTS |
| CORS | `*` | `*` | only `CORS_ORIGINS` (wildcard refused) |
| Mail | console (prints reset link) | in-memory outbox | real `Mailer` adapter (**still to be written**) |
| Social sign-in | JWKS, needs client ids | fake verifier | JWKS (`APPLE_CLIENT_IDS`, `GOOGLE_CLIENT_IDS`); fake verifier refused |
| Logs | `LOG_LEVEL=debug/info` | silent | `info` |

The **staging** environment (a shared test server for beta builds) runs the production build with
`NODE_ENV=production`, its own database, its own keys and its own domain, for example `api-staging.<domain>`.
The production rules (HTTPS, keys, CORS) therefore apply there too. It never shares a database or keys with
production.

On the app side, every build points at exactly one API through `EXPO_PUBLIC_API_URL` (or
`expo.extra.apiUrl`). Development uses `http://localhost:3000`, the beta/preview profile uses the staging
URL, and the production profile uses the production URL (see the EAS profiles in §8).

Secrets (encryption keys, mail credentials, `EXPO_TOKEN`) live in the hosting provider's secret store or
CI secrets. They are never committed. `.env` files are git-ignored.

## 2. TLS and HSTS (NFR-17)

- TLS is terminated at a reverse proxy or load balancer (Caddy, nginx or a cloud LB) with TLS 1.2+
  (prefer 1.3) and automatic certificates (e.g. Let's Encrypt). The Node process listens only on a private
  interface or port.
- The proxy must set `X-Forwarded-Proto` and must strip any value the client sends. `TRUST_PROXY` is the
  number of proxy hops (default 1).
- In production the API **rejects** requests that did not arrive over HTTPS (403 `https_required`) instead of
  redirecting them, so credentials are never sent over plain HTTP again. It also sends
  `Strict-Transport-Security: max-age=31536000; includeSubDomains`. `GET /api/v1/health` is exempt for
  internal probes. *Verified by `backend/test/platform.test.ts`.*
- Release builds of the app refuse `http://` API URLs to hosts other than loopback
  (`app/src/api/config.ts`). *Verified by `app/src/api/__tests__/client.test.ts`.*

Minimal Caddy example:

```
api.example.com {
  reverse_proxy 127.0.0.1:3000 {
    header_up X-Forwarded-Proto https
  }
}
```

## 3. Encryption at rest and key rotation (NFR-18)

- Sync records and conflicts (all training, template, bodyweight and settings payloads) are encrypted with
  AES-256-GCM (`backend/src/lib/dataCipher.ts`). Each value is stored with its key id, and the associated
  data binds it to its user and record.
- `users` (email, settings) is not field-encrypted. **The database volume and the backups must also be
  encrypted** (an encrypted cloud disk or LUKS, and `BACKUP_GPG_RECIPIENT` or an encrypted bucket for
  backups).
- Generate a key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
- **Rotation:**
  1. Set the new key as `DATA_ENCRYPTION_KEY` with a new `DATA_ENCRYPTION_KEY_ID`, and move the old one into
     `DATA_ENCRYPTION_PREVIOUS_KEYS=<oldId>:<base64>`.
  2. Restart. New writes use the new key, and old rows can still be read.
  3. Run `SyncRepository.reencryptAll()` from a maintenance script. There is no CLI for this yet; it is an
     open item.
  4. Remove the old key once no rows reference it and the oldest backup encrypted with it has expired.
- Keep encryption keys **separate from backups**. A backup without its key cannot be read, so store the keys
  in the secret store with their own backup.

## 4. Backups and restore (NFR-15)

Scripts: [`scripts/backup-db.sh`](../scripts/backup-db.sh) and [`scripts/restore-db.sh`](../scripts/restore-db.sh).
They need only bash, gzip and Node 26; no `sqlite3` CLI is required.

**Backup** (`backup-db.sh <db-file> <backup-dir> [retention-days=30]`):

- runs SQLite `VACUUM INTO` through `node:sqlite`, which takes a consistent online snapshot while the server
  keeps running (WAL mode),
- runs `PRAGMA integrity_check` on the copy, compresses it, sets mode `600` and optionally encrypts it with
  `gpg` (`BACKUP_GPG_RECIPIENT`),
- deletes backups older than the retention period. Thirty days also limits how long data from deleted
  accounts survives in backups (TR-9, see PRIVACY.md §9).

Schedule it at least daily, for example with cron `15 3 * * * /opt/workout/scripts/backup-db.sh /var/lib/workout/workout.sqlite /var/backups/workout 30`.
Copy the backup directory to off-site storage in the EU (an object storage bucket with versioning and
encryption). For a lower RPO, add continuous WAL shipping (for example Litestream), or move to Postgres with
point-in-time recovery.

**Restore** (`restore-db.sh <backup> <db-file>`):

1. Stop the backend (or take the instance out of the load balancer).
2. Run `restore-db.sh`. It decrypts and decompresses the backup, checks its integrity and that it is a
   Workout Log database, moves the current DB plus its `-wal`/`-shm` files aside as `*.before-restore-<ts>`,
   and puts the backup in place.
3. Start the backend. Newer migrations run automatically. Check `GET /api/v1/health` and do a test login.
4. Users' devices push any newer local changes on their next sync, and the server merges them as usual. So
   data recorded after the backup is recovered from devices that still hold it.

*Verified (T-014):* a dev server was run with a temp DB, a user was registered and a record was synced. A
backup was taken while the server was running (integrity ok), and the retention test deleted a 40-day-old
file. The backup was restored to a new path, a second server was started on it, the user could log in and
`GET /sync/changes` returned the record. A corrupt file was rejected ("file is not a database") and no
target file was created.

**Restore drills:** restore the latest backup into staging every quarter and record the time it took (RTO).

## 5. Availability and maintenance (NFR-16)

- Target: 99.5 % monthly availability for the sync API. The app is offline-first, so a backend outage
  only delays backup and sync. Logging workouts is never affected.
- Health check: `GET /api/v1/health` for the load balancer and an external uptime monitor (checked every minute
  from outside the hosting provider).
- The process manager (systemd, a container orchestrator) restarts the backend on crash. The server shuts
  down gracefully on SIGTERM, finishing open requests within 10 s.
- **Planned maintenance:** announce it at least 72 hours ahead on a status page (for example
  `status.<domain>`) and in the store release notes or an in-app notice (an in-app banner is not built yet).
  Schedule it in low-traffic hours (night in the EU) and keep it under 30 minutes. Clients retry sync with
  back-off on their own, so no user action is needed.
- Deployments: build → run migrations (automatic at start) → health check → switch traffic. Take a backup
  right before each deployment that contains a migration.

## 6. Logging and monitoring (NFR-35, NFR-26)

- The backend writes structured JSON lines to stdout (`backend/src/lib/logger.ts`): an access log (method,
  path, status, duration, request id) and errors with stack traces. Bodies, headers, query strings, emails,
  tokens and passwords are never logged, and sensitive keys are redacted (*verified by
  `platform.test.ts`*). Every response carries `X-Request-Id` for support.
- Ship stdout to a log service hosted in the EU and keep the logs for 14 days. Alert on:
  - any `level=error` (5xx, unhandled errors, failed reset mails, failed session purges),
  - a 5xx rate above 1 % over 5 minutes,
  - p95 latency above 1 s,
  - a failed uptime check,
  - a backup job that fails or is missing (alert if there is no new backup file within 26 hours).
- **App crashes:** the current build has no crash-reporting SDK. Before release, add one (for example
  Sentry for React Native with an EU data region) under these rules: send no training or bodyweight data,
  scrub breadcrumbs and user info, and enable it only with the user's consent (`crashReportingConsent`
  setting) where the law requires consent. Update PRIVACY.md before shipping it.

## 7. Scaling (NFR-34)

The API is stateless apart from the database and the in-memory auth rate limiter, and the app talks only to
the versioned `/api/v1` HTTP API. The backend can therefore grow without changes to the app:

1. **Now:** one Node instance and SQLite in WAL mode on an SSD. This comfortably handles thousands of active
   users, because sync requests are small and batched.
2. **Next:** run Postgres behind the same repository classes (`users.ts`, `auth/sessions.ts`,
   `sync/repository.ts`) and move rate limiting to Redis or the proxy. Then run N stateless instances behind the
   load balancer.
3. **Later:** add read replicas, or partition `sync_records` by user. The sync cursor is per user, so this
   partitions cleanly.

## 8. Release process (TR-13, NFR-28)

1. CI passes on `main` (`.github/workflows/ci.yml`: typecheck, tests and audit for all packages, plus a web
   export).
2. Before the first native build, add `eas.json` with three profiles. It is not created yet, because EAS needs
   an Expo account:
   - `development` (dev client),
   - `preview` (internal distribution, staging API URL),
   - `production` (store build, production API URL, `autoIncrement`).
   Set the bundle identifier and package name in `app.json`.
3. `eas build --profile production --platform all` builds a signed iOS `.ipa` and an Android `.aab`, with
   credentials managed by EAS.
4. **Beta (required before every public release):**
   - `eas submit -p ios` → TestFlight (internal testers, then an external group after Beta App Review),
   - `eas submit -p android` → Play Console **internal testing**, then the closed testing track.
   The beta runs at least one week against **staging**, with a short usability check by a few gym-goers
   (acceptance criterion 5).
5. Store compliance checklist (NFR-28):
   - privacy policy URL (PRIVACY.md, published),
   - App Store privacy "nutrition label" and Play **Data safety** form. These must match PRIVACY.md: fitness
     data and email, linked to the user, not used for tracking.
   - in-app account deletion (done: Account → Delete account), plus a web deletion request URL for Google Play,
   - **Sign in with Apple** must be offered on iOS because Google sign-in is offered (App Store guideline 4.8;
     NFR-20 still to be finished),
   - no health claims; the prediction is labelled as an estimate,
   - age rating questionnaire, screenshots, support URL.
6. Staged rollout: Play at 10 % → 50 % → 100 %, and App Store phased release. Watch the error alerts
   (section 6) during the rollout.
7. Backend deploys go out before app releases that need them. The API is versioned (`/api/v1`) and must stay
   backward compatible with app versions still in use.

## 9. Security checklist before each release (NFR-23)

- [ ] `npm audit --omit=dev` in `core`, `backend` and `app`: no unresolved high or critical advisories in
      runtime code. CI fails the backend on `--audit-level=high`.
- [ ] Dependencies updated (`npx expo install --check` for the app and its Expo SDK upgrade, `npm outdated`
      for the others), with Dependabot or Renovate enabled in the real repo.
- [ ] OWASP **MASVS / Mobile Top 10** review:
  - M1 credential usage: no secrets in the app bundle. API URLs only.
  - M3 auth: the server checks every request; sessions expire and can be revoked.
  - M5 insecure communication: HTTPS only, enforced in release builds and on the server, with HSTS.
  - M9 insecure data storage: the token is kept in SecureStore. Training data relies on device encryption.
    Decide whether to add app-level encryption.
  - M4 input validation: core validation is used on both sides, with size limits and the JSON body limit.
  - M8 security misconfiguration: helmet, `no-store`, a CORS allow-list, and the fake verifier refused in production.
  - M6 privacy controls: export and deletion, no PII in logs.
  - M7 binary protections: use the default store signing and Hermes bytecode.
- [ ] Backend: the OWASP API Top 10 tests, including BOLA, pass. Cross-user tests are in `me.test.ts` and
      `sync.test.ts`.
- [ ] Secrets rotated if anyone with access has left. The encryption key rotation procedure (section 3) has
      been tested on staging.
- [ ] A penetration test or external review before the first public release (not done).

### Dependency audit (run 2026-11-17, `npm audit --omit=dev`)

| Package | Result |
|---|---|
| `core` | 0 vulnerabilities (no runtime dependencies) |
| `backend` | 0 vulnerabilities |
| `app` | 67 advisory entries (61 high, 6 moderate, 0 critical). Their root causes are three advisories in **build-time tooling** reached through `expo` → `@expo/metro`/`metro`/`metro-config`/`metro-file-map`, `@expo/cli`, `jest-expo`: `picomatch` ≤ 4.0.7 (ReDoS with extglobs, high), `minimatch` 7.x–11.0.0 (glob-pattern DoS, moderate) and `glob` 9–14.0.1 (traversal after AbortSignal timeout, moderate). |

Assessment: these packages run in the bundler and dev server on the developer's or CI machine with trusted
glob patterns. They are not part of the JavaScript bundle shipped to phones, so the risk to users is low.
`npm audit fix --force` would *downgrade* `expo` to 52 / `react-native` to 0.83 (breaking), so it was not
applied. Action: upgrade with the next Expo SDK patch release (`npx expo install --fix`) and re-run the audit.
CI reports the app audit without failing on it, until upstream fixes are available.
