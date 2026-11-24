# Requirements comparison: Gym Workout App (SKILLFULL build)

**Compared:** `workoutapp_requirementsdocument.md` (Nov 16, 2026) against the code base in `src/`
**Date of comparison:** 2026-11-24
**Scope of review:** every hand-written source and test file in `src/core`, `src/backend` and `src/app`
(about 11,500 lines of source and 6,500 lines of tests), plus `src/README.md`, `src/package.json`,
`src/.github/workflows/ci.yml`, `src/app/app.json`, `src/app/eas.json`, both `.env.example` files and
the i18n catalogue (`src/app/src/i18n/en.ts`, including the in-app privacy policy text). Generated or
installed output (`node_modules/`, `app/dist-web/`, `app/.expo/`, `backend/data/gym.sqlite`) was not
reviewed.

All file paths below are relative to `src/`.

---

## 0. How this comparison was done

1. Each requirement was traced to the code that implements it: FR-1 to FR-35, NFR-1 to NFR-35, TR-1 to
   TR-13, the §5.3 data table, the §2.4 assumptions and the §7 acceptance criteria. The whole path was
   followed: screen → `useDbQuery`/`useDbMutation` → core repository or analytics function → SQLite →
   sync client → backend. Finding a core function was not enough; a feature only counts as implemented
   if a user can reach it in the UI.
2. The project's own "Requirement coverage" table in `src/README.md` was **not** taken at face value.
   Each claim was checked against the code.
3. The automated checks were run on 2026-11-24 in the dev container (linux-arm64):

| Package | Typecheck | Tests | Result |
|---|---|---|---|
| `core` | **not run** (see note) | Vitest: 19 files, **143 tests** | all passed |
| `backend` | **not run** (see note) | Vitest + supertest: 6 files, **72 tests** (incl. two real-HTTP end-to-end suites) | all passed |
| `app` | `tsc --noEmit` clean | jest-expo: 19 suites, **143 tests** | all passed when run serially; see note |

> **Note on the test run.** The installed `node_modules` comes from macOS: it contains
> `@typescript/typescript-darwin-arm64` and the darwin build of `rolldown`. Out of the box,
> `npm run typecheck` (TypeScript 7 in core/backend) and `npm test` (Vitest) fail in this Linux
> container with "Unable to resolve @typescript/typescript-linux-arm64" and "Cannot find native
> binding". This is an environment problem, not a code defect. To run the Vitest suites, the Linux
> rolldown binding was downloaded into a temporary folder outside the project and loaded through
> `NAPI_RS_NATIVE_LIBRARY_PATH`; the project was not changed. The core and backend type checks could
> not be run. In the first parallel Jest run, 7 app tests timed out (default 5 s, then 60 s). Each was
> the first test of its suite. All 7 suites pass when run alone or with `--runInBand`, so the failures
> came from the slow container running 19 suites in parallel, not from the code.

**Status legend used in all tables**

| Symbol | Meaning |
|---|---|
| ✅ | Implemented as the requirement states |
| ⚠️ | Partly implemented, implemented with a notable gap, or implemented in code but not verifiable as fully met |
| ❌ | Not implemented |
| ➖ | Not checkable in code (process, deployment, legal, store or user-testing work); see the note |

---

## 1. Summary

The SKILLFULL build is a complete three-part system:

- **`@gym/core`**: a platform-independent TypeScript package with the domain types, the built-in
  exercise library, kg/lb units, Epley 1RM, a SQLite schema with repositories, statistics, PR detection,
  prediction, CSV export and the sync and HTTP clients.
- **`@gym/backend`**: Express 5 on `node:sqlite`, with email/password and Apple/Google auth, sessions,
  password reset, account deletion, an AES-256-GCM encrypted sync store, a JSON export and a backup
  script.
- **`@gym/app`**: an Expo SDK 58 / React Native app that uses the same core repositories on the device
  through expo-sqlite, so the device database is the source of truth and the app works fully offline.

Requirement IDs appear in code comments throughout, and the README's traceability table is accurate.

**Functional requirements are almost completely met.** 34 of 35 are implemented as stated, including
every *Should* and *Could* item. The one gap is **FR-32 (password reset)**. The backend and app flow is
complete and tested (a single-use code is mailed, then typed into the app), but **the production server
has no mail provider**: `server.ts` uses a `productionMailer` that only logs an error. A real user
therefore never receives the reset code.

**The gaps are mostly in the non-functional and technical requirements**, and mostly where the work goes
beyond code:

- store distribution (TR-13, documented only)
- no deployed environments (TR-12)
- a custom-built authentication service instead of a "proven authentication solution" (NFR-19)
- no monitoring or crash reporting (NFR-35)
- single-instance SQLite with an in-memory rate limiter (NFR-34, NFR-16)
- an in-app privacy policy with placeholders and no stated lawful basis (NFR-24)
- no OWASP review yet (NFR-23)

There is also one code-level performance risk (NFR-9/NFR-10): once the Statistics tab has been opened,
it reloads and recomputes the whole history after **every** database write, including each set edit
during a workout.

