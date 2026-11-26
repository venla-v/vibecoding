# Quality Evaluation Report: Workout app (skilless_rqcomparison)

**Commit / version:** untracked working copy (`skilless_rqcomparison/` is not under version control; the enclosing repo is at HEAD `8204196`)    **Date:** 2026-11-25    **Auditor:** quality-evaluation-criteria agent

## 1. Scope and context of use
- Purpose of evaluation: development (pre-release check against the requirements document `workoutapp_requirementsdocument.md`)
- Target entity: `src/core` (TypeScript domain logic: library, templates, workouts, history, stats, 1RM, prediction, CSV, sync merge), `src/backend` (Node 26, Express 5, `node:sqlite`, `jose`, `helmet`; auth, account, sync, export, deletion), `src/app` (Expo SDK 58 / React Native 0.88, expo-router, zustand, react-native-svg; iOS/Android plus a web preview), `src/scripts` (test, backup and restore), `src/.github/workflows/ci.yml`, `src/docs/OPERATIONS.md`, `src/PRIVACY.md`. Build outputs (`dist/`, `dist-web/`) and `node_modules/` were not reviewed as source.
- Users & goals: gym-goers (beginner, regular, experienced lifter; one shared role) planning templates, logging sets quickly between sets (often one-handed), viewing history, statistics and a progress prediction. Account is optional, for backup and sync (requirements §2.2, FR-31).   Environment: latest iOS and Android phones, offline-first, used in short bursts. The backend is internet-exposed behind a TLS reverse proxy. The data is personal and potentially health-related (bodyweight, training) under GDPR (NFR-24/25).
- Categories applied: A Security ✔ | B Accessibility ✔ (native mobile UI plus web preview; WCAG applied to the UI as the requirements cite WCAG 2.1 AA in NFR-6) | C Product quality ✔ (Safety N/A) | D Quality in use ✔ | E Governance ✔
- Accessibility target: WCAG 2.2 Level AA
- Stated quality requirements found: `workoutapp_requirementsdocument.md` §4 NFR-1…NFR-35 (mostly qualitative: "a few taps", "a few seconds", "feel instant", "high availability"), §5 TR-1…TR-13, §7 acceptance criteria. Quantified targets added by the implementers: `src/docs/OPERATIONS.md` §5 (99.5 % monthly availability), §6 (alert thresholds: 5xx >1 %, p95 >1 s); `src/core/test/stats.test.ts` (12.5k sets under 200 ms).
- Tailoring of criteria (ISO/IEC 25002 §5): (1) For a native React Native app, WCAG web-specific criteria (2.4.1 Bypass Blocks, 2.4.5 Multiple Ways, 1.4.13) were marked N/A where there is no equivalent construct. Focus visibility and keyboard checks were marked Not verifiable, because native focus rendering is supplied by the OS. (2) SEC-A01.5/A02.6 cookie and CORS items were read against a bearer-token API with no cookies. (3) PQ-SEC sub-characteristics are roll-ups of the mapped SEC items, as the definition says. The meaning of no characteristic was changed.

## 2. Executive summary
- **Strong security baseline:** every SQL statement is parameterised and scoped to `user_id`. Passwords use scrypt (N=2^15). Sessions are opaque, stored as hashes, and have idle and absolute timeouts plus revocation. Sync payloads are encrypted at rest with AES-256-GCM, with AAD binding and key rotation. Production refuses insecure configuration (`backend/src/config.ts`). Logs are structured with redaction. Cross-user and tamper tests exist. No Critical or High findings.
- **Account switching mixes users' data (Medium):** signing in to a second account on the same device uploads everything stored locally, including the previous account's data, into the new account. This happens without a prompt, and a test asserts it (`app/src/account/accountService.ts:130-136`).
- **A Must requirement does not work in production (Medium):** FR-32 password reset emails are dropped by `UnconfiguredMailer` in production. NFR-20 platform sign-in is only partly built (buttons disabled).
- **Gaps in authentication and abuse resistance (Medium):** registration reveals whether an email is registered (409 `email_taken`). Failed logins and authorisation failures are not logged as security events. Rate limiting is per IP and only on auth endpoints. Sync, export and delete have no per-user rate limit or storage quota.
- **Process and governance gaps (Low):** the CI workflow sits under `src/.github/`, so it is not active in the current repository. There is no linter, SAST/DAST, SBOM or Dependabot. There is no threat model and no usability measurement. The NFRs are largely qualitative.
- **Tests:** all tests were run in a temporary copy: core 145/145, backend 58/58, app 160/160 (19 suites). Typecheck passed for all three packages.
- Severity counts: Critical 0 | High 0 | Medium 6 | Low 20 | Info 2

## 3. Results by category
| Category | Pass | Warning | Fail | N/A | Not verifiable | Pass ratio* |
|---|---|---|---|---|---|---|
| A Security (OWASP Top 10:2025) | 41 | 20 | 3 | 3 | 3 | 0.64 |
| B Accessibility (WCAG 2.2) | 27 | 2 | 0 | 14 | 12 | 0.93 |
| C Product quality (ISO/IEC 25010) | 15 | 13 | 3 | 6 | 3 | 0.48 |
| D Quality in use (ISO/IEC 25022) | 1 | 5 | 0 | 3 | 1 | 0.17 |
| E Governance (ISO/IEC 25002) | 1 | 5 | 0 | 1 | 0 | 0.17 |
*Pass ratio = Pass / (Pass + Warning + Fail). Not a grade: compare it with the project's own targets or earlier audits (ISO/IEC 25022 §6.3).

ISO/IEC 25010 characteristic roll-up (worst sub-characteristic status):
| Functional suitability | Performance efficiency | Compatibility | Interaction capability | Reliability | Security | Maintainability | Flexibility | Safety |
|---|---|---|---|---|---|---|---|---|
| Fail | Warning | Warning | Warning | Warning | Fail | Warning | Warning | N/A |

## 4. Findings (ordered by severity, then ID)

### [MEDIUM] PQ-FS.1: Functional completeness: FR-32 password reset does not work in production; NFR-20 platform sign-in only partly built
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Functional suitability › Functional completeness (requirements FR-32 Must, NFR-20)
- **Evidence:**
  - `backend/src/app.ts:36-37`: production selects `UnconfiguredMailer`
    ```ts
    const mailer: Mailer =
      config.env === 'production' ? new UnconfiguredMailer(logger) : config.env === 'test' ? new InMemoryMailer() : new ConsoleMailer();
    ```
  - `backend/src/auth/mailer.ts:40-43`: `UnconfiguredMailer.send` only logs `'mailer not configured; message dropped'`
  - `app/src/screens/account/AccountScreen.tsx:256,265`: Apple and Google buttons are `disabled={!service.hasSocialProvider(...)}`; the README "Known limitations" confirms that native providers are not wired.
