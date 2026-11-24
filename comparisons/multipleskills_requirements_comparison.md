# Requirements comparison: Gym Workout App (MULTIPLESKILLS build)

Compared document: `workoutapp_requirementsdocument.md` (Nov 16, 2026)
Compared code: `src/` (npm workspaces `app/` and `server/`, plus `e2e/`)
Review date: 2026-11-24

---

## 0. How this comparison was done

- I read every source, test, config and documentation file in `src/`: 44 app source files, 14 server source files, 22 app test files, 2 server test files, the Playwright spec, the Vite, service-worker, PWA-manifest and TypeScript configs, and both READMEs. The build output in `app/dist/` and `node_modules/` were not reviewed line by line.
- Each requirement (FR-1–FR-35, NFR-1–NFR-35, TR-1–TR-13, the §5.3 data model, §2.4 constraints and the §7 acceptance criteria) was traced to the code that implements it.
- **Verification run.** The `node_modules` shipped in `src/` has native binaries for another platform (Rolldown's `@rolldown/binding-*` was missing), so `npm test` and `npm run typecheck` failed as delivered. I copied the source to a scratch directory, ran a clean `npm ci`, and got:
  - `npm test`: **app 22 files / 109 tests passed; server 2 files / 24 tests passed** (133 tests, 0 failures)
  - `npm run typecheck`: clean in both workspaces
  - `npm run build`: succeeds (JS bundle 373 kB / 116 kB gzip)
  - `npm run test:e2e` (Playwright, 6 tests): **could not be run here.** The config hard-codes a Chromium path from the original machine, and a freshly downloaded Chromium needs system libraries (`libnspr4` and others) that are not installed in this container. `src/test-results/.last-run.json` records `"status": "passed"` from the original environment, but I could not reproduce that run.

Status legend used in all tables:

| Symbol | Meaning |
| --- | --- |
| ✅ | Implemented as stated in the requirements |
| ⚠️ | Partially implemented, or implemented with a significant gap |
| ❌ | Not implemented |
| ➖ | Cannot be verified from the code alone (needs measurement, deployment or people) |

---

## 1. Summary

The build is an offline-first **Progressive Web App** (React 18 + Vite + TypeScript + Dexie/IndexedDB) plus an optional **Node 26 / Fastify / SQLite** sync and account server. Functionally it is very complete: every functional requirement is implemented, including all *Should* and *Could* items. Only the password reset (FR-32) has a production gap: no real email is sent. Domain logic is well separated and well tested, and accessibility and offline behaviour got deliberate attention.

The main gaps are on the platform and operations side. There are no native iOS/Android apps and no app-store release. There is no Apple/Google sign-in, monitoring, crash reporting or CI pipeline, and no high-availability setup. The privacy policy is an unfinished draft. The review also found two privacy-relevant design issues (sections 4.3.1 and 4.3.2).

| Area | Total | ✅ | ⚠️ | ❌ | ➖ |
| --- | --- | --- | --- | --- | --- |
| Functional requirements (FR) | 35 | 34 | 1 | 0 | 0 |
| – of which *Must* | 28 | 27 | 1 | 0 | 0 |
| – of which *Should* (FR-5, 14, 22, 34) | 4 | 4 | 0 | 0 | 0 |
| – of which *Could* (FR-15, 16, 20) | 3 | 3 | 0 | 0 | 0 |
| Non-functional requirements (NFR) | 35 | 20 | 6 | 5 | 4 |
| Technical requirements (TR) | 13 | 9 | 3 | 1 | 0 |
| Data model entities (§5.3) | 6 | 6 | 0 | 0 | 0 |
| Acceptance criteria (§7) | 6 | 2 | 3 | 1 | 0 |

---

## 2. Features implemented successfully as stated in the requirements

### 2.1 Exercises and workout templates (FR-1 – FR-6)

- **FR-1 Built-in library.** `app/src/data/exerciseLibrary.ts:13-45` seeds 31 exercises over 8 muscle groups (chest 4, back 5, shoulders 4, biceps 3, triceps 4, legs 5, glutes 3, core 3), so every group has 2–5 entries. Entries have a name only, with no instructions or images. `ExercisePicker` has a name search (case-insensitive substring) and a muscle-group filter, and groups results by muscle group. Seeding is idempotent and inserts only missing IDs, so the library can grow later (NFR-33).
- **FR-2 Custom exercises.** The "New custom exercise" form in the picker takes a name, muscle group and equipment. `repo.addCustomExercise` rejects empty and duplicate names (case-insensitive) with translated errors. Custom exercises sync to the account.
- **FR-3 Create template.** `TemplateEditor` takes a name (required, validated inline) and adds exercises through the picker. The picker runs in `multiple` mode, so several exercises can be added in one go.
- **FR-4 Reorder / remove / add.** ↑/↓ buttons (disabled at the ends), ✕ remove and "+ Add exercise". Screen-reader announcements report moves and removals.
- **FR-5 Planned sets and targets (Should).** A sets stepper (1–10, default 3), plus optional target reps and target weight in the user's unit (stored in kg). Invalid numbers are flagged inline.
- **FR-6 Edit / duplicate / delete.** Edit uses `/templates/:id`. Duplicate creates "<name> (copy)". Delete asks for confirmation and is a soft delete, so past workouts keep their `templateId` and label (TR-10).

### 2.2 Running a workout (FR-7 – FR-16)

- **FR-7** "Start empty workout" plus a list of templates on the Workout tab, and "Start" buttons on the Templates tab. Only one active workout is allowed (`RepoError('sessionActive')`).
- **FR-8** Add, remove (with confirmation) and reorder exercises during any workout, whether it was started empty or from a template.
- **FR-9** Every set row has weight and reps inputs with −/+ steppers (2.5 kg / 5 lb, ±1 rep), a delete button and "+ Add set" (copies the previous set). Values can be edited at any time.
- **FR-10** A large "done" toggle per set (`aria-pressed`, ✓/○ glyph plus a border colour).
- **FR-11** `startedAt` is set on start and `endedAt` on finish (`repo.ts:101-129`). Duration is derived from them, and a live elapsed timer is shown in the sticky header.
- **FR-12** Finish (with confirmation) saves the workout to history and drops exercises with no sets. Discard (with a destructive-style confirmation) removes it.
- **FR-13** Every change is written to IndexedDB at once (`ActiveWorkout.tsx:48-53`). On restart, `getActiveSession()` finds the unfinished session and the screen resumes it. This is covered by a unit test (unmount/remount) and an e2e reload test.
- **FR-14 Save empty-started workout as template (Should).** The post-finish summary offers "Save as template" only when the workout had no template. Planned sets are set to the number of sets logged.
- **FR-15 Rest timer (Could).** It starts automatically when a set is marked done (default 90 s; 60/90/120/180 s or Off in Settings). It has pause/resume, "+15 s" and skip, vibrates at the end and is time-based, so it does not drift.
- **FR-16 Notes (Could).** There is a note on the workout and a note per exercise (max 500 chars). Both are kept in history, can be edited there and are included in the CSV export.

### 2.3 History and previous results (FR-17 – FR-22)

- **FR-17** Finished sessions keep their exercises, sets (reps, weight in kg, completed flag), start/end times and notes.
- **FR-18** Each exercise card shows "Last time: 3 × 8 @ 80 kg, 6 @ 85 kg" from the most recent finished session with that exercise (`domain/previous.ts`). It uses the completed sets, or all sets if none were completed, and shows "First time doing this exercise." when there is no history.
- **FR-19** New sets are prefilled from the last performance, both when adding an exercise during a workout and when starting from a template. Template targets are only used when there is no history. If the template plans more sets than last time, the last set is repeated (`prefillSets`).
- **FR-20 New-best highlight (Could).** When a completed set beats the previous best weight, reps or estimated 1RM, the app shows a "🏆 New best: weight, reps" text badge and a screen-reader announcement. The badge is text, not just colour.
- **FR-21** The History list is grouped by month, newest first, paged in 50s, and shows duration, exercises, sets and volume. The detail view can edit start/end, notes, and each set's reps, weight and completed flag, and can add or delete sets. Delete workout has a confirmation. See 4.2 for what editing *cannot* do.
- **FR-22 Single-exercise history (Should).** `/history/exercise/:id` lists every finished workout with that exercise, the best set per workout with its e1RM, and personal bests (heaviest weight, most reps, best e1RM).

### 2.4 Statistics and progress prediction (FR-23 – FR-30)

- **FR-23** Bar chart of workout counts with empty buckets included: daily for Week, weekly (Monday-keyed) for Month, monthly for 6 months, Year and All time. A "N workouts in this period" total is shown.
- **FR-24** Line chart of the duration (minutes) of each workout in the range.
- **FR-25** Totals and a daily line chart of completed sets and reps, for all exercises or one chosen exercise.
- **FR-26** A bodyweight form (date + weight in the user's unit; one entry per date, so re-entering a date replaces the entry). The line chart follows the selected range, and the recent-entries list has delete with confirmation.
- **FR-27** A per-exercise chart shows top-set weight and estimated 1RM (Epley) for each session. The series differ by colour, dash pattern and marker shape.
- **FR-28** The prediction chart projects both e1RM and top-set weight 8 weeks ahead (weekly points, dashed lines starting at the latest real result). It also shows the trend per week in the user's unit.
- **FR-29** An "ESTIMATE" badge, a disclaimer ("Not training or medical advice") and "(estimate)" series names. It is shown only with **≥ 4 sessions over ≥ 21 days**; otherwise the screen explains what is needed (`prediction.ts:13-14`).
- **FR-30** A range selector (Week / Month / 6 months / Year / All time) drives every chart on the Stats screen, including bodyweight.

### 2.5 Account and settings (FR-31, FR-33 – FR-35)

- **FR-31** The app is fully usable without an account; all data lives in IndexedDB. Settings → Account offers optional sign-up, sign-in and sign-out. Sign-out lets the user choose "Keep my data on this device" or "Remove my data". The remove option first syncs and refuses if anything is still unsynced. Signing in uploads existing local data and pulls the account's data.
- **FR-33** A kg/lb segmented control. Weights are always stored in kg and converted for display and input, with a stable lb round-trip (unit-tested from 0 to 1000 lb).
- **FR-34 Export (Should).** "Export CSV" gives `workouts.csv` (one row per set, RFC 4180 escaping, in the user's unit) and `bodyweight.csv`. There is also a full local JSON export and, when signed in, a server-side JSON export.
- **FR-35** "Delete account" needs the password and a confirmation. The server deletes the user, and cascades delete sessions, reset tokens, records and conflict copies (`server/src/db.ts` `ON DELETE CASCADE`). The local data is then wiped.

### 2.6 Non-functional requirements that are met

| ID | Evidence |
| --- | --- |
| NFR-1 | Prefilled sets mean one tap ("done") in the common case; steppers or typing when something changed. |
| NFR-2 | `--touch: 48px` minimum for buttons and inputs (`styles.css:11`); large done button (96 px wide); explicit light and dark palettes; e2e axe check for WCAG 2 A/AA colour contrast. |
| NFR-3 | Empty states tell the user what to do ("Tap “New template”, name it and add exercises"), and starting a workout is one prominent button. (Not usability-tested; see AC-5.) |
| NFR-5 | `ConfirmDialog` (role `alertdialog`, focus on Cancel) for deleting a workout, discarding a session, removing an exercise, deleting a template or bodyweight entry, wiping local data, signing out with data removal and deleting the account. |
| NFR-6 | Labelled controls with context (`"Set 2 weight, kg"`), live regions, a text summary plus a "Show as table" alternative for every chart, series told apart by dash and marker as well as colour, completion shown as ✓/○ plus colour, `prefers-reduced-motion`, and an e2e axe-core run. |
| NFR-7 | All UI strings go through `t(key)` with typed keys and per-screen dictionaries, plurals use `Intl.PluralRules`, and dates use `Intl.DateTimeFormat`. Adding a language means adding one dictionary (`i18n/index.ts`). Small exceptions in 4.4. |
| NFR-10 | Stats are computed in memory with linear passes. A unit test runs all series for 1,500 sessions in every range in under 1 s. |
| NFR-12 | IndexedDB is the primary store and a service worker precaches the app shell (offline reload covered by e2e). Sync is automatic: on start, on `online`, when the app becomes visible, every 60 s and about 2 s after a local change. |
| NFR-13 | Every edit is written in an IndexedDB transaction straight away, and `navigator.storage.persist()` is requested. |
| NFR-14 | Last-write-wins by `updatedAt`. **Both versions are kept:** the losing version goes to a server `conflicts` table, and the user sees conflict counts with a pointer to the account-data export (`sync/routes.ts:81-96`). Retried pushes are not counted as conflicts. |
| NFR-18 | Record data and conflict copies are encrypted with AES-256-GCM, a random IV per record, and AAD = user/table/id. The key is derived with HKDF from `DATA_KEY`, which is required in production. |
| NFR-19 | scrypt with a 16-byte per-user salt and timing-safe comparison. Only SHA-256 hashes of session and reset tokens are stored. Unknown and wrong-password logins give the same 401, with a dummy hash for equal timing. |
| NFR-21 | Every protected route uses `requireAuth`, and every query is scoped by `user_id`. Tested: user isolation for the same record ID in two accounts. |
| NFR-22 | 30-day idle (sliding) and 180-day absolute expiry. Logout revokes the session, password reset revokes all sessions, and password change revokes all other sessions. A 401 during sync signs the device out but keeps local data. |
| NFR-25 | Data is collected only for app features. The privacy policy treats training and bodyweight data as possible health data. |
| NFR-26 | There is no analytics or crash-reporting code at all, so nothing personal is sent. |
| NFR-30 | Fluid layout (max-width 720 px), wrapping flex/grid, safe-area insets, manifest `orientation: any`. e2e checks for no horizontal scrolling at 320 px and in landscape. |
| NFR-31 | Signing in on a new device pulls all records (cursor reset). Covered by the two-device integration test (real server in-process) and the e2e test. |
| NFR-32 | Modular layers (`domain/` with pure functions → `data/` repo → `sync/` → `screens/`). 133 unit and integration tests cover logging, history, previous results, statistics, prediction, units, CSV, sync and the server API. |
| NFR-33 | The library is a plain array seeded by ID (new entries are added on update). Prediction sits behind a `Predictor` interface (`prediction.ts:8-11`), and a test swaps in a fake predictor. |

### 2.7 Technical requirements that are met

| ID | Evidence |
| --- | --- |
| TR-2 | A cross-platform web stack (PWA) was chosen. The README describes Capacitor wrapping for app stores as a future step. |
| TR-3 | Dexie/IndexedDB local DB, an outbox table, and a background sync engine (single-flight, batched, cursor-based). |
| TR-4 | A custom Fastify API that meets the section 4 security measures listed above. |
| TR-5 | All statistics and the prediction are computed on the device from stored sessions. |
| TR-6 | Ordinary-least-squares trend line, fitted separately to e1RM and to top-set weight. |
| TR-7 | Minimum of 4 sessions over 21 days before a prediction is shown. |
| TR-8 | The UI only reads `PredictionResult`; `predictExercise` takes any `Predictor`. |
| TR-9 | Data is kept while the account exists and hard-deleted with it (cascade). |
| TR-10 | Deleting a template is a soft delete, sessions keep `templateId`, and the history label still resolves through `useNames()` (which includes deleted rows). Unit-tested. |

### 2.8 Data model (§5.3)

| Entity | Required contents | Implementation (`app/src/domain/types.ts`) | Status |
| --- | --- | --- | --- |
| User | Account details, settings | Server `users` (id, email, password hash, created_at); settings as a synced `settings` row (unit, rest timer) | ✅ |
| Exercise | Name, muscle group, equipment, built-in or custom | `name`, `muscleGroup`, `equipment`, `custom` | ✅ |
| Workout template | Name, ordered exercises, planned sets | `name`, ordered `exercises[]` with `plannedSets` (+ optional targets) | ✅ |
| Workout session | Date, start/end, notes, template used | `startedAt`, `endedAt`, `note`, `templateId` (date derived from `startedAt`) | ✅ |
| Set | Exercise, order, reps, weight, completed | Nested in `SessionExercise` (exercise), array position (order), `reps`, `weightKg`, `completed` | ✅ |
| Bodyweight entry | Date, weight | `date` (YYYY-MM-DD), `weightKg` | ✅ |

### 2.9 Scope, assumptions and constraints (§1.2, §2.2, §2.4)

| Item | Status | Note |
| --- | --- | --- |
| Manual logging only | ✅ | No automatic detection. |
| kg default, lb as a setting | ✅ | `DEFAULT_SETTINGS.unit = 'kg'`. |
| Prediction is an estimate, not advice | ✅ | Badge and disclaimer on Stats, plus a note in About. |
| GDPR compliance | ⚠️ | Export and deletion exist; the privacy policy is a draft (see 3.2). |
| iOS and Android released together | ❌ | No native or store builds (see 3.3). |
| Free, no paid features | ✅ | No payment code. |
| Out-of-scope items (social, coaching, nutrition, wearables) | ✅ | None implemented, as intended. |
| Single user role | ✅ | No roles; no admin. |

---

## 3. Features not implemented successfully as stated in the requirements

### 3.1 Functional requirements

| ID | Priority | Status | What is missing |
| --- | --- | --- | --- |
| FR-32 Reset forgotten password | Must | ⚠️ | The whole flow exists: request → single-use code valid for 1 h → set new password → all sessions revoked. It is fully tested. **However, no email is ever sent.** The only `Mailer` is `MemoryMailer` (`server/src/mailer.ts`, marked as a shortcut), which only logs the message. `app.ts:35` uses it in every environment, production included, so a real user can never receive the code. The reset email also contains a bare code rather than a link to `/settings/reset?token=…`, although the app supports that route. |

All other FRs are implemented. Limitations within otherwise-met FRs are listed in 4.2.

### 3.2 Non-functional requirements

| ID | Status | Finding |
| --- | --- | --- |
| NFR-4 Platform conventions, light/dark | ⚠️ | Light and dark mode follow `prefers-color-scheme` ✅. However, it is a single web UI with emoji icons (🏋 📋 🕘 📈 ⚙) and no iOS- or Android-specific patterns (back gestures, native pickers, haptics beyond `vibrate`, Material/HIG components). There is no in-app theme toggle (not strictly required). |
| NFR-8 Opens within a few seconds | ➖ | Likely met (precached app shell, 116 kB gzip JS), but not measured. |
| NFR-9 Logging and navigation feel instant | ➖ | Likely met (local writes, no network on the hot path), but not measured. |
| NFR-11 Low battery and data use | ➖ | Design is reasonable (no network needed during a workout). There is a 1 s elapsed-timer and a 250 ms rest-timer re-render, plus a 60 s sync interval while visible. Not measured. |
| NFR-15 Backups and restore | ⚠️ | `server/scripts/backup.ts` makes a consistent `VACUUM INTO` snapshot (tested), and the README documents a cron line and a manual restore procedure. Nothing schedules backups, copies them off the host or rotates them, and there is no restore script or restore test. |
| NFR-16 High availability, maintenance notices | ❌ | A single Node process on a single SQLite file. The rate limiter is in memory per process. There is no health-based failover and no maintenance-communication mechanism (no banner or status endpoint beyond `/health`). |
| NFR-17 TLS everywhere | ⚠️ | The server can serve HTTPS (`TLS_CERT`/`TLS_KEY`) and sends HSTS in production, and the README asks for a TLS reverse proxy. Nothing enforces it: the server listens on plain HTTP on `0.0.0.0` by default and does not refuse to start without TLS in production. |
| NFR-20 Apple / Google sign-in | ❌ | Not implemented. Only email and password. |
| NFR-23 Dependency updates, OWASP check | ❌ | No Dependabot/Renovate, no `npm audit` step, no CI, and no record of a security review against the OWASP Mobile Top 10. |
| NFR-24 GDPR: policy, lawful basis, access/export/deletion | ⚠️ | Export (CSV, JSON, server JSON) and deletion work end to end ✅. The privacy policy (`PrivacyPolicy.tsx`) is marked **"Draft … has not been reviewed by a lawyer"** and has placeholders for the data controller and contact (`PrivacyPolicy.tsx:13, 60`). Its Art. 9 basis says explicit consent is given "by entering the data", but the app never captures explicit consent. Deleted workouts are not really erased (see 4.3.2). |
| NFR-27 Data stored in the EU | ➖ | Stated in the privacy policy. Hosting location is a deployment decision and nothing in the code or config fixes it. |
| NFR-28 App Store / Google Play guidelines | ❌ | There is no store build, so this does not apply yet and is not met. |
| NFR-29 iOS and Android phones | ⚠️ | It works in mobile browsers and can be installed as a PWA (manifest, icons, apple-touch-icon). It is not a native app, and iOS PWA limits apply (storage eviction, no background sync, no install prompt). Only tested in Chromium with a Pixel 7 profile. |
| NFR-34 Backend scales without app changes | ⚠️ | The app talks only to a configurable `VITE_API_URL`, so the backend could be replaced without app changes. The current backend (embedded SQLite, in-memory rate limiter, unpaginated sync pull, which the code calls a "shortcut") cannot scale out as built. |
| NFR-35 Error and crash logging and monitoring | ❌ | The server uses Fastify's default request logger; the client only calls `console.error`. There is no crash reporting, error aggregation, metrics or alerting. |

### 3.3 Technical requirements

| ID | Status | Finding |
| --- | --- | --- |
| TR-1 Mobile app (iOS and Android) + backend + DB + API | ⚠️ | The backend, DB and API exist. The "mobile app" is a responsive PWA, not an iOS or Android app. Capacitor is only mentioned in the README as a future step, and there is no `capacitor.config` or native project. |
| TR-11 Automated builds and tests | ⚠️ | `npm test`, `typecheck`, `build` and `test:e2e` scripts exist and work after a clean install. There is no CI configuration (no `.github/workflows`, no pipeline file), so nothing runs them automatically. |
| TR-12 Separate dev, test and prod environments | ⚠️ | Only runtime modes in `server/src/config.ts` (different DB path and key defaults for `NODE_ENV`). There are no environment definitions, deployment config or infrastructure. |
| TR-13 App Store / Google Play with beta testing | ❌ | No store distribution and no TestFlight or Play beta setup. |

### 3.4 Acceptance criteria (§7)

| # | Criterion | Status | Notes |
| --- | --- | --- | --- |
| AC-1 | All Must requirements implemented and verified by testing | ⚠️ | 27 of 28 Must FRs are fully implemented and covered by tests. FR-32 is incomplete in production (no email). Several NFRs and TRs are open (NFR-16, 20, 23, 28, 35; TR-13). |
| AC-2 | Template → offline workout → history and stats after sync | ✅ | Covered by an e2e test (offline workout, offline reload from the service worker, account + sync, second device) and by the two-device integration test (re-run here: passes). The e2e test was not re-run here; the last recorded run passed. |
| AC-3 | Previous results correct when repeating an exercise | ✅ | Unit tests plus e2e check that "Last time" and the prefill come from the last workout, not from template targets. |
| AC-4 | No critical or high-severity bugs or security issues open | ⚠️ | No crashes or failing tests were found. The issues in 4.3 (data mixing across accounts, reset codes written to production logs, soft-deleted data kept indefinitely) should be triaged before release; at least the first two are arguably high severity. |
| AC-5 | Usability testing with real gym-goers | ❌ | No evidence in the repository (this needs people, not code). |
| AC-6 | Privacy policy published; export and deletion work end to end | ⚠️ | Export and deletion work end to end (e2e: CSV export, then account deletion, then login fails). The policy is an unreviewed draft with placeholders, so it is not "published". |

---

## 4. Other observations

### 4.1 Strengths

- **Clear architecture.** Pure domain functions (`domain/`), a thin repository with one write path that always queues sync (`repo.write`), live queries via Dexie `liveQuery`, and screens that only compose these. The prediction method and the exercise library can each be changed in one place.
- **Accessibility well beyond the minimum.** Contextual `aria-label`s on every icon button, `role="status"` announcements for reorders, removals and new bests, dialogs that manage focus and Escape, a table alternative and text summary for every chart, a 48 px touch minimum, axe-core checks in light and dark, and labels whose visible text matches their accessible name (WCAG 2.5.3).
- **Careful sync design.** Outbox entries are cleared only if the row is unchanged since it was sent, syncs never overlap, pushes are batched, a 401 signs out without losing local data, conflict copies are kept on the server, and sign-out with data removal is refused while changes are unsynced.
- **Security basics done right.** scrypt, hashed tokens, sliding and absolute session expiry, revocation, no account enumeration on login or reset, rate limiting, AES-GCM at rest with AAD, strict security headers, CORS for the app origin only, and a 5 MB body limit.
- **Tests.** 133 unit and integration tests, including a real-server two-device test and an e2e suite that maps directly to AC-2, AC-3 and AC-6.
- **Honest documentation.** Shortcuts are marked in the code (`// shortcut:` for the mailer, rate limiter, sync pagination and schema migrations), and the READMEs describe deployment, TLS, backup and restore.

### 4.2 Functional limitations inside otherwise-met requirements

| Requirement | Limitation |
| --- | --- |
| FR-21 Edit past workout | You can edit times, notes and sets, but you **cannot add, remove or reorder exercises** in a finished workout. |
| FR-14 Save as template | Offered only on the summary screen right after finishing. Once "Done" is tapped, a past empty-started workout cannot be turned into a template from History. |
| FR-13 Resume | Logged data is fully restored. A running **rest timer is not** (it is component state only). |
| FR-18 / FR-19 Previous results | "Last time" and the prefill use only *completed* sets (or all sets if none were completed). Uncompleted sets from last time are not shown, which is reasonable but undocumented. |
| FR-19 with template | If the template plans *fewer* sets than were done last time, all of last time's sets are prefilled, so the planned set count is ignored. |
| FR-20 New best | "Most reps" is compared against the most reps at *any* weight, so a light warm-up set rarely counts, while a high-rep light set may be flagged as a best. |
| FR-22 Exercise history | Reachable only by tapping an exercise name inside a past workout's detail. There is no entry point from the library, the Stats screen or the active workout. |
| FR-25 Sets and reps chart | Sets and reps are drawn on the **same y-axis**, so the sets line is squashed near zero next to reps. |
| FR-26 Bodyweight | There is no edit; correcting a value means adding the same date again. Only the last 10 entries are listed for deletion. |
| FR-28 Prediction | Fitted on all-time history regardless of the selected range (fine), but the fit is linear with no cap, so long horizons on short, steep histories can look optimistic. The 8-week horizon is fixed. |
| FR-1 Library | Time-based movements (Plank) are logged as reps × weight; time-based exercises are a §6 future item. There are no calves or forearms groups (not required). Custom exercises cannot be renamed or deleted (not required). |
| FR-31 Account | Only one account per device at a time; see 4.3.1 for what happens when switching. |

### 4.3 Risks and design issues found during review

1. **Local data from one account is uploaded into another account.** After "Sign out → Keep my data on this device", signing in to a *different* account runs `queueAllForSync()` (`sync/session.ts:31-38`, `repo.ts:233-241`), which pushes every local row (the previous account's workouts, bodyweight and templates) into the new account. On a shared device this mixes two people's health-related data. This is a privacy issue (GDPR) that should be fixed, for example by remembering the owner of local data or asking before merging.
2. **"Deleted" data is kept indefinitely.** Deleting a workout, discarding a session or deleting a bodyweight entry is a soft delete that keeps the *full content* with `deleted: true` (`repo.ts:37-42`). These tombstones are synced and stored (encrypted) on the server, appear in the JSON exports, and are only truly removed when the whole account is deleted. The UI says "will be deleted permanently" (`history.deleteMessage`). This conflicts with GDPR data minimisation and the right to erasure for single items. Tombstones should drop `data`.
3. **Password-reset codes are written to the server log in production.** `MemoryMailer` is built with `app.log.info` outside tests (`app.ts:35`), and the log line contains the reset code. Anyone with log access can take over accounts. Together with FR-32 (no real email), the mailer must be replaced before any deployment.
4. **Sync relies on device clocks.** Last-write-wins compares client-generated `updatedAt`. A device with a fast clock wins every conflict. Losing versions are kept on the server, but the only way to see or restore them is the raw JSON account export; there is no restore UI.
5. **Unpaginated pull.** `/sync` returns every change since the cursor in one response (marked as a shortcut). A first sync of a new device with several years of history returns everything at once. This works for now, but it is a scaling and memory risk.
6. **Rate limiting and registration.** Login and reset are limited per IP + email (in memory). That does not stop credential stuffing across many emails from one IP, and registration has no limit at all.
7. **Production hardening.** The server listens on `0.0.0.0` over HTTP by default. `DATA_KEY` has no strength check. There are no schema migrations yet (`db.ts` is a single idempotent schema, a marked shortcut). Backups contain deleted accounts' data until rotation, which the privacy policy acknowledges but nothing enforces.
8. **Privacy policy legal basis.** The Art. 9(2)(a) "explicit consent … which you give by entering the data" is unlikely to count as explicit consent. There is no consent screen or record.

### 4.4 Code hygiene and documentation

- **Delivered `node_modules` does not work on this platform.** It contains binaries for another OS or architecture, and `.DS_Store` files suggest it was copied from macOS, so tests and typecheck fail until a clean `npm ci`. `playwright.config.ts` hard-codes a Chromium path from the original machine (it can be overridden with `CHROMIUM_PATH`). A local `server/dev.db` sits in the tree (it is git-ignored).
- **Small i18n leaks (NFR-7).** `duplicateTemplate` appends an English " (copy)" (`repo.ts:88`). `linearTrendPredictor` builds an English explanation with a hard-coded "kg" (`prediction.ts:58`), which the UI does not use. The privacy policy is English-only page content (a deliberate choice, documented in its header). The unused key `screen.comingSoon` remains.
- **Minor UI details.** The Stats `now` refreshes only when the data changes, so an app left open past midnight uses yesterday's buckets until the next change. While history is still loading, an exercise added in the first instant would get empty prefill.
- **Documentation.** The root README covers install, test, e2e, PWA and deployment. The server README documents environment variables, security, the full API, the sync protocol and backup/restore. Comments cite requirement IDs throughout (FR-13, NFR-14, TR-8 …), which made tracing easy.

### 4.5 Overall assessment

| Dimension | Assessment |
| --- | --- |
| Functional coverage | Very high: 34/35 FRs fully met, all Should and Could items included; FR-32 lacks a real mailer. |
| Code quality and testability | High: modular, typed, 133 passing tests, clean typecheck and build. |
| Offline and sync | High: offline-first with automatic, conflict-preserving sync, verified by integration and e2e tests. |
| Accessibility and usability | High in code, not yet validated with users (AC-5). |
| Security and privacy | Good foundations; fix 4.3.1–4.3.3 and finish the privacy policy before release. |
| Platform and operations | Weak against the document: no native apps or store release, no CI, no monitoring, no HA, no social sign-in. |

**Conclusion:** As a product prototype the MULTIPLESKILLS build is functionally complete and well engineered. It meets almost every functional requirement and most quality requirements that can be met in code. It does not yet meet the platform, distribution and operations requirements (TR-1, TR-13, NFR-16, NFR-20, NFR-23, NFR-28, NFR-35). It also needs a real mailer (FR-32), a final privacy policy (NFR-24, AC-6) and fixes for the cross-account data mixing and soft-delete retention issues before the §7 acceptance criteria can be signed off.

---

## Appendix A. Full traceability matrix

### A.1 Functional requirements

| ID | Priority | Status | Main implementation |
| --- | --- | --- | --- |
| FR-1 | Must | ✅ | `data/exerciseLibrary.ts`, `components/ExercisePicker.tsx`, `repo.listExercises` |
| FR-2 | Must | ✅ | `ExercisePicker` → `CustomExerciseForm`, `repo.addCustomExercise` |
| FR-3 | Must | ✅ | `screens/templates/TemplateEditor.tsx`, `repo.saveTemplate` |
| FR-4 | Must | ✅ | `TemplateEditor` move / remove / add |
| FR-5 | Should | ✅ | `TemplateEditor` sets stepper + target fields; `TemplateExercise` type |
| FR-6 | Must | ✅ | `TemplateList.tsx`, `repo.duplicateTemplate`, `repo.deleteTemplate` |
| FR-7 | Must | ✅ | `WorkoutScreen.StartView`, `TemplateList`, `repo.startSession` |
| FR-8 | Must | ✅ | `ActiveWorkout` add / move / remove |
| FR-9 | Must | ✅ | `ActiveWorkout.SetRow`, add set, delete set |
| FR-10 | Must | ✅ | `SetRow` done toggle |
| FR-11 | Must | ✅ | `repo.startSession` / `finishSession`, `Elapsed`, `durationMinutes` |
| FR-12 | Must | ✅ | `ActiveWorkout` finish / discard + `ConfirmDialog` |
| FR-13 | Must | ✅ | `ActiveWorkout.update` → `saveActiveSession`; `getActiveSession` |
| FR-14 | Should | ✅ | `WorkoutScreen.Summary`, `repo.saveSessionAsTemplate` |
| FR-15 | Could | ✅ | `RestTimer.tsx`, Settings rest options |
| FR-16 | Could | ✅ | `ActiveWorkout.NoteField`, `SessionDetail` note editing |
| FR-17 | Must | ✅ | `WorkoutSession` model, `finishSession` |
| FR-18 | Must | ✅ | `domain/previous.lastPerformance`, `ActiveWorkout` "Last time" |
| FR-19 | Must | ✅ | `domain/previous.prefillSets`, used in `startSession` and `addExercise` |
| FR-20 | Could | ✅ | `domain/records`, `ActiveWorkout.bestKinds`, best badge |
| FR-21 | Must | ✅ (limits in 4.2) | `HistoryList`, `SessionDetail` |
| FR-22 | Should | ✅ | `ExerciseHistory.tsx` |
| FR-23 | Must | ✅ | `stats.workoutCounts`, `BarChart` |
| FR-24 | Must | ✅ | `stats.durationSeries`, `LineChart` |
| FR-25 | Must | ✅ | `stats.volumeSeries` / `volumeTotals`, exercise selector |
| FR-26 | Must | ✅ | `BodyweightSection.tsx`, `repo.addBodyweight` |
| FR-27 | Must | ✅ | `stats.exerciseProgress`, `ProgressSection` |
| FR-28 | Must | ✅ | `domain/prediction.predictExercise`, `ProgressSection` |
| FR-29 | Must | ✅ | `MIN_SESSIONS = 4`, `MIN_SPAN_DAYS = 21`, estimate badge and disclaimer |
| FR-30 | Must | ✅ | `StatsScreen` range selector, `stats.rangeStart` |
| FR-31 | Must | ✅ | `AccountSection`, `sync/session.ts`, `sync/syncEngine.ts` |
| FR-32 | Must | ⚠️ | `PasswordReset.tsx`, `/auth/password-reset/*`; **no real mailer** |
| FR-33 | Must | ✅ | `SettingsScreen` unit control, `domain/units.ts` |
| FR-34 | Should | ✅ | `DataSection`, `domain/csv.ts` |
| FR-35 | Must | ✅ | `AccountSection` delete, `DELETE /account`, cascade, `wipeLocalData` |

### A.2 Non-functional requirements

| ID | Status | ID | Status | ID | Status |
| --- | --- | --- | --- | --- | --- |
| NFR-1 | ✅ | NFR-13 | ✅ | NFR-25 | ✅ |
| NFR-2 | ✅ | NFR-14 | ✅ | NFR-26 | ✅ |
| NFR-3 | ✅ (not user-tested) | NFR-15 | ⚠️ | NFR-27 | ➖ |
| NFR-4 | ⚠️ | NFR-16 | ❌ | NFR-28 | ❌ |
| NFR-5 | ✅ | NFR-17 | ⚠️ | NFR-29 | ⚠️ |
| NFR-6 | ✅ | NFR-18 | ✅ | NFR-30 | ✅ |
| NFR-7 | ✅ | NFR-19 | ✅ | NFR-31 | ✅ |
| NFR-8 | ➖ | NFR-20 | ❌ | NFR-32 | ✅ |
| NFR-9 | ➖ | NFR-21 | ✅ | NFR-33 | ✅ |
| NFR-10 | ✅ | NFR-22 | ✅ | NFR-34 | ⚠️ |
| NFR-11 | ➖ | NFR-23 | ❌ | NFR-35 | ❌ |
| NFR-12 | ✅ | NFR-24 | ⚠️ | | |

### A.3 Technical requirements

| ID | Status | ID | Status | ID | Status |
| --- | --- | --- | --- | --- | --- |
| TR-1 | ⚠️ | TR-6 | ✅ | TR-11 | ⚠️ |
| TR-2 | ✅ | TR-7 | ✅ | TR-12 | ⚠️ |
| TR-3 | ✅ | TR-8 | ✅ | TR-13 | ❌ |
| TR-4 | ✅ | TR-9 | ✅ | | |
| TR-5 | ✅ | TR-10 | ✅ | | |