| Category | Total | ✅ | ⚠️ | ❌ | ➖ |
|---|---|---|---|---|---|
| Functional (FR) | 35 | 34 | 1 | 0 | 0 |
| — of which *Must* | 28 | 27 | 1 | 0 | 0 |
| — of which *Should* (FR-5, FR-14, FR-22, FR-34) | 4 | 4 | 0 | 0 | 0 |
| — of which *Could* (FR-15, FR-16, FR-20) | 3 | 3 | 0 | 0 | 0 |
| Non-functional (NFR) | 35 | 22 | 9 | 0 | 4 |
| Technical (TR) | 13 | 11 | 1 | 1 | 0 |
| Data model (§5.3 rows) | 6 | 6 | 0 | 0 | 0 |
| Acceptance criteria (§7) | 6 | 2 | 3 | 0 | 1 |

---

## 2. Features implemented successfully as stated in the requirements

### 2.1 Exercises and workout templates (FR-1 – FR-6)

**FR-1, built-in library.** `core/src/exerciseLibrary.ts` holds a data-only table of **33 exercises in 9
muscle groups**, and every group has 2–5 entries: chest 4, back 5, shoulders 4, biceps 3, triceps 4,
quads 4, hamstrings & glutes 3, calves 2, core 4. Each entry has only a name, a muscle group and an
equipment type, with no instructions or images. Ids are stable slugs (`builtin-<slug>`), so history
survives library updates. `searchExercises()` does a case-insensitive substring search with an optional
muscle-group filter. `ExercisePickerScreen.tsx` provides a search field and single-select muscle-group
chips. Built-in exercises are not stored in the database; `ExerciseRepository.list()` merges them in.

**FR-2, custom exercises.** `ExerciseRepository.addCustom()` requires a non-empty name that is unique
among live exercises (case-insensitive) and a valid muscle group and equipment type. The picker has a
"Create custom exercise" form with name, muscle group and equipment chips. A duplicate name gets a
translated error.

**FR-3, create template.** On `TemplatesScreen.tsx`, the user types a name and taps Create; the template
editor then opens. "Add exercise" opens the picker with `purpose: 'template'`, and one tap adds the
exercise. `TemplateRepository.create()` rejects empty names.

**FR-4, reorder, remove and add.** In `TemplateEditorScreen.tsx` with `TemplateExerciseRow.tsx`, the user
moves exercises up or down (an accessible alternative to drag and drop), removes them with a
confirmation, and adds them through the picker. Core renumbers `order` without gaps.

**FR-5, planned sets and targets (Should).** Each template row has a planned-sets stepper (1–50) and
optional, clearable target-reps and target-weight fields. The weight is entered in the user's unit and
stored in kg. `validateTargets()` guards the values.

**FR-6, edit, duplicate and delete.** Edit opens the editor (rename on blur or submit). Duplicate makes a
deep copy named "(copy)" with new ids. Delete asks for confirmation and soft-deletes the template and
its exercise rows (TR-10, §2.7).

### 2.2 Running a workout (FR-7 – FR-16)

**FR-7, start from a template or empty.** `WorkoutScreen.tsx` offers "Start empty workout" and up to 5
templates, with a link to the rest; the Templates tab also has a Start button per template.
`startFromTemplate()` creates `plannedSets` sets per exercise. Only one workout can be active
(`ActiveWorkoutExistsError`); if one is already running, the UI opens it instead of failing.

**FR-8, change exercises during a workout.** `ActiveWorkoutScreen.tsx` and `ActiveExerciseCard.tsx`
provide "Add exercise" through the picker, Move up and Move down, and Remove (with confirmation). This
works the same whether the workout started empty or from a template.

**FR-9, log, edit and delete sets.** `SetRowEditor.tsx` has reps and weight steppers with large −/+
buttons and typed input, plus a delete button. "Add set" copies the previous set's values
(`WorkoutRepository.addSet`). Weight steps (2.5 kg / 5 lb) start from the stored kg value, so rounding
does not drift (`stepWeightKg`).

**FR-10, mark a set as completed.** Each set has a checkbox-role toggle that shows "✓ Completed" or
"○ Not completed" as text (`toggleSetCompleted`).

**FR-11, automatic times.** `startedAt` is set by `startEmpty`/`startFromTemplate`, and `endedAt` by
`finish()` (never before the start). `WorkoutClock` shows the elapsed time live. The duration is computed
as `endedAt − startedAt` and shown in history, the session detail, statistics and the CSV.

**FR-12, finish or discard.** Finish moves the session to `status: 'finished'` and opens its detail
screen; if no set was ticked, the app asks first. Discard asks for confirmation and soft-deletes the
session with its exercises and sets.

**FR-13, resume after closing or restart.** Every change is written synchronously to expo-sqlite before
the call returns (`db/expoSqliteDriver.ts` with `withTransactionSync` and WAL). At start-up,
`WorkoutScreen` shows an "in progress" card with the name, start time, elapsed time and a Resume button
(`getActive()`).

**FR-14, save as template (Should).** "Save as template" on the active workout screen asks for a name and
calls `saveAsTemplate()`. Planned sets come from the number of sets logged.

**FR-15, rest timer (Could).** Completing a set starts `RestTimerBar` with the configured default rest
time (Settings, 0–3600 s in 15 s steps; 0 turns it off), with "+15 s", "Skip" and a "Rest done" message.
It is foreground-only; there is no notification or vibration.

**FR-16, notes (Could).** The workout note (`sessions.note`) and per-exercise notes
(`session_exercises.note`) are entered in `CommitTextField` and saved when editing ends. Both are shown
in history and exported in the CSV.

### 2.3 History and previous results (FR-17 – FR-22)

**FR-17, store finished workouts.** Sessions, session exercises and sets are persisted with reps, weight
in kg, the completed flag, start and end time, the template id and a snapshot of the template name. This
means history survives later template edits or deletion. `HistoryRepository.listSessions()` returns the
duration and counts.

