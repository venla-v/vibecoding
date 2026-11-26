# Code size comparison of the four projects

Date: 2026-11-26
Projects (folder `codefile/`): `skilless_src`, `skillfull_src`, `multipleskills_src`, `maxskills_src`.
All four implement the same requirements: a workout-logging app with an account/sync backend.

## How it was counted

- **Counted:** every file the agents wrote: source code, tests, configuration (`package.json`, `tsconfig`, Jest/Vite/Playwright/Babel configs, CI workflow, `.gitignore`, `.env.example`), documentation (`*.md`) and image assets.
- **Excluded:** generated or installed content (`node_modules/`, `dist/`, `dist-web/`, `.expo/` cache, `test-results/`, `e2e/.deps/` (system libraries maxskills downloaded for Playwright), `package-lock.json`, runtime SQLite databases (`data/`, `dev.db`) and `.DS_Store`.
- **Lines** means physical lines, including blank lines and comments. "Non-blank" leaves out empty lines.
- **Categories:**
  - *Source* means application code (`.ts/.tsx/.js/.css/.html/.sh`), not tests.
  - *Tests* means unit, integration and e2e tests (`*.test.*`, `*.spec.*`, `__tests__/`, `test/`, `e2e/`).
  - *Config* covers JSON, YAML and tool configs.
  - *Docs* is Markdown.
- Test cases are counted approximately as `it(` / `test(` calls at the start of a line.

## Summary in text

- **skilless_src** is the largest project: **226 files and 20,180 lines** (18,396 non-blank). That breaks down as 148 source files with 12,816 lines, 46 test files with 5,773 lines, 7 Markdown documents with 1,098 lines and 19 config files with 493 lines. It has about 322 test cases.
- **skillfull_src** comes second at **210 files and 18,858 lines** (17,276 non-blank): 131 source files with 11,893 lines, 49 test files with 6,009 lines, one README with 407 lines and 23 config files with 549 lines. It has the most tests, about 332 test cases.
- **multipleskills_src** is much smaller: **111 files and 7,359 lines** (6,718 non-blank). It has 73 source files with 4,969 lines, 23 test files with 1,996 lines, 2 docs with 183 lines and 10 config files with 211 lines. It has about 122 test cases.
- **maxskills_src** is the smallest by lines but not by files: **131 files and 6,653 lines** (6,109 non-blank). It has 65 source files with 3,266 lines, 32 test files with 2,658 lines, 4 docs with 103 lines and 24 config files with 626 lines. It has about 193 test cases.

## Summary table

| Metric | skilless | skillfull | multipleskills | maxskills |
|---|---:|---:|---:|---:|
| **Files total** | **226** | **210** | **111** | **131** |
| **Lines total** | **20,180** | **18,858** | **7,359** | **6,653** |
| Non-blank lines | 18,396 | 17,276 | 6,718 | 6,109 |
| Source files | 148 | 131 | 73 | 65 |
| Source lines | 12,816 | 11,893 | 4,969 | 3,266 |
| Test files | 46 | 49 | 23 | 32 |
| Test lines | 5,773 | 6,009 | 1,996 | 2,658 |
| Test cases (≈) | 322 | 332 | 122 | 193 |
| Docs files / lines | 7 / 1,098 | 1 / 407 | 2 / 183 | 4 / 103 |
| Config files / lines | 19 / 493 | 23 / 549 | 10 / 211 | 24 / 626 |
| Image assets | 6 | 6 | 3 | 6 |
| Test lines : source lines | 0.45 | 0.51 | 0.40 | **0.81** |
| Avg lines per source file | 86.6 | 90.8 | 68.1 | 50.2 |
| Median lines per source file | 50 | 57 | 54 | 28 |
| Source/test files > 300 lines | 8 | 11 | 3 | 3 |
| Installed npm packages (≈, excluded above) | 889 | 1,033 | 171 | 1,040 |
| Folder size incl. node_modules | 868 MB | 747 MB | 155 MB | 806 MB |

### Lines per layer (source + tests)

| Layer | skilless | skillfull | multipleskills | maxskills |
|---|---:|---:|---:|---:|
| Mobile/web app: source | 7,929 | 5,980 | 4,343 | 2,319 |
| Mobile/web app: tests | 2,942 | 2,420 | 1,393 | 1,382 |
| Shared core library: source | 3,027 | 3,890 | n/a | 565 |
| Shared core library: tests | 1,891 | 2,205 | n/a | 552 |
| Backend: source | 1,711 | 2,023 | 626 | 382 |
| Backend: tests | 940 | 1,384 | 353 | 353 |
| E2E tests (separate) | n/a (in app) | n/a | 250 | 371 |
| Scripts (shell) | 149 | n/a | n/a (in server) | n/a |

## Interesting observations

1. **Two size groups.** skilless and skillfull are both around 19–20k lines. multipleskills and maxskills are both around 7k lines, roughly **a third of the size**. The difference is mostly in application source: maxskills has about a quarter of skilless's source lines (3.3k vs 12.8k).

2. **Fewer lines did not mean fewer files for maxskills.** maxskills has fewer lines than multipleskills but 20 more files. Its files are very small (median **28 lines** per source file, against 50–57 in the others). The code is split into many small modules: a `packages/core` workspace, many screen and component files, and a separate `e2e` package. It also has the most config files (24) of any project, since four npm packages each have their own `package.json`/`tsconfig` and the Expo app adds more.

3. **maxskills puts the most weight on tests.** Its test-to-source ratio is **0.81**: nearly as many test lines as source lines. The other three are at 0.40–0.51. maxskills also has more test cases than multipleskills (193 vs 122) even though it has less code.

4. **skillfull has the most tests overall.** It has the most test files (49), test lines (6,009) and test cases (≈332), and the most `describe` blocks (101). Its tests are the most structured, mirroring `core/src/{db,api,sync,analytics}` in `core/test/{db,api,sync,analytics}`.

5. **multipleskills chose a different, lighter stack, which shows in every number.** It is the only project that is not React Native/Expo. It is a **Vite + React web app (PWA)** with Dexie/IndexedDB and a Fastify backend, and it is the only one with `.css` and `.html` source files (8 CSS files, 313 lines). It has no shared core package and only 2 npm workspaces. As a result it has about **171 installed packages and 155 MB on disk**, against roughly 900–1,000 packages and 750–870 MB for the Expo-based projects.

6. **Documentation differs a lot.** skilless wrote the most documentation by far: 7 Markdown files and 1,098 lines (README, PRIVACY.md, docs/OPERATIONS.md, a README per package and AGENTS.md). It is also the only project with operational shell scripts (backup, restore, test-all). skillfull put everything into one large README of 407 lines. maxskills has the least: 103 lines over 4 short READMEs, and its root README is only 13 lines.

7. **Backends are small in every project.** The backend is the smallest layer everywhere, at 382–2,023 source lines. maxskills's backend is just 5 source files, and one file (`server/src/app.ts`, 307 lines) holds most of it. skillfull's backend is the largest and most split up, with `middleware/`, `auth/`, `sync/` and `routes/` folders.

8. **Where the biggest files are tells you where the effort went.** Sync and account logic are the largest files in most projects:
   - skilless: `core/src/sync.ts` is 588 lines and `AccountScreen.tsx` is 560.
   - skillfull: the biggest file is the English i18n strings file (`app/src/i18n/en.ts`, 498 lines), followed by `syncClient.test.ts` (469) and `auth.test.ts` (396).
   - multipleskills: `ActiveWorkout.tsx` (366 lines) is the largest.
   - maxskills: two of its three largest files are tests (`server/src/app.test.ts`, 345 lines, and `accountScreens.test.tsx`, 307).

9. **Files left over from building and running.** A few files are not source but were left in the source folders: built `dist/` folders, an `.expo` web cache, Playwright `test-results/`, and SQLite dev databases in all four projects. maxskills also left `e2e/.deps/`, a folder of Debian system libraries and fonts it downloaded so Playwright could run in the container. skillfull includes a real `app/.env` next to `.env.example`, though it contains only placeholders and comments saying "None of these values are secrets". These were all excluded from the counts above.

10. **Similar shape across the projects.** Excluding multipleskills, every project has the same three-part layout: an Expo app, a backend and a shared TypeScript core. Code in TypeScript (`.ts`/`.tsx`) makes up more than 95% of the source and test lines in every project.
