# Quality Evaluation Report: Gym Log (workout-monorepo)

**Commit / version:** untracked working copy    **Date:** 2026-11-25    **Auditor:** quality-evaluation-criteria agent

## 1. Scope and context of use
- **Purpose of evaluation:** development. This is a pre-release check of the first release against its requirements document (Acceptance criterion 4: "no critical or high-severity bugs or security issues remain open").
- **Target entity:** `/workspaces/vibecoding/maxskills_rqcomparison/src`, which contains:
  - `packages/core`: TypeScript domain logic (sessions, history, stats, prediction, sync merge, CSV export).
  - `server`: Express 5 + `node:sqlite` API for optional accounts, sync, export and deletion, with a custom scrypt/bearer-token auth.
  - `app`: Expo SDK 58 / React Native 0.88 with react-native-web. Data lives in AsyncStorage; the session token is in expo-secure-store (or localStorage on web).
  - `e2e`: Playwright specs.
  - CI file `src/.github/workflows/ci.yml`.
- **Users & goals:** beginners, regular gym-goers and experienced lifters, all in one role. They plan templates, log sets quickly, see previous results and follow progress. They process their own personal, potentially health-related data (bodyweight, training) (requirements §2.2, NFR-25).
- **Environment:** latest iOS/Android phones, used in short bursts and often one-handed (requirements §2.3). There is also a web export. The backend is meant to be internet-exposed behind a TLS reverse proxy in an EU region (`server/README.md:13-15`). GDPR applies.
- **Categories applied:**
  - A Security ✔
  - B Accessibility ✔. The app renders a UI on native and on web. WCAG is applied to native screens through equivalent RN accessibility props.
  - C Product quality ✔
  - D Quality in use ✔
  - E Governance ✔
- **Accessibility target:** WCAG 2.2 Level AA. The requirements ask for "WCAG 2.1 AA" (NFR-6); per this audit's definition it is evaluated as 2.2 AA.
- **Stated quality requirements found:** `workoutapp_requirementsdocument.md`, which sits outside `src` but was supplied as the requirements:
  - NFR-1–7 usability and accessibility
  - NFR-8–11 performance (qualitative: "a few seconds", "instant")
  - NFR-12–16 reliability and backup
  - NFR-17–23 security: TLS, at-rest encryption, proven auth, platform sign-in, authorisation, session expiry, dependency checks
  - NFR-24–28 GDPR
  - NFR-29–31 compatibility
  - NFR-32–35 maintainability and monitoring
  - TR-1–13
  - Acceptance criteria 1–6

  None of the targets is quantified except NFR-1 ("a few taps"), which the e2e test operationalises as ≤3.
- **Tailoring of criteria (ISO/IEC 25002 §5):**
  1. WCAG 2.2 success criteria are applied to native React Native screens by mapping `accessibilityRole/Label/State/LiveRegion` to name/role/value. Web-only mechanisms (`<html lang>`, skip links, CSS focus rings) are judged on the web export, which was not inspected because `app/dist` was excluded. They are therefore Not verifiable.
  2. Severity raise rule (§3.1): +1 level was applied to findings on the internet-exposed server API or on stores of health-related data. Process-only gaps (SAST, threat model, monitoring, governance) were kept at their table severity, because they do not affect one specific exposed component.
  3. The PQ-SEC sub-characteristic rows are counted in Category C totals as roll-ups. Their Warnings and Fails are backed by the cited SEC findings, not by separate findings.
  4. `npm audit` was **not** run, because it contacts the npm registry (an external service). SEC-A03.2 is judged on the presence of tooling only.

## 2. Executive summary
- **Strengths:**
  - The server enforces per-user data isolation consistently. Every query is scoped by `user_id`, and a test sends identical record ids from two users.
  - All SQL is parameterised.
  - Passwords are hashed with salted scrypt.
  - Session tokens are 256-bit random values, stored hashed, with idle and absolute expiry and revocation on logout, password change and reset.
  - Errors are handled centrally and generically.
  - Test results from this audit: core 79/79, server 34/34, app 98/98, typecheck exit 0. The 5 e2e specs passed as reported by the requester; this was not re-run.
- **No Critical or High findings were identified** from static review.
- **Security gaps (Medium):**
  - Registration reveals whether an email is already registered (409 `email-taken`).
  - There is no dependency vulnerability scanning (NFR-23).
  - Security events are logged only as generic access-log lines with no user context.
  - Authenticated endpoints and per-user storage have no rate limits or quotas.
  - TLS (NFR-17) and at-rest encryption (NFR-18) are delegated entirely to deployment documentation and are not enforced.
  - Authentication is custom-built, although NFR-19 asks for a proven solution.
- **Accessibility:**
  - Strong base: 48 px targets, semantic headers, labelled inputs, text alternatives and data tables for charts, and selection not shown by colour alone.
  - Two Fails:
    - The primary "Log"/"Done" set button's accessible name does not contain its visible label (2.5.3).
    - One error message has no colour and is likely unreadable in dark mode (1.4.3).
  - Error and status messages are announced inconsistently, and not at all on iOS.
- **Performance/reliability risk:** every edit to a set rewrites the whole `sessions` collection, including all history, as one AsyncStorage value. With several years of history this is a hot-path cost, and on Android it risks reaching per-value or database size limits (Likely; needs on-device confirmation).
- **Process:** the CI workflow is not active (the file sits under `src/.github`). There is no SAST/DAST, linter, SBOM or threat model.
- **Severity counts:** Critical 0 | High 0 | Medium 13 | Low 30 | Info 3

## 3. Results by category
| Category | Pass | Warning | Fail | N/A | Not verifiable | Pass ratio* |
|---|---|---|---|---|---|---|
| A Security (OWASP Top 10:2025) | 32 | 27 | 4 | 5 | 2 | 50.8 % |
| B Accessibility (WCAG 2.2) | 30 | 5 | 2 | 11 | 7 | 81.1 % |
| C Product quality (ISO/IEC 25010) | 12 | 14 | 5 | 6 | 3 | 38.7 % |
| D Quality in use (ISO/IEC 25022) | 1 | 4 | 0 | 3 | 2 | 20.0 % |
| E Governance (ISO/IEC 25002) | 1 | 4 | 0 | 1 | 1 | 20.0 % |

*Pass ratio = Pass / (Pass + Warning + Fail). It is not a grade: compare it with the project's own targets or with earlier audits (ISO/IEC 25022 §6.3). No earlier audit or target exists, so this is a baseline.

ISO/IEC 25010 characteristic roll-up (worst sub-characteristic status):
| Functional suitability | Performance efficiency | Compatibility | Interaction capability | Reliability | Security | Maintainability | Flexibility | Safety |
|---|---|---|---|---|---|---|---|---|
| Warning | Fail | Warning | Fail | Warning | Fail | Warning | Warning | N/A |

## 4. Findings (ordered by severity, then ID)

### [MEDIUM] SEC-A03.2: Vulnerability monitoring: no SCA, Dependabot/Renovate or audit step anywhere
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A03 (CWE-1104); requirement NFR-23
- **Evidence:**
  - `src/.github/workflows/ci.yml:12-14`. The only steps are install, test and typecheck.
    ```yaml
    - run: npm ci
    - run: npm test
    - run: npm run typecheck
    ```
  - Searches performed: `ls src/.github` (only `workflows/ci.yml`, with no `dependabot.yml` or `renovate.json`); `grep -rn "audit\|snyk\|dependency-check\|osv" src/.github src/package.json` returned no hits.
  - `npm audit` was not run (external registry call), so the current vulnerability state is unknown.
- **Why it matters:** NFR-23 requires dependencies to be kept up to date and checked for common vulnerabilities before release. The server is internet-exposed and processes health-related data, and there is no mechanism that would flag a vulnerable Express, nodemailer or Expo dependency. SEC-A03.6 (no automated update PRs) shares this root cause.
- **Recommendation:**
  - Add `npm audit --omit=dev` or OSV-Scanner / Dependency-Check to CI.
  - Add Dependabot or Renovate for the npm workspaces and GitHub Actions.
  - Subscribe to the alerts.
- **Trade-offs:** automated update PRs add review load, and they can break Expo SDK pinning (`~58.x`). Group Expo updates.

### [MEDIUM] SEC-A04.2: Transport encryption: TLS/HSTS not enforced by code or config; cleartext default API URL
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 A04 (CWE-319); requirement NFR-17
- **Evidence:**
  - `src/app/src/sync/api.ts:4`
    ```ts
    export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8787';
    ```
    Nothing rejects an `http://` URL in a production build.
  - `src/server/src/main.ts:12`: `createApp(...).listen(config.port, ...)` binds plain HTTP on all interfaces.
  - `src/server/README.md:13`: "terminate HTTPS at a reverse proxy … do not expose the Node port". This is documentation only; no proxy or IaC config exists.
  - `src/server/src/app.ts:80-82` sets `X-Content-Type-Options` and `Referrer-Policy`. No `Strict-Transport-Security` header is set anywhere (grep `Strict-Transport` across `src/server/src` found nothing).