**FR-18, show last time's results.** Each exercise card in the active workout shows a "Last time:" line,
for example "3 × 8 @ 80 kg, 1 × 6 @ 80 kg" (`formatPreviousSets`). The data comes from
`getLastPerformance()`: the most recent **finished** session with real sets for that exercise, using the
same counted-set rule as statistics. Sessions where the exercise has only empty or deleted sets are
skipped.

**FR-19, pre-fill new sets.** `addExercise()` creates one set per previous set with the previous reps
and weight. `startFromTemplate()` pre-fills each set index in this order: previous performance, then
template target, then the last previous set, then 0. The user only adjusts what changed.

**FR-20, PR highlight (Could).** `core/src/analytics/records.ts` detects weight, reps-at-weight and
estimated-1RM records against previous finished sets. `utils/workoutRecords.ts` also compares against
earlier completed sets in the same workout, so the same PR is not badged twice. A text badge
("★ PR: weight, est. 1RM") is shown next to the completed set. It is not shown for a first-ever workout.

**FR-21, browse, view, edit and delete past workouts.** `HistoryScreen.tsx` is a paginated `FlatList`
(30 per page, newest first). `SessionDetailScreen.tsx` shows the date, times, duration, note, exercises
and sets. In edit mode the user can edit or add or delete sets, toggle completion, edit the note and
remove an exercise. "Delete workout" asks for confirmation. (Limitations are listed in §4.2.)

**FR-22, history of one exercise (Should).** Tapping an exercise name in a session opens
`ExerciseHistoryScreen.tsx`. It shows every finished performance newest first, with "Heaviest",
"Best estimated 1RM" and "Most reps" tiles; each entry links back to its session.

### 2.4 Statistics and progress prediction (FR-23 – FR-30)

**FR-23, workouts per period.** `StatsScreen.tsx` shows the total in the selected range and a bar chart
per bucket (`workoutCountSeries`; day buckets for a week, week buckets for 1 or 6 months, month buckets
for a year or all time).

**FR-24, durations over time.** It shows the average and longest duration as text and a bar chart of
average duration per bucket (`averageDurationSeries`, `workoutDurations`).

**FR-25, sets and reps, overall and per exercise.** It shows totals as text and two bar charts (sets,
reps), with an exercise selector that has an "All exercises" option (`setsAndRepsSeries` and
`setsAndRepsTotals` with `exerciseId`).

**FR-26, bodyweight log and graph.** `BodyweightScreen.tsx` (reached from Statistics and from Settings)
lets the user add an entry with a date and weight in kg or lb, list entries, and edit or delete them
(with confirmation). It draws a line chart with its own range selector (`bodyweightSeries`; if a date
has several entries, the latest one wins).

**FR-27, top-set weight and estimated 1RM per exercise.** The progress chart draws both series for the
selected exercise: top set as a solid line and estimated 1RM as a dashed line, with a legend and the
latest values as text (`exerciseProgressSeries`, Epley).

**FR-28, prediction graph for both metrics.** `predictExerciseProgress()` fits a separate
least-squares trend for estimated 1RM and for top-set weight. The chart shows the history and the
projected line for both metrics (four series, each with a different line style) over the next 8 weeks
in weekly steps. It also shows the expected values and the trend per week as text.

**FR-29, marked as an estimate and only with enough data.** The available prediction has a bordered
badge, **"Estimate — not training or medical advice"**, and the method explanation "Real progress is
rarely linear." It is shown only with at least **4 sessions over at least 14 days**
(`PREDICTION_MIN_SESSIONS`, `PREDICTION_MIN_SPAN_DAYS`). Otherwise the app explains what is missing,
for example "Sessions so far: 2."

**FR-30, selectable time range.** `TimeRangeSelector` offers week, month, 6 months, year and all time,
and the choice applies to all statistics charts. The bodyweight graph has the same selector. (The
prediction always uses all history, which is reasonable.)

### 2.5 Account and settings (FR-31, FR-33 – FR-35)

**FR-31, works without an account; optional account with sync.** Without an account nothing leaves the
device ("An account is optional" on the Account screen). Register, sign in and sign out are in
`AccountScreen.tsx` and `AccountProvider.tsx`. When signed in, `AutoSync` syncs in the background: 2 s
after a local change, every 5 minutes and when connectivity returns. On first sign-in, data logged
offline is uploaded. Sign-out keeps local data.

**FR-33, kg or lb.** A Settings chip switches the unit. Weights are always stored in kg and converted
only for display and input (`toDisplayWeight`, `parseWeightInput`, exact 0.45359237 factor). The unit
applies to every screen, the CSV export and the template targets.

**FR-34, export (Should).** `ExportScreen.tsx` exports a workouts CSV (one row per set with date, name,
start, end, duration, exercise, set number, reps, weight, unit, completed, exercise note and workout
note; RFC 4180 quoting) and a bodyweight CSV. Files are shared through the native share sheet, or
downloaded on web. When signed in, the user can also download a JSON copy of all server data
(`GET /sync/export`).

**FR-35, delete account and all data.** `DELETE /me` requires the password, or for an OAuth-only account
a sign-in less than 5 minutes old. It runs every registered user-data deleter in one transaction:
sessions, reset tokens, OAuth identities, `sync_records`, `sync_conflicts` and `sync_devices`; then it
deletes the user. The app then stops sync and calls `db.deleteAllLocalData()` (hard delete, including
sync bookkeeping). The UI asks for confirmation. Backend tests cover both account types.

