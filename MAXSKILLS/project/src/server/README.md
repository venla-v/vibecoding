# @workout/server

Optional account backend (backup/sync). Express 5 + built-in `node:sqlite` (Node 26), TS run with `tsx`.

- `npm start` / `npm run dev` / `npm test` / `npm run typecheck`
- Env: `NODE_ENV` (development|test|production), `PORT` (8787), `DB_PATH` (`./data/dev.db`), `CORS_ORIGINS` (comma list; required in production, server refuses to start without), `SESSION_IDLE_DAYS` (30), `SMTP_URL` (e.g. `smtps://user:pass@smtp.example.com:465`; required in production), `MAIL_FROM` (e.g. `Gym <no-reply@example.com>`; required in production).
- API: `GET /api/health`, `POST /api/auth/{register,login,logout,change-password}`, `POST /api/auth/password-reset/{request,confirm}`, `GET /api/me`, `POST /api/sync` (body `{since?, changes}`; response `{serverTime, cursor, changes, conflicts}` — send the previous response's `cursor` back as `since`; `serverTime` is display only; records are validated, `updatedAt` more than 24h ahead is rejected), `GET /api/export?format=json|csv`, `DELETE /api/account`. Errors: `{error:{code,message}}`.
- Reset emails use `ConsoleMailer` (token is logged) outside production only. In production `SmtpMailer` (nodemailer) sends via `SMTP_URL` from `MAIL_FROM`; the server refuses to start if either is missing and never falls back to the console. Reset mails are sent after the response (fire-and-forget) so timing does not reveal whether an account exists; failures are logged as `mail-failed` without the address.
- `GET /api/export?format=json` also returns `conflicts` (the user's sync conflict log: collection, id, at, kept, discarded).
- Schema is created on first start with no migrations (unreleased); a DB from before the `seq` cursor change must be recreated.

## Deployment notes
- TLS (NFR-17): terminate HTTPS at a reverse proxy (nginx/Caddy); do not expose the Node port. Set `app.set('trust proxy')` if per-IP rate limiting behind the proxy matters.
- Encryption at rest (NFR-18): keep `DB_PATH` on an encrypted volume.
- Region (NFR-27): host in an EU region.
- Backup (NFR-15): `sqlite3 "$DB_PATH" ".backup '/backups/workout-$(date +%F).db'"` (safe while running; WAL mode), or stop the server and copy the `.db` file. Restore = put the file back.