- **Why it matters:** bearer tokens, passwords and health data travel over this channel. iOS ATS and Android's cleartext default give some protection on native, since `app.json` does not override them. That protection is platform-level, though, and does not cover the web build or a misconfigured proxy.
- **Recommendation:**
  - In production, fail the build or the startup when `EXPO_PUBLIC_API_URL` is not `https://`.
  - Add HSTS at the proxy, or in Express when behind a trusted proxy.
  - Ship a reference proxy config (TLS 1.2+, forward-secrecy suites) with the repository.
- **Trade-offs:** strict HTTPS checks complicate LAN development. Gate them on `NODE_ENV=production` or the build profile.

### [MEDIUM] SEC-A04.8: At-rest encryption: health-related data stored unencrypted by the application (server and device)
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 A04; requirements NFR-18 and NFR-25
- **Evidence:**
  - `src/server/src/db.ts:12-14`: records are kept as plaintext JSON in SQLite (`data TEXT NOT NULL`).
  - `src/server/README.md:14`: "keep `DB_PATH` on an encrypted volume". Deployment guidance only; not verifiable.
  - `src/app/src/data/repository.ts:91`: `await this.storage.setItem(key(c), JSON.stringify(next));` writes all workouts and bodyweights to AsyncStorage in plaintext.
  - Positive: `src/server/src/app.ts:100` sets `Cache-Control: no-store` on `/api`.
- **Why it matters:** NFR-18 requires encryption at rest on the server. Bodyweight and training data are classified as potentially health-related (privacy policy, `app/src/i18n/en/privacy.json`). Whether NFR-18 holds depends entirely on an operational step that nothing in the code or configuration enforces.
- **Recommendation:**
  - Provide IaC or a deployment check that the volume is encrypted, or use SQLCipher or application-level encryption for `records.data`.
  - On device, consider expo-sqlite with encryption, or platform data-protection classes.
- **Trade-offs:** application-level encryption adds key-management work (SEC-A04.5) and CPU cost per sync.

### [MEDIUM] SEC-A05.4: Server-side validation of synced records is minimal (also SEC-A06.3, SEC-A10.5)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A05 (CWE-20), A06 (CWE-841), A10 (CWE-476)
- **Evidence:**
  - `src/server/src/app.ts:52-63`. Only a few fields are checked. Sessions are not checked for `startedAt`, `status` or `endedAt`; template `exercises` items and numeric ranges are not checked; unknown extra properties are stored.
    ```ts
    const isSet = (x: any) => x && isStr(x.id) && isNum(x.reps) && isNum(x.weightKg) && typeof x.completed === 'boolean';
    ...
    case 'sessions': return Array.isArray(r.exercises) && r.exercises.every(isSessionEx);
    case 'templates': return isStr(r.name) && Array.isArray(r.exercises);
    ```
  - `src/packages/core/src/history.ts:10-11`: `finishedSessions` calls `b.startedAt.localeCompare(...)`. The server's CSV export (`src/server/src/app.ts:282`) therefore throws, giving a 500 for that user, if a stored finished session has no `startedAt`.
  - Negative reps and weights (`isNum` accepts any finite number) are accepted server-side. The client enforces ranges in `core/src/session.ts` (`checkSet`), so the server lacks plausibility checks at its own tier.
- **Why it matters:** any client that is not the official app (a modified client or a buggy future version) can store malformed data. That data breaks the user's own export and could propagate to their other devices through sync. The impact is limited to the submitting user's own data.
- **Recommendation:**
  - Validate each collection against a full allow-list schema (e.g. zod or ajv), with required fields, types, ranges and no additional properties.
  - Reuse the core validators server-side.
- **Trade-offs:** stricter schemas need versioning so older app versions can still sync (see PQ-CO.2).

### [MEDIUM] SEC-A07.3: Password policy: no breached or common-password check; 8-character minimum
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07 (CWE-521); NIST SP 800-63B §5.1.1 (as referenced by OWASP)
- **Evidence:**
  - `src/server/src/app.ts:38-42`
    ```ts
    const p = str(v, what, 200);
    if (p.length < 8) throw bad(`${what} must be at least 8 characters`);
    ```
  - Searches performed: `grep -rniE "pwned|breach|common.?password|zxcvbn" src/server/src src/app/src` returned no hits.
- **Why it matters:** with no MFA (SEC-A07.2), passwords are the only factor protecting health-related data. "password1" is accepted; the server tests use it (`src/server/src/app.test.ts:100`). Current NIST 800-63B guidance also asks for a longer minimum when the password is the sole factor.
- **Recommendation:**
  - Check new and changed passwords against a top-10k list and a k-anonymity breached-password API or an offline list.
  - Consider a 15-character minimum while the password is single-factor.
  - Do not add composition rules or forced rotation.
- **Trade-offs:** an online breach check is an external call that needs a privacy review. An offline list increases bundle or server size.

### [MEDIUM] SEC-A07.4: Account enumeration via registration response
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07 (CWE-204)
- **Evidence:**
  - `src/server/src/app.ts:146`
    ```ts
    if (q('SELECT 1 FROM users WHERE email = ?').get(e)) throw new HttpError(409, 'email-taken', 'Email already registered');
    ```
  - In contrast, login (`app.ts:162`) and reset request (`app.ts:184`, which always returns 202) are uniform. This is tested in `app.test.ts:50-54`.
- **Why it matters:** anyone can confirm that a given email has an account in a health-related app. Rate limiting (10/min per IP+email, 30/min per IP) slows bulk enumeration but does not prevent it.
- **Recommendation:**
  - Make registration respond identically whether or not the email exists, for example "check your email to finish registration", and email the existing owner instead.
  - Or require email verification before the account is created.
- **Trade-offs:** an email-verification step adds friction to account creation (NFR-3) and needs the production mailer.

### [MEDIUM] SEC-A07.8: Custom-built authentication and session system instead of a proven solution
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07; requirement NFR-19 ("a proven authentication solution is used")
- **Evidence:**
  - `src/server/src/app.ts:19-32` (hand-rolled scrypt hashing and verification) and `app.ts:118-137` (hand-rolled bearer session store and expiry).
  - `src/server/package.json:12-16`: dependencies are only `express`, `nodemailer` and `@workout/core`. No auth library or identity provider.
- **Why it matters:** the implementation is careful: hashed tokens, timing-equalised verify, revocation and tests. It still contradicts NFR-19 and carries the maintenance burden for A07.1–A07.7 alone. Missing pieces include MFA (A07.2), breach checks (A07.3), enumeration resistance (A07.4) and platform sign-in (NFR-20).
- **Recommendation:** adopt a maintained identity solution (managed IdP, or a vetted library such as an OIDC provider) that also gives Apple/Google sign-in (NFR-20). Otherwise, record a justified deviation from NFR-19 and add the missing controls.
- **Trade-offs:** an external IdP may affect data residency (NFR-27) and adds a dependency and cost.

### [MEDIUM] SEC-A09.1: Security events are not explicitly logged and have no user context (also SEC-A01.7, SEC-A07.1)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A09 (CWE-778); A01; A07 (CWE-307); requirement NFR-35
- **Evidence:**
  - `src/server/src/app.ts:94-99`. The only request log records method, path, status and duration, with no user id or event type.
    ```ts
    res.on('finish', () => console.log(JSON.stringify({ level: 'info', method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - t })));
    ```
  - `app.ts:162` (failed login), `app.ts:130-132` (expired or invalid token), `app.ts:206` and `app.ts:289` (wrong current password on change-password or delete) throw without any security log entry.
  - Successful logins, password changes, resets and account deletions are not logged as events.
  - Searches performed: `grep -n "console\.\(log\|error\)" src/server/src/app.ts` gives only lines 97, 182 and 303.
- **Why it matters:** brute-force attempts, credential stuffing, and account takeover followed by deletion cannot be reconstructed or alerted on. The account-deletion path is irreversible and leaves no audit record.
- **Recommendation:**
  - Emit structured security events for auth success and failure, rate-limit trips, password change and reset, logout, and account deletion. Include the user id or a hashed email, but no raw email or password (A09.2).
  - Add alert thresholds.
- **Trade-offs:** more logging raises personal-data retention questions under GDPR. Use pseudonymous ids and a defined retention period.

### [MEDIUM] SEC-A10.1: Failed local writes on the workout data path are only console-logged; async errors bypass the ErrorBoundary (also SEC-A10.2)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A10 (CWE-755); requirement NFR-13
- **Evidence:**
  - `src/app/src/screens/workout/ActiveWorkoutScreen.tsx:44-50`
    ```ts
    queue.current = queue.current
      .then(async () => { const cur = repo.activeSession(); if (cur) await upsert('sessions', change(cur)); })
      .catch((err) => logError(err, 'ActiveWorkout.apply'));
    ```
    The user gets no message, the UI keeps showing the unsaved value, and nothing retries.
  - `src/app/src/logger.ts:1-5`: `logError` is console-only.
  - `src/app/src/screens/workout/ActiveWorkoutScreen.tsx:78-79` (`finish`) and `src/app/src/screens/templates/TemplateEditScreen.tsx:34` rethrow inside async `onPress` handlers. These become unhandled promise rejections, which `components/ErrorBoundary.tsx` (render errors only) does not catch.
