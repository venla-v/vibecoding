#!/usr/bin/env bash
# Restore the backend SQLite database from a backup made by backup-db.sh (NFR-15).
#
# STOP THE BACKEND FIRST. The current database (and its -wal/-shm files) is moved aside to
# <database-file>.before-restore-<timestamp> so the restore can be undone.
#
# Usage: restore-db.sh <backup-file(.sqlite|.sqlite.gz|.sqlite.gz.gpg)> <database-file>
set -euo pipefail

BACKUP="${1:?usage: restore-db.sh <backup-file> <database-file>}"
DB="${2:?usage: restore-db.sh <backup-file> <database-file>}"
[[ -f "$BACKUP" ]] || { echo "backup not found: $BACKUP" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
SRC="$BACKUP"
if [[ "$SRC" == *.gpg ]]; then gpg --batch --yes --decrypt -o "$TMP/backup.gz" "$SRC"; SRC="$TMP/backup.gz"; fi
if [[ "$SRC" == *.gz ]]; then gunzip -c "$SRC" > "$TMP/restore.sqlite"; else cp "$SRC" "$TMP/restore.sqlite"; fi

node --no-warnings - "$TMP/restore.sqlite" <<'JS'
const { DatabaseSync } = require('node:sqlite');
let res, mig;
try {
  const db = new DatabaseSync(process.argv[2], { readOnly: true });
  res = db.prepare('PRAGMA integrity_check').get();
  mig = db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'schema_migrations'").get();
  db.close();
} catch (err) { console.error('backup is not a readable SQLite database:', err.message); process.exit(1); }
if (Object.values(res)[0] !== 'ok') { console.error('integrity check failed:', res); process.exit(1); }
if (mig.n !== 1) { console.error('not a workout backend database (schema_migrations missing)'); process.exit(1); }
console.log('backup verified');
JS

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$(dirname "$DB")"
MOVED=0
for f in "$DB" "$DB-wal" "$DB-shm"; do
  if [[ -f "$f" ]]; then mv "$f" "$f.before-restore-$STAMP"; MOVED=1; fi
done
cp "$TMP/restore.sqlite" "$DB"
chmod 600 "$DB"
echo "restored $BACKUP -> $DB"
if [[ $MOVED -eq 1 ]]; then echo "previous database files kept with suffix .before-restore-$STAMP"; fi
echo "Start the backend again; migrations newer than the backup run automatically on start."
