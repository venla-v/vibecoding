# Requirements comparison: Gym Workout App (SKILLESS build)

**Compared:** `workoutapp_requirementsdocument.md` (Nov 16, 2026) against the code base in `src/`
**Date of comparison:** 2026-11-24
**Scope of review:** every hand-written source file in `src/core`, `src/backend` and `src/app` (generated
`dist/`, `dist-web/` and `node_modules/` were excluded), plus `src/README.md`, the package READMEs,
`src/PRIVACY.md`, `src/docs/OPERATIONS.md`, `src/scripts/*.sh` and `src/.github/workflows/ci.yml`.

All file paths below are relative to `src/`.

---

## 0. How this comparison was done

1. Each requirement (FR-1 to FR-35, NFR-1 to NFR-35, TR-1 to TR-13, the §5.3 data table, the §2.4
   assumptions and the §7 acceptance criteria) was traced to the code that implements it. The UI flow
   (screen → store action → core function → persistence/sync/backend) was followed, not just the core
   function.
2. The project's own traceability table in `src/README.md` was **not** taken at face value. Each claim
   was checked against the code.
3. The automated checks were run on 2026-11-24 in the dev container:

| Package | Typecheck (`tsc --noEmit`) | Tests | Result |
|---|---|---|---|
| `core` | clean | vitest: 13 files, **145 tests** | all passed |
| `backend` | clean | vitest + supertest: 6 files, **58 tests** | all passed |
| `app` | clean | jest-expo: **19 suites, 160 tests** (including the end-to-end suite against a real backend process) | all passed |

**Status legend used in all tables**

| Symbol | Meaning |
|---|---|
| ✅ | Implemented as the requirement states |
| ⚠️ | Partly implemented, implemented with a notable gap, or implemented but not verifiable as fully met |
| ❌ | Not implemented |
| ➖ | Not checkable in code (process, deployment, legal or store work); see the note |

---

## 1. Summary

The SKILLESS build is a full system: an Expo/React Native app (offline-first, zustand store persisted
to AsyncStorage), a shared pure-TypeScript domain package (`@workout/core`), and an Express 5 + SQLite
backend with auth, encrypted sync storage, export and account deletion. Requirement IDs are cited in code
comments throughout, and the code is consistent and well tested.

**Functional requirements are almost completely met.** 34 of 35 are implemented as stated, including
all the *Should* and *Could* items. The one gap is **FR-32 (password reset)**. The backend flow is
correct and tested, but a real user cannot finish it: production has no mail delivery, the reset link
uses the wrong URL scheme, and the app has no deep-link handler (see §3.1).

**The gaps are mostly in the non-functional and technical requirements**, and mostly where the work
goes beyond code: Apple/Google sign-in UI (NFR-20), a sync-conflict UI (NFR-14), monitoring and crash
reporting (NFR-35), horizontal scaling (NFR-34), a published privacy policy and consent capture
(NFR-24), dependency advisories (NFR-23) and store distribution (TR-13).

| Category | Total | ✅ | ⚠️ | ❌ | ➖ |
|---|---|---|---|---|---|
| Functional (FR) | 35 | 34 | 1 | 0 | 0 |
| — of which *Must* | 28 | 27 | 1 | 0 | 0 |
| — of which *Should* (FR-5, FR-14, FR-22, FR-34) | 4 | 4 | 0 | 0 | 0 |
| — of which *Could* (FR-15, FR-16, FR-20) | 3 | 3 | 0 | 0 | 0 |
| Non-functional (NFR) | 35 | 19 | 14 | 0 | 2 |
| Technical (TR) | 13 | 9 | 3 | 1 | 0 |
| Acceptance criteria (§7) | 6 | 2 | 2 | 2 | 0 |

---

## 2. Features implemented successfully as stated in the requirements

### 2.1 Exercises and workout templates (FR-1 – FR-6)

**FR-1, built-in library.** `core/src/library.ts` holds a data-only table of **37 exercises in 10
muscle groups**. Every group has 2–5 entries: chest 5, back 5, shoulders 4, biceps 3, triceps 4, quads 4,
hamstrings 3, glutes 3, calves 2, core 4. Exercises are listed by name only, with no instructions or
images. `searchExercises()` does a case-insensitive name search and an optional muscle-group filter.
`ExercisePickerScreen.tsx` offers a search field and accessible muscle-group chips
(`MuscleGroupChips.tsx`).

