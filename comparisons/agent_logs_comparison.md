# Comparison of the four agent-work logs

**Short names used below**

| Short name | File | Skill setup |
|---|---|---|
| **MAX** | maxskills_AGENT_LOG.md | Many skills available: the superpowers plugin, ponytail, code-review, playwright-cli and dataviz |
| **MULTI** | multipleskills_AGENT_LOG.md | superpowers, taste-skill, ponytail and playwright-cli available |
| **ONE** | oneskill_AGENT_LOG.md | Only the superpowers plugin (its files sit in a plugin cache) |
| **NONE** | skilless_AGENT_LOG.md | No skills |

All four logs were written by the same kind of doc-writer observer agent. They are therefore structurally similar, but they apply different counting conventions, which are flagged where they matter. Counts are taken from each log's own registers and metrics tables. Where I derived a number myself, I say so.

---

## 1. Overall workflows and how they differ

### 1.1 What all four runs share

- **Orchestration pattern.** Each run followed the same CLAUDE.md-driven pattern:
  1. The user prompt said "build the project from the requirements document, following CLAUDE.md".
  2. Main (claude-opus-5-5) read the requirements and wrote a T-001 plan note.
  3. Main delegated each coding task to a `general-purpose` subagent.
  4. Main verified the result itself, wrote notes, and called an async doc-writer observer after each task or batch.
  5. A FINAL observer call closed the run.
- **Missing `coder.md`.** `coder.md` was missing in all four runs, so `general-purpose` agents acted as coders.
- **Same product.** All four built the same gym workout app from the same requirements document (FR-35, NFR-35, TR-13, AC-6). All were built in a container with no phone simulator, so verification was by typecheck, unit tests, web export and so on.
- **File writing.** Coders wrote nearly all files through Bash heredocs, python or sed rather than the Write/Edit tools.
- **Same weak spots.** Hook truncation, notes that differ from events, and unobserved native behaviour recur in every log.

### 1.2 Run-level comparison

| Aspect | MAX | MULTI | ONE | NONE |
|---|---|---|---|---|
| Date (2026) | 24 Nov | 19 Nov | 18 Nov | 17 Nov |
| Events processed | 2,368 | 1,658 | 2,494 | 1,669 |
| Wall-clock span | 11:49:39→14:47:11 (2:57:32) | build prompt 08:42:02→10:53:35 (2:11:33); session started 08:27 | 20:09:41→22:45:09 (2:35:28) | 16:39:06→18:56:48 (2:17:42) |
| Sum of task windows (3.6) | 2:57:02 | 1:55:31 | 1:38:46 | 1:20:49 |
| Tasks | T-001…T-016 (16) | PRE-001 + T-001…T-013 | T-001…T-017 (17) | T-001…T-015 (15) |
| Re-plans | T-010 (adds core bodyweight-date fix), T-013 (adds typing-fix task), T-015 (adds final-review fix wave) | T-006 (UI ordering), T-012 (adds react-router v7 upgrade) | T-007 (ordering), T-013 (adds sync-restore recovery, independent review, review fixes) | T-007 (ordering), T-012 (adds real-backend E2E and docs) |
| Coding/review subagent runs | 17 (15 implementers incl. 1 resumed via SendMessage, 2 read-only reviewers) | 11 | 15 (14 coders, 1 read-only reviewer), plus 2 unidentified SubagentStop-only records | 13 |
| Observer (doc-writer) invocations | 16 | 12 | 11 | 9 |
| Notes written | 31 (16 main, 15 coder) | 16 (5 main, 11 coder) | 26 (11 main, 15 coder/reviewer) | 18 (5 main, 13 coder) |
| Human prompts | 2 (skill question; build prompt) | 5 (4 pre-build operator prompts about Playwright and skills; build prompt) | 2 (identical prompt in two sessions) | 1 |
| Coder concurrency | Deliberately sequential (one coder at a time, to avoid file conflicts and the ~2 GB RAM limit) | Parallel batches of 2–3 | Parallel batches of 2–3 | Parallel batches of 2–4 |
| Independent code review | Yes, twice (Opus reviewer on the server in T-005; whole-branch review in T-015, each followed by a fix round) | None | Yes, once (T-015 read-only review, then T-016 fixes) | None |
| Model routing | Explicit per task: sonnet 7, opus 8, haiku 1 | No override recorded | All resolved to opus | No override recorded |
| Real-browser E2E | Yes (Playwright, 5 specs) | Yes (Playwright, 6 specs, plus axe) | No (backend supertest, jest, web export only) | No (Jest drives the real backend over HTTP) |
| Main-agent notes per task | Verification note for almost every task | Only 5 notes, so many tasks have no main note | Batch notes | Only 5 notes |