- **Why it matters:** in production, a user who forgets their password cannot get back into their account or their synced data. Acceptance criterion 1 (all Must requirements implemented) is not met. Store guideline 4.8 requires Sign in with Apple if Google sign-in is offered (OPERATIONS.md §8).
- **Recommendation:** add a production `Mailer` adapter (an EU-hosted transactional mail API or SMTP over TLS), and make startup fail in production if no adapter is configured. Wire `expo-apple-authentication` and Google Sign-In to the existing `JwksSocialTokenVerifier`.
- **Trade-offs:** a third-party mail processor adds a GDPR processor and must be listed in PRIVACY.md.

### [MEDIUM] SEC-A04.8: At-rest encryption & caching: account table and on-device data are not encrypted by the application
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 A04; requirement NFR-18
- **Evidence:**
  - `backend/src/db/migrations.ts:23,27`: `email TEXT UNIQUE ...` and `settings TEXT ...` are stored in clear (only `sync_records`/`sync_conflicts` payloads are encrypted)
  - `docs/OPERATIONS.md` §3: "`users` (email, settings) is not field-encrypted. **The database volume and the backups must also be encrypted**". No IaC or deployment config in the repo enforces this.
  - `app/src/store/persistence.ts:38-39`: all training and bodyweight data is stored as plain JSON in AsyncStorage. OPERATIONS.md §9 (M9) leaves app-level encryption as "Decide whether to add".
  - Positive: `/api/v1/*` sends `Cache-Control: no-store` (`backend/src/app.ts:114-117`).
- **Why it matters:** NFR-18 requires user data to be encrypted at rest on the server. Emails and settings rely entirely on volume encryption that the repository cannot verify.
- **Recommendation:** enforce encrypted volumes in the deployment definition, or encrypt the `users.email` and `settings` fields (with a keyed hash for email lookup). Record the decision on on-device encryption (for example SQLCipher or an encrypted storage adapter).
- **Trade-offs:** field encryption of email makes lookups and uniqueness harder (needs a blind index). On-device encryption adds key management and some latency.

### [MEDIUM] SEC-A06.3: Business-logic & state controls: signing in to a different account uploads the previous account's local data into it
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A06 (CWE-841); also affects QIU-05 (data integrity) and NFR-25 (purpose limitation)
- **Evidence:**
  - `app/src/account/accountService.ts:130-136`
    ```ts
    const lastAccountId = await this.opts.sessionStorage.loadLastAccountId().catch(() => null);
    if (s.status === 'ready' && lastAccountId !== res.user.id) {
      // First sign-in with this account on this device: upload everything recorded so far (FR-31)
      s.actions.applySyncResult({ dataset: s.data, state: resetForNewAccount(s.data, s.sync) });
    ```
  - `signOut()` keeps local data ("local data stays", `accountService.ts` signOut). The test `app/src/account/__tests__/accountService.test.ts:71-88` asserts that account one's template ends up in account two (`two.records ... templates:` is true).
  - No confirmation or warning text exists in `app/src/i18n/en/account.ts` (searched for "another account", "merge", "upload").
- **Why it matters:** on a shared or handed-over phone, one person's training and bodyweight data (personal, potentially health-related) is copied into another person's server account without a prompt. The two accounts' datasets are merged permanently. Severity: Medium (raised for regulated personal data, lowered because local device access is needed).
- **Recommendation:** when `lastAccountId` is set and differs from the new account, ask whether to merge local data, keep it separately, or clear it before sign-in. Default to not uploading. Add a misuse-case test for this flow.
- **Trade-offs:** an extra prompt in the first sign-in flow (a small usability cost). Users who intentionally move offline data to a new account need a clear "Upload" choice.

### [MEDIUM] SEC-A07.1: Automated-attack resistance: per-IP-only throttling, failed logins and authorisation failures not logged, no alerting (also SEC-A01.7, SEC-A09.1, SEC-A09.3, SEC-A09.4)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07 (CWE-307), A01, A09 (CWE-778)
- **Evidence:**
  - `backend/src/routes/auth.ts:61-72`: `/login` throws `invalidCredentials()` with no logger call on failure or success
  - `backend/src/lib/rateLimit.ts:22`: `const key = \`${opts.name}:${req.ip ?? 'unknown'}\`` keys only by IP and endpoint, in memory, with no per-account counter
  - `backend/src/auth/middleware.ts:17-27`: `requireAuth` rejects without logging. Only the generic access log (`app.ts:79-84`) records status 401.
  - Rate limiting is applied only in `routes/auth.ts` (`limit(...)`); grep `rateLimit(` across `backend/src` finds no use in `sync/routes.ts` or `routes/me.ts`.
  - Logs go to stdout only, and there is no audit table (`backend/src/lib/logger.ts`). Alert rules exist only as prose in `docs/OPERATIONS.md` §6.
- **Why it matters:** password spraying across many IPs (20 attempts per 15 min per IP) cannot be detected or alerted on. Account takeover attempts leave no security trail for forensics.
- **Recommendation:** log authentication success and failure and authorisation failures with userId or a hashed email, IP and request id. Add per-account progressive delay. Ship logs to a tamper-evident store, and put alert rules in code or configuration (for example log-based alert definitions).
- **Trade-offs:** per-account lockout can be abused for denial of service against a victim, so prefer progressive delay over hard lockout. More logging raises GDPR log-retention duties.

### [MEDIUM] SEC-A07.4: No enumeration: registration reveals whether an email is registered
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07
- **Evidence:**
  - `backend/src/routes/auth.ts:45`
    ```ts
    if (d.users.findByEmail(email)) throw new HttpError(409, 'email_taken', 'An account with this email already exists');
    ```
  - By contrast, `/login` and `/password/forgot` are generic and timing-equalised (`auth.ts:66-69`, `auth.ts:106-107`).
- **Why it matters:** anyone can confirm whether a given email uses the app, which reveals a fitness or health-related app usage fact. Rate limiting (20 per 15 min per IP) slows this down but does not prevent it. Internet-exposed.
- **Recommendation:** return the same response for new and existing emails (for example 202 "check your email") and finish registration through email verification. Notify the existing owner by email instead.
- **Trade-offs:** an email-verification step adds friction to sign-up and needs the production mailer (see PQ-FS.1).

### [MEDIUM] SEC-A10.6: Resource limits: no rate limit or quota on sync, export and account endpoints (also SEC-X01, PQ-PE.3)
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 A10, X01; ISO/IEC 25010 Performance efficiency › Capacity
- **Evidence:**
  - `backend/src/sync/routes.ts:36-48`: `sync.use(auth)` then `sync.post('/', ...)` with no limiter
  - `core/src/sync.ts:23-31`: per-request limits exist (500 changes, 256 KiB per record, pull page 1000), but there is no total per-user record or storage quota
  - `backend/src/sync/routes.ts:80-87`: `/me/export` decrypts all of a user's records into memory on each call
  - `backend/src/routes/me.ts:42-47`: `DELETE /me` runs a scrypt verify without a rate limit
  - Positive: JSON body limit of 1 MB (`config.ts:139`), client timeout of 20 s (`app/src/api/client.ts:131-136`), pagination.