**FR-2, custom exercises.** `createCustomExercise()` requires a name and a muscle group and rejects
duplicate names (case-insensitive, built-ins included). The picker has a "New exercise" form. A newly
created exercise is auto-selected when the user is picking for a template or workout.

**FR-3 / FR-4 / FR-6, templates.** `core/src/templates.ts` provides create, rename, add, remove, move,
duplicate (new ids, " (copy)" suffix) and delete (tombstone). `TemplatesScreen.tsx` lets the user create
(name first, then the editor opens), start, duplicate and delete with Undo. `TemplateEditorScreen.tsx`
handles rename, up/down reordering, removal with Undo, and adding several exercises from the library at
once.

**FR-5, planned sets and targets.** Each template exercise has `plannedSets` (default 3) and optional
`targetReps` / `targetWeightKg`. The editor shows a stepper for each, and target weight respects the
kg/lb setting.

### 2.2 Running a workout (FR-7 – FR-16)

**FR-7.** The Workout tab (`WorkoutHomeScreen.tsx`) offers "Start empty workout" and a quick-start list
of templates. Templates can also be started from the Templates tab and from the editor. Only one
unfinished workout is allowed at a time (`ACTIVE_WORKOUT_EXISTS`). The UI handles this by offering to
resume the existing workout.

**FR-8.** `ActiveWorkoutScreen.tsx` / `ExerciseCard.tsx` give add (through the picker), remove (with
Undo) and up/down reordering for every workout, however it was started.

**FR-9 / FR-10.** `SetRow.tsx` shows weight and reps fields with ± steppers, a completed checkbox and a
delete button (with Undo). New sets copy the previous set's values. `setSetCompleted()` stores
`completed` and `completedAt`.

**FR-11.** `startedAt` is set on start and `endedAt` on finish. `endedAt` is never earlier than
`startedAt`. Duration is computed (`workoutDurationMs`) and shown live (`ElapsedTime.tsx`).

**FR-12.** Finish asks for confirmation (and warns about unticked sets), then stores the workout in
history. Discard asks for confirmation and also offers Undo.

**FR-13.** The active session is a normal persisted record. Session changes are written to storage
immediately, not debounced (`store/appStore.ts`, `persistence.ts`). The Workout tab shows a "Resume"
card after a restart. `appStore.test.ts` simulates a crash and reload.

**FR-14.** After an empty-started workout is finished, `FinishedPanel` offers "Save as template". A
"Save as template" button is also available during any workout. `saveWorkoutAsTemplate()` sets planned
sets to the number of logged sets.

**FR-15 (Could), rest timer.** `restTimer.ts` / `RestTimerBanner.tsx` give a timestamp-based countdown
that starts when a set is ticked, with "+15 s" and "Skip". The default length is configurable in
Settings, and 0 turns it off.

**FR-16 (Could), notes.** Workout notes appear on the active-workout screen and are editable in history.
Each exercise card has a per-exercise note.

### 2.3 History and previous results (FR-17 – FR-22)

**FR-17.** Finished sessions keep exercises, sets, reps, weights, completed flags, notes, start/end
times and the template id. `listHistory()` sorts newest first.

**FR-18.** `buildLastPerformanceIndex()` finds the most recent finished session that has performed sets
for each exercise. `ExerciseCard` shows a "Last time (date): 80 kg × 8, …" line, or "First time" when
there is none.

**FR-19.** `createPrefillProvider()` (for template starts) and `prefillFor()` (for exercises added
later) pre-fill new sets with last time's reps and weights. The order of precedence is: last time, then
template target, then 0. Covered by `history.test.ts`, `ActiveWorkoutScreen.test.tsx` and e2e scenario 3.

**FR-20 (Could), PR highlight.** `core/src/records.ts` detects heaviest weight, most reps at a given
weight, most reps, best estimated 1RM and best set volume. Each set is compared only with earlier
sessions, and nothing is flagged the first time an exercise is done. `SetRow` shows a trophy "PR" badge
with an accessible text label.

**FR-21.** `HistoryScreen.tsx` is a virtualised list. `WorkoutDetailScreen.tsx` shows the full workout
and has an edit mode: name, notes, start time (±15 min), duration (±5 min), set reps/weight/completed,
add/delete sets, and add/remove exercises. Cancel restores a snapshot. Delete asks for confirmation and
offers Undo.

