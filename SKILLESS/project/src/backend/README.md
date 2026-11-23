# @workout/backend

The backend API for the gym workout app (TR-1, TR-4). It is a custom Node service: Express 5 + TypeScript,
with the built-in `node:sqlite` database (no native modules). The app works offline without an account
(FR-31). An account is optional and adds backup and sync.

## Run

```bash
npm install
npm test            # vitest + supertest (in-memory DB)
npm run typecheck
npm run build       # -> dist/
npm start           # node dist/server.js (PORT, default 3000)
npm run dev         # tsx watch, no build needed
curl localhost:3000/api/v1/health
```

Configuration is read from environment variables. See `.env.example`. `NODE_ENV` selects the
environment (`development` | `test` | `production`, TR-12):

| | development | test | production |
|---|---|---|---|
| DB | `./data/workout.dev.sqlite` | `:memory:` | `DATABASE_PATH` required |
| Mailer | console (prints reset link) | in-memory outbox | `UnconfiguredMailer` (drops mail; plug a provider in) |
| Social verifier | JWKS (needs client ids) | fake (`fake:<sub>[:<email>]`) | JWKS; the fake one is refused |
| HTTPS | not enforced | not enforced | enforced + HSTS |
| Encryption key | insecure fixed dev key | insecure fixed test key | `DATA_ENCRYPTION_KEY` required (+ `DATA_ENCRYPTION_KEY_ID`) |
| CORS | `*` | `*` | only listed origins |

## TLS (NFR-17)

TLS is terminated at a reverse proxy or load balancer (e.g. nginx, Caddy or a cloud LB) in front of the
service. In production the app sets `trust proxy` (default 1 hop). It then **rejects** (403 `https_required`)
any request that the proxy did not mark as `X-Forwarded-Proto: https`, and it sends
`Strict-Transport-Security`. `GET /api/v1/health` is exempt so internal probes keep working.

## Security design

- **Passwords (NFR-19):** scrypt (N=2^15, r=8, p=1, 64-byte key) with a 16-byte random salt per user. The
  hash string is `scrypt$N$r$p$salt$hash`, so the params can be raised later. Comparison is
  timing-safe. Policy: 8–256 characters. Unknown-user logins run a dummy hash to reduce timing
  differences. The error message is generic.
- **Sessions (NFR-22):** an opaque 32-byte random bearer token (base64url). Only its SHA-256 is stored.
  Sessions have a sliding idle timeout (default 30 days) and an absolute max age (default 180 days).
  They can be revoked: logout, logout-all, a password change revokes the other sessions, and a password
  reset or account deletion revokes all sessions.
- **Password reset (FR-32):** `forgot` always answers 202 with the same body, so it does not reveal
  whether an account exists. Mail is sent asynchronously. Tokens are random, stored hashed, valid for
  1 hour and single-use. Using one token invalidates all the user's outstanding tokens.
- **Social sign-in (NFR-20):** `SocialTokenVerifier` interface. The production implementation
  (`JwksSocialTokenVerifier`) uses `jose` to check the ID token's signature against the Apple or Google
  JWKS, plus issuer, audience (`APPLE_CLIENT_IDS` / `GOOGLE_CLIENT_IDS`) and expiry. A new identity is
  linked to an existing account only when the provider marks the email as verified.
- **Authorisation (NFR-21):** protected routes use only `req.userId` from the session. User ids from
  body, query or params are never trusted.
- **Account deletion (FR-35, TR-9, NFR-24):** `DELETE /me` asks for the password. Social-only accounts
  send `{ "confirm": "DELETE" }` instead. Every user-owned table references `users(id) ON DELETE CASCADE`
  and `PRAGMA foreign_keys=ON`, so deleting the user row removes everything. **New tables (sync, T-006)
  must follow this rule.**
- **Logging (NFR-35, NFR-26):** structured JSON lines. The access log records method, path, status and
  duration. Bodies, headers and query strings are never logged, and keys like password, token, email
  and key are redacted. Every response has an `X-Request-Id`.
- **Other protections:** helmet security headers, `Cache-Control: no-store` on the API, a configurable JSON
  body limit, per-IP and per-endpoint in-memory rate limiting on the auth endpoints, and the CORS allow-list.

## API (`/api/v1`)

Errors are returned as `{ "error": { "code", "message", "details?" } }`.