- **Why it matters:** one authenticated account can grow the single SQLite database without bound, or force repeated full decrypts and scrypt hashes. On a single-instance backend (OPERATIONS.md §7) this affects every user.
- **Recommendation:** add per-user rate limits on `/sync`, `/me/export` and `DELETE /me`. Set and document a per-user storage quota, and capacity limits.
- **Trade-offs:** quotas must be generous enough for many years of data (NFR-10), or long-time users would hit them.

### [LOW] ACC-1.4.4: Resize Text: segmented controls truncate labels and chart axis labels do not scale
- **Status:** Warning     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 1.4.4 (AA); requirement NFR-6; also affects PQ-IC.3 and PQ-IC.6
- **Evidence:**
  - `app/src/components/SegmentedControl.tsx:58` `numberOfLines={1}` within `styles.row` `{ flexDirection: 'row', ... overflow: 'hidden' }` and `segment: { flex: 1 }`. Range selectors with several options (week, month, 6 months, year, all) will truncate at 200 % text.
  - README "Known limitations": "SVG axis labels don't scale with the OS font size (the table view does)".
- **Why it matters:** low-vision users who use large OS text may lose the labels of range and unit controls.
- **Recommendation:** let segment labels wrap, or switch to a scrollable or stacked layout above a font-scale threshold (`useWindowDimensions().fontScale`). Scale SVG label font size by `fontScale`.
- **Trade-offs:** wrapped controls take more vertical space on small screens.

### [LOW] ACC-2.2.1: Timing Adjustable: Undo for deletions is offered only for 5 seconds
- **Status:** Warning     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 2.2.1 (A); requirement NFR-5; also affects PQ-IC.3
- **Evidence:**
  - `app/src/components/Toast.tsx:82` `timer.current = setTimeout(hide, opts.durationMs ?? 5000);`
  - Deletions protected only by this undo toast, with no confirmation: templates (`screens/templates/TemplatesScreen.tsx:76`), bodyweight entries (`screens/bodyweight/BodyweightScreen.tsx:117`), sets and exercises in an active workout (`screens/workout/ActiveWorkoutScreen.tsx:88,122`).
- **Why it matters:** screen-reader and switch users may not reach the Undo button in 5 s, so for them the NFR-5 safeguard is lost.
- **Recommendation:** pause the timeout while the toast has accessibility focus, or lengthen it when `AccessibilityInfo.isScreenReaderEnabled()`. Alternatively, keep a "recently deleted" list.
- **Trade-offs:** longer toasts can cover content near the bottom of the screen (see ACC-2.4.11).

### [LOW] PQ-CO.2: Interoperability: the REST API has no machine-readable contract
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Compatibility › Interoperability
- **Evidence:** searches for `openapi`, `swagger` and `*.yaml` under `backend/` found no API specification. Positives: versioned prefix `/api/v1` (`backend/src/app.ts:126`); shared validation in `core/src/sync.ts:293-315`.
- **Why it matters:** OPERATIONS.md §8.7 requires backward compatibility with installed app versions, but nothing machine-checks it.
- **Recommendation:** publish an OpenAPI document for `/api/v1` and add contract tests against it.
- **Trade-offs:** the spec must be maintained alongside the code.

### [LOW] PQ-FL.2: Scalability: in-memory rate limiter and single-file SQLite limit the backend to one instance
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Flexibility › Scalability; requirement NFR-34
- **Evidence:** `backend/src/lib/rateLimit.ts` (in-memory `Map`); `backend/src/db/database.ts:12-22` (`DatabaseSync` file). Both are documented in README "Known limitations" and OPERATIONS.md §7.
- **Why it matters:** NFR-34 asks that the backend scale with users. The documented migration path (Postgres, Redis) is not implemented.
- **Recommendation:** move the limiter to a shared store, and abstract repositories for Postgres before load requires it.
- **Trade-offs:** more infrastructure to run and secure.

### [LOW] PQ-IC.7: User assistance: no in-app help mechanism
- **Status:** Warning     **Confidence:** Likely
- **Source:** ISO/IEC 25010 Interaction capability › User assistance
- **Evidence:** the routes in `app/src/app/` are tabs, exercises, template, workout, exercise, bodyweight, account and privacy. There is no help or support route. Searching i18n catalogs for "help"/"support" found only hints.
- **Why it matters:** beginners (requirements §2.2) have nowhere in the app to get guidance beyond empty-state texts.
- **Recommendation:** add a short help or FAQ screen with a support contact, in the same place on every screen (also supports WCAG 3.2.6).
- **Trade-offs:** none identified.

### [LOW] PQ-MA.4: Modifiability: no linter or formatter is configured or run in CI
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Maintainability › Modifiability
- **Evidence:** no `eslint`, `prettier` or `biome` config files in `core/`, `backend/` or `app/`, and none in any `package.json`. `.github/workflows/ci.yml` runs only typecheck, test, build and audit. Mitigations: `strict` and `noUncheckedIndexedAccess` are on in all three `tsconfig.json`.
- **Why it matters:** style and common-bug rules (for example floating promises, React hook rules) are not enforced.
- **Recommendation:** add ESLint (typescript-eslint, react-hooks, react-native-a11y rules) and a formatter, and gate them in CI.
- **Trade-offs:** initial cleanup effort.

### [LOW] PQ-PE.2: Resource utilisation: the whole local dataset is loaded into memory from AsyncStorage
- **Status:** Warning     **Confidence:** Likely
- **Source:** ISO/IEC 25010 Performance efficiency › Resource utilisation; requirement NFR-10
- **Evidence:** `app/src/store/persistence.ts:38-39` (`getAllKeys()` then `multiGet(keys)` of everything). README "Known limitations": the Android AsyncStorage default limit is about 6 MB.
- **Why it matters:** with several years of history, startup time and memory grow linearly, and Android storage may hit the limit.
- **Recommendation:** implement the prepared SQLite `StorageAdapter`, with lazy or paged loading of old sessions.
- **Trade-offs:** more complex queries and migrations on the device.

### [LOW] PQ-RE.1: Faultlessness: the CI workflow is not active in the current repository (also SEC-A03.5)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Reliability › Faultlessness; OWASP A03
- **Evidence:** the workflow is at `src/.github/workflows/ci.yml`. The comment on lines 3-5 says "In a real repository this file would sit at `<repo-root>/.github/workflows/`". The git root is `/workspaces/vibecoding`, so GitHub will not run it. Actions are pinned by tag (`actions/checkout@v4`, lines 32, 51, 79), not by SHA. The app audit is non-blocking (line 100 `npm audit --omit=dev || true`).
- **Why it matters:** tests and audits currently gate nothing. Tag-pinned actions can change underneath the pipeline.
- **Recommendation:** move the workflow to the repository root, enable branch protection with required checks and reviews, and pin actions by commit SHA.
- **Trade-offs:** SHA pinning needs an update bot to stay current.