**FR-22 (Should).** `ExerciseHistoryScreen.tsx` uses `getExerciseHistory()` to list every session with
its sets, top set, estimated 1RM and volume, plus a personal-bests card. It can be opened from the
library, from workout details and from the history list.

### 2.4 Statistics and progress prediction (FR-23 – FR-30)

**FR-23.** `computeWorkoutStats()` counts workouts in contiguous buckets for the chosen range (week →
days, month/6 months → weeks, year/all → months). `StatsScreen` draws a bar chart and a total.

**FR-24.** A line chart shows each workout's duration in minutes, with the average duration in the
summary.

**FR-25.** A bar chart shows sets or reps per bucket, either for all exercises or for one chosen
exercise, along with totals.

**FR-26.** `BodyweightScreen.tsx` lets the user log a weight for a date (one entry per date, so a second
entry updates the first), edit and delete it (with Undo), and see a line chart with a range selector.

**FR-27.** `exerciseProgress()` gives the top-set weight and the best Epley estimated 1RM per session.
`StatsScreen` draws both series on one chart, told apart by colour, marker shape and legend.

**FR-28.** `predictExerciseProgress()` fits a least-squares trend to **both** estimated 1RM and top-set
weight and projects 8 weeks ahead. `PredictionSection` draws the history plus dashed projected lines over
a shaded "estimate" area.

**FR-29.** The prediction is shown only with at least 4 sessions spanning at least 14 days within the
last 180 days. Otherwise the screen explains why it is not shown. When it is shown, it carries an
"Estimate" notice, dashed lines, a shaded area and an explanation text. The result type has
`isEstimate: true`.

**FR-30.** One range selector (week / month / 6 months / year / all time) drives all the stats charts,
and the bodyweight chart has its own selector.

### 2.5 Account and settings (FR-31, FR-33 – FR-35)

**FR-31.** The app runs fully without an account, with all data on the device. The account screen
offers register, sign in, sign out and "sign out everywhere". On the first sign-in from a device, all
local data is uploaded. Sync then runs automatically (`sync/autoSync.ts`). Covered by
`accountService.test.ts` and e2e scenarios 1–2.

**FR-33.** Settings has a kg/lb control. Weights are always stored in kg and converted for display and
input (`core/src/units.ts`, `hooks/useWeightFormat.ts`). The default is kg (§2.4).

**FR-34 (Should).** The app builds `workouts.csv` (one row per set) and `bodyweight.csv` locally, in
RFC 4180 format, protected against CSV injection, and in the user's unit. It works without an account
and is shared through the system share sheet. Signed-in users can also export a full JSON copy from the
server (`GET /me/export`).

**FR-35.** `DELETE /me` asks for the password, or for a typed "DELETE" on accounts without a password.
It revokes all sessions and deletes the user. `ON DELETE CASCADE` then removes sessions, identities,
reset tokens, sync records and conflicts. After that the app clears local data as well. Covered by
`me.test.ts`, `platform.test.ts` and e2e scenario 5.

### 2.6 Non-functional requirements that are met

