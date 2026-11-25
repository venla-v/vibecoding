# Requirements comparison: Gym Workout App (MAXSKILLS build)

Compared: `workoutapp_requirementsdocument.md` (Nov 16, 2026) and the code base in `src/`.
Date of comparison: 2026-11-25.

---

## 0. How this comparison was done

1. Read the whole requirements document and listed every ID: FR-1 – FR-35, NFR-1 – NFR-35, TR-1 – TR-13, the data model (§5.3) and acceptance criteria AC-1 – AC-6 (§7).
2. Read all hand-written source files in full:
   - `src/packages/core/src/*`: domain logic (models, exercises, templates, sessions, history, stats, prediction, CSV, sync merge, units).
   - `src/server/src/*`: Express 5 + `node:sqlite` backend (auth, sync, export, account deletion, mailer, config).
   - `src/app/src/**`: Expo / React Native app (screens, components, charts, data layer, sync client, i18n, theme).
   - All unit, component and end-to-end tests, READMEs, `app.json`, the CI workflow and the Playwright config.
3. Ran everything that can run in this container:

| Check | Command | Result |
| --- | --- | --- |
| Core unit tests (vitest) | `cd src/packages/core && npx vitest run` | **79 / 79 passed** (10 files) |
| Server tests (vitest + supertest) | `cd src/server && npx vitest run` | **34 / 34 passed** (2 files) |
| App component tests (jest-expo + RNTL) | `cd src/app && npx jest` | First, cold-cache run: **3 failed** (5 s timeouts in `workoutScreens`, among others). Two re-runs (parallel and `--runInBand`): **98 / 98 passed** |
| Type check, all workspaces | `cd src && npm run typecheck` | **Clean** (core, server, app) |
| Browser end-to-end (Playwright, Chromium, 390×844) | `cd src/e2e && npx playwright test` | Chromium was not installed, so the first run failed on launch. After `npx playwright install chromium`: **5 / 5 passed** |
| Dependency audit (production deps) | `cd src && npm audit --omit=dev` | **3 moderate** (minimatch ReDoS via `@expo/fingerprint` → `expo`); e2e package: 0 |

In total, **216 automated tests** pass (79 + 34 + 98 + 5). Native iOS and Android builds could not be run here (no simulator), so anything that needs a real device is marked "not verifiable".

**Status legend**

| Status | Meaning |
| --- | --- |
| ✅ Implemented | Implemented as the requirement states and backed by code and tests |
| 🟡 Partly | Some of the requirement is implemented, or it is only documented or configured rather than built |
| ❌ Not implemented | No implementation |
| ⚪ Not verifiable | Depends on real devices, deployment, store review or user testing |

---

## 1. Summary

The build is a TypeScript npm-workspaces monorepo with three parts:

- `@workout/core`: pure domain logic, with no UI or I/O.
- `@workout/server`: Express 5 API on SQLite.
- `@workout/app`: Expo SDK 58 / React Native 0.88 app with a web export.

All **35 functional requirements** are implemented, including the Should and Could items: rest timer, notes, personal-best highlight, save-as-template, CSV export. The core user journey is covered by browser end-to-end tests, including "offline workout on device A appears on device B". Most gaps are non-functional or operational: no Apple/Google sign-in, no server-side encryption at rest, no store distribution, and TLS, backups and EU hosting that are only described in a README. I also found a few functional defects inside otherwise-implemented features (section 4.2).

| Category | Total | ✅ Implemented | 🟡 Partly | ❌ Not implemented | ⚪ Not verifiable |
| --- | --- | --- | --- | --- | --- |
| Functional (FR) | 35 | 35 | 0 | 0 | 0 |
| Non-functional (NFR) | 35 | 13 | 17 | 3 | 2 |
| Technical (TR) | 13 | 8 | 4 | 1 | 0 |
| Acceptance criteria (§7) | 6 | 2 | 2 | 0 | 2 |

By priority, all **28 Must**, all **4 Should** (FR-5, FR-14, FR-22, FR-34) and all **3 Could** functional requirements (FR-15, FR-16, FR-20) are implemented. *(FR priorities: Must = FR-1–4, 6–13, 17–19, 21, 23–33, 35; Should = FR-5, 14, 22, 34; Could = FR-15, 16, 20.)*

---

## 2. Features implemented successfully as stated in the requirements

### 2.1 Exercises and workout templates (FR-1 – FR-6)

| ID | Prio | Status | Evidence | Notes |
| --- | --- | --- | --- | --- |
| FR-1 | Must | ✅ | `core/src/builtInExercises.ts` (29 exercises, 9 muscle groups, 2–4 each); `searchExercises()` in `core/src/exercises.ts`; `app/src/components/ExerciseSearchList.tsx` (search box + muscle-group chips) | Listed by name and muscle group only, with no instructions or images. Search is case-insensitive substring. Tests: `exercises.test.ts`, `templateScreens.test.tsx` |
| FR-2 | Must | ✅ | `createCustomExercise()` (rejects empty and duplicate names, case-insensitive); custom form in `ExerciseSearchList`; inline "Create '…'" from the picker when a search has no match | Custom exercises can also be deleted (tombstone); built-ins cannot |
| FR-3 | Must | ✅ | `TemplateListScreen` → name → `TemplateEditScreen` → "Add exercise" → `ExercisePickerScreen` (mode `template`) | Empty names are rejected (`TemplateValidationError`) |
| FR-4 | Must | ✅ | `addTemplateExercise`, `removeTemplateExercise`, `moveTemplateExercise` in `core/src/templates.ts`; Up/Down/Remove buttons in `TemplateEditScreen` | Reordering uses Up/Down buttons, not drag and drop |
| FR-5 | Should | ✅ | `setTemplateExercisePlan()` (planned sets, target reps, target weight; validated non-negative); `PlanFields` in `TemplateEditScreen` | Target weight is entered in the user's unit and stored in kg. The plan pre-fills sets when there is no history (`mkSessionExercise` in `core/src/session.ts`) |
| FR-6 | Must | ✅ | `renameTemplate`, `duplicateTemplate` ("(copy)"), `deleteTemplate` (tombstone, with confirmation) | e2e `template-typing.spec.ts` covers typing in plan fields |

