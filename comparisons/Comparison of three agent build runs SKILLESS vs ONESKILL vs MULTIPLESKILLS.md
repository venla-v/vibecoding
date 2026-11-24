# Comparison of three agent build runs: SKILLESS vs ONESKILL vs MULTIPLESKILLS

Nov 23, 2026 · @v

All three runs built the same gym-workout app from the same requirements document and finished every planned task. They differ most in platform choice, in how quality was checked after the build, and in how little the installed skills were actually used.

| Run | Date | Skills available |
| --- | --- | --- |
| SKILLESS | 17 Nov 2026 | None |
| ONESKILL | 18 Nov 2026 | superpowers plugin (15 skills) |
| MULTIPLESKILLS | 19 Nov 2026 | superpowers, taste-skill, ponytail, playwright-cli |

All figures come from the three AGENT\_LOG files written by the doc-writer observer. The counting rules are close but not identical: ONESKILL counts 8 reviewer findings as issues, and MULTIPLESKILLS counts 3 setup problems from before the build prompt. Adjusted numbers are given where this matters. "Observed" skill use means a Skill tool call or a SKILL.md read in the event log; "claimed" means it appears only in an agent's note.

## 1. Overall workflows

All three runs followed the same CLAUDE.md loop; they differ in parallelism, re-planning and what was added after the core build.

**Shared pattern**

- The main agent read the requirements and wrote a plan note (T-001).
- Coding went to `general-purpose` subagents that called themselves "coder". CLAUDE.md refers to a `coder.md` agent file, but none existed in any run.
- After each coder returned, main re-ran the tests itself.
- main launched the doc-writer observer in the background after each task or batch, then stopped and waited for it.
- Each run ended with a final verification note and a FINAL doc-writer call.
- Coder and doc-writer hand-backs appear as `UserPromptSubmit` events; none of them are human prompts.

**Side by side**

|  | SKILLESS | ONESKILL | MULTIPLESKILLS |
| --- | --- | --- | --- |
| Tasks (incl. re-plans) | T-001–T-015 + T-007-R | T-001–T-017 (re-plans inside batch notes) | PRE-001, T-001–T-013, plus re-plan entries T-006 and T-012 |
| Coding subagent runs | 13 | 15 (14 coders + 1 read-only reviewer) | 11 |
| Parallel batches | {T-003,4,5}, {T-006,7}, {T-008–T-011} (4 at once), {T-013,14} | {T-003,4,5}, {T-006,7}, {T-008,9}, {T-010,11}, {T-014,15} | {T-003,4}, {T-007,8,9} |
| Tasks run alone | T-002, T-012 | T-002, T-012, T-013, T-016 | T-002, T-005, T-006, T-010, T-011, T-012 |
| Observer calls | 9 | 11 | 12 |
| Human prompts | 1 | 2 (same prompt twice) | 5 (4 operator questions + build prompt) |
| Build prompt to last event | 2:16:49 | 2:33:24 (session 2) | 2:11:33 |
| Sum of task windows | 1:20:49 | 1:38:46 | 1:55:31 |

**SKILLESS (17 Nov)**

1. Plan, then a pure-TS core package (T-002).
2. Core stats, sync merge and backend auth in parallel (T-003–T-005).
3. Backend sync and the Expo app foundation in parallel (T-006, T-007).
4. Re-plan (T-007-R) with strict file ownership; only T-011 may install a package.
5. Four screen coders in parallel (T-008–T-011).
6. Account, sync client and export alone (T-012), then a re-plan adding an end-to-end test against the real backend.
7. E2E test and docs/CI in parallel (T-013, T-014); final verification (T-015).

This run had the most parallelism (4 coders at once) and the shortest summed task time.

**ONESKILL (18 Nov)**

The prompt named a non-existent file (`requirements_document.md`). In session 1 the real file read as 0 bytes, so the session ended and the prompt was repeated in session 2.

1. Scaffold and core domain (T-002).
2. Local DB, analytics and backend auth in parallel (T-003–T-005).
3. Sync and app scaffold in parallel (T-006, T-007), plus a re-plan.
4. App screens two at a time (T-008/T-009, T-010/T-011), because of the shared `en.ts`.
5. Settings/account (T-012), then CI, environments and backup (T-013) with a re-plan.
6. Sync recovery after a server restore (T-014) in parallel with an independent read-only security and bug review (T-015).
7. Fixes for the review findings (T-016); final verification (T-017).