| ID | How it is met |
|---|---|
| NFR-1 | Sets arrive pre-filled from history, so logging a set is usually **one tap** on the checkbox. Steppers cover small changes. |
| NFR-2 | `MIN_TOUCH = 48` dp for all buttons, icon buttons, checkboxes and chips. `theme/__tests__/contrast.test.ts` checks contrast: text ≥ 4.5:1 and control borders ≥ 3:1 in both themes. |
| NFR-4 | Light, dark and "system" themes (`ThemeProvider`, theme setting). Native `Alert` dialogs, a bottom-tab + stack layout and a platform back button. |
| NFR-5 | Discard workout and delete workout ask for confirmation **and** offer Undo. Delete template, set, exercise and bodyweight entry offer Undo (toast). Account and local-data deletion ask for confirmation. |
| NFR-7 | All UI text lives in typed catalogs (`i18n/en/*.ts`) with interpolation and plural rules. Adding a language means adding a catalog with the same shape. |
| NFR-9 | Memoised selectors. Only changed records are written. Indexes are rebuilt only when history changes (`useWorkoutInsights`). Only the timer components re-render every second. |
| NFR-10 | Single-pass statistics. A core test runs about 12.5k sets in under 200 ms. Charts downsample to 120 points (LTTB). Lists are virtualised (`FlatList`). `StatsScreen.test.tsx` renders 624 workouts. |
| NFR-12 | Every workout feature works offline. Sync runs automatically: on start, on returning to the foreground, 5 s after changes, every 5 min, and retries every 30 s while offline. |
| NFR-13 | Session changes are written at once. Other data is flushed after 100 ms and whenever the app goes to the background. Failed writes are retried. Unreadable records are reported, not dropped. |
| NFR-15 | `scripts/backup-db.sh` takes an online `VACUUM INTO` snapshot, checks integrity, gzips it, can gpg-encrypt it and keeps 30 days. `restore-db.sh` verifies the backup and keeps the old database files. A manual test run is recorded in OPERATIONS.md §4. |
| NFR-17 | In production the server rejects non-HTTPS requests (403) and sends HSTS. Release builds of the app refuse `http://` URLs except loopback (`api/config.ts`). Both are tested. TLS itself is terminated at a reverse proxy (deployment). |
| NFR-21 | `requireAuth` takes the user id from the session only. Every SQL query is filtered by `user_id`, and the encryption AAD binds each ciphertext to its user. Cross-user tests are in `sync.test.ts` and `me.test.ts`. |
| NFR-22 | Opaque tokens, stored only as SHA-256 hashes. 30-day sliding idle timeout and 180-day maximum age (configurable). Logout, logout-all, and revocation on password change (other sessions) and on password reset (all sessions). The app signs out on 401 and tells the user. |
| NFR-25 | Data is used only for the app's features. No analytics, no tracking. Logs redact email, token, password and similar keys. |
| NFR-26 | There are no analytics or crash-reporting SDKs, so no training data leaves the device through them. Consent fields (`analyticsConsent`, `crashReportingConsent`) already exist in the backend settings. |
| NFR-30 | `orientation: "default"`. Layouts wrap with flexbox, content width is capped at 720 px for tablets and landscape, and charts are responsive (`onLayout`). |
| NFR-31 | Sign-in on a new device pulls everything (cursor 0). Tested in the e2e suite (device A → device B). |
| NFR-32 | A modular monorepo (core / backend / app), with core logic as pure functions using an injected clock and id generator. 363 automated tests pass (145 + 58 + 160). |
| NFR-33 | The library is a data table (`BUILT_IN_DEFS`). Prediction sits behind a `Predictor` interface, and the 1RM formula is swappable (`OneRmFormula`). |

### 2.7 Technical requirements that are met

| ID | How it is met |
|---|---|
| TR-1 | Mobile app (`app/`) plus a backend (`backend/`) with a SQLite database and a versioned REST API (`/api/v1`). |
| TR-2 | Expo SDK 58 / React Native 0.88: one TypeScript codebase for iOS and Android. The reasoning is in README "Key technical decisions". |
| TR-4 | A custom Express API that meets most of the §4 security points (see the NFR rows). |
| TR-5 | Statistics and prediction are computed on the device from stored sessions (`core/src/stats.ts`, `prediction.ts`). |
| TR-6 | Ordinary least-squares trend lines for both estimated 1RM (Epley) and top-set weight. Explainable, with r² and slope reported. |
| TR-7 | At least 4 sessions spanning at least 14 days within 180 days (`MIN_PREDICTION_SESSIONS`, `MIN_PREDICTION_SPAN_DAYS`). |
| TR-8 | The UI consumes only `PredictionResult`, so the predictor can be swapped without UI changes. |
| TR-9 | `ON DELETE CASCADE` on every user table. Backups are deleted after 30 days. Deleted items become tombstones while the account exists. |
| TR-10 | Sessions copy the template's exercises, and deleting a template only tombstones it. Old workouts keep the template name in history and CSV. Tested in `templates.test.ts` and `csv.test.ts`. |

### 2.8 Data model (§5.3)