### 1.3 Differences in structure and ordering

- **MAX**
  - It stayed strictly sequential and had main verify each task. It used Opus reviewers, fix loops, a whole-branch final review and a real-browser E2E.
  - Core was split into T-002/T-003/T-004, with the sync merge in core and the server in T-005.
  - Main explicitly overrode the plan's parallel batches. The ledger says "Ruling: sequential implementers… avoids file conflicts and 2GB RAM limit".
  - Model routing was explicit: sonnet for simple tasks, opus for large ones, haiku for the one-line core fix.
- **MULTI**
  - It began with a PRE-001 operator phase. The operator asked about skills, had Chromium dependencies installed with sudo, and checked playwright-cli.
  - It built a PWA with domain logic inside the app (no separate core package). The plan ran parallel batches: T-003∥T-004, and T-007∥T-008∥T-009.
  - Three parallel coders plus browsers overloaded the container (load average about 28). This produced timeouts and cross-coder test failures.
  - A security re-plan was inserted for `npm audit` findings, which became the react-router v7 upgrade.
- **ONE**
  - It used parallel batches throughout (T-003/4/5, T-006/7, T-008/9, T-010/11, T-014/15), and single-coder tasks T-012, T-013 and T-016.
  - Main used `ScheduleWakeup` fallbacks. Five stale wake-up prompts fired later as `UserPromptSubmit` events, and the sixth wake-up was still scheduled at the end. This pattern appears only in this run.
  - It had a messy start: session 1 found the requirements file empty (0 bytes), ran a command with no recorded result, and ended with `prompt_input_exit`. Session 2 began with the same prompt.
  - Briefs pointed coders to shared scratchpad context files (`appctx.txt`).
  - An independent read-only review (T-015) ran in parallel with the sync-restore fix. It found 1 HIGH and 7 lower findings, which T-016 fixed with regression tests.
  - It added a sync-recovery task for server restores.
  - Main read superpowers SKILL.md files directly instead of calling the Skill tool.
- **NONE**
  - Same batch pattern as ONE, with no wake-ups, no independent review and no skills.
  - Core was built as a standalone package consumed through `file:../core` (CJS output).
  - Browser-level E2E was replaced by a Jest test that talks to a real backend child process.
  - The final verification relied on a test-all run made before the FINAL observer call. The final window itself contains no test run.

### 1.4 Concurrency anomalies

- **MAX:** The T-012 coder was launched while observer #11 was still running, which main acknowledged as breaking a coordination rule (I-45). The T-015 review agent also overlapped observer #14, and T-016 main work overlapped observer #15.
- **MULTI:** Main ran commands during several observer runs (DQ-27, DQ-50, DQ-55, DQ-63), and three parallel coders interfered with each other.
- **ONE:** The coders' full test runs included other coders' unfinished test files (I-19, I-33, DQ-37, DQ-42). A `pkill` and an "Exit code 144" coincided across agents (DQ-43).
- **NONE:** T-008's full run failed on T-009's in-progress `helpers.tsx` (I-22).

---

## 2. Errors: how many, what type, and how they were fixed

### 2.1 Totals and caveats

| Metric | MAX | MULTI | ONE | NONE |
|---|---|---|---|---|
| Issues registered | 73 (I-01…I-73) | 42 | 56 | 38 |
| Resolved | 60 | 39 (2 per note only) | 48 | 31 (+1 per note only) |
| Still open | 9 | 0 | 5 | 6 |
| Closed without retry / abandoned | I-01, I-26, I-28, I-34 | I-22, I-23, I-28 | I-03, I-04, I-06 | none |
| Commands run | 342 | 266 | 487 | 362 |
| Failed commands (as the log defines them) | 67 | 13 | 11 (+1 no result, +2 timed out to background) | 6 |
| Test runs | 123 (70 pass / 49 with failures / 4 no outcome) | 78 (65 failing assertions and 2,702 passing assertions visible across repeated runs) | 98 (66 pass / 22 with failures, 2 of which were deliberate mutation checks / 10 no counts) | 100 (about 30 with failures, derived from the per-task rows) |

