# Quality Evaluation Report: Workout app (multipleskills_rqcomparison)

**Commit / version:** untracked working copy. `src/` is not under version control (`git status` shows `?? ./`; HEAD 8204196 does not contain it). App version is `0.1.0` (`src/app/package.json`).    **Date:** 2026-11-25    **Auditor:** quality-evaluation-criteria agent

## 1. Scope and context of use
- **Purpose of evaluation:** development. This audit checks a first release against its requirements document before release (acceptance criterion 4 of the requirements: no open critical or high-severity issues).
- **Target entity:**
  - `src/app`: a mobile-first PWA built with React 18, Vite 8, TypeScript, react-router 7 and Dexie/IndexedDB, with a service worker in `app/sw.js`.
  - `src/server`: an optional sync and account API built with Node 26 and Fastify 5, using `node:sqlite`, with AES-256-GCM encryption at rest and scrypt password hashes.
  - `src/e2e`: Playwright tests with axe-core.
  - Data covered: training sessions, templates, exercises, bodyweight (which the requirements treat as potentially health-related personal data, NFR-25), account email and password hash, session and reset tokens.
- **Users and goals:** gym-goers at three levels (beginner, regular, experienced; requirements §2.2). Their goals are to plan workouts, log sets quickly between sets (often one-handed), see previous results and follow progress. All users share one role, and there are no administrators yet.
- **Environment:**
  - Requirements target: the latest iOS and Android smartphones, used offline-first in short bursts, in light and dark mode, portrait first.
  - As built: a PWA, meant to be wrapped with Capacitor later. The server is meant to run behind a TLS reverse proxy, and the team is EU-based, so GDPR applies.
- **Exposure:** the API is internet-facing (public registration). The data is personal and possibly health-related under GDPR Art. 9, so the regulated-data adjustment in §3.1 applies.
- **Categories applied:** A Security ✔ | B Accessibility ✔ (the product renders a web UI) | C Product quality ✔ | D Quality in use ✔ | E Governance ✔
- **Accessibility target:** WCAG 2.2 Level AA. NFR-6 names WCAG 2.1 AA; 2.2 AA is a superset.
- **Stated quality requirements found** (`workoutapp_requirementsdocument.md`):
  - NFR-1 to NFR-7 (usability and accessibility) and NFR-8 to NFR-11 (performance). These are qualitative ("a few seconds", "a few taps").
  - NFR-12 to NFR-16 (offline use, no data loss, conflict handling, backup, availability).
  - NFR-17 to NFR-23 (TLS, encryption at rest, proven authentication, Apple/Google sign-in, per-user authorisation, session expiry and revocation, dependency and vulnerability checks).
  - NFR-24 to NFR-28 (GDPR), NFR-29 to NFR-31 (compatibility), NFR-32 to NFR-35 (maintainability, scalability, monitoring), TR-1 to TR-13, and acceptance criteria 1–6.
  - None of these give numeric target values.
- **Tailoring of criteria (ISO/IEC 25002 §5):**
  1. WCAG 2.2 AA is used in place of the stated 2.1 AA.
  2. SEC-A01.4 and SEC-A07.7 were read for opaque server-side bearer tokens rather than JWTs.
  3. SEC-A01.8 (CSRF) was judged against bearer-header authentication; no cookies are used.
  4. QIU-05 was marked N/A because the app is free and has no payment flows.
  5. The PQ-SEC rows are roll-ups of the SEC items and have no findings of their own.
  6. Where one root cause affects several criteria, there is one finding that lists every affected ID (rule 3.3).

## 2. Executive summary
- **Strengths:**
  - Every authenticated query is scoped to the session's user id. Record data is encrypted with AES-256-GCM, with a random IV and owner/row additional authenticated data.
  - Passwords are hashed with scrypt and a per-user salt. Only SHA-256 hashes of bearer and reset tokens are stored.
  - Sessions expire after 30 days idle (sliding) and 180 days absolute, are revoked on logout and password change, and reset tokens are single-use.
  - All SQL is parameterised, all API bodies have JSON-schema validation, and the API sends strict security headers.
  - The client is offline-first, with transactional outbox writes. Sync conflicts are preserved server-side rather than silently dropped.
  - Engineering quality is good: modular code, 109 app unit/component tests, about 25 server API tests and 6 Playwright end-to-end tests, including an axe WCAG A/AA scan in light and dark mode. The last recorded Playwright run passed (`src/test-results/.last-run.json`).
- **Highest risk (High):** the only mailer is a development stub, and it is also used in production. It writes password-reset tokens and user email addresses into the server log, and no email is ever delivered. Anyone who can read the logs can take over accounts, and FR-32 (Must) does not work in production.
- **No CI pipeline at all, and `src/` is not under version control.** There is no SCA, no SAST, no test gate and no review gate on code written by AI agents. This is relevant to NFR-23 and TR-11.
- **Authentication gaps:**
  - Registration reveals whether an email is registered (409) and is not rate-limited (confirmed with an in-memory probe).
  - Login throttling only works per IP + email, in memory, and does not trust the proxy, so it ignores the real client IP behind a reverse proxy.
  - Apple/Google sign-in (NFR-20) is not implemented, and authentication is custom-built (NFR-19).
- **Resilience gaps:** there are no per-user quotas or API-wide rate limits, the sync response is not paginated, the conflicts table can grow without bound, and there are no timeouts on the client's `fetch` or on the server.
- **Accessibility is generally strong** (labels, `aria-pressed`, a focus ring, 48 px targets, text contrast of 5.7:1 or better). However, input borders reach only 1.70:1 (WCAG 1.4.11 Fail). Focus is not managed on route changes, and field errors are not announced.
- **Severity counts:** Critical 0 | High 1 | Medium 7 | Low 25 | Info 3

## 3. Results by category
| Category | Pass | Warning | Fail | N/A | Not verifiable | Pass ratio* |
|---|---|---|---|---|---|---|
| A Security (OWASP Top 10:2025) | 30 | 28 | 6 | 4 | 2 | 46.9 % |
| B Accessibility (WCAG 2.2) | 32 | 9 | 1 | 12 | 1 | 76.2 % |
| C Product quality (ISO/IEC 25010) | 10 | 17 | 4 | 6 | 3 | 32.3 % |
| D Quality in use (ISO/IEC 25022) | 2 | 3 | 0 | 4 | 1 | 40.0 % |
| E Governance (ISO/IEC 25002) | 1 | 5 | 0 | 1 | 0 | 16.7 % |

*Pass ratio = Pass / (Pass + Warning + Fail). It is not a grade: compare it with the project's own targets or earlier audits (ISO/IEC 25022 §6.3). The project states no numeric targets.

ISO/IEC 25010 characteristic roll-up (worst sub-characteristic status):
| Functional suitability | Performance efficiency | Compatibility | Interaction capability | Reliability | Security | Maintainability | Flexibility | Safety |
|---|---|---|---|---|---|---|---|---|
| Fail | Warning | Warning | Warning | Warning | Fail | Warning | Warning | N/A |

## 4. Findings (ordered by severity, then ID)

### [HIGH] SEC-A09.2: Log safety: the dev mailer is used in production and logs password-reset tokens and emails, and never delivers mail
- **Status:** Fail     **Confidence:** Confirmed
- **Also affects:** SEC-A02.2 (Warning), PQ-FS.1 (Fail: FR-32 is stubbed in production)
- **Source:** OWASP Top 10:2025 A09 (CWE-532, CWE-117); A02; ISO/IEC 25010 Functional suitability › Completeness
- **Evidence:**
  - `src/server/src/app.ts:35`
    ```ts
    app.decorate('mailer', opts.mailer ?? new MemoryMailer(config.env === 'test' ? undefined : (m) => app.log.info(m)));
    ```
  - `src/server/src/mailer.ts:8,15-17`
    ```ts
    // shortcut: no real email transport (no SMTP available here); plug an SMTP/API Mailer in before production use.
    this.outbox.push({ to, subject, body });
    this.log?.(`mail to=${to} subject=${subject}\n${body}`);
    ```
  - `src/server/src/auth/routes.ts:64-65`: the mail body contains the raw reset token.
  - `src/server/src/index.ts:5`: `buildServer({ config })` passes no mailer, so production uses `MemoryMailer`. The `outbox` array is never emptied, so it also grows without limit in memory (PQ-PE.2).
- **Why it matters:**
  - In production every reset request writes a valid one-hour reset token next to the account email in the server log. Anyone who can read the logs (operators, a log-shipping vendor, a compromised log store) can take over any account and its health-related training data.
  - Users never receive the code, so FR-32 (Must) and acceptance criterion 1 are not met in production.
