# @workout/e2e — browser acceptance tests (Playwright)

Chromium, phone viewport (390×844), 1 worker. The config starts the API server (port 8799, in-memory DB) and a
static server for the Expo web export (port 8081, `static-server.mjs`).

| Spec | Covers |
| --- | --- |
| `journey.spec.ts` | AC-2, AC-3, NFR-1, NFR-3, FR-12: template → workout → History → Stats, then "Last time" + pre-fill |
| `resume.spec.ts` | FR-13: active workout survives a reload |
| `offline-sync.spec.ts` | AC-2, NFR-12, FR-31: workout logged offline on device A shows up on device B |
| `export-delete.spec.ts` | AC-6, FR-34, FR-35: CSV download, privacy policy, account deletion |
| `template-typing.spec.ts` | FR-7: known bug, marked `test.fail()` until fixed |

## Run

```bash
cd src/e2e && npm install                      # once
cd ../app && EXPO_PUBLIC_API_URL=http://localhost:8799 npx expo export --platform web   # build the web app
cd ../e2e && npx playwright test               # or from src/: npm run e2e
```

The API URL is inlined at export time, so rebuild with `EXPO_PUBLIC_API_URL=http://localhost:8799` before running.
Ports 8799 and 8081 must be free (outside CI, already-running servers on those ports are reused).

## Browser and system libraries

Uses Playwright's bundled Chromium (`npx playwright install chromium`). Chromium needs system libraries (NSS, ATK,
X11/xcb, cairo/pango, ALSA, …):

- With root (CI): `npx playwright install --with-deps chromium`.
- Without root: `npm run setup:libs` downloads the Ubuntu packages with `apt-get download` (no sudo), unpacks them
  into `.deps/root` and writes `.deps/fonts.conf`. `playwright.config.ts` then sets `LD_LIBRARY_PATH` and
  `FONTCONFIG_FILE` for the browser automatically. The package list targets Ubuntu 26.04 (arm64 tested).
