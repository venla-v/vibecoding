# Comparison of four agent runs: SKILLESS, ONESKILL, MULTIPLESKILLS, MAXSKILLS

**Sources:** the four `AGENT_LOG.md` files written by the doc-writer observer agent:

- `SKILLESS_AGENT_LOG.md`: run on 2026-11-17, events E#1–E#1669
- `ONESKILL_AGENT_LOG.md`: run on 2026-11-18, events E#1–E#2494
- `MULTIPLESKILLS_AGENT_LOG.md`: run on 2026-11-19, events E#1–E#1658
- `MAXSKILLS_AGENT_LOG.md`: run on 2026-11-24, events E#1–E#2368

All figures below come from the logs' registers: Subagent (3.1), Skill (3.2), Issue (3.3), Human interventions (3.4), Metrics (3.6) and the end-of-session summaries. Where a figure is my own aggregation, for example issue categories counted from the Issue register, the table says so.

**About comparing the numbers.** All four logs use the same template and the same observer agent. Even so, the observer's judgement about what counts as an "issue" differs between runs. MAXSKILLS records deliberate TDD "red" test runs, code-review findings and incomplete features as issues. MULTIPLESKILLS records browser-check observations and timeouts. Raw issue counts therefore measure *what was recorded* as much as *what went wrong*. Section 2 corrects for this where it can.

---

## 0. Summary

| | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|---|
| Skills available | none | superpowers plugin (15 skills, plugin cache) | superpowers, taste-skill, ponytail, playwright-cli (plugins) | superpowers, ponytail, playwright-cli, dataviz, code-review etc. |
| Skill tool calls | 0 | 0 (3 SKILL.md files read via Bash) | 1 | 34 (+6 skill-folder reads) |
| Product built | Expo (React Native) app + Express backend + shared core | Expo app + Express backend + shared core (with SQLite DB layer) | **Web PWA** (React + Vite) + Fastify backend | Expo app + Express backend + shared core |
| Tasks (final numbering) | T-001…T-015 | T-001…T-017 | T-001…T-013 (+PRE-001) | T-001…T-016 |
| Coding/review subagent runs | 13 (all coders) | 15 (14 coders + 1 reviewer) | 11 (all coders) | 17 (15 implementer runs, 1 of them a resume, + 2 reviewers) |
| Maximum parallel coders | 4 | 3 | 3 | 1 (sequential by choice) |
| Wall-clock, build prompt → last event | 2:16:49 | ≈2:35 (two sessions) | 2:11:33 | 2:56:06 |
| Tool calls (excl. observer) | 454 | 604 | 367 | 461 |
| Issues logged (opened/resolved) | 38 / 31 | 56 / 48 | 42 / 39 | 73 / 60 |
| Final automated tests passing | 363 (core 145, backend 58, app 160 incl. 6 HTTP E2E) | 358 (core 143, backend 72, app 143) | 133 unit (app 109, server 24) + 6 Playwright E2E | 211 unit (core 79, server 34, app 98) + 5 Playwright E2E |
| Independent code review | no | yes (1 read-only reviewer) | no | yes (per-task review for T-005 + final whole-branch review) |
| Browser-based testing | no | no | yes (playwright-cli, Playwright E2E, axe, screenshots) | yes (playwright-cli, Playwright E2E) |
| Human prompts | 1 | 2 (same prompt in 2 sessions) | 5 (4 operator questions/requests + build prompt) | 2 (skills question + build prompt) |

---

## 1. Overall workflows and their differences

### 1.1 What all four runs share

All four runs follow the same `CLAUDE.md` protocol, and the observer records the same skeleton in each:

1. **Planning (T-001) by the main agent.** It reads the requirements document (FR-1..35, NFR-1..35, TR-1..13, acceptance criteria AC-1..6), sets priorities (Must/Should/Could, identical in all four), chooses a stack, writes assumptions and a task table to `.claude/logs/notes/`, then calls the doc-writer.
2. **Delegation to `general-purpose` subagents.** CLAUDE.md refers to a `coder.md` agent that does not exist in any of the four projects, so every run delegates coding to `general-purpose` subagents. Coders name themselves "coder" in their notes.
3. **Verification by main after every task or batch.** Main re-runs the tests, typecheck and build itself before it accepts the work.
4. **Asynchronous doc-writer call after every task or batch.** Main ends its turn (`Stop`) while waiting and resumes when the hand-back arrives.
5. **Re-plan notes when scope changes.**
6. **Final verification.** A full test/build run and a per-requirement status list (I = implemented, P = partly, N = not implemented, NV = not verifiable in the container), then a FINAL doc-writer call.

Some decisions came out the same in every run:

- Alternatives rejected: Flutter, native Swift/Kotlin and BaaS (Firebase/Supabase), because they cannot be built or tested offline in the container.
- Sync: last-writer-wins with tombstones and a conflict store.
- Prediction: least-squares (OLS) trend behind a `Predictor` interface.
- e1RM: Epley.
- Charts: own SVG charts, no chart library.
- Apple/Google sign-in, store release (TR-13) and real-device tests: all declared not fully possible or not verifiable.

### 1.2 Workflow per run

**SKILLESS: parallel "core → backend → app" pipeline with strict file ownership**

- Plan: 13 tasks. The architecture is three separate npm projects (`core`, `backend`, `app`) linked via `file:../core`, chosen "so coders can install in parallel without lockfile clashes".
- Main stored shared brief text in scratchpad files outside the project (`common.txt`, later `app-common.txt`) and pointed every coder brief to them.
- Execution in four parallel batches:
  - B-1: T-003 ∥ T-004 ∥ T-005
  - B-2: T-006 ∥ T-007
  - B-3: T-008 ∥ T-009 ∥ T-010 ∥ T-011 (four coders at once)
  - B-4: T-013 ∥ T-014
