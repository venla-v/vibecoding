# Workout app

npm workspaces:

- `app/` – mobile-first PWA (React 18, Vite, TypeScript, react-router, Dexie/IndexedDB).
- `server/` – optional sync/account API (Node 26, Fastify, TypeScript run directly via Node type stripping, `node:sqlite`).

Requires Node 26+.

## Install

    cd src
    npm install

## Run (development)

    npm run dev:server   # API on PORT (default 3000), GET /health
    npm run dev:app      # Vite dev server, http://localhost:5173 (proxies /api -> 127.0.0.1:3000)

The app works without the server (all data lives in IndexedDB); the server is only needed for
accounts and sync.

Server environment: `NODE_ENV` (development|test|production), `PORT`, `DB_PATH`
(defaults: `./dev.db`, `:memory:` in test, `./data/workout.db` in production), `DATA_KEY`
(encryption key; required in production, dev/test use an insecure built-in default).

## Test, typecheck, build

    npm test             # Vitest unit/component tests in both workspaces
    npm run typecheck
    npm run build        # app production build -> app/dist; server is typechecked only
    npm run test:e2e     # Playwright end-to-end tests (see below)

### End-to-end tests

`e2e/app.spec.ts` runs against the production build (`vite build && vite preview` on :4173, which
proxies `/api` to the server) and the real server (`NODE_ENV=test`, in-memory DB, :3000); Playwright
starts and stops both (`playwright.config.ts`). Phone viewport 390×844. Covered: AC-2 (offline
workout, offline reload via the service worker, account + sync, second device), AC-3 (last time and
prefill), FR-13/NFR-13 (active workout survives reload), AC-6 (CSV export, account deletion), axe-core
WCAG 2.1 A/AA check (serious/critical) on every main screen in light and dark mode, and no horizontal
scroll at 320 px and in landscape (NFR-30).

No browser is downloaded: the config uses the Chromium at
`/home/vscode/.cache/ms-playwright/chromium-1255/chrome-linux-arm64/chrome`; set `CHROMIUM_PATH` to use
another one. Ports 3000 and 4173 must be free.

## PWA and offline

- `app/public/manifest.webmanifest` + icons (SVG, 192/512 PNG, apple-touch-icon); install prompt on
  Android/desktop Chrome, "Add to Home Screen" on iOS.
- `app/sw.js` is the service worker source. At build time the `service-worker` plugin in
  `app/vite.config.ts` writes `dist/sw.js` with the full list of built files (precached on install) and
  a content hash as cache name, so each deploy replaces the old cache.
- Navigations are network-first with `index.html` as offline fallback (SPA routes work offline);
  assets are cache-first; `/api` requests are never cached.
- The worker is registered only in production builds (`npm run build -w app`, then
  `npm run preview -w app` to try it locally). Dev mode (`vite`) has no service worker.

## Deployment

- **App**: static files from `app/dist`. The host must serve `index.html` for unknown paths (SPA
  fallback) and must not cache `sw.js` long-term, e.g. nginx:

      location / { try_files $uri /index.html; }
      location = /sw.js { add_header Cache-Control "no-cache"; }
      location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
      location /api/ { proxy_pass http://127.0.0.1:3000/; }   # same origin, no CORS needed

  Service workers need HTTPS (localhost excepted).
- **Server**: `NODE_ENV=production DATA_KEY=<secret> DB_PATH=/var/lib/workout/workout.db node server/src/index.ts`
  behind a TLS reverse proxy (nginx/Caddy) - or set `TLS_CERT`/`TLS_KEY` to serve HTTPS directly.
  If the app is on another origin, set `APP_ORIGIN` (CORS) and build the app with `VITE_API_URL=https://api.example.com`.
  Back up the DB with `npm run backup -w server`.
- **App stores (future step)**: wrap `app/dist` with Capacitor (`npx cap add ios|android`) and point
  `VITE_API_URL` at the hosted server; IndexedDB storage and the UI work unchanged inside the WebView.

## Structure notes

- Routes and bottom tabs: `app/src/routes.tsx` (single route table).
- Screens: `app/src/screens/<workout|templates|history|stats|settings>/`.
- UI strings: `app/src/i18n/en.ts`, looked up with `t(key)` from `app/src/i18n`.
- Theme: CSS variables in `app/src/styles.css`, dark mode via `prefers-color-scheme`. Shared building
  blocks (cards, buttons, fields, segmented controls, `.visually-hidden`) also live there.
- Plurals: `plural(n, 'count.sets')` from `app/src/i18n` (`.one` / `.other` keys, `Intl.PluralRules`).
- Server factory: `server/src/app.ts` (`buildServer`), config: `server/src/config.ts`.