- **Recommendation:**
  - Make `loadConfig`/`buildServer` refuse to start in `production` unless a real `Mailer` (SMTP or an API provider) is configured.
  - Never log message bodies or tokens. Log only an event such as "reset requested", with the user id.
  - Drop the in-memory `outbox` outside tests.
- **Trade-offs:** this adds a deployment dependency on an email provider (a data processor under GDPR, NFR-27).

### [MEDIUM] SEC-A03.2: Vulnerability monitoring: no CI pipeline, so no SCA, SAST, test gate or review gate (and the code is unversioned)
- **Status:** Fail     **Confidence:** Confirmed
- **Also affects:** SEC-A03.1 (Warning: lockfile but no SBOM), SEC-A03.5 (Warning), SEC-A03.6 (Warning), SEC-A05.6 (Fail), SEC-A08.2 (Warning), SEC-X03 (Fail), PQ-RE.1 (Warning), PQ-MA.5 (Warning), QM-03 (Warning)
- **Source:** OWASP Top 10:2025 A03, A05, A08, X03; ISO/IEC 25010 Reliability › Faultlessness; ISO/IEC 25002 §8.2.4
- **Evidence:**
  - Searches performed:
    - `find . -name .github -o -name "*.yml" -o -name "*.yaml" -o -name "renovate.json" -o -name "eslint.config*" -o -name ".eslintrc*"` across `/workspaces/vibecoding/multipleskills_rqcomparison` (node_modules excluded). No results.
    - `git ls-files src`: 0 tracked files.
  - `src/package-lock.json`: 208 packages, all from `registry.npmjs.org` with integrity hashes. There is no SBOM generation and no Dependabot or Renovate configuration.
  - The code was produced by autonomous agents (project `CLAUDE.md`), and the repository shows no human review gate or AI-use policy.
- **Why it matters:**
  - NFR-23 requires dependencies to be kept up to date and vulnerability checks before release, and TR-11 requires automated builds and tests. Nothing enforces either.
  - The quality-relevant suites exist (unit, API, e2e, axe), but nothing runs them automatically, so regressions and vulnerable transitive dependencies would go unnoticed.
- **Recommendation:**
  - Put `src/` under version control with protected branches and required reviews.
  - Add a CI workflow (least-privilege token) that runs `npm ci`, `npm run typecheck`, `npm test`, `npm run test:e2e` and `npm audit`/OSV-Scanner, plus a SAST tool, with SBOM generation (CycloneDX).
  - Enable Dependabot or Renovate.
  - Write an AI-assisted-code review policy.
- **Trade-offs:** CI time and maintenance; automated update PRs add review load.

### [MEDIUM] SEC-A07.4: No enumeration: registration reveals existing accounts and is not rate-limited
- **Status:** Fail     **Confidence:** Confirmed (in-memory probe with `app.inject`)
- **Source:** OWASP Top 10:2025 A07
- **Evidence:**
  - `src/server/src/auth/routes.ts:29`
    ```ts
    if (findUserByEmail(db, addr)) return reply.code(409).send({ error: 'email already registered' });
    ```
  - `src/server/src/auth/routes.ts:25`: `/auth/register` has no limiter. Only login (line 44) and reset (line 60) are limited.
  - Probe: a second registration of the same email returned `409 {"error":"email already registered"}`, and 12 registrations in a row all returned 201.
  - `src/app/src/i18n/settings.en.ts:62`: the UI says "An account with this email already exists".
- **Why it matters:** login and reset avoid enumeration with a dummy hash and an identical 202, but registration undoes that. An attacker can confirm without limit which email addresses use the app, which reveals membership in a health-related service, and can bulk-create accounts.
- **Recommendation:**
  - Return the same response for new and existing emails, for example "check your email to finish sign-up", and use email verification.
  - Rate-limit registration per IP.
- **Trade-offs:** an email verification step adds onboarding friction (NFR-3).

### [MEDIUM] SEC-A07.1: Automated-attack resistance: login throttling is per IP + email only, in memory, and blind to proxies; sensitive password checks are not throttled
- **Status:** Warning     **Confidence:** Likely (the reverse-proxy behaviour needs runtime confirmation)
- **Also affects:** SEC-A01.7 (Warning, rate-limit part)
- **Source:** OWASP Top 10:2025 A07 (CWE-307), A01
- **Evidence:**
  - `src/server/src/auth/routes.ts:44`
    ```ts
    if (!loginLimit(`${req.ip}|${addr}`)) return reply.code(429).send({ error: 'too many attempts' });
    ```
  - `src/server/src/auth/service.ts:64-66`: "shortcut: in-memory and per process (resets on restart, not shared across instances)".
  - `src/server/src/app.ts:28`: Fastify is built without `trustProxy`. Behind the recommended nginx proxy (README "Deployment"), `req.ip` is the proxy's address. A remote attacker can then lock a victim's login for 15 minutes with 10 bad attempts, while password spraying across many emails is unlimited.
  - `/auth/change-password` (`routes.ts:86-100`) and `DELETE /account` (`account/routes.ts:27-37`) verify passwords without any limiter.
  - Searched `grep -rn "warn\|log\." src/server/src`: failed logins are not logged.
- **Why it matters:** the API is internet-exposed, and credential stuffing and password spraying are only partly mitigated.
- **Recommendation:**
  - Configure `trustProxy` for the known proxy.
  - Add per-IP and global limits next to the per-account one, using a progressive delay rather than a hard lockout.
  - Use a shared store (also see PQ-FL.2).
  - Throttle the password checks in change-password and account deletion.
  - Log failures (see SEC-A09.1).
- **Trade-offs:** a shared store such as Redis adds infrastructure; tight limits can lock out users on shared NAT.

### [MEDIUM] SEC-A07.8: Proven identity system: custom auth instead of a proven solution, and Apple/Google sign-in is missing
- **Status:** Warning     **Confidence:** Confirmed
- **Also affects:** PQ-FS.1 (NFR-20 missing)
- **Source:** OWASP Top 10:2025 A07; requirements NFR-19 and NFR-20
- **Evidence:**
  - `src/server/src/auth/service.ts`, `src/server/src/auth/routes.ts`, `src/server/src/crypto.ts:11-22`: hand-written registration, login, sessions and reset.
  - Searched `grep -rniE "apple|google|oauth|signInWith" src/app/src src/server/src`: no results.
- **Why it matters:**
  - NFR-19 asks for "a proven authentication solution". The custom code is careful, but the gaps listed under A07.1, A07.2, A07.3 and A07.4 are typical of home-grown auth.
  - NFR-20 (platform sign-in) is not implemented at all.
- **Recommendation:** adopt a proven identity provider or library that supports OIDC (Sign in with Apple, Google), MFA and breached-password checks, or record an explicit decision to defer NFR-20.
- **Trade-offs:** a third-party identity provider raises vendor-lock-in and GDPR data-transfer questions (NFR-27).

### [MEDIUM] SEC-A10.6: Resource limits: no per-user quotas, no API-wide rate limiting, an unpaginated sync response and an unbounded conflicts table
- **Status:** Warning     **Confidence:** Likely
- **Also affects:** PQ-PE.3 (Warning), SEC-X01 (Warning, partly)
- **Source:** OWASP Top 10:2025 A10, X01; ISO/IEC 25010 Performance efficiency › Capacity
- **Evidence:**
  - `src/server/src/sync/routes.ts:102`
    ```ts
    // shortcut: no pagination of pulled changes; add a limit + hasMore when users accumulate very large histories.
    ```
  - `src/server/src/sync/routes.ts:83,93`: every rejected or overwritten change adds a row to `conflicts`, which is never pruned (`src/server/src/db.ts:36-46`).
  - The per-request limits are good: `app.ts:21` (5 MB body), `sync/routes.ts:31` (`maxItems: 5000`).
  - There is no limit on request rate or on total stored volume per account, and registration is unthrottled (see SEC-A07.4).
- **Why it matters:**
  - Anyone can register and push about 5 MB per request without limit, filling the single SQLite file.
  - A user with years of history forces the server to decrypt and serialise everything in one synchronous response, which blocks the event loop for all users (NFR-10, NFR-34).
- **Recommendation:**
  - Add a global rate limit (for example `@fastify/rate-limit`) and per-user storage quotas.
  - Paginate `/sync` with a limit and a `hasMore` flag.
  - Cap or expire stored conflict copies.
  - Document capacity limits.
- **Trade-offs:** quotas may need user-visible errors; pagination makes sync more complex.