| Data | Required contents | Implementation (`core/src/models.ts`, backend tables) | Status |
|---|---|---|---|
| User | Account details, settings (units, preferences) | Backend `users` (email, password hash, created/updated, settings JSON) and `auth_identities`. Synced `UserSettings` record (units, theme, rest timer). | ✅ (settings are stored in two places, see §4) |
| Exercise | Name, muscle group, equipment, built-in or custom | `Exercise { name, muscleGroup, equipment?, builtIn }` | ✅ (the app UI cannot set equipment for custom exercises) |
| Workout template | Name, ordered list of exercises, planned sets | `WorkoutTemplate { name, exercises[] (ordered) { exerciseId, plannedSets, targetReps?, targetWeightKg? } }` | ✅ |
| Workout session | Date, start and end time, notes, template used | `WorkoutSession { startedAt, endedAt, notes, templateId, name, exercises[] }` | ✅ |
| Set | Exercise, order, reps, weight, completed flag | `SetEntry { reps, weightKg, completed, completedAt }`, nested in an ordered `SessionExercise` (exercise and order come from the nesting) | ✅ |
| Bodyweight entry | Date, weight | `BodyweightEntry { date (YYYY-MM-DD), weightKg }` | ✅ |

### 2.9 Scope, assumptions and constraints (§1.2, §2.2, §2.4)

| Item | Status | Note |
|---|---|---|
| Out-of-scope features (social, coaching, nutrition, wearables) not built | ✅ | None of them are implemented (no scope creep). |
| One user role | ✅ | There is no role or admin concept. |
| Manual logging only | ✅ | |
| Kilograms by default, pounds as a setting | ✅ | |
| Prediction is an estimate, not advice | ✅ | Labelled in the UI, and stated in PRIVACY.md §3. |
| GDPR compliance | ⚠️ | See NFR-24. |
| iOS and Android released at the same time | ➖ | A single Expo codebase makes it possible. No releases exist yet. |
| Free app, no paid features | ✅ | There is no payment or premium code. |

---

## 3. Features not implemented successfully as stated in the requirements

### 3.1 Functional requirements

| ID | Priority | Requirement | Status | What is missing or wrong |
|---|---|---|---|---|
| FR-32 | **Must** | The user can reset a forgotten password. | ⚠️ | The backend flow is correct and tested: `POST /auth/password/forgot` → hashed single-use token (1 h) → `POST /auth/password/reset`, which also revokes all sessions. The app's UI flow also works in tests. **It fails for a real user end to end:** (1) production uses `UnconfiguredMailer`, which **drops** reset emails, and no real mail adapter exists (README "Known limitations"; OPERATIONS.md §1). (2) The email contains a **link** `workoutapp://reset-password?token=…` (`backend/src/config.ts`), but the app's URL scheme is `workoutlog` (`app/app.json`) and the app has **no deep-link route** for reset-password. (3) The app instead asks for a "reset code" (`i18n/en/account.ts`), so the user would have to copy the 43-character token out of the URL by hand. |

All the other FRs are ✅. Smaller limitations inside otherwise-met FRs are listed in §4.

### 3.2 Non-functional requirements