**Comparability caveats**

- MAX counts a command as failed from its output text (for example, a failing test run). The other three mostly count tool-level failures, so MAX's 67 is not comparable with their numbers.
- ONE's register includes 8 independent-review findings (I-48…I-55). MAX's register also includes review findings (I-10, I-11, I-13, I-59–I-64).
- NONE and ONE registered npm install-script warnings and audit output as issues. MAX and MULTI mostly did not.

### 2.2 Issues by category (my tally from each register)

| Category | MAX | MULTI | ONE | NONE |
|---|---|---|---|---|
| test-failure | 28 | 13 | 16 | 15 |
| type-or-compile-error | 4 | 2 | 5 | 4 |
| runtime-error | 1 | 4 | 1 | 4 |
| dependency-or-install | 3 | 1 | 7 | 7 |
| tool-error (incl. `pkill` exit 144) | 8 | 6 | 6 | 5 |
| wrong-file-or-path | 4 | 5 | 3 | 1 |
| environment-or-container | 1 | 3 | 1 | 0 |
| permission-or-guard-block | 1 | 1 | 0 | 0 |
| timeout-or-interrupt | 1 | 4 | 2 | 0 |
| regression | 1 | 0 | 1 | 0 |
| incomplete-implementation | 5 | 0 | 0 | 0 |
| other (review findings, process, UI defects, doc errors) | 16 | 3 | 14 | 2 |
| **Total** | **73** | **42** | **56** | **38** |

Test failures are the largest category in every run, at 38–51% of each register. NONE's resolution-type split is exact from its own summary: fixed-test 15, fixed-code 6, fixed-config 2, fixed-dependency 1, workaround 2, approach-changed 1, self-resolved 4, other 1, open 6.

### 2.3 Recurring error types and typical fixes

| Error pattern | Where it occurred | Typical fix |
|---|---|---|
| Test written before code, so "module not found" or "no tests" (an intended TDD red phase) | All runs; registered as issues in MAX, ONE and NONE | Implement the modules and re-run |
| Wrong test expectations: float rounding, weekday, formatted text such as `1 h 00 min`, glyph in label | All runs (MAX I-07, I-36; MULTI I-07, I-17; ONE I-24, I-31; NONE I-07, I-19) | sed or python edit of the test; occasionally also a code fix (NONE I-02 `roundTo`) |
| Testing Library v14 async API ("render has not been called", overlapping `act()`) | MAX I-20, I-30; ONE I-18, I-28, I-29, I-38; NONE I-17 | Add `await` to `render`, `fireEvent` and `unmount` |
| Missing Jest mocks (AsyncStorage, safe-area-context, NetInfo) | MAX I-17, I-21; ONE I-18; NONE I-17 | Add mocks to `jest.setup` |
| TypeScript config and generated-code issues | MAX I-19 (generated `import type { X<'Y'> }`), I-22, I-23; ONE I-16, I-17; NONE I-14, I-18 | sed fix, `types:[jest,node]`, rename prop, type-only imports |
| `pkill -f` killing the agent's own shell ("Exit code 144") | MAX 5 issues (I-09, I-25, I-44, I-52, I-71); MULTI 3 (I-15, I-24, I-29); ONE 4 (I-12, I-35, I-41, I-56); NONE 2 (I-04, I-38) | Rerun without `pkill`, or kill by PID or port. A recurring unforced error, 14 issues in total |
| Missing Chromium system libraries | MAX I-24/I-26; MULTI I-01/I-02 | MULTI: the operator approved an `apt` install via sudo. MAX: sudo was denied by the auto-mode classifier (per note), so the coder used `apt-get download` + `dpkg -x` + `LD_LIBRARY_PATH` (no root) |
| Parallel-work interference | MULTI I-19, I-20, I-21, I-27; ONE I-19, I-33; NONE I-22 | The owning coder fixed its file, or the failure vanished on re-run |
| Timeouts or background commands | MULTI 4; ONE 2; MAX 1 | Read the output file, rerun with `timeout`, or abandon |
| Install-script warnings and `npm audit` findings | ONE (I-11, I-14, I-15, I-26, I-40), NONE (I-06, I-10, I-11, I-26, I-30, I-37) | ONE: scoped npm `overrides` for minimatch, giving a clean production audit. NONE: left open and documented. MULTI: upgraded react-router to v7. MAX: replaced nodemailer ^7 (high advisory) with ^10.6.1 |
| Wrong path (`cat` of a file that does not exist) | All runs | Next command used the right path |
| Product defects found by E2E or review | See 2.4 | Dedicated fix tasks with regression tests |