- **Why it matters:** NFR-13 ("no logged data is lost") is a top-priority reliability requirement. A storage failure, such as a full disk or the AsyncStorage size limits in PQ-PE.1, would silently drop sets.
- **Recommendation:**
  - Surface write failures to the user (a persistent banner with `accessibilityRole="alert"`) and keep the pending change in memory for retry.
  - Add a global unhandled-rejection handler that reports through the same path.
- **Trade-offs:** extra error UI on the logging screen adds visual noise during workouts. Show it only on failure.

### [MEDIUM] SEC-A10.6: No rate limits or quotas on authenticated endpoints and per-user storage (also SEC-A01.7, SEC-X01, PQ-PE.3)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A10, A01, X01
- **Evidence:**
  - `src/server/src/app.ts:144,158,173`: `limit(...)` is called only on register, login and reset request. `/api/sync` (225), `/api/export` (269), `/api/auth/change-password` (202), `/api/auth/password-reset/confirm` (187) and `DELETE /api/account` (285) have no limiter.
  - `app.ts:11,101,241`: there are per-request caps (`express.json({ limit: '5mb' })`, `MAX_RECORDS = 5000`), but no per-user cap on total records. The `conflicts` table (`db.ts:16-18`) grows without bound.
  - `app.ts:103-116`: the limiter is in-memory and only expired keys are swept. Its own comment says "per process and unbounded keys".
  - `app.ts:114`: `req.ip` is used without `trust proxy`. Behind the recommended reverse proxy, every client shares one IP bucket of 30/min. The README notes this (`server/README.md:13`).
- **Why it matters:** an authenticated user or a stolen token can grow server storage without limit (5 MB per request, unlimited requests) and can brute-force the current password through change-password or delete without throttling. Behind a proxy, the per-IP login limit becomes a global login DoS.
- **Recommendation:**
  - Apply per-user and per-IP rate limiting to all `/api` routes, with stricter limits on password-verifying routes.
  - Add per-user record and byte quotas and conflict-log retention.
  - Configure `trust proxy` for the known proxy hop.
  - Move the limiter to a shared store if the server is scaled out.
- **Trade-offs:** quotas must be generous enough for many years of training history (NFR-10). A shared limiter store adds infrastructure.

### [MEDIUM] ACC-1.4.3: Contrast (Minimum): template plan error text has no colour set (likely unreadable in dark mode)
- **Status:** Fail     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 1.4.3 (AA); requirements NFR-2, NFR-4, NFR-6
- **Evidence:**
  - `src/app/src/screens/templates/TemplateEditScreen.tsx:50`
    ```tsx
    {error ? <Text accessibilityRole="alert">{t('templates.edit.invalidPlan')}</Text> : null}
    ```
    Every other text in the app takes `colors.text`, `colors.danger` and so on from `theme.ts`. React Native's default text colour is black, and on the dark background `#101214` that gives a computed **1.12:1**.
  - Positive: every theme pair computed passes. Examples: light textMuted on surface 6.99:1, light primary on surface 5.74:1, dark onPrimary on primary 7.70:1, light border on surface 4.35:1 (as non-text) (`src/app/src/theme.ts:12-21`).
- **Why it matters:** NFR-2 explicitly asks for clear contrast in dim gyms. A validation error that cannot be read leaves the user unaware that a template plan value was rejected.
- **Recommendation:** style the message with `colors.danger` and `fontSize.small`, as `SessionDetailScreen.tsx:74` does, or render it through `TextField`'s `error` prop.
- **Trade-offs:** none identified.

### [MEDIUM] ACC-2.5.3: Label in Name: primary set-logging button's accessible name does not contain its visible label
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** WCAG 2.2 SC 2.5.3 (A)
- **Evidence:**
  - `src/app/src/components/workout/ExerciseCard.tsx:107-108`
    ```tsx
    <Button title={set.completed ? t('workout.active.done') : t('workout.active.notDone')} selected={set.completed}
      accessibilityLabel={t('workout.active.completeLabel', { n, name })} onPress={onToggle} />
    ```
  - `src/app/src/i18n/en/workout.json:34-36`. The visible text is "Log" or "Done", but the accessible name is "Mark set {n} completed, {name}", which contains neither word.
  - The same issue appears at `workout.json:56-59`: the visible "−15 s" / "+15 s" buttons are named "Remove 15 seconds rest" / "Add 15 seconds rest" (`ActiveWorkoutScreen.tsx:145-146`).
- **Why it matters:** this is the app's most frequent action (NFR-1). Speech-input users (iOS Voice Control, Android Voice Access) who say "tap Log" will not hit the control. It is not fully blocking, because number or grid overlays still work, so the severity is Medium.
- **Recommendation:**
  - Start the accessible name with the visible text, for example "Log set 1, Bench Press" and "Done, set 1, Bench Press".
  - Express completion state through `accessibilityState.checked` or `selected` rather than in the label.
  - Use "Minus 15 s rest" and "Plus 15 s rest".
- **Trade-offs:** the e2e helpers locate the button by its accessible name (`e2e/tests/helpers.ts` `setButton`) and will need updating.

### [MEDIUM] PQ-PE.1: Time behaviour: every set edit rewrites the entire session history as one storage value (also PQ-PE.2, PQ-PE.3)
- **Status:** Fail     **Confidence:** Likely
- **Source:** ISO/IEC 25010 Performance efficiency › Time behaviour / Resource utilisation / Capacity; requirements NFR-9, NFR-10, NFR-13
- **Evidence:**
  - `src/app/src/data/repository.ts:83-92`
    ```ts
    const next = [...this.data[c]] as BaseRecord[];
    for (const r of records) { const i = next.findIndex((x) => x.id === r.id); ... }
    await this.storage.setItem(key(c), JSON.stringify(next));
    ```
    `sessions` holds the active session and all finished ones under the single key `gymlog:sessions`.
  - `src/app/src/components/workout/ExerciseCard.tsx:90-96`: each valid keystroke in reps or weight calls `onChange` → `apply` (`ActiveWorkoutScreen.tsx:44-48`) → a full rewrite. Note fields do the same (`ActiveWorkoutScreen.tsx:158`).
  - `src/app/src/sync/SyncContext.tsx:97-101`: each write bump re-runs `hasLocalChanges`, which scans every collection.
  - `src/app/src/screens/stats/BodyweightScreen.tsx:69`: all bodyweight entries are mapped inside a ScrollView with no virtualisation.
  - The design comment `src/app/src/data/storage.ts:3` acknowledges that AsyncStorage stands in for the TR-3 local database.
- **Why it matters:** NFR-9 asks for instant set logging and NFR-10 for several years of history. Serialisation cost grows linearly with history on the most frequent action. On Android, AsyncStorage is SQLite-backed with a default total database cap of about 6 MB, and large single values can fail to read. A failed write is then only console-logged (SEC-A10.1). Exact limits need on-device confirmation.
- **Recommendation:**
  - Store the active session under its own key, or move to a per-record store such as expo-sqlite (TR-3).
  - Debounce numeric-field persistence.
  - Virtualise long lists.
  - Add a performance test with a synthetic multi-year dataset.
- **Trade-offs:** debouncing widens the window in which a crash could lose the last keystroke (NFR-13). Flush on blur and on app background.

### [LOW] SEC-A01.1: Deny by default: authorisation is per-route, with no global default-deny
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A01
- **Evidence:** `src/server/src/app.ts:166,170,202,225,269,285` attach `authed` route by route, and public routes (141, 143, 157, 172, 187) are not an explicit allow-list. All non-public routes inspected are protected. `app.ts:297` returns 404 for unknown paths.
- **Why it matters:** a future route added without `authed` would be public by default.
- **Recommendation:** mount `authed` on `/api` with an explicit allow-list of public paths, and add a test that enumerates the router stack.
- **Trade-offs:** none identified.

### [LOW] SEC-A02.1: Repeatable hardening / environments: no IaC, container or environment definitions (also SEC-A02.8 Not verifiable)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A02; requirement TR-12
- **Evidence:** searches `find src -name "Dockerfile*" -o -name "*.tf" -o -name "docker-compose*" -o -name "*.env*"` (excluding node_modules) found nothing. Configuration is env-only (`src/server/src/config.ts:3-12`), and production deployment exists only as prose (`server/README.md:12-16`).
- **Why it matters:** TR-12 asks for separate dev, test and prod environments. Hardening (proxy, TLS, volume encryption, EU region) cannot be repeated or verified.
- **Recommendation:** add a server Dockerfile and IaC for dev, test and prod with per-environment secrets, plus an automated config check in CI.
- **Trade-offs:** more infrastructure code to maintain.

### [LOW] SEC-A02.2: Minimal platform: production start relies on a devDependency, and the server listens on all interfaces
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A02
- **Evidence:** `src/server/package.json:7` `"start": "tsx src/main.ts"`, while `tsx` is a devDependency (`package.json:23`). A production install with `--omit=dev` cannot start, which pushes operators to ship dev tooling. `src/server/src/main.ts:12` `listen(config.port)` binds all interfaces, contrary to the README's advice not to expose the Node port.
- **Why it matters:** test and transpile tooling ends up in production, and the API can be reached around the TLS proxy.
- **Recommendation:** compile to JS (or move `tsx` to dependencies deliberately), and bind to `127.0.0.1` or a configurable `HOST`.
- **Trade-offs:** adds a build step.