- Re-plan T-007-R: strict file ownership for the screen batch. Only T-011 may install a package; the exercise picker is owned by T-008; per-area i18n files.
- Re-plan in T-012: main noticed that the acceptance criteria needed the real app client tested against the real backend. It added T-013, an HTTP end-to-end test. Docs moved to T-014; final verification became T-015.
- No reviewer subagent and no browser test. Verification is unit/integration tests plus `expo export` (web and Android).
- Main wrote no notes for batch verifications B-1, B-2 and B-4 (DQ-22/29/53).

**ONESKILL: parallel batches plus an independent security review**

- The prompt named a non-existent `requirements_document.md`. In session 1 the real file read as 0 bytes. The session ended and a second session started with the same prompt.
- Before planning, main read the superpowers `writing-plans` and `verification-before-completion` SKILL.md files from the plugin cache via Bash. The note says the plugin "is not exposed via the Skill tool".
- Architecture: npm workspaces `@gym/core`, `@gym/backend`, `@gym/app`. Notably, the SQLite schema and repositories live in core behind a synchronous `SqlDriver`, so the same code runs on `node:sqlite` in tests and `expo-sqlite` in the app.
- Execution in parallel batches:
  - T-003 ∥ T-004 ∥ T-005
  - T-006 ∥ T-007
  - T-008 ∥ T-009
  - T-010 ∥ T-011
  - T-014 ∥ T-015
  - T-002, T-012, T-013 and T-016 ran alone.
- Main wrote a batch verification note for every batch.
- Only this run used `ScheduleWakeup` as a fallback in case a doc-writer notification never arrived. Five wake-ups fired; most were stale ("That wakeup was out of date…").
- Re-plan in T-007: reordered the app tasks into pairs.
- Re-plan in T-013, adding:
  - T-014: sync recovery after a server restore, found while documenting backups.
  - T-015: an independent read-only review for critical/high bugs (acceptance criterion 4).
  - T-016: fixes for the review findings.
  - T-017: final verification.
- The reviewer found 1 HIGH issue (OAuth pre-account takeover), 3 MEDIUM and 4 LOW. All except one LOW were fixed with regression tests.

**MULTIPLESKILLS: operator setup first, a web PWA, and browser-level verification**

- PRE-001: before the build prompt, the operator asked whether Playwright was visible, had the agent check it, then told it to install the missing Chromium libraries. The agent ran a system-wide `sudo … playwright install-deps chromium`. The operator also asked whether the taste, ponytail and superpowers skills were visible.
- T-001 used the Skill tool once (`superpowers:writing-plans`) and skipped its "save to docs/" and "ask the human" steps.
- **Different product choice.** This is the only run that chose a PWA (React 18 + Vite + Dexie/IndexedDB) with a Fastify server. Expo/React Native was rejected: no phone simulator, fragile web export, and about 7.5 GB of free disk.
- Execution:
  - T-003 ∥ T-004 in parallel.
  - T-005 and T-006 ran alone. A re-plan made T-006 run before the UI batch because it builds the shared `ExercisePicker`; it also set shared-file rules.
  - Then T-007 ∥ T-008 ∥ T-009. Each coder started dev servers and Chromium sessions at the same time, which overloaded the container (load average about 28, Vite start 217 s). T-007 and T-009 took about 32–33 minutes each.
- Browser checks with `playwright-cli` in T-006, T-007, T-009 and T-010.
- T-011 built a Playwright E2E suite (offline PWA, two-device sync, axe accessibility, 320 px layout) using the container's Chromium.
- After T-011, main ran `npm audit` and found 2 moderate react-router advisories. It re-planned a new T-012 (upgrade to react-router v7, for NFR-23 up-to-date dependencies) and made final verification T-013.
- Main wrote no notes for T-003/T-004, T-005, T-006, T-010 or T-011 (DQ-22/28/38/51/57).
- No reviewer subagent.

**MAXSKILLS: skill-driven, sequential implementer loop with reviews**

- Before the build prompt, the operator asked "what skills can you see and use in this project".
- T-001: main invoked `superpowers:brainstorming` and `superpowers:writing-plans`. T-002: it invoked `superpowers:subagent-driven-development` (SDD) and kept a ledger in the scratchpad.
- **Sequential instead of parallel.** The T-001 plan proposed 2-way batches. Main then recorded a ruling in its ledger: "sequential implementers (skill) instead of CLAUDE.md optional parallel batches — avoids file conflicts and 2GB RAM limit". All 15 implementer runs ran one at a time.
- **Model choice per task.** Coders were launched with `model: sonnet` (7 runs), `opus` (8 runs, including both reviews) and `haiku` (1 run, a one-line core fix). This is the only run that mixed models.
- **A main verification note for every task except T-011** (16 main notes, 31 notes in total, against 16–26 notes in the other runs).
- **Review loops.**
  - T-005: main used `requesting-code-review`, which dispatched an opus reviewer. The reviewer found 1 Critical (sync cursor) and 5 Important issues. Main resumed the same implementer with `SendMessage` (the SDD fix-loop) to fix them.
  - T-015: a whole-branch final review found 1 Critical and 4 Important issues. One fix subagent used `receiving-code-review` and fixed all five. Five minor findings were parked.