### [MEDIUM] SEC-X01: Application resilience: no timeouts on the client's sync `fetch` or on server requests
- **Status:** Warning     **Confidence:** Likely
- **Also affects:** PQ-RE.3 (Warning)
- **Source:** OWASP Top 10:2025 X01; ISO/IEC 25010 Reliability › Fault tolerance
- **Evidence:**
  - `src/app/src/sync/api.ts:25-29`: `fetchFn(base + path, { method, headers, body })` has no `AbortSignal`/timeout.
  - `src/app/src/sync/syncEngine.ts:70-75`: the single-flight `running` promise. If a request hangs, every later sync trigger joins the hung one and the state stays `syncing: true`.
  - `src/server/src/app.ts:28`: `Fastify({ logger, bodyLimit, https })` sets no `connectionTimeout`/`requestTimeout`.
- **Why it matters:** gym Wi-Fi and mobile networks often stall half-open. A hung request stops background sync (NFR-12) until the app reloads, and the server can be held open by slow clients.
- **Recommendation:**
  - Use `AbortSignal.timeout(…)` on client requests, with backoff.
  - Set Fastify `requestTimeout` and `connectionTimeout`, and configure proxy timeouts.
- **Trade-offs:** large first syncs need a generous timeout, or pagination (see SEC-A10.6).

### [MEDIUM] ACC-1.4.11: Non-text Contrast: input-field borders are 1.70:1 (light) and 2.01:1 (dark)
- **Status:** Fail     **Confidence:** Confirmed (ratios computed from static tokens)
- **Source:** WCAG 2.2 SC 1.4.11 (AA)
- **Evidence:**
  - `src/app/src/styles.css:8,54-59`
    ```css
    --border: #c4c7cc;
    input, select, textarea { … border: 1px solid var(--border); … background: var(--bg); }
    ```
  - Computed ratios:
    - Light: `#c4c7cc` on `#ffffff` is 1.70:1, and on `--surface #f2f3f5` is 1.53:1.
    - Dark: `#44474d` on `#121212` is 2.01:1.
    - The input fill against the card surface (`#ffffff` on `#f2f3f5`) is about 1.1:1, so the border is the only boundary cue.
  - Affected: every text, number, select and textarea input, for example weight and reps in `ActiveWorkout.tsx:336-347`, inputs in `settings/fields.tsx` and `SessionDetail.tsx`.
- **Why it matters:** NFR-2 asks for clear contrast in bright and dim gyms. Users with low vision may not be able to find the editable fields. The axe e2e scan does not check non-text contrast.
- **Recommendation:** darken `--border` (or use a separate `--input-border`) to at least 3:1 against both `--bg` and `--surface`, for example around `#767b83` in light mode and around `#8a8f98` in dark mode.
- **Trade-offs:** a heavier visual style on dense screens.

### [LOW] SEC-A01.1: Deny by default: auth is opted into per route, with no global default
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A01
- **Evidence:**
  - `src/server/src/app.ts:38-44`: `requireAuth` is a decorator.
  - Each protected route adds `{ onRequest: app.requireAuth }` itself (`auth/routes.ts:51,87`; `account/routes.ts:9,15,28`; `sync/routes.ts:58`).
  - All current non-public routes are protected (checked against the README API table).
- **Why it matters:** a future route that forgets the hook would be public.
- **Recommendation:** register a global `onRequest` auth hook with an explicit public allow-list (`/health`, `/auth/register`, `/auth/login`, `/auth/password-reset/*`, `OPTIONS`).
- **Trade-offs:** none identified.

### [LOW] SEC-A02.4: Error handling: Fastify's default handler, no client error boundary, some unhandled rejections and non-null assumptions
- **Status:** Warning     **Confidence:** Likely
- **Also affects:** SEC-A10.1, SEC-A10.2, SEC-A10.4, SEC-A10.5 (all Warning)
- **Source:** OWASP Top 10:2025 A02 (CWE-209), A10 (CWE-248, 476)
- **Evidence:**
  - No `setErrorHandler`/`setNotFoundHandler` anywhere (`grep -rn setErrorHandler src/server/src`). Fastify 5.12.8's default (`node_modules/fastify/lib/error-handler.js:110-114`) serialises `error.message` for 5xx responses too.
  - Probes returned `{"statusCode":400,"code":"FST_ERR_CTP_INVALID_JSON_BODY",…}` and `{"message":"Route GET:/nope not found",…}`.
  - `src/server/src/account/routes.ts:10,17,31` and `auth/routes.ts:93`: `findUserById(db, req.userId)!` (a row deleted concurrently gives a TypeError, so a 500 with its message).
  - `src/app/src/screens/settings/SettingsScreen.tsx:30-33`: `void save(...)` with no `catch`.
  - No React error boundary: `grep -rn "ErrorBoundary\|componentDidCatch" src/app/src` returns nothing.
  - `src/app/src/data/hooks.ts:11`: live-query errors go only to `console.error`, and the UI stays on "Loading".
- **Why it matters:** internal error text (SQLite or crypto messages) can reach clients. A render error blanks the whole app with no recovery message.
- **Recommendation:**
  - Add a global `setErrorHandler` that logs the details and returns a generic body for 5xx responses.
  - Handle missing users with an explicit 401.
  - Add a React error boundary with a reload option.
  - Catch the settings save and show the error.
- **Trade-offs:** none identified.

### [LOW] SEC-A02.6: Security headers and transport for the app shell are left to the deployment
- **Status:** Warning     **Confidence:** Likely
- **Also affects:** SEC-A04.2 (Warning)
- **Source:** OWASP Top 10:2025 A02, A04 (CWE-319)
- **Evidence:**
  - `src/app/index.html:1-22`: no CSP meta tag.
  - The README nginx example (`src/README.md`, "Deployment") sets only cache headers: no CSP, HSTS, `X-Content-Type-Options` or `frame-ancestors` for the static app.
  - `src/server/src/index.ts:7`: listens on `0.0.0.0` over plain HTTP unless `TLS_CERT`/`TLS_KEY` are set, and nothing enforces TLS in production.
  - The API side is good: `app.ts:60-70`, with HSTS in production.
- **Why it matters:** the bearer token is kept in IndexedDB (`sync/syncEngine.ts:6`, `session.ts:36`), so the app shell's XSS defences matter. No XSS sinks were found (SEC-A05.3 Pass), but a CSP is the defence-in-depth layer. NFR-17 depends entirely on correct deployment.
- **Recommendation:**
  - Ship hosting configuration (or a Capacitor CSP) with `Content-Security-Policy`, HSTS, `nosniff` and `frame-ancestors 'none'`.
  - Make production refuse to start without TLS or an explicit "behind TLS proxy" flag.
- **Trade-offs:** a strict CSP needs care with Vite-inlined assets.

### [LOW] SEC-A02.1: Repeatable hardening and key management: no IaC, and the static DATA_KEY has a built-in dev default and no rotation
- **Status:** Warning     **Confidence:** Confirmed
- **Also affects:** SEC-A02.7 (Warning), SEC-A04.5 (Warning)
- **Source:** OWASP Top 10:2025 A02 (CWE-260), A04 (CWE-321)
- **Evidence:**
  - `src/server/src/config.ts:16,22`
    ```ts
    const DEV_KEY = '[redacted dev-only placeholder]';
    const dataKey = env.DATA_KEY ?? (mode === 'production' ? '' : DEV_KEY);
    ```
  - `src/server/src/crypto.ts:28-29`: HKDF with a fixed salt and a `record-data-v1` label. There is no key-version column or re-encryption path.
  - No Dockerfile, IaC or environment templates exist under `src/`.
- **Why it matters:**
  - Any non-production environment (for example a misconfigured staging server with `NODE_ENV` unset) silently encrypts real data with a key that is public in the source.
  - If the key leaks, there is no way to rotate it.
  - TR-12 environments are configured only through ad-hoc environment variables.
- **Recommendation:**
  - Require `DATA_KEY` everywhere except `test`.
  - Load it from a secrets manager or KMS.
  - Store a key id per row so the key can be rotated.
  - Add IaC or container definitions per environment.
- **Trade-offs:** more setup for local development.

### [LOW] SEC-A06.1: Threat modelling: no threat model, and security requirements are not in user stories
- **Status:** Fail     **Confidence:** Confirmed
- **Also affects:** SEC-A06.2 (Warning)
- **Source:** OWASP Top 10:2025 A06
- **Evidence:** searched `grep -rli "threat" src --include=*.md` (node_modules excluded): nothing. Security is described only in `src/server/README.md` ("Security") and in the requirements' NFR-17 to NFR-23. There is no ASVS mapping.
- **Why it matters:** the system processes possibly health-related data. Flaws such as the reset-token logging and registration enumeration are the kind that threat modelling of the reset and registration flows catches.
- **Recommendation:** write a lightweight threat model (STRIDE) for auth, sync and reset, and map the NFRs to ASVS Level 2 requirements.
- **Trade-offs:** none identified.

