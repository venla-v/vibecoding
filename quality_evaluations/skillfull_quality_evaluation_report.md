# Quality Evaluation Report: Workout app (skillfull_rqcomparison)

**Commit / version:** folder untracked in git; enclosing repo HEAD 8204196; packages at version 0.1.0 (app.json 1.0.0)    **Date:** 2026-11-26    **Auditor:** quality-evaluation-criteria agent

## 1. Scope and context of use
- Purpose of evaluation: development (pre-release check against `workoutapp_requirementsdocument.md`)
- Target entity: npm workspace in `src/` with three packages: `@gym/core` (TypeScript domain logic, local SQLite schema/repositories, analytics, sync client, API clients), `@gym/backend` (Node 22+/Express 5, `node:sqlite`, jose JWT, helmet, express-rate-limit; auth, encrypted sync store, export, backup script) and `@gym/app` (Expo SDK 58 / React Native 0.88, React Navigation 7, expo-sqlite, expo-secure-store). Also `src/README.md`, `src/.github/workflows/ci.yml`, `.env.example` files, `app/eas.json`. Excluded: `node_modules/`, `app/dist-web/` (build output), `backend/data/gym.sqlite` (empty dev DB, gitignored).
- Users & goals: gym-goers (beginner, regular, experienced; single role) who plan templates, log sets quickly one-handed between sets, see previous results, follow statistics/prediction; optional account for backup/sync (requirements §2.2). Data includes bodyweight and training data treated as personal, potentially health-related (NFR-25), under GDPR (§2.4).
- Environment: iOS and Android smartphones (latest OS), used in short bursts, often offline (NFR-12); backend internet-exposed API behind TLS; web build is a secondary preview target.
- Categories applied: A Security ✔ | B Accessibility ✔ (native mobile UI; WCAG 2.2 applied to the app's screens, interpreted for non-web software) | C Product quality ✔ | D Quality in use ✔ | E Governance ✔
- Accessibility target: WCAG 2.2 Level AA (requirements NFR-6 names WCAG 2.1 AA; 2.2 AA is a superset)
- Stated quality requirements found: `workoutapp_requirementsdocument.md` §4 NFR-1..NFR-35 (mostly qualitative: "a few taps", "within a few seconds", "instant", "high availability"), §5 TR-1..TR-13, §7 acceptance criteria 1-6. Project-internal targets: NFR-10 analytics < 1 s for ~5 years of data (`core/test/analytics/performance.test.ts:37-58`); text contrast >= 4.5:1 enforced by `app/__tests__/theme.test.ts` via `TEXT_PAIRS` (`app/src/theme/palettes.ts:57-71`); touch targets >= 48 dp (`palettes.ts:73-74`).
- Tailoring of criteria (ISO/IEC 25002 §5):
  - Category B is applied to a native React Native app. Web-only criteria without a native analogue (2.4.1 Bypass Blocks, 2.4.5 Multiple Ways, 1.4.12 Text Spacing via user stylesheets) are marked N/A or Not verifiable following the WCAG2ICT interpretation; meaning of the criteria is unchanged.
  - SEC-A01.8 CSRF part is interpreted as N/A-equivalent because the API uses bearer tokens in headers and no cookies (no ambient credentials); recorded as Pass for the SSRF part.
  - PQ-SEC rows are roll-ups of Category A; their Warning/Fail rows cross-reference the underlying SEC findings rather than being separate findings.
  - "Admin accounts" in SEC-A07.2 read as "privileged accounts"; the product has none in release 1 (requirements §2.2).

## 2. Executive summary
- **Strength: security architecture of the backend is well above average for a first release.** Default-authenticated route mounting, per-user scoping of every sync query, AES-256-GCM at rest with record-bound AAD and key versioning, 15-min HS256 JWTs bound to revocable server-side sessions, rotating hashed refresh tokens with reuse detection, nonce-bound and audience-checked Apple/Google sign-in, deliberate refusal of email-based account linking, and production start-up that refuses missing secrets or TLS. Negative/misuse tests cover these paths.
- **Release blocker (High): Must requirement FR-32 (password reset) does not work in the production configuration** because no mail provider exists; reset codes are only printed in development. Further release gaps are documented by the project itself: TR-13 store/beta distribution not done, NFR-23 OWASP Mobile review not done, privacy-policy contact and data-location placeholders (NFR-24/27), and no app-side crash monitoring (NFR-35).
- **Authentication hardening gaps (Medium):** registration reveals whether an email is registered (`409 email_taken`); scrypt cost (N=2^15, p=1) is below the OWASP minimum although the code comment says "OWASP-recommended"; login throttling is per-IP only; no MFA, no breached-password check, no absolute session lifetime.
- **Data protection and resilience gaps (Medium):** user email addresses and the on-device database are stored unencrypted; authenticated `/sync` and `/me` endpoints have no rate limit or storage quota; no `Cache-Control: no-store` on personal-data responses.
- **Performance risk (Medium, Likely):** the Stats screen reloads the whole history with an N+1 query pattern on every database write while it stays mounted; the existing NFR-10 performance test measures only the in-memory analytics, not the DB load.
- **Accessibility is strong overall** (contrast-tested palette, 48 dp targets, labelled controls, chart text summaries, non-colour status cues); concrete issues are a Label-in-Name failure (2.5.3) and status messages that rely on Android-only live regions (4.1.3).
- Severity counts: Critical 0 | High 1 | Medium 7 | Low 19 | Info 3

## 3. Results by category
| Category | Pass | Warning | Fail | N/A | Not verifiable | Pass ratio* |
|---|---|---|---|---|---|---|
| A Security (OWASP Top 10:2025) | 37 | 25 | 3 | 3 | 2 | 56.9% (37/65) |
| B Accessibility (WCAG 2.2) | 30 | 2 | 1 | 14 | 8 | 90.9% (30/33) |
| C Product quality (ISO/IEC 25010) | 12 | 16 | 3 | 6 | 3 | 38.7% (12/31) |
| D Quality in use (ISO/IEC 25022) | 2 | 4 | 0 | 3 | 1 | 33.3% (2/6) |
| E Governance (ISO/IEC 25002) | 1 | 5 | 0 | 1 | 0 | 16.7% (1/6) |
*Pass ratio = Pass / (Pass + Warning + Fail). Not a grade: compare it with the project's own targets or earlier audits (ISO/IEC 25022 §6.3).

ISO/IEC 25010 characteristic roll-up (worst sub-characteristic status):
| Functional suitability | Performance efficiency | Compatibility | Interaction capability | Reliability | Security | Maintainability | Flexibility | Safety |
|---|---|---|---|---|---|---|---|---|
| Fail | Warning | Warning | Warning | Warning | Fail | Warning | Warning | N/A |

Test and build execution (in a temporary copy under the session scratchpad; project untouched):
- `npm run deps:check` (installed tree matches lockfile): exit 0.
- App: `npx tsc --noEmit` exit 0; `npx jest --runInBand` 19 suites / 143 tests passed; a parallel `jest` re-run also passed 19/143. The very first parallel run (concurrent with other jobs) reported 3 suites "failed to run" (account, history, bodyweight) with 116 tests passing; not reproducible afterwards, treated as transient load-related flakiness.
- Core and backend: **could not be executed**. The installed `node_modules` contain macOS binaries only (`node_modules/@typescript/typescript-darwin-arm64`; rolldown native binding missing), so TypeScript 7 `tsc` and Vitest fail to start on this linux-arm64 container ("Unable to resolve @typescript/typescript-linux-arm64", "Cannot find native binding"). Reinstalling would need network access, which this audit does not use. Core has 19 test files (~143 cases), backend 6 files (~72 cases) by static count.

## 4. Findings (ordered by severity, then ID)

### [HIGH] PQ-FS.1: Functional completeness: Must requirement FR-32 is non-functional in production, plus documented release gaps
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Functional suitability › Functional completeness; requirements FR-32 (Must), TR-13, NFR-23, NFR-24, NFR-27, NFR-35, acceptance criteria 1 and 6
- **Evidence:**
  - `backend/src/server.ts:31-38,47`
    ```ts
    function productionMailer(logger: Logger): Mailer {
      // No mail provider integrated yet; never print reset tokens to production logs.
      ...logger.error('no mail provider configured; email not sent', ...)
    const mailer = config.env === 'production' ? productionMailer(logger) : new ConsoleMailer();
    ```
  - `README.md:283` "No e-mail provider: password-reset mails are printed to stdout in development and not sent in production."
  - `README.md:243-244` TR-13 "documented only, not done"; `README.md:185-187` OWASP Mobile Top 10 review "has not been done"; `README.md:284-285` and `app/src/i18n/en.ts:492` privacy contact `privacy@example.com` placeholder; `README.md:237-239` no app crash reporting (NFR-35 app side).
  - `app/app.json` bundle id / package `com.example.gymlog` placeholder.
- **Why it matters:** acceptance criterion 1 requires all Must requirements implemented and verified; a user who forgets the password in production cannot recover access to server-side backup/sync data. The other items block store release (TR-13, NFR-28) and GDPR transparency (NFR-24).
- **Recommendation:** integrate a transactional mail provider behind the existing `Mailer` interface (EU-hosted to satisfy NFR-27) and add an integration test with a fake SMTP/API; complete the release checklist (store accounts, real bundle ids, OWASP MASVS/Mobile Top 10 review, real privacy contact and data-location statement).
- **Trade-offs:** an external mail provider adds a processor under GDPR (data-processing agreement) and a new dependency to monitor.

### [MEDIUM] ACC-2.5.3: Label in Name: accessible names do not contain the visible label
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** WCAG 2.2 SC 2.5.3 (A)
- **Evidence:**
  - `app/src/components/RestTimerBar.tsx:55-59` with `app/src/i18n/en.ts:211-212`
    ```ts
    title={t('restTimer.add15')}                // '+15 s'
    accessibilityLabel={t('restTimer.add15Label')} // 'Add 15 seconds of rest'
    ```
  - `app/src/components/SetRowEditor.tsx:133,145-147` with `en.ts:123-125`: visible text "✓ Done" / "○ Not done", accessible name "Set {n} completed".
- **Why it matters:** speech-input users say what they see ("Done", "plus 15 s"); the command does not match the accessible name, so the core logging action (marking a set complete, FR-10) can fail for them. Level A, but not process-blocking because other controls remain operable.
- **Recommendation:** start each accessible name with the visible text, e.g. "Done, set 1" or "+15 s, add 15 seconds of rest"; add a unit test asserting the name contains the visible label for Button/checkbox components.
- **Trade-offs:** none identified.

### [MEDIUM] PQ-PE.1: Time behaviour: whole history reloaded with N+1 queries on every write while Stats is mounted
- **Status:** Warning     **Confidence:** Likely (needs on-device profiling)
- **Source:** ISO/IEC 25010 Performance efficiency › Time behaviour, Resource utilisation (also PQ-PE.2); requirements NFR-9, NFR-10
- **Evidence:**
  - `core/src/db/historyRepository.ts:75-78`
    ```ts
    listFinishedDetails(): SessionDetail[] {
      return this.store.select('sessions', ...)
        .map((s) => this.workouts.getDetail(s.id)!);   // 1 + sessions + exercises queries
    ```
  - `app/src/hooks/useHistoryData.ts:23` `useDbQuery((db) => toFinishedWorkouts(db.history.listFinishedDetails()))`
  - `app/src/db/DatabaseProvider.tsx:87-91` every `useDbQuery` re-runs when the global `version` changes; `:94-104` every mutation bumps it.
  - `app/src/screens/ExportScreen.tsx:17` loads all session details only to count them.
  - `core/test/analytics/performance.test.ts:37-58` measures analytics on an in-memory array; the SQLite load path is not measured.
- **Why it matters:** with the test's own 5-year dataset (1,040 sessions × 6 exercises) one reload is roughly 8,000 synchronous SQLite queries on the JS thread. Bottom tabs stay mounted after the first visit, so each set edit during a workout can trigger this, conflicting with NFR-9 ("instant") and NFR-10. The active-workout screen already avoids this pattern (`ActiveWorkoutScreen.tsx:40-55`), the Stats screen does not.
- **Recommendation:** load finished history with 2-3 set-based queries (sessions, session_exercises, sets joined by session id) and memoise on a history-specific version that only changes when finished sessions change; use `COUNT(*)` in the Export screen; extend the NFR-10 test to include the DB layer on the node:sqlite driver.
- **Trade-offs:** finer-grained invalidation adds complexity to `DatabaseProvider` (maintainability vs performance, ISO/IEC 25002 §7.1).

### [MEDIUM] SEC-A04.7: Password storage: scrypt cost below the OWASP minimum
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A04/A07 (CWE-916), OWASP Password Storage Cheat Sheet; requirement NFR-19
- **Evidence:**
  - `backend/src/config.ts:133-134`
    ```ts
    // OWASP-recommended scrypt cost in dev/prod; cheap in tests for speed ...
    scrypt: isTest ? { N: 1024, r: 8, p: 1 } : { N: 1 << 15, r: 8, p: 1 },
    ```
- **Why it matters:** the cheat sheet's minimum for scrypt is N=2^17, r=8, p=1 (or equivalents such as N=2^15 with p=3). The deployed setting is about one quarter of that work factor, and the comment states the opposite, which can mislead later maintainers. The algorithm itself is adaptive and salted, and parameters are stored per hash so they can be raised.
- **Recommendation:** raise to N=2^17,r=8,p=1 (or N=2^15,p=3), or switch to Argon2id; rehash on next successful login when stored parameters are lower; correct the comment.
- **Trade-offs:** higher memory/CPU per login and registration; together with the per-IP rate limit this also raises DoS cost per request on the server (performance vs security).

### [MEDIUM] SEC-A04.8: At-rest encryption & caching: emails and device data unencrypted, personal responses not marked no-store
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A04; requirements NFR-18, NFR-25; rolls up into PQ-SEC.1
- **Evidence:**
  - `backend/src/db.ts:22-27` `users.email TEXT UNIQUE` stored in clear (also `oauth_identities.email`, `db.ts:51`); only sync payloads are encrypted (`backend/src/sync/crypto.ts`).
  - `README.md:148` and `:286` "The local device database is protected by the OS sandbox only" / "not encrypted beyond the OS sandbox".
  - Searches performed: `grep -rn "Cache-Control\|no-store" backend/src` → no matches; `/sync/pull`, `/sync/export` (`backend/src/sync/router.ts:13-18`) and `/me` (`routes/me.ts:9`) return personal data without cache directives.
- **Why it matters:** NFR-18 asks for user data encrypted at rest on the server; email is personal data and the account identifier. Health-related training data on the phone is exposed on rooted/jail-broken or backed-up devices. Missing `no-store` leaves caching to intermediaries' defaults.
- **Recommendation:** encrypt at rest at the storage layer (encrypted volume / managed DB encryption) for the whole server DB, or encrypt email with a blind-index for lookup; consider SQLCipher for the device DB or excluding it from cloud backups; add `Cache-Control: no-store` to all authenticated responses.
- **Trade-offs:** device-DB encryption needs key management in the secure store and adds open-time cost (NFR-8); blind indexes add complexity.

### [MEDIUM] SEC-A07.1: Automated-attack resistance and related authentication hardening gaps in the custom auth module
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07 (CWE-307, 308, 521, 613); covers SEC-A07.1, A07.2, A07.3, A07.5, A07.8; requirements NFR-19, NFR-22; rolls up into PQ-SEC.5, PQ-SEC.6
- **Evidence:**
  - `backend/src/middleware/rateLimit.ts:6-13` and `backend/src/app.ts:77`: one in-memory per-IP limiter (50 requests / 15 min) for all `/auth/*`; no per-account throttling or progressive delay; failed logins only appear as generic `warn` access-log lines without account context (`middleware/requestLogger.ts:14-22`); no alerting.
  - `backend/src/auth/validation.ts:5,15-19` minimum length 8 only; searches `grep -rni "pwned\|breach\|common.*password" backend/src` → none (A07.3).
  - Searches `grep -rni "totp\|mfa\|webauthn\|otp" backend/src app/src` → none (A07.2; no privileged role exists).
  - `backend/src/auth/service.ts:151-155` and `:171-174`: sessions expire only on inactivity (30 days); no absolute lifetime (A07.5).
  - `backend/src/auth/*` is a self-built auth system on jose + node:crypto (A07.8) although NFR-19 asks for "a proven authentication solution".
- **Why it matters:** distributed credential stuffing from many IPs is not limited, and a regularly used stolen refresh token never expires. The implementation is careful (constant-time comparisons, dummy hash for unknown users, rotation with reuse detection, revocation on password change/reset), so these are hardening gaps, not bypasses.
- **Recommendation:** add per-account failed-login counters with progressive delay and logging/alerting; check new passwords against a breached-password list (k-anonymity API or bundled top-100k list); add an absolute session lifetime (e.g. 90 days) and optional TOTP/WebAuthn; document why a custom implementation was chosen over a managed identity provider or library, or migrate.
- **Trade-offs:** per-account lockout can be abused for targeted denial of login (use delays, not hard lockouts); MFA adds friction for gym use (usability vs security).

### [MEDIUM] SEC-A07.4: No enumeration: registration reveals existing accounts
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07; rolls up into PQ-SEC.5
- **Evidence:**
  - `backend/src/auth/service.ts:113-114`
    ```ts
    async register(email: string, password: string): Promise<TokenResponse> {
      if (this.store.userByEmail(email)) throw conflict('An account with this email already exists', 'email_taken');
    ```
  - `app/src/i18n/en.ts:377` shows the distinction to users. (OAuth sign-in returns `account_exists_*` 409s at `service.ts:288-299`, but only for a valid provider token of that email.)
- **Why it matters:** login and password reset are carefully non-enumerating, but `/auth/register` lets anyone test whether an email address has an account in a health-adjacent app, limited only by the per-IP rate limit. This is personal data in GDPR terms.
- **Recommendation:** return the same 202 "check your email" response for new and existing addresses and send an email ("you already have an account") to existing owners; this pairs with adding email verification, which also enables safe account linking later.
- **Trade-offs:** requires the mail provider from PQ-FS.1 and makes sign-up slightly slower (usability vs security).

### [MEDIUM] SEC-A10.6: Resource limits: authenticated sync/me APIs have no rate limit or per-user storage quota
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A10, A01 (rate limits); covers SEC-A10.6, SEC-A01.7 (rate-limit part), PQ-PE.3; rolls up into PQ-SEC.6
- **Evidence:**
  - `backend/src/app.ts:77,86-92`: `authRateLimit` is applied to `/auth` only; `/me` and `/sync` are mounted with `requireAuth` only.
  - `backend/src/sync/service.ts:88-90,108`: per-request limits exist (≤ 500 changes, ≤ 16 KB per row, 1 MB body), but no limit on the number of records per user; `parsePullQuery` caps pages at 1000 (`:117-119`).
  - Searches: `grep -rn "quota\|maxRecords\|rateLimit" backend/src` → only `middleware/rateLimit.ts` and its auth use.
- **Why it matters:** any registered (free, unverified) account can push unbounded data and requests, exhausting the single SQLite file and CPU (each row is decrypted/encrypted). Bounded per request, unbounded overall.
- **Recommendation:** add a per-user rate limit on `/sync/*` and `/me`, a per-user record/byte quota with a clear 413/429 error, and document capacity limits (PQ-PE.3).
- **Trade-offs:** quotas must be generous enough for multi-year histories (NFR-10) to avoid blocking legitimate users.

### [LOW] ACC-1.4.11: Non-text Contrast: border token below 3:1 on surface backgrounds
- **Status:** Warning     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 1.4.11 (AA)
- **Evidence:**
  - `app/src/theme/palettes.ts:29,31` light `border: '#8A94A3'` on `surface: '#F2F4F7'` = 2.78:1 (3.07:1 on white); dark `#5C6675` on `#1A1F27` = 2.85:1 (computed). `TEXT_PAIRS` (`:57-71`) checks only text pairs.
  - Steppers and secondary buttons (`components/NumberStepper.tsx:116`, `components/Button.tsx:38`) sit inside surface cards (`components/ActiveExerciseCard.tsx:59`); secondary button fill `#E3E8EF` vs surface is about 1.1:1, so the border is the only boundary cue.
- **Why it matters:** in bright gyms (NFR-2) low-vision users may not see the edges of the +/- and secondary buttons. Text inside the buttons passes 4.5:1, which is why this is a Warning.
- **Recommendation:** darken the border token (e.g. `#6B7584` light) and add non-text pairs (border vs surface/background, success vs surface) to the contrast test.
- **Trade-offs:** none identified.

### [LOW] ACC-4.1.3: Status Messages: live regions are Android-only and the rest timer announces every tick
- **Status:** Warning     **Confidence:** Likely (needs VoiceOver/TalkBack test)
- **Source:** WCAG 2.2 SC 4.1.3 (AA)
- **Evidence:**
  - `app/src/components/RestTimerBar.tsx:52-54` countdown text with `accessibilityLiveRegion="polite"` updated by `hooks/useRestTimer.ts:11,36` (every 250 ms, value changes each second).
  - Status messages in `screens/ExportScreen.tsx:60`, `ActiveWorkoutScreen.tsx:231`, `sync/SyncStatusPanel.tsx:36`, `components/LabeledTextField.tsx:27` rely on `accessibilityLiveRegion` / `accessibilityRole="alert"`.
  - Search `grep -rn "AccessibilityInfo" app/src` → no matches (no `announceForAccessibility` for iOS).
- **Why it matters:** React Native's `accessibilityLiveRegion` is honoured by Android only, so VoiceOver users on iOS (half the target platforms, NFR-29) may not hear "export done", "template saved" or sync errors; TalkBack users get a once-per-second countdown announcement while trying to log the next set.
- **Recommendation:** announce key status changes with `AccessibilityInfo.announceForAccessibility` on iOS; announce the rest timer only at start, at 10 s and at completion; keep the countdown text non-live.
- **Trade-offs:** none identified.

### [LOW] PQ-CO.2: Interoperability: API contract undocumented in machine-readable form and unversioned
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Compatibility › Interoperability
- **Evidence:** `README.md:307-327` endpoint table is the only contract; routes are unversioned (`backend/src/app.ts:77,91-92`); searches `find src -name "openapi*" -o -name "*.yaml"` outside CI → none. Positive: backward-compatibility handling for clients without `knownSeq` (`backend/src/sync/service.ts:189-197`) and shared protocol types in `core/src/sync/protocol.ts`.
- **Why it matters:** mobile clients stay installed for long periods; without versioning, breaking API changes cannot be rolled out safely (NFR-34 "without changes to the app").
- **Recommendation:** publish an OpenAPI spec generated from or checked against the shared types, and prefix routes with `/v1`.
- **Trade-offs:** none identified.

### [LOW] PQ-FL.2: Scalability: single-file SQLite and in-memory rate limiter limit horizontal scaling
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Flexibility › Scalability; requirement NFR-34
- **Evidence:** `backend/src/middleware/rateLimit.ts:1` "In-memory store: per instance"; `backend/src/db.ts:117-121` local SQLite file with WAL; `README.md:47-49` states Postgres would be needed for scale.
- **Why it matters:** several instances would each have separate rate-limit counters and cannot share the database, so scaling requires code changes (the app itself would not need changes, which partly meets NFR-34).
- **Recommendation:** plan the Postgres adapter behind the existing `Db` interface and a shared rate-limit store (e.g. Redis) before user growth.
- **Trade-offs:** more infrastructure to operate.

### [LOW] PQ-IC.2: Learnability and user assistance: no onboarding or help mechanism
- **Status:** Warning     **Confidence:** Likely
- **Source:** ISO/IEC 25010 Interaction capability › Learnability, User assistance (covers PQ-IC.2, PQ-IC.7; PQ-IC.6 follows the Category B findings ACC-2.5.3, ACC-4.1.3, ACC-1.4.11)
- **Evidence:** searches `grep -rni "onboard\|tutorial\|help" app/src/screens app/src/i18n/en.ts` → only empty-state texts (e.g. `ActiveWorkoutScreen.tsx:150-153`); no help screen in `navigation/RootNavigator.tsx:66-80`.
- **Why it matters:** beginners need "clear guidance on what to log" (§2.2) and NFR-3 expects first use without instructions; this can only be confirmed with users (QIU-02).
- **Recommendation:** add a short first-run hint on the Workout tab and a Help/FAQ entry in Settings; validate with the usability test in acceptance criterion 5.
- **Trade-offs:** extra screens and strings to maintain/translate.

### [LOW] PQ-IC.4: User error protection: set deletion has no confirmation or undo
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Interaction capability › User error protection; requirement NFR-5
- **Evidence:** `app/src/screens/ActiveWorkoutScreen.tsx:175` `onDeleteSet={(set) => mutate((d) => d.workouts.deleteSet(set.id))}`; `SessionDetailScreen.tsx:150` same for history edits. Other destructive actions use `confirmDestructive` (`utils/confirm.ts:8-23`).
- **Why it matters:** the delete button sits next to the completion toggle in a one-handed context; an accidental tap removes logged data without recovery. NFR-5 explicitly names workout/session deletion, which is covered, so impact is limited.
- **Recommendation:** add an undo snackbar (the soft-delete tombstone makes restore simple) rather than a confirmation dialog.
- **Trade-offs:** a confirmation dialog would slow logging (NFR-1); undo avoids that.

### [LOW] PQ-RE.1: Faultlessness and modifiability: no linter/formatter or coverage gate; CI never executed
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Reliability › Faultlessness; Maintainability › Modifiability (covers PQ-RE.1, PQ-MA.4)
- **Evidence:** searches `ls -a src src/{app,backend,core} | grep -i "eslint\|prettier"` and `grep -c "eslint\|prettier" */package.json` → none (yet `app/src/db/DatabaseProvider.tsx:89` contains an `eslint-disable` comment); no coverage configuration in `core/vitest.config.ts`, `backend/vitest.config.ts`, `app/jest.config.js`; `README.md:287-288` "CI config ... has never run on GitHub". One transient Jest failure observed in this audit (see §3).
- **Why it matters:** NFR-32 asks for automated tests on core logic; tests exist and are extensive, but without lint and coverage gates regressions in untested branches (e.g. React hooks dependency errors) are not caught.
- **Recommendation:** add ESLint (typescript-eslint, react-hooks) and Prettier as a CI step; report coverage for core and backend and set a floor for core logic; run the workflow on the real repository.
- **Trade-offs:** none identified.

### [LOW] PQ-RE.3: Fault tolerance: no timeouts on outbound HTTP calls from the app
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Reliability › Fault tolerance; OWASP X01 (covers PQ-RE.3, SEC-X01)
- **Evidence:** `core/src/api/http.ts:56-61` `fetch(...)` with no `AbortSignal`/timeout; searches `grep -rn "timeout\|AbortController" core/src/sync core/src/api` → only the sync `abort()` mechanism (`syncClient.ts:115`), not a time limit. Server side: no explicit `requestTimeout`/`headersTimeout` in `backend/src/server.ts` (Node defaults apply).
- **Why it matters:** on poor gym Wi-Fi a hung request can keep the sync status "syncing" indefinitely and delay later syncs (NFR-12). The app is offline-first, so logging itself is not blocked.
- **Recommendation:** add a request timeout (e.g. 15-30 s) via `AbortSignal.timeout` in `requestJson` and retry with backoff in `AutoSync`; set explicit server timeouts.
- **Trade-offs:** too-short timeouts fail large initial syncs; size them with pagination.

### [LOW] QIU-02: Effectiveness/efficiency measurability and context coverage: no usability measurement or device test matrix
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25022 §6.2, §8.2, §8.3, §8.6.2 (covers QIU-01, QIU-02, QIU-03, QIU-08)
- **Evidence:** requirements §2.2/§2.3 define user types and environment but not sensory/motor characteristics (QIU-01); acceptance criteria 2 and 5 define key tasks, but no usability test report or task instrumentation exists in `src/` (searches `grep -rni "usability\|task time" src --include=*.md` → only README references to NFRs); `README.md:280-281` no iOS/Android simulator; CI matrix covers Node versions only (`.github/workflows/ci.yml:31-35`), not iOS/Android (QIU-08).
- **Why it matters:** acceptance criterion 5 (usability test with real gym-goers) and NFR-1/NFR-3 cannot be shown as met; the two declared platforms are untested natively.
- **Recommendation:** run a small moderated usability test (task completion Ef-1-G, task time Ey-1-G) on the key tasks and record the method and context; add an EAS/device-farm or Detox/Maestro smoke test per platform.
- **Trade-offs:** none identified.

### [LOW] QM-01: Quality requirements, measures and priorities mostly qualitative and untracked
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25002 §8.2.2, §7.1, §8.2.5, §7.4, §8.2.6 (covers QM-01, QM-04, QM-06, QM-07)
- **Evidence:** requirements NFR-1, -8, -9, -16 use "a few", "instant", "high availability" without numbers; only internal targets exist (`core/test/analytics/performance.test.ts:57`, `palettes.ts:3-4`); priorities are given for FRs (Must/Should/Could) but not per quality characteristic; trade-offs are recorded in `README.md:157-159,175-178` (positive); no metric definitions, dashboards or defect tracking in the repository.
- **Why it matters:** without numeric targets, conformance (ISO/IEC 25022 §6.3) cannot be decided for performance and availability.
- **Recommendation:** quantify NFR-1/8/9/10/16 (e.g. cold start < 2 s on a reference device, set logging < 100 ms, availability 99.5 %), state characteristic priorities (security, reliability, interaction capability first), and track them per release.
- **Trade-offs:** none identified.

### [LOW] SEC-A02.1: Repeatable hardening and minimal platform: no deployment artifact; production start depends on a devDependency
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A02 (covers SEC-A02.1, SEC-A02.2; SEC-A02.8 Not verifiable)
- **Evidence:** `backend/package.json:8` `"start": "tsx src/server.ts"` while `tsx` is in `devDependencies` (`:16`); searches `find src -name "Dockerfile*" -o -name "*.tf" -o -name "docker-compose*" -o -name "fly.toml"` (excluding node_modules) → none. Positive: profiles with per-environment secrets and production refusal to start without them (`backend/src/config.ts:107-120`, `README.md:91-104`).
- **Why it matters:** a production install with `--omit=dev` would not start, tempting operators to ship dev tooling; server hardening (network, TLS proxy, volumes) is undocumented as code.
- **Recommendation:** compile the backend (`tsc` → `dist/`) and run with plain `node`, or move `tsx` to dependencies deliberately; add a minimal Dockerfile/IaC for the backend with non-root user and read-only FS.
- **Trade-offs:** a build step adds a CI stage.

### [LOW] SEC-A03.1: Inventory and update cadence: no SBOM, no automated dependency updates
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A03 (covers SEC-A03.1, SEC-A03.6)
- **Evidence:** lockfile present (`src/package-lock.json`), `npm audit --omit=dev` in CI with a weekly schedule (`ci.yml:15-17,48-49`) — positive; searches `find src -name "dependabot.yml" -o -name "renovate.json*"` and `grep -rni "sbom\|cyclonedx\|spdx" src/.github src/package.json` → none.
- **Why it matters:** NFR-23 asks for dependencies kept up to date; audit only reports, it does not propose updates, and no SBOM exists for store/compliance reviews.
- **Recommendation:** add Dependabot or Renovate for npm and GitHub Actions; generate a CycloneDX SBOM in CI (`npm sbom`).
- **Trade-offs:** update PR volume; group minor updates.

### [LOW] SEC-A03.5: CI/CD hardening: actions pinned by tag, `eas-version: latest`, no evidence of review gates
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A03, A08 (covers SEC-A03.5, SEC-A08.2)
- **Evidence:** `.github/workflows/ci.yml:37-38,55,72-73,80` `actions/checkout@v4`, `expo/expo-github-action@v8` (mutable tags) and `eas-version: latest`; positive: `permissions: contents: read` (`:19-20`), EAS job manual-only with secret (`:66,83`). No CODEOWNERS or branch-protection configuration in `src/` (searches `find src -name CODEOWNERS`).
- **Why it matters:** a compromised upstream action tag would run in CI with access to `EXPO_TOKEN` in the EAS job.
- **Recommendation:** pin third-party actions to commit SHAs, pin the EAS CLI version, use a GitHub environment with required reviewers for the EAS job, and enable branch protection with required reviews.
- **Trade-offs:** SHA pinning needs update automation (see SEC-A03.1).

### [LOW] SEC-A04.2: Transport encryption: cipher suites not restricted; app does not enforce HTTPS
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 A04 (CWE-319, 757); requirement NFR-17
- **Evidence:** `backend/src/server.ts:18-20` `minVersion: 'TLSv1.2'` without a `ciphers` list (Node defaults include CBC suites for TLS 1.2); `app/src/config.ts:269-271` accepts any `EXPO_PUBLIC_API_URL` including `http://`. Positive: production requires TLS (`config.ts:118-120`), helmet sends HSTS (`app.ts:68`), `eas.json` production uses https.
- **Why it matters:** a mis-set build variable would silently send tokens and health data in clear text; CBC suites are discouraged by the criterion.
- **Recommendation:** fail the production app build (or refuse at runtime) when the API URL is not https; set an explicit AEAD-only cipher list or terminate TLS at a proxy with a documented modern profile.
- **Trade-offs:** none identified.

### [LOW] SEC-A05.6: Injection testing in CI and AI-code review gate absent
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A05, X03 (covers SEC-A05.6, SEC-X03, QM-03)
- **Evidence:** `.github/workflows/ci.yml:39-58` runs typecheck, tests, `npm audit`, web export only; searches `grep -rni "codeql\|semgrep\|zap\|fuzz\|eslint-plugin-security" src/.github src/package.json` → none; no CONTRIBUTING/AI-use policy in `src/` (`find src -maxdepth 2 -iname "CONTRIBUTING*"`). The codebase was produced by coding agents (task IDs such as T-016 in comments, e.g. `backend/src/auth/service.ts:259`), with no review gate recorded in the repository.
- **Why it matters:** the code shows careful design, but there is no automated second line of defence (SAST/DAST/fuzzing of the sync parser) and no policy requiring human review of generated code for a long-lived product.
- **Recommendation:** add CodeQL or Semgrep to CI, a property-based/fuzz test for `parsePushBody`/`parsePullQuery`, a DAST baseline scan (OWASP ZAP) against a test instance, and a short contributing policy requiring reviewed PRs for AI-generated changes.
- **Trade-offs:** longer CI runs; false positives to triage.

### [LOW] SEC-A06.1: Threat modelling and security requirements not documented as such
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A06, "Establishing a Modern AppSec Program" (covers SEC-A06.1, SEC-A06.2)
- **Evidence:** searches `grep -rli "threat model\|STRIDE\|ASVS\|MASVS" src --include=*.md` → none. Positive partial coverage: `README.md:137-187` discusses specific threats (pre-account takeover, refresh-token theft, shared devices, backups after deletion); requirements NFR-17..23 state security requirements.
- **Why it matters:** the app handles personal, health-adjacent data; reasoning exists but is scattered, and abuse cases are not traced to tests systematically.
- **Recommendation:** write a one-page threat model (assets, trust boundaries app/backend/providers, STRIDE per flow) and map NFR-17..23 to ASVS/MASVS levels.
- **Trade-offs:** none identified.

### [LOW] SEC-A06.3: Business-logic plausibility: client-supplied `updatedAt` is not bounded
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A06 (CWE-841); requirement NFR-14
- **Evidence:** `backend/src/sync/service.ts:97-99` only checks `updatedAt` is a finite number; LWW uses it directly (`:232-247`).
- **Why it matters:** a device with a wrong clock (or a buggy client) can push a far-future `updatedAt`; that version then wins every later conflict for that record on all devices. Conflict copies are kept, so data is recoverable, and the effect is limited to the user's own data.
- **Recommendation:** reject or clamp `updatedAt`/`createdAt` beyond server time plus a tolerance (e.g. 24 h) and log it.
- **Trade-offs:** devices with genuinely skewed clocks get rejected writes; return a clear error so the client can resync.

### [LOW] SEC-A09.1: Security event logging inconsistent; no audit trail or alerting
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A09 (CWE-778) (covers SEC-A09.1, SEC-A09.3, SEC-A09.4, SEC-A01.7 logging part; requirement NFR-35); rolls up into PQ-SEC.3, PQ-SEC.4
- **Evidence:** logged: registration, password change/reset, account deletion, refresh reuse, OAuth rejection (`backend/src/auth/service.ts:124,179,213,253,268,329`); not logged with user context: login success/failure (`service.ts:138-142`), authorization failures (only access log status 401, `middleware/requestLogger.ts:14-22`). Logs are JSON lines to stdout only (`logger.ts:29`); no audit table, retention or alert rules in the repository (`README.md:231-235` delegates to the platform).
- **Why it matters:** credential-stuffing waves and account takeovers cannot be detected or investigated per account; GDPR breach assessment needs this trail.
- **Recommendation:** log login success/failure with user id (or hashed email for unknown users) and IP; ship logs to a central store with retention; define alert thresholds (failed-login rate, 5xx rate, reuse detection) and an incident playbook.
- **Trade-offs:** more personal data in logs (IP, hashed identifiers) must be covered by the privacy policy and retention rules.

### [LOW] SEC-A10.1: Error handling: silently skipped sync rows and no React error boundary
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A10 (CWE-755) (covers SEC-A10.1, SEC-A10.2)
- **Evidence:**
  - `core/src/sync/syncClient.ts:316-318`
    ```ts
    try { this.db.changes.upsertRaw(table, remote as never, { onlyIfNewer: false }); }
    catch { return 'skipped'; }
    ```
    (also `:219-224`); no conflict record or log entry is created for a skipped row.
  - Search `grep -rln "ErrorBoundary\|componentDidCatch\|getDerivedStateFromError" app/src` → none; only DB-open errors get a fallback screen (`App.tsx:16-22`). Backend has a central handler (`middleware/errorHandler.ts`) and process handlers (`server.ts:51-55`) — positive.
- **Why it matters:** a pulled row that fails local validation (e.g. after a schema change) disappears from that device without trace, conflicting with NFR-14 "without silently losing data"; any render exception in a screen blanks the whole app mid-workout.
- **Recommendation:** record skipped rows as conflicts (with reason) and surface them in the Sync conflicts screen; add a root error boundary with a recoverable fallback that keeps the database intact.
- **Trade-offs:** none identified.

### [INFO] SEC-A01.3: Record ownership enforced on every sync query and bound into the ciphertext
- **Status:** Pass (positive note)     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A01 (CWE-639)
- **Evidence:** `backend/src/sync/service.ts:224-228,278-283,299` all queries filter by `user_id = ?` from `authOf(req)`; `:154-156` AAD = user/table/record; tests `backend/test/sync.test.ts:142` "isolates users", `auth.test.ts:84`.
- **Why it matters:** IDOR and ciphertext-swapping across tenants are prevented by design.
- **Recommendation:** keep the `ctx.mount` default-auth pattern for new routes.
- **Trade-offs:** none identified.

### [INFO] SEC-A04.4: Sound cryptographic primitives and token design
- **Status:** Pass (positive note)     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A04, A07
- **Evidence:** AES-256-GCM with random 12-byte IV and auth tag (`backend/src/sync/crypto.ts:30-37`); JWT algorithm pinned, issuer/audience checked (`auth/tokens.ts:45-50`); OAuth `aud`/`iss`/alg/nonce checks with single-use nonces (`auth/oauth.ts:42-47`, `auth/service.ts:272-281`); refresh/reset secrets 32 random bytes, stored as SHA-256 (`tokens.ts:59-61`).
- **Recommendation:** keep; add key-rotation runbook for `JWT_SECRET`.
- **Trade-offs:** none identified.

### [INFO] PQ-MA.5: Testability and offline-first data safety are strong
- **Status:** Pass (positive note)     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Maintainability › Testability; Reliability › Recoverability
- **Evidence:** injectable clock/ids/db/mailer/OAuth verifier (`backend/src/app.ts:44-52`, `core/src/clock.ts`, `core/src/ids.ts:37-40`); synchronous committed writes for FR-13/NFR-13 (`core/src/db/driver.ts:331-333`, `app/src/db/expoSqliteDriver.ts`); trigger-based dirty queue (`core/src/db/schema.ts:128-136`); backup/restore with automatic device re-sync (`README.md:189-227`, `backend/test/backup.test.ts`, `syncRestoreE2E.test.ts`); 44 test files across packages.
- **Recommendation:** keep; add the DB layer to the NFR-10 performance test (see PQ-PE.1).
- **Trade-offs:** none identified.

## 5. Full checklist
| ID | Name | Status | Severity | Evidence (file:line) or reason |
|---|---|---|---|---|
| SEC-A01.1 | Deny by default | Pass | – | backend/src/app.ts:79-92 `ctx.mount` defaults to requireAuth; public only /health, /auth; 404 handler :95 |
| SEC-A01.2 | Central access control | Pass | – | middleware/requireAuth.ts:18-31 used for all non-auth routes |
| SEC-A01.3 | Record ownership / IDOR | Pass | Info | sync/service.ts:224-228,278-283; see Info finding |
| SEC-A01.4 | Token tampering | Pass | – | auth/tokens.ts:43-56 verified, 15 min; service.ts:145-157 session check per request; logout revokes |
| SEC-A01.5 | CORS minimised | Pass | – | no CORS middleware (grep `cors\|Access-Control` backend/src: none); helmet CORP same-origin |
| SEC-A01.6 | No exposed listings | Pass | – | backend serves no static files; dist-web gitignored (.gitignore:4); no .git/.bak in src |
| SEC-A01.7 | Rate limits & failure logging | Warning | Medium | /auth only (app.ts:77); see SEC-A10.6 and SEC-A09.1 |
| SEC-A01.8 | SSRF & CSRF | Pass | – | outbound only fixed JWKS URLs (auth/oauth.ts:67-73); bearer tokens, no cookies |
| SEC-A01.9 | Access-control tests | Pass | – | backend/test/auth.test.ts:70,84; sync.test.ts:29,142,237 |
| SEC-A02.1 | Repeatable hardening | Warning | Low | see SEC-A02.1 finding |
| SEC-A02.2 | Minimal platform | Warning | Low | tsx devDependency used by `start` (backend/package.json:8); see SEC-A02.1 |
| SEC-A02.3 | No default accounts | Pass | – | no seeds/default users (grep `admin\|seed` backend/src: none); users only via register/OAuth |
| SEC-A02.4 | Central error handling | Pass | – | middleware/errorHandler.ts:10-36 generic 500 message |
| SEC-A02.5 | Secure framework settings | Pass | – | helmet (app.ts:68), x-powered-by off (:66), no XML parsing, foreign_keys ON (db.ts:120) |
| SEC-A02.6 | Security headers & cookies | Pass | – | helmet defaults; no cookies used |
| SEC-A02.7 | No static secrets | Pass | – | secrets from env, prod refuses defaults (config.ts:107-110,77); app/.env identical to .env.example (public ids only, gitignored) |
| SEC-A02.8 | Segmentation & config verification | Not verifiable | – | no IaC/network config in repo |
| SEC-A03.1 | Inventory / SBOM | Warning | Low | lockfile only; see SEC-A03.1 |
| SEC-A03.2 | Vulnerability monitoring | Pass | – | ci.yml:48-49 `npm run audit:prod`, weekly cron :15-17; README.md:151-159 |
| SEC-A03.3 | Unused & unmaintained components | Pass | – | every app dependency imported (grep per package); no deprecated packages observed |
| SEC-A03.4 | Trusted sources | Pass | – | default npm registry, lockfile integrity hashes; no `curl \| sh`, no CDN scripts |
| SEC-A03.5 | CI/CD hardening | Warning | Low | see SEC-A03.5 |
| SEC-A03.6 | Update cadence | Warning | Low | no Dependabot/Renovate; see SEC-A03.1 |
| SEC-A04.1 | Data classification & minimisation | Pass | – | health-related data identified (en.ts:473-475), no analytics/ads SDKs (README.md:149-150), no unnecessary fields |
| SEC-A04.2 | Transport encryption | Warning | Low | see SEC-A04.2 |
| SEC-A04.3 | Certificate validation | Pass | – | grep `rejectUnauthorized\|NODE_TLS_REJECT` in core/backend/app src: none |
| SEC-A04.4 | Algorithms & modes | Pass | Info | sync/crypto.ts:30-37 AES-256-GCM; see Info finding |
| SEC-A04.5 | Key management | Pass | – | env keys, base64 32-byte check, versioned rotation (config.ts:52-81); dev key rejected in prod |
| SEC-A04.6 | Randomness | Pass | – | randomBytes tokens (tokens.ts:59); expo-crypto nonce (platformSignIn.ts:31-38); Math.random fallback only for record ids (core/src/ids.ts:26) |
| SEC-A04.7 | Password storage | Warning | Medium | config.ts:133-134; see finding |
| SEC-A04.8 | At-rest encryption & caching | Warning | Medium | db.ts:24; no Cache-Control; see finding |
| SEC-A04.9 | Post-quantum readiness | N/A | – | low-risk consumer app |
| SEC-A05.1 | Parameterisation | Pass | – | all SQL uses `?` params (auth/store.ts, sync/service.ts, core/src/db/store.ts:81-163) |
| SEC-A05.2 | OS command & code injection | Pass | – | grep `eval(\|new Function\|child_process\|spawn(` src: none |
| SEC-A05.3 | XSS | Pass | – | React Native text rendering; no `dangerouslySetInnerHTML` (grep) |
| SEC-A05.4 | Server-side validation | Pass | – | auth/validation.ts; sync/service.ts:77-130 allow-list types, sizes |
| SEC-A05.5 | Residual dynamic queries | Pass | – | table names checked by isTableName (core/src/db/schema.ts:84-86; changes.ts:368) |
| SEC-A05.6 | Injection testing in CI | Fail | Low | see SEC-A05.6 |
| SEC-A06.1 | Threat modelling | Warning | Low | see SEC-A06.1 |
| SEC-A06.2 | Security requirements | Warning | Low | NFR-17..23 present, no ASVS mapping; see SEC-A06.1 |
| SEC-A06.3 | Business-logic & state controls | Warning | Low | sync/service.ts:97-99; one active session enforced (workoutRepository.ts:331-334) |
| SEC-A06.4 | Tenant separation | Pass | – | per-user scoping + AAD (sync/service.ts:154-156) |
| SEC-A06.5 | Misuse-case tests | Pass | – | auth.test.ts:120,256,271,302 (reuse, takeover, nonce replay); sync.test.ts:142,171 |
| SEC-A06.6 | Appropriate mechanisms | Pass | – | emailed single-use code recovery, no Q&A (service.ts:217-254); no uploads |
| SEC-A06.7 | Secure SDLC | Not verifiable | – | no SDLC docs; process not visible in code |
| SEC-A07.1 | Automated-attack resistance | Warning | Medium | per-IP only (rateLimit.ts:6-13); see finding |
| SEC-A07.2 | MFA | Warning | Medium | absent, no privileged role; see SEC-A07.1 |
| SEC-A07.3 | Password policy | Warning | Medium | length only (validation.ts:15-19); see SEC-A07.1 |
| SEC-A07.4 | No enumeration | Fail | Medium | service.ts:113-114; see finding |
| SEC-A07.5 | Session management | Warning | Medium | no absolute timeout (service.ts:151-155); see SEC-A07.1 |
| SEC-A07.6 | Credential recovery | Pass | – | change requires current password (service.ts:199-214); reset single-use, 60 min |
| SEC-A07.7 | Token audience & scope | Pass | – | tokens.ts:45-50; oauth.ts:42-47 |
| SEC-A07.8 | Proven identity system | Warning | Medium | custom auth; see SEC-A07.1 |
| SEC-A08.1 | Verified dependencies | Pass | – | lockfile integrity; no remote scripts |
| SEC-A08.2 | Pipeline integrity | Warning | Low | see SEC-A03.5 |
| SEC-A08.3 | Auto-update integrity | N/A | – | no updater (expo-updates not installed) |
| SEC-A08.4 | Safe deserialisation | Pass | – | JSON only; rows restricted to primitives (sync/service.ts:103-107) and TABLES columns (core/src/db/store.ts:81-88) |
| SEC-A09.1 | Auditable events logged | Warning | Low | see SEC-A09.1 |
| SEC-A09.2 | Log safety | Pass | – | logger.ts:16-25 redacts password/token/email keys; JSON-encoded; prod mailer logs subject only (server.ts:35) |
| SEC-A09.3 | Parseable format & integrity | Warning | Low | JSON lines, stdout only, no audit trail; see SEC-A09.1 |
| SEC-A09.4 | Monitoring & playbooks | Warning | Low | nothing in repo (README.md:231-235); see SEC-A09.1 |
| SEC-A10.1 | Handle errors at source | Warning | Low | syncClient.ts:316-318; see finding |
| SEC-A10.2 | Global exception handler | Warning | Low | backend yes; app no error boundary; see SEC-A10.1 |
| SEC-A10.3 | Fail closed | Pass | – | authOf throws (requireAuth.ts:28-31); transactions with rollback (backend/src/db.ts:131-145) |
| SEC-A10.4 | No sensitive error details | Pass | – | errorHandler.ts:12-14,31-35 |
| SEC-A10.5 | Missing params & nulls | Pass | – | requireString/normalizeEmail (validation.ts:8-25); strict TS with noUncheckedIndexedAccess (tsconfig.base.json) |
| SEC-A10.6 | Resource limits | Warning | Medium | see finding |
| SEC-X01 | Application resilience | Warning | Low | see PQ-RE.3 |
| SEC-X02 | Memory management | N/A | – | memory-safe TypeScript stack |
| SEC-X03 | Trust in AI-generated code | Fail | Low | see SEC-A05.6 |
| ACC-1.1.1 | Non-text Content | Pass | – | charts expose text summaries (components/charts/ChartFrame.tsx:60-71); no images/icons in tabs (RootNavigator.tsx:37-38) |
| ACC-1.2.1 | Audio/Video-only | N/A | – | no media |
| ACC-1.2.2 | Captions (Prerecorded) | N/A | – | no media |
| ACC-1.2.3 | Audio Description or Alternative | N/A | – | no media |
| ACC-1.2.4 | Captions (Live) | N/A | – | no media |
| ACC-1.2.5 | Audio Description | N/A | – | no media |
| ACC-1.3.1 | Info and Relationships | Pass | – | header roles (AppText.tsx:180), labelled inputs (LabeledTextField.tsx:18-21), checkbox state (SetRowEditor.tsx:131-133) |
| ACC-1.3.2 | Meaningful Sequence | Pass | – | grep `row-reverse\|position: 'absolute'` app/src: none |
| ACC-1.3.3 | Sensory Characteristics | Pass | – | chart legends pair line style with text labels (ChartFrame.tsx:30-44) |
| ACC-1.3.4 | Orientation | Pass | – | app.json `"orientation": "default"` |
| ACC-1.3.5 | Identify Input Purpose | Pass | – | AccountScreen.tsx:145-146,201,211 autoComplete email/current/new-password |
| ACC-1.4.1 | Use of Color | Pass | – | completed shown as "✓ Done" text (SetRowEditor.tsx:145-147); dash styles in charts |
| ACC-1.4.2 | Audio Control | N/A | – | no audio |
| ACC-1.4.3 | Contrast (Minimum) | Pass | – | palettes.ts:57-71 TEXT_PAIRS enforced by __tests__/theme.test.ts (passes) |
| ACC-1.4.4 | Resize Text | Not verifiable | – | font scaling on (AppText.tsx:7-10, no allowFontScaling=false); layout at 200% needs device test |
| ACC-1.4.5 | Images of Text | Pass | – | no text images; assets are icons only |
| ACC-1.4.10 | Reflow | Not verifiable | – | needs rendering at small widths/large fonts |
| ACC-1.4.11 | Non-text Contrast | Warning | Low | palettes.ts:29,31; see finding |
| ACC-1.4.12 | Text Spacing | Not verifiable | – | native app; needs rendering test |
| ACC-1.4.13 | Content on Hover/Focus | N/A | – | no tooltips/popovers (grep tooltip: none) |
| ACC-2.1.1 | Keyboard | Not verifiable | – | Pressables are accessible elements; external keyboard needs device test |
| ACC-2.1.2 | No Keyboard Trap | Not verifiable | – | native modal picker (RootNavigator.tsx:72); needs device test |
| ACC-2.1.4 | Character Key Shortcuts | N/A | – | no key handlers (grep onKeyDown/keydown: none) |
| ACC-2.2.1 | Timing Adjustable | Pass | – | no user time limits; session idle 30 days (> 20 h exception) |
| ACC-2.2.2 | Pause, Stop, Hide | Pass | – | rest timer skip/dismiss (RestTimerBar.tsx:61-74); workout clock essential info |
| ACC-2.3.1 | Three Flashes | Pass | – | no animations (grep Animated: none) |
| ACC-2.4.1 | Bypass Blocks | N/A | – | native screens (WCAG2ICT) |
| ACC-2.4.2 | Page Titled | Pass | – | every stack screen has a title (RootNavigator.tsx:69-79) |
| ACC-2.4.3 | Focus Order | Not verifiable | – | needs screen-reader traversal test |
| ACC-2.4.4 | Link Purpose | Pass | – | SessionDetailScreen.tsx:124-128 link with label and hint |
| ACC-2.4.5 | Multiple Ways | N/A | – | native app, not a set of web pages (WCAG2ICT) |
| ACC-2.4.6 | Headings and Labels | Pass | – | labels from i18n with exercise names (en.ts:183,188,192) |
| ACC-2.4.7 | Focus Visible | Not verifiable | – | platform focus rendering; no outline removal found |
| ACC-2.4.11 | Focus Not Obscured | Not verifiable | – | native header/tab bar only; needs device test |
| ACC-2.5.1 | Pointer Gestures | Pass | – | no multipoint/path gestures; reorder by buttons (TemplateExerciseRow.tsx:41-42) |
| ACC-2.5.2 | Pointer Cancellation | Pass | – | onPress (up-event) used throughout |
| ACC-2.5.3 | Label in Name | Fail | Medium | RestTimerBar.tsx:55-59; SetRowEditor.tsx:133; see finding |
| ACC-2.5.4 | Motion Actuation | N/A | – | no motion handlers |
| ACC-2.5.7 | Dragging Movements | Pass | – | up/down buttons instead of drag (ActiveExerciseCard.tsx:103-114) |
| ACC-2.5.8 | Target Size | Pass | – | MIN_TOUCH 48 (palettes.ts:74) on Button, stepper, toggle, list rows |
| ACC-3.1.1 | Language of Page | Pass | – | web index.html `lang="en"`; single locale |
| ACC-3.1.2 | Language of Parts | N/A | – | single-language content |
| ACC-3.2.1 | On Focus | Pass | – | no focus-triggered navigation (grep onFocus in screens: none) |
| ACC-3.2.2 | On Input | Pass | – | chips/settings change values, not context (ExerciseChoiceChips.tsx:35-41) |
| ACC-3.2.3 | Consistent Navigation | Pass | – | single tab navigator (RootNavigator.tsx:28-48) |
| ACC-3.2.4 | Consistent Identification | Pass | – | shared Button/ListItem components and i18n keys |
| ACC-3.2.6 | Consistent Help | N/A | – | no repeated help mechanism exists (see PQ-IC.2) |
| ACC-3.3.1 | Error Identification | Pass | – | LabeledTextField.tsx:274-278 text error with alert role |
| ACC-3.3.2 | Labels or Instructions | Pass | – | visible labels (LabeledTextField.tsx:267) |
| ACC-3.3.3 | Error Suggestion | Pass | – | en.ts:400-404 actionable messages |
| ACC-3.3.4 | Error Prevention (Data) | Pass | – | account deletion confirm + password (AccountScreen.tsx:262-290); workout delete confirmed |
| ACC-3.3.7 | Redundant Entry | N/A | – | no multi-step re-entry (password confirmation is essential) |
| ACC-3.3.8 | Accessible Authentication | Pass | – | no paste blocking, autocomplete set, no CAPTCHA; Apple/Google alternatives |
| ACC-4.1.2 | Name, Role, Value | Pass | – | roles/states on Button, checkbox, chips (Button.tsx:30-33; ExerciseChoiceChips.tsx:38-40) |
| ACC-4.1.3 | Status Messages | Warning | Low | see finding |
| PQ-FS.1 | Functional completeness | Fail | High | see finding |
| PQ-FS.2 | Functional correctness | Pass | – | core tests assert 1RM/stats/prediction/records (core/test/oneRepMax.test.ts, analytics/*.test.ts); not executed here (see §3) |
| PQ-FS.3 | Functional appropriateness | Not verifiable | – | needs users |
| PQ-PE.1 | Time behaviour | Warning | Medium | see finding |
| PQ-PE.2 | Resource utilisation | Warning | Medium | full history in memory; see PQ-PE.1 |
| PQ-PE.3 | Capacity | Warning | Medium | no per-user quota; see SEC-A10.6 |
| PQ-CO.1 | Co-existence | Pass | – | ports/paths configurable (config.ts:122-126) |
| PQ-CO.2 | Interoperability | Warning | Low | see finding |
| PQ-IC.1 | Appropriateness recognisability | Pass | – | README.md:3-6 purpose and capabilities |
| PQ-IC.2 | Learnability | Warning | Low | see finding |
| PQ-IC.3 | Operability | Pass | – | large controls, sensible defaults, pre-fill (workoutRepository.ts:202-219) |
| PQ-IC.4 | User error protection | Warning | Low | see finding |
| PQ-IC.5 | User engagement | Not verifiable | – | needs users |
| PQ-IC.6 | Inclusivity | Warning | Low | i18n ready (i18n/index.ts:9-16); follows ACC findings; see PQ-IC.2 |
| PQ-IC.7 | User assistance | Warning | Low | see PQ-IC.2 |
| PQ-IC.8 | Self-descriptiveness | Pass | – | authErrors.ts:19-34 maps codes to actionable text |
| PQ-RE.1 | Faultlessness | Warning | Low | see finding |
| PQ-RE.2 | Availability | Not verifiable | – | /health exists (app.ts:72-75); no deploy/SLO data |
| PQ-RE.3 | Fault tolerance | Warning | Low | see finding |
| PQ-RE.4 | Recoverability | Pass | – | backup.ts, README.md:189-227, transactions; see Info PQ-MA.5 |
| PQ-SEC.1 | Confidentiality | Warning | Medium | roll-up: SEC-A01.7, SEC-A04.8 |
| PQ-SEC.2 | Integrity | Fail | Low | roll-up: SEC-A05.6 (process gap); A01.3/A08/A10.3 pass |
| PQ-SEC.3 | Non-repudiation | Warning | Low | roll-up: SEC-A09.1, A09.3 |
| PQ-SEC.4 | Accountability | Warning | Low | roll-up: SEC-A09.1 |
| PQ-SEC.5 | Authenticity | Fail | Medium | roll-up: SEC-A07.4 (and A07.1 warnings) |
| PQ-SEC.6 | Resistance | Warning | Medium | roll-up: SEC-A01.7, A07.1, A10.6, X01 |
| PQ-MA.1 | Modularity | Pass | – | 3 packages, largest source file 344 lines, single SQL entry points (backend/src/db.ts, core store) |
| PQ-MA.2 | Reusability | Pass | – | @gym/core shared by app and backend (protocol, TABLE_NAMES) |
| PQ-MA.3 | Analysability | Pass | – | README architecture, requirement-ID comments, strict TS, structured logs |
| PQ-MA.4 | Modifiability | Warning | Low | no linter/coverage; see PQ-RE.1 |
| PQ-MA.5 | Testability | Pass | Info | see Info finding |
| PQ-FL.1 | Adaptability | Pass | – | env-driven config both sides (backend/.env.example, app/src/config.ts) |
| PQ-FL.2 | Scalability | Warning | Low | see finding |
| PQ-FL.3 | Installability | Pass | – | README.md:51-69 quick start, lockfile, deps:check |
| PQ-FL.4 | Replaceability | N/A | – | no product being replaced |
| PQ-SA.1 | Operational constraint | N/A | – | no physical hazards; prediction disclaimer (en.ts:256) |
| PQ-SA.2 | Risk identification | N/A | – | as above |
| PQ-SA.3 | Fail safe | N/A | – | as above |
| PQ-SA.4 | Hazard warning | N/A | – | as above |
| PQ-SA.5 | Safe integration | N/A | – | as above |
| QIU-01 | Context of use described | Warning | Low | requirements §2.2-2.3; see QIU-02 |
| QIU-02 | Effectiveness measurable | Warning | Low | see finding |
| QIU-03 | Efficiency measurable | Warning | Low | see QIU-02 |
| QIU-04 | Satisfaction measurable | Not verifiable | – | no feedback mechanism (deliberately no analytics, NFR-26) |
| QIU-05 | Freedom from economic risk | Pass | – | free app, no payments; data-loss controls: transactions, confirmations, conflict copies |
| QIU-06 | Health & safety risk | N/A | – | follows PQ-SA; prediction marked as estimate (FR-29) |
| QIU-07 | Environmental risk | N/A | – | no stated target |
| QIU-08 | Context completeness | Warning | Low | no iOS/Android test; see QIU-02 |
| QIU-09 | Flexibility | Pass | – | kg/lb, light/dark, i18n catalogs, no account needed (FR-31) |
| QIU-10 | Measures operationalised | N/A | – | no quality-in-use reports |
| QM-01 | Quality requirements defined | Warning | Low | see finding |
| QM-02 | Quality engineered into design | Pass | – | README.md:22-49,137-187 decisions traced to NFR IDs |
| QM-03 | Multiple evaluation techniques | Warning | Low | unit/integration + SCA only; see SEC-A05.6 |
| QM-04 | Measures selected & traceable | Warning | Low | see QM-01 |
| QM-05 | Tailoring documented | N/A | – | project does not tailor a quality model; this audit's tailoring in §1 |
| QM-06 | Priorities & trade-offs | Warning | Low | FR priorities only; trade-offs recorded; see QM-01 |
| QM-07 | Quality management loop | Warning | Low | nothing tracked in repo; see QM-01 |

## 6. Not verifiable items and evidence needed
| ID | What is needed to decide (runtime test, pen test, user test, interview, ops data) |
|---|---|
| SEC-A02.8 | Deployment/IaC review: network segmentation, DB volume permissions, automated config checks |
| SEC-A06.7 | Interview on SDLC, AppSec involvement, secure-pattern library |
| ACC-1.4.4 | Device test at 200 % system font size on iOS and Android |
| ACC-1.4.10 | Rendering at 320 dp width / landscape with large fonts |
| ACC-1.4.12 | Rendering test with increased spacing (where platform allows) |
| ACC-2.1.1 | External keyboard / switch-access test on both platforms |
| ACC-2.1.2 | Keyboard and screen-reader test of the modal exercise picker and alerts |
| ACC-2.4.3 | VoiceOver/TalkBack traversal order test on main screens |
| ACC-2.4.7 | External keyboard focus indicator check |
| ACC-2.4.11 | Focus test with header/tab bar and soft keyboard open |
| PQ-FS.3 | User study of task fit |
| PQ-IC.5 | User study / satisfaction questionnaire |
| PQ-RE.2 | Production uptime data, redundancy configuration, SLO |
| QIU-04 | Satisfaction survey (e.g. SUS/SEQ) or feedback channel data |
| (execution) | Core and backend Vitest suites and TypeScript 7 typecheck: rerun after `npm ci` on the target platform (node_modules contain darwin-arm64 binaries only) |

## 7. Limitations
- Static review only; no runtime, DAST, load, assistive-technology or user testing performed. App Jest tests and app typecheck were run in a temporary copy; core/backend tests and typechecks could not run because platform-specific native binaries for this container are missing from the installed `node_modules`, and no network install was performed.
- The OWASP Top 10 is a minimum awareness baseline, not a complete standard; tools and reviews cannot claim full coverage. Insecure Design (A06) and logging/monitoring (A09) need interviews and incident-response review to verify fully. OWASP Mobile Top 10 / MASVS (named in NFR-23) is outside these criteria and was not assessed.
- Quality-in-use measures (ISO/IEC 25022) need representative users in a realistic context of use.
- WCAG 2.2 was applied to a native app by interpretation (see §1 tailoring); native iOS/Android builds were not available.
- Excluded: `node_modules/`, `app/dist-web/` (build output, only its `index.html` lang attribute was checked), `backend/data/gym.sqlite` (empty dev database), `.claude/`, `.devcontainer/` and documents outside `src/` other than the requirements document. Contrast ratios were computed from static palette values.