### 2.4 Notable errors per run

**MAX**

- A reviewer found a Critical sync-cursor defect in the server (T-005): a millisecond-based cursor could permanently drop another device's change. A fix round via SendMessage added a per-user sequence cursor. The same review raised five Important findings: rate-limiter DoS, register not rate-limited, production logs reset tokens, no record validation, and future `updatedAt`.
- The T-010 coder reported a raw `RangeError` from core for impossible bodyweight dates. A new task (T-011, run on haiku) fixed it.
- Real-browser E2E (T-013) needed about 17 consecutive runs before the first all-green run. The failures were mostly test mistakes: hidden duplicate elements, `getByLabel` matching aria-hidden screens, and `name:'Account'` matching "Create account" and re-registering a deleted email.
- The E2E also exposed a real app bug: template plan fields lost focus on every keystroke, because the card key contained `tpl.updatedAt`. This was fixed in T-014.
- The final review (T-015) found one Critical and four Important issues: no production mailer, a repository write race, the sync cursor not reset on account change, wipe losing unsynced data, and no way to inspect conflicts. They were fixed, and 5 minors were parked.
- Open at the end: I-04, I-05, I-13, I-14, I-46, I-56, I-64, I-72 and I-73. The last two are FR-21 time editing and `ci.yml` sitting under `src/`.

**MULTI**

- The offline E2E timed out because the service worker cached a response with `Vary: Origin`, which gave a blank page when offline. Fixed with `ignoreVary:true`.
- Other fixes: a 320 px horizontal overflow, an axe `label-content-name-mismatch`, a reload flake in FR-13, `requireAuth` moved from `preHandler` to `onRequest` (400 vs 401), and server-side conflict export ids.
- A safety check blocked a heredoc Bash call, so the agent switched to the Write tool.
- Container load (load average about 28) produced timeouts, a 217-second Vite start, and a hung browser session.
- A stray empty file outside the project was created and then deleted.
- All 42 issues are resolved or abandoned. The self-reported issues list in the final note contains one item, against 42 events.

**ONE**

- Session 1 failed because the requirements file read as 0 bytes. No event shows how that changed.
- `node:crypto` in `ids.ts` would have broken the Expo bundle and was replaced.
- A backend config test broke when a parallel coder made `DATA_ENCRYPTION_KEY` required in production.
- A backup test produced `-wal` and `-shm` sidecar files.
- Wrong README claims (error boundary, cursor reset) were caught and corrected.
- The independent review found these (all fixed in T-016 except I-55, which was only documented):

| Finding | Severity |
|---|---|
| OAuth pre-account takeover through email linking | HIGH |
| New-device default settings overwriting synced settings | MEDIUM |
| Delete account not stopping in-flight sync | MEDIUM |
| Account switch uploading the previous user's rows | MEDIUM |
| No nonce check on OAuth ID tokens | LOW-MEDIUM |
| 1.25 kg displayed as 1.3 | LOW |
| "Last time" lookup | LOW |
| Refresh-rotation crash (documented only) | LOW |

- Open at the end: I-11, I-14, I-15 and I-55, and I-26 partly (dev-only audit findings).

**NONE**

- UI-test setup in T-007 took 22 jest runs, with one issue (I-17) spanning about a dozen failing runs.
- Other issues: a `FakeSocialTokenVerifier` guard in production tests, backup-script name collisions, a `test-all.sh` call that reported exit 2 although its output showed success, and an E2E launcher failing under tsx.
- The six open issues are all install-script warnings or audit findings that were never acted on.

---

## 3. Technologies used