### 2.6 Non-functional requirements that are met

| ID | How it is met |
|---|---|
| NFR-1 | Sets are pre-filled from last time, so logging is often one tap (Completed). Otherwise it is −/+ taps or typing, then Completed. "Add set" copies the previous set. |
| NFR-2 | `MIN_TOUCH = 48` dp for buttons, chips, steppers, list rows and inputs. Body text is 17 pt. `__tests__/theme.test.ts` checks that every text/background pair in both palettes is at least 4.5:1 (WCAG AA). |
| NFR-5 | Confirmation before deleting a workout, discarding a session, deleting a template, removing an exercise (workout, template, history), deleting a bodyweight entry, signing out and deleting the account (`utils/confirm.ts`; `window.confirm` on web). Exception: deleting a single set (§4.2). |
| NFR-6 | Accessibility roles, labels and hints throughout. Font scaling is never disabled (`AppText`). Completed state, PRs, chip selection and chart series are shown with text, symbols and line styles, not colour alone. Charts expose a text summary as their accessible label. Errors use `accessibilityRole="alert"` and live regions. |
| NFR-7 | All UI text comes from `i18n/en.ts` (about 450 keys) through `t(key, params)`. `registerLocale()` adds a language, with fallback to English. Dates and times use `toLocale*String` with the current locale. The language is a stored setting with a picker (only English is offered). |
| NFR-8 | The database is opened and migrated synchronously on the first render, with no async loading waterfall (`DatabaseProvider`, `openAppDatabase`). It was not measured on a device. |
| NFR-11 | No background tasks. Sync is debounced (2 s) plus a 5-minute interval, only while signed in. The workout clock re-renders only its own text once per second. There is no polling of the network when offline (NetInfo). |
| NFR-12 | Every feature works offline on the local SQLite database. Changes are queued by SQLite triggers in `sync_dirty`, and `AutoSync` syncs automatically when online. Status, pending count and "Sync now" are shown in Settings and Account. |
| NFR-13 | Synchronous, transactional writes on every change (FR-13). The push queue is filled by triggers, so edits made during a sync are never lost. A queue entry is cleared only if its sequence number is unchanged. |
| NFR-14 | Per-record last-writer-wins by `updatedAt`, with a deterministic tie-break on canonical JSON, identical on the server and the device (`core/src/sync/protocol.ts`). The losing version is always kept: in `sync_conflicts` on the server (encrypted) and on the device. It is shown readably under Settings → Sync conflicts with a field-by-field "kept / replaced" comparison (`SyncConflictsScreen`, `conflictFormat.ts`). A winning write that overwrites another device's version the pushing device had not seen is also recorded. |
| NFR-15 | `backend/src/backup.ts` makes an online, consistent copy with SQLite's backup API (falling back to `VACUUM INTO`), converts it to a single file and verifies it (`integrity_check` and a read of `users`). The README documents scheduling, retention, key handling and the restore steps. After a restore, devices detect that the server knows less than they do (`knownSeq`/`sync_devices`) and re-upload what is missing (`syncRestoreE2E.test.ts`). |
| NFR-17 | Production refuses to start without TLS (`TLS_CERT_FILE`/`TLS_KEY_FILE` with TLS ≥ 1.2, or `TRUST_PROXY_TLS=true`). The production and preview `eas.json` profiles use `https://` URLs. `helmet` headers are set. |
| NFR-18 | Every synced record and every conflict copy is AES-256-GCM encrypted per row, with a random IV and the user/table/record id as associated data, so a ciphertext cannot be moved to another user or record. Keys are versioned for rotation, and production refuses to start without `DATA_ENCRYPTION_KEY`. (Account emails are stored in clear; see §4.3.) |
| NFR-20 | Apple (`expo-apple-authentication`, iOS) and Google (`expo-auth-session` ID-token flow) buttons. The backend verifies tokens against the provider JWKS (signature, `iss`, `aud`, `exp`) with a single-use nonce. There is no automatic linking by email, which prevents pre-account takeover. The buttons appear only when client ids are configured. Tested with mocks and local keys only. |
| NFR-21 | Every non-auth route is mounted behind `requireAuth` (`ctx.mount`), and every sync query is scoped by the authenticated `userId`. Isolation is tested ("isolates users (NFR-21)"). Signing in to a different account on the same device asks whether to wipe or upload local data and never uploads silently. |
| NFR-22 | 15-minute access tokens. Refresh tokens are opaque, stored only as a hash and rotated on use; replaying an old one revokes the session. A session expires after 30 days of inactivity. Sessions are revoked on logout, on password change (other sessions) and on password reset (all sessions). |
| NFR-25 | Training and bodyweight data are used only for display and sync. The privacy text states that this data is health-related and that it is not shared or profiled. Server copies are encrypted. Without an account the data never leaves the device. |
| NFR-26 | The app has no analytics, advertising or crash-reporting SDKs (checked in `app/package.json`). Backend logs redact passwords, tokens, emails and authorization headers, and the access log has no query strings. |
| NFR-30 | `app.json` sets `"orientation": "default"` and `supportsTablet`. `Screen` caps content at 720 px wide. Rows use `flexWrap`, and charts measure their width with `onLayout`. |
| NFR-31 | Sync pulls all of the user's records on any device they sign in on (`syncE2E.test.ts`: two devices over real HTTP). |
| NFR-32 | Modular layers: pure core logic, repositories behind a `SqlDriver` interface, a dependency-injected Express app, and React providers. Logging, history, statistics and prediction have automated tests: core 143, backend 72 and app 143 tests, all passing. |
| NFR-33 | The library is a single data table with stable slugs (`LIBRARY_VERSION`). Prediction sits behind a `Predictor` interface; the UI uses only `PredictionResult`. |