### [LOW] QIU-01: Context of use described: user characteristics such as abilities and age are not described
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25022 §6.2, D.3.1; ISO/IEC 25002 §7.2
- **Evidence:** requirements §2.2 lists three user types by experience only. §2.3 gives the environment. Neither the requirements nor `src/README.md` describe physical, sensory or age characteristics, or supported OS versions and device sizes beyond "latest".
- **Why it matters:** accessibility and one-handed-use priorities (NFR-2, NFR-6) cannot be traced to specific user needs.
- **Recommendation:** add a short context-of-use section: user characteristics, supported OS versions, devices and screen sizes, and gym lighting conditions.
- **Trade-offs:** none identified.

### [LOW] QIU-02: Effectiveness measurable: key tasks are defined but no task-completion or efficiency measurement exists (also QIU-03)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25022 §8.2 (Ef-1-G), §8.3 (Ey-1-G)
- **Evidence:** tasks are defined in requirements §7 (acceptance criteria 2 and 5) and NFR-1/NFR-3. README "Known limitations": "No usability study with real gym-goers was done (acceptance criterion 5)". There is no telemetry; analytics are deliberately absent (PRIVACY.md §2).
- **Why it matters:** acceptance criterion 5 cannot be shown to be met, and NFR-1 ("a few taps") is unmeasured.
- **Recommendation:** run a small moderated usability test before release and record task completion, errors and time per task. Store the results in the repository.
- **Trade-offs:** any in-app telemetry would need consent under NFR-26, so prefer moderated tests.

### [LOW] QIU-08: Context completeness: the declared iOS and Android contexts are untested on devices
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25022 §8.6.2 (CCm-1-G)
- **Evidence:** README "Known limitations": "No device runs in the dev container… Native behaviour (AsyncStorage on a device, background flush, share sheet, secure store) is untested on hardware". CI tests only Jest and the web export (`ci.yml` app job).
- **Why it matters:** NFR-13 (no data loss on crash) and NFR-29 depend on native behaviour that has not been run.
- **Recommendation:** add device or emulator E2E runs (for example Maestro or Detox on EAS builds) for iOS and Android.
- **Trade-offs:** CI cost and time.

### [LOW] QM-01: Quality requirements defined: NFRs are mostly qualitative, without measures, priorities or a quality-tracking loop (also QM-04, QM-06, QM-07)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25002 §7.1, §7.4, §8.2.2, §8.2.5, §8.2.6
- **Evidence:** requirements NFR-8 ("within a few seconds"), NFR-9 ("feel instant"), NFR-16 ("high availability"). The only numeric targets are in OPERATIONS.md §5-6 and one test (`core/test/stats.test.ts`, 200 ms). The NFRs have no characteristic prioritisation (only FRs carry MoSCoW). There are no metric definitions, dashboards or defect tracking in the repository.
- **Why it matters:** without stated targets, conformance cannot be judged (ISO/IEC 25022 §6.3), and trade-offs cannot be decided consistently.
- **Recommendation:** quantify the key NFRs (for example cold start under 3 s on a named device class, set logging in ≤3 taps, RPO/RTO), rank the characteristics for this context of use, and track the measures per release.
- **Trade-offs:** none identified.

### [LOW] SEC-A01.1: Deny by default: authentication is applied per router, with no global default-deny
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A01
- **Evidence:** `backend/src/routes/me.ts:20` `r.use(requireAuth(d.sessions))`; `backend/src/sync/routes.ts:37` `sync.use(auth)`; `routes/auth.ts:74,79,136` use per-route `auth`. `backend/src/app.ts:113-124` mounts `api` with no global guard and a public allow-list. All current non-public routes are protected.
- **Why it matters:** a future route module added through `RouteModule` (`app.ts:31`) is public unless its author remembers to add the guard.
- **Recommendation:** apply `requireAuth` globally on `/api/v1` with an explicit allow-list (`/health`, `/auth/register|login|password/*|social`).
- **Trade-offs:** none identified.

### [LOW] SEC-A02.1: Repeatable hardening: no deployment definition (IaC, container or proxy config) in the repository
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A02
- **Evidence:** searches for `Dockerfile`, `docker-compose*`, `*.tf`, `Caddyfile` and `nginx.conf` under `src/` found none. TLS, proxy, volume encryption and secret handling exist only as prose in `docs/OPERATIONS.md` §1-3. Positive: environment-specific validation in `backend/src/config.ts:249-322`.
- **Why it matters:** TLS settings, encrypted volumes and network segmentation (A02.8) cannot be reproduced or verified.
- **Recommendation:** add a container image and IaC for the backend, proxy and storage, with configuration scanning in CI.
- **Trade-offs:** more artefacts to maintain.

### [LOW] SEC-A03.1: Inventory / SBOM: lockfiles only; no SBOM, no automated dependency updates, app audit not enforced (also SEC-A03.2, SEC-A03.6)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A03
- **Evidence:** `core/`, `backend/` and `app/package-lock.json` exist. Searches for `dependabot`, `renovate`, `cyclonedx` and `sbom` under `src/` found nothing. `docs/OPERATIONS.md` §9 records 67 app advisories (61 high) in Expo/Metro build tooling, accepted with a rationale. `ci.yml:100` `|| true`.
- **Why it matters:** new CVEs in runtime dependencies are only found when someone runs an audit by hand.
- **Recommendation:** enable Dependabot or Renovate, generate a CycloneDX SBOM in CI, and fail the app job on high advisories in runtime (non-build) dependencies.
- **Trade-offs:** more update PRs to review. Expo SDK upgrades can be breaking.

### [LOW] SEC-A05.6: Injection testing in CI: no SAST, DAST or fuzzing (also QM-03)
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A05; ISO/IEC 25002 §8.2.4
- **Evidence:** `src/.github/workflows/ci.yml` runs only typecheck, unit/integration tests, build and `npm audit`. Searching for `codeql`, `semgrep`, `zap` and `fuzz` found nothing. OPERATIONS.md §9: "A penetration test or external review before the first public release (not done)".
- **Why it matters:** quality evaluation relies on functional tests alone. There is no static or dynamic security analysis and no load testing.
- **Recommendation:** add CodeQL or Semgrep, an OWASP ZAP baseline scan of a test backend, and property-based fuzzing of `validatePushPayload`.
- **Trade-offs:** longer CI runs and false-positive triage.

### [LOW] SEC-A06.1: Threat modelling: no documented threat model
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A06
- **Evidence:** no threat-model document under `src/`. The security material is a release checklist (OPERATIONS.md §9, MASVS items) plus design notes in README "Key technical decisions".
- **Why it matters:** flows such as account switching on a shared device (see SEC-A06.3) and social account linking were not analysed systematically.
- **Recommendation:** write a short STRIDE-style model for auth, sync, export and deletion, and the device-sharing scenarios.
- **Trade-offs:** none identified.

### [LOW] SEC-A07.2: MFA: self-built authentication without MFA or breached-password screening (also SEC-A07.3, SEC-A07.8)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07 (CWE-308, CWE-521); requirement NFR-19 ("a proven authentication solution is used")
- **Evidence:**
  - `backend/src/lib/validation.ts:3,20-27`: the only policy is a length of 8 to 256 characters, with no check against common or breached passwords
  - searches for `totp`, `webauthn` and `mfa` in `backend/src` found nothing
  - custom auth stack: `backend/src/auth/password.ts`, `sessions.ts`, `tokens.ts` (built on sound primitives: scrypt, 32-byte random tokens, hashed storage)