### [LOW] SEC-A02.6: Security headers: no CSP or HSTS for the web build or the API
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 A02
- **Evidence:** `src/server/src/app.ts:80-82` sets only `nosniff` and `no-referrer`. No CSP, HSTS or frame-ancestors are configured for the Expo web export (no `+html.tsx` or hosting config under `src/app`). No cookies are used, so cookie flags are N/A.
- **Why it matters:** on web the session token lives in localStorage (`src/app/src/sync/session.ts:11-13`), so any future XSS would expose it. A CSP is the defence-in-depth layer.
- **Recommendation:** serve the web export with a strict CSP (`default-src 'self'; connect-src <api>`), HSTS and `frame-ancestors 'none'`.
- **Trade-offs:** a CSP may need adjusting for Expo's inline bootstrap.

### [LOW] SEC-A03.1: Inventory: lockfile present, no SBOM
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A03
- **Evidence:** `src/package-lock.json` exists. Searches `grep -rn "cyclonedx\|spdx\|sbom" src/.github src/package.json` found nothing.
- **Recommendation:** generate a CycloneDX SBOM in CI (`npm sbom`) and feed it to Dependency-Track.
- **Trade-offs:** none identified.

### [LOW] SEC-A03.5: CI/CD hardening: no token permissions, review gates, environment protection or signing (also SEC-A08.2)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A03, A08
- **Evidence:** `src/.github/workflows/ci.yml:1-14`. There is no `permissions:` block, actions are pinned by tag rather than SHA (`actions/checkout@v4`), and there is no CODEOWNERS, branch-protection config, deploy job or signing. Line 1 states the workflow must be moved to run at all.
- **Why it matters:** no gate in the repository stops unreviewed changes from reaching a release.
- **Recommendation:** add `permissions: contents: read`, pin actions by SHA, add CODEOWNERS and required reviews, and add a protected release job with signed artifacts.
- **Trade-offs:** slower merges.

### [LOW] SEC-A04.7: Password storage: scrypt work factor below the OWASP cheat-sheet baseline
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A04/A07 (CWE-916); OWASP Password Storage Cheat Sheet
- **Evidence:** `src/server/src/app.ts:21-22` `scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, ...)`. The salt is random, 16 bytes (`app.ts:24`). The algorithm is on the accepted list, but N=2^14 is below the cheat sheet's N=2^17 minimum.
- **Recommendation:** raise N to 2^17 (adjust `maxmem`) and rehash on next login.
- **Trade-offs:** about 8× more CPU and memory per login. Combined with the rate limiting in SEC-A10.6 this is acceptable, but it raises the DoS cost per request.

### [LOW] SEC-A05.6: Injection testing in CI: no SAST, DAST or fuzzing (also QM-03)
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A05
- **Evidence:** `src/.github/workflows/ci.yml:12-14` (tests and typecheck only). No ESLint/semgrep/CodeQL config was found (`ls -a src src/app src/server | grep -iE "eslint|semgrep|codeql"` gave no hits).
- **Recommendation:** add CodeQL or semgrep, plus a DAST or fuzz pass (e.g. schemathesis against the sync API).
- **Trade-offs:** CI time and triage effort.

### [LOW] SEC-A06.1: Threat modelling: none documented
- **Status:** Fail     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A06
- **Evidence:** searches `grep -rniE "threat|STRIDE|abuse case|attack" --include=*.md src` (excluding node_modules) found no hits. No design or ADR documents exist under `src`.
- **Why it matters:** the system holds health-related personal data and runs a custom auth stack. Its sync, conflict and deletion flows are the critical areas named by A06.
- **Recommendation:** write a short threat model covering auth and reset, sync and conflicts, export and deletion, and token storage on web and native. Map its controls to ASVS.
- **Trade-offs:** none identified.

### [LOW] SEC-A07.2: MFA not available
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A07 (CWE-308)
- **Evidence:** searches `grep -rniE "totp|webauthn|otp|mfa|2fa" src/server/src src/app/src` found nothing. There are no admin accounts (single role, requirements §2.2), so the criterion's Fail condition does not apply.
- **Recommendation:** offer optional TOTP or passkeys, ideally through the identity solution recommended in SEC-A07.8.
- **Trade-offs:** more friction at sign-in, and account recovery becomes more complex.

### [LOW] SEC-A09.3: Logs are unstructured on the client and local-only on the server; no shipping, retention, alerting or IR runbook (also SEC-A09.4)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A09; requirement NFR-35
- **Evidence:** the server writes JSON lines to stdout (`src/server/src/app.ts:97,303`) but there is no shipping or retention config. The client writes to the console only (`src/app/src/logger.ts:1-5`), so crashes in the field are never collected. No alert rules or runbooks were found (`find src -iname "*runbook*" -o -iname "*alert*"`, excluding node_modules). The `conflicts` table (`db.ts:16-18`) is a partial audit trail but is not append-protected.
- **Why it matters:** NFR-35 asks for errors and crashes to be monitored. As built, production problems are invisible.
- **Recommendation:**
  - Ship server logs to managed storage with retention.
  - Add consent-gated, PII-free crash reporting in the app (NFR-26).
  - Define alert thresholds and an incident-response plan.
- **Trade-offs:** crash reporting introduces a third-party processor, which needs a GDPR review and a privacy-policy update (the policy currently says "no third-party SDKs").

### [LOW] SEC-X03: No policy or review gate for AI-generated code in the repository
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 X03
- **Evidence:** there is no CONTRIBUTING, CODEOWNERS or AI-use policy under `src`, and no SAST (see SEC-A05.6). The workspace orchestration instructions, which are outside the audit target, describe all code as written by AI coding agents with verification by an orchestrating agent. There is no human review gate in the repository.
- **Recommendation:** document an AI-use policy and require human review plus SAST before merge for this long-lived, data-handling codebase.
- **Trade-offs:** slower throughput.

### [LOW] ACC-1.3.1: Info and Relationships: some visual section headings are not exposed as headings
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** WCAG 2.2 SC 1.3.1 (A)
- **Evidence:**
  - `src/app/src/screens/settings/SettingsScreen.tsx:41` ("Units") and `:48` ("Data") are styled as large headings but are plain `<Text>` without `accessibilityRole="header"`.
  - `src/app/src/screens/templates/TemplateEditScreen.tsx:82`: the exercise name heading inside each card has no header role, unlike `ExerciseCard.tsx:47`.
  - The kg/lb button pair (`SettingsScreen.tsx:42-45`) is not grouped under its "Units" label.
  - Positive: `components/Heading.tsx:6`, `TextField.tsx:16` (label used as accessible name) and the checkbox role in `AccountScreen.tsx:13`.
- **Recommendation:** use `Heading`, or `accessibilityRole="header"`, for these titles, and wrap the unit buttons in a labelled `radiogroup` (see ACC-4.1.2).
- **Trade-offs:** none identified.

### [LOW] ACC-1.4.4: Resize Text: chart axis labels are fixed-size SVG text
- **Status:** Warning     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 1.4.4 (AA); requirement NFR-6 ("scalable text")
- **Evidence:** `src/app/src/components/charts/Chart.tsx:97-100` (`fontSize={11}` on `SvgText`), which does not follow the system font scale. Positive: `theme.ts:4` keeps `allowFontScaling` on; no `maxFontSizeMultiplier` was found; buttons use `minHeight` rather than fixed heights (`Button.tsx:44`). The table view (`Chart.tsx:126-135`) offers scalable text as an alternative.
- **Recommendation:** scale SVG label sizes with `PixelRatio.getFontScale()`.
- **Trade-offs:** large labels need more chart padding.

### [LOW] ACC-3.3.1: Error Identification: field errors are not programmatically tied to inputs or announced (also ACC-4.1.3)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** WCAG 2.2 SC 3.3.1 (A), 4.1.3 (AA)
- **Evidence:**
  - `src/app/src/components/TextField.tsx:21`
    ```tsx
    {error ? <Text style={{ color: colors.danger, fontSize: fontSize.small }}>{error}</Text> : null}
    ```
    There is no `accessibilityHint` or `aria-describedby` linking it to the input, no invalid state, and no live region. This affects reps and weight errors (`ExerciseCard.tsx:90-104`) and bodyweight errors (`BodyweightScreen.tsx:59`).
  - Status messages use `accessibilityLiveRegion` (`SettingsScreen.tsx:51`, `AccountScreen.tsx:63`, `ActiveWorkoutScreen.tsx:142`). That prop is Android and web only, and `AccessibilityInfo.announceForAccessibility` is never used (grep `AccessibilityInfo` gave no hits), so iOS VoiceOver users are not notified.
- **Why it matters:** a screen-reader user who types an invalid weight hears nothing, and the stored value silently stays unchanged.
- **Recommendation:**
  - Pass the error into the input's accessible description and give the error text a live region.
  - On iOS, call `AccessibilityInfo.announceForAccessibility` for status messages.