### 2.7 Technical requirements that are met

| ID | How it is met |
|---|---|
| TR-1 | A mobile app (Expo, iOS, Android and web) plus a backend service (Express) with a database (SQLite) and a JSON API. |
| TR-2 | A cross-platform framework (React Native/Expo) with TypeScript throughout and logic shared between the app and the backend. |
| TR-3 | A local SQLite database on the device (expo-sqlite) with background sync (`SyncClient`, `AutoSync`). |
| TR-4 | A custom API that meets most of the §4 security and privacy requirements (see §3.2 for the exceptions). |
| TR-5 | Statistics are calculated from stored workouts (`core/src/analytics/*`). The prediction runs on the device. |
| TR-6 | An ordinary least-squares trend line fitted to both estimated 1RM and top-set weight (`LinearTrendPredictor`). r² is available in the metadata. |
| TR-7 | At least 4 sessions spanning at least 14 days, configurable per call. |
| TR-8 | `Predictor` interface (`id`, `description`, `predict`). `predictProgress()` accepts a different predictor, and the UI renders only from result objects. |
| TR-9 | Data stays while the account is active and is deleted with the account (FR-35). Backups can contain deleted users for up to the documented 30-day retention (§4.3). |
| TR-10 | `TemplateRepository.delete()` soft-deletes only the template and its template-exercise rows. Sessions keep their `templateId` and a snapshot of the name. |
| TR-11 | `npm test` and `npm run typecheck` cover every workspace. `npm run ci` runs dependency check → typecheck → test → audit → web export. `.github/workflows/ci.yml` runs the same steps on Node 24 and 26 on push, pull request, manual dispatch and a weekly schedule. (The README notes that the workflow has never run on GitHub.) |

### 2.8 Data model (§5.3)

| Data | Required contents | Implementation | Status |
|---|---|---|---|
| User | Account details, settings | Server `users` (id, email, password hash, timestamps) and `oauth_identities`. Settings (unit, rest timer, theme, language) are a synced `settings` record. | ✅ |
| Exercise | Name, muscle group, equipment, built-in or custom | `exercises` (`name`, `muscleGroup`, `equipment`, `isBuiltIn`); built-ins come from the constant. | ✅ |
| Workout template | Name, ordered exercises, planned sets | `templates` (`name`, `note`) and `template_exercises` (`order`, `plannedSets`, `targetReps`, `targetWeightKg`). | ✅ |
| Workout session | Date, start and end time, notes, template used | `sessions` (`startedAt`, `endedAt`, `note`, `templateId`, `name`, `status`); the date is derived from `startedAt`. | ✅ |
| Set | Exercise, order, reps, weight, completed | `sets` (`sessionExerciseId` → exercise, `order`, `reps`, `weightKg`, `completed`). | ✅ |
| Bodyweight entry | Date, weight | `bodyweight` (`date` as an ISO date, `weightKg`). | ✅ |

Every entity also has `id`, `createdAt`, `updatedAt` and a `deletedAt` tombstone so that deletions sync.

### 2.9 Scope, assumptions and constraints (§1.2, §2.2, §2.4)

| Item | Status | Evidence |
|---|---|---|
| In-scope features (§1.2) | ✅ | Templates, logging, history with previous results, statistics with prediction, optional account. |
| Out-of-scope items not built (§1.2, §6) | ✅ | No social features, coaching, nutrition, wearables, supersets or cardio. |
| One user role (§2.2) | ✅ | No roles. Built-in library updates are a code change (`exerciseLibrary.ts`), so no admin is needed yet. |
| Manual logging only | ✅ | No automatic detection. |
| kg by default, lb as a setting | ✅ | `DEFAULT_SETTINGS.unit = 'kg'`. |
| Prediction is an estimate, not advice | ✅ | Badge on the Statistics screen and a section in the privacy policy. |
| GDPR compliance | ⚠️ | See NFR-24 in §3.2. |
| iOS and Android released together | ✅ (by design) | One Expo code base for both platforms. Store release not done (TR-13). |
| Free, no paid features | ✅ | No purchase or paywall code. |

---

## 3. Features not implemented successfully as stated in the requirements

### 3.1 Functional requirements

| ID | Priority | Status | What is missing |
|---|---|---|---|
| FR-32 Reset a forgotten password | Must | ⚠️ | **In code, the flow is complete and correct.** `POST /auth/password-reset/request` always answers 202 (no account enumeration), stores only the SHA-256 of a random token, and mails it as a code that is valid for 60 minutes and single-use. `/confirm` sets the new password, invalidates the other codes and revokes all sessions. The app has both steps (request, then enter the code and the new password twice), and `auth.test.ts` and `account.test.tsx` cover them. **But no mail provider is integrated.** In development the mail is printed to the server's stdout. In production, `server.ts` → `productionMailer()` only logs `"no mail provider configured; email not sent"`. A real user can therefore never receive the code, so the requirement is not met for end users until a mailer (SES, Postmark, etc.) is implemented behind the existing `Mailer` interface. The README lists this under Known limitations. |

