# Gym workout app

Offline-first workout logger: exercise library and templates, live workout logging with rest timer and
previous results, history, statistics/graphs, personal records, bodyweight tracking with a simple prediction,
optional account with encrypted multi-device sync, CSV/JSON export. TypeScript everywhere, npm workspaces.
Run all commands from this `src/` directory (Node ≥ 22.13; developed on Node 26, CI uses 24 and 26).

## Contents

- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Build, tests and CI](#build-tests-and-ci)
- [Environments and configuration](#environments-and-configuration)
- [Security](#security)
- [Backup and restore](#backup-and-restore)
- [Logging and monitoring](#logging-and-monitoring)
- [Release and distribution](#release-and-distribution)
- [Requirement coverage](#requirement-coverage)
- [Known limitations](#known-limitations)
- Package details: [Backend](#backend-backend), [App](#app-app)

## Architecture

| Package | Path | Purpose |
|---|---|---|
| `@gym/core` | `core/` | Platform-independent domain logic: types, built-in exercise library, units (kg/lb), estimated 1RM, local SQLite schema + repositories (`db/`), statistics / records / prediction / CSV (`analytics/`), sync client (`sync/`), HTTP API clients (`api/`). Tested with Vitest on `node:sqlite`. |
| `@gym/backend` | `backend/` | Node + Express 5 + SQLite (`node:sqlite`) API: auth (email/password, Apple, Google), account management, encrypted sync store, export, backup script. Vitest + supertest. |
| `@gym/app` | `app/` | Expo SDK 58 / React Native app (iOS, Android, web): screens, navigation, theme, i18n, expo-sqlite driver for the core repositories. Jest (jest-expo). |

Data flow:

```
  App screens ──useDbQuery/useDbMutation──▶ @gym/core repositories ──▶ local SQLite (expo-sqlite; source of truth, works offline)
                                                    │  triggers fill sync_dirty
                                                    ▼
                                       @gym/core SyncClient / AutoSync  (only while signed in)
                                                    │  HTTPS, Bearer JWT (refresh-on-401)
                                                    ▼
                         backend  /auth/*  /me  /sync/push  /sync/pull  /sync/export
                                                    │
                                                    ▼
                         server SQLite: users, sessions, sync_records (AES-256-GCM payloads), sync_conflicts
```

- The device database is the source of truth; the app is fully usable without an account or network.
- Sync is per-record last-writer-wins by `updatedAt`; the losing version is kept as a recorded conflict (NFR-14).
- All SQL on the server goes through `backend/src/db.ts` (`Db` interface), so moving to Postgres for scale
  (NFR-34) is a change to one module; the API is stateless (JWT access tokens, sessions in the DB), so several
  backend instances can run behind a load balancer once the DB is shared. The app only knows the base URL.

## Quick start

```bash
npm install                         # all workspaces (uses package-lock.json)

# Backend (dev profile, http://127.0.0.1:3000, DB in backend/data/gym.sqlite)
npm run start -w @gym/backend       # or: npm run dev -w @gym/backend (watch)

# App
cd app && cp .env.example .env      # optional: backend URL, OAuth client ids
npx expo start                      # QR code for a dev build / Expo Go; press w for web

# Web bundle
npm run export:web                  # → app/dist-web (static files)
```

The web build needs cross-origin isolation for expo-sqlite (WASM + SharedArrayBuffer): host it with
`Cross-Origin-Embedder-Policy: credentialless` and `Cross-Origin-Opener-Policy: same-origin`
(the Metro dev server already sends them).

## Build, tests and CI

```bash
npm test                 # every workspace: core (Vitest), backend (Vitest + supertest), app (Jest)
npm run typecheck        # tsc --noEmit in every workspace
npm test -w @gym/core    # one workspace only
npm run audit:prod       # npm audit of production deps, fails on high/critical
npm run ci               # the full pipeline, same steps as GitHub Actions (below)
```

`npm run ci` runs, stopping at the first failure: `deps:check` (`npm ls --all`: installed tree matches the
lockfile) → `typecheck` → `test` → `audit:prod` → `export:web`.

`.github/workflows/ci.yml` (assumes this `src/` folder is the repository root) runs on push to `main`,
pull requests, manual dispatch and weekly (to catch new advisories): `npm ci` and then the same steps on
Node 24 and 26, with npm caching; the web build is uploaded as an artifact. A second job `eas-preview` is a
manual-only placeholder for an EAS preview build (see [Release and distribution](#release-and-distribution)).

## Environments and configuration

Three profiles (TR-12), selected with `APP_ENV` on the backend:

| | development (default) | test | production |
|---|---|---|---|
| Used by | `npm run start/dev` | Vitest (`loadConfig({APP_ENV:'test'})`) | deployed server |
| Database | `./data/gym.sqlite` | `:memory:` | `DB_PATH` (persistent volume) |
| JWT secret | random per process | random per process | `JWT_SECRET` required (≥ 32 chars) |
| Data encryption key | insecure built-in key (warning logged) | same | `DATA_ENCRYPTION_KEY` required |
| TLS | optional (plain HTTP warning) | – | required: `TLS_CERT_FILE`/`TLS_KEY_FILE` or `TRUST_PROXY_TLS=true` |
| Password hashing cost | scrypt N=2^15 | N=1024 (fast tests) | N=2^15 |
| Mail | printed to stdout | in-memory | not configured yet (error logged) |
| Log level | `info` | `silent` | `info` |

Production refuses to start when a required secret or TLS is missing.

**Backend variables**: every variable with its default is documented in `backend/.env.example`. The server
reads the process environment only (no `.env` loader): `set -a && . ./.env && set +a` locally, or the hosting
platform's secret store in production.

| Var | Default | Purpose |
|---|---|---|
| `APP_ENV` | `development` | `development` / `test` / `production` |
| `PORT`, `HOST` | `3000`, `127.0.0.1` (`0.0.0.0` in prod) | listen address |
| `DB_PATH` | `./data/gym.sqlite` (`:memory:` in test) | SQLite file |
| `JWT_SECRET` | random per process (dev/test) | **required in production**, ≥ 32 chars |
| `TLS_CERT_FILE`, `TLS_KEY_FILE` | – | serve HTTPS directly |
| `TRUST_PROXY_TLS` | `false` | `true` when behind a TLS-terminating proxy; production needs TLS files or this |
| `ACCESS_TOKEN_TTL_SEC` | `900` | access token lifetime |
| `SESSION_INACTIVITY_DAYS` | `30` | session expires after this much inactivity |
| `RESET_TOKEN_TTL_MIN` | `60` | password reset code lifetime |
| `RECENT_AUTH_MIN` | `5` | max sign-in age for OAuth-only account deletion |
| `APPLE_CLIENT_IDS`, `GOOGLE_CLIENT_IDS` | – | comma-separated allowed ID-token audiences |
| `OAUTH_REQUIRE_NONCE` | `true` in production, `false` in dev/test | require a single-use sign-in nonce bound to the Apple/Google ID token |
| `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX` | `900000`, `50` | per-IP limit on `/auth/*` |
| `BODY_LIMIT` | `1mb` | JSON body limit |
| `LOG_LEVEL` | `info` | `debug`/`info`/`warn`/`error`/`silent` |
| `DATA_ENCRYPTION_KEY` | insecure built-in dev key (dev/test, warning logged) | **required in production**: 32 random bytes, base64 (`openssl rand -base64 32`); AES-256-GCM key for synced data |
| `DATA_ENCRYPTION_KEY_VERSION` | `1` | version stored with each encrypted row; bump when rotating |
| `DATA_ENCRYPTION_OLD_KEYS` | – | `<version>:<base64>,...` rotated-out keys still needed for decryption (rows are re-encrypted with the current key when next written) |
| `BACKUP_DIR` | `./backups` | target folder of `npm run backup` (backup script only) |

**App variables** (build time, `app/.env.example`, read by `app/src/config.ts`): `EXPO_PUBLIC_API_URL`,
`EXPO_PUBLIC_APPLE_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_{IOS,ANDROID,WEB}_CLIENT_ID` (details in the App section).
None are secrets. `app/eas.json` defines `development` / `preview` / `production` build profiles that set
`EXPO_PUBLIC_API_URL` per environment (the `example.com` URLs are placeholders).

## Security

- **Transport (NFR-17, NFR-21)**: production requires TLS (direct HTTPS with TLS ≥ 1.2, or a TLS-terminating
  proxy with `TRUST_PROXY_TLS=true`); the app must use an `https://` API URL in production. `helmet` headers,
  per-IP rate limit on `/auth/*`, JSON body limit.
- **Passwords (NFR-19)**: scrypt with a random salt, parameters stored with each hash; minimum length 8.
- **Tokens and sessions (NFR-22)**: 15-minute HS256 access tokens; opaque rotating refresh tokens stored only as
  SHA-256; replaying an old refresh token revokes the session; sessions expire after 30 days of inactivity and
  are revoked on logout, password change (other sessions) and password reset (all). Tokens on the device are kept
  in expo-secure-store (Keychain/Keystore; `localStorage` on web).
- **Encryption at rest (NFR-18)**: synced records and conflict copies are AES-256-GCM encrypted per row
  (`DATA_ENCRYPTION_KEY`, versioned for rotation). The local device database is protected by the OS sandbox only.
- **Privacy (NFR-24, NFR-26)**: account deletion removes all server data; export of all data; no analytics,
  ads or crash-reporting SDKs in the app; logs redact passwords, tokens and e-mail addresses.
- **Dependency audit (NFR-23)**: `npm run audit:prod` runs in CI (fails on high/critical; weekly scheduled run).
  Status on 2026-11-18: **0 vulnerabilities in production dependencies**. Advisory GHSA-g3hv-75wg-m249
  (minimatch < 11.0.1, moderate ReDoS) reached production deps via `expo → @expo/fingerprint → minimatch@10`;
  `npm audit fix --force` would downgrade Expo to SDK 52, so instead `package.json` has a scoped npm
  `overrides` entry (`@expo/fingerprint` → `minimatch ^11.0.1`). `@expo/fingerprint` only uses the
  `Minimatch` class, which v11 keeps; typecheck, tests, web export and fingerprint generation pass with it.
  **Accepted risk**: the full `npm audit` (incl. dev deps) still reports the same moderate advisory 20× through
  Jest's coverage tooling (`glob@10`/`test-exclude` → minimatch 9/10). These are test-time only, process only
  repository globs, and the only offered fix downgrades Jest to 29; revisit when Jest updates `glob`.
- **Platform sign-in (NFR-20, T-016)**: ID tokens are verified against the provider JWKS (signature, `iss`,
  `aud`, `exp`). Nonce: the app creates a random raw nonce per attempt; Apple receives SHA-256(raw) as hex (it is
  copied into the token's `nonce` claim), Google receives the raw nonce; the app sends the raw nonce with the
  token and the server checks `nonce == sha256hex(raw)` (Apple) / `nonce == raw` (Google) and accepts each nonce
  only once (`oauth_nonces`, kept until the token expires). Required when `OAUTH_REQUIRE_NONCE=true` (production
  default); a nonce that is sent is always checked. **No automatic linking by email**: registration does not
  verify email ownership, so linking a verified Apple/Google email to an existing password account would allow a
  pre-account takeover (someone registers your address first). Such sign-ins get 409 and the app tells the user
  to sign in with email and password. Explicit, authenticated linking is a possible later feature.
- **Shared devices / account switch (NFR-21, NFR-25, T-016)**: signing in to a different account than the one
  the device last synced with, while local data exists, asks first: wipe this device and sign in, keep and
  upload to this account, or cancel (nothing is uploaded without an explicit choice). The very first sign-in on
  a device that never synced uploads local data (backing up offline data). Sign-out, account deletion and the
  wipe abort and await any in-flight sync first (`SyncClient.abort()`, `AutoSync.stopAndWait()`), so a late
  server response can never write data back after a wipe.
- **Accepted trade-off: refresh rotation and crashes**: if the app is killed after the server rotated the refresh
  token but before the new one was saved on the device, the next refresh presents the old token, which reuse
  detection treats as theft: the session is revoked and the user must sign in again. No data is lost (local data
  stays and syncs after sign-in). This is the accepted cost of refresh-token reuse detection.
- **Backups and deleted accounts (TR-9)**: account deletion removes the user's rows from the live database
  immediately, but existing backup files still contain that user's (encrypted) data until they are rotated out.
  Recommended retention: keep backups for at most **30 days** and delete older files (e.g. a daily
  `find /backups -name 'gym-*.sqlite' -mtime +30 -delete`). If an old backup is ever restored, re-apply account
  deletions made since the backup date (keep a log of deleted user ids for that window) before going live.
  State the retention period in the privacy policy.
- **OWASP Mobile Top 10 (NFR-23)**: before a store release, run a manual review against the current list
  (credential storage, insecure communication, data leakage, insufficient crypto, etc.); this has not been done
  as a formal release step yet.

## Backup and restore

NFR-15. `backend/src/backup.ts` makes a consistent online copy with SQLite's backup API (`backup()` from
`node:sqlite`, Node ≥ 22.16; falls back to `VACUUM INTO` on older Node). This is safe while the server is
running (WAL mode). The copy is written as one self-contained file and verified (`PRAGMA integrity_check`
and a read of the `users` table).

```bash
cd backend
npm run backup                                   # DB_PATH (default ./data/gym.sqlite) → ./backups/gym-<UTC>.sqlite
npm run backup -- --out /mnt/backups/gym.sqlite  # explicit target (never overwrites an existing file)
BACKUP_DIR=/mnt/backups npm run backup           # other default folder
```

Schedule it regularly, e.g. cron `15 * * * * cd /srv/gym/backend && DB_PATH=/data/gym.sqlite BACKUP_DIR=/backups npm run backup`,
copy the files off the host, and prune old ones according to the retention policy (recommended: 30 days, see
Security → Backups and deleted accounts).

**The encryption key is not in the backup.** Synced payloads stay AES-256-GCM encrypted in the copy. Store
`DATA_ENCRYPTION_KEY` (and `DATA_ENCRYPTION_OLD_KEYS`) separately in a secret manager; a backup without its key is
unreadable. `JWT_SECRET` need not be backed up (rotating it only signs everyone out of their access tokens).

Restore:

1. Stop the backend (`SIGTERM`; it closes the DB cleanly).
2. Move the current DB aside, including `gym.sqlite-wal` / `gym.sqlite-shm` if present.
3. Copy the backup file to `DB_PATH`.
4. Start the backend with the **same** `DATA_ENCRYPTION_KEY` (+ old keys). Pending migrations run on startup.
5. Check `GET /health` and sign in with a test account. Devices keep their local data and **recover
   automatically** on their next sync (T-014): each push/pull sends `knownSeq`, the highest sequence number
   the server ever reported to that device; the server remembers that per device (`sync_devices`). A device
   that synced after the backup claims more than the restored database knows, gets `reset: true`, pulls
   everything from 0, keeps (and queues) local versions newer than the server's, queues every local row the
   server lacks, and pushes them (LWW keeps this idempotent; `SyncSummary.reset` is `true`). So records written
   after the backup come back as soon as the devices that had them sync, and records written after the restore
   reach all devices even when the restored counter has already passed a device's old cursor. Only data that
   existed solely on the server (no device has it any more) is lost with the restore.

The backup test (`backend/test/backup.test.ts`) backs up a live WAL database and opens the copy.

## Logging and monitoring

NFR-35. The backend logs JSON lines to stdout (`backend/src/logger.ts`: `time`, `level`, `msg`, fields;
sensitive keys redacted), including unhandled request errors (with a request id), unhandled rejections and uncaught exceptions (the
process then exits with code 1 so the supervisor restarts it). Collection, alerting and crash monitoring are
expected from the hosting platform (container log driver → log service, alert on `level=error`, restart counts,
`/health` uptime checks). No external monitoring service is integrated.

The app deliberately contains no crash-reporting SDK (privacy, NFR-26). Sync errors are shown in Settings / Account;
the app has no remote error reporting. If crash reporting is wanted later, add an
opt-in SDK and update the privacy policy.

## Release and distribution

TR-13 is **documented only, not done**: there are no Apple Developer / Google Play accounts, signing
credentials or Expo account for this project. Intended process with EAS:

1. `cd app && npx eas-cli login && npx eas-cli init` (sets the EAS project id), set real bundle id/package
   (`com.example.gymlog` is a placeholder) and `EXPO_PUBLIC_API_URL` values in `eas.json`.
2. Beta: `eas build --profile preview --platform all` (internal distribution) or the `production` profile +
   `eas submit` to TestFlight and Google Play internal testing; CI can start the preview build via manual
   dispatch with `eas_preview=true` and an `EXPO_TOKEN` secret.
3. Public release after beta: promote the tested build in App Store Connect / Play Console.
4. Before each release: `npm run ci` green, dependency audit reviewed, OWASP Mobile Top 10 checklist.

## Requirement coverage

Where the requirement groups live (requirement IDs from the requirements document):

| Area | Requirements | Code |
|---|---|---|
| Exercise library, templates | FR-1..6 | `core/src/exerciseLibrary.ts`, `core/src/db/{exercise,template}Repository.ts`, `app/src/screens/{Templates,TemplateEditor,ExercisePicker}Screen.tsx` |
| Workout logging | FR-7..20 | `core/src/db/workoutRepository.ts`, `app/src/screens/{Workout,ActiveWorkout}Screen.tsx` |
| History | FR-21, FR-22 | `core/src/db/historyRepository.ts`, `app/src/screens/{History,SessionDetail,ExerciseHistory}Screen.tsx` |
| Statistics, records, bodyweight, prediction | FR-23..30, FR-34 | `core/src/analytics/*`, `app/src/screens/{Stats,Bodyweight}Screen.tsx` |
| Account, sync, export, deletion | FR-31..35, NFR-12, 14, 17..24, 26 | `backend/src/auth/*`, `backend/src/sync/*`, `core/src/sync/*`, `app/src/account/*`, `app/src/screens/{Settings,Account,Export,PrivacyPolicy,SyncConflicts}Screen.tsx` |
| Usability, accessibility, theme, i18n | NFR-1..7, NFR-30 | `app/src/components/*`, `app/src/theme/*`, `app/src/i18n/*` |
| Build, CI, environments, backup, monitoring | TR-11, 12, NFR-15, 23, 35 | `package.json` (`ci`), `.github/workflows/ci.yml`, `backend/.env.example`, `backend/src/backup.ts`, `backend/src/logger.ts` |
| Store distribution | TR-13 | documented only (above) |

## Conventions

- Weights are stored in **kg**; lb is used only for display/input (`formatWeight`, `parseWeightInput`).
- Every persistent entity has `id` (UUID), `createdAt`, `updatedAt` (epoch ms) and `deletedAt` (tombstone, `null` = live) for sync.
- Estimated 1RM uses the Epley formula (`core/src/oneRepMax.ts`).
- Built-in exercises have stable ids `builtin-<slug>`; edit `core/src/exerciseLibrary.ts` to update the library (never rename a slug).
- `now()` / `newId()` are injectable (`setClock`, `setIdSource`) for deterministic tests.
- New workspaces must be added to the `workspaces` array in `package.json`.

## Known limitations

- No iOS/Android simulator in the development container: native builds are not verified here. Verification is
  type check + Jest (with mocks for Apple/Google sign-in, secure storage, sharing, NetInfo) + the web export.
- Store release and beta testing (TR-13) not done; `eas-preview` CI job is a manual placeholder.
- No e-mail provider: password-reset mails are printed to stdout in development and not sent in production.
- Privacy policy contact (`privacy@example.com`) and the data-location statement are placeholders to be
  replaced before release.
- The local device database is not encrypted beyond the OS sandbox.
- CI config is written but has never run on GitHub (the project is not a git repository here); `npm run ci`
  runs the same steps locally.
- Dev-only dependency advisory accepted (see [Security](#security)).

## Backend (`backend/`)

```bash
npm run start -w @gym/backend   # boot the API (tsx); dev profile, http://127.0.0.1:3000
npm run dev -w @gym/backend     # same, with watch
npm test -w @gym/backend        # Vitest + supertest (in-memory SQLite, fake clock, local OAuth keys)
```

Structure: `src/app.ts` (`createApp(deps)`, no listen; DI for db, mailer, clock, OAuth verifier, logger),
`src/server.ts` (entry, HTTP/HTTPS), `src/config.ts`, `src/db.ts` (only SQL entry point + migrations),
`src/auth/*` (service, store, passwords, tokens, oauth, router), `src/middleware/*`, `src/routes/me.ts`,
`src/userData.ts` (per-user data deletion registry), `src/mailer.ts`, `src/logger.ts`.

Feature routers are added via `createApp({ ..., extensions: [(ctx) => { ctx.userData.register(...); ctx.mount('/sync', router); }] })`;
`ctx.mount` puts the router behind `requireAuth` (use `authOf(req).userId`). Every table holding user data must register a deleter so `DELETE /me` removes it.

### Endpoints

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | liveness |
| POST | `/auth/register` | `{email, password}` (password ≥ 8) → 201 tokens |
| POST | `/auth/login` | `{email, password}` → tokens |
| POST | `/auth/refresh` | `{refreshToken}` → new tokens; refresh token rotates, replay of an old one revokes the session |
| POST | `/auth/logout` | Bearer and/or `{refreshToken}` → 204, revokes the session |
| POST | `/auth/password/change` | authed, `{currentPassword, newPassword}`; revokes all other sessions |
| POST | `/auth/password-reset/request` | `{email}` → always 202; mails a single-use code (1 h) |
| POST | `/auth/password-reset/confirm` | `{token, newPassword}` → 204; revokes all sessions |
| POST | `/auth/oauth/apple`, `/auth/oauth/google` | `{idToken, nonce?}` → tokens; finds the account by provider subject or creates a new one. An existing account with the same email is **not** linked: 409 `account_exists_sign_in_with_password` (password account) or `account_exists_sign_in_with_other_provider` (OAuth-only account) |
| GET | `/me` | authed |
| DELETE | `/me` | authed; `{password}` for password accounts, OAuth-only accounts need a sign-in < 5 min old; deletes all user data |
| POST | `/sync/push` | authed, `{deviceId, cursor, knownSeq?, changes:[{table,row}]}` (≤ 500) → `{accepted, conflicts, serverSeq, reset?}` |
| GET | `/sync/pull?since=<seq>&limit=<n>&deviceId=&knownSeq=` | authed (limit ≤ 1000, default 500) → `{changes:[{table,row,serverSeq}], nextSince, hasMore, reset?}`; `reset: true` = server restored from a backup, client re-synchronizes (see Backup and restore) |
| GET | `/sync/export` | authed; all of the user's synced records (decrypted) + recorded conflicts as a JSON download (NFR-24) |

Tokens: access token = JWT HS256 (15 min, `Authorization: Bearer`), refresh token opaque (`<sessionId>.<secret>`, stored as SHA-256).
Errors: `{ "error": { "code", "message" } }`. Passwords: scrypt (salted, params stored). Logs: JSON lines, sensitive keys redacted.

Environment variables: see [Environments and configuration](#environments-and-configuration).

### Sync (`backend/src/sync/`, client in `core/src/sync/`)

- Server store `sync_records(user_id, table_name, record_id, updated_at, deleted_at, server_seq, device_id, key_version, payload_enc)`:
  the row JSON is encrypted with AES-256-GCM (random 12-byte IV, auth tag, AAD = user/table/record id). Only ids and timestamps are in clear.
  `server_seq` is a server-wide counter assigned on every accepted write and is the pull cursor (immune to device clock skew).
- Conflicts (NFR-14): per-record last-writer-wins by `updatedAt`, ties broken by comparing canonical JSON (deterministic everywhere).
  The losing version is never dropped: it is stored encrypted in `sync_conflicts`, returned in the push response
  (`winner: 'server' | 'client'`, `losingRow`, plus `winningRow` when the push was rejected) and recorded on the device.
  A winning push that overwrites another device's version the pusher had not pulled yet (`server_seq > cursor`) is also recorded.
- Pushed table names must be in core `TABLE_NAMES`; rows need string `id`, numeric `createdAt`/`updatedAt`, primitive values, ≤ 16 KB.
- `DELETE /me` removes the user's `sync_records` and `sync_conflicts` (registered user-data deleter).
- Client (`@gym/core`): `SyncClient(db, transport).sync()` pushes the local queue (`sync_dirty`, filled by SQLite triggers, so edits
  made during a sync are never lost) and pulls pages; `AutoSync` debounces/periodically syncs and exposes a status;
  `HttpSyncTransport` and `AuthApiClient` (with a `TokenStore`, refresh-on-401) talk to this API.

## App (`app/`)

Expo SDK 58 / React Native 0.88, TypeScript, React Navigation 7 (native stack + bottom tabs).

```bash
cd app && npx expo start          # dev server (scan QR with a dev build / Expo Go, or press w for web)
npm test -w @gym/app              # Jest (jest-expo preset + @testing-library/react-native v14, async API)
npm run typecheck -w @gym/app     # tsc --noEmit (app uses TS 6 per Expo; core/backend use TS 7)
cd app && npx expo export --platform web --output-dir /tmp/expo-web-export   # web bundle build
```

Structure (`app/src/`): `App.tsx` (`AppRoot`, see below),
`navigation/` (`RootNavigator.tsx`, typed `types.ts`), `screens/` (one file per screen), `components/`
(`Button`, `ListItem`, `NumberStepper`, `Screen`, `AppText` – all ≥ 48dp touch targets, accessibility
role/label set, font scaling on), `theme/` (light/dark palettes, `useTheme()`, WCAG contrast test),
`i18n/` (`en.ts` strings + `t(key, params)`), `db/` (`ExpoSqliteDriver`, `openAppDatabase`,
`DatabaseProvider` / `useDb` / `useDbQuery` / `useDbMutation`), `utils/confirm.ts` (`confirmDestructive`).

Conventions:
- No hard-coded UI text: add keys to `src/i18n/en.ts` and use `t('key', { param })`.
- Reads: `useDbQuery(db => db.x.list(), [deps])`; writes: `const mutate = useDbMutation(); mutate(db => db.x.create(...))`
  (runs in a transaction and refreshes every `useDbQuery`).
- Destructive actions go through `confirmDestructive(title, message, onConfirm)`.
- Component tests inject an in-memory DB: `render(<AppRoot database={createTestDatabase()} />)`
  (`__tests__/testDb.ts`, node:sqlite via `@gym/core/node-sqlite`).
- Metro resolves `@gym/core` through Expo's automatic npm-workspace support; `metro.config.js` adds `.wasm`
  assets and COOP/COEP headers for expo-sqlite on web. Production web hosting must also send
  `Cross-Origin-Embedder-Policy: credentialless` and `Cross-Origin-Opener-Policy: same-origin`.

### Account, sync and configuration (app)

`AppRoot` = SafeArea → Theme (system, error screen only) → DatabaseProvider → `SettingsAppearance` (theme and
language from the stored settings) → `AccountProvider` → RootNavigator.

- `src/config.ts` reads build-time variables (Expo inlines `EXPO_PUBLIC_*`; copy `app/.env.example` to `app/.env`):

  | Variable | Meaning |
  | --- | --- |
  | `EXPO_PUBLIC_API_URL` | Backend base URL (default `http://localhost:3000`; use `https://` in production; Android emulator: `http://10.0.2.2:3000`) |
  | `EXPO_PUBLIC_APPLE_CLIENT_ID` | Enables "Sign in with Apple" on iOS; must be in the backend's `APPLE_CLIENT_IDS` (normally the bundle id) |
  | `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` / `_ANDROID_` / `_WEB_` | Enables "Sign in with Google" on that platform; must be in the backend's `GOOGLE_CLIENT_IDS` |

  Without these the Apple/Google buttons are hidden and email + password sign-in is used.
- `src/account/`: `AccountProvider` / `useAccount()` (auth client, user, sign in/up/out, password reset,
  delete account, sync status), `SecureTokenStore` (tokens in expo-secure-store; on web localStorage),
  `platformSignIn.ts` + `AppleSignInButton` / `GoogleSignInButton` (expo-apple-authentication,
  expo-auth-session ID-token flow), `connectivity.ts` (NetInfo), `authErrors.ts` (backend error code → text).
- Sync: one `AutoSync` (from `@gym/core`) runs only while signed in. Every `useDbMutation` write calls
  `DatabaseProvider.notifyChanged`, whose change listeners call `autoSync.notifyLocalChange()` (debounced
  sync); NetInfo drives `onConnectivityChange`; plus a 5-minute interval. Sync errors only change the status
  shown in Settings / Account (idle, syncing, offline, error, last sync, pending changes, "Sync now").
  Signing in to a different account than the one last synced re-queues all local data for upload.
  Conflicts (last-writer-wins losers) are listed under Settings → Sync conflicts.
- Sign out keeps all local data. Delete account calls `DELETE /me` (password re-entry for password accounts)
  and then `db.deleteAllLocalData()`.
- Export (Settings → Export data): workouts CSV and bodyweight CSV (`src/export/exportData.ts`), shared via
  expo-file-system + expo-sharing, or downloaded on web; signed in also the server JSON (`GET /sync/export`).
- Privacy policy screen (Settings → Privacy policy). The app contains no analytics, ads or crash-reporting SDK.
- Tests inject fakes: `<AppRoot database={db} account={{ authClient, syncTransport, connectivity, storage,
  autoSyncOptions }} />` (see `__tests__/accountHelpers.tsx`).

Limitations: see [Known limitations](#known-limitations).