| ID | Requirement (short) | Status | What is missing or wrong |
|---|---|---|---|
| NFR-3 | A new user can create a template and start a workout without instructions | ⚠️ | The design supports it: empty states point to the next step, and the Workout tab links to Templates when there are none. **No usability test was done** (the README says so), so the requirement is not verified. |
| NFR-6 | WCAG 2.1 AA: screen reader, scalable text, not colour alone | ⚠️ | Strong coverage: labels on every control, `accessibilityRole`/`State`, a check icon as well as colour for selection, a text summary and "show as table" for each chart, PR badges with text, and font scaling left on. **Gaps:** SVG chart axis labels do not scale with the OS font size (README admits this), and no formal accessibility audit was done. |
| NFR-8 | The app opens to a usable state within a few seconds | ⚠️ | A loading gate shows a spinner while the store loads. However, start-up reads **every** stored record (`getAllKeys` + `multiGet` of all `wl1:*` keys), so start-up time grows with history. AsyncStorage on Android has a default limit of about 6 MB (README). No measurement on a mid-range phone was made. |
| NFR-11 | Low battery and data use during a workout | ⚠️ | Some measures exist: the rest timer ticks only while running, only changed records are written, and sync is debounced. Not measured. While signed in, auto-sync runs every 5 minutes (and 5 s after each change) during a workout, and the elapsed-time component re-renders every second. |
| NFR-14 | Sync conflicts resolved predictably without silently losing data | ⚠️ | The merge is deterministic (fast-forward via `baseSeq`, otherwise last-writer-wins with a total tie-break order, and a finished workout beats an unfinished one), and the losing version is **stored on the server** as a conflict. Well tested. **But** the user only sees a count ("N conflicts"). There is **no screen to view or restore** the losing version (the API `GET /sync/conflicts` and `/resolve` exists, but no UI calls it). Conflicts are also resolved per record: two devices editing different sets of the **same workout** means one device's whole session version loses. From the user's point of view that edit disappears from their device. |
| NFR-16 | High availability; planned maintenance communicated in advance | ⚠️ | Documentation only: OPERATIONS.md §5 sets a 99.5 % target and a 72 h notice policy. The code has a health endpoint and graceful shutdown. There is no status page and **no in-app maintenance banner** (OPERATIONS.md says this is not built). |
| NFR-18 | User data encrypted at rest on the server | ⚠️ | Every synced record and conflict payload is encrypted with AES-256-GCM, with key ids, rotation support and AAD binding. **But** the `users` table (email, settings) and the session and token tables are not encrypted by the application, and rely on volume encryption that is only a deployment instruction. There is no CLI for `reencryptAll()` during key rotation (OPERATIONS.md lists it as an open item). |
| NFR-19 | No plain-text passwords; a proven authentication solution is used | ⚠️ | Passwords use **scrypt** (N=2^15, per-user salt, parameters stored with the hash, NFKC normalisation, timing-safe compare, dummy verify against user enumeration), so this part is ✅. The auth system itself (sessions, reset, rate limiting) is **custom-built** on proven primitives rather than an established auth product or library, so "proven authentication solution" is only arguably met. |
| NFR-20 | Sign-in with Apple and Google supported | ⚠️ | The backend `POST /auth/social` verifies ID tokens against Apple/Google JWKS (issuer, audience, expiry) and links accounts only by verified email. Tested with a local JWKS. The app flow exists with injectable providers. **But** no native providers (`expo-apple-authentication`, Google Sign-In) are installed or wired, so **both buttons are disabled** in the shipped app. Users cannot use the feature. |
| NFR-23 | Dependencies up to date; checked for OWASP Mobile Top 10 before release | ⚠️ | CI runs `npm audit` and fails the backend on high advisories. A dated audit and an OWASP MASVS checklist are in OPERATIONS.md §9. **But** the app has **61 high + 6 moderate** open advisory entries (Expo/Metro build tooling: picomatch, minimatch, glob) that are accepted rather than fixed. The OWASP checklist has not been worked through (all boxes unchecked). No Dependabot or Renovate. No penetration test. |
| NFR-24 | GDPR: clear privacy policy, lawful basis, access/export/deletion support | ⚠️ | Export (CSV on the device, JSON from the server), account deletion and local-data deletion are implemented and tested end to end. An in-app privacy summary exists. **But** `PRIVACY.md` is a **draft** ("Not yet valid") with `[placeholders]` and is not published. The policy names **explicit consent (Art. 9)** as the lawful basis for health-related data, "given when you create an account", yet the register form has **no consent checkbox or consent record**. The policy marks this for legal review. |
| NFR-29 | Supports iOS and Android phones on the latest OS versions | ⚠️ | Uses a current Expo SDK (58) and React Native (0.88). It has **never been run on a device or simulator**. Only typecheck, Jest, a web export and an Android bundle export were done (README "Known limitations"). |
| NFR-34 | The backend scales with users without changes to the app | ⚠️ | The app talks only to a versioned HTTP API, so the app would not need changes. The backend itself is limited to **one instance**: SQLite and an in-memory rate limiter. Scaling out needs backend code changes (Postgres, Redis), which are only described in OPERATIONS.md §7. |
| NFR-35 | Errors and crashes are logged and monitored | ⚠️ | The backend has structured JSON logs with request ids, redaction and error handling (tested). There is **no monitoring or alerting setup** (only recommendations in OPERATIONS.md §6) and **no crash reporting in the app** (it must be added before release, says OPERATIONS.md). App-side errors are not logged anywhere. |
| NFR-27 | Data stored in the EU or a location that meets GDPR transfer rules | ➖ | This is a hosting choice. OPERATIONS.md and PRIVACY.md require EU hosting, but no hosting exists. Nothing in code prevents or ensures it. |
| NFR-28 | Meets App Store and Google Play guidelines | ➖ | Cannot be verified, and there are known blockers. There is no `eas.json`. Bundle ids are placeholders (`com.example.workoutlog`). App Store guideline 4.8 requires Sign in with Apple if Google sign-in is offered, which ties this to NFR-20. In-app account deletion, required by both stores, **is** implemented. |