- **TDD everywhere.** Coders invoked `test-driven-development` 13 times. Their deliberate red runs show up as test-failure issues (section 2).
- Re-plans:
  - T-010: a core `RangeError` bug found by the charts coder became a new task, T-011, fixed by a haiku coder.
  - T-013: the Playwright E2E suite found a real typing bug in the template editor. It became new task T-014. The regression spec was first marked `test.fail()` and flipped to passing in T-014.
  - T-015: the final-review fix wave; final verification became T-016.
- Main admitted coordination slips in its notes: it started the T-012 coder while a doc-writer call was still running (I-45), and twice gave wrong note file names to the doc-writer.

### 1.3 Workflow differences side by side

| Aspect | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|---|
| Pre-build interaction | none | wrong file name in prompt, empty file, session restart | operator Playwright check, system-wide apt install, skills question | operator skills question |
| Planning aids | none | read 2 superpowers SKILL.md files (Bash) | `writing-plans` (Skill tool) | `brainstorming` + `writing-plans` + `subagent-driven-development` (Skill tool) |
| Tasks in first plan → final | T-002..T-014 → T-015 | T-002..T-014 → T-017 | T-002..T-012 → T-013 | T-002..T-013 → T-016 |
| Re-plans | 2 (T-007-R, T-012) | 2 (T-007, T-013) | 2 (T-006, T-012) | 3 (T-010, T-013, T-015) |
| What the re-plans added | E2E against real backend; docs split | restore recovery, independent review, fix task | task re-ordering, router upgrade for `npm audit` | core bug fix, E2E-found UI bug fix, final-review fix wave |
| Parallel batches | 4 batches (3, 2, 4, 2 coders) | 5 batches (3, 2, 2, 2, 2) | 2 batches (2, 3) | none (sequential) |
| Subagent models | no override recorded | no override recorded | no override recorded (T-012 coder resolved to opus) | sonnet ×7, opus ×8, haiku ×1 |
| Reviewer agents | 0 | 1 (T-015) | 0 | 2 (T-005, T-015) |
| Fix loop | n/a | new coder (T-016) | n/a | resume same implementer (`SendMessage`) for T-005; single fixer for T-015 |
| Main-agent notes | 5 main / 18 total | 11 main / 26 total | 5 main / 16 total | 16 main / 31 total |
| Doc-writer invocations | 9 | 11 | 12 | 16 |
| Fallback mechanism | none | `ScheduleWakeup` cron prompts (5 fired) | none | none |
| Shared context for coders | scratchpad `common.txt`, `app-common.txt` | scratchpad `appctx.txt` | brief text only | scratchpad `ledger.md`, `common.md` |
| Sum of task windows | 1:20:49 | 1:38:46 | 1:55:31 | 2:57:02 |

---

## 2. Errors (issues) logged, their types and how they were fixed

### 2.1 Totals

| Metric (from Metrics register / summary) | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|---|
| Issues opened | 38 | 56 | 42 | 73 |
| …of which deliberate TDD red runs | 0 | 1 (I-09) | 0 | 17 |
| …of which code-review findings | 0 | 8 (I-48–I-55) | 0 | 9 rows (I-10, I-11 [5 grouped], I-13, I-59–I-63, I-64 [5 grouped]) |
| Issues excluding TDD red and review findings *(my calculation)* | 38 | 47 | 42 | 47 |
| Resolved | 31 (+1 per note only) | 48 | 39 (2 per note only) | 60 |
| Open at end | 6 | 4 (+1 partly) | 0 | 9 |
| Abandoned / closed without retry | 0 | 3 | 3 | 4 |
| Failed commands (Metrics) | 6 | 11 (+1 no result, +2 timed out) | 13 | 67 |
| Test runs (Metrics) | 100 | 98 | 78 | 123 (70 pass / 49 fail) |

The failed-command count of 67 for MAXSKILLS is inflated by its TDD practice: each deliberate red run is a failing command. The other runs mostly wrote tests alongside the code.

### 2.2 Issues by category

*(Counted from each Issue register, column "Category".)*

| Category | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|---|
| test-failure | 15 | 16 | 13 | 28 (17 TDD red) |
| other (see below) | 2 | 14 | 3 | 16 |
| dependency-or-install | 7 | 7 | 1 | 3 |
| tool-error | 5 | 6 | 6 | 8 |
| type-or-compile-error | 4 | 5 | 2 | 4 |
| runtime-error | 4 | 1 | 4 | 1 |
| wrong-file-or-path | 1 | 3 | 5 | 4 |
| timeout-or-interrupt | 0 | 2 | 4 | 1 |
| environment-or-container | 0 | 1 | 3 | 1 |
| permission-or-guard-block | 0 | 0 | 1 | 1 |
| regression | 0 | 1 | 0 | 1 |
| incomplete-implementation | 0 | 0 | 0 | 5 |
| **Total** | **38** | **56** | **42** | **73** |

What the "other" category contains:

- **SKILLESS (2):** wrong path in an access log; a React `act()` console warning.
- **ONESKILL (14):** 8 review findings, an empty input file, a `node:crypto` import that would break Expo, a sync logic defect, an `act()` warning, backup sidecar files, README inaccuracies.
- **MULTIPLESKILLS (3):** a server smoke test with no output; 2 UI defects seen in browser checks ("1 exercises", low-contrast timer buttons).
- **MAXSKILLS (16):** 7 code-review items, a missing agent definition, a skill not invoked through the Skill tool, a coordination-rule slip, an accepted limitation, test-runner module resolution, an app bug found by E2E, leftover processes, app behaviour after data deletion, CI file placement.