| Area | MAX | MULTI | ONE | NONE |
|---|---|---|---|---|
| Runtime / language | Node 26.13.1, TypeScript (root pinned `^5.6.0`) | Node 26, TypeScript 7.0.2 | Node 26.13.1, TypeScript 7 (core/backend), TS 6 (app) | Node 26, TypeScript 7.0.2 (core/backend), 6.0.x (app) |
| Repo layout | npm workspaces `packages/core`, `server`, `app`, `e2e` (separate package) | npm workspaces `app`, `server` (domain code inside `app/src/domain`) | npm workspaces `core`, `backend`, `app` | Three separate npm projects consuming core via `file:../core` |
| Client | Expo SDK 58, React 19.3, RN 0.88, React Navigation | React 18 + Vite 8 PWA, react-router-dom 6.30→7.18.6 | Expo SDK 58, React Navigation 7 | Expo SDK 58, expo-router, zustand |
| Local storage | AsyncStorage behind a repository (recorded as a TR-3 deviation) | Dexie / IndexedDB | expo-sqlite via a synchronous `SqlDriver`, with a node:sqlite driver for tests | AsyncStorage with a storage adapter |
| Charts | In-house SVG | In-house SVG | react-native-svg | react-native-svg |
| Backend | Express 5, `node:sqlite`, `crypto.scrypt`, opaque hashed tokens, tsx, supertest, nodemailer (SMTP) | Fastify, `node:sqlite`, scrypt, opaque tokens, hand-written security headers | Express 5, express-rate-limit, helmet, jose (JWT + OAuth), `node:sqlite`, scrypt | Express 5, helmet, cors, jose, `node:sqlite`, scrypt, custom in-memory rate limiter |
| Sync | Last-write-wins by `updatedAt`, per-user seq cursor, conflicts table | Push/pull with cursor, LWW, conflict table, AES-256-GCM per-user record blobs | SQLite-trigger dirty queue, LWW, conflicts, `winningRow`, per-device `knownSeq` restore recovery, AES-256-GCM | Pure merge in core, `baseSeq` per record, AES-GCM data cipher |
| Encryption at rest (NFR-18) | Not implemented; marked not verifiable | Implemented | Implemented | Implemented |
| Unit tests | Vitest, jest-expo, Testing Library | Vitest, jsdom, fake-indexeddb | Vitest, jest-expo, Testing Library 14 | Vitest, jest-expo, Testing Library |
| E2E | Playwright with Chromium (libraries unpacked locally, no root) | @playwright/test 1.65.1 with the container's Chromium, plus axe-core | None (web export only) | Jest + real backend child process over HTTP (6 tests) |
| Other | GitHub Actions `ci.yml` (under `src/`) | Hand-written service worker, Capacitor documented only | `ci.yml` (Node 24/26), `eas.json`, backup script, `.env.example` | `ci.yml`, `test-all.sh`, backup/restore scripts, PRIVACY.md |
| Final test totals | core 79, server 34, app 98, e2e 5 | app 109, server 24, e2e 6 | core 143, backend 72, app 143 | core 145, backend 58, app 160 (incl. 6 e2e) |
| Auth extras | Apple/Google sign-in not implemented | Not implemented | Implemented with an injectable verifier and nonce (not verified on device) | Partly implemented, buttons disabled |
| Mail | ConsoleMailer, then SmtpMailer via nodemailer | In-memory mailer | Mailer interface, no real provider | No production adapter |

The Expo template generates agent files (`AGENTS.md`, `.claude/settings.json`) inside the new app. The coders in MAX, ONE and NONE read them. MAX and NONE deleted the nested `.claude`. ONE read them in `/tmp` and did not copy them. MULTI is not an Expo project and has no equivalent.

---

## 4. Skill usage

MULTI, MAX and ONE had skill-related configuration. NONE had none, and the observer found no Skill calls, no SKILL.md reads and no skills folder in it.

### 4.1 Counts by run

