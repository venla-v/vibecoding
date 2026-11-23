# Workout app server

Optional sync backend for the workout PWA. Node 26 + Fastify, TypeScript run directly by Node (type stripping),
SQLite via the built-in `node:sqlite`. The app works fully offline without it; an account only adds sync between devices.

```sh
npm start -w server        # from src/; or: node src/index.ts
npm test -w server         # vitest (fastify.inject, in-memory DB)
npm run backup -w server -- ./backups
```

## Environment variables

| Var | Default | Meaning |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `PORT` | `3000` | listen port |
| `DB_PATH` | dev `./dev.db`, test `:memory:`, prod `./data/workout.db` | SQLite file |
| `DATA_KEY` | fixed dev key (dev/test); **required in production** | secret from which the AES-256-GCM key for record data is derived (HKDF-SHA256). Use 32+ random bytes, e.g. `openssl rand -base64 32`. Losing it makes stored data unreadable. |
| `APP_ORIGIN` | `http://localhost:5173` | origin allowed by CORS |
| `TLS_CERT`, `TLS_KEY` | unset | PEM file paths; when both are set the server serves HTTPS itself |
| `BACKUP_DIR` | `./backups` | output dir of the backup script if no argument is given |

## TLS

All traffic must be encrypted in production. Either set `TLS_CERT`/`TLS_KEY`, or (recommended) run the server
on a private interface behind a TLS-terminating reverse proxy (Caddy, nginx, a cloud load balancer) and never
expose plain HTTP publicly. In production the server sends `Strict-Transport-Security`.

## Security

- Passwords: scrypt with a per-user random salt, timing-safe comparison; min. 8 characters.
- Sessions: random 32-byte bearer tokens; only their SHA-256 is stored. Expire after 30 days without use (sliding)
  and 180 days after login at the latest. Logout revokes the session; password reset revokes all sessions;
  password change revokes all other sessions.
- Every authenticated query is scoped by the session's user id.
- Record data (and conflict copies) are encrypted at rest with AES-256-GCM, random IV per record, bound to
  user/table/id via additional authenticated data.
- Login and reset requests are rate limited per IP + email (10 per 15 min, in memory, per process).
- Security headers (`nosniff`, `X-Frame-Options: DENY`, CSP `default-src 'none'`, `no-store`), 5 MB body limit.
- Password reset mails go through the `Mailer` interface (`src/mailer.ts`). Only an in-memory/log mailer exists;
  a real SMTP/API mailer must be plugged in before production.

## API

JSON in and out. Protected routes need `Authorization: Bearer <token>`; missing/invalid/expired token → `401`.
Validation errors → `400`.

| Method & path | Body | Response |
| --- | --- | --- |
| `POST /auth/register` | `{email, password}` | `201 {token, user:{id,email}}`; `409` email taken; `400` invalid |
| `POST /auth/login` | `{email, password}` | `200 {token, user}`; `401` bad credentials (same for unknown email); `429` rate limited |
| `POST /auth/logout` 🔒 | – | `204` |
| `POST /auth/password-reset/request` | `{email}` | always `202 {ok:true}`; emails a single-use token valid 1 h |
| `POST /auth/password-reset/confirm` | `{token, newPassword}` | `204`; `400` invalid/expired/used token |
| `POST /auth/change-password` 🔒 | `{currentPassword, newPassword}` | `204`; `403` wrong current password |
| `GET /account` 🔒 | – | `{id, email, createdAt}` |
| `GET /account/export` 🔒 | – | `{user, records: SyncRecord[], conflicts: (SyncRecord & {kept, savedAt})[]}` (decrypted) |
| `DELETE /account` 🔒 | `{password}` | `204`; deletes user, sessions, reset tokens, records, conflicts; `403` wrong password |
| `POST /sync` 🔒 | `{cursor: number\|null, changes: SyncRecord[]}` | `{cursor, changes: SyncRecord[], conflicts: {table,id,kept}[]}` |
| `GET /health` | – | `{ok:true}` |

### Sync

`SyncRecord = {table, id, updatedAt (ISO), deleted?, data}`; `table` ∈ `exercises, templates, sessions, bodyweight, settings`.
Deletes are tombstones (`deleted: true`). Max 5000 changes per request.

- Each stored version gets a per-user, increasing `seq`. The client keeps the returned `cursor` and sends it next time
  (`null` on first sync = everything).
- An incoming change is applied if the server has no version or the server's `updatedAt` is not newer
  (last-write-wins by `updatedAt`; tie → client wins).
- Conflicts are never silently lost: if the incoming change is older, it is stored in the `conflicts` table and
  reported as `kept: 'server'` (the server version is returned in `changes`). If the incoming change overwrites a
  version the client had not seen yet (its `seq` > the request cursor), the overwritten server version is stored and
  reported as `kept: 'client'`. Re-sending an identical version is not a conflict.
- Response `changes` = all versions with `seq` > request cursor, except those just accepted from this request.

## Backup and restore

`node scripts/backup.ts [outDir]` (uses `DB_PATH`) writes `workout-<timestamp>.db` with SQLite `VACUUM INTO`:
a transactionally consistent snapshot that is safe to take while the server runs. Record data in the copy stays
encrypted; store `DATA_KEY` separately (e.g. in a secrets manager), never next to the backups.
Run it e.g. daily from cron and copy the files off the host:

```cron
0 3 * * * cd /srv/workout/server && NODE_ENV=production DB_PATH=/srv/workout/data/workout.db node scripts/backup.ts /srv/backups
```

Restore:

1. Stop the server.
2. Move the current DB and its `-wal`/`-shm` files away (keep them until the restore is verified).
3. Copy the backup file to `DB_PATH`.
4. Optionally check it: `node -e "const {DatabaseSync}=require('node:sqlite');console.log(new DatabaseSync(process.argv[1]).prepare('PRAGMA integrity_check').get())" <file>`.
5. Start the server with the **same** `DATA_KEY`. Server-side changes made after the backup are lost from the
   server; devices still hold them locally, but a device only re-sends them if it does a full resync
   (cursor `null` and push of all local records). Clients should offer that after a restore.