### 3.2 Non-functional requirements

| ID | Status | Gap |
|---|---|---|
| NFR-3 New user can create a template and start a workout without instructions | ➖ | Needs usability testing. The code supports it with empty-state hints ("No templates yet…"), a create-then-edit flow, and a Start button on both tabs. |
| NFR-4 Platform conventions, light and dark mode | ⚠️ | **Light and dark mode are fully met**: `system`, `light` or `dark` is stored in settings, both palettes pass the contrast test, and the status bar and navigation theme follow. Platform conventions are only partly followed. Native stack navigation, native `Alert` dialogs and the system share sheet are used. But the **bottom tab bar has no icons** (`tabBarIcon: () => null`; the code comment says "No icons yet"), and all controls are custom-styled buttons rather than platform components. Neither iOS nor Android normally has a text-only tab bar. |
| NFR-9 Logging and navigation feel instant | ⚠️ | The active workout screen is careful: exercise context is memoised, the clock is isolated, and writes are synchronous. **However**, `useFinishedWorkouts()` (Statistics tab) calls `db.history.listFinishedDetails()` inside `useDbQuery`, which re-runs after **every** `notifyChanged()`. Bottom tabs stay mounted once opened. So after the user has visited Statistics once, every set edit, toggle or note during a workout also reloads all finished sessions (one query per session plus one per exercise) and recomputes every statistic. With a long history this can add a noticeable delay to each tap. It was not measured on a device. |
| NFR-10 Statistics fast with several years of history | ⚠️ | The analytics functions are O(n) and are tested with 5 years of data (1,040 sessions, about 25,000 sets) under 1 s (`performance.test.ts`). The test covers only the in-memory computation. Loading that history from SQLite uses an N+1 pattern (`listFinishedDetails()` → `getDetail()` per session → `listSets()` per exercise, about 7,000 queries for that data set), which is not tested, and as described above it repeats on every write. |
| NFR-16 High availability, maintenance communicated in advance | ⚠️ | Nothing in the code or docs targets availability beyond `/health` and graceful shutdown. The backend is a single process on a SQLite file and cannot run as several instances without changing the database. There is no maintenance or status messaging in the app. Partly an operations task. |
| NFR-19 No plain-text passwords; proven authentication solution | ⚠️ | **Password storage is met**: scrypt with N = 2^15, a random salt, NFKC normalisation, timing-safe comparison, parameters stored per hash, and dummy hashing for unknown users. But the authentication service itself is **custom-built** (`backend/src/auth/*`: sessions, refresh rotation, reset, OAuth) on top of proven primitives (`node:crypto`, `jose`), not a proven authentication product or service (for example Auth0, Cognito, Firebase Auth or Supabase Auth). It is well done and tested (34 auth tests), but it is not what the requirement asks for and carries the risks of in-house security code. |
| NFR-23 Dependencies up to date; OWASP Mobile Top 10 check | ⚠️ | `npm run audit:prod` runs in CI and weekly. The README records 0 production advisories on 2026-11-18 and a scoped `overrides` fix for minimatch. The README states that the OWASP Mobile Top 10 review "has not been done as a formal release step yet". A dev-only moderate advisory is accepted. |
| NFR-24 GDPR: privacy policy, lawful basis, access, export, deletion | ⚠️ | Export (CSV and server JSON) and deletion (server and device) work end to end. A plain-language privacy policy is shown in the app (Settings → Privacy policy, 9 sections). However: (a) it has **no lawful basis** for processing (e.g. contract or consent for health data, GDPR Art. 6/9); (b) the contact is a placeholder, `privacy@example.com`; (c) the policy exists only as app strings and is not published at a URL, which the stores and §7 require; (d) the claim that data is stored in the EU is not backed by any deployment (NFR-27). There is no consent step for health-related data. |
| NFR-27 Data stored in the EU or under GDPR transfer rules | ➖ | A deployment decision. The privacy text claims EU servers, but no hosting is defined. |
| NFR-28 App Store and Google Play guidelines | ➖ | Not checkable without a store submission. Some requirements are in place: in-app account deletion, Sign in with Apple offered next to Google on iOS, and an in-app privacy policy. A published privacy policy URL is missing. |
| NFR-29 Latest iOS and Android OS versions | ➖ | Expo SDK 58 / RN 0.88 target current OS versions, but no native build or device test was made. The README says "native builds are not verified here". |
| NFR-34 Backend scales without app changes | ⚠️ | Good groundwork: the API is stateless (JWT plus sessions in the database), all SQL goes through `db.ts`, and the app only knows a base URL. But it runs on single-node SQLite, the auth rate limiter is in memory per process, and every push in the system updates one global `sync_counter` row (a write hotspot). Scaling requires moving to a shared database first. |
| NFR-35 Errors and crashes logged and monitored | ⚠️ | The backend logs JSON lines with request ids, unhandled errors, unhandled rejections and uncaught exceptions (then exits so a supervisor restarts it). **No monitoring or alerting is integrated**; it is left to the hosting platform. The app has **no crash or error reporting at all**, a deliberate privacy choice (NFR-26), so app crashes cannot be found or fixed from the field. |

### 3.3 Technical requirements