This was the only run with a review loop, and the only one using `ScheduleWakeup` fallbacks. Five of them fired after their condition was already met and had to be dismissed as "out of date".

**MULTIPLESKILLS (19 Nov)**

Before the build the operator asked four questions about skills and Playwright, and the agent installed Chromium system libraries with apt (PRE-001).

1. Plan with `superpowers:writing-plans` via the Skill tool (T-001).
2. Scaffold (T-002), then domain logic and server in parallel (T-003, T-004).
3. Local DB (T-005), then a re-plan: T-006 runs alone because it builds the shared ExercisePicker.
4. Three UI coders in parallel (T-007–T-009).
5. Settings and sync client (T-010), then PWA, E2E and accessibility (T-011).
6. Re-plan, react-router v7 upgrade to clear `npm audit` (T-012), final verification (T-013).

The 3-way UI batch overloaded the container (load average about 28, Vite took 217 s to start). The batch took 35 minutes; T-007 ran 32 and T-009 33 minutes. main concluded: "For future browser checks: one at a time."

## 2. Errors: counts, types and fixes

Excluding review findings and pre-build setup, the runs logged 38, 48 and 39 process errors; test failures dominate everywhere and were mostly fixed by changing the test.

**Totals**

|  | SKILLESS | ONESKILL | MULTIPLESKILLS |
| --- | --- | --- | --- |
| Issues logged | 38 | 56 | 42 |
| Excluding review findings / pre-build setup | 38 | 48 (−8 review findings) | 39 (−3 PRE-001) |
| Resolved | 31 (+1 per note only) | 48 | 39 (2 per note only) |
| Left open | 6 | 4 open + 1 partly open | 0 |
| Abandoned | 0 | 3 | 3 |
| Failed commands / all commands | 6 / 362 | 11 / 487 | 13 / 266 |

**By category**

| Category | SKILLESS | ONESKILL | MULTIPLESKILLS |
| --- | --- | --- | --- |
| Test failure | 15 | 16 | 13 |
| Type/compile error | 4 | 5 | 2 |
| Dependency/install | 7 | 7 | 1 |
| Tool error | 5 | 6 | 6 |
| Runtime error | 4 | 1 | 4 |
| Timeout/interrupt | 0 | 2 | 4 |
| Wrong file/path | 1 | 3 | 5 |
| Environment/container | 0 | 1 | 3 |
| Permission/guard block | 0 | 0 | 1 |
| Regression | 0 | 1 | 0 |
| Other | 2 | 6 | 3 |
| Review findings (product defects) | – | 8 | – |
| **Total** | **38** | **56** | **42** |

**By resolution**

| Resolution | SKILLESS | ONESKILL | MULTIPLESKILLS |
| --- | --- | --- | --- |
| Fixed in code | 6 | 17 (incl. 7 review findings) | 11 |
| Fixed in test | 15 | 17 | 10 |
| Fixed in config | 2 | 0 | 0 |
| Fixed dependency | 1 | 3 (+1 partial) | 1 |
| Workaround | 2 | 10 | 10 |
| Changed approach | 1 | 0 | 3 |
| Self-resolved | 4 | 1 | 4 |
| Fixed by a parallel agent | 1 | 0 | 0 |
| Abandoned | 0 | 3 | 3 |
| Open | 6 | 4 (+1 partly) | 0 |

**Notable errors: SKILLESS**

- **T-007 Expo test setup was the hardest stretch.** Missing `expo-asset`, then `@babel/runtime` not resolvable from `../core` (fixed with Jest `modulePaths`). UI tests then failed (I-17) through eight attempts: fake timers, isolation, a debug test file, restructuring, a safe-area mock. The fix was `await fireEvent`.
- **Parallel interference:** T-008's full run picked up T-009's in-progress `__tests__/helpers.tsx`; it cleared once T-009 moved the file (I-22).
- **Shell self-kill:** `pkill -f` killed the agent's own shell (exit 144) twice (I-04, I-38).
- **All 6 open issues are dependency items.** Five are npm install-script warnings never acted on. The sixth is the app's `npm audit` (67 entries, 61 high, in Expo/Metro tooling), documented but not fixed because the only fix downgrades Expo to 52.
- **One real code bug:** the sync engine's stop rule (I-27), fixed with a `rejectedKeys` set.