### 2.2 Running a workout (FR-7 – FR-16)

| ID | Prio | Status | Evidence | Notes |
| --- | --- | --- | --- | --- |
| FR-7 | Must | ✅ | `startWorkout()`; `WorkoutHomeScreen` ("Start empty workout" / per-template "Start workout"); "Start" in `TemplateListScreen` | Only one active session at a time. An existing one is resumed rather than duplicated |
| FR-8 | Must | ✅ | `addSessionExercise`, `removeSessionExercise` (with confirmation), `moveSessionExercise`; `ExerciseCard` Move up/Move down/Remove; "Add exercise" → picker | Works the same for template and empty workouts |
| FR-9 | Must | ✅ | `addSet` (copies the previous set's values), `updateSet` (validates integer reps ≥ 0 and weight ≥ 0), `removeSet`; `SetRow` in `ExerciseCard.tsx` | Decimal comma and dot are both accepted (`parseNumberInput`). Invalid partial input never overwrites the stored value |
| FR-10 | Must | ✅ | `toggleSetCompleted`; "Log" / "✓ Done" toggle button | Completion is shown with a check mark as well as colour |
| FR-11 | Must | ✅ | `startedAt` set by `startWorkout`, `endedAt` by `finishWorkout`, duration by `sessionDurationMs`; live "Elapsed" clock on `ActiveWorkoutScreen` | Times come from timestamps, so backgrounding the app does not skew them |
| FR-12 | Must | ✅ | `finish()` / `discard()` in `ActiveWorkoutScreen.tsx` | Discard asks for confirmation. Finish asks only when some sets are not completed. A discarded session becomes a tombstone (`deleted: true`) |
| FR-13 | Must | ✅ | `Repository.upsertMany` writes each change straight to AsyncStorage (`repository.ts:91`); `WorkoutHomeScreen` shows "Workout in progress / Resume" | Tested in jest ("survives a restart") and e2e `resume.spec.ts` (page reload) |
| FR-14 | Should | ✅ | `sessionToTemplate()`; after finishing an empty workout, `ActiveWorkoutScreen` offers "Save as template" (`ActiveWorkoutScreen.tsx:81`) | Offered only at finish time and only for workouts started without a template. Planned sets = number of logged sets |
| FR-15 | Could | ✅ | Rest timer in `ActiveWorkoutScreen`: starts when a set is completed, 90 s default, −15 s / +15 s / Skip, on/off toggle stored in settings | Visual only: no sound, vibration or notification when the rest ends, and the timer is not persisted across an app restart |
| FR-16 | Could | ✅ | `setSessionNote`, `setExerciseNote` (max 500 chars); note fields on the workout and on each exercise card | Notes are shown and editable in history and included in the CSV |

### 2.3 History and previous results (FR-17 – FR-22)

| ID | Prio | Status | Evidence | Notes |
| --- | --- | --- | --- | --- |
| FR-17 | Must | ✅ | `WorkoutSession` model (exercises → sets with reps, weightKg, completed; start/end; note; templateId); stored locally and synced | — |
| FR-18 | Must | ✅ | `getPreviousPerformance()`; "Last time: 8 × 60 kg, 8 × 62.5 kg" in `ExerciseCard` | Uses completed sets from the most recent finished session, or all of its sets if none were marked completed. Verified by e2e `journey.spec.ts` |
| FR-19 | Must | ✅ | `mkSessionExercise()` pre-fills reps and weight set by set from last time (plan targets when there is no history) | e2e checks the pre-filled values on the second workout |
| FR-20 | Could | ✅ | `personalBests()`, `detectNewBests()`; "New best: weight, reps, e1RM" shown under a completed set | Uses text as well as colour. Never shown for a first-ever exercise |
| FR-21 | Must | ✅ (defect, §4.2) | `HistoryListScreen` (newest first) → `SessionDetailScreen`: view; Edit (reps/weight, add/remove sets, note) → Save/Cancel; Delete with confirmation | See §4.2: sets added during a history edit cannot be marked completed. Start/end time and the list of exercises cannot be edited in the UI |
| FR-22 | Should | ✅ | `ExerciseHistoryScreen` (every session with the exercise, newest first; best set and e1RM per session; all-time best) | Reachable only by tapping an exercise name inside a past workout. There is no direct entry from a list of exercises |

### 2.4 Statistics and progress prediction (FR-23 – FR-30)

| ID | Prio | Status | Evidence | Notes |
| --- | --- | --- | --- | --- |
| FR-23 | Must | ✅ | `workoutCountTotal`, `workoutCountSeries` (zero-filled buckets: day/week/month); `StatsHomeScreen` bar chart plus "Workouts in this period: N" | — |
| FR-24 | Must | ✅ | `durationSeries` → "Workout duration (minutes)" line chart | One point per session, not aggregated |
| FR-25 | Must | ✅ | `volumeSeries(…, exerciseId?)`; "Sets per …" / "Reps per …" bar charts with an "All exercises" filter or a single exercise | Counts **completed** sets only |
| FR-26 | Must | ✅ | `upsertBodyweight` (one entry per date, 20–500 kg validation), `deleteBodyweight`, `bodyweightSeries`; `BodyweightScreen` with form, line chart and entry list | Date is a free-text `YYYY-MM-DD` field (defaults to today), not a date picker |
| FR-27 | Must | ✅ | `exerciseProgress()` (top-set weight and Epley e1RM per session); `ExerciseProgressScreen` "Top set and estimated 1RM" chart (two series, different marker shapes) | — |
| FR-28 | Must | ✅ | `predictExerciseProgress()` → `linearTrendPredictor` for **both** e1RM and top set; dashed fitted + projected lines at +4/8/12 weeks, values and trend per week | — |
| FR-29 | Must | ✅ | Prediction shown only when there are at least 4 sessions over at least 14 days (`MIN_SESSIONS`, `MIN_SPAN_DAYS`); bold "Estimate — based on your past results, not training or medical advice"; series labelled "— estimate" | When data is insufficient, the screen explains what is needed |
| FR-30 | Must | ✅ | `RangeSelector` (Week, Month, 6 months, Year, All time) on Stats home, Exercise progress and Bodyweight | The prediction chart always uses the full history, and the UI says so |

### 2.5 Account and settings (FR-31 – FR-35)

| ID | Prio | Status | Evidence | Notes |
| --- | --- | --- | --- | --- |
| FR-31 | Must | ✅ | App works with no account (local AsyncStorage). `AccountScreen`: register (requires privacy consent), sign in, sign out (optionally wiping local data, with protection against losing unsynced changes); `SyncContext` + `syncService` | e2e `offline-sync.spec.ts`: two browser contexts behave as two devices |
| FR-32 | Must | ✅ | `POST /api/auth/password-reset/request` + `/confirm` (single-use hashed token, 30 min expiry, all sessions revoked); "Forgot password?" flow in the app | Development: the code is printed to the server console. Production: SMTP via nodemailer (`SMTP_URL`, `MAIL_FROM` required). Real email delivery was not tested |
| FR-33 | Must | ✅ | `setUnit` in `AppDataContext`; kg/lb buttons in `SettingsScreen`; `toDisplayWeight` / `fromDisplayWeight` (stored in kg, full precision) | kg is the default, as §2.4 requires |
| FR-34 | Should | ✅ | `exportWorkoutsCsv`, `exportBodyweightCsv` (formula-injection guard); `saveCsvFiles` (web download / native share sheet); server `GET /api/export?format=json|csv` | Works offline without an account. The local CSV leaves out templates, custom exercises and settings |
| FR-35 | Must | ✅ | `DELETE /api/account` (password required; deletes records, conflicts, sessions, reset tokens, user in one transaction); the app then clears local data | e2e `export-delete.spec.ts` deletes the account, then shows that signing in again fails and the device is empty |

### 2.6 Non-functional requirements that are met

| ID | Status | Evidence |
| --- | --- | --- |
| NFR-1 Few taps per set | ✅ | Pre-filled sets need one tap ("Log" → "Done"). e2e `journey.spec.ts` asserts ≤ 3 taps |
| NFR-5 Confirm destructive actions | ✅ | `confirmAction()` before: discard workout, delete workout, delete template, remove exercise from workout, delete custom exercise, delete bodyweight entry, delete local data, sign out, delete account. Tests assert that cancelling keeps the data |
| NFR-7 English, extensible i18n | ✅ | `t()` with one JSON file per area (`i18n/en/*.json`), parameter interpolation, warning on missing keys. Minor hard-coded strings in §4.4 |
| NFR-12 Offline + automatic sync | ✅ | Local-first repository. Sync runs on sign-in/app start, 5 s after local writes, when the app returns to the foreground, and retries every 5 min on error. A failed sync leaves local data untouched (tested) |
| NFR-13 No data loss on crash | ✅ | Every change is written through to storage as it happens, writes are serialised, and a corrupted collection is backed up to `…:corrupt` instead of being overwritten (`repository.test.ts`) |
| NFR-14 Predictable conflicts | ✅ | Last-writer-wins on `updatedAt` with a deterministic tie-break (`mergeRecords`). The losing version is logged on the server (`conflicts` table, included in the JSON export) and on the client (Account → "Sync conflicts" → "Restore this version") |
| NFR-21 Users access only their own data | ✅ | Every data route uses the `authed` middleware (Bearer token, SHA-256-hashed in the DB), and all SQL is scoped by `user_id`. Server tests cover cross-user isolation and invalid input |
| NFR-22 Session expiry and revocation | ✅ | 30-day idle timeout (configurable) and 90-day absolute lifetime; logout; password change revokes all other sessions; password reset revokes all sessions |
| NFR-25 Personal/health data | ✅ | Explicit consent checkbox at registration naming health-related data; data collected only for the log and sync |
| NFR-26 Analytics/crash reports without PII | ✅ | There are no analytics or crash SDKs. `logError` logs only a context tag and the error message; the server request log has no bodies, queries or emails; mail failures are logged without the address |
| NFR-31 Data on any signed-in device | ✅ | Cursor-based pull of all collections; e2e device A → device B |
| NFR-32 Modular, tested core | ✅ | Pure `@workout/core` package with 79 tests covering logging, history, stats, prediction, sync merge, CSV and units, plus 34 server, 98 app and 5 e2e tests |
| NFR-33 Library and prediction replaceable | ✅ | Exercise library is one data table (`builtInExercises.ts`); prediction sits behind a `Predictor` interface passed to `predictExerciseProgress` |

### 2.7 Technical requirements that are met

| ID | Status | Evidence |
| --- | --- | --- |
| TR-1 App + backend + DB + API | ✅ | `src/app` (Expo), `src/server` (Express REST API), SQLite DB |
| TR-2 Cross-platform framework | ✅ | Expo / React Native, one code base for iOS, Android and web. The choice is documented in `app/README.md` |
| TR-5 Stats from stored data; prediction on device | ✅ | All stats and the prediction are computed on the device from local sessions (`core/src/stats.ts`, `prediction.ts`) |
| TR-6 Simple, explainable method | ✅ | Ordinary least-squares trend line, fitted separately to e1RM and to top-set weight; slope shown as "+x kg per week" |
| TR-7 Minimum history | ✅ | ≥ 4 sessions and ≥ 14 days (`prediction.test.ts`, `statsScreens.test.tsx`) |
| TR-8 Replaceable method | ✅ | `Predictor` interface; the UI only consumes `PredictionResult` |
| TR-9 Retention and deletion | ✅ | Data kept until the user deletes it; account deletion removes every server row for the user (`ON DELETE CASCADE` plus explicit deletes) |
| TR-10 Deleting a template keeps workouts | ✅ | Templates are tombstoned and sessions keep their own exercise data. Tested in `templateScreens.test.tsx` ("deletes without touching sessions (TR-10)") |

### 2.8 Data model (§5.3)

| Entity | Required contents | Implemented (`core/src/models.ts`) | Status |
| --- | --- | --- | --- |
| User | Account details, settings (units, preferences) | Server `users` (email, scrypt hash, created_at); `Settings` record (unit, restTimerSeconds), synced | ✅ |
| Exercise | Name, muscle group, equipment, built-in/custom | `name`, `muscleGroup`, `equipment?`, `builtIn` | ✅ |
| Workout template | Name, ordered exercises, planned sets | `name`, ordered `exercises[]` with `plannedSets?`, `targetReps?`, `targetWeightKg?` | ✅ |
| Workout session | Date, start/end, notes, template used | `startedAt`, `endedAt?`, `note?`, `templateId?`, `status` | ✅ |
| Set | Exercise, order, reps, weight, completed | Nested under `SessionExercise` (exercise and order come from position); `reps`, `weightKg`, `completed` | ✅ |
| Bodyweight entry | Date, weight | `date` (YYYY-MM-DD), `weightKg` | ✅ |

All records carry `id`, `updatedAt` and an optional `deleted` tombstone for sync.

### 2.9 Scope, assumptions and constraints (§1.2, §2.2, §2.4)

| Item | Status | Notes |
| --- | --- | --- |
| In-scope features (§1.2) | ✅ | Templates, logging, history, statistics, prediction and optional accounts are all present |
| Out-of-scope items not built (§1.2, §6) | ✅ | No social, coaching, nutrition, wearables, supersets or cardio |
| One user role (§2.2) | ✅ | No admin role |
| Manual logging (§2.4) | ✅ | — |
| kg default, lb setting (§2.4) | ✅ | — |
| Prediction is an estimate, not advice (§2.4) | ✅ | Disclaimer text on screen |
| Free app, no paid features (§2.4) | ✅ | — |
| GDPR (§2.4) | 🟡 | See NFR-24 / NFR-27 |
| iOS and Android released together (§2.4) | ⚪ | No store builds exist |

---

## 3. Features not implemented successfully as stated in the requirements

### 3.1 Functional requirements

Every FR is implemented. The functional problems are defects or limitations *inside* implemented features; they are listed in §4.2. The most significant are:

- **FR-21:** sets added while editing a past workout cannot be marked completed, so they never count in statistics.
- **FR-22:** the single-exercise history is hard to find.
- **FR-34:** the CSV export leaves out templates and custom exercises.

### 3.2 Non-functional requirements

| ID | Status | What is missing or deviates |
| --- | --- | --- |
| NFR-2 One-handed use, contrast | 🟡 | Every button and input is at least 48 pt and the text colours pass WCAG AA (`theme.test.ts`). However, the primary workout actions (Finish / Discard / Rest timer) sit at the **top** of a long scrolling screen, with no bottom action bar for thumbs. Not tested on a phone |
| NFR-3 Usable without instructions | 🟡 / ⚪ | Empty states explain what to do, and the e2e journey needs no account. No usability test with real users was done (see AC-5) |
| NFR-4 Platform conventions, light/dark | 🟡 | Light/dark follows the system (`userInterfaceStyle: automatic`, `useTheme`). The native stack and bottom tabs follow the platforms. **Deviation:** the tab bar has no icons (`tabBarIcon: () => null`, `RootNavigator.tsx:71`), which is unusual on both iOS and Android. The error fallback screen is hard-coded light. Not checked on devices |
| NFR-6 Accessibility (WCAG 2.1 AA) | 🟡 | Strong basics: roles and labels on all controls, header roles, live regions, `allowFontScaling` kept, check marks instead of colour alone, chart summaries for screen readers and "Show as table". **Gaps:** one chart palette colour has < 3:1 contrast on white (admitted in a code comment, with the table view as the workaround); the template plan error text has no colour style (`TemplateEditScreen.tsx:50`), so it uses the default text colour, which may be unreadable in dark mode; some accessibility labels are hard-coded English (§4.4). No screen-reader test on a device |
| NFR-8 Startup time | ⚪ | Not measurable without a device. Startup loads 5 JSON collections from AsyncStorage |
| NFR-9 Instant logging/navigation | 🟡 | History lookups are memoised and writes are queued. However, **every edit rewrites the whole `sessions` collection as one JSON string** (`repository.ts:91`), including on each keystroke in a reps/weight field. With years of history this means writing megabytes per keystroke. Not measured on a device |
| NFR-10 Fast stats with years of data | 🟡 | A component test renders 600 sessions (about 3 years) in under 1 s in jest/Node. Not measured on a mid-range phone |
| NFR-11 Low battery/data use | 🟡 | Sync is debounced (5 s), retries only every 5 min on error, and does not poll when idle. Only changed records are pushed and only changed records are pulled (by cursor). The active-workout screen re-renders every second for the clock. Not measured |
| NFR-15 Server backups | 🟡 | Only **documented**: `server/README.md` gives a manual `sqlite3 .backup` command and says "restore = put the file back". No scheduled backup and no restore test |
| NFR-16 High availability, maintenance notices | ❌ | Nothing beyond `GET /api/health`: no redundancy and no maintenance-notice mechanism. Single SQLite process |
| NFR-17 TLS everywhere | 🟡 | Not done in code. The README says to terminate HTTPS at a reverse proxy. The app's default API URL is `http://localhost:8787` and nothing in the app enforces `https://` |
| NFR-18 Encryption at rest | ❌ | Not implemented. The README only says to "keep `DB_PATH` on an encrypted volume". Record data is plain JSON in SQLite |
| NFR-19 No plain-text passwords; proven auth solution | 🟡 | Passwords are hashed with salted scrypt (N=16384) and compared in constant time, which meets the first half. The second half ("a proven authentication solution is used") is not met: authentication, sessions, reset and rate limiting are **hand-written** rather than built on an established auth provider or library. The construction is careful, but it is custom |
| NFR-20 Sign in with Apple / Google | ❌ | Not implemented. Email and password only |
| NFR-23 Dependencies current; OWASP check | 🟡 | Dependencies are recent (Expo 58, RN 0.88, Express 5). `npm audit --omit=dev` reports **3 moderate** issues (minimatch ReDoS through `expo`). There is no evidence of an OWASP Mobile Top 10 review. Positives: rate limiting, `nosniff`, `no-referrer`, `Cache-Control: no-store`, a 5 MB body limit, a CSV formula-injection guard, and the token kept in SecureStore on native |
| NFR-24 GDPR | 🟡 | Present: an in-app privacy policy (8 sections, legal bases Art. 6(1)(b) and 9(2)(a)), required consent, CSV export, local deletion and account deletion. **Gaps:** the policy's contact is the placeholder `privacy@example.com`; the policy is in-app only, not published (AC-6); the server's full JSON export (the GDPR "access" copy, including the conflict log) exists in the API (`api.exportData`) but **no screen uses it**; the policy states EU storage and encrypted transport as fact, but deployment does not guarantee either |
| NFR-27 EU data location | 🟡 | Documentation only ("host in an EU region") |
| NFR-28 App Store / Play guidelines | ⚪ | No store builds or review. Note that Apple requires Sign in with Apple when other third-party logins are offered; that does not apply yet because there are none (NFR-20) |
| NFR-29 Latest iOS/Android | 🟡 / ⚪ | Expo SDK 58 targets current OS versions, but no native build was made or run. Verified only through the web export |
| NFR-30 Screen sizes/orientations | 🟡 | `orientation: default`, `supportsTablet`, flex-wrap rows, charts that measure their own width. Tested only at 390×844 (e2e) |
| NFR-34 Backend scales | 🟡 | The app would need no changes (stateless Bearer API). The server would not scale out as built: single-file SQLite, an in-process rate limiter (noted in the code as a "shortcut"), and `MAX(seq)+1` per user inside a local transaction |
| NFR-35 Error logging and monitoring | 🟡 | Server: structured JSON request and error logs. App: `ErrorBoundary` + `logError` to the console. No monitoring, alerting or crash-reporting service, so problems on users' phones would not be seen |

### 3.3 Technical requirements

| ID | Status | What is missing or deviates |
| --- | --- | --- |
| TR-3 Local database + background sync | 🟡 | Local storage is **AsyncStorage key-value with one JSON blob per collection**, not a database. The `KeyValueStorage` interface is meant to allow swapping in SQLite later. Sync runs while the app is open (debounced, on foreground); there is no OS background task when the app is closed |
| TR-4 Backend meets §4 security/privacy | 🟡 | Custom API chosen (allowed), but NFR-17, NFR-18, NFR-20 and NFR-27 are not met in code (see above) |
| TR-11 Automated builds and tests | 🟡 | `src/.github/workflows/ci.yml` runs `npm ci`, `npm test` and `npm run typecheck`. It sits under `src/`, so GitHub will **not run it** until it is moved to the repository root (the file says so itself). The e2e suite and the web export are not part of CI |
| TR-12 Dev / test / prod environments | 🟡 | `NODE_ENV` = development \| test \| production changes the DB path, CORS (required in prod), mailer (SMTP required in prod) and logging. No environments are actually provisioned |
| TR-13 App Store + Google Play, beta testing | ❌ | No EAS/store configuration, no signing, no beta channel |

### 3.4 Acceptance criteria (§7)

| # | Criterion | Status | Evidence / gap |
| --- | --- | --- | --- |
| AC-1 | All Must requirements implemented and verified by testing | 🟡 | All Must **FRs** are implemented and covered by unit, component or e2e tests. The NFRs carry no priority; if they all count as Must, then NFR-16, NFR-18 and NFR-20 are not implemented and several more are only partly met |
| AC-2 | Create template → workout offline → see results in history and stats after syncing | ✅ | e2e `offline-sync.spec.ts` (device A offline → sync → device B sees History "2 exercise(s) · 4 sets" and Stats "Workouts in this period: 1") |
| AC-3 | Previous results shown correctly when repeating an exercise | ✅ | e2e `journey.spec.ts` ("Last time: 8 × 60 kg, 8 × 62.5 kg", pre-filled values) |
| AC-4 | No open critical/high bugs or security issues | ⚪ | No critical or high audit findings (3 moderate). No external security review. The defects in §4.2 are medium or low severity |
| AC-5 | Usability test with real gym-goers | ⚪ | Not done (cannot be done in this environment) |
| AC-6 | Privacy policy published; export and deletion work end to end | 🟡 | Export and deletion are verified end to end (e2e `export-delete.spec.ts`). The privacy policy exists only inside the app, with a placeholder contact address, and is not published |

---

## 4. Other observations

### 4.1 Strengths

- **Clean architecture.** All business rules live in a pure, framework-free `@workout/core` package that both the app and the server use (the server reuses `mergeRecords` and `exportWorkoutsCsv`). Screens are thin.
- **Careful sync design.**
  - Tombstones for deletes.
  - A per-user monotonic `seq` cursor instead of timestamps, so clock skew does not matter.
  - Server-side validation of every pushed record, including rejecting `updatedAt` more than 24 h in the future.
  - Conflict logs on both sides and a one-tap "Restore this version".
  - Signing out with "remove data" refuses to wipe unsynced changes unless the user confirms a second time.
- **Security hardening goes beyond the brief.**
  - Hashed session and reset tokens.
  - Constant-time password checks that also run for unknown emails, so timing does not reveal whether an account exists.
  - Reset emails sent fire-and-forget, so the response time does not reveal it either.
  - Rate limiting per IP and per IP+email.
  - The production mailer never falls back to logging reset tokens.
  - The server refuses to start in production without CORS origins.
- **Accessibility is designed in.** 48 pt targets, labels that include the set number and exercise name, chart summaries for screen readers, a table view for every chart, different marker shapes per series, and a test asserting WCAG AA text contrast.
- **Thorough testing.** 216 automated tests across four layers, including real-browser e2e tests of the acceptance journeys (AC-2, AC-3, AC-6) and of restart resilience (FR-13).
- **Robust input handling.** Comma or dot decimals, partial input such as "82," kept without overwriting stored values, lb values stored at full kg precision so they do not drift, and validated bodyweight and date input.

### 4.2 Defects and limitations inside implemented features

| # | Area | Observation | Impact |
| --- | --- | --- | --- |
| 1 | FR-21 / FR-25 / FR-27 | In history edit mode, "Add set" creates a set with `completed: false` (`core/src/session.ts:19`, `addSet` line 65). `SetEditor` has **no completed toggle**, so the set can never be marked done. Statistics, progress and personal bests count completed sets only, so a set added to a past workout is **silently ignored** everywhere except the detail view and the CSV | Medium: retroactive corrections do not reach statistics |
| 2 | FR-21 | History edit cannot change start/end time or add/remove exercises, although `updateFinishedSession` in core supports times | Low |
| 3 | TR-10 / history display | After a template is deleted, its past workouts still exist, but `HistoryListScreen` looks the name up among **non-deleted** templates (`HistoryListScreen.tsx:16`). Those workouts are relabelled with the generic default name | Low |
| 4 | Custom exercise deletion | A deleted custom exercise appears as "Deleted exercise" in templates, and `startWorkout` **silently drops** it from new workouts (`session.ts:41`, `if (ex)`) without telling the user | Low |
| 5 | FR-31 / privacy | "Sign out" without wiping keeps the local data and resets the sync cursor (`forgetSyncAccount`). If a **different** account then signs in on the same device, all of the previous user's local data is pushed into the new account. A test (`accountScreens.test.tsx`, "signing in (maybe another account) does a full push+pull") makes this deliberate, but it is a privacy risk on shared devices | Medium (privacy) |
| 6 | FR-22 discoverability | Exercise history is reachable only through History → workout → tap exercise name. There is no link from the exercise library or from Stats → Exercise progress | Low (usability) |
| 7 | FR-34 completeness | The local CSV export covers workouts and bodyweight only, not templates, custom exercises or settings. The full JSON export exists only as an API endpoint | Low |
| 8 | FR-15 | The rest timer gives no sound, vibration or notification, and is lost on app restart. A user who looks away from the screen gets no alert | Low (Could item) |
| 9 | Multi-device | Active (unfinished) sessions are synced too. Starting workouts on two devices can produce two active sessions after sync, and `activeSession()` silently picks the first | Low |
| 10 | Storage scalability | One JSON blob per collection, rewritten in full on every change. Beyond the speed cost (NFR-9), very large blobs carry a size and memory risk on Android AsyncStorage over years of use | Medium (long-term) |
| 11 | Test flakiness | On a cold jest cache, 3 app component tests exceeded jest's default 5 s timeout. They passed on two re-runs. CI on a fresh runner could fail intermittently | Low |

### 4.3 Documentation accuracy

- **`src/README.md` is out of date.** It still says `server` and `app` are "added in later tasks" and describes core as "models, exercise library" only.
- **`src/e2e/README.md` is out of date.** It lists `template-typing.spec.ts` as a known bug "marked `test.fail()` until fixed". The spec no longer has `test.fail()` and passes, so the bug was fixed but the README was not updated.
- **`server/README.md` and `app/README.md` are accurate and useful**: environment variables, the API list, deployment notes for TLS, encryption, region and backup, and how to run the smoke test.
- **The privacy policy describes intended deployment as fact.** It says data is stored "on our servers in the European Union, over encrypted connections", which the code does not guarantee.

### 4.4 Code hygiene

- Some user-facing or accessibility strings are not translated:
  - `TemplateEditScreen` builds labels with a hard-coded English `for` (`` `${t('templates.edit.sets')} for ${name}` ``, lines ≈42–48).
  - The delete-set button title is a literal `✕` (its accessibility label is translated).
- Several `useMemo` calls disable `react-hooks/exhaustive-deps` and depend on the `version` counter to force recomputation. It works, but it is fragile.
- "Refresh" is done by writing an empty `settings` upsert (`upsertMany('settings', [])`) to bump the version counter. This works but is a workaround, and the code comments say so.
- Generated and local artifacts sit next to the source: `server/data/dev.db*`, `app/dist/`, and `e2e/.deps/` (unpacked Ubuntu `.deb` system libraries for Chromium). They are excluded by `src/.gitignore`, so they are local clutter only.
- TypeScript strict mode is on and the type check is clean in all three workspaces.

### 4.5 Overall assessment

Functionally, this build is **complete**: all 35 FRs, including every Should and Could, are implemented, and the key flows are proven by real-browser e2e tests. The code quality, sync design and security hardening are well above what a first release usually has. The remaining work is mostly **operational and platform** work:

- Sign in with Apple/Google (NFR-20).
- Encryption at rest (NFR-18).
- TLS, EU hosting and backups that are actually deployed, not just documented (NFR-15, NFR-17, NFR-27).
- Monitoring (NFR-35).
- Store distribution and beta testing (TR-13).
- A CI pipeline that actually runs (TR-11).
- Usability testing (AC-5).

There are also a few functional defects to fix, chiefly that sets added during history editing cannot be marked completed, and that a second account on the same device inherits the first account's local data.

---

## Appendix A. Full traceability matrix

### A.1 Functional requirements

| ID | Prio | Status | Main code | Main tests |
| --- | --- | --- | --- | --- |
| FR-1 | Must | ✅ | `core/builtInExercises.ts`, `core/exercises.ts`, `components/ExerciseSearchList.tsx` | `exercises.test.ts`, `templateScreens.test.tsx` |
| FR-2 | Must | ✅ | `createCustomExercise`, `ExerciseSearchList` | `exercises.test.ts`, `templateScreens.test.tsx` |
| FR-3 | Must | ✅ | `core/templates.ts`, `TemplateListScreen`, `TemplateEditScreen`, `ExercisePickerScreen` | `templates.test.ts`, `templateScreens.test.tsx`, e2e journey |
| FR-4 | Must | ✅ | `add/remove/moveTemplateExercise` | `templates.test.ts`, `templateScreens.test.tsx` |
| FR-5 | Should | ✅ | `setTemplateExercisePlan`, `PlanFields` | `templates.test.ts`, e2e template-typing |
| FR-6 | Must | ✅ | `renameTemplate`, `duplicateTemplate`, `deleteTemplate` | `templateScreens.test.tsx` |
| FR-7 | Must | ✅ | `startWorkout`, `WorkoutHomeScreen` | `session.test.ts`, `workoutScreens.test.tsx` |
| FR-8 | Must | ✅ | `add/remove/moveSessionExercise`, `ExerciseCard` | `session.test.ts`, `workoutScreens.test.tsx` |
| FR-9 | Must | ✅ | `addSet`, `updateSet`, `removeSet`, `SetRow` | `session.test.ts`, `workoutScreens.test.tsx` |
| FR-10 | Must | ✅ | `toggleSetCompleted` | `session.test.ts`, e2e journey |
| FR-11 | Must | ✅ | `startWorkout`, `finishWorkout`, `sessionDurationMs` | `session.test.ts`, `workoutScreens.test.tsx` |
| FR-12 | Must | ✅ | `finishWorkout`, `discardWorkout` | `workoutScreens.test.tsx`, e2e journey |
| FR-13 | Must | ✅ | `Repository` write-through, `activeSession()` | `repository.test.ts`, `workoutScreens.test.tsx`, e2e resume |
| FR-14 | Should | ✅ | `sessionToTemplate`, `ActiveWorkoutScreen` | `workoutScreens.test.tsx` |
| FR-15 | Could | ✅ | Rest timer in `ActiveWorkoutScreen` | `workoutScreens.test.tsx` |
| FR-16 | Could | ✅ | `setSessionNote`, `setExerciseNote` | `session.test.ts` |
| FR-17 | Must | ✅ | `models.ts`, `Repository` | `repository.test.ts` |
| FR-18 | Must | ✅ | `getPreviousPerformance`, `formatPrevious` | `history.test.ts`, e2e journey |
| FR-19 | Must | ✅ | `mkSessionExercise` | `session.test.ts`, e2e journey |
| FR-20 | Could | ✅ | `personalBests`, `detectNewBests` | `history.test.ts`, `workoutScreens.test.tsx` |
| FR-21 | Must | ✅ (defect §4.2 #1) | `HistoryListScreen`, `SessionDetailScreen`, `SetEditor`, `updateFinishedSession`, `deleteSession` | `historyScreens.test.tsx` |
| FR-22 | Should | ✅ | `getExerciseHistory`, `ExerciseHistoryScreen` | `history.test.ts`, `historyScreens.test.tsx` |
| FR-23 | Must | ✅ | `workoutCountSeries/Total`, `StatsHomeScreen` | `stats.test.ts`, `statsScreens.test.tsx` |
| FR-24 | Must | ✅ | `durationSeries` | `stats.test.ts` |
| FR-25 | Must | ✅ | `volumeSeries` | `stats.test.ts`, `statsScreens.test.tsx` |
| FR-26 | Must | ✅ | `core/bodyweight.ts`, `bodyweightSeries`, `BodyweightScreen` | `bodyweight.test.ts`, `statsScreens.test.tsx` |
| FR-27 | Must | ✅ | `exerciseProgress`, `estimate1Rm`, `ExerciseProgressScreen` | `stats.test.ts`, `statsScreens.test.tsx` |
| FR-28 | Must | ✅ | `predictExerciseProgress`, `linearTrendPredictor` | `prediction.test.ts`, `statsScreens.test.tsx` |
| FR-29 | Must | ✅ | `MIN_SESSIONS`, `MIN_SPAN_DAYS`, disclaimer | `prediction.test.ts`, `statsScreens.test.tsx` |
| FR-30 | Must | ✅ | `rangeStart`, `bucketFor`, `RangeSelector` | `stats.test.ts`, `statsScreens.test.tsx` |
| FR-31 | Must | ✅ | `AccountScreen`, `SyncContext`, `syncService`, server auth and sync | `accountScreens.test.tsx`, `sync.test.ts`, `app.test.ts`, e2e offline-sync |
| FR-32 | Must | ✅ | `/api/auth/password-reset/*`, `mailer.ts`, `AccountScreen` reset mode | `app.test.ts`, `accountScreens.test.tsx` |
| FR-33 | Must | ✅ | `units.ts`, `setUnit`, `SettingsScreen` | `units.test.ts`, `app.test.tsx`, `workoutScreens.test.tsx` (lb) |
| FR-34 | Should | ✅ | `core/csv.ts`, `exportFiles.ts`, `/api/export` | `csv.test.ts`, `accountScreens.test.tsx`, e2e export-delete |
| FR-35 | Must | ✅ | `DELETE /api/account`, `deleteAccount` in `SyncContext` | `app.test.ts`, `accountScreens.test.tsx`, e2e export-delete |

### A.2 Non-functional requirements

| ID | Topic | Status |
| --- | --- | --- |
| NFR-1 | Few taps per set | ✅ |
| NFR-2 | One-handed, contrast | 🟡 |
| NFR-3 | No instructions needed | 🟡 / ⚪ |
| NFR-4 | Platform conventions, dark mode | 🟡 |
| NFR-5 | Confirm destructive actions | ✅ |
| NFR-6 | WCAG 2.1 AA | 🟡 |
| NFR-7 | English + i18n structure | ✅ |
| NFR-8 | Fast startup | ⚪ |
| NFR-9 | Instant logging and navigation | 🟡 |
| NFR-10 | Fast stats with years of data | 🟡 |
| NFR-11 | Low battery and data use | 🟡 |
| NFR-12 | Offline + auto sync | ✅ |
| NFR-13 | No data loss | ✅ |
| NFR-14 | Predictable conflicts | ✅ |
| NFR-15 | Server backup and restore | 🟡 (documented only) |
| NFR-16 | High availability | ❌ |
| NFR-17 | TLS | 🟡 (documented only) |
| NFR-18 | Encryption at rest | ❌ |
| NFR-19 | Hashed passwords, proven auth | 🟡 (custom auth) |
| NFR-20 | Apple / Google sign-in | ❌ |
| NFR-21 | Per-user authorisation | ✅ |
| NFR-22 | Session expiry and revocation | ✅ |
| NFR-23 | Dependencies, OWASP | 🟡 |
| NFR-24 | GDPR | 🟡 |
| NFR-25 | Health data minimisation | ✅ |
| NFR-26 | No PII in analytics/logs | ✅ |
| NFR-27 | EU storage | 🟡 (documented only) |
| NFR-28 | Store guidelines | ⚪ |
| NFR-29 | Latest iOS/Android | 🟡 / ⚪ |
| NFR-30 | Screen sizes/orientation | 🟡 |
| NFR-31 | Data on every device | ✅ |
| NFR-32 | Modular, tested core | ✅ |
| NFR-33 | Replaceable library/prediction | ✅ |
| NFR-34 | Backend scalability | 🟡 |
| NFR-35 | Error logging and monitoring | 🟡 |

### A.3 Technical requirements

| ID | Topic | Status |
| --- | --- | --- |
| TR-1 | App + backend + DB + API | ✅ |
| TR-2 | Cross-platform framework | ✅ |
| TR-3 | Local DB + background sync | 🟡 (AsyncStorage JSON; foreground sync only) |
| TR-4 | Backend meets §4 security | 🟡 |
| TR-5 | Stats from stored data; prediction location | ✅ |
| TR-6 | Simple trend line on e1RM and top set | ✅ |
| TR-7 | Minimum history | ✅ |
| TR-8 | Replaceable method | ✅ |
| TR-9 | Retention and deletion | ✅ |
| TR-10 | Template deletion keeps workouts | ✅ |
| TR-11 | Automated build and tests | 🟡 (CI file not in an active location) |
| TR-12 | Separate environments | 🟡 (config only) |
| TR-13 | Store distribution, beta | ❌ |