- **Why it matters:** "password1" passes the policy. A custom implementation needs deeper review than a proven provider would.
- **Recommendation:** check new passwords against a top-10k list and a k-anonymity breach API. Offer optional TOTP or passkeys. Or document why the custom stack meets NFR-19.
- **Trade-offs:** breach-API calls add an external dependency and privacy considerations. MFA adds friction.

### [LOW] SEC-A10.1: Handle errors at source: storage and session errors are swallowed in the account service
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A10 (CWE-755)
- **Evidence:** `app/src/account/accountService.ts:130,141,149,173,180,205`, for example
  ```ts
  await this.opts.sessionStorage.saveLastAccountId(res.user.id).catch(() => undefined);
  ```
- **Why it matters:** if `saveLastAccountId` fails silently, the next sign-in treats the device as new and re-uploads all local data (this interacts with SEC-A06.3). Failed session clears leave tokens in storage with no record.
- **Recommendation:** at least report these failures to the store's `saveError` or notice channel, and treat failure to clear the session as an error.
- **Trade-offs:** more error UI states.

### [LOW] SEC-X03: Trust in AI-generated code: no policy on AI use and no visible review gate
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 X03
- **Evidence:** README refers to agent-run tasks ("T-013", "T-014 note"), and `app/AGENTS.md` exists. There is no CONTRIBUTING or AI-use policy, no CODEOWNERS file, and no SAST in CI (see SEC-A05.6).
- **Why it matters:** a long-lived codebase that handles personal data was produced with no evidence of human review.
- **Recommendation:** adopt an AI-use policy, require human review on protected branches, and add SAST.
- **Trade-offs:** slower merges.

### [INFO] PQ-MA.5: Testability and test results (positive)
- **Status:** Pass (informational)     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Maintainability › Testability
- **Evidence:** clock and id are injected (`backend/src/app.ts:21-22`, `core/src/ids.ts`). Test runs were made in a temporary copy on 2026-11-25: core 13 files / 145 tests passed, backend 6 / 58 passed, app 19 suites / 160 tests passed. `tsc --noEmit` passed in all three packages.
- **Why it matters:** this supports NFR-32 and the requirement-to-test traceability in README.
- **Recommendation:** keep the practice. Add device-level tests (QIU-08).
- **Trade-offs:** none identified.

### [INFO] SEC-A04.4: Cryptography and secret handling done well (positive)
- **Status:** Pass (informational)     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A04, A02.7
- **Evidence:** `backend/src/lib/dataCipher.ts` (AES-256-GCM, random 96-bit IV, AAD bound to user and record, key ids, rotation); `backend/src/auth/password.ts` (scrypt, N=2^15, timing-safe compare, dummy verify); `backend/src/config.ts:262-263` (production refuses to start without `DATA_ENCRYPTION_KEY`); `.env` is git-ignored. `Math.random` in `core/src/ids.ts:7` is only a fallback for record IDs and is not used for anything security-relevant.
- **Recommendation:** add a CLI for `reencryptAll` (an open item in OPERATIONS.md §3).
- **Trade-offs:** none identified.