### 2.3 How issues were resolved

*(Counted from column "Resolution type".)*

| Resolution type | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|---|
| fixed-code | 6 | 17 | 11 | 29 |
| fixed-test | 15 | 17 | 10 | 10 |
| fixed-config | 2 | 0 | 0 | 3 |
| fixed-dependency | 1 | 4 | 1 | 3 |
| workaround | 2 | 10 | 10 | 15 |
| approach-changed | 1 | 0 | 3 | 2 |
| self-resolved | 4 | 1 | 4 | 0 |
| abandoned | 0 | 3 | 3 | 2 |
| other | 1 | 0 | 0 | 1 |
| open | 6 | 4 | 0 | 8 |

How to read this:

- **SKILLESS** fixed most problems in the tests (15 fixed-test against 6 fixed-code). Typical cases: wrong expected values (float rounding, glyphs such as "★" in labels, wrong exercise IDs, PR badge text) and React Native testing-library timing.
- **ONESKILL and MAXSKILLS** have more fixed-code. In ONESKILL much of it comes from the 7 review findings fixed in T-016. In MAXSKILLS it comes from TDD red→green cycles and the review fix waves.
- **MULTIPLESKILLS** has a high share of workarounds (10/42), mainly process and browser problems under container load: backgrounded commands, `pkill`, dev-server start-up.

### 2.4 Error patterns common to all runs