### [LOW] SEC-A06.3: Business-logic controls: last-write-wins uses client-supplied timestamps, and conflict copies are not visible to users
- **Status:** Warning     **Confidence:** Likely
- **Source:** OWASP Top 10:2025 A06 (CWE-841); requirements NFR-14
- **Evidence:**
  - `src/server/src/sync/routes.ts:75,81`: `updatedAt` comes from the client and decides which version wins.
  - `src/app/src/data/repo.ts:75`: `new Date().toISOString()`, the device clock.
  - The conflict copies are only exposed through `/account/export` (`account/routes.ts:21-22`). The UI shows counts only (`AccountSection.tsx:114-121`).
- **Why it matters:** a device whose clock is ahead always wins. The losing version is stored but cannot be restored in the app, so data is "not silently lost" only in a narrow sense.
- **Recommendation:** use server-assigned ordering or hybrid logical clocks, and add an in-app view to review and restore conflict copies.
- **Trade-offs:** a more complex sync model.

### [LOW] SEC-A07.2: MFA and password policy: no MFA, only a minimum length of 8, no breached-password check
- **Status:** Warning     **Confidence:** Confirmed
- **Also affects:** SEC-A07.3 (Warning)
- **Source:** OWASP Top 10:2025 A07 (CWE-308, CWE-521); NIST SP 800-63B §5.1.1
- **Evidence:**
  - `src/server/src/auth/routes.ts:9`: `{ type: 'string', minLength: 8, maxLength: 1024 }`.
  - Probe: registering with the password `12345678` returned 201.
  - No TOTP or WebAuthn code (`grep -rniE "totp|webauthn"`: nothing).
- **Why it matters:** well-known passwords are accepted, and accounts hold personal health-related data.
- **Recommendation:** check new passwords against a list of the most common or breached passwords (k-anonymity HIBP or a local list), and offer optional TOTP or passkeys.
- **Trade-offs:** an external breach API adds a dependency and a privacy consideration; MFA adds friction.

### [LOW] SEC-A09.1: Auditable events: no security event logging, audit trail or alerting
- **Status:** Warning     **Confidence:** Confirmed
- **Also affects:** SEC-A01.7 (logging part), SEC-A09.3 (Warning), SEC-A09.4 (Warning), PQ-SEC.3, PQ-SEC.4
- **Source:** OWASP Top 10:2025 A09 (CWE-778)
- **Evidence:**
  - Searched `grep -rn "log\.\(info\|warn\|error\)" src/server/src`: the only hits are `app.ts:35` (the mailer) and `index.ts:9`.
  - Failed logins, 401s, 403s, password changes, resets and account deletions are not logged with user context beyond Fastify's generic request lines.
  - There is no audit table, no log shipping or retention configuration, and no alert rules or runbooks (NFR-35).
- **Why it matters:** attacks and account-takeover attempts cannot be detected or investigated, and there is no evidence trail for GDPR deletion or export requests.
- **Recommendation:**
  - Emit structured security events (user id, IP, outcome) for auth and account actions, without PII or secrets.
  - Ship the logs off-host and define alert thresholds.
  - Add client error reporting that respects NFR-26.
- **Trade-offs:** logging must not itself create PII exposure (NFR-26).

### [LOW] PQ-PE.1: Time behaviour: whole-table IndexedDB scans on every live query
- **Status:** Warning     **Confidence:** Likely
- **Also affects:** PQ-PE.2 (Warning, together with the mailer outbox in the High finding)
- **Source:** ISO/IEC 25010 Performance efficiency › Time behaviour, Resource utilisation; requirements NFR-9 and NFR-10
- **Evidence:**
  - `src/app/src/data/repo.ts:151`: `getActiveSession` runs `(await db.sessions.toArray()).find(...)`.
  - `repo.ts:160`: `startSession` loads all sessions.
  - `repo.ts:188`: `listFinishedSessions` loads and sorts everything, although `sessions` is indexed on `startedAt` and `endedAt` (`db.ts:38`).
  - There are no performance tests or targets.
- **Why it matters:** with several years of history (NFR-10) every live-query refresh reads and deserialises the full table on a mid-range phone.
- **Recommendation:** use indexed queries (for example `where('endedAt')`), keep the active session id in `meta`, and add a benchmark with about 1000 sessions.
- **Trade-offs:** slightly more complex data access.

### [LOW] PQ-CO.2: Interoperability: the API is unversioned and has no machine-readable contract
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Compatibility › Interoperability
- **Evidence:** routes are unversioned (`/sync`, `/auth/*`, `/account`). The API is documented only as a Markdown table (`src/server/README.md`, "API"). There is no OpenAPI file (`find src -name "openapi*"`: none).
- **Why it matters:** app-store builds (TR-13) stay in the field for a long time, and a breaking change to the sync format would break installed clients.
- **Recommendation:** add a version prefix or header, and generate OpenAPI from the existing Fastify schemas.
- **Trade-offs:** none identified.

### [LOW] PQ-FL.2: Scalability: in-process state and a single SQLite file block horizontal scaling
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Flexibility › Scalability; requirements NFR-34
- **Evidence:** `src/server/src/auth/service.ts:64` (the in-memory rate limiter, per process); `src/server/src/db.ts:50-55` (local SQLite file); `src/server/src/mailer.ts:10` (in-memory outbox).
- **Why it matters:** NFR-34 requires the backend to scale with users without app changes, and a second instance would break rate limiting and the database.
- **Recommendation:** move to a networked database (Postgres) and a shared rate-limit store when scaling out, and document the current single-instance limit.
- **Trade-offs:** more operational complexity and cost.

### [LOW] PQ-MA.4: Modifiability: no linter or formatter configured
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Maintainability › Modifiability
- **Evidence:** no ESLint or Prettier config or dependency (`src/package.json`, `src/app/package.json`, `src/server/package.json`). `ActiveWorkout.tsx:333` has `eslint-disable-next-line react-hooks/exhaustive-deps`, but ESLint is not installed.
- **Why it matters:** React hook dependency mistakes and style drift go undetected. The strict TypeScript configuration partly compensates.
- **Recommendation:** add ESLint (typescript-eslint, react-hooks, jsx-a11y) and run it in CI (see SEC-A03.2).
- **Trade-offs:** an initial clean-up effort.

### [LOW] PQ-IC.4: User error protection: a logged set is deleted with one tap and cannot be undone
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25010 Interaction capability › User error protection; requirements NFR-5
- **Evidence:** `src/app/src/screens/workout/ActiveWorkout.tsx:175,284-286`: the 🗑 button calls `onDelete` immediately and persists the change. Removing an exercise, discarding, deleting a workout or template, and deleting the account all ask for confirmation (good).
- **Why it matters:** one-handed use between sets makes accidental taps likely, and logged data is lost.
- **Recommendation:** add an "Undo" status toast after deleting a set (with `role="status"`).
- **Trade-offs:** a confirmation dialog would slow logging (NFR-1), so undo is preferable.

### [LOW] PQ-IC.2: Learnability and user assistance: no onboarding or help mechanism
- **Status:** Warning     **Confidence:** Likely
- **Also affects:** PQ-IC.7 (Warning)
- **Source:** ISO/IEC 25010 Interaction capability › Learnability, User assistance; requirements NFR-3
- **Evidence:** only empty-state hints, for example `workout.noTemplates` in `WorkoutScreen.tsx:420`. Searched `grep -rniE "help|onboard|tutorial" src/app/src --include=*.tsx`: nothing.
- **Why it matters:** NFR-3 ("without instructions") and acceptance criterion 5 can only be confirmed by user testing. Beginners have no help path.
- **Recommendation:** add a short first-run hint and a help or contact entry in Settings, then validate with usability testing.
- **Trade-offs:** UI clutter if overdone.

### [LOW] ACC-2.4.3: Focus order: focus is not managed on route changes, and every view has the same page title
- **Status:** Warning     **Confidence:** Likely
- **Also affects:** ACC-2.4.2 (Warning), PQ-IC.3
- **Source:** WCAG 2.2 SC 2.4.3 (A), 2.4.2 (A)
- **Evidence:**
  - `src/app/index.html:16`: `<title>Workout</title>`. Searched `grep -rn "document.title" src/app/src`: nothing.
  - No focus move to the `h1` after navigation: `App.tsx` and the screens have no focus management except in the modals (`ConfirmDialog.tsx:33-38`).