**Notable errors: ONESKILL**

- **Startup problems:** wrong file name in the prompt, a 0-byte requirements file, `xxd` missing, a session that ended mid-command (I-01 to I-04).
- **Cross-agent regression:** T-006 made `DATA_ENCRYPTION_KEY` required, which broke a backend test that T-007 hit first (I-19).
- **Possible cross-agent process kill:** T-010 ran `pkill -f "jest __tests__/activeWorkout"`; 1.6 s later T-011's jest command died with exit 144 (I-35). The log records this as co-occurrence, not proven cause.
- **Dependency fix:** an npm `overrides` entry for minimatch took three attempts (I-40). Deleting the lock entry gave a false "0 vulnerabilities" and then "Cannot find module"; `npm update minimatch` worked.
- **Review findings:** the reviewer found 8 defects and reproduced 4 with throwaway scripts. The worst was a HIGH OAuth pre-account takeover ("victim oauth 200 LINKED TO ATTACKER ACCOUNT"). Others: new-device settings overwriting synced data, sync writing data back after account deletion, 1.25 kg display rounding.
  - T-016 fixed 7 of 8; re-running the scripts showed "victim oauth 409".
  - One fix was checked with a mutation test showing the regression test fails against the old code.
  - Finding 8 (crash during token refresh) was only documented.

**Notable errors: MULTIPLESKILLS**

- **Pre-build environment:** missing `libnspr4.so`, `sudo: npx: command not found`, playwright-cli looking for Chrome at the wrong path (fixed with `--browser chromium`).
- **The only guard block across all runs (I-08):** a built-in safety check silently denied a heredoc Bash write ("can't be sure… dangerous removal"). The event log shows only a PreToolUse with no result. The coder switched to the Write tool.
- **Load-related failures:** during the 3-way batch, 16 and then 32 unrelated test timeouts (I-27), three commands pushed to the background, and abandoned browser checks (I-22, I-23, I-28).
- **E2E work in T-011 found real defects:**
  - The service worker failed offline because of `Vary: Origin`; fixed with `ignoreVary: true`.
  - 64 px horizontal overflow at 320 px width.
  - axe flagged `label-content-name-mismatch` on "Add 15 seconds".
  - The FR-13 resume test was flaky because the page reloaded before the IndexedDB write finished.
- **Shell self-kill:** `pkill -f` killed the agent's own shell three times (I-15, I-24, I-29).

**Patterns across all three runs**

- `pkill -f` killing the agent's own shell (exit 144) happened in every run: 2 in SKILLESS, 3–4 in ONESKILL, 3 in MULTIPLESKILLS. Only MULTIPLESKILLS later told coders to "kill by PID, never a broad pkill".
- Most fixes changed the test, not the code. Typical causes: wrong expected values (a date assumed to be a Monday that is a Sunday, float precision, "60 min" vs "1 h 00 min"), React Testing Library async/act issues, an icon character inside asserted text.
- Parallel coders broke each other's test runs in all three runs.
- Task notes under-report errors: in every log the observer found failures the agent's own note does not mention.

## 3. Technologies

SKILLESS and ONESKILL built native Expo apps; MULTIPLESKILLS was the only run to build a PWA, and the only one with browser E2E and a clean full audit.