| Run | Skill tool calls | Skill/folder reads or script runs through Bash | CLI use of a skill-named tool through Bash | Hook-injected skill context | Skill use claimed in notes but not observed |
|---|---|---|---|---|---|
| **MAX** | 34 (main 4, coders 30, reviewers 0) | 6: `code-reviewer.md`, `fix-loop.md`, `final-review.md` (main); dataviz `palette.md` and `validate_palette.js` (coder); `playwright-tests.md` (coder) | playwright-cli: 3 failed attempts in T-006; about 8 commands in T-013 (6 browser, 1 list, 1 kill-all). My count: about 11 | ponytail "PONYTAIL MODE ACTIVE" reached the observer, explicitly noted at 15 of 16 invocations. Coder notes say "active via hook" | Main's notes claim verification-before-completion in nearly all verification notes (no main Skill call); `using-superpowers` claimed in T-001; the T-003 coder and T-005/T-009/T-014 coders claim verification-before-completion without a call; ponytail in about 13 coder notes |
| **MULTI** | 1 (`superpowers:writing-plans`, T-001) | 0 | playwright-cli: about 25 Bash commands (my count: PRE-001 4, T-006 7, T-007 6, T-009 4, batch cleanup 1, T-010 3). It was listed as a skill but never loaded | ponytail context reached the observer at all 12 invocations. The T-002 coder note cites "ponytail mode instructions from the harness" | T-012/T-013 notes name a "verification-before-completion approach" with no call. taste-skill and the rest of superpowers: 0 |
| **ONE** | 0 | 3 events covering 4 skill documents (the 4th by a coder reading a bundled npm skill; see below) | 0 | None recorded | Main notes claim `verification-before-completion` in 9 notes and `writing-plans` in 2; the T-005 coder claims verification-before-completion |
| **NONE** | 0 | 0 | 0 | None | None |

**MAX, per skill**

| Skill | Calls | Tasks and situations |
|---|---|---|
| superpowers:test-driven-development | 13 | T-002, T-004, T-005 (twice: first run and fix round), T-006, T-007, T-008, T-009, T-010, T-011, T-012, T-014, T-015. Invoked at the start of each coder task before writing tests. Skipped in T-003 (the coder admitted it never called the Skill tool), T-013 (acceptance tests) and T-016 |
| superpowers:verification-before-completion | 10 | T-004, T-005 fix round, T-006, T-007, T-008, T-010, T-011, T-012, T-013, T-015. Invoked just before reporting, after full test runs |
| superpowers:systematic-debugging | 3 | T-012 (two test-selector failures), T-013 (the E2E failure cascade), T-014 (called at the start to find the root cause of the typing bug) |
| playwright-cli | 2 | T-006 (browser smoke test, blocked by missing libraries), T-013 (E2E exploration and debugging) |
| superpowers:brainstorming | 1 | T-001 planning |
| superpowers:writing-plans | 1 | T-001 planning |
| superpowers:subagent-driven-development | 1 | T-002, right before the first coder delegation |
| superpowers:requesting-code-review | 1 | T-005, before dispatching the Opus reviewer |
| superpowers:receiving-code-review | 1 | T-015, the fix-wave coder checking each finding against the code |
| dataviz | 1 | T-010 (chart palette; the coder then ran `validate_palette.js`, once with `--help`, then for light and dark) |

The `fix-loop.md` read (T-005) preceded the SendMessage fix round, and `final-review.md` (T-015) preceded the whole-branch review dispatch.

**How skill use changed during the MAX run.** After the T-003 coder said "I did not invoke the Skill tool", main's later briefs required Skill-tool invocation. Coder calls followed from T-004 on. The T-011 brief for the haiku coder says "You must actually invoke them through the Skill tool".

**ONE, the three read events**

| Read event | Task | What was read | Why |
|---|---|---|---|
| E#25–26 | T-001 | `writing-plans` (lines 1–80) and `verification-before-completion` (lines 1–60), via one `sed` command | For planning and verification. The note says the skills were "not exposed via the Skill tool" |
| E#189 | T-005 coder | `test-driven-development` (first 60 lines) | The coder's tests-first claim is matched by a failing run before implementation |
| E#496 | T-007 coder | The expo-sqlite package's bundled skill (grep of `SKILL.md`, plus `references/web-and-config.md`) | Metro/wasm web configuration |

Beyond these reads, the brief text main wrote into a scratchpad `common.txt` told every coder that the superpowers skills exist as files "read and use them if helpful". Coders then reported "superpowers not read" in nearly every note.

**MULTI, situations**