- **Trade-offs:** a live region on the rest timer (`ActiveWorkoutScreen.tsx:142`) re-announces every second on Android. Announce only start and end.

### [LOW] ACC-4.1.2: Name, Role, Value: choice groups use button roles inside a radiogroup
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** WCAG 2.2 SC 4.1.2 (A)
- **Evidence:** `src/app/src/components/charts/RangeSelector.tsx:11-12`: a `radiogroup` whose children are `Button`s with `accessibilityRole="button"` and `accessibilityState.selected` (`Button.tsx:22-25`). On web this maps to `aria-selected` on a button, which is not a supported state for that role. The muscle-group chips and the kg/lb toggles follow the same pattern.
- **Recommendation:** give selection buttons `accessibilityRole="radio"` with `checked`, or a toggle button with `aria-pressed`.
- **Trade-offs:** none identified.

### [LOW] PQ-FS.1: Functional completeness: stated requirements not implemented (NFR-20, NFR-35, TR-12)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Functional suitability › Functional completeness
- **Evidence:**
  - Searches `grep -rniE "apple|google|oauth" src/app/src src/server/src` found nothing, so Apple/Google sign-in (NFR-20) is absent.
  - Monitoring (NFR-35) is absent; see SEC-A09.3.
  - Environment separation (TR-12) is absent; see SEC-A02.1.
  - The Must FRs inspected (FR-1–35) have implementations, and core/server/app tests pass.
- **Recommendation:** implement NFR-20 or record it as deferred, with the product owner's agreement.
- **Trade-offs:** platform sign-in adds store-review requirements (NFR-28) and IdP dependencies.

### [LOW] PQ-CO.2: Interoperability: API contract undocumented beyond prose and unversioned
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Compatibility › Interoperability
- **Evidence:** `src/server/README.md:7` describes the API in one paragraph. There is no OpenAPI spec, the path is unversioned (`/api/...`), and there are no contract tests between `app/src/sync/api.ts` and the server. `server/README.md:10` notes that schema changes require recreating the database.
- **Recommendation:** publish an OpenAPI spec under `/api/v1`, and add a migration strategy before release.
- **Trade-offs:** none identified.

### [LOW] PQ-IC.4: User error protection: some destructive edits have no confirmation or undo
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Interaction capability › User error protection; requirement NFR-5
- **Evidence:** deleting a logged set happens immediately (`src/app/src/components/workout/ExerciseCard.tsx:109`, the "✕" button), and so does removing an exercise from a template (`TemplateEditScreen.tsx:87`). Positive: workout discard, history delete, template delete, exercise removal, local wipe and account deletion all confirm (`confirmAction` call sites listed by grep in 10 places).
- **Recommendation:** add an undo snackbar for set deletion, since confirmation dialogs would slow logging (NFR-1).
- **Trade-offs:** confirmations add taps during workouts; undo avoids that cost.

### [LOW] PQ-IC.7: User assistance: no in-app help mechanism
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Interaction capability › User assistance
- **Evidence:** there is no help or FAQ screen in `navigation/RootNavigator.tsx:31-66`. Guidance comes only from empty-state messages (`i18n/en/workout.json:4,26`). Contact details appear only in the privacy policy.
- **Recommendation:** add a short help or contact entry in Settings.
- **Trade-offs:** none identified.

### [LOW] PQ-RE.1: Faultlessness: CI workflow inactive, so tests do not gate merges; no linter
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Reliability › Faultlessness; requirement TR-11
- **Evidence:** `src/.github/workflows/ci.yml:1` says "Move to repo-root .github/workflows/ … for GitHub to run it", and `src/README.md:13` says the same. Running the suites locally gave core 79/79, server 34/34, app 98/98, typecheck exit 0. The e2e suite was reported as 5/5 passed by the requester and was not verified here.
- **Recommendation:** move the workflow to the repository root, add the e2e job and a lint step, and require it on protected branches.
- **Trade-offs:** CI minutes, plus Chromium setup for e2e.

### [LOW] PQ-MA.3: Analysability: stale e2e documentation; no ADRs
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Maintainability › Analysability
- **Evidence:** `src/e2e/README.md:12` says `template-typing.spec.ts` is "marked `test.fail()` until fixed", but `src/e2e/tests/template-typing.spec.ts:4-15` has no `test.fail`. The bug was fixed and the doc was not updated. Searches found no ADR or design docs under `src`. Positive: requirement IDs are traced in code comments, e.g. `SyncContext.tsx:35`.
- **Recommendation:** update the e2e README and record the key decisions (custom auth, AsyncStorage, LWW sync) as ADRs.
- **Trade-offs:** none identified.

### [LOW] PQ-MA.4: Modifiability: no linter or formatter configured
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Maintainability › Modifiability
- **Evidence:** `// eslint-disable-next-line react-hooks/exhaustive-deps` appears in `ActiveWorkoutScreen.tsx:69`, `HistoryListScreen.tsx:14` and `ExerciseHistoryScreen.tsx:17`, but no ESLint or Prettier config or dependency exists (`ls -a src src/app src/server` and `src/package.json:12-15`).
- **Recommendation:** add ESLint (typescript, react-hooks, react-native-a11y) and Prettier to CI.
- **Trade-offs:** an initial cleanup effort.

### [LOW] PQ-FL.2: Scalability: in-process state and single-node SQLite
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Flexibility › Scalability; requirement NFR-34
- **Evidence:** `src/server/src/app.ts:103-104` keeps the rate-limiter map in memory, per process. `src/server/src/main.ts:10` uses a single SQLite file (`DatabaseSync`), and sync computes a per-user `MAX(seq)` inside a local transaction (`app.ts:248`).
- **Why it matters:** NFR-34 expects scaling without app changes, but horizontal scaling would break rate limiting and database sharing.
- **Recommendation:** use an external limiter store and a client-server database (e.g. Postgres) before scaling out.
- **Trade-offs:** operational cost and complexity.

### [LOW] QIU-01: Context of use only partly described (no user abilities or AT needs; not in the repository)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25022 §6.2, D.3.1.1
- **Evidence:** user types and environment exist in `workoutapp_requirementsdocument.md` §2.2–2.3, outside `src`. Characteristics such as physical, sensory or age ranges and the supported assistive technologies are not described, and `src/README.md` does not cover context of use.
- **Recommendation:** add personas covering accessibility needs and the supported OS, AT and device matrix.
- **Trade-offs:** none identified.

### [LOW] QIU-02: Effectiveness and efficiency: key tasks defined but not measured (also QIU-03)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25022 §8.2 (Ef-1-G, Ef-3-G), §8.3 (Ey-1-G)
- **Evidence:** `src/e2e/tests/journey.spec.ts:4-27` defines the core journey and counts taps (`taps <= 3`), but no task completion, error or time data from users exists. The privacy policy rules out analytics (`privacy.json`, "No analytics").
- **Recommendation:** run moderated usability tests (Acceptance criterion 5) recording completion, errors and task time.
- **Trade-offs:** in-app telemetry would conflict with the "no analytics" promise. Prefer lab tests.

### [LOW] QIU-08: Context completeness: declared iOS/Android contexts are not tested on device
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25022 §8.6.2 (CCm-1-G)
- **Evidence:** tests run in Jest (jest-expo, `app/package.json:43-48`) and in Chromium on the web export (`e2e/playwright.config.ts`, 390×844 viewport only). No iOS or Android device or simulator runs, no dark-mode test, and no landscape test (NFR-30).
- **Recommendation:** add Detox or Maestro runs on iOS and Android, including dark mode and large-font configurations.
- **Trade-offs:** CI cost.

### [LOW] QM-01: Quality requirements mostly qualitative
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25002 §8.2.2
- **Evidence:** in `workoutapp_requirementsdocument.md` §4.2–4.3, NFR-8 says "a few seconds", NFR-9 "instant", NFR-10 "quickly" and NFR-16 "high availability", with no numeric targets.
- **Recommendation:** quantify them, e.g. cold start ≤3 s on a reference device, set write ≤100 ms at 5 years of history, and an availability SLO.
- **Trade-offs:** none identified.

### [LOW] QM-03: Evaluation techniques limited to functional testing and type checks (also QM-04)
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25002 §7.1, §8.2.4, §8.2.5
- **Evidence:**
  - Present: unit tests (vitest, jest), API integration tests (supertest), browser e2e (Playwright) and `tsc`.
  - Absent: SAST, SCA, DAST, load testing, automated accessibility checks, and any metric definitions or dashboards.
  - Supporting citations: SEC-A05.6, SEC-A03.2, `ci.yml:12-14`.
- **Recommendation:** map a technique to each characteristic (SAST/SCA for security, a load test for NFR-10, axe/RN a11y lint for NFR-6) and track the results.
- **Trade-offs:** CI time.

### [LOW] QM-06: No prioritisation of quality characteristics or recorded trade-offs
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25002 §7.1, §7.4
- **Evidence:** the requirements prioritise FRs (Must/Should/Could) but not NFRs. Trade-offs appear only in scattered code comments (e.g. `app.ts:103` "shortcut", `ExerciseSearchList.tsx:15`).
- **Recommendation:** rank the characteristics for this context (e.g. reliability/NFR-13 and security/privacy first, then interaction capability) and log trade-offs as ADRs.
- **Trade-offs:** none identified.

