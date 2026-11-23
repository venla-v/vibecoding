# Workout Log — mobile app (Expo)

Expo SDK 58 + React Native 0.88 + TypeScript (strict) app for iOS and Android (TR-2). Works fully
offline from a local persistent store (TR-3, FR-13, NFR-12/13). Domain logic comes from the shared
package `@workout/core` (`../core`).

## Run

```bash
cd src/app
npm install
npm run typecheck     # tsc --noEmit (also type-checks the core sources it imports)
npm test              # jest (jest-expo preset + @testing-library/react-native), includes the E2E test
npm run test:e2e      # builds ../core, then only the E2E test against the real backend
npm run export:web    # expo export --platform web --output-dir dist-web (static web build)
npm start             # Expo dev server (Expo Go / dev build on a phone); npm run web for the browser
```

No phone simulator exists in the dev container; verification there is typecheck + jest + web export
(`npx expo export --platform android` also bundles successfully).

## Structure

```
src/app/
├── app.json, metro.config.js, jest.config.js, tsconfig.json
└── src/
    ├── app/                 # expo-router routes — THIN files that only render a screen
    │   ├── _layout.tsx      # providers + root Stack (titles for stack routes)
    │   ├── (tabs)/_layout.tsx  # bottom tabs: Workout, Templates, History, Stats, Settings
    │   ├── (tabs)/index|templates|history|stats|settings.tsx
    │   ├── exercises.tsx        # library / picker   (?templateId=… | ?sessionId=…)
    │   ├── template/[id].tsx    # template editor
    │   ├── workout/active.tsx   # active workout
    │   ├── workout/[id].tsx     # finished workout detail (history)
    │   ├── exercise/[id].tsx    # exercise history
    │   ├── bodyweight.tsx, account.tsx
    ├── screens/<area>/…Screen.tsx   # screen components (one owner per area)
    ├── components/          # shared UI primitives (see below)
    ├── store/               # persistent app store (zustand) + storage adapters + selectors
    ├── hooks/               # useSettings, useWeightFormat
    ├── i18n/                # t(), useT(), string catalogs per area (en/<area>.ts)
    ├── theme/               # tokens (light/dark, WCAG AA), ThemeProvider, useTheme
    ├── AppProviders.tsx     # SafeArea → Store → Theme → Navigation theme → Toast → HydrationGate
    └── test/                # jest setup + app shell test
```

**Do not put tests or non-route files in `src/app/`** — expo-router treats every file there as a route.
Put screen tests in `src/screens/<area>/__tests__/`.

### Navigation

expo-router (file-based, recommended by Expo SDK 58) with a root `Stack` and `Tabs` from
`expo-router/js-tabs`. Navigate with `const router = useRouter(); router.push('/template/' + id)`.
Route params are read in the route file and passed to the screen as props
(`TemplateEditorScreen({ templateId })`, `WorkoutDetailScreen({ sessionId })`,
`ExerciseHistoryScreen({ exerciseId })`, `ExercisePickerScreen({ templateId?, sessionId? })`).
To set a dynamic header title from a screen use `<Stack.Screen options={{ title }} />` inside it.

| Area / later task | Screen files |
| --- | --- |
| Library + templates (FR-1..6) | `screens/exercises/ExercisePickerScreen.tsx`, `screens/templates/*` |
| Active workout (FR-7..20) | `screens/workout/WorkoutHomeScreen.tsx`, `screens/workout/ActiveWorkoutScreen.tsx` |
| History, bodyweight (FR-21/22/26) | `screens/history/*`, `screens/bodyweight/*` |
| Statistics (FR-23..30) | `screens/stats/*` |
| Account / sync / export (FR-31..35) | `screens/account/*` |

## Store API (`@/store`)

One zustand store holds everything (`AppState`):

- `data: SyncDataset` — maps by id: `exercises` (custom only), `templates`, `sessions` (incl. the one
  active unfinished session), `bodyweight`, `settings` (`settings.settings`). Deleted records are
  tombstones (`deleted: true`) kept for sync — always read through selectors.
- `sync: ClientSyncState` — `deviceId`, `cursor`, `dirty` keys, per-record `baseSeqs` (core `sync.ts`).
- `status: 'idle' | 'loading' | 'ready' | 'error'`, `loadError?`, `saveError?`.
- `actions` — stable functions (below).

Use in components:

```tsx
import { useAppStore, useAppActions, selectActiveSession, selectTemplates } from '@/store';
const active = useAppStore(selectActiveSession);
const templates = useAppStore(selectTemplates);
const actions = useAppActions();
try { actions.addSet(active.id, sessionExerciseId); } catch (e) { setError(errorMessage(e)); }
```