- `writing-plans` was invoked once for the T-001 plan.
- playwright-cli was used for container checks (PRE-001), for browser checks of the templates UI (T-006) and the active workout UI (T-007), for failed stats-screen checks (T-009), and for a manual sign-up and sync check (T-010). All of these were CLI runs, not the skill.
- In T-011 the E2E used the npm library `@playwright/test` instead.
- Coders wrote "Skills: none invoked" in almost every note.

### 4.2 Other skill-adjacent activity (not counted above)

- Template-generated agent instructions: `AGENTS.md` and `.claude/settings.json` (enabling `expo@claude-plugins-official`) were read and deleted in MAX (T-006) and NONE (T-007). `AGENTS.md` was read from `/tmp` in ONE (T-007). NONE's coder cited `AGENTS.md` as a reason for choosing expo-router.
- MAX's first reply listed `taste-skill`, ponytail and superpowers skills as available. MULTI answered "yes" when the operator asked about taste, ponytail and superpowers. taste-skill was never used in any run.

---

## 5. Other observations: how the logs and agent approaches differ

1. **Skills changed process, not product scope.** In MAX, TDD calls line up with red-then-green evidence (failing test run before implementation) in T-004 through T-012. In the T-003 coder run, tests were written after the code and the first run passed 38/38. In MULTI, ONE and NONE, tests were mostly written alongside or after code, but with failing runs in many tasks. Whether skills improve quality cannot be established from four single runs with different designs.
2. **Verification rigour.** MAX combined sequential tasks, per-task main verification, two independent reviews and a real-browser E2E. ONE had one independent review plus fix regression tests, and NONE had neither. MULTI used browser E2E and axe but no independent review.
3. **Defects found by different mechanisms.**
   - Independent review found sync, auth and data-loss defects in MAX and ONE. Both reviews flagged account-switch/cursor/wipe problems in the sync layer, which suggests a common weak spot in the specification.
   - Real-browser E2E found UI and offline defects (focus loss in MAX, blank offline page in MULTI) that unit tests had not caught.
   - NONE and ONE did not run a browser, so that class of defect could not have appeared in their logs. This is a limit of the evidence, not proof that those apps lack such defects.
4. **Parallelism versus cost.** MAX's sequential approach gave the fewest cross-agent test failures but the longest wall-clock time. MULTI's three parallel coders plus browsers caused load-driven failures. ONE and NONE used batches with fewer visible side effects, but still had cross-agent failures.
5. **Note-keeping discipline.** MAX wrote verification notes for almost every task. MULTI and NONE wrote five main notes each, so many verification decisions are visible only in events. All logs record cases where main's note timestamps precede the events, and where notes omit failures visible in events.
6. **Self-reports versus events.**
   - MAX and ONE repeatedly record notes claiming skills that were not invoked, especially `verification-before-completion`.
   - MAX's T-004 main note supposed that the coder had not used the Skill tool. The events show two Skill calls.
   - ONE's T-005 note claims `verification-before-completion` with no SKILL.md read observed.
7. **Process-level quirks.**
   - ONE: stale wake-up crons delivered as `UserPromptSubmit`. MAX: sudo denial known only from a note, and a 15-minute event gap in T-013.
   - MAX: nodemailer's high advisory was avoided by checking the audit.
   - MULTI: PRE-001 operator work done before the build prompt.
   - MAX, MULTI and ONE: Bash `pkill` killing the agent's own shell, a failure repeated across runs without any run adopting a lasting fix.
8. **Requirement outcomes differ in places.**
   - MAX did not implement encryption at rest (NFR-18) and marked it not verifiable. The other three did.
   - MAX added an SMTP mailer through nodemailer, while MULTI, ONE and NONE left real mail as an open item.
   - Native Apple/Google sign-in was fully absent in MAX and MULTI, partial in NONE, and wired with an injectable verifier in ONE.
   - FR-21 time editing in MAX and ONE was partly missing.
9. **Logging scope differences.**
   - MAX's log is the most detailed (73 issues, 16 observers, per-task metrics).
   - ONE's section 3.4 lists hand-backs and wake-ups as "other" interventions, which inflates its table compared with the others.
   - NONE's log uses batch entries (B-1…B-4) rather than separate main entries.
   - The observers' definitions of "failed command" and "skill use" differ between logs (see 2.1 and 4.1), so cross-log comparison of these counts needs care.
