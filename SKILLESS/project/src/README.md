# Workout Log: gym workout tracker (app + backend)

Workout Log is a mobile app for iOS and Android for logging strength workouts. You build workout
templates from an exercise library and log sets with reps and weight. While you train, the app shows
what you did last time. It also gives statistics, a bodyweight graph and a progress prediction for each
exercise. The app works fully offline. An optional account backs up your data and syncs it between devices
through a small backend API.

This README covers the whole system. Each package also has its own README with details:
[`core/README.md`](core/README.md), [`backend/README.md`](backend/README.md), [`app/README.md`](app/README.md).
For operations (environments, TLS, backups, monitoring, releases, security checks), see
[`docs/OPERATIONS.md`](docs/OPERATIONS.md). For the privacy policy draft, see [`PRIVACY.md`](PRIVACY.md).

## Architecture

```
 ┌──────────────────────────── Phone (iOS / Android, Expo React Native) ───────────────────────────┐
 │  app/  screens (expo-router) ─► zustand store ─► StorageAdapter (AsyncStorage, 1 key / record)  │
 │          │                        │  every mutation = core op + recordLocalChange (dirty flag)   │
 │          │                        ▼                                                             │
 │          └──────────► @workout/core (pure TS): library, templates, workouts, history/prefill,   │
 │                       PRs, stats, 1RM, prediction, bodyweight, CSV, sync merge                  │
 │  sync/ SyncEngine + autoSync ──────────────┐   api/ ApiClient (bearer token in SecureStore)     │
 └────────────────────────────────────────────│────────────────────────────────────────────────────┘
                                              │ HTTPS  POST /api/v1/sync  (push + pull, seq cursor)
                                   ┌──────────▼──────────┐
                                   │ TLS reverse proxy   │  (nginx / Caddy / cloud LB, HSTS)
                                   └──────────┬──────────┘
 ┌────────────────────────────── backend/ (Node 26, Express 5) ─────────────────────────────────────┐
 │ auth (scrypt, opaque sessions, reset tokens, Apple/Google ID-token verify) · /me · /me/export   │
 │ sync routes ─► SyncRepository ─► @workout/core processPush / changesSince (same merge as client)│
 │ node:sqlite (WAL) ── sync payloads AES-256-GCM encrypted (key id + rotation) ── ON DELETE CASCADE│
 └─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Package | What it is | Stack | Tests |
|---|---|---|---|
| `core/` (`@workout/core`) | Domain logic shared by the app and the backend. No runtime dependencies. | TypeScript, CommonJS + `.d.ts` build | vitest: 13 files, 145 tests |
| `backend/` (`@workout/backend`) | REST API (`/api/v1`): auth, account, sync, export, deletion | Express 5, built-in `node:sqlite`, `jose`, `helmet` | vitest + supertest: 6 files, 58 tests |
| `app/` | Mobile app (iOS/Android, plus web preview) | Expo SDK 58, React Native 0.88, expo-router, zustand, react-native-svg | jest-expo + Testing Library: 18 suites, 154 tests |
| `scripts/` | `test-all.sh`, `backup-db.sh`, `restore-db.sh` | bash + node | `test-all.sh` runs everything |
| `.github/workflows/ci.yml` | CI pipeline (TR-11) | GitHub Actions | |

The test counts above are from 2026-11-17. An end-to-end test of the app client against the real backend
was being added in parallel (T-013), so the numbers will grow.

### Key technical decisions

- **Expo / React Native** (TR-2): one TypeScript codebase for iOS and Android. In this dev container it can be
  checked with `tsc`, Jest and a web export. Flutter and native apps were rejected: there is no SDK in the
  container, and native would mean two codebases.
- **Offline first** (TR-3, NFR-12/13): all data lives on the device in a persistent store, with one storage
  key per record. A workout session is written right away on every change, so nothing is lost if the app
  crashes. Other data is written after a 100 ms debounce and flushed when the app goes to the background.
  An account is optional (FR-31).
- **Shared core package** (NFR-32/33): the business rules are pure functions with injected clock and id
  generator, and they are fully unit-tested. The app imports `core/src` directly through Metro, Jest and
  tsconfig paths. The backend uses the built `dist/`.
- **Sync** (NFR-12/14/31): one round trip, `POST /sync`, pushes dirty records and pulls changes after a
  server-assigned per-user `seq` cursor. Conflicts are resolved per record. A fast-forward wins when the
  client saw the latest version (`baseSeq`). Otherwise the last writer wins by `updatedAt`, with a
  deterministic tie-break. The losing version is kept server-side as a conflict, so data is never silently
  dropped. Deletes are tombstones.
- **Prediction** (TR-6/7/8): an ordinary least-squares trend line over the top-set weight and the best
  estimated 1RM (Epley) per session, using the last 180 days. The weekly slope is clamped to ±2.5 % of the
  mean. It is shown only with at least 4 sessions spanning at least 14 days, and it is always labelled
  "Estimate". It sits behind a `Predictor` interface, so the model can be swapped without UI changes.
- **Backend**: a custom Express API (TR-4) instead of a backend-as-a-service, because a BaaS cannot be run
  or tested offline in the container. SQLite through `node:sqlite` needs no native build. Passwords are
  hashed with scrypt. Sessions are opaque tokens stored as SHA-256 hashes, with an idle timeout and
  revocation. Record payloads are encrypted with AES-256-GCM. Every user-owned table uses
  `ON DELETE CASCADE`.
- **Charts**: our own SVG charts on `react-native-svg`. Each series has a colour, a dash pattern and a
  marker shape, and each chart has a text summary and a "show as table" option (NFR-6).

## Prerequisites

- Node.js 26 (uses the built-in `node:sqlite`) and npm.
- To run on a phone: the Expo Go app or a development build, or EAS for store builds (see OPERATIONS.md).

## Install, run and test

The packages are separate npm projects, each with its own lockfile. `app` and `backend` depend on
`file:../core`. Install `core` first, because its `prepare` script builds `dist/` for the backend.

```bash
cd src/core    && npm ci && npm run typecheck && npm test
cd src/backend && npm ci && npm run typecheck && npm test
cd src/app     && npm ci && npm run typecheck && npm test
```

To run everything in one go (typecheck, tests and builds of all packages; `--install` forces `npm ci`;
`--web` also builds the web export):

```bash
bash src/scripts/test-all.sh [--install] [--web]
```

### Run the backend

```bash
cd src/backend
cp .env.example .env            # optional; the defaults work for development
npm run dev                     # tsx watch, port 3000, DB ./data/workout.dev.sqlite
# or: npm run build && npm start
curl localhost:3000/api/v1/health    # {"status":"ok","env":"development"}
```

Configuration comes only from environment variables (see `backend/.env.example` and the environments
table in [`docs/OPERATIONS.md`](docs/OPERATIONS.md)). In development, password reset links are printed to
the console instead of being emailed.

### Run the app and point it at the backend

```bash
cd src/app
EXPO_PUBLIC_API_URL=http://localhost:3000 npm start     # Expo dev server (QR code for Expo Go)
EXPO_PUBLIC_API_URL=http://localhost:3000 npm run web   # browser preview
```

The API base URL is resolved in this order: `expo.extra.apiUrl` in `app.json`, then `EXPO_PUBLIC_API_URL`
(read when the app is bundled), then `http://localhost:3000`. On a physical phone, use your computer's LAN IP,
for example `http://192.168.1.20:3000`. Release builds refuse plain `http://` to hosts other than loopback
(NFR-17), so production needs an `https://` URL.