Selectors (memoised, safe to pass to `useAppStore`): `selectSettings`, `selectUnits`,
`selectActiveSession`, `selectHistory` (finished, newest first), `selectAllSessions` (raw input for
core stats/history functions), `selectSession(id)`, `selectTemplates`, `selectTemplate(id)`,
`selectExercises` (built-in + custom), `selectExerciseMap` (id → exercise incl. deleted custom ones),
`selectBodyweight`, `selectHasPendingSync`, `selectStatus`. Selector factories like `selectSession(id)`
create a new function each call — wrap them in `useMemo` or `useCallback` when you use them in a component.
For other derived data, call core functions on these inside `useMemo`.

Actions (all synchronous except `hydrate`/`flush`/`clearAllData`; they throw `CoreValidationError` or
`AppStoreError`, both with a `code` — show `errorMessage(e)` from `@/i18n`):

- settings: `updateSettings({ units?, theme?, restTimerSeconds? })`
- exercises: `addCustomExercise({name, muscleGroup, equipment?})`, `updateCustomExercise`, `deleteCustomExercise`
- templates: `createTemplate(name, exerciseIds?)`, `renameTemplate`, `addTemplateExercise(id, exerciseId, targets?, index?)`,
  `removeTemplateExercise`, `moveTemplateExercise(id, from, to)`, `setTemplateExerciseTargets(id, teId, {plannedSets, targetReps, targetWeightKg})`,
  `duplicateTemplate(id, name?)`, `deleteTemplate(id)` (returns previous version)
- workouts (by session id; work for the active and for finished sessions): `startWorkoutFromTemplate(templateId)`
  (pre-filled from history), `startEmptyWorkout({name?})` (both throw `ACTIVE_WORKOUT_EXISTS` while one is running),
  `addSessionExercise(sessionId, exerciseId, {setCount?, index?})` (pre-filled), `removeSessionExercise`, `moveSessionExercise`,
  `addSet(sessionId, seId, values?)` (copies the last set), `updateSet`, `deleteSet`, `setSetCompleted(…, completed?)` (toggles),
  `setWorkoutNotes`, `setExerciseNotes`, `renameWorkout`, `setWorkoutTimes`, `finishWorkout(id, opts?)`,
  `discardWorkout(id)`, `saveWorkoutAsTemplate(id, name)`, `deleteSession(id)`
- bodyweight: `logBodyweight({date: 'YYYY-MM-DD', weightKg})` (upsert per date), `updateBodyweight`, `deleteBodyweight`
- undo: `restoreRecord(collection, previous)` — pass the value returned by a delete/discard action
  (pair with `useToast().showUndo(...)`, NFR-5)
- sync/data (for the sync client): `applySyncResult({dataset, state})` (compute it from the *current*
  `getState()` right before applying), `markAllDirty()`, `clearAllData()`; `useAppStoreApi()` gives the raw store.
- `hydrate()`, `flush()`

Every mutation goes through core's `recordLocalChange`, so it is marked dirty for sync.

### Persistence

`StorageAdapter` (`getAllKeys/multiGet/multiSet/multiRemove`) with `createAsyncStorageAdapter()`
(device; localStorage on web) and `MemoryStorage` (tests). Each record is its own key
(`wl1:<collection>:<id>`, plus `wl1:sync`), and only changed records are written. Writes are debounced
(100 ms), except changes to workout sessions which are written immediately; pending writes are also
flushed when the app goes to the background (`AppState`). Failed writes are retried and surface
as `saveError`. The app shows a loading screen until `hydrate()` finishes (`HydrationGate`).

## i18n (NFR-7)

`t('area.key', { param })` / `const t = useT()`; `errorMessage(err)` maps error codes. Strings live in
`src/i18n/en/<area>.ts` — **each area owns its file** (add keys there). Plural entries:
`{ one: '{count} set', other: '{count} sets' }` with `t(key, { count })`. A new language is a new
folder typed as `Catalog` added to `catalogs` in `src/i18n/index.ts`. Also `formatDate`, `formatNumber`.

## Theme and components (NFR-2, NFR-4, NFR-6, NFR-30)

`useTheme()` → `{ scheme, colors, spacing, radii, typography, minTouch }`. Light/dark follow the OS or
the user's setting. Colour pairs are WCAG AA (tested in `theme/__tests__/contrast.test.ts`); touch
targets are ≥ 48 dp; font scaling stays on.