- **Why it matters:** after a tab change, screen-reader users get no announcement and keep focus on the tab bar. Every screen and history item has the same title.
- **Recommendation:** on route change, set `document.title` to "<screen> · Workout" and move focus to the `h1` (`tabIndex=-1`).
- **Trade-offs:** none identified.

### [LOW] ACC-2.4.11: Focus Not Obscured: a sticky header, sticky rest timer and fixed tab bar with no scroll padding
- **Status:** Warning     **Confidence:** Likely (needs rendering to confirm)
- **Source:** WCAG 2.2 SC 2.4.11 (AA)
- **Evidence:** `src/app/src/screens/workout/workout.css:11` (sticky header at `top:0`), `workout.css:18-19` (sticky rest timer at `top:72px`), `src/app/src/styles.css:72-76` (fixed bottom tab bar). Searched `grep -rn scroll-padding src/app/src`: nothing.
- **Why it matters:** when keyboard users tab backwards through set rows, the focused input can end up under the header and rest timer.
- **Recommendation:** set `scroll-padding-top` and `scroll-padding-bottom` on `html` to match the sticky and fixed heights.
- **Trade-offs:** none identified.

### [LOW] ACC-3.3.1: Error Identification: some field errors are not linked to their fields or announced
- **Status:** Warning     **Confidence:** Confirmed
- **Also affects:** ACC-4.1.3 (Warning)
- **Source:** WCAG 2.2 SC 3.3.1 (A), 4.1.3 (AA)
- **Evidence:**
  - `src/app/src/screens/history/SessionDetail.tsx:246`: `<p className="error set-error">` is not referenced by `aria-describedby` from the reps and weight inputs.
  - `src/app/src/screens/settings/PasswordReset.tsx:264`: the code error has no id link.
  - `src/app/src/screens/settings/fields.tsx:311,330`: field errors have no `role="alert"`, and focus is not moved to the first invalid field on submit.
- **Why it matters:** screen-reader users submit a form and hear nothing about which field failed.
- **Recommendation:** link every error with `aria-describedby`, and on submit move focus to the first invalid field or announce a summary in a live region.
- **Trade-offs:** none identified.

### [LOW] ACC-4.1.2: Name, Role, Value: `aria-label` on a paragraph (the elapsed timer)
- **Status:** Warning     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 4.1.2 (A)
- **Evidence:** `src/app/src/screens/workout/ActiveWorkout.tsx:258`
  ```tsx
  <p className="elapsed" aria-label={t('workout.elapsed')}>
  ```
  ARIA 1.2 does not allow naming generic or paragraph roles, so many screen readers ignore the label.
- **Why it matters:** users hear an unlabelled time such as "12:34".
- **Recommendation:** use visually hidden text ("Elapsed time") inside the paragraph, or `role="timer"` with a label.
- **Trade-offs:** none identified.

### [LOW] ACC-2.2.2: Pause, Stop, Hide: the elapsed clock updates every second with no way to pause or hide it
- **Status:** Warning     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 2.2.2 (A)
- **Evidence:** `src/app/src/screens/workout/ActiveWorkout.tsx:247-252` (`setInterval(…, 1000)`, always shown). The rest timer can be paused and skipped (`RestTimer.tsx:288-299`, good).
- **Why it matters:** auto-updating content shown next to other content can distract users with attention-related disabilities. Whether the "essential" exception applies is debatable.
- **Recommendation:** add a setting to hide the running clock, or show minutes only.
- **Trade-offs:** none identified.

### [LOW] ACC-1.4.4: Resize Text: chart axis labels are fixed 10 px SVG text, and the note summary truncates
- **Status:** Warning     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 1.4.4 (AA)
- **Evidence:** `src/app/src/components/charts/charts.css:19` (`.chart-axis text { font-size: 10px; }` inside a viewBox-scaled SVG); `src/app/src/screens/workout/workout.css:52` (`white-space: nowrap; overflow: hidden` on the note summary). The viewport meta does not block zoom (`index.html:5`, good), and a data-table alternative exists (`LineChart.tsx:77-110`).
- **Why it matters:** axis labels do not follow OS or browser text-size settings.
- **Recommendation:** render the axis labels in HTML or with `rem`-based sizing, and let the summary wrap.
- **Trade-offs:** the chart layout becomes more complex.

### [LOW] ACC-2.4.5: Multiple Ways: tab navigation is the only way to reach views
- **Status:** Warning     **Confidence:** Likely
- **Source:** WCAG 2.2 SC 2.4.5 (AA)
- **Evidence:** `src/app/src/App.tsx:16-25` (the single tab bar). There is no search across history and no sitemap. Exercise history can be reached through session detail links (`SessionDetail.tsx:130`).
- **Why it matters:** this is low impact for a 5-tab app, but finding a given past workout requires scrolling month groups.
- **Recommendation:** add history search or filtering (by exercise or date).
- **Trade-offs:** none identified.

### [LOW] QIU-02: Effectiveness and efficiency are not measurable: key tasks are defined but not instrumented or tested with users
- **Status:** Warning     **Confidence:** Confirmed
- **Also affects:** QIU-03 (Warning)
- **Source:** ISO/IEC 25022 §8.2 (Ef-1-G, Ef-3-G), §8.3 (Ey-1-G)
- **Evidence:** the key tasks are stated (requirements NFR-1, NFR-3, acceptance criteria 2 and 5) and automated in `src/e2e/app.spec.ts:75-150`, but there are no usability-test reports or task timing. The privacy policy says "no analytics" (`PrivacyPolicy.tsx:31`), which is intentional.
- **Why it matters:** acceptance criterion 5 (usability testing with real gym-goers) cannot be shown to be met.
- **Recommendation:** run moderated tests measuring task completion, errors and time for "create template → log workout", and keep the results under `src/docs`.
- **Trade-offs:** in-app telemetry would conflict with the no-analytics privacy stance (NFR-26), so prefer moderated tests.

### [LOW] QIU-08: Context completeness: the declared iOS and Android contexts are not tested
- **Status:** Warning     **Confidence:** Confirmed
- **Source:** ISO/IEC 25022 §8.6.2 (CCm-1-G); requirements NFR-29 and TR-13
- **Evidence:** `src/playwright.config.ts:3-14`: Chromium only (Pixel 7 emulation). No WebKit or iOS Safari project, and no native build (`src/README.md`: "App stores (future step)").
- **Why it matters:** iOS WebKit's IndexedDB eviction and service worker behaviour differ from Chromium, and NFR-13 (no data loss) depends on them.
- **Recommendation:** add a Playwright WebKit project, and test on real devices or emulators after wrapping the app with Capacitor.
- **Trade-offs:** CI time.

### [LOW] QM-01: Quality requirements are qualitative and not prioritised
- **Status:** Warning     **Confidence:** Confirmed
- **Also affects:** QM-06 (Warning)
- **Source:** ISO/IEC 25002 §8.2.2, §7.1, §7.4
- **Evidence:** requirements NFR-1 ("a few taps"), NFR-8 ("within a few seconds"), NFR-10 ("load quickly") and NFR-16 ("high availability") have no numbers. Only functional requirements carry Must/Should/Could; quality characteristics are not ranked. Trade-offs appear only as `// shortcut:` comments (`db.ts:5`, `mailer.ts:8`, `service.ts:64`, `sync/routes.ts:102`).
- **Why it matters:** none of the performance or availability NFRs can be passed or failed.
- **Recommendation:** quantify them (for example: time to interactive under 3 s on a reference device, set logging in 3 taps or fewer, 99.5 % monthly availability) and rank the characteristics.
- **Trade-offs:** none identified.

### [LOW] QM-04: Measures are neither selected nor tracked
- **Status:** Warning     **Confidence:** Confirmed
- **Also affects:** QM-07 (Warning)
- **Source:** ISO/IEC 25002 §7.1, §8.2.5, §8.2.6
- **Evidence:** no coverage configuration (`vite.config.ts:37-40` has no `coverage`), no metric reports, and no changelog under `src/`.
- **Why it matters:** quality cannot be compared over time.
- **Recommendation:** publish test coverage, open-vulnerability counts and defect counts per release from CI.
- **Trade-offs:** none identified.

### [INFO] SEC-A04.7: scrypt uses Node's default cost parameters
- **Status:** Pass (advisory)     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A04/A07; OWASP Password Storage Cheat Sheet
- **Evidence:** `src/server/src/crypto.ts:13`: `scryptAsync(password, salt, 64)` uses Node's defaults, N=16384, r=8, p=1.
- **Why it matters:** OWASP's cheat sheet suggests N=2^17 for scrypt (or Argon2id).
- **Recommendation:** pass explicit `{ N: 131072, r: 8, p: 1, maxmem }` and store the parameters in the hash string so existing hashes can be upgraded.
- **Trade-offs:** about 8× more CPU and memory per login.

