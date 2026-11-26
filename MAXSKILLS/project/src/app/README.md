# @workout/app — Gym Log (Expo / React Native)

Offline-first workout logger for iOS and Android, built with Expo SDK 58, React Navigation and TypeScript.
Domain logic comes from the `@workout/core` workspace package (TypeScript source, resolved by Metro through npm workspaces).

## Run

From `src/` run `npm install` once (npm workspaces), then in `src/app`:

- `npx expo start` (or `npm start`): dev server; open on a device with Expo Go or a simulator.
- `npm run web`: run in the browser (react-native-web).
- `npm run export:web`: static web build into `dist/`.

## Account and sync server (optional)

The app works fully offline; an account only adds backup/sync. The server URL comes from `EXPO_PUBLIC_API_URL`
(default `http://localhost:8787`, inlined at build time), e.g. `EXPO_PUBLIC_API_URL=http://192.168.1.10:8787 npx expo start`.
On a phone, use your computer's LAN IP, not `localhost`.

Run the server alongside: `cd src/server && npm start` (dev: reset codes are printed to the server console).
Sync smoke test against a real server: `cd src/server && PORT=8799 NODE_ENV=development DB_PATH=:memory: npm start &`,
then `cd src/app && npm run smoke:sync` (two in-memory devices: A pushes a workout, B pulls it; `SMOKE_API_URL` overrides the URL).

The session token is stored with `expo-secure-store` on iOS/Android and in AsyncStorage (localStorage) on web.

## Test

- `npm test`: jest (jest-expo preset) + React Native Testing Library, tests in `__tests__/`.
- `npm run typecheck`: `tsc --noEmit`.

## Structure

- `src/data/`: `storage.ts` (key-value interface, AsyncStorage + in-memory), `repository.ts` (JSON collections, written through on every change), `AppDataContext.tsx` (`useAppData()`).
- `src/sync/`: `api.ts` (HTTP client), `session.ts` (token store), `syncService.ts` (push/pull/merge, conflict log), `SyncContext.tsx` (`useSync()`, automatic sync), `exportFiles.ts` (CSV download/share).
- `src/i18n/`: `t(key, params)`; `en.json` holds app/tab strings, `en/<area>.json` one file per screen area.
- `src/theme.ts`, `src/components/`, `src/navigation/` (tabs + one native stack per tab), `src/screens/<area>/`.

## Platform limitation

The CI/development container has no iOS or Android simulator, so the native apps are not run here.
Verification is jest unit/component tests, the type check and the Expo web export.