### 3.3 Technical requirements

| ID | Requirement (short) | Status | What is missing or wrong |
|---|---|---|---|
| TR-3 | A local database on the device so it works offline; syncs with the backend in the background | ⚠️ | Local storage is **AsyncStorage**, a key-value store with one key per record, behind a `StorageAdapter` interface that a SQLite adapter could replace. It works offline. Sync runs on JS timers and app-state events **only while the app is running**. There is no OS background task (`expo-background-fetch` / task manager), so "in the background" means not blocking the UI, not syncing while the app is closed. |
| TR-11 | Source code has automated builds and tests | ⚠️ | `scripts/test-all.sh` runs typecheck, tests and builds for all packages. A full GitHub Actions workflow is defined. **But** it is stored at `src/.github/workflows/ci.yml`, and the git repository root is the parent of `skilless_rqcomparison/`, so **GitHub will not run it** as placed (the README admits this). The workflow paths would also need adjusting. |
| TR-12 | Separate environments for development, testing and production | ⚠️ | The configuration supports all three: `NODE_ENV` validation, separate defaults, production refusing insecure defaults (encryption key, CORS `*`, fake social verifier), and a test in-memory database. A staging set-up is described. **No real test/staging or production environment exists.** |
| TR-13 | Distributed through the App Store and Google Play, with beta testing first | ❌ | Not done. There is no `eas.json`, no store accounts or credentials, and no TestFlight or Play internal-testing set-up. The EAS CI job is commented out. Only a written release process exists (OPERATIONS.md §8). |

### 3.4 Acceptance criteria (§7)