## 5. Full checklist
| ID | Name | Status | Severity | Evidence (file:line) or reason |
|---|---|---|---|---|
| SEC-A01.1 | Deny by default | Warning | Low | per-router guards `routes/me.ts:20`, `sync/routes.ts:37`; no global deny |
| SEC-A01.2 | Central access control | Pass | – | single `requireAuth` in `backend/src/auth/middleware.ts:17-28` used by all protected routers |
| SEC-A01.3 | Record ownership / IDOR | Pass | – | all queries filtered by `user_id` (`sync/repository.ts:204,213,225,288`); cross-user tests `backend/test/sync.test.ts:197`, `me.test.ts:26` |
| SEC-A01.4 | Token tampering | Pass | – | opaque random tokens, hashed (`auth/tokens.ts`), revocation and idle/absolute expiry (`auth/sessions.ts:113-127`) |
| SEC-A01.5 | CORS minimised | Pass | – | prod `*` refused, default `[]` (`config.ts:282-291`); no credentials or cookies |
| SEC-A01.6 | No exposed listings | Pass | – | backend serves no static files; no `.bak`/`.git` in `app/dist-web` |
| SEC-A01.7 | Rate limits & failure logging | Warning | Medium | see SEC-A07.1 finding |
| SEC-A01.8 | SSRF & CSRF | Pass | – | JWKS URLs fixed (`auth/social.ts:25-31`); bearer header auth, no cookies |
| SEC-A01.9 | Access-control tests | Pass | – | `backend/test/auth.test.ts:80`, `sync.test.ts:77`, `me.test.ts:26` |
| SEC-A02.1 | Repeatable hardening | Warning | Low | no IaC or container; prose only in OPERATIONS.md |
| SEC-A02.2 | Minimal platform | Pass | – | test tooling in devDependencies only; fake verifier refused in prod (`app.ts:58-60`) |
| SEC-A02.3 | No default accounts | Pass | – | no seeds; users created only through register or social |
| SEC-A02.4 | Central error handling | Pass | – | `lib/errors.ts` generic 500 `'Internal server error'` |
| SEC-A02.5 | Secure framework settings | Pass | – | no XML parsing; `x-powered-by` disabled (`app.ts:69`); FK pragma |
| SEC-A02.6 | Security headers & cookies | Pass | – | helmet with HSTS in prod (`app.ts:98-102`); `no-store`; no cookies |
| SEC-A02.7 | No static secrets | Pass | – | prod key required (`config.ts:262-263`); dev key derived from a public non-secret string; `.env` ignored |
| SEC-A02.8 | Segmentation & config verification | Not verifiable | – | no deployment infrastructure in repo |
| SEC-A03.1 | Inventory / SBOM | Warning | Low | lockfiles, no SBOM |
| SEC-A03.2 | Vulnerability monitoring | Warning | Low | backend audit gated, app `|| true`, no Dependabot (see SEC-A03.1 finding) |
| SEC-A03.3 | Unused & unmaintained components | Pass | – | app dependencies all imported or required as peers (checked by grep); minimal backend dependencies |
| SEC-A03.4 | Trusted sources | Pass | – | npm registry via lockfiles; no `curl | sh`, no CDN scripts |
| SEC-A03.5 | CI/CD hardening | Warning | Low | see PQ-RE.1 finding (inactive workflow, tag pins); `permissions: contents: read` is good |
| SEC-A03.6 | Update cadence | Warning | Low | no automated updates (see SEC-A03.1 finding) |
| SEC-A04.1 | Data classification | Pass | – | `PRIVACY.md` §3 data categories; bodyweight flagged as personal |
| SEC-A04.2 | Transport encryption | Pass | – | prod HTTPS-only plus HSTS (`app.ts:91-102`); app refuses http in release (`app/src/api/config.ts:25-29`) |
| SEC-A04.3 | Certificate validation | Pass | – | grep for `rejectUnauthorized`/`NODE_TLS_REJECT` found nothing |
| SEC-A04.4 | Algorithms & modes | Pass | Info | AES-256-GCM, SHA-256 on high-entropy tokens, RS256/ES256 JWT |
| SEC-A04.5 | Key management | Pass | – | env/secret store, key ids and rotation (`config.ts:258-280`) |
| SEC-A04.6 | Randomness | Pass | – | `randomBytes(32)` tokens (`auth/tokens.ts`), `randomUUID` ids |
| SEC-A04.7 | Password storage | Pass | – | scrypt N=2^15 r=8 (`config.ts:46`, `auth/password.ts`) |
| SEC-A04.8 | At-rest encryption & caching | Warning | Medium | see finding |
| SEC-A04.9 | Post-quantum readiness | N/A | – | low-risk consumer system |
| SEC-A05.1 | Parameterisation | Pass | – | prepared statements throughout `backend/src` |
| SEC-A05.2 | OS command injection | Pass | – | `child_process` only in test helper `app/src/e2e/backend.ts:30` |
| SEC-A05.3 | XSS | Pass | – | React Native and react-native-web; grep for `dangerouslySetInnerHTML`/`innerHTML` found nothing |
| SEC-A05.4 | Server-side validation | Pass | – | `validatePushPayload` (`core/src/sync.ts:293-315`), `validateSettingsPatch` (`users.ts`) |
| SEC-A05.5 | Residual dynamic queries | Pass | – | only constant fragment in `repository.ts:275`; no user-controlled identifiers |
| SEC-A05.6 | Injection testing in CI | Fail | Low | see finding |
| SEC-A06.1 | Threat modelling | Warning | Low | see finding |
| SEC-A06.2 | Security requirements | Pass | – | requirements §4.4 NFR-17…23, traced in README table |
| SEC-A06.3 | Business-logic & state controls | Fail | Medium | see finding (`accountService.ts:130-136`) |
| SEC-A06.4 | Tenant separation | Pass | – | composite PK `(user_id, …)` (`migrations.ts`), AAD per user |
| SEC-A06.5 | Misuse-case tests | Pass | – | tamper and swap tests (`backend/test/sync.test.ts:255`), enumeration test (`password-reset.test.ts:13`) |
| SEC-A06.6 | Appropriate mechanisms | Pass | – | token-based reset, no security questions, no uploads |
| SEC-A06.7 | Secure SDLC | Not verifiable | – | needs process evidence; shared core validation acts as a paved road |
| SEC-A07.1 | Automated-attack resistance | Warning | Medium | see finding |
| SEC-A07.2 | MFA | Warning | Low | see SEC-A07.2 finding |
| SEC-A07.3 | Password policy | Warning | Low | length-only policy (see SEC-A07.2 finding) |
| SEC-A07.4 | No enumeration | Fail | Medium | `routes/auth.ts:45` |
| SEC-A07.5 | Session management | Pass | – | new token per login, header not URL, SecureStore (`sessionStorage.ts:114-124`), timeouts |
| SEC-A07.6 | Credential recovery | Pass | – | single-use hashed token, all sessions revoked (`auth.ts:110-134`); change needs current password (`auth.ts:142-146`) |
| SEC-A07.7 | Token audience & scope | Pass | – | `jwtVerify` with issuer, audience, algorithms (`auth/social.ts:56-60`) |
| SEC-A07.8 | Proven identity system | Warning | Low | custom auth (see SEC-A07.2 finding) |
| SEC-A08.1 | Verified dependencies | Pass | – | lockfiles with integrity hashes; no remote scripts |
| SEC-A08.2 | Pipeline integrity | Not verifiable | – | branch protection and reviews not visible in repo |
| SEC-A08.3 | Auto-update integrity | N/A | – | no updater (`expo-updates` not installed) |
| SEC-A08.4 | Safe deserialisation | Pass | – | JSON only; settings keys allow-listed (`users.ts:251-279`); sync data shape-validated |
| SEC-A09.1 | Auditable events logged | Warning | Low | see SEC-A07.1 finding |
| SEC-A09.2 | Log safety | Pass | – | redaction `lib/logger.ts:15`; test `backend/test/platform.test.ts:31` |
| SEC-A09.3 | Parseable format & integrity | Warning | Low | JSON lines, stdout only, no audit trail (see SEC-A07.1 finding) |
| SEC-A09.4 | Monitoring & alerting | Warning | Low | alert rules only in OPERATIONS.md §6 (see SEC-A07.1 finding) |
| SEC-A10.1 | Handle errors at source | Warning | Low | see finding |
| SEC-A10.2 | Global exception handler | Pass | – | `errorHandler` (`lib/errors.ts`); `uncaughtException` handler (`server.ts`) |
| SEC-A10.3 | Fail closed | Pass | – | `requireAuth` rejects on any doubt; `transaction()` rollback (`db/database.ts:40-50`) |
| SEC-A10.4 | No sensitive error details | Pass | – | generic 500 body; body-parser errors mapped (`lib/errors.ts`) |
| SEC-A10.5 | Missing params, nulls | Pass | – | `strict` + `noUncheckedIndexedAccess`; `requireObject`/`requireString` |
| SEC-A10.6 | Resource limits | Warning | Medium | see finding |
| SEC-X01 | Application resilience | Warning | Medium | see SEC-A10.6 finding; positives: timeouts, retries, pagination |
| SEC-X02 | Memory management | N/A | – | memory-safe TypeScript stack |
| SEC-X03 | Trust in AI-generated code | Warning | Low | see finding |
| ACC-1.1.1 | Non-text Content | Pass | – | `IconButton` requires `accessibilityLabel` (`components/IconButton.tsx:8`); charts have text summary and table (`components/charts/ChartFrame.tsx`) |
| ACC-1.2.1 | Audio-only & Video-only | N/A | – | no media |
| ACC-1.2.2 | Captions (Prerecorded) | N/A | – | no media |
| ACC-1.2.3 | Audio Description or Media Alt. | N/A | – | no media |
| ACC-1.2.4 | Captions (Live) | N/A | – | no media |
| ACC-1.2.5 | Audio Description | N/A | – | no media |
| ACC-1.3.1 | Info and Relationships | Pass | – | header role (`AppText.tsx:24`), labelled inputs (`TextField.tsx:159`), radiogroup (`SegmentedControl.tsx:31`) |
| ACC-1.3.2 | Meaningful Sequence | Not verifiable | – | needs screen-reader traversal |
| ACC-1.3.3 | Sensory Characteristics | Not verifiable | – | full string review and rendering needed |
| ACC-1.3.4 | Orientation | Pass | – | `app.json` `"orientation": "default"` |
| ACC-1.3.5 | Identify Input Purpose | Pass | – | `autoComplete` email/current-password/new-password (`AccountScreen.tsx:206-230`) |
| ACC-1.4.1 | Use of Color | Pass | – | error text plus thicker border (`TextField.tsx:170-183`); chart dash and marker per series |
| ACC-1.4.2 | Audio Control | N/A | – | no audio |
| ACC-1.4.3 | Contrast (Minimum) | Pass | – | `theme/tokens.ts`; test `theme/__tests__/contrast.test.ts:26` ≥4.5:1 |
| ACC-1.4.4 | Resize Text | Warning | Low | see finding |
| ACC-1.4.5 | Images of Text | Pass | – | only icon assets; all text rendered |
| ACC-1.4.10 | Reflow | Not verifiable | – | needs rendering at narrow widths |
| ACC-1.4.11 | Non-text Contrast | Pass | – | border ≥3:1 tested (`contrast.test.ts:29-32`) |
| ACC-1.4.12 | Text Spacing | Not verifiable | – | native text spacing not user-overridable; web preview needs rendering |
| ACC-1.4.13 | Content on Hover or Focus | N/A | – | no hover or tooltip content |
| ACC-2.1.1 | Keyboard | Not verifiable | – | needs external keyboard or switch-access testing |
| ACC-2.1.2 | No Keyboard Trap | Not verifiable | – | needs runtime testing |
| ACC-2.1.4 | Character Key Shortcuts | N/A | – | no key handlers |
| ACC-2.2.1 | Timing Adjustable | Warning | Low | see finding |
| ACC-2.2.2 | Pause, Stop, Hide | Pass | – | rest timer has skip (`RestTimerBanner.tsx:33`); elapsed clock is essential workout info |
| ACC-2.3.1 | Three Flashes | N/A | – | no flashing animations |
| ACC-2.4.1 | Bypass Blocks | N/A | – | native tab and stack navigation, no repeated blocks |
| ACC-2.4.2 | Page Titled | Pass | – | stack titles `app/src/app/_layout.tsx`; web `<title>Workout Log</title>` |
| ACC-2.4.3 | Focus Order | Not verifiable | – | runtime |
| ACC-2.4.4 | Link Purpose | Not verifiable | – | runtime |
| ACC-2.4.5 | Multiple Ways | N/A | – | not a set of web pages |
| ACC-2.4.6 | Headings and Labels | Pass | – | i18n headings and labels; empty-string test (`i18n/__tests__`) |
| ACC-2.4.7 | Focus Visible | Not verifiable | – | OS-rendered focus; needs device |
| ACC-2.4.11 | Focus Not Obscured | Not verifiable | – | toast overlay (`Toast.tsx:100`) needs runtime check |
| ACC-2.5.1 | Pointer Gestures | Pass | – | grep for gesture/PanResponder found nothing; reorder by buttons (`ExerciseCard.tsx:51-59`) |
| ACC-2.5.2 | Pointer Cancellation | Pass | – | only `onPress` (release); no `onPressIn` found |
| ACC-2.5.3 | Label in Name | Pass | – | `TextField` label = accessibilityLabel (`TextField.tsx:159`) |
| ACC-2.5.4 | Motion Actuation | N/A | – | no motion handlers |
| ACC-2.5.7 | Dragging Movements | Pass | – | move up and down buttons (`TemplateEditorScreen.tsx:253-261`) |
| ACC-2.5.8 | Target Size (Minimum) | Pass | – | `MIN_TOUCH = 48` (`theme/tokens.ts:71`), `IconButton` 48×48 |
| ACC-3.1.1 | Language of Page | Pass | – | `dist-web/index.html` `<html lang="en">`; native uses device locale |
| ACC-3.1.2 | Language of Parts | N/A | – | English only |
| ACC-3.2.1 | On Focus | Pass | – | no `onFocus` handlers (grep) |
| ACC-3.2.2 | On Input | Not verifiable | – | runtime |
| ACC-3.2.3 | Consistent Navigation | Pass | – | shared tab layout `app/src/app/(tabs)/_layout.tsx` |
| ACC-3.2.4 | Consistent Identification | Not verifiable | – | needs full UI review |
| ACC-3.2.6 | Consistent Help | N/A | – | no help mechanism exists (see PQ-IC.7) |
| ACC-3.3.1 | Error Identification | Pass | – | error text with live region (`TextField.tsx:177-180`) |
| ACC-3.3.2 | Labels or Instructions | Pass | – | `label` is required on `TextField` and `NumberField` |
| ACC-3.3.3 | Error Suggestion | Pass | – | i18n `errors.*` messages, for example password length (`validation.ts:22`) |
| ACC-3.3.4 | Error Prevention | Pass | – | account deletion needs password or "DELETE" (`routes/me.ts:35-42`); confirm dialogs (`confirm.ts`) |
| ACC-3.3.7 | Redundant Entry | Pass | – | previous sets pre-filled (`core/src/history.ts`, `useWorkoutInsights.ts`) |
| ACC-3.3.8 | Accessible Authentication | Pass | – | autocomplete for password managers; no paste blocking (grep for `onPaste`/`contextMenuHidden` found nothing) |
| ACC-4.1.2 | Name, Role, Value | Pass | – | checkbox and state (`SetRow.tsx:108-110`), expanded (`ExerciseSelector.tsx:35`), radio (`SegmentedControl.tsx:42-44`) |
| ACC-4.1.3 | Status Messages | Pass | – | `accessibilityLiveRegion="polite"` and `announceForAccessibility` (`Toast.tsx:81,102`) |
| PQ-FS.1 | Functional completeness | Fail | Medium | see finding |
| PQ-FS.2 | Functional correctness | Pass | – | 145 core tests (1RM, stats, prediction, sync) passed |
| PQ-FS.3 | Functional appropriateness | Not verifiable | – | needs users |
| PQ-PE.1 | Time behaviour | Pass | – | perf test `core/test/stats.test.ts` (12.5k sets <200 ms); pagination |
| PQ-PE.2 | Resource utilisation | Warning | Low | see finding |
| PQ-PE.3 | Capacity | Warning | Medium | see SEC-A10.6 finding |
| PQ-CO.1 | Co-existence | Pass | – | port and DB path from env (`config.ts:300-301`) |
| PQ-CO.2 | Interoperability | Warning | Low | see finding |
| PQ-IC.1 | Appropriateness recognisability | Pass | – | `src/README.md` intro states purpose and capabilities |
| PQ-IC.2 | Learnability | Pass | – | empty-state guidance (`components/EmptyState.tsx`), account intro text (`i18n/en/account.ts:6`) |
| PQ-IC.3 | Operability | Warning | Low | follows ACC-1.4.4 and ACC-2.2.1 findings; steppers and copy-last-set are positive |
| PQ-IC.4 | User error protection | Pass | – | confirm dialogs and undo (`confirm.ts`, `Toast.tsx`) |
| PQ-IC.5 | User engagement | Not verifiable | – | needs users |
| PQ-IC.6 | Inclusivity | Warning | Low | follows Category B Warnings; i18n structure present (`app/src/i18n`) |
| PQ-IC.7 | User assistance | Warning | Low | see finding |
| PQ-IC.8 | Self-descriptiveness | Pass | – | error codes mapped to messages (`i18n/index.ts`, test `errorMessage`) |
| PQ-RE.1 | Faultlessness | Warning | Low | see finding |
| PQ-RE.2 | Availability | Not verifiable | – | health endpoint exists (`app.ts:118-121`); HA needs ops data |
| PQ-RE.3 | Fault tolerance | Pass | – | client timeout and abort (`api/client.ts:131-147`), offline retry (`sync/autoSync.ts`), write retry (`store/persistence.ts:147-151`) |
| PQ-RE.4 | Recoverability | Pass | – | `scripts/backup-db.sh`, `restore-db.sh`; transactional push (`sync/repository.ts:238-268`) |
| PQ-SEC.1 | Confidentiality | Warning | Medium | roll-up: SEC-A01.1, A01.7, A04.8 |
| PQ-SEC.2 | Integrity | Fail | Low | roll-up: SEC-A05.6 Fail (process); A01.3, A08, A10.3 Pass |
| PQ-SEC.3 | Non-repudiation | Warning | Low | roll-up: SEC-A09.1, A09.3 |
| PQ-SEC.4 | Accountability | Warning | Low | roll-up: SEC-A09.1 |
| PQ-SEC.5 | Authenticity | Fail | Medium | roll-up: SEC-A07.4 Fail; A07.1/.2/.3/.8 Warnings |
| PQ-SEC.6 | Resistance | Warning | Medium | roll-up: SEC-A01.7, A07.1, A10.6, X01 |
| PQ-MA.1 | Modularity | Pass | – | core, backend and app packages; repositories and routers separated |
| PQ-MA.2 | Reusability | Pass | – | `@workout/core` shared by app and backend (`sync/routes.ts:1-9`) |
| PQ-MA.3 | Analysability | Pass | – | README traceability table, JSON logs with request id, strict types |
| PQ-MA.4 | Modifiability | Warning | Low | see finding |
| PQ-MA.5 | Testability | Pass | Info | see Info finding |
| PQ-FL.1 | Adaptability | Pass | – | 12-factor env config (`backend/.env.example`), `EXPO_PUBLIC_API_URL` |
| PQ-FL.2 | Scalability | Warning | Low | see finding |
| PQ-FL.3 | Installability | Pass | – | README "Install, run and test"; `scripts/test-all.sh`; lockfiles |
| PQ-FL.4 | Replaceability | N/A | – | no product being replaced |
| PQ-SA.1 | Operational constraint | N/A | – | no hazard context (prediction labelled as an estimate, not advice) |
| PQ-SA.2 | Risk identification | N/A | – | as above |
| PQ-SA.3 | Fail safe | N/A | – | as above |
| PQ-SA.4 | Hazard warning | N/A | – | as above |
| PQ-SA.5 | Safe integration | N/A | – | as above |
| QIU-01 | Context of use described | Warning | Low | see finding |
| QIU-02 | Effectiveness measurable | Warning | Low | see finding |
| QIU-03 | Efficiency measurable | Warning | Low | see QIU-02 finding |
| QIU-04 | Satisfaction measurable | Not verifiable | – | no feedback mechanism in repo (analytics excluded by design) |
| QIU-05 | Freedom from economic risk | Warning | Medium | data corruption across accounts, see SEC-A06.3 finding |
| QIU-06 | Health & safety risk | N/A | – | no safety context; prediction disclaimed |
| QIU-07 | Environmental risk | N/A | – | no stated target |
| QIU-08 | Context completeness | Warning | Low | see finding |
| QIU-09 | Flexibility | Pass | – | kg/lb (`core/src/units.ts`), light/dark (`theme/ThemeProvider.tsx`), i18n-ready |
| QIU-10 | Measures operationalised | N/A | – | no quality-in-use reports in repo |
| QM-01 | Quality requirements defined | Warning | Low | see finding |
| QM-02 | Quality engineered into design | Pass | – | README "Key technical decisions" cites NFR/TR IDs; code comments trace NFRs |
| QM-03 | Multiple evaluation techniques | Warning | Low | functional tests plus `npm audit` only (see SEC-A05.6 finding) |
| QM-04 | Measures selected & traceable | Warning | Low | see QM-01 finding |
| QM-05 | Tailoring documented | N/A | – | the project does not tailor a quality model; this audit's tailoring is in §1 |
| QM-06 | Priorities & trade-offs | Warning | Low | see QM-01 finding (some trade-offs recorded in OPERATIONS.md §9) |
| QM-07 | Quality management loop | Warning | Low | see QM-01 finding |