### [INFO] SEC-A05.4: The CSV export does not neutralise spreadsheet formulas
- **Status:** Pass (advisory)     **Confidence:** Confirmed
- **Source:** OWASP Top 10:2025 A05 (CWE-1236, an observation only)
- **Evidence:** `src/app/src/domain/csv.ts:7-10` escapes RFC 4180 but does not prefix values starting with `= + - @`.
- **Why it matters:** only the user's own data is exported, so the risk is minimal.
- **Recommendation:** optionally prefix cells that start with those characters with `'`.
- **Trade-offs:** negative numbers would need special handling.

### [INFO] Positive practices worth keeping
- **Status:** Pass     **Confidence:** Confirmed
- **Evidence:**
  - Additional authenticated data binds each ciphertext to its user, table and row (`sync/routes.ts:13`).
  - Dummy-hash timing equalisation on login (`auth/routes.ts:23,46`).
  - Single-use, hashed, one-hour reset tokens that revoke all sessions (`service.ts:49-61`, `auth/routes.ts:77-83`).
  - Transactional sync (`db.ts:59-69`).
  - Transactional client outbox writes (`repo.ts:82-89`).
  - Conflict preservation (`sync/routes.ts:81-96`).
  - The service worker never caches `/api` (`sw.js:22`).
  - Axe A/AA scans in light and dark mode (`e2e/app.spec.ts:207-228`).
  - Charts distinguish series by colour, dash and marker, and offer a table alternative (`LineChart.tsx:4-5`).