### [INFO] SEC-A01.3: Positive: per-user data isolation is consistent and tested
- **Evidence:** all record queries are scoped by `user_id` (`src/server/src/app.ts:218-220,248-253,276,291`). The isolation test with identical record ids is at `src/server/src/app.test.ts:173`. Collection names come from an allow-list (`app.ts:233`).

### [INFO] SEC-A05.3: Positive: CSV export guards against formula injection
- **Evidence:** `src/packages/core/src/csv.ts:5-9` prefixes cells starting with `= + - @` and quotes per RFC 4180. Tested in `csv.test.ts`.

### [INFO] PQ-RE.4: Positive: transactional multi-step server writes; local corruption preserved
- **Evidence:** `src/server/src/app.ts:74-77` (`tx` with rollback) is used for reset, password change, sync and deletion. `src/app/src/data/repository.ts:44-48` backs up corrupt values instead of discarding them. The backup procedure is documented at `server/README.md:16`.

## 5. Full checklist
| ID | Name | Status | Severity | Evidence (file:line) or reason |
|---|---|---|---|---|
| SEC-A01.1 | Deny by default | Warning | Low | server/src/app.ts:166-285 per-route `authed`; see §4 |
| SEC-A01.2 | Central access control | Pass | – | server/src/app.ts:123-137 single `authed` middleware reused on all protected routes |
| SEC-A01.3 | Record ownership / IDOR | Pass | – | app.ts:218-220,248-253,291 user_id-scoped; app.test.ts:173 |
| SEC-A01.4 | Token tampering | Pass | – | Opaque 256-bit tokens, hashed server-side, logout deletes (app.ts:20,127-135,166-168); no JWT |
| SEC-A01.5 | CORS minimised | Pass | – | config.ts:6 allow-list required in production; app.ts:83-90 exact match; no credentials (bearer header) |
| SEC-A01.6 | No exposed listings | Pass | – | No `express.static` in server/src/app.ts; API only; dist excluded from scope |
| SEC-A01.7 | Rate limits & failure logging | Warning | Medium | Auth-only limits (app.ts:144,158,173); no failure logging; see SEC-A10.6, SEC-A09.1 |
| SEC-A01.8 | SSRF & CSRF | Pass | – | No server fetch of user URLs; bearer-header auth, no cookies (api.ts:30) |
| SEC-A01.9 | Access-control tests | Pass | – | app.test.ts:57-60 (401s), 173 (isolation), 214 (wrong password) |
| SEC-A02.1 | Repeatable hardening | Warning | Low | No IaC or Dockerfile; see §4 |
| SEC-A02.2 | Minimal platform | Warning | Low | server/package.json:7,23; main.ts:12; see §4 |
| SEC-A02.3 | No default accounts | Pass | – | db.ts schema has no seed data; no credential literals (secret grep) |
| SEC-A02.4 | Central errors, no stack traces | Pass | – | app.ts:298-305 generic messages; stack only in server log |
| SEC-A02.5 | Secure framework settings | Pass | – | No XML parsing; db.ts:8 `foreign_keys = ON`; app.ts:79 x-powered-by off |
| SEC-A02.6 | Security headers & cookies | Warning | Low | app.ts:80-82 partial; no CSP/HSTS; see §4 |
| SEC-A02.7 | No static secrets | Pass | – | Secret grep found none; SMTP_URL from env (mailer.ts:25-27) |
| SEC-A02.8 | Segmentation & config verification | Not verifiable | – | No IaC or network config in the repository; needs deployment review (see SEC-A02.1) |
| SEC-A03.1 | Inventory / SBOM | Warning | Low | package-lock.json present; no SBOM |
| SEC-A03.2 | Vulnerability monitoring | Fail | Medium | ci.yml:12-14; no Dependabot/SCA |
| SEC-A03.3 | Unused/unmaintained components | Pass | – | Likely. Every app/server dependency in the manifests is imported (polyfills.ts, exportFiles.ts, session.ts, Chart.tsx, mailer.ts) |
| SEC-A03.4 | Trusted sources | Pass | – | Default npm registry, lockfile integrity hashes; no `curl \| sh`; setup-local-libs.sh uses signed apt repos |
| SEC-A03.5 | CI/CD hardening | Warning | Low | ci.yml:1-14; see §4 |
| SEC-A03.6 | Update cadence | Warning | Low | No automated update PRs; see SEC-A03.2 |
| SEC-A04.1 | Data classification & minimisation | Pass | – | privacy.json classifies health-related data; server stores only email + hash (db.ts:9) |
| SEC-A04.2 | Transport encryption | Warning | Medium | api.ts:4; main.ts:12; no HSTS; see §4 |
| SEC-A04.3 | Certificate validation | Pass | – | grep `rejectUnauthorized\|verify=False\|InsecureSkipVerify` returned no hits in src (excluding node_modules) |
| SEC-A04.4 | Algorithms & modes | Pass | – | scrypt, SHA-256 for high-entropy token hashing (app.ts:19-22); no MD5/SHA1/ECB |
| SEC-A04.5 | Key management | N/A | – | The app uses no encryption keys |
| SEC-A04.6 | Randomness | Pass | – | randomBytes(32) tokens (app.ts:20); crypto.randomUUID ids (models.ts newId); Math.random only in e2e helper |
| SEC-A04.7 | Password storage | Warning | Low | app.ts:21-22 scrypt N=2^14 |
| SEC-A04.8 | At-rest encryption & caching | Warning | Medium | db.ts:12-14; repository.ts:91; see §4 |
| SEC-A04.9 | Post-quantum readiness | N/A | – | Not a high-risk system under the criterion |
| SEC-A05.1 | Parameterised queries | Pass | – | All `q(...)` use `?` placeholders; app.ts:291 interpolates only a constant table list |
| SEC-A05.2 | OS command/code injection | Pass | – | grep `exec(\|eval\|child_process\|new Function`: only `db.exec` with static SQL |
| SEC-A05.3 | XSS | Pass | – | RN Text escapes; grep `innerHTML\|dangerouslySetInnerHTML` returned no hits |
| SEC-A05.4 | Server-side validation | Warning | Medium | app.ts:52-63; see §4 |
| SEC-A05.5 | Residual dynamic queries | Pass | – | Collection names allow-listed (app.ts:233); no user-controlled identifiers |
| SEC-A05.6 | Injection testing in CI | Fail | Low | ci.yml:12-14 |
| SEC-A06.1 | Threat modelling | Fail | Low | No threat model; see §4 |
| SEC-A06.2 | Security requirements | Pass | – | Requirements §4.4 NFR-17–23 state security requirements explicitly |
| SEC-A06.3 | Business-logic & state controls | Warning | Medium | No server plausibility ranges; see SEC-A05.4 |
| SEC-A06.4 | Tenant separation | Pass | – | user_id composite PK (db.ts:12-14); app.test.ts:173 |
| SEC-A06.5 | Misuse-case tests | Pass | – | app.test.ts:162,245-281 (malformed content, future timestamps), 81,283-295 (rate limits) |
| SEC-A06.6 | Appropriate mechanisms | Pass | – | Email-token recovery, single use, 30 min (app.ts:172-200); no uploads |
| SEC-A06.7 | Secure SDLC | Not verifiable | – | Needs interview or process evidence; none in the repository |
| SEC-A07.1 | Automated-attack resistance | Warning | Medium | Login limited (app.ts:110-116,158) but no failure logging or alerting; see SEC-A09.1, SEC-A10.6 |
| SEC-A07.2 | MFA | Warning | Low | Absent; no admin role |
| SEC-A07.3 | Password policy | Warning | Medium | app.ts:38-42 |
| SEC-A07.4 | No enumeration | Fail | Medium | app.ts:146 |
| SEC-A07.5 | Session management | Pass | – | New token per login (app.ts:118-122); idle and 90-day absolute expiry (130); revocation (167,196,210); SecureStore on native (session.ts:11-13) |
| SEC-A07.6 | Credential recovery | Pass | – | Hashed single-use reset token (app.ts:178,191); change requires current password (206) |
| SEC-A07.7 | Token audience & scope | N/A | – | Opaque server-side tokens, no JWT/OIDC |
| SEC-A07.8 | Proven identity system | Warning | Medium | Custom auth (app.ts:19-32,118-137) |
| SEC-A08.1 | Verified dependencies | Pass | – | No CDN scripts; lockfile integrity; no remote code download in app or server |
| SEC-A08.2 | Pipeline integrity | Warning | Low | See SEC-A03.5 |
| SEC-A08.3 | Auto-update integrity | N/A | – | No updater (expo-updates not in app/package.json:5-24) |
| SEC-A08.4 | Safe deserialisation | Pass | – | JSON.parse only; synced records are stored as opaque per-user data, not bound to server models |
| SEC-A09.1 | Auditable events logged | Warning | Medium | app.ts:94-99 only; see §4 |
| SEC-A09.2 | Log safety | Pass | – | app.ts:95 "never logs bodies"; mail failure without address (182); dev-only token log (mailer.ts:24) |
| SEC-A09.3 | Parseable format & integrity | Warning | Low | JSON stdout only; client console; see §4 |
| SEC-A09.4 | Monitoring & playbooks | Warning | Low | Nothing in the repository; see SEC-A09.3 |
| SEC-A10.1 | Handle errors at source | Warning | Medium | ActiveWorkoutScreen.tsx:44-50; see §4 |
| SEC-A10.2 | Global exception handler | Warning | Medium | Server app.ts:298-305 present; app lacks an async rejection handler; see SEC-A10.1 |
| SEC-A10.3 | Fail closed | Pass | – | `authed` throws on any missing or expired session (app.ts:126-133); `tx` rollback (74-77) |
| SEC-A10.4 | No sensitive error details | Pass | – | app.ts:300-304 generic codes and messages |
| SEC-A10.5 | Missing params/nulls | Warning | Medium | Finished session without startedAt crashes CSV export (history.ts:10-11); see SEC-A05.4 |
| SEC-A10.6 | Resource limits | Warning | Medium | app.ts:101,144-173,241; see §4 |
| SEC-X01 | Application resilience | Warning | Medium | Client timeout 15 s (api.ts:21), backoff (SyncContext.tsx:37), payload caps; no quotas; see SEC-A10.6 |
| SEC-X02 | Memory management | N/A | – | TypeScript/JS stack (memory-safe) |
| SEC-X03 | AI-generated code | Warning | Low | No policy or review gate in the repository; see §4 |
| ACC-1.1.1 | Non-text Content | Pass | – | Chart.tsx:110 image role + summary label; icon "✕" labelled (ExerciseCard.tsx:109); tab icons null |
| ACC-1.2.1 | Audio/Video-only | N/A | – | No media |
| ACC-1.2.2 | Captions (Prerecorded) | N/A | – | No media |
| ACC-1.2.3 | Audio Description/Alt | N/A | – | No media |
| ACC-1.2.4 | Captions (Live) | N/A | – | No media |
| ACC-1.2.5 | Audio Description | N/A | – | No media |
| ACC-1.3.1 | Info and Relationships | Warning | Low | SettingsScreen.tsx:41,48; see §4 |
| ACC-1.3.2 | Meaningful Sequence | Pass | – | No reverse or absolute reordering (grep `row-reverse\|column-reverse\|position: 'absolute'` returned no hits in screens) |
| ACC-1.3.3 | Sensory Characteristics | Pass | – | Instructions refer to control names (workout.json:26) |
| ACC-1.3.4 | Orientation | Pass | – | app.json:6 `"orientation": "default"` |
| ACC-1.3.5 | Identify Input Purpose | Pass | – | AccountScreen.tsx:73,76,92,150,151,166 autoComplete email/password/new-password |
| ACC-1.4.1 | Use of Color | Pass | – | Button.tsx:36 ✓ marker for selection; Chart.tsx:36-41 marker shapes and dashes; text error messages |
| ACC-1.4.2 | Audio Control | N/A | – | No audio |
| ACC-1.4.3 | Contrast (Minimum) | Fail | Medium | TemplateEditScreen.tsx:50; theme pairs pass |
| ACC-1.4.4 | Resize Text | Warning | Low | Chart.tsx:97-100 fixed SVG text |
| ACC-1.4.5 | Images of Text | Pass | – | No raster text; only icon/splash assets (app.json:7) |
| ACC-1.4.10 | Reflow | Not verifiable | – | Set row (ExerciseCard.tsx:87-111) is non-wrapping; needs rendering at 320 px and large font |
| ACC-1.4.11 | Non-text Contrast | Pass | – | Borders 4.35–5.98:1; used chart slots 0–1 are ≥3.2:1 (Chart.tsx:27); slot 2 unused |
| ACC-1.4.12 | Text Spacing | Not verifiable | – | Needs web rendering with a spacing override |
| ACC-1.4.13 | Content on Hover/Focus | N/A | – | No tooltips or popovers |
| ACC-2.1.1 | Keyboard | Pass | – | Likely. All actions are Pressable/Button (focusable on web); no gesture-only features; reorder via buttons |
| ACC-2.1.2 | No Keyboard Trap | Pass | – | Only native Alert / window.confirm dialogs (confirmAction.ts:6-12) |
| ACC-2.1.4 | Character Key Shortcuts | N/A | – | No key handlers (grep `keydown\|onKeyPress` returned no hits) |
| ACC-2.2.1 | Timing Adjustable | Pass | – | No UI time limits; rest timer informational and adjustable (ActiveWorkoutScreen.tsx:145-147) |
| ACC-2.2.2 | Pause, Stop, Hide | Pass | – | Likely. Rest timer can be skipped or disabled (ActiveWorkoutScreen.tsx:139,147); elapsed clock is essential |
| ACC-2.3.1 | Three Flashes | Pass | – | No animations found (grep `Animated` returned no hits in app/src) |
| ACC-2.4.1 | Bypass Blocks | Not verifiable | – | Web landmarks need rendered DOM inspection |
| ACC-2.4.2 | Page Titled | Pass | – | RootNavigator.tsx:33-64 titles per screen |
| ACC-2.4.3 | Focus Order | Pass | – | Likely. No tabIndex usage; navigation library manages focus |
| ACC-2.4.4 | Link Purpose | Pass | – | Descriptive labels, e.g. history.json:6,18 |
| ACC-2.4.5 | Multiple Ways | Not verifiable | – | Needs a navigation-path inventory of the running web app |
| ACC-2.4.6 | Headings and Labels | Pass | – | Descriptive i18n labels (workout.json, settings.json) |
| ACC-2.4.7 | Focus Visible | Not verifiable | – | No `outline` overrides in source; RN-web focus ring needs rendering |
| ACC-2.4.11 | Focus Not Obscured | Not verifiable | – | Bottom tab bar overlap needs rendering |
| ACC-2.5.1 | Pointer Gestures | Pass | – | grep `PanResponder\|Gesture` returned no hits |
| ACC-2.5.2 | Pointer Cancellation | Pass | – | onPress only; grep `onPressIn` returned no hits |
| ACC-2.5.3 | Label in Name | Fail | Medium | ExerciseCard.tsx:107-108; workout.json:34-36,56-59 |
| ACC-2.5.4 | Motion Actuation | N/A | – | No motion APIs |
| ACC-2.5.7 | Dragging Movements | Pass | – | Move up/down buttons (ExerciseCard.tsx:61-63; TemplateEditScreen.tsx:85-86) |
| ACC-2.5.8 | Target Size | Pass | – | Button.tsx:44 minHeight/minWidth 48; pressables minHeight 48 (SessionDetailScreen.tsx:53, AccountScreen.tsx:14) |
| ACC-3.1.1 | Language of Page | Not verifiable | – | Web `<html lang>` is in the excluded build output; native follows OS |
| ACC-3.1.2 | Language of Parts | N/A | – | English only |
| ACC-3.2.1 | On Focus | Pass | – | No onFocus handlers (grep) |
| ACC-3.2.2 | On Input | Pass | – | onChangeText saves without context change |
| ACC-3.2.3 | Consistent Navigation | Pass | – | Single Tab.Navigator (RootNavigator.tsx:68-79) |
| ACC-3.2.4 | Consistent Identification | Pass | – | Shared Button component and shared i18n keys (common.delete) |
| ACC-3.2.6 | Consistent Help | N/A | – | No help mechanism provided (see PQ-IC.7) |
| ACC-3.3.1 | Error Identification | Warning | Low | TextField.tsx:21; see §4 |
| ACC-3.3.2 | Labels or Instructions | Pass | – | Visible label on every TextField (TextField.tsx:14) |
| ACC-3.3.3 | Error Suggestion | Pass | – | workout.json:45-46 "Enter a number, e.g. 62.5." |
| ACC-3.3.4 | Error Prevention (Data) | Pass | – | Account deletion needs password + confirm (AccountScreen.tsx:115-119); history delete confirm (SessionDetailScreen.tsx:35) |
| ACC-3.3.7 | Redundant Entry | Pass | – | Email retained in reset mode (AccountScreen.tsx:73); previous sets prefilled |
| ACC-3.3.8 | Accessible Authentication | Pass | – | No paste blocking; autoComplete password (AccountScreen.tsx:76) |
| ACC-4.1.2 | Name, Role, Value | Warning | Low | RangeSelector.tsx:11-12 |
| ACC-4.1.3 | Status Messages | Warning | Low | Android/web only live regions; see ACC-3.3.1 |
| PQ-FS.1 | Functional completeness | Warning | Low | NFR-20, NFR-35, TR-12 missing |
| PQ-FS.2 | Functional correctness | Pass | – | 79 core tests incl. prediction/stats/sync (core vitest run) |
| PQ-FS.3 | Functional appropriateness | Not verifiable | – | Needs users |
| PQ-PE.1 | Time behaviour | Fail | Medium | repository.ts:83-92; ExerciseCard.tsx:90-96 |
| PQ-PE.2 | Resource utilisation | Warning | Medium | Whole dataset serialised per write; see PQ-PE.1 |
| PQ-PE.3 | Capacity | Warning | Medium | No per-user quota; single-value storage limit; see PQ-PE.1, SEC-A10.6 |
| PQ-CO.1 | Co-existence | Pass | – | PORT/DB_PATH configurable (config.ts:9-10) |
| PQ-CO.2 | Interoperability | Warning | Low | server/README.md:7; unversioned |
| PQ-IC.1 | Appropriateness recognisability | Pass | – | app/README.md:1-4 states purpose and platforms |
| PQ-IC.2 | Learnability | Pass | – | Empty-state guidance (workout.json:4,26); e2e journey covers NFR-3 |
| PQ-IC.3 | Operability | Fail | Medium | Follows ACC-2.5.3 |
| PQ-IC.4 | User error protection | Warning | Low | ExerciseCard.tsx:109; TemplateEditScreen.tsx:87 |
| PQ-IC.5 | User engagement | Not verifiable | – | Needs user study |
| PQ-IC.6 | Inclusivity | Fail | Medium | Follows Category B Fails (ACC-1.4.3, ACC-2.5.3); i18n structure present (i18n/index.ts) |
| PQ-IC.7 | User assistance | Warning | Low | No help screen |
| PQ-IC.8 | Self-descriptiveness | Pass | – | Actionable messages (workout.json:45-46; app.ts error messages) |
| PQ-RE.1 | Faultlessness | Warning | Low | ci.yml:1 inactive |
| PQ-RE.2 | Availability | Not verifiable | – | /api/health exists (app.ts:141); needs ops data |
| PQ-RE.3 | Fault tolerance | Pass | – | Timeout + abort (api.ts:21-37); offline-first; retry (SyncContext.tsx:110-114) |
| PQ-RE.4 | Recoverability | Pass | – | tx (app.ts:74-77); backup doc (server/README.md:16); corrupt-data backup (repository.ts:44-48) |
| PQ-SEC.1 | Confidentiality | Warning | Medium | Roll-up: SEC-A04.2, A04.8, A01.1 |
| PQ-SEC.2 | Integrity | Fail | Low | Roll-up: SEC-A05.6 Fail; A05.4 Warning |
| PQ-SEC.3 | Non-repudiation | Warning | Medium | Roll-up: SEC-A09.1, A09.3 |
| PQ-SEC.4 | Accountability | Warning | Medium | Roll-up: SEC-A09.1 |
| PQ-SEC.5 | Authenticity | Fail | Medium | Roll-up: SEC-A07.4 Fail; A07.3, A07.8 |
| PQ-SEC.6 | Resistance | Warning | Medium | Roll-up: SEC-A10.6, A07.1, X01 |
| PQ-MA.1 | Modularity | Pass | – | core / server / app workspaces; core shared, no cycles (core has no app/server imports) |
| PQ-MA.2 | Reusability | Pass | – | mergeRecords and exportWorkoutsCsv reused by app and server (app.ts:4; syncService.ts:1) |
| PQ-MA.3 | Analysability | Warning | Low | e2e/README.md:12 stale; no ADRs |
| PQ-MA.4 | Modifiability | Warning | Low | No linter config |
| PQ-MA.5 | Testability | Pass | – | DI of db/mailer/now (app.ts:9), storage (AppDataContext), api/sessionStore (SyncContext.tsx:42) |
| PQ-FL.1 | Adaptability | Pass | – | Env config (config.ts; EXPO_PUBLIC_API_URL) |
| PQ-FL.2 | Scalability | Warning | Low | app.ts:103-104 in-process limiter; SQLite |
| PQ-FL.3 | Installability | Pass | – | src/README.md, app/README.md, server/README.md, e2e/README.md with lockfile |
| PQ-FL.4 | Replaceability | N/A | – | No product being replaced |
| PQ-SA.1 | Operational constraint | N/A | – | No hazardous control; prediction disclaimed as not medical advice |
| PQ-SA.2 | Risk identification | N/A | – | As above |
| PQ-SA.3 | Fail safe | N/A | – | As above |
| PQ-SA.4 | Hazard warning | N/A | – | As above |
| PQ-SA.5 | Safe integration | N/A | – | As above |
| QIU-01 | Context of use described | Warning | Low | Requirements §2.2-2.3 partial |
| QIU-02 | Effectiveness measurable | Warning | Low | journey.spec.ts defines tasks; no measurement |
| QIU-03 | Efficiency measurable | Warning | Low | See QIU-02 |
| QIU-04 | Satisfaction measurable | Not verifiable | – | No feedback mechanism in the repository; "no analytics" policy |
| QIU-05 | Freedom from economic risk | N/A | – | Free app, no money flows (requirements §2.4) |
| QIU-06 | Health & safety risk | N/A | – | Follows PQ-SA (N/A) |
| QIU-07 | Environmental risk | Not verifiable | – | No energy target (NFR-11 qualitative) |
| QIU-08 | Context completeness | Warning | Low | No native-device tests |
| QIU-09 | Flexibility | Pass | – | kg/lb (SettingsScreen.tsx:43-44); i18n structure (i18n/index.ts) |
| QIU-10 | Measures operationalised | N/A | – | No QiU reports in the repository |
| QM-01 | Quality requirements defined | Warning | Low | NFR-8–10,16 qualitative |
| QM-02 | Quality engineered into design | Pass | – | NFR IDs traced in code, e.g. SyncContext.tsx:35, syncService.ts:35, session.ts:15 |
| QM-03 | Multiple techniques | Warning | Low | Functional + typecheck only |
| QM-04 | Measures traceable | Warning | Low | No metric definitions; see QM-03 |
| QM-05 | Tailoring documented | N/A | – | Project does not tailor a quality model |
| QM-06 | Priorities & trade-offs | Warning | Low | NFRs unprioritised |
| QM-07 | Quality management loop | Not verifiable | – | Needs issue-tracker or metric history |

