// Consistent online backup of the SQLite DB (NFR-15). Usage: node scripts/backup.ts [outDir]
// Record data stays AES-GCM encrypted in the copy; keep DATA_KEY separately to be able to restore.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig } from '../src/config.ts';

export function backup(dbPath: string, outDir: string, now = new Date()): string {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `workout-${now.toISOString().replace(/[:.]/g, '-')}.db`);
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.prepare('VACUUM INTO ?').run(file); // transactionally consistent snapshot, safe while the server runs
  } finally {
    db.close();
  }
  return file;
}

if (import.meta.main) {
  console.log(backup(loadConfig().dbPath, process.argv[2] ?? process.env.BACKUP_DIR ?? './backups'));
}