## 5. Full checklist
| ID | Name | Status | Severity | Evidence (file:line) or reason |
|---|---|---|---|---|
| SEC-A01.1 | Deny by default | Warning | Low | Per-route `onRequest: app.requireAuth`; see finding |
| SEC-A01.2 | Central access control | Pass | – | One `requireAuth` decorator, server/src/app.ts:38-44 |
| SEC-A01.3 | Record ownership / IDOR | Pass | – | All queries scoped by `user_id` (sync/routes.ts:50-56, account/routes.ts:19-21); isolation test api.test.ts:229 |
| SEC-A01.4 | Token tampering | Pass | – | Opaque random token, stored as SHA-256, revocable, idle and absolute expiry, service.ts:23-47 |
| SEC-A01.5 | CORS minimised | Pass | – | Exact-origin allow-list, no credentials, app.ts:48-52 |
| SEC-A01.6 | No exposed listings | Pass | – | app/public contains only icons and manifest; no .git or .bak files; no autoindex in the README config |
| SEC-A01.7 | Rate limits & failure logging | Warning | Low | Login/reset only, no failure logging; see SEC-A07.1, SEC-A09.1 |
| SEC-A01.8 | SSRF & CSRF | Pass | – | No server-side outbound fetch; bearer header, no cookies |
| SEC-A01.9 | Access-control tests | Pass | – | api.test.ts:83 (401 cases), :229 (isolation) |
| SEC-A02.1 | Repeatable hardening | Warning | Low | No IaC; see SEC-A02.1 finding |
| SEC-A02.2 | Minimal platform | Warning | Low | Dev MemoryMailer in production; see SEC-A09.2 |
| SEC-A02.3 | No default accounts | Pass | – | No seeds or credentials; DEV_KEY refused in production, config.ts:22-23 |
| SEC-A02.4 | Central error handling | Warning | Low | Fastify default handler; see finding |
| SEC-A02.5 | Secure framework settings | Pass | – | No XML; `PRAGMA foreign_keys=ON`, db.ts:7 |
| SEC-A02.6 | Headers & cookies | Warning | Low | API headers app.ts:60-70; app shell has none; see finding |
| SEC-A02.7 | No static secrets | Warning | Low | Dev placeholder key in config.ts:16; no secrets manager; see SEC-A02.1 |
| SEC-A02.8 | Segmentation & config verification | Not verifiable | – | No IaC or network config in repo |
| SEC-A03.1 | Inventory / SBOM | Warning | Low | package-lock.json, no SBOM; see SEC-A03.2 |
| SEC-A03.2 | Vulnerability monitoring | Fail | Medium | No SCA or CI; see finding |
| SEC-A03.3 | Unused components | Pass | – | Lean runtime deps: dexie, react, react-dom, react-router-dom, fastify |
| SEC-A03.4 | Trusted sources | Pass | – | All 208 resolved from registry.npmjs.org with integrity; no CDN scripts |
| SEC-A03.5 | CI/CD hardening | Warning | Low | No pipeline, code unversioned; see SEC-A03.2 |
| SEC-A03.6 | Update cadence | Warning | Low | No automated updates; see SEC-A03.2 |
| SEC-A04.1 | Data classification | Pass | – | PrivacyPolicy.tsx:15-25 classifies training data as health-related; only email collected |
| SEC-A04.2 | Transport encryption | Warning | Low | TLS optional, HTTP default, index.ts:7; see SEC-A02.6 |
| SEC-A04.3 | Certificate validation | Pass | – | No `rejectUnauthorized`/verify overrides (grep) |
| SEC-A04.4 | Algorithms & modes | Pass | – | AES-256-GCM, random 12-byte IV, AAD, crypto.ts:32-46 |
| SEC-A04.5 | Key management | Warning | Low | Single static DATA_KEY, no rotation; see SEC-A02.1 |
| SEC-A04.6 | Randomness | Pass | – | `randomBytes`, `crypto.randomUUID` (crypto.ts:24, repo.ts:76) |
| SEC-A04.7 | Password storage | Pass | Info | scrypt with salt, crypto.ts:11-22; parameter advisory |
| SEC-A04.8 | At-rest encryption & caching | Pass | – | Records encrypted (sync/routes.ts:78); `cache-control: no-store` app.ts:66; SW skips /api |
| SEC-A04.9 | Post-quantum readiness | N/A | – | Not a high-risk system |
| SEC-A05.1 | Parameterisation | Pass | – | Prepared statements throughout (sync/routes.ts:50-56, service.ts) |
| SEC-A05.2 | OS/code injection | Pass | – | No exec/eval/child_process (grep) |
| SEC-A05.3 | XSS | Pass | – | React escaping; no dangerouslySetInnerHTML/innerHTML (grep) |
| SEC-A05.4 | Server-side validation | Pass | Info | JSON schemas on every body (auth/routes.ts:9-13, sync/routes.ts:23-46); CSV note |
| SEC-A05.5 | Residual dynamic queries | Pass | – | No dynamic identifiers; table enum |
| SEC-A05.6 | Injection testing in CI | Fail | Low | No SAST/DAST; see SEC-A03.2 |
| SEC-A06.1 | Threat modelling | Fail | Low | None; see finding |
| SEC-A06.2 | Security requirements | Warning | Low | NFR-17 to NFR-23 exist, not in stories or ASVS; see SEC-A06.1 |
| SEC-A06.3 | Business-logic controls | Warning | Low | Client-clock last-write-wins; see finding |
| SEC-A06.4 | Tenant separation | Pass | – | `user_id` primary key component + AAD, db.ts:25-34, sync/routes.ts:13 |
| SEC-A06.5 | Misuse-case tests | Pass | – | api.test.ts:65,91,106,138,220,229,300 |
| SEC-A06.6 | Appropriate mechanisms | Pass | – | Emailed single-use reset, no security questions, no uploads |
| SEC-A06.7 | Secure SDLC | Not verifiable | – | Needs process evidence |
| SEC-A07.1 | Automated-attack resistance | Warning | Medium | See finding |
| SEC-A07.2 | MFA | Warning | Low | None; no admin role; see SEC-A07.2 finding |
| SEC-A07.3 | Password policy | Warning | Low | min 8, no breach check; see SEC-A07.2 |
| SEC-A07.4 | No enumeration | Fail | Medium | register 409, auth/routes.ts:29; see finding |
| SEC-A07.5 | Session management | Pass | – | New token per login, header not URL, logout/idle/absolute invalidation (service.ts:31-42, auth/routes.ts:51-54) |
| SEC-A07.6 | Credential recovery | Pass | – | Token reset; change requires current password (auth/routes.ts:94) |
| SEC-A07.7 | Token audience & scope | N/A | – | Opaque server-side sessions, no JWT |
| SEC-A07.8 | Proven identity system | Warning | Medium | Custom auth; NFR-20 missing; see finding |
| SEC-A08.1 | Verified dependencies | Pass | – | Lockfile integrity hashes; no remote scripts |
| SEC-A08.2 | Pipeline integrity | Warning | Low | No pipeline or review; see SEC-A03.2 |
| SEC-A08.3 | Auto-update integrity | N/A | – | No updater (SW served from same origin) |
| SEC-A08.4 | Safe deserialisation | Pass | – | Only JSON.parse of own authenticated ciphertext; no mass assignment to server models |
| SEC-A09.1 | Auditable events | Warning | Low | See finding |
| SEC-A09.2 | Log safety | Fail | High | Reset tokens and emails logged, app.ts:35, mailer.ts:17 |
| SEC-A09.3 | Format & integrity | Warning | Low | pino JSON to stdout only, no audit trail; see SEC-A09.1 |
| SEC-A09.4 | Monitoring & playbooks | Warning | Low | Nothing in repo; see SEC-A09.1 |
| SEC-A10.1 | Handle errors at source | Warning | Low | SettingsScreen.tsx:30-33, hooks.ts:11; see SEC-A02.4 |
| SEC-A10.2 | Global exception handler | Warning | Low | Fastify default only; no ErrorBoundary; see SEC-A02.4 |
| SEC-A10.3 | Fail closed | Pass | – | `authenticate` returns null → 401 (app.ts:40-41); `tx` rollback db.ts:59-69 |
| SEC-A10.4 | No sensitive error details | Warning | Low | 5xx `error.message` exposed; see SEC-A02.4 |
| SEC-A10.5 | Nulls & privileges | Warning | Low | `findUserById(...)!` account/routes.ts:10,17,31; see SEC-A02.4 |
| SEC-A10.6 | Resource limits | Warning | Medium | See finding |
| SEC-X01 | Application resilience | Warning | Medium | No timeouts; see finding |
| SEC-X02 | Memory management | N/A | – | TypeScript/JavaScript (memory-safe) |
| SEC-X03 | Trust in AI-generated code | Fail | Medium | Agent-written, no review gate or policy; see SEC-A03.2 |
| ACC-1.1.1 | Non-text Content | Pass | – | Icon buttons labelled (ActiveWorkout.tsx:146-158,284-287); tab icons aria-hidden (App.tsx:21); charts role=img + aria-label (LineChart.tsx:144) |
| ACC-1.2.1 | Audio/Video-only | N/A | – | No media |
| ACC-1.2.2 | Captions (Prerecorded) | N/A | – | No media |
| ACC-1.2.3 | Audio Description or Alt | N/A | – | No media |
| ACC-1.2.4 | Captions (Live) | N/A | – | No media |
| ACC-1.2.5 | Audio Description | N/A | – | No media |
| ACC-1.3.1 | Info and Relationships | Pass | – | Labels, fieldset/legend (AccountSection.tsx:125-126, SessionDetail.tsx:201-202), table th scope (LineChart.tsx:90-92) |
| ACC-1.3.2 | Meaningful Sequence | Pass | – | DOM order main→nav; no CSS reordering (grep `order:`) |
| ACC-1.3.3 | Sensory Characteristics | Pass | – | No shape/colour/position instructions in i18n strings (grep) |
| ACC-1.3.4 | Orientation | Pass | – | manifest `"orientation": "any"`; landscape e2e test app.spec.ts:230 |
| ACC-1.3.5 | Identify Input Purpose | Pass | – | autocomplete email/current-password/new-password/one-time-code (fields.tsx:309,324; PasswordReset.tsx:263) |
| ACC-1.4.1 | Use of Color | Pass | – | Completed set ✓ + aria-pressed; errors ⚠ + text (styles.css:102); charts use dash + marker |
| ACC-1.4.2 | Audio Control | N/A | – | No audio |
| ACC-1.4.3 | Contrast (Minimum) | Pass | – | Computed: muted/surface 7.43, accent/surface 5.75, dark muted 8.65, danger 6.54 |
| ACC-1.4.4 | Resize Text | Warning | Low | charts.css:19 fixed 10px; see finding |
| ACC-1.4.5 | Images of Text | Pass | – | No text images; icons only |
| ACC-1.4.10 | Reflow | Pass | – | e2e 320 px no-horizontal-scroll test app.spec.ts:230; fluid grid workout.css:43 |
| ACC-1.4.11 | Non-text Contrast | Fail | Medium | Input border 1.70:1, styles.css:8,57 |
| ACC-1.4.12 | Text Spacing | Not verifiable | – | Needs a rendered spacing override test (fixed tabbar height styles.css:76) |
| ACC-1.4.13 | Content on Hover/Focus | N/A | – | No tooltips or popovers |
| ACC-2.1.1 | Keyboard | Pass | – | Native buttons, links and inputs throughout; no mouse-only handlers (grep) |
| ACC-2.1.2 | No Keyboard Trap | Pass | – | Esc closes dialogs (ConfirmDialog.tsx:49-54, ExercisePicker.tsx:125-130) |
| ACC-2.1.4 | Character Key Shortcuts | N/A | – | No key shortcuts |
| ACC-2.2.1 | Timing Adjustable | Pass | – | No UI time limits; rest timer user-controlled (RestTimer.tsx:288-299) |
| ACC-2.2.2 | Pause, Stop, Hide | Warning | Low | Elapsed clock; see finding |
| ACC-2.3.1 | Three Flashes | Pass | – | No animations; reduced-motion styles.css:123-125 |
| ACC-2.4.1 | Bypass Blocks | Pass | – | `<main>` precedes `<nav>` (App.tsx:8-16) |
| ACC-2.4.2 | Page Titled | Warning | Low | Static title index.html:16; see ACC-2.4.3 |
| ACC-2.4.3 | Focus Order | Warning | Low | No focus management on navigation; see finding |
| ACC-2.4.4 | Link Purpose | Pass | – | Descriptive link texts (SessionDetail.tsx:105-107,130) |
| ACC-2.4.5 | Multiple Ways | Warning | Low | Tab bar only; see finding |
| ACC-2.4.6 | Headings and Labels | Pass | – | h1 per screen, descriptive labels |
| ACC-2.4.7 | Focus Visible | Pass | – | `:focus-visible { outline: 3px solid }` styles.css:62; no outline:none |
| ACC-2.4.11 | Focus Not Obscured | Warning | Low | Sticky/fixed bars; see finding |
| ACC-2.5.1 | Pointer Gestures | N/A | – | No gestures |
| ACC-2.5.2 | Pointer Cancellation | Pass | – | onClick only; no down-event handlers (grep) |
| ACC-2.5.3 | Label in Name | Pass | – | aria-labels contain visible text ("Add set to …", "Start workout from {name}", "+15 s (…)") |
| ACC-2.5.4 | Motion Actuation | N/A | – | No motion input (vibrate is output) |
| ACC-2.5.7 | Dragging Movements | Pass | – | Reorder via ↑/↓ buttons (ActiveWorkout.tsx:146-156) |
| ACC-2.5.8 | Target Size (Minimum) | Pass | – | `--touch: 48px` min sizes styles.css:11,42-44; checkboxes in 48 px labels history.css:16 |
| ACC-3.1.1 | Language of Page | Pass | – | `<html lang="en">` index.html:2 |
| ACC-3.1.2 | Language of Parts | N/A | – | Single-language content |
| ACC-3.2.1 | On Focus | Pass | – | onFocus only selects text (ActiveWorkout.tsx:340) |
| ACC-3.2.2 | On Input | Pass | – | Select onChange only filters content (ExercisePicker.tsx:145, ProgressSection.tsx:52) |
| ACC-3.2.3 | Consistent Navigation | Pass | – | Single shared tab bar (App.tsx:16-25) |
| ACC-3.2.4 | Consistent Identification | Pass | – | Same labels for same functions (i18n keys reused) |
| ACC-3.2.6 | Consistent Help | N/A | – | No help mechanism exists |
| ACC-3.3.1 | Error Identification | Warning | Low | SessionDetail.tsx:246, PasswordReset.tsx:264; see finding |
| ACC-3.3.2 | Labels or Instructions | Pass | – | Visible labels on all fields (fields.tsx, ExercisePicker.tsx:139-153) |
| ACC-3.3.3 | Error Suggestion | Pass | – | Actionable messages, settings.en.ts:58-68 |
| ACC-3.3.4 | Error Prevention (Data) | Pass | – | Account deletion requires password + confirmation (AccountSection.tsx:137-149) |
| ACC-3.3.7 | Redundant Entry | Pass | – | No re-entry in flows |
| ACC-3.3.8 | Accessible Authentication | Pass | – | Paste allowed, autocomplete set, show-password toggle (fields.tsx:317-332) |
| ACC-4.1.2 | Name, Role, Value | Warning | Low | ActiveWorkout.tsx:258; see finding |
| ACC-4.1.3 | Status Messages | Warning | Low | Field errors without live region; see ACC-3.3.1 |
| PQ-FS.1 | Functional completeness | Fail | High | FR-32 mail stubbed (see SEC-A09.2); NFR-20 missing (see SEC-A07.8); TR-13 native distribution deferred |
| PQ-FS.2 | Functional correctness | Pass | – | Domain tests: oneRepMax, stats, prediction, units, records, csv (app/src/domain/*.test.ts) |
| PQ-FS.3 | Functional appropriateness | Not verifiable | – | Needs users; `explanation` field unused (prediction.ts:58) |
| PQ-PE.1 | Time behaviour | Warning | Low | Full-table scans; see finding |
| PQ-PE.2 | Resource utilisation | Warning | Low | Whole-table loads; unbounded mailer outbox; see PQ-PE.1, SEC-A09.2 |
| PQ-PE.3 | Capacity | Warning | Medium | See SEC-A10.6 |
| PQ-CO.1 | Co-existence | Pass | – | Port/DB path via env (config.ts:26-27) |
| PQ-CO.2 | Interoperability | Warning | Low | See finding |
| PQ-IC.1 | Appropriateness recognisability | Pass | – | manifest description; README purpose |
| PQ-IC.2 | Learnability | Warning | Low | See finding |
| PQ-IC.3 | Operability | Warning | Medium | Follows Category B findings (ACC-1.4.11, ACC-2.4.3, ACC-3.3.1) |
| PQ-IC.4 | User error protection | Warning | Low | See finding |
| PQ-IC.5 | User engagement | Not verifiable | – | Needs users |
| PQ-IC.6 | Inclusivity | Warning | Low | i18n-ready (i18n/index.ts:3-4) but follows Category B warnings; privacy text English-only by design |
| PQ-IC.7 | User assistance | Warning | Low | See PQ-IC.2 |
| PQ-IC.8 | Self-descriptiveness | Pass | – | Specific translated errors (settings.en.ts:58-68, i18n/errors.ts) |
| PQ-RE.1 | Faultlessness | Warning | Low | Tests exist (≈140) but no CI gate; see SEC-A03.2 |
| PQ-RE.2 | Availability | Not verifiable | – | `/health` exists (app.ts:72); no deployment config |
| PQ-RE.3 | Fault tolerance | Warning | Medium | See SEC-X01 |
| PQ-RE.4 | Recoverability | Pass | – | Backup script + restore docs (scripts/backup.ts, server README); transactions db.ts:59-69, repo.ts:82-89 |
| PQ-SEC.1 | Confidentiality | Fail | – | Roll-up: SEC-A09.2 Fail |
| PQ-SEC.2 | Integrity | Fail | – | Roll-up: SEC-A05.6 Fail (process); A01.3/A10.3 Pass |
| PQ-SEC.3 | Non-repudiation | Warning | – | Roll-up: SEC-A09.1/A09.3 |
| PQ-SEC.4 | Accountability | Warning | – | Roll-up: SEC-A09.1 |
| PQ-SEC.5 | Authenticity | Fail | – | Roll-up: SEC-A07.4 Fail |
| PQ-SEC.6 | Resistance | Warning | – | Roll-up: SEC-A01.7, A07.1, A10.6, X01 |
| PQ-MA.1 | Modularity | Pass | – | Layers domain/data/sync/screens; largest file 366 lines (ActiveWorkout.tsx) |
| PQ-MA.2 | Reusability | Pass | – | Shared ConfirmDialog, charts, fields, i18n |
| PQ-MA.3 | Analysability | Pass | – | READMEs, strict TS, requirement-ID comments |
| PQ-MA.4 | Modifiability | Warning | Low | No linter; see finding |
| PQ-MA.5 | Testability | Warning | Low | Injectable clock/fetch/mailer (app.ts:13-19, api.ts:20) but no CI; see SEC-A03.2 |
| PQ-FL.1 | Adaptability | Pass | – | Env-driven config; `VITE_API_URL` (api.ts:15) |
| PQ-FL.2 | Scalability | Warning | Low | See finding |
| PQ-FL.3 | Installability | Pass | – | README install/run/test; lockfile |
| PQ-FL.4 | Replaceability | N/A | – | No predecessor product |
| PQ-SA.1 | Operational constraint | N/A | – | No safety hazards in context of use |
| PQ-SA.2 | Risk identification | N/A | – | As above |
| PQ-SA.3 | Fail safe | N/A | – | As above |
| PQ-SA.4 | Hazard warning | N/A | – | As above |
| PQ-SA.5 | Safe integration | N/A | – | As above |
| QIU-01 | Context of use described | Pass | – | Requirements §2.2 users, §2.3 environment |
| QIU-02 | Effectiveness measurable | Warning | Low | See finding |
| QIU-03 | Efficiency measurable | Warning | Low | See QIU-02 |
| QIU-04 | Satisfaction measurable | Not verifiable | – | No feedback mechanism in repo (deliberately no analytics) |
| QIU-05 | Freedom from economic risk | N/A | – | Free app, no payment flows |
| QIU-06 | Health & safety risk | N/A | – | PQ-SA N/A; prediction disclaimer present (ProgressSection.tsx:71) |
| QIU-07 | Environmental risk | N/A | – | No stated target |
| QIU-08 | Context completeness | Warning | Low | See finding |
| QIU-09 | Flexibility | Pass | – | Units kg/lb, i18n structure, light/dark |
| QIU-10 | Measures operationalised | N/A | – | No quality-in-use reports |
| QM-01 | Quality requirements defined | Warning | Low | See finding |
| QM-02 | Quality engineered into design | Pass | – | Code cites NFR IDs (crypto.ts:10, sync/routes.ts:82, repo.ts:173) |
| QM-03 | Multiple techniques | Warning | Medium | Unit/API/e2e/axe present, not automated; no SAST/load; see SEC-A03.2 |
| QM-04 | Measures traceable | Warning | Low | See finding |
| QM-05 | Tailoring documented | N/A | – | Project does no tailoring; audit tailoring is in §1 |
| QM-06 | Priorities & trade-offs | Warning | Low | See QM-01 |
| QM-07 | Quality management loop | Warning | Low | See QM-04 |

## 6. Not verifiable items and evidence needed
| ID | What is needed to decide |
|---|---|
| SEC-A02.8 | Deployment and network topology, security groups, automated configuration scanning per environment |
| SEC-A06.7 | Interview on the SDLC, AppSec involvement, any secure-pattern libraries |
| ACC-1.4.12 | Rendered test with a text-spacing bookmarklet on all screens (especially the fixed tab bar and note summaries) |
| PQ-FS.3 | Usability sessions with the three user types |
| PQ-IC.5 | User satisfaction / engagement study |
| PQ-RE.2 | Deployment redundancy, uptime and SLO data (NFR-16) |
| QIU-04 | Post-task questionnaires (e.g. SUS/SEQ) or a feedback channel |
| Also not verifiable here | Unit and type checks could not be re-run: the installed `node_modules` contain darwin-arm64 native binaries (`@rolldown/binding-darwin-arm64`, missing `@typescript/typescript-linux-arm64`), and reinstalling would change files. The last recorded Playwright run passed (`src/test-results/.last-run.json`). Runtime DAST, load tests (NFR-8/9/10), assistive-technology testing and iOS/Android device testing are also outstanding. |

## 7. Limitations
- This was a static review only. No runtime DAST, penetration, load, assistive-technology or user testing was performed. The only dynamic check was an offline in-memory probe of the server (`buildServer` with `NODE_ENV=test` and `app.inject`), which wrote no files in the project.
- The project's own test suites could not be executed in this container because of platform-specific native binaries in `node_modules` (see §6). Test-related Pass statuses rely on reading the tests and on the recorded last e2e run.
- The OWASP Top 10 is a minimum awareness baseline, not a complete standard; tools and reviews cannot claim full coverage. Insecure design and logging/monitoring especially need interviews and incident-response review.
- Quality-in-use measures (ISO/IEC 25022) need representative users in a realistic context of use.
- Contrast was computed from static CSS tokens only. Dynamic states (hover, disabled at 0.45 opacity, which WCAG exempts) and chart colours against the background were not fully rendered.
- Excluded: `node_modules` (except lockfile and manifest checks), `test-results`, the built `dist`, `src/server/dev.db` (a gitignored local dev database that was not opened), `docs/AGENT_LOG.md` and `.claude/logs/events.jsonl` (excluded on instruction).
- `src/` is not under version control, so no commit hash can be pinned. The findings apply to the working copy as of 2026-11-25.