### Web preview / static build

```bash
cd src/app && npm run export:web        # writes dist-web/
npx serve dist-web                      # or any static file server
```

The web build is a preview and test target only. The product is the iOS/Android app. On the web, the
session token is kept in `localStorage`, because browsers have no secure store.

### CI (TR-11)

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs these steps:

- `core`: install, typecheck, test, build.
- `backend`: typecheck, test, build, and `npm audit --omit=dev --audit-level=high`.
- `app`: typecheck, Jest, web export (uploaded as an artifact).

A commented-out job shows how to run EAS builds. **In a real repository this file belongs at
`<repo-root>/.github/workflows/`.** It sits under `src/` here only because of this project's rule that all
project files live under `src/`. Its paths assume the repository root is the parent of `src/`.

## Requirement traceability

Paths are relative to `src/`. "core test" refers to `core/test/*.test.ts`, "backend test" to
`backend/test/*.test.ts`, and app tests sit in the `__tests__` folders next to the code.

| Requirement | Implemented in | Tests |
|---|---|---|
| FR-1 library, search, filter | `core/src/library.ts` (37 exercises, 10 muscle groups); `app/src/screens/exercises/ExercisePickerScreen.tsx` | core `library.test.ts`; `ExercisePickerScreen.test.tsx` |
| FR-2 custom exercises | `core/src/library.ts`; picker "New exercise" form | `library.test.ts`; `ExercisePickerScreen.test.tsx` |
| FR-3/4/6 templates (create, reorder, add/remove, edit, duplicate, delete) | `core/src/templates.ts`; `app/src/screens/templates/*` | `templates.test.ts`; `TemplatesScreen.test.tsx`, `TemplateEditorScreen.test.tsx` |
| FR-5 planned sets, targets | `core/src/templates.ts`; `TemplateEditorScreen.tsx` | same |
| FR-7–FR-12 start, log sets, complete, times, finish/discard | `core/src/workouts.ts`; `app/src/screens/workout/*`, `app/src/features/workout/*` | `workouts.test.ts`; `ActiveWorkoutScreen.test.tsx`, `WorkoutHomeScreen.test.tsx` |
| FR-13 resume after close/restart | `app/src/store/appStore.ts`, `persistence.ts` (sessions written immediately) | `store/__tests__/appStore.test.ts` (simulated crash) |
| FR-14 save empty-started workout as template | `core/src/workouts.ts` `saveWorkoutAsTemplate`; `SaveTemplateForm.tsx` | `workouts.test.ts`; `ActiveWorkoutScreen.test.tsx` |
| FR-15 rest timer (Could) | `app/src/features/workout/restTimer.ts`, `RestTimerBanner.tsx` | `ActiveWorkoutScreen.test.tsx` |
| FR-16 notes (Could) | `core/src/workouts.ts`; `ExerciseCard.tsx`, `ActiveWorkoutScreen.tsx` | same |
| FR-17 history storage | `core/src/workouts.ts`, `history.ts`; store persistence | `history.test.ts`; `appStore.test.ts` |
| FR-18/19 last-time values + pre-fill | `core/src/history.ts` (`buildLastPerformanceIndex`, prefill); `useWorkoutInsights.ts`, `ExerciseCard.tsx` | `history.test.ts`; `ActiveWorkoutScreen.test.tsx` |
| FR-20 PR highlight (Could) | `core/src/records.ts`; `SetRow.tsx` PR badge | `records.test.ts`; `ActiveWorkoutScreen.test.tsx` |
| FR-21 browse/view/edit/delete past workouts | `app/src/screens/history/HistoryScreen.tsx`, `WorkoutDetailScreen.tsx` | `history.test.tsx` |
| FR-22 exercise history (Should) | `core/src/history.ts`; `ExerciseHistoryScreen.tsx` | `history.test.ts`; `history.test.tsx` |
| FR-23/24/25 workout count, durations, sets/reps (overall and per exercise) | `core/src/stats.ts`, `timeRange.ts`; `app/src/screens/stats/StatsScreen.tsx`, `components/charts/*` | `stats.test.ts` (incl. performance); `StatsScreen.test.tsx`, `charts.test.tsx` |
| FR-26 bodyweight log + graph | `core/src/bodyweight.ts`; `app/src/screens/bodyweight/BodyweightScreen.tsx` | `bodyweight.test.ts`; `BodyweightScreen.test.tsx` |
| FR-27 top set + est. 1RM progress | `core/src/stats.ts`, `oneRm.ts`; `StatsScreen.tsx` | `stats.test.ts`, `history.test.ts`; `StatsScreen.test.tsx` |
| FR-28/29 prediction, marked as estimate, minimum data | `core/src/prediction.ts`; `app/src/screens/stats/PredictionSection.tsx` | `prediction.test.ts`; `StatsScreen.test.tsx` |
| FR-30 time range | `core/src/timeRange.ts`; range selector in `StatsScreen.tsx`, `BodyweightScreen.tsx` | `stats.test.ts`; `StatsScreen.test.tsx` |
| FR-31 optional account, sign in/out, backup/sync | `backend/src/routes/auth.ts`; `app/src/account/*`, `app/src/sync/*`, `screens/account/AccountScreen.tsx` | backend `auth.test.ts`; `accountService.test.ts`, `syncEngine.test.ts`, `AccountScreen.test.tsx` |
| FR-32 password reset | `backend/src/routes/auth.ts`, `auth/tokens.ts`, `auth/mailer.ts`; AccountScreen reset flow | `password-reset.test.ts`; `AccountScreen.test.tsx` |
| FR-33 kg/lb | `core/src/units.ts`, `settings.ts`; `SettingsScreen.tsx`, `hooks/useWeightFormat` | `units.test.ts`; `SettingsScreen.test.tsx` |
| FR-34 export (CSV, JSON) | `core/src/csv.ts`; `backend/src/sync/routes.ts` (`GET /me/export`); `app/src/export/exportData.ts` | `csv.test.ts`; backend `sync.test.ts`; `AccountScreen.test.tsx` |
| FR-35 delete account + all data | `backend/src/routes/me.ts` (`DELETE /me`, cascade); `accountService.ts` | `me.test.ts`, `platform.test.ts` (cascade), `sync.test.ts`; `accountService.test.ts` |
| NFR-1/2/3/5 fast logging, large controls, empty states, undo/confirm | `SetRow.tsx` (steppers, copy last set), `theme/tokens` (48 dp, contrast), `components/Toast` (undo), `confirmAction` | screen tests; `theme/__tests__/contrast.test.ts` |
| NFR-4/6/7 light/dark, a11y, i18n | `app/src/theme/*`, `components/charts/ChartFrame.tsx`, `app/src/i18n/*` | `contrast.test.ts`, `charts.test.tsx`, `i18n.test.ts` |
| NFR-9/10 performance | memoised selectors, record-level persistence; single-pass stats, LTTB downsampling | `stats.test.ts` (12.5k sets under 200 ms); `StatsScreen.test.tsx` (624 workouts) |
| NFR-12/14/31 offline, conflicts, multi-device | `core/src/sync.ts`; `backend/src/sync/*`; `app/src/sync/*` | core `sync.test.ts` (two-device simulations); backend `sync.test.ts`; `syncEngine.test.ts` |
| NFR-13 no data loss | sessions persisted immediately; background flush | `appStore.test.ts` |
| NFR-15/16 backups, availability | `scripts/backup-db.sh`, `scripts/restore-db.sh`; `docs/OPERATIONS.md` | backup/restore tested manually against a running server (T-014 note) |
| NFR-17 TLS | proxy termination; `requireHttps` + HSTS in `backend/src/app.ts`; app `api/config.ts` refuses http in release | backend `platform.test.ts`; `api/__tests__/client.test.ts` |
| NFR-18 encryption at rest | `backend/src/lib/dataCipher.ts` (AES-256-GCM, key ids, rotation) | backend `sync.test.ts` |
| NFR-19/22 passwords, sessions | `backend/src/auth/password.ts`, `sessions.ts` | `auth.test.ts` |
| NFR-20 Apple/Google sign-in | `backend/src/auth/social.ts` (JWKS verify); app flow with injectable providers | `social.test.ts` (local JWKS, RS256). **Partial:** native providers not wired |
| NFR-21 per-user authorisation | `auth/middleware.ts`; `(user_id, …)` keys in all queries | `sync.test.ts`, `me.test.ts` (cross-user tests) |
| NFR-23 dependency and security checks | CI `npm audit`; checklist in `docs/OPERATIONS.md` | audit results in OPERATIONS.md |
| NFR-24/25/26/27 GDPR | `PRIVACY.md`; in-app `screens/account/PrivacyScreen.tsx`; export and deletion; no analytics SDK; EU hosting requirement in OPERATIONS.md | `AccountScreen.test.tsx` (privacy screen) |
| NFR-28, TR-13 store guidelines, beta | release process in `docs/OPERATIONS.md` | not verifiable in container |
| NFR-32/33 modular, tested, replaceable | `core/` (library data, `Predictor` interface) | 145 core tests |
| NFR-34 scaling | stateless API except SQLite and the in-memory rate limiter; path described in OPERATIONS.md | — |
| NFR-35 logging/monitoring | `backend/src/lib/logger.ts` (JSON, redaction, request id), error handler | `platform.test.ts` |
| TR-1/TR-4 app + backend + DB + API | `app/`, `backend/` | all |
| TR-3 local DB + background sync | `app/src/store/*`, `app/src/sync/autoSync.ts` | `appStore.test.ts`, `syncEngine.test.ts` |
| TR-5–TR-8 statistics and prediction | `core/src/stats.ts`, `prediction.ts` (on device) | `stats.test.ts`, `prediction.test.ts` |
| TR-9 retention/deletion | cascade deletion; backup retention (`backup-db.sh`, 30 days) | `platform.test.ts`, `me.test.ts` |
| TR-10 deleting a template keeps workouts | sessions copy template data; `core/src/templates.ts` | `templates.test.ts`, `csv.test.ts` |
| TR-11 automated build and test | `.github/workflows/ci.yml`, `scripts/test-all.sh` | `test-all.sh` passes locally |
| TR-12 dev/test/prod environments | `backend/src/config.ts`, `.env.example`; OPERATIONS.md | `platform.test.ts` (config) |