| Method | Path | Auth | Body | Result |
|---|---|---|---|---|
| GET | /health | – | – | `{status, env}` |
| POST | /auth/register | – | `{email, password}` | 201 `{user, token, expiresAt}`; 409 `email_taken`; 400 `weak_password` |
| POST | /auth/login | – | `{email, password}` | `{user, token, expiresAt}`; 401 `invalid_credentials` |
| POST | /auth/logout | ✓ | – | 204 (current session revoked) |
| POST | /auth/logout-all | ✓ | – | 204 (all sessions revoked) |
| POST | /auth/password/forgot | – | `{email}` | always 202 |
| POST | /auth/password/reset | – | `{token, newPassword}` | 204; 400 `invalid_token` |
| POST | /auth/password/change | ✓ | `{currentPassword, newPassword}` | `{revokedSessions}`; 403 if current is wrong |
| POST | /auth/social | – | `{provider: "apple"\|"google", idToken}` | 201 (new) / 200 `{user, token, expiresAt, isNewUser}` |
| GET | /me | ✓ | – | `{user}` |
| PATCH | /me/settings | ✓ | subset of `{weightUnit: "kg"\|"lb", defaultRestSeconds, theme, analyticsConsent, crashReportingConsent}` | `{settings}` (unknown keys → 400) |
| DELETE | /me | ✓ | `{password}` or `{confirm: "DELETE"}` | 204 (also removes all synced data) |
| GET | /me/export?format=json\|csv[&unit=kg\|lb] | ✓ | – | JSON: `{exportedAt, format, account, records: {<collection>: ServerRecord[]}, conflicts}`; CSV: `{exportedAt, unit, files: [{filename, mimeType, content}]}` |
| POST | /sync[?limit=1..1000] | ✓ | `{deviceId, since, changes}` (core `SyncPushPayload`) | `{results, changes, cursor, hasMore}`; 400 `invalid_sync_payload` (details = core issue) |
| GET | /sync/changes?since=N[&limit=] | ✓ | – | `{changes, cursor, hasMore}` (pull only) |
| GET | /sync/conflicts[?includeResolved=true] | ✓ | – | `{conflicts: [SyncConflict & {createdAt, resolvedAt?}]}` |
| POST | /sync/conflicts/:key/resolve | ✓ | – | 204; 404 if the user has no such conflict (URL-encode the key) |

Auth is `Authorization: Bearer <token>`. 429 `rate_limited` comes with `Retry-After`.

## Sync (T-006; NFR-12, NFR-14, NFR-31, TR-3)

The server implements the protocol from `@workout/core` (`src/core/README.md`, "Sync"); the merge logic is
not duplicated here. `POST /sync` runs `validatePushPayload` → `processPush` inside **one SQLite transaction**
(`BEGIN IMMEDIATE`), stores the winning versions in `sync_records` with the next per-user `seq`
(`sync_state.last_seq`), stores losing live versions in `sync_conflicts` (upsert by conflict key, so re-pushes
are idempotent and nothing is lost silently), and answers with the per-change `results` plus core
`changesSince(since, limit)` (`cursor`, `hasMore`). Invalid single changes come back as `rejected` results;
an invalid envelope (missing `deviceId`, bad `since`, > 500 changes) is a 400. `updatedAt` more than 24 h
ahead of the server clock is rejected. The client repeats the call while `hasMore` or local changes remain.
Note the JSON body limit (`JSON_BODY_LIMIT`, default 1mb): clients should push in batches
(`buildPushPayload(dataset, state, maxChanges)`).

Conflicts are informational: `GET /sync/conflicts` lists the kept losing versions; the app may show them and
mark them resolved. Data is scoped by `(user_id, …)` primary keys, so two users can use the same record ids
without collision, and every query is filtered by the session's user id (NFR-21).

## Encryption at rest (NFR-18)

Record payloads (`sync_records.payload_enc`) and conflicts (`sync_conflicts.payload_enc`) are encrypted with
**AES-256-GCM**, a random 96-bit IV per value, stored as `v1:<keyId>:<base64(iv|tag|ciphertext)>`
(`src/lib/dataCipher.ts`). The associated data binds each ciphertext to its user and record, so a value copied
to another row fails authentication. Only routing metadata (collection, id, seq, updatedAt, deleted flag)
stays in clear. A failed decryption is a 500 without details.

Key rotation: set the new `DATA_ENCRYPTION_KEY` + `DATA_ENCRYPTION_KEY_ID` and list the old key in
`DATA_ENCRYPTION_PREVIOUS_KEYS=<oldId>:<base64>`. New writes use the new key, old rows stay readable, and
`SyncRepository.reencryptAll()` re-encrypts the remaining old rows (after which the old key can be removed).
Account data in `users` (email, settings) is not field-encrypted; protect the DB file with disk/volume
encryption as well.

## Code layout

```
src/
  app.ts            createApp(config, deps, modules) – app factory (no listen), RouteModule hook for features
  server.ts         entry point: listen, session purge, graceful shutdown
  config.ts         env config per environment
  db/database.ts    open DB, PRAGMAs, migration runner, transaction helper
  db/migrations.ts  schema (v1 auth, v2 sync)
  sync/repository.ts per-user encrypted sync storage (push transaction, changesSince, conflicts, re-encryption)
  sync/routes.ts    syncModule (RouteModule): /sync, /sync/conflicts, /me/export
  lib/dataCipher.ts AES-256-GCM with key ids
  auth/             password (scrypt), tokens, sessions, middleware, mailer, social verifiers
  routes/           auth.ts, me.ts
  users.ts          user repository + settings validation
  lib/              logger, errors, rate limit, validation
test/               vitest + supertest suites (injected clock, in-memory mailer, fake verifier)
```

## Known limitations

- The rate limiter keeps its counts in memory, per instance. Running several instances (NFR-34) would need a
  shared store such as Redis.
- SQLite fits a single instance. To scale horizontally, swap in Postgres behind the same repository classes.
- No production mail provider adapter is included yet. Implement `Mailer` (SMTP or a transactional mail API).