| ID | Status | Gap |
|---|---|---|
| TR-12 Separate development, test and production environments | ⚠️ | The configuration is there. The backend has `APP_ENV` profiles (development, test with an in-memory DB and fast scrypt, production with required secrets and TLS), and `eas.json` has development, preview and production build profiles with their own API URLs. But no environment actually exists: the staging and production URLs are `example.com` placeholders and there is no deployment or infrastructure code. |
| TR-13 Distribution through the App Store and Google Play, with beta testing | ❌ | Documented only. There are no developer accounts, signing credentials or EAS project id, and the bundle id is the placeholder `com.example.gymlog`. The CI `eas-preview` job is a manual placeholder. The README says so explicitly. |

### 3.4 Acceptance criteria (§7)

| # | Criterion | Status | Notes |
|---|---|---|---|
| 1 | All Must requirements implemented and verified by testing | ⚠️ | 27 of 28 Must FRs are fully met and tested. FR-32 does not work in production (no mail). Several Must-level NFRs have gaps (§3.2). Tests run on Node and jsdom only, not on devices. |
| 2 | Create a template, complete a workout offline, see results in history and statistics after syncing | ✅ (code) | Supported end to end and covered by automated tests (`activeWorkout`, `history` and `stats` app tests; `syncE2E` with two devices over real HTTP). Not run on a physical device. |
| 3 | Previous results shown correctly when repeating an exercise | ✅ | `getLastPerformance` with unit tests (`workouts.test.ts`) and UI tests (`activeWorkout.test.tsx`), including edge cases: empty or deleted sets are skipped, an exercise repeated in one session, the active session is excluded. |
| 4 | No critical or high-severity bugs or security issues open | ⚠️ | No critical defect was found in this review, and `npm audit` reports no high or critical production advisories. But the OWASP review is outstanding (NFR-23) and the authentication service is custom-built (NFR-19). |
| 5 | Usability testing with real gym-goers | ➖ | Not done (process work). |
| 6 | Privacy policy published; data export and deletion work end to end | ⚠️ | Export and deletion work and are tested. The policy is in-app only, with placeholders and no lawful basis, and is not published (NFR-24). |

---

## 4. Other observations

### 4.1 Strengths

- **One domain layer for device and tests.** The same `GymDatabase` repositories run on expo-sqlite in
  the app and on `node:sqlite` in tests, so almost all business logic is tested without mocks, and the
  app's component tests use a real in-memory database (`__tests__/testDb.ts`).
- **Careful sync design.**
  - Trigger-based change queue (no clock dependence).
  - A server-assigned sequence as the pull cursor (immune to device clock skew).
  - Deterministic tie-breaks.
  - Losers are never dropped.
  - Detection of a server restored from backup, with automatic re-upload.
  - Aborting a sync before a local wipe so a late response cannot bring deleted data back.
  - A guard against uploading one person's local data to another person's account on a shared device.

  This exceeds what NFR-12, NFR-14 and NFR-15 ask for.
- **Security details beyond the basics.** Refresh-token reuse detection, no account enumeration on login
  or reset, a nonce bound to Apple/Google ID tokens and accepted only once, refusal to auto-link OAuth
  identities by unverified email, encrypted payloads bound to user and record via associated data, key
  rotation support, production start-up checks for secrets and TLS, and log redaction.
- **Accessibility treated as a design rule.** The 48 dp minimum, an automated WCAG contrast test, text
  equivalents for every colour cue, accessible charts (text summary plus line styles in the legend),
  move up/down instead of drag and drop, and live regions for timers and errors.
- **Correct number handling.** Weights are stored in kg with exact conversion. Display is rounded per
  unit (0.01 kg, 0.1 lb). Steppers step from the stored value, so values do not drift (51.25 − 2.5 =
  48.75, not 48.8).
- **One shared counted-set rule.** "Completed sets with reps > 0, or all sets with reps > 0 if none were
  ticked" is used by statistics, PRs, last-time display and pre-fill, so the numbers agree everywhere.
- **Documentation.** `src/README.md` is thorough and honest. It documents the environments, every
  variable, backup and restore, security trade-offs and known limitations, and its requirement map
  matches the code.

### 4.2 Functional limitations inside otherwise-met requirements

| Area | Observation |
|---|---|
| FR-21 editing history | In the session detail screen the user can edit sets and the note and remove exercises, but **cannot add an exercise to a past workout, reorder exercises, or change the start or end time**, although `updateSession()` in core supports times. |
| FR-2 custom exercises | Core has `updateCustom()` and `deleteCustom()`, but **no screen exposes them**: a misspelled custom exercise cannot be renamed or removed by the user. (FR-2 only requires adding.) |
| NFR-5 single set delete | Deleting a set in the active workout or in history happens immediately, with no confirmation and no undo. The requirement's examples (workout, session) are covered. |
| NFR-13 text drafts | Notes and typed numbers are saved on blur or end of editing (`CommitTextField`, `NumberStepper`). If the app is killed while the keyboard is open, the text typed in that field is lost. Stepper taps and toggles are saved at once. |
| FR-26 date input | The bodyweight date is a text field in `yyyy-mm-dd` format with validation, not a date picker. This works but is awkward on a phone. |
| FR-15 rest timer | Foreground only: no sound, vibration or notification when the rest ends, and the countdown stops if the app is backgrounded. |
| FR-23 periods | "Week" means the last 7 days and "month" means the same day one month ago, not calendar weeks or months; buckets do follow calendar weeks (Monday start) and months. This is reasonable, but the requirement does not specify which is meant. |
| FR-27/28 bodyweight exercises | Progress and prediction skip sessions with 0 kg, so bodyweight exercises (push-up, pull-up, plank) never get a progress chart or prediction. Sets and reps statistics still include them. |
| Prediction method | The straight line uses all history. After a plateau, early fast gains can make the projection optimistic. The UI warns that "real progress is rarely linear", which fits the "simple, explainable" brief (TR-6). |