## Known limitations

- **No device runs in the dev container.** The app was verified with typecheck, Jest, web export and an Android
  bundle export. Native behaviour (AsyncStorage on a device, background flush, share sheet, secure store) is
  untested on hardware. No usability study with real gym-goers was done (acceptance criterion 5).
- **Apple/Google sign-in (NFR-20) is only partly done.** Backend verification and the app flow exist, but the
  native ID-token providers (`expo-apple-authentication`, Google Sign-In) and store credentials are not set up,
  so the buttons are disabled.
- **Sync conflicts** are kept on the server, and the app shows how many there are. There is no screen to view
  or resolve them yet. The API exists (`GET /sync/conflicts`, `POST /sync/conflicts/:key/resolve`).
- **Production email** has no provider. `UnconfiguredMailer` drops reset emails, so a `Mailer` adapter
  (SMTP or a mail API) must be added before launch.
- **Scaling:** SQLite and the in-memory rate limiter limit the backend to one instance (see OPERATIONS.md for
  the path to Postgres and Redis).
- **UI gaps:** there is no native date/time picker (history times use ±15 min steppers, bodyweight dates are
  typed as `YYYY-MM-DD`), SVG axis labels don't scale with the OS font size (the table view does), there is no
  UI to edit or delete custom exercises, and the rest timer has no notification or vibration.
- **Storage:** AsyncStorage on Android has a default limit of about 6 MB. Years of data may need a larger limit
  or a SQLite `StorageAdapter` (the interface is ready).
- **Dependencies:** `npm audit` reports advisories in Expo/Metro build tooling (`picomatch`, `minimatch`,
  `glob`). The fixes need breaking SDK changes (see OPERATIONS.md, "Dependency audit"). Core and backend have
  0 advisories.
- `PRIVACY.md` is a **draft** that needs legal review and the controller's details.
