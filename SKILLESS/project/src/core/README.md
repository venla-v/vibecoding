# @workout/core

Pure TypeScript domain logic for the gym workout app, shared by the Expo app and the backend.
No runtime dependencies. All operations are pure and immutable: they return new objects.

## Scripts

```bash
npm install        # also builds dist/ via "prepare"
npm test           # vitest unit tests
npm run typecheck  # tsc --noEmit (src + tests)
npm run build      # tsc -> dist/ (CommonJS + .d.ts)
```

Consumers depend on it with `"@workout/core": "file:../core"`. Node/vitest load `dist/` (CommonJS;
named imports also work from ESM). Metro/React Native resolves the `react-native` field/condition
to `src/index.ts` and compiles the TypeScript source directly.

## Conventions

- Weights are stored in **kg**; convert only for display/input (`units.ts`).
- Syncable records (`Exercise`, `WorkoutTemplate`, `WorkoutSession`, `BodyweightEntry`, `UserSettings`)
  have `updatedAt` (ISO) and an optional `deleted` tombstone. Deletes return a tombstoned copy.
- Functions that create ids or timestamps take an optional `OpContext` `{ now?, newId? }`
  (defaults: system clock, `crypto.randomUUID`). Tests use `sequentialIdGenerator`.
- Invalid input throws `CoreValidationError` with a stable `code`
  (`NAME_REQUIRED`, `DUPLICATE_NAME`, `NOT_FOUND`, `INVALID_INDEX`, `INVALID_VALUE`, ...).

## Modules

| Module | Main exports |
| --- | --- |
| `models.ts` | Types: `Exercise`, `WorkoutTemplate`, `TemplateExercise`, `WorkoutSession`, `SessionExercise`, `SetEntry`, `BodyweightEntry`, `UserSettings`, `MuscleGroup`, `WeightUnit` |
| `library.ts` | `BUILT_IN_EXERCISES`, `MUSCLE_GROUPS`, `getAllExercises`, `searchExercises({query, muscleGroup})`, `groupByMuscle`, `createCustomExercise`, `updateCustomExercise`, `deleteCustomExercise` |
| `units.ts` | `kgToLb`, `lbToKg`, `fromKg`, `toKg`, `roundTo`, `displayWeight`, `formatWeight`, `parseWeightInput`, `parseRepsInput`, `defaultIncrementKg` |
| `settings.ts` | `defaultSettings`, `updateSettings` |
| `templates.ts` | `createTemplate`, `renameTemplate`, `addTemplateExercise`, `removeTemplateExercise`, `moveTemplateExercise`, `setTemplateExerciseTargets`, `duplicateTemplate`, `deleteTemplate`, `activeTemplates` |
| `workouts.ts` | `startEmptyWorkout`, `startWorkoutFromTemplate(t, ctx, {prefill})`, `addSessionExercise`, `removeSessionExercise`, `moveSessionExercise`, `addSet`, `updateSet`, `deleteSet`, `setSetCompleted`, `toggleSetCompleted`, `setWorkoutNotes`, `setExerciseNotes`, `finishWorkout`, `discardWorkout`, `setWorkoutTimes`, `workoutDurationMs`, `formatDuration`, `saveWorkoutAsTemplate`, `setProgress`, `buildInitialSets` |
| `ids.ts` / `context.ts` / `errors.ts` | `defaultIdGenerator`, `sequentialIdGenerator`, `OpContext`, `CoreValidationError` |

### Pre-fill

`startWorkoutFromTemplate` accepts a `prefill: (exerciseId) => SetValues[] | undefined` provider
(supplied by the history module) and `addSessionExercise` accepts `prefill: SetValues[]`.
Per set the values come from: previous result → template target → 0. The number of sets is the
template's `plannedSets`, else the number of previous sets, else 1.

### Editing the library

The built-in library is a data table in `library.ts` (`BUILT_IN_DEFS`). Ids (`bi-*`) are stable and
must never change, because sessions and templates reference them.

## Sync (`sync.ts`)

Pure protocol logic used by the app and the backend (NFR-12, NFR-14, NFR-31, TR-3).

- **Collections:** `exercises` (custom only; built-ins are never synced), `templates`, `sessions`,
  `bodyweight`, `settings` (one record per user, id `settings`). `SyncDataset` holds each as a map by id;
  tombstones (`deleted: true`) stay in the dataset and are synced like any record.
- **Round trip:** client sends `buildPushPayload(dataset, state)` = `{deviceId, since: cursor, changes}`.
  Server: `validatePushPayload` → `processPush(lookup, changes, lastSeq, invalid)` → store `writes`
  (upsert by collection+id) and `conflicts` (upsert by `key`) → reply
  `{results, ...changesSince(records, since, limit)}`. Client: `applySyncResponse(dataset, state, pushedChanges, response)`;
  repeat while `hasMore` or `hasPendingChanges`. A new device starts with cursor 0 and pulls everything.
- **Server seq:** every stored version gets the user's next `seq` (strictly increasing). Clients keep
  `cursor` (highest seq applied) and a per-record `baseSeq` (version their edit is based on).