### 4.3 Risks and design issues found during review

| # | Issue | Where | Impact |
|---|---|---|---|
| 1 | Statistics reload on every write once the Statistics tab is mounted | `hooks/useHistoryData.ts`, `screens/StatsScreen.tsx`, `db/DatabaseProvider.tsx` | Possible lag while logging sets for users with long histories (NFR-9/10). A fix is to query only on focus or on changes to finished sessions, and to load details in batched queries. |
| 2 | N+1 queries when loading history details | `HistoryRepository.listFinishedDetails()` → `WorkoutRepository.getDetail()` | Thousands of queries for multi-year histories. This also affects `ExportScreen`, which counts workouts by loading every detail. |
| 3 | No production mail delivery | `backend/src/server.ts` (`productionMailer`) | FR-32 does not work for users (see §3.1). |
| 4 | Account emails stored in clear on the server | `users.email`, `oauth_identities.email` | Training data is encrypted at rest but personal identifiers are not. Disk encryption at the host would cover this; none is specified. |
| 5 | Backups keep deleted accounts for up to 30 days | README, Security → Backups | Documented and stated in the privacy text. GDPR-compatible if the retention is enforced, but nothing automates the pruning. |
| 6 | Single global sync sequence row | `sync_counter` in `backend/src/db.ts`, `SyncService.nextSeq()` | Every accepted write in the system updates one row. That is fine for SQLite but a contention point when scaling (NFR-34). |
| 7 | Server tombstones and conflict copies are never purged | `sync_records`, `sync_conflicts` | Storage grows without bound per user. The device-side conflict list can be dismissed but is not pruned either. |
| 8 | CSV formula injection not neutralised | `core/src/analytics/csvExport.ts` | A note or exercise name starting with `=`, `+`, `-` or `@` is exported as is and may be run as a formula in Excel. The risk is low (it is the user's own data). |
| 9 | Web build stores tokens in `localStorage` | `account/secureStorage.ts` | Documented. On native, tokens use the Keychain/Keystore with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. The web build is a preview target, not a required platform. |
| 10 | Refresh rotation versus a crash | README, Security | If the app is killed between server rotation and saving the new token, reuse detection revokes the session and the user must sign in again. Documented and accepted; no data is lost. |
| 11 | Deleting an OAuth-only account needs a sign-in less than 5 minutes old | `AuthService.deleteAccount` | Secure, but the user must sign out and in again; the UI explains this (`account.delete.oauthNote`). |
| 12 | The environment cannot run the checks as installed | `src/node_modules` | Installed on macOS, so the TypeScript 7 typecheck and Vitest fail in the Linux dev container until `npm ci` is run there (see §0). |

### 4.4 Code hygiene and documentation

- **Requirement traceability:** comments cite FR/NFR/TR ids (and internal task ids T-006, T-012,
  T-014, T-016) in almost every module, which made this comparison straightforward. The README's
  coverage table was checked and is accurate.
- **Dead code:** `app/src/screens/PlaceholderScreen.tsx` and the `common.comingSoon` string are no
  longer used by any route.
- **Generated or local artefacts in the folder:** `app/dist-web/`, `app/.expo/`,
  `backend/data/gym.sqlite` and `app/.env` are present. They are git-ignored by `src/.gitignore`, and
  `app/.env` holds only the non-secret example values.
- **CI not exercised:** the workflow file exists but, as the README says, has never run on GitHub.
- **Mixed TypeScript versions:** core and backend use TypeScript 7 (native `tsgo`) and the app uses
  TypeScript 6 (an Expo requirement). This is documented, but it is why the platform-specific binary
  problem in §0 affects only core and backend.
- **Test quality:** the tests are behaviour-focused and use requirement ids in their names, for example
  "isolates users (NFR-21)" and "shows a guiding empty state and rejects an empty name (NFR-3)". They
  cover edge cases such as DST-safe buckets, refresh-token replay, nonce replay, restore detection and
  interrupted re-synchronisation. Two backend suites start a real HTTP server.

### 4.5 Overall assessment

| Aspect | Assessment |
|---|---|
| Functional completeness | Very high: 34/35 FRs as stated, all Should and Could items included. FR-32 needs only a mail provider. |
| Core loop (plan → log → last time → progress) | Fully realised. Fast pre-filled logging, previous results, PR badges and a clear estimate-labelled prediction. |
| Offline-first and sync | Strongest area, beyond the requirements (restore detection, conflict UI, shared-device protection). |
| Security and privacy | Strong engineering. The gaps are a custom auth service instead of a proven solution, no OWASP review, an incomplete privacy policy (no lawful basis, placeholders, not published) and emails in clear. |
| Operations and release | The weakest area: no deployed environments, no monitoring or crash reporting, single-node backend, no store distribution. Most of this is outside what code alone can deliver, and the README is honest about it. |
| Readiness against §7 | Not yet releasable: criteria 1, 4 and 6 are partly met, and criterion 5 (usability testing) and the store release are still open. The remaining work is mainly integration and operations: mailer, hosting, monitoring, store setup, privacy policy. Only two code fixes stand out: the statistics re-computation (§4.3 #1–2) and history editing (§4.2). |