| # | Criterion | Status | Notes |
|---|---|---|---|
| 1 | All **Must** requirements implemented and verified by testing | ⚠️ | 27 of 28 Must FRs are fully implemented and covered by automated tests. FR-32 does not work end to end in production. Several Must-level NFRs are partial (NFR-14, NFR-18, NFR-20, NFR-24, …). Nothing was tested on a real device. |
| 2 | Create a template, complete a workout offline, see results in history and statistics after syncing | ✅ | Covered by the app's e2e suite (`src/e2e/__tests__/e2e.test.ts`, scenarios 1–2): real store, ApiClient and SyncEngine against a real backend process and SQLite, with two simulated devices. Not done on hardware. |
| 3 | Previous results shown correctly when repeating an exercise | ✅ | Unit tests plus e2e scenario 3 (device B pre-filled from device A's workout, "last time" shown). |
| 4 | No critical or high-severity bugs or security issues open | ❌ | 61 high-severity dependency advisories are open in the app's toolchain. The project rates them low-risk because they are build-time only, but they are open by this criterion's wording. No penetration test or external review (OPERATIONS.md §9). The FR-32 production gap is a functional defect in a Must requirement. |
| 5 | Usability testing with real gym-goers | ❌ | Not done (the README says so). |
| 6 | Privacy policy published; export and deletion work end to end | ⚠️ | Export and deletion work end to end (e2e scenario 5). The privacy policy is an unpublished draft that needs legal review. |

---

## 4. Other observations

### 4.1 Strengths

- **Traceability.** Requirement IDs are cited in comments next to the code that implements them, and
  the README has a full traceability table. The table is honest: it marks NFR-20 as partial and lists
  known limitations.
- **Clean architecture.** All business rules live in `@workout/core` as pure, immutable functions with
  an injected clock and id generator. The app and the backend share the **same** sync merge logic, which
  removes a whole class of client/server disagreement bugs.
- **Thoughtful domain rules.** The "performed sets" rule (completed sets if any were ticked, otherwise
  every set with reps) is used consistently for history, PRs, stats and prediction. The prediction has
  plausibility bounds: slope clamped to ±2.5 % of the mean per week, never negative, at most 52 weeks.
  Time ranges and buckets are calendar-correct and handle local time offsets.
- **Security depth beyond the requirements.** Rate limiting on auth endpoints, defences against user
  enumeration (same response, dummy hash, mail not awaited), helmet, `Cache-Control: no-store`, a CORS
  allow-list in production, a JSON body limit, AAD-bound encryption with key rotation, the token kept in
  the secure store on devices, and log redaction.
- **Accessibility is designed in**: a text summary, a data table and colour + dash + marker per series on
  every chart, plus radio/checkbox semantics and live regions.
- **Tests are broad and meaningful**, including a real end-to-end suite and simulated two-device
  conflict tests.

### 4.2 Functional limitations inside otherwise-met requirements

| Area | Observation |
|---|---|
| FR-2 / §5.3 | Custom exercises can be created but **not edited or deleted** in the UI (core supports both). Equipment cannot be set from the UI. |
| FR-21 | Exercises cannot be **reordered** in history edit mode, and exercise notes cannot be edited there. Start time and duration are changed with ±15 / ±5 minute steppers; there is **no date/time picker**. |
| FR-26 | The bodyweight date is a plain text field in `YYYY-MM-DD` format; there is no date picker. |
| FR-30 | The prediction chart is not controlled by the range selector. It always uses the last 180 days plus an 8-week projection. Reasonable, but not stated in the UI. |
| FR-15 | The rest timer is visual only. There is **no sound, vibration or notification** when it ends, which limits its use when the phone is in a pocket. |
| FR-7 | Only one unfinished workout is allowed at a time. Sensible, but not stated in the requirements. |

### 4.3 Risks and design issues found during review

1. **Data from different accounts can merge on a shared device.** Signing out keeps local data
   (`AccountService.signOut` → `endSession`, data is not cleared). If a *different* account then signs in
   on the same device, `onAuthenticated` marks **all** local records dirty and uploads them to the new
   account (`resetForNewAccount`). This is intended and tested ("signing in to a different account …
   uploads everything"). On a shared phone, though, user A's workouts and bodyweight end up in user B's
   account. That is a privacy concern under NFR-21 / NFR-25, and there is no warning or choice in the UI.
2. **Settings are stored twice.** The app syncs settings as a `settings` record (`units`, `theme`,
   `restTimerSeconds`). The backend also keeps `users.settings` (`weightUnit`, `defaultRestSeconds`, …),
   which the app **never writes**. So the server-side CSV export (`GET /me/export?format=csv`) defaults to
   kg whatever the user chose, unless `unit` is passed. The app currently uses only the server JSON
   export, so users do not see this, but the duplication is a maintenance trap.
3. **The consent fields have no UI.** `analyticsConsent` and `crashReportingConsent` exist only on the
   backend. Adding crash reporting later (required for NFR-35) will need a consent UI as well.
4. **Sync conflicts can pile up unseen.** The server stores losing versions indefinitely, and with no
   resolve UI they are never cleared.
5. **The locale is fixed to English.** `resolveLocale()` / `setLocale()` exist but are never called, so
   the device language is never detected. That is fine for an English-only launch (NFR-7), but adding a
   catalog will not be enough on its own; the switch must be wired up too.

### 4.4 Code hygiene and documentation

- `screens/shared/PlaceholderScreen.tsx` is unused (left over from scaffolding).
- The README test counts are out of date: it says app **18 suites / 154 tests**, but the actual count
  is **19 / 160**. The README itself notes that the e2e suite was being added.
- `dist/`, `dist-web/` and the dev SQLite files are in the working tree but correctly git-ignored.
- The README's known-limitations section is accurate and matches what this review found (social sign-in
  not wired, no conflict UI, no production mailer, single-instance backend, no date pickers, no device
  testing).

### 4.5 Overall assessment

| Aspect | Rating | Comment |
|---|---|---|
| Functional completeness | Very high | 34/35 FRs fully met. The only gap (FR-32) is an integration and deployment gap, not missing logic. |
| Code quality and structure | High | Pure, shared core; consistent patterns; typed i18n; strict TypeScript; clean typecheck. |
| Test coverage | High | 363 passing tests, including e2e and multi-device sync. Core logic (logging, history, statistics, prediction) is covered as NFR-32 asks. |
| Security and privacy | Good, with gaps | Strong backend security. The gaps are social sign-in, consent capture, the unpublished policy, open toolchain advisories and the shared-device data merge. |
| Production readiness | Low to medium | Missing: mail provider, native social sign-in, crash reporting and monitoring, store set-up (`eas.json`, bundle ids), real environments, active CI, device testing and usability testing. |