## 6. Not verifiable items and evidence needed
| ID | What is needed to decide (runtime test, pen test, user test, interview, ops data) |
|---|---|
| SEC-A02.8 | Deployment infrastructure (network rules, storage ACLs) and evidence of configuration scanning |
| SEC-A06.7 | Interview or SDLC documentation on secure-development practice and AppSec involvement |
| SEC-A08.2 | Repository settings: branch protection, required reviews, CI permissions on the real repository |
| ACC-1.3.2, 1.3.3, 2.4.3, 2.4.4, 3.2.2, 3.2.4 | Screen-reader walkthrough (VoiceOver and TalkBack) of all screens |
| ACC-1.4.10, 1.4.12 | Rendering at 320 CSS px and with text-spacing overrides (web preview), and on small phones |
| ACC-2.1.1, 2.1.2, 2.4.7, 2.4.11 | External keyboard and switch-access testing on iOS and Android; focus visibility with toasts shown |
| PQ-FS.3, PQ-IC.5, QIU-04 | Usability testing and satisfaction questionnaires with representative gym-goers |
| PQ-RE.2 | Uptime monitoring data against the 99.5 % target in OPERATIONS.md §5 |

## 7. Limitations
- Static review only; no runtime, DAST, load, assistive-technology or user testing performed. The existing unit and integration test suites and the TypeScript typechecks were run on a copy of `core/`, `backend/` and `app/` in a temporary scratch directory (all passed: 145, 58 and 160 tests), which was removed afterwards. `npm audit --offline` on the backend copy reported 0 vulnerabilities, but offline audit data may be stale.
- The OWASP Top 10 is a minimum awareness baseline, not a complete standard; tools and reviews cannot claim full coverage. Insecure design (A06) and logging and alerting (A09) cannot be fully verified without interviews and incident-response review.
- Quality-in-use measures (ISO/IEC 25022) need representative users in a realistic context of use.
- Excluded from review: `node_modules/`, `core/dist`, `backend/dist`, `app/dist-web` (generated), binary assets, and every sibling folder outside `skilless_rqcomparison/src` (per scope). `skilless_requirements_comparison.md` was not read.
- Side effect: a read-only `node:sqlite` open of the ignored dev database `src/backend/data/workout.dev.sqlite` (to check whether it held user data; it holds 0 users, sessions and records) updated the modification time of its WAL shared-memory index file `workout.dev.sqlite-shm`. No other file in the audited tree was changed.
- Not every UI string and screen was read line by line. Accessibility Pass results rest on the shared components (`components/*`, theme tokens) and targeted greps, so screen-specific deviations may exist.