## 6. Not verifiable items and evidence needed
| ID | What is needed to decide |
|---|---|
| SEC-A02.8 | Deployment/IaC review: network segmentation, security groups, storage permissions, config scanning |
| SEC-A06.7 | Interview on SDLC, secure-design patterns and AppSec involvement |
| ACC-1.4.10 | Render the web export and native screens at 320 CSS px and at 200 % font scale; check the set-logging row |
| ACC-1.4.12 | Web rendering with a text-spacing bookmarklet |
| ACC-2.4.1 | Inspect the rendered web DOM for landmarks or a skip mechanism |
| ACC-2.4.5 | Inventory navigation paths in the running app |
| ACC-2.4.7 | Keyboard walk-through of the web build for a visible focus indicator |
| ACC-2.4.11 | Keyboard walk-through checking that the bottom tab bar does not hide focused controls |
| ACC-3.1.1 | Inspect the generated `index.html` `lang` attribute (build output was excluded) |
| PQ-FS.3 | Usability testing with gym-goers (Acceptance criterion 5) |
| PQ-IC.5 | User engagement study |
| PQ-RE.2 | Production uptime and SLO data; deployment redundancy |
| QIU-04 | Satisfaction questionnaire (e.g. SUS/SEQ) results |
| QIU-07 | Battery/data measurements during a workout against a target (NFR-11) |
| QM-07 | Issue tracker, defect and vulnerability trend data |
| (also) PQ-PE.1 confirmation | On-device timing of set logging with a multi-year synthetic dataset; Android AsyncStorage size behaviour |
| (also) SEC-A03.2 state | `npm audit --omit=dev` or OSV scan (not run: external call) |