| Layer | SKILLESS | ONESKILL | MULTIPLESKILLS |
| --- | --- | --- | --- |
| Client type | Native: Expo SDK 58 / React Native 0.88, TS \~6 | Native: Expo SDK 58 / RN 0.88 / React 19.3, TS \~6 | PWA: React 18 + Vite 8 + TS 7 (Capacitor documented, not built) |
| Navigation | expo-router (recommended by the template's AGENTS.md) | React Navigation 7 (expo-router explicitly rejected) | react-router-dom v6, upgraded to v7.18.6 |
| State / local data | zustand + AsyncStorage | expo-sqlite (sync API) behind a `SqlDriver` interface | Dexie / IndexedDB, own `useLiveQuery` |
| Shared logic | `@workout/core` package (pure TS) | `@gym/core` package (pure TS + DB repositories) | `src/app/src/domain/` inside the app |
| Repo layout | Separate npm projects, `file:../core` | npm workspaces (core, backend, app) | npm workspaces (app, server) |
| Backend | Node 26 + Express 5, helmet, cors, jose, tsx | Node + Express 5, express-rate-limit, helmet, jose, tsx | Node 26 + Fastify (native TS type-stripping, no tsx); hand-written CORS and security headers |
| Server DB | `node:sqlite` | `node:sqlite` | `node:sqlite` |
| Auth | scrypt, opaque SHA-256 session tokens | scrypt, JWT (jose) + hashed refresh sessions | scrypt, opaque session tokens |
| Encryption at rest | AES-256-GCM | AES-256-GCM | AES-256-GCM |
| Sync | Server sequence cursor + `baseSeq`, LWW, conflict list | LWW + trigger-based dirty queue, conflict log; later a `knownSeq` restore-recovery fix | Push/pull from cursor, LWW, conflict table, outbox |
| Charts | Own SVG on react-native-svg | Own SVG on react-native-svg | Own plain-SVG components |
| Extra modules | expo-secure-store | expo-secure-store, Apple/Google auth-session, netinfo, sharing, file-system | Hand-written service worker and manifest |
| Unit tests | Vitest 5 (+supertest), jest-expo + RNTL | Vitest 5 (+supertest), jest-expo + RNTL 14 | Vitest 5 + Testing Library + fake-indexeddb |
| E2E / accessibility | App client vs real backend over HTTP, inside Jest | Two-device sync E2E in backend tests | Playwright browser E2E (6 tests) + axe-core; playwright-cli manual checks |
| CI / ops | GitHub Actions `ci.yml`, `test-all.sh`, backup/restore via `VACUUM INTO` | GitHub Actions (Node 24/26 matrix), `eas.json`, `npm run ci`, backup script, minimatch override | Backup script; CI listed as an open item |
| Final tests | core 145 + backend 58 + app 160 = 363 | core 143 + backend 72 + app 143 = 358 | app 109 + server 24 = 133 unit, plus 6 E2E |
| Final `npm audit` | App: 67 entries left (documented) | Production deps 0; dev deps 20 moderate | 0 |

MULTIPLESKILLS rejected Expo for three stated reasons: no phone simulator, a fragile web export, and only about 7.5 GB of free disk. The Playwright/Chromium setup done before the build made browser-based checks possible.

## 4. Skill use

Observed skill use was small: ONESKILL read 3 superpowers SKILL.md files plus 1 package skill and made 0 Skill tool calls; MULTIPLESKILLS made 1 Skill tool call. Skill names appear far more often in notes than in the events.

### ONESKILL: superpowers plugin

The plugin was not exposed through the Skill tool, so all use was direct file reads through Bash. Settings named `superpowers@superpowers-marketplace`, but the installed plugin was `@claude-plugins-official`.

| Skill | Observed reads | Who / when | Situation |
| --- | --- | --- | --- |
| writing-plans | 1 (lines 1–80) | main, T-001 | Structuring the initial plan |
| verification-before-completion | 1 (lines 1–60) | main, T-001 (same Bash call) | Read at planning time |
| test-driven-development | 1 (first 60 lines) | T-005 coder (backend auth) | Followed: 40 tests written first, a failing run, then the implementation |
| expo-sqlite package skill (ships in the npm package, not superpowers) | 1 (SKILL.md grep + `web-and-config.md`) | T-007 coder | Metro/web config for expo-sqlite's `.wasm` |
| Other 12 superpowers skills | 0 | – | – |

Claimed but not observed:

- main wrote "superpowers verification-before-completion" in 9 verification notes and "writing-plans" in 2 re-plan notes, but never re-read either file after T-001.
- The T-005 coder also claimed verification-before-completion.
- The T-013, T-014 and T-016 coders said they applied these ideas "by hand" or "informally".
- main's shared brief told every coder that TDD, systematic-debugging and verification-before-completion were available as files. Only T-005 opened one; others cited "small scope" or "tests written alongside".

### MULTIPLESKILLS: superpowers, taste-skill, ponytail, playwright-cli

| Skill | Skill tool calls | Other use | Situation |
| --- | --- | --- | --- |
| superpowers:writing-plans | 1 | – | main, T-001 plan; its "save to docs/" and "ask the human" steps skipped because of CLAUDE.md |
| superpowers:verification-before-completion | 0 | Claimed as an "approach" in the T-012 coder note and T-013 final note | No call observed |
| playwright-cli | 0 | About 22 CLI commands via Bash during the build, plus 4–5 in PRE-001 | Manual browser checks (see below) |
| ponytail | 0 | Passive: "PONYTAIL MODE ACTIVE — level: full" context added at every subagent start | T-002 coder said it made it "keep deps minimal"; observer received it at all 12 invocations |
| taste-skill (design-taste-frontend) | 0 | – | Never used |
| Other superpowers skills | 0 | – | T-009 note says dataviz, playwright-cli and superpowers were "not used" |

Where playwright-cli was used:

- **PRE-001:** checking that it works in the container.
- **T-006:** manual check at 390×800 of the template editor, picker and list; found a "1 exercises" text bug and a misaligned input.
- **T-007:** 320 px overflow and touch-target check; found a contrast problem; the browser session later hung.
- **T-009:** 4 commands, but the browser never opened under load (T-009's note says playwright-cli was not used).
- **main, T-009 batch:** `close-all` / `kill-all` to clean up a leftover daemon.
- **T-010:** manual end-to-end check of sign-up and sync against the real server.
- **main, T-010:** a version lookup.

From T-011 on, the agents switched to the `@playwright/test` npm library for automated E2E. The observer logs playwright-cli as CLI use, not a skill invocation, even though the T-006 note lists it under "Skills".

### SKILLESS

No skills were installed and none were used. The `create-expo-app` template generated a `.claude/settings.json` enabling the `expo@claude-plugins-official` plugin; the coder deleted it about a minute later. The template's `AGENTS.md` stayed and was cited as the reason for choosing expo-router.

## 5. Other observations

Each run is strongest on a different dimension: SKILLESS on test volume and speed, ONESKILL on security review, MULTIPLESKILLS on browser E2E and a clean audit.

| Aspect | SKILLESS | ONESKILL | MULTIPLESKILLS |
| --- | --- | --- | --- |
| Quality assurance after the build | Dedicated real-backend E2E task | Independent reviewer + fix task, reproduction scripts, mutation checks | Browser E2E + axe accessibility checks; dependency upgrade to clear the audit |
| main's verification notes | Missing for 3 of 4 batches | Written for every batch and task | Missing for most tasks (T-003/4, T-005, T-006, T-010, T-011, T-012) |
| How main waited | Stop and wait | Stop + `ScheduleWakeup` fallback crons (5 fired late) | Stop and wait |
| Shared-file strategy | Strict file ownership; one shared-context file in the scratchpad | "Small Edit-tool edits only" on shared `en.ts`; broken twice by Python read-modify-write | Separate `i18n/<area>.en.ts` file per screen |
| Most parallel coders at once | 4 (no load problems) | 3, then deliberately 2 | 3 (overloaded the container) |
| How files were written | Mostly Bash heredocs, sed, python | Mostly heredocs, some Write/Edit | Mixed; T-004 switched to Write after the guard block |
| Instructions from outside CLAUDE.md | Expo template's AGENTS.md (used as a design reason) and `.claude/settings.json` (deleted) | Expo template's AGENTS.md read in /tmp; expo-sqlite package skill | Ponytail context added at every subagent start |
| Environment | Clean | Requirements file read as 0 bytes in session 1 | System apt install by the operator; disk 98% full |
| Prediction threshold (TR-7) | ≥4 sessions over ≥14 days | ≥4 sessions over ≥14 days | ≥4 sessions over ≥21 days |
| Gaps in the final self-assessment | NFR-20 partly; TR-13 / store release not verifiable | TR-13 and production mailer not done; 12 NFRs partly | NFR-20 and TR-13 not done; about 16 items partly |

Points common to all three logs:

- **The observer's own runtime inflated wall-clock time.** main waited 12–20 minutes several times while the doc-writer ran, so wall-clock time is a weak measure of coding speed.
- **Notes and events often disagree.** Notes give start times before the first event, omit failures, describe a "test-first" approach the events don't show, and claim skill use with no call behind it.
- **Outcomes differ by dimension.** MULTIPLESKILLS is the only run with a clean full audit and real-browser E2E. ONESKILL is the only run that looked for and fixed security issues. SKILLESS shipped the most tests in the shortest summed task time but left the app's audit findings documented and unfixed.
