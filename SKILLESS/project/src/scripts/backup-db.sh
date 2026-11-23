#!/usr/bin/env bash
# Online backup of the backend SQLite database (NFR-15).
#
# Uses SQLite `VACUUM INTO` through Node's built-in node:sqlite, so no sqlite3 CLI is needed and the
# server can keep running (WAL mode; the copy is a consistent snapshot). The copy is integrity-checked,
# compressed and old backups beyond the retention period are removed.
#
# Usage: backup-db.sh <database-file> <backup-dir> [retention-days (default 30)]
# Env:   BACKUP_GPG_RECIPIENT  optional; if set, the .gz is encrypted with `gpg --encrypt -r <recipient>`
#
# Example cron (daily 03:15):  15 3 * * *  /opt/workout/scripts/backup-db.sh /var/lib/workout/workout.sqlite /var/backups/workout 30
set -euo pipefail

DB="${1:?usage: backup-db.sh <database-file> <backup-dir> [retention-days]}"
OUT_DIR="${2:?usage: backup-db.sh <database-file> <backup-dir> [retention-days]}"
RETENTION_DAYS="${3:-30}"

[[ -f "$DB" ]] || { echo "database not found: $DB" >&2; exit 1; }
mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR" 2>/dev/null || true

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="$OUT_DIR/workout-$STAMP.sqlite"
n=1
while [[ -e "$TARGET" || -e "$TARGET.gz" || -e "$TARGET.gz.gpg" ]]; do
  TARGET="$OUT_DIR/workout-$STAMP-$n.sqlite"; n=$((n + 1))
done

node --no-warnings - "$DB" "$TARGET" <<'JS'
const { DatabaseSync } = require('node:sqlite');
const [src, dest] = process.argv.slice(2);
const db = new DatabaseSync(src);
db.exec('PRAGMA busy_timeout = 10000;');
db.prepare('VACUUM INTO ?').run(dest);
db.close();
const copy = new DatabaseSync(dest, { readOnly: true });
const res = copy.prepare('PRAGMA integrity_check').get();
const users = copy.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table'").get();
copy.close();
if (Object.values(res)[0] !== 'ok') { console.error('integrity check failed:', res); process.exit(1); }
console.log(`backup ok: ${dest} (${users.n} tables)`);
JS

chmod 600 "$TARGET"
gzip -9 "$TARGET"
FINAL="$TARGET.gz"
if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes --encrypt -r "$BACKUP_GPG_RECIPIENT" -o "$FINAL.gpg" "$FINAL"
  rm -f "$FINAL"
  FINAL="$FINAL.gpg"
fi
echo "written: $FINAL"

# Retention: delete backups older than N days (also limits how long deleted accounts survive in backups, TR-9).
find "$OUT_DIR" -maxdepth 1 -type f -name 'workout-*.sqlite.gz*' -mtime "+$RETENTION_DAYS" -print -delete
