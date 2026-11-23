/**
 * Online backup of the backend SQLite database (NFR-15).
 *
 * Uses node:sqlite's `backup()` (SQLite online backup API), which produces a consistent snapshot even
 * while the server is running in WAL mode; falls back to `VACUUM INTO` on Node versions without it.
 * Synced payloads stay AES-256-GCM encrypted in the copy: DATA_ENCRYPTION_KEY (and any old keys) must be
 * backed up separately, otherwise the backup cannot be decrypted.
 *
 * CLI: `npm run backup -w @gym/backend [-- --out <file>]`
 *   source: DB_PATH (default ./data/gym.sqlite, relative to the backend folder)
 *   target: --out, else BACKUP_DIR (default ./backups)/gym-<UTC timestamp>.sqlite
 */
import * as sqlite from 'node:sqlite';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface BackupResult {
  source: string;
  target: string;
  method: 'backup-api' | 'vacuum-into';
  users: number;
  integrity: string;
}

type BackupFn = (db: DatabaseSync, path: string) => Promise<number>;

export async function backupDatabase(sourcePath: string, targetPath: string): Promise<BackupResult> {
  const source = resolve(sourcePath);
  const target = resolve(targetPath);
  if (!existsSync(source)) throw new Error(`database not found: ${source}`);
  if (existsSync(target)) throw new Error(`backup target already exists: ${target}`);
  mkdirSync(dirname(target), { recursive: true });

  const db = new DatabaseSync(source);
  let method: BackupResult['method'];
  try {
    const backup = (sqlite as unknown as { backup?: BackupFn }).backup;
    if (typeof backup === 'function') {
      await backup(db, target);
      method = 'backup-api';
    } else {
      db.prepare('VACUUM INTO ?').run(target);
      method = 'vacuum-into';
    }
  } finally {
    db.close();
  }
  // The copy inherits WAL mode; switch it to a rollback journal so the backup is one self-contained file.
  const copy = new DatabaseSync(target);
  try {
    copy.exec('PRAGMA journal_mode = DELETE');
  } finally {
    copy.close();
  }

  const { users, integrity } = verifyBackup(target);
  return { source, target, method, users, integrity };
}

/** Opens a backup read-only and checks it: SQLite integrity check plus presence of the users table. */
export function verifyBackup(path: string): { users: number; integrity: string } {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const integrity = String((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
    if (integrity !== 'ok') throw new Error(`backup integrity check failed: ${integrity}`);
    const users = Number((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n);
    return { users, integrity };
  } finally {
    db.close();
  }
}

export function defaultBackupPath(dir: string, now = new Date()): string {
  const ts = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return join(dir, `gym-${ts}.sqlite`);
}

async function main(argv: string[]): Promise<void> {
  const i = argv.indexOf('--out');
  const out = i >= 0 ? argv[i + 1] : undefined;
  if (i >= 0 && !out) throw new Error('--out needs a file path');
  const source = process.env.DB_PATH ?? './data/gym.sqlite';
  if (source === ':memory:') throw new Error('DB_PATH is :memory:; nothing to back up');
  const target = out ?? defaultBackupPath(process.env.BACKUP_DIR ?? './backups');
  const result = await backupDatabase(source, target);
  process.stdout.write(JSON.stringify({ time: new Date().toISOString(), level: 'info', msg: 'backup written', ...result }) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err: unknown) => {
    process.stderr.write(`backup failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