`@/components`: `AppText` (variants/tones), `Button` (primary/secondary/danger/ghost), `IconButton`
(requires `accessibilityLabel`), `TextField`, `NumberField` (with +/- steppers), `Card`, `ListItem`,
`ScreenContainer` (safe area, scroll, max width 720, optional footer), `SectionHeader`,
`SegmentedControl` (radio semantics, check icon), `EmptyState`, `ErrorText`,
`confirmAction({title, message})` → `Promise<boolean>` (native alert / web confirm), and
`useToast().show(...)` / `.showUndo(message, onUndo)`.

`useWeightFormat()` → `{ unit, format(kg), toInputText(kg), parse(text) → kg|null, incrementKg, … }`.
Weights are always stored in kg (FR-33).

## Testing notes

- `@workout/core` is mapped to `../core/src/index.ts` in Jest, Metro and tsconfig, so the app always
  uses the current core source (never the possibly stale `dist/`).
- With RNTL 14, `render` and `fireEvent` are async — `await` them.
- `renderRouter` (expo-router/testing-library) enables fake timers and keeps global router state:
  use one `renderRouter` per test file, or render a screen inside `<AppProviders store={store}>`
  with plain `render` (see `screens/settings/__tests__`).
- Create test stores with `createAppStore({ storage: new MemoryStorage(), ctx, debounceMs })` and
  `await store.getState().actions.hydrate()` before rendering.

## Account, sync and export (T-012; FR-31/32/34/35, NFR-12/14/20/22/24/31)

The account is optional; without it everything stays on the device.

- `src/api/` — `ApiClient` (typed calls to the backend `/api/v1`, bearer token, timeout, errors mapped to
  `ApiError.code` → i18n `account.errors.<code>`; injectable `fetch`), `resolveApiBaseUrl()`
  (`expo.extra.apiUrl` → `EXPO_PUBLIC_API_URL` → `http://localhost:3000`; release builds refuse plain http to
  non-loopback hosts, NFR-17) and `SessionStorage` (token + user: `expo-secure-store` on iOS/Android,
  localStorage on web, `MemorySessionStorage` in tests).
- `src/sync/` — `SyncEngine.syncNow()` loops `POST /sync` (core `buildPushPayload(maxChanges=200)` →
  `applySyncResponse` on the *current* store state) until `hasMore` is false and nothing is dirty
  (changes the server rejects are reported and not retried in a loop). Status: `idle | syncing | offline | error`,
  `lastSyncedAt`, server conflict count. `startAutoSync` triggers a sync on sign-in/app start, on foreground,
  5 s after local edits, every 5 min and 30 s after a network failure.
- `src/account/` — `AccountService` (sign in/up, social, password reset/change, sign out (all), delete account,
  delete local data, 401 → signed out with "session ended" notice) and `AccountProvider`/`useAccount()`,
  mounted by `AppProviders` (prop `account` for tests). The first sign-in of an account on a device marks all local
  data dirty and resets the sync cursor, so data recorded without an account is uploaded and the account's data
  is pulled (FR-31, NFR-31). Signing out keeps local data.
- `src/export/` — local CSV export with core `exportAllCsv` in the user's unit (works signed out); web downloads
  the files, native opens the share sheet with the file text. Signed in, the full server JSON backup can be exported too.
- Screens: `screens/account/AccountScreen.tsx` (`/account`), `PrivacyScreen.tsx` (`/privacy`).
- **Apple / Google sign-in** (NFR-20): the backend endpoint and the client flow exist (`AccountConfig.socialProviders`
  takes functions that return an ID token). Real tokens need `expo-apple-authentication` /
  Google Sign-In native modules plus App Store / Google Cloud credentials, which cannot be set up in the dev
  container, so the buttons are shown disabled with a note until providers are configured.
- Tests use `src/test/fakeServer.ts`, an in-memory backend built on core `processPush`/`changesSince`.

## End-to-end test (T-013)

`src/e2e/__tests__/e2e.test.ts` drives the real app modules (store actions, `ApiClient`, `SyncEngine`,
`AccountService`, local CSV export) against the **real backend** over HTTP: `src/e2e/backend.ts` starts
`e2e/backendServer.mjs` with the backend's `tsx` (`../backend` must have `npm install` done) on a random
port with a temporary SQLite file, which the test opens read-only to check that account deletion removes
all of the user's rows. Scenarios: offline workout without account, register + upload, second device
sign-in with identical history/stats (AC-2), pre-fill / "last time" on the second device (AC-3),
concurrent offline edits → convergence + server conflict (NFR-14), JSON/CSV export and account deletion
(AC-6). The test uses `e2e/jestNodeFetchEnvironment.js` (Node environment that keeps Node's real
`fetch`, because importing `expo` replaces the global fetch). The backend resolves `@workout/core` from
`../core/dist`, so `npm run test:e2e` rebuilds core first.