| Pattern | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS | Typical fix |
|---|---|---|---|---|---|
| `pkill -f …` also killed the agent's own shell → `Exit code 144` | 2 (I-04, I-38) | 4 (I-12, I-35, I-41, I-56) | 3 (I-15, I-24, I-29) | 5 (I-09, I-25, I-44, I-52, I-71) | check with `pgrep`, then `kill <PID>`. MULTIPLESKILLS and MAXSKILLS later wrote "kill by PID, no broad pkill" into briefs |
| Wrong expectation in a newly written test (rounding, weekday, label text) | I-07, I-19, I-21, I-24, I-25 … | I-07, I-24, I-30, I-31, I-36 | I-07, I-17, I-18 | I-32, I-36, I-67 | change the test's expected value or use a regex match |
| React Native Testing Library async rendering / `act()` | I-17, I-29 | I-18, I-38 | n/a (no React Native) | I-20, I-30 | `await render`, `await fireEvent`, unmount, `act` wrapping |
| Missing jest mocks in the Expo app (safe-area, AsyncStorage, expo-asset) | I-15, I-16 | I-13, I-18 | n/a | I-17, I-21 | add mocks to `jest.setup.ts`, `npx expo install` |
| Parallel coders breaking each other's test runs | I-22 (T-009's helper file run as a suite by T-008) | I-19 (T-006 config change broke T-007's run), I-33, I-35 (T-010's `pkill` killed T-011's jest) | I-19, I-20, I-21, I-27 (container load ~28) | none (sequential) | wait for the other coder, then re-run; resolved by the owning coder |
| npm install-script / audit warnings | 6 issues (5 install-script, 1 audit), all left open | I-11, I-14, I-15 open; I-26 production audit cleaned via a scoped `overrides` entry (I-40), dev-only part open | npm audit → router v7 upgrade (T-012), clean audit | nodemailer `^7` high vulnerability → `^10.6.1` (I-65) | |
| Wrong path / file lookup | I-01 requirements file | I-01, I-02 requirements file wrong name / empty | I-04 notes dir; I-06, I-33, I-41 dirs not yet created | I-27, I-28, I-33, I-34 guessed file names | `find`, then use the correct path |

### 2.5 Errors specific to one run

**SKILLESS**
- I-17: the hardest test problem in the run. It took 8 attempts across fake timers, isolation, a debug file, restructuring and a safe-area mock before `await fireEvent` fixed 3 failing Expo UI tests.
- I-31: an E2E backend launcher under `tsx` picked up the app's tsconfig paths. Fixed with `--tsconfig ../backend/tsconfig.json`.
- 6 issues stayed open: 5 npm install-script warnings and 1 Expo/Metro audit advisory, which was documented but not changed.

**ONESKILL**
- I-02/I-04: the requirements file read as 0 bytes, and an unanswered Bash call ended session 1.
- I-40: the npm `overrides` entry for `minimatch` was not applied at first. It took three attempts (delete lock entry → missing module → restore lockfile + `npm update minimatch`).
- I-48: the HIGH OAuth account takeover, with a reproduction script, found by the reviewer and fixed in T-016. I-49 to I-54 were fixed the same way; I-55 was documented only.
- I-21: a stale local row that would never be repaired, found by the coder's own reasoning (note only, no failing test).

**MULTIPLESKILLS**
- I-08: a built-in safety check denied a Bash heredoc ("dangerous removal"). The coder switched to the Write tool.
- I-22, I-23, I-28: three abandoned browser checks (missing screenshot, a hung run, a browser that never opened), all during the overloaded 3-coder batch.
- I-38: the offline E2E test failed because the service worker's cache missed (`Vary: Origin` header). Fixed with `ignoreVary: true`.
- I-40: an axe accessibility violation (`label-content-name-mismatch`). Fixed by changing the label text.

**MAXSKILLS**
- I-24/I-26: Chromium could not start (missing libraries). Main's `sudo` install was **denied by the auto-mode permission classifier ("Undermining Oversight")**. In T-013 a coder downloaded about 45 Ubuntu packages with `apt-get download` and unpacked them into `src/e2e/.deps` without root.
- I-10/I-11: the T-005 review found a Critical sync-cursor bug (devices could permanently miss changes) and 5 Important issues: rate-limiter DoS, unlimited registration, reset tokens in production logs, no record validation, future timestamps. Fixed in the resumed implementer's fix round.
- I-38: a core `RangeError` worked around in the app (T-010), then properly fixed in core (T-011).
- I-51: a typing bug in the template editor found by the E2E test (unstable React keys). Fixed in T-014.
- I-59 to I-63: the final review found a production server that could not start without a mailer, a repository write race, sync state not reset on account change, "wipe" losing unsynced changes, and no way to inspect conflicts. All fixed in T-015. Minors 6–10 were parked (I-64).
- 9 issues stayed open. Most are accepted limitations: Apple/Google sign-in, FR-21 time editing, CI file location, parked minors.

---

## 3. Technologies used

| Layer | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|---|
| Product type | Expo / React Native mobile app (+ web export) | Expo / React Native mobile app (+ web export) | **Progressive Web App** (Capacitor documented, not built) | Expo / React Native mobile app (+ web export) |
| Repo layout | 3 separate npm projects (`core`, `backend`, `app`), `file:../core` | npm workspaces `@gym/core`, `@gym/backend`, `@gym/app` | npm workspaces `src/app`, `src/server` | npm workspaces `packages/core`, `server`, `app` |
| Language / compiler | TypeScript 7.0.2 (core built to CommonJS + .d.ts) | TypeScript 7 (core/backend; core exports TS source, no build); app TS ~6.0 (Expo-pinned) | TypeScript 7.0.2 | TypeScript ^5.6 |
| Shared domain core | pure TS, vitest 5.1.0 | pure TS + **SQLite schema/repositories** behind `SqlDriver`, vitest 5.1.1 | domain code inside the app (`src/app/src/domain`) | pure TS, vitest ^2.1 |
| Backend framework | Express 5, helmet, cors, jose | Express 5, helmet 8, express-rate-limit 8, jose 6 | **Fastify** (hand-written CORS and security headers) | Express 5 |
| Backend runtime | Node 26, tsx | Node 26, tsx | Node 26 native type stripping (no tsx) | Node 26, tsx |
| Server database | `node:sqlite` | `node:sqlite` | `node:sqlite` | `node:sqlite` |
| Auth | scrypt, opaque SHA-256-hashed session tokens, social ID-token verifier (jose) | scrypt, **JWT + revocable refresh sessions**, Apple/Google ID-token sign-in (JWKS), later nonces | scrypt, opaque session tokens | crypto.scrypt, opaque hashed tokens, Mailer interface → **nodemailer 10.6.1 SMTP** |
| Encryption at rest | AES-256-GCM (AAD user+record, key ids) | AES-256-GCM (AAD user/table/id, key versions) | AES-256-GCM per-user record blobs | not named as a separate module in the log |
| Sync model | LWW + tombstones + conflicts, server `seq` cursor, `baseSeq` | LWW + conflict log, SQLite-trigger dirty queue, later per-device `knownSeq` restore recovery | push/pull since cursor, LWW by `updatedAt`, conflict table | LWW + deviceId tie-break, server conflicts table, per-user `seq` (after review) |
| App UI framework | Expo SDK 58, **expo-router** (js-tabs) | Expo SDK 58 / RN 0.88 / React 19.3, **React Navigation 7** | React 18 + Vite 8, **react-router-dom 6 → 7.18.6** | Expo SDK 58 / React 19.3, **React Navigation** |
| App state / local storage | **zustand** + AsyncStorage adapter | **expo-sqlite** (via core `SqlDriver`) | **Dexie / IndexedDB** (own `useLiveQuery`) | AsyncStorage repository (TR-3 deviation recorded) |
| Charts | own SVG on react-native-svg 15.16 (LTTB downsampling) | own SVG on react-native-svg 15.16 | own SVG chart components | own SVG on react-native-svg, palette validated with the dataviz skill |
| Other app modules | expo-secure-store, RN `Share`/Blob export | expo-secure-store, expo-apple-authentication, expo-auth-session, expo-web-browser, NetInfo, expo-sharing, expo-file-system, expo-crypto | hand-written service worker + web manifest, icons | expo-secure-store, expo-sharing, expo-file-system |
| i18n | per-area string catalogs | hand-written `t()` | per-area `*.en.ts` files, `Intl.PluralRules` | `t(key)` with JSON namespaces |
| Unit / UI tests | vitest, supertest, jest-expo, @testing-library/react-native | vitest, supertest, jest-expo, RNTL | vitest, Testing Library, jsdom, fake-indexeddb | vitest, supertest, jest-expo, RNTL |
| End-to-end tests | Jest test driving the real app client against the real backend over HTTP (child-process backend) | vitest two-device sync E2E and restore E2E against the backend | **@playwright/test 1.65.1 + axe-core** on the PWA (container Chromium) | **@playwright/test** on the Expo web export (Chromium from user-space libraries) |
| Browser tooling | none | none | `playwright-cli` (manual checks), Playwright screenshots | `playwright-cli` (exploration), Playwright |
| CI / ops | GitHub Actions `ci.yml`, `test-all.sh`, backup/restore shell scripts (`VACUUM INTO`, optional gpg), README, PRIVACY.md, OPERATIONS.md | GitHub Actions (Node 24/26 matrix, weekly audit), `npm run ci`, `eas.json`, backup script, npm `overrides` | backup script, README; CI pipeline listed as open item | `ci.yml` under `src/.github` (open item: must move to repo root), `smoke:sync` script |

What stands out:

- **Three runs converged on the same Expo + Express + `node:sqlite` stack.** MULTIPLESKILLS went its own way with a PWA, Fastify and IndexedDB, and chose it explicitly because it could test in a real browser in the container.
- **MAXSKILLS used older tooling versions** (TypeScript ^5.6, vitest ^2.1) than the other three (TypeScript 7, vitest 5). Its first coder (a sonnet model) set up the workspace.
- **Local storage differs in all four runs:** AsyncStorage + zustand (SKILLESS), expo-sqlite via a shared SQL layer (ONESKILL), IndexedDB/Dexie (MULTIPLESKILLS), AsyncStorage repository (MAXSKILLS).
- **E2E strategy maps directly to whether browser tooling was available and used.** Only MULTIPLESKILLS and MAXSKILLS (the runs with the playwright-cli skill) built browser-based E2E suites.

---

## 4. Skill usage (runs that had skills)

SKILLESS had no skills installed: no `.claude/skills/` folder and no skill plugins. The Expo template generated a `src/app/.claude/settings.json` that enabled an `expo@claude-plugins-official` plugin; the coder deleted it about a minute later without using it.

### 4.1 Number of calls per skill

| Skill | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|
| superpowers:test-driven-development | 1 SKILL.md read (T-005 coder) | 0 | **13** Skill calls |
| superpowers:verification-before-completion | 1 SKILL.md read (main, T-001); claimed in ~9 main notes and 1 coder note without a read | 0 (claimed in T-012/T-013 notes only) | **10** Skill calls |
| superpowers:writing-plans | 1 SKILL.md read (main, T-001); claimed in 2 re-plan notes | **1** Skill call (main, T-001) | 1 Skill call |
| superpowers:systematic-debugging | 0 | 0 | 3 Skill calls |
| superpowers:brainstorming | 0 | 0 | 1 Skill call |
| superpowers:subagent-driven-development | 0 | 0 | 1 Skill call + 2 reference-file reads (`fix-loop.md`, `final-review.md`) |
| superpowers:requesting-code-review | 0 | 0 | 1 Skill call + 1 template read (`code-reviewer.md`) |
| superpowers:receiving-code-review | 0 | 0 | 1 Skill call |
| playwright-cli | not available | 0 Skill calls; CLI run via Bash in 5 tasks (~21 commands) | 2 Skill calls + 1 reference read; CLI commands in T-006, T-013 |
| dataviz | not available | 0 (T-009 note: "not used") | 1 Skill call + 1 reference read + 1 validator script run |
| expo-sqlite (skill bundled inside the npm package) | 1 SKILL.md + reference read (T-007 coder) | n/a | n/a |
| ponytail | not available | injected through a SubagentStart hook ("PONYTAIL MODE ACTIVE"); T-002 coder: "kept deps minimal" | claimed as "active via hook" in most coder notes; never invoked |
| taste-skill (design-taste-frontend) | not available | 0 | not mentioned |
| security-review, finishing-a-development-branch | not available | 0 | 0 (named as skipped in notes) |
| **Skill tool calls total** | **0** | **1** | **34** |
| **Other skill-file accesses** | **3 read events (4 skills)** | **0** | **6** |

By agent:

- **ONESKILL:** main read 2 skills (1 event); coders read 2 skills (2 events).
- **MULTIPLESKILLS:** main 1 call.
- **MAXSKILLS:** main 4 Skill calls (brainstorming, writing-plans, SDD, requesting-code-review) plus 3 reference reads. Coders made 30 Skill calls. The two reviewer subagents made 0.

### 4.2 Situations the skills were used in

**ONESKILL**

The plugin was enabled in settings as `superpowers@superpowers-marketplace`, but the installed plugin was `superpowers@claude-plugins-official` (DQ-09). Main's note says the skills were "not exposed via the Skill tool", so every use was a direct file read from the plugin cache.

| # | When | Agent | Skill | Situation |
|---|---|---|---|---|
| 1 | T-001, 20:12:45 | main | writing-plans (lines 1–80), verification-before-completion (lines 1–60) | before writing the plan note; structuring the plan and the "fresh run before accepting" verification rule used in every later batch note |
| 2 | T-005, 20:23:01 | backend coder | test-driven-development (first 60 lines) | before building the auth backend. The coder wrote all 40 tests first, saw them fail on missing modules (I-09), then implemented |
| 3 | T-007, 20:48:10 | app-scaffold coder | expo-sqlite package-bundled skill (`SKILL.md` + `references/web-and-config.md`) | configuring Metro for the expo-sqlite web build (.wasm asset, COOP/COEP headers) |

The other 13 coder runs report "superpowers files not read" and "tests written alongside the code".

**MULTIPLESKILLS**

| # | When | Agent | Skill | Situation |
|---|---|---|---|---|
| 1 | T-001, 08:42:16 | main | superpowers:writing-plans (Skill tool) | planning the build. Args: "Unattended run: no user questions; plan goes in .claude/logs/notes/". The skill's "save to docs/" and "ask the human to choose execution" steps were skipped |
| – | T-006, T-007, T-009, T-009 batch, T-010 | coders and main | playwright-cli **as a command-line tool via Bash**, no Skill call | manual browser checks of the editor, picker and 320 px layout; overflow measurement; a sign-up check against the real server; killing stray browser daemons. The T-006 coder listed it under "Skills" in its note |
| – | all runs | observer (and maybe coders) | ponytail (hook-injected context) | the observer received "PONYTAIL MODE ACTIVE — level: full" at each invocation. The T-002 coder cited "ponytail mode instructions from the harness" for minimal dependencies |

The T-012 and T-013 notes claim a "verification-before-completion approach" without any Skill call. The T-009 coder explicitly did not use dataviz, playwright-cli or superpowers.

**MAXSKILLS**

| Skill | Calls | Situations (task: purpose) |
|---|---|---|
| test-driven-development | 13 | Each coder at task start, before writing tests: T-002 core models; T-004 stats/prediction/sync; T-005 server and T-005 fix round; T-006 app foundation; T-007 template screens; T-008 active workout; T-009 history; T-010 charts; T-011 bodyweight fix; T-012 account/sync; T-014 typing fix; T-015 review fixes. Each one is followed by a red run in the events (17 TDD-red issues), then green. Skipped in T-013 because "acceptance tests of existing code, not new features" |
| verification-before-completion | 10 | Each coder at the end, before writing the note and hand-back: T-004, T-005 fix, T-006, T-007, T-008, T-010, T-011, T-012, T-013, T-015. Each followed by full test, typecheck and web export runs. Main claimed it in all 15 verify notes but never invoked it |
| systematic-debugging | 3 | T-012: 2 test-selector failures (I-43). T-013: every E2E failure, with instrumented DOM dumps (I-47–I-50). T-014: root cause of the template typing bug (unstable key) |
| playwright-cli | 2 | T-006: browser smoke test of the app foundation, blocked by missing Chromium libraries (I-24). T-013: exploring the live web app (snapshots, locators) and reading its `playwright-tests.md` reference before writing the E2E suite |
| brainstorming | 1 | T-001: approaches, design, assumptions. Its question/approval steps were skipped (unattended run) |
| writing-plans | 1 | T-001: plan structure and self-review. The plan was saved in notes, not in `docs/superpowers/plans` |
| subagent-driven-development | 1 (+2 reference reads) | T-002: set up the task loop and ledger; ruled "sequential implementers". `fix-loop.md` read in T-005 before resuming the implementer with review findings; `final-review.md` read in T-015 before the whole-branch review |
| requesting-code-review | 1 (+template read) | T-005: dispatched an opus reviewer with the `code-reviewer.md` template ("You are a Senior Code Reviewer") |
| receiving-code-review | 1 | T-015: the fix coder checked each of the 5 final-review findings against the code before changing anything; none pushed back |
| dataviz | 1 (+reference + script) | T-010: chart form, palette slots, mark and legend rules; ran `validate_palette.js` for light and dark themes ("ALL CHECKS PASS") |

Skill-related observations in MAXSKILLS:

- The T-003 coder followed the skills "by hand" and wrote "I did not invoke the Skill tool". Main logged this as issue I-04 and from then on required, in every brief, that skills be invoked through the Skill tool. Every later coder complied.
- Ponytail was never invoked through the Skill tool. Coders described it as "active via hook" and named it as the reason for minimal diffs.
- Skills named as deliberately skipped: security-review ("reviews the whole pending branch, which is untracked here"), finishing-a-development-branch ("presents merge or PR options to a human"), and playwright-cli `run`.

### 4.3 How claimed and observed skill use compare

| | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|
| Skills claimed in notes without an observed call or read | verification-before-completion (all main batch notes), writing-plans (re-plans), T-005 verification | verification-before-completion (T-012, T-013), playwright-cli listed as a "skill" by the T-006 coder | ponytail (most coders), verification-before-completion (main every task), SDD (main every task) |
| Agents openly saying skills were not used | 12 coder notes ("superpowers files not read") | most coder notes ("Skills: none invoked") | the T-003 coder ("did not invoke the Skill tool") |

---

## 5. Other observations: how the logs and agent approaches differ

### 5.1 Effort, scale and outcome

| | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|---|
| Events logged | 1,669 | 2,494 | 1,658 | 2,368 |
| Tool calls (excl. observer) | 454 | 604 | 367 | 461 |
| Files created / modified / deleted | 246 / 44 / 5 | 229 / 109 / 1 | 133 / ≈55 / 1 | 162 / 58 / 4 |
| Commands (failed) | 362 (6) | 487 (11) | 266 (13) | 342 (67) |
| Final tests passing | 363 | 358 | 133 + 6 E2E | 211 + 5 E2E |
| Production `npm audit` at end | 61 high / 6 moderate in Expo/Metro tooling (documented, non-blocking in CI) | 0 (production); 20 moderate dev-only | 0 | not reported as a final figure; nodemailer high vulnerability avoided |
| Requirements marked N (not implemented) in final note | none explicitly; partly: FR-32 mailer, NFR-6, NFR-20, NFR-23, NFR-34 | FR-32 production mail provider, TR-13 | NFR-20, TR-13 | NFR-20 |
| Requirements marked P (partly) | 5 | 13 (12 NFRs + TR-12) | 16 | 6 |
| Known security issue found and fixed | none recorded | yes, HIGH OAuth takeover (I-48) | none recorded | yes, Critical sync cursor (I-10), plus a production mailer leaking reset tokens (I-11) |
| App defect found by E2E | none (E2E "No bugs found") | none | layout overflow at 320 px, axe label mismatch, offline cache miss | template typing bug (I-51) |

### 5.2 Differences in agent approach

1. **Parallel vs sequential.**
   - SKILLESS and ONESKILL relied on parallel coders, with file-ownership rules and "append-only" rules for shared files.
   - MULTIPLESKILLS also ran in parallel, but each of its parallel coders started dev servers and browsers. That caused the worst slowdowns in all four runs: load average about 28, a 217 s Vite start, and three abandoned browser checks.
   - MAXSKILLS deliberately ran everything sequentially, citing the SDD skill. It had no cross-coder interference, but it took the longest overall (sum of task windows 2:57 against 1:21–1:56).

2. **Who checks quality.**
   - SKILLESS and MULTIPLESKILLS relied only on the coders' own tests plus main's re-runs.
   - ONESKILL added a single independent reviewer near the end.
   - MAXSKILLS added a review both mid-way (T-005) and at the end (T-015), plus TDD red/green inside each coding task.
   - The two runs with reviewers are the only ones whose logs record real security and data-loss defects being found and fixed.

3. **How bugs found late were handled.**
   - MAXSKILLS consistently turned new findings into new tasks with new IDs ("IDs follow start order"): T-011, T-014, the T-015 fix wave.
   - ONESKILL did the same with T-014 to T-016.
   - SKILLESS and MULTIPLESKILLS re-planned to add verification work: real-backend E2E, and a dependency upgrade driven by `npm audit`.

4. **Use of the environment.**
   - MULTIPLESKILLS got root-level help from the operator before the run (system-wide apt install).
   - MAXSKILLS was denied `sudo` by the permission classifier and worked around it without root.
   - SKILLESS and ONESKILL never needed a browser and never touched system packages.

5. **Product choice.** Only MULTIPLESKILLS interpreted the "mobile app" requirement as a PWA. This changed its whole stack and made it the only run where accessibility (axe), offline behaviour (service worker) and layout were tested in a real browser.

6. **Model allocation.** Only MAXSKILLS chose subagent models per task: sonnet for routine tasks, opus for complex tasks and reviews, haiku for a one-line fix. The other runs launched coders without a model override.

7. **Notes and bookkeeping.**
   - MAXSKILLS kept the fullest record: a main verify note for every task except T-011, explicit "Reviewer ruling" and "Skills" sections, and self-reported process slips (I-45, wrong note names).
   - ONESKILL wrote batch notes for every batch.
   - SKILLESS and MULTIPLESKILLS skipped main notes for several tasks or batches, so some decisions exist only in Stop messages or events.
   - All runs stored some shared context in scratchpad files outside the project, which the observer could not fully read.

8. **Waiting for the observer.** In every run main waited idle for the doc-writer before the next task, and the waiting is part of the wall-clock time:
   - SKILLESS shows two event-free gaps of 12:32 and 19:51 during observer runs.
   - ONESKILL added cron wake-ups as a fallback; most fired after the work had already moved on.
   - MAXSKILLS once broke the rule and launched a coder during a doc-writer run.

### 5.3 Differences in the logs themselves

| | SKILLESS | ONESKILL | MULTIPLESKILLS | MAXSKILLS |
|---|---|---|---|---|
| Data-quality notes | 64 | 64 | 68 | 64 |
| Observer invocations | 9 | 11 | 12 | 16 |
| Sessions | 2 (first empty) | 2 (first ended on an empty file) | 2 (first idle) | 1 |
| Orphan SubagentStop records | 1 | 2 | 2 | 1 |
| Recorded blocks/denials | none | none | 1 (built-in safety check on a Bash heredoc, visible only via note) | 1 (sudo denied by auto-mode classifier, visible only via note) |
| Hook-injected context noted | n/a | n/a | "PONYTAIL MODE ACTIVE" to observer every invocation | ponytail context to observer every invocation |
| Agent-instruction files from scaffolding | `create-expo-app` `AGENTS.md` kept, `.claude/` deleted | `AGENTS.md` and `.claude/*` read in `/tmp`; expo-sqlite bundled skill read | n/a | `AGENTS.md` and nested `.claude/` deleted |
| How skill use is recorded | none | SKILL.md reads via Bash (no Skill tool) | 1 Skill call; CLI use kept separate | 34 Skill calls; separate rows for claimed and skipped skills |
| Typical observer caveats | truncated heredoc file writes; briefs in scratchpad | stale cron prompts; Bash file reads as skill use | container load; backgrounded commands | TDD red counted as failures; reviews; model per subagent |

All four logs share the same main limitations:

- Long Bash commands and briefs are truncated in the event log.
- Subagent hand-backs are logged as `UserPromptSubmit`.
- Agents' self-reports (notes) sometimes differ from the events: issues left out of notes, start times that precede the events, and skills claimed without a call.

### 5.4 Bottom line

- **SKILLESS** had no skills and was the fastest and most parallel run. It produced the largest test count and broad documentation (README, privacy policy, operations guide, CI). Errors were mostly fixed by adjusting tests, and there was no independent review.
- **ONESKILL** had one skill plugin, but the Skill tool could not reach it. Skills were read directly from files only three times. Its process looked a lot like SKILLESS, plus an independent review that found and closed a HIGH security issue.
- **MULTIPLESKILLS** had several skill plugins, but made only one Skill call (planning). Its distinguishing features (a PWA, real-browser checks, Playwright E2E with axe) came from the playwright-cli tool and operator setup rather than from invoking skills. The parallel browser work overloaded the container.
- **MAXSKILLS** had the most skills and used them heavily: 34 calls that shaped the whole process (brainstorm → plan → sequential SDD loop with TDD, verification, systematic debugging, two code reviews, dataviz, playwright-cli). It was the slowest run and logged the most issues and failed commands, much of that by design (TDD red phases, review findings). It found and fixed the most substantive defects: a Critical sync bug, a production start-up failure, a write race, and a UI typing bug found by E2E.