- **Merge rules (`mergeIncoming`):**
  1. no server version → insert; identical content → `unchanged` (idempotent re-push, no new seq);
  2. `baseSeq === server.seq` → fast-forward, incoming wins (even with a slower clock);
  3. otherwise concurrent → **last-writer-wins** via `compareVersions`: later `updatedAt`; on equal time a
     live record beats a tombstone (delete wins only if newer); then larger `deviceId`; then canonical JSON.
     Sessions first: a finished workout beats an unfinished copy.
  4. the losing version, if live and different, is returned as a `SyncConflict` and stored by the server
     (NFR-14: nothing silently lost). Losing tombstones are not conflicts.
- **Client rules:** records unchanged since they were pushed become clean and take the server version;
  records edited during the request (or never pushed) are kept and stay dirty, so the server arbitrates
  on the next push; versions with `seq <=` the known base are ignored (out-of-order responses);
  the cursor never moves back.
- **Validation** returns issues (never throws): unknown collection, bad id, non-ISO / far-future
  `updatedAt`, `data.id`/`updatedAt`/`deleted` mismatch, minimal per-collection shape, size limits
  (`SYNC_LIMITS`: 500 changes per push, 256 KB per record).

## History, statistics, prediction, bodyweight, export (T-003)

| Module | Main exports |
| --- | --- |
| `history.ts` | `listHistory`, `isFinishedSession`, `performedSets`, `summarizeSets`, `getLastPerformance`, `buildLastPerformanceIndex`, `prefillFor`, `createPrefillProvider`, `getExerciseHistory` |
| `oneRm.ts` | `epleyOneRm` (default), `brzyckiOneRm`, `estimateOneRm(w, r, formula?)`, type `OneRmFormula` |
| `records.ts` | `buildPersonalBestsIndex`, `getPersonalBests`, `detectSetPrs`, `detectSessionPrs` (PR kinds: `heaviestWeight`, `mostRepsAtWeight`, `mostReps`, `bestEstimatedOneRm`, `bestSetVolume`, plus per-exercise session volume) |
| `timeRange.ts` | `TimeRange` (`week`/`month`/`6months`/`year`/`all`), `resolveTimeRange`, `buildBuckets`, `bucketStart`, `localDateString` |
| `stats.ts` | `computeWorkoutStats(sessions, {range, now, utcOffsetMinutes, bucket?, exerciseId?})`, `exerciseProgress(sessions, exerciseId, {range?})` |
| `prediction.ts` | `Predictor` interface, `linearRegressionPredictor`, `predictExerciseProgress`, `MIN_PREDICTION_SESSIONS`, `MIN_PREDICTION_SPAN_DAYS`, ... |
| `bodyweight.ts` | `createBodyweightEntry`, `updateBodyweightEntry`, `deleteBodyweightEntry`, `upsertBodyweightEntry`, `activeBodyweightEntries`, `bodyweightSeries`, `latestBodyweight` |
| `csv.ts` | `csvField`, `toCsv`, `exportWorkoutsCsv`, `exportBodyweightCsv`, `exportAllCsv` |

Rules:

- **History** = finished (`endedAt`) and non-deleted sessions. **Performed sets**: if a session has any
  completed set, only completed sets count; if nothing was ticked in the session, all sets with reps > 0
  count. Used for previous results, PRs, stats and prediction alike.
- **Pre-fill**: `startWorkoutFromTemplate(t, ctx, { prefill: createPrefillProvider(sessions) })` or
  `addSessionExercise(s, exId, ctx, { prefill: prefillFor(sessions, exId, { excludeSessionId: s.id }) })`.
- **Estimated 1RM**: Epley `w * (1 + r/30)` (1 rep = w; 0 reps or 0 kg = 0). Every function takes an
  optional `formula` to swap it.
- **PRs**: compared with finished sessions that started earlier plus earlier sets of the same session;
  nothing is flagged the first time an exercise is done. Active sessions evaluate only completed sets.
- **Time ranges** are "last N including today" in local time given by `utcOffsetMinutes`
  (pass `-new Date().getTimezoneOffset()`). Default buckets: week→day, month/6months→week,
  year/all→month. Weeks start Monday. Buckets are contiguous (empty ones included).
- **Top set** = heaviest set with reps > 0 (tie → more reps). Volume = Σ reps × kg.
- **Prediction** (TR-6/7/8): least-squares line over top-set weight and best est. 1RM per session in the
  last 180 days. Shown only with ≥ 4 sessions spanning ≥ 14 days (else `{available:false, reason}`).
  Results carry `isEstimate: true`, `method`, `r2`. Weekly slope is clamped to ±2.5 % of the mean value,
  projections are ≥ 0, horizon ≤ 52 weeks (default 8). Swap the method by passing another `Predictor`.
- **CSV**: RFC 4180 (CRLF, quoting), text starting with `= + - @` is prefixed with `'` (CSV injection),
  weights in the user's unit (header `weight_kg`/`weight_lb`, 0.01 precision). `exportAllCsv` returns
  `workouts.csv` (one row per set) and `bodyweight.csv`.
- **Performance**: all stats functions are single-pass; 3 years × 4 workouts/week (624 sessions,
  ~12k sets) for all five ranges takes ~20 ms (test asserts < 200 ms).