## 7. Limitations
- **Static review only.** No runtime, DAST, penetration, load, assistive-technology (VoiceOver/TalkBack/Voice Control) or user testing was performed.
- **Tests run in this audit (offline):**
  - `packages/core` vitest: 10 files, 79/79 passed.
  - `server` vitest: 2 files, 34/34 passed.
  - `app` jest: 11 suites, 98/98 passed on the first run.
  - `npm run typecheck` (all workspaces): exit 0.
- **e2e:** the Playwright suite (5 specs) was not run, as instructed. Its 5/5 pass is cited as reported by the requester, not verified.
- **`npm audit`:** not run, because it contacts the npm registry. The dependency vulnerability status is unknown.
- **OWASP coverage:** the OWASP Top 10 is a minimum awareness baseline, not a complete standard. Neither tools nor this review can claim full coverage. Insecure Design (A06) and logging/monitoring (A09) in particular need interviews and incident-response review.
- **Quality in use:** ISO/IEC 25022 measures need representative users in a realistic context of use. Category D therefore assesses readiness to measure, not actual quality in use.
- **Mobile-specific risks:** OWASP Mobile Top 10 (named in NFR-23) is outside these criteria and was not evaluated, apart from where it overlaps (token storage, transport).
- **Excluded from review:** `node_modules`, `app/dist`, `app/.expo`, `e2e/.deps`, `e2e/test-results`, `server/data`, and the contents of `package-lock.json`.
- **Native assumptions:** WCAG criteria on native screens were judged from RN accessibility props. Platform behaviour (e.g. iOS handling of `accessibilityLiveRegion`, the default text colour, Android AsyncStorage limits) comes from known framework behaviour and is marked Likely where it decides the outcome.
