import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { backupDatabase, defaultBackupPath, verifyBackup } from '../src/backup.js';
import { openDatabase } from '../src/db.js';

const dirs: string[] = [];
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'gym-backup-'));
  dirs.push(d);
  return d;
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('database backup (NFR-15)', () => {
  it('copies a live WAL database into a file that opens and contains the users table and data', async () => {
    const dir = tempDir();
    const src = join(dir, 'gym.sqlite');
    const db = openDatabase(src);
    db.run('INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', 'u1', 'a@example.com', 'x', 1, 1);
    db.run(
      `INSERT INTO sync_records (user_id, table_name, record_id, updated_at, deleted_at, server_seq, device_id, key_version, payload_enc)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
      'u1', 'workouts', 'w1', 1, 1, 'd1', 1, new Uint8Array([1, 2, 3]),
    );

    // Server still has the database open (uncheckpointed WAL) while the backup runs.
    const target = join(dir, 'backups', 'copy.sqlite');
    const result = await backupDatabase(src, target);
    db.close();

    expect(existsSync(target)).toBe(true);
    expect(existsSync(`${target}-wal`)).toBe(false);
    expect(result.users).toBe(1);
    expect(result.integrity).toBe('ok');

    const restored = openDatabase(target);
    expect(restored.get<{ email: string }>('SELECT email FROM users WHERE id = ?', 'u1')?.email).toBe('a@example.com');
    const rec = restored.get<{ payload_enc: Uint8Array }>('SELECT payload_enc FROM sync_records WHERE record_id = ?', 'w1');
    expect(Array.from(rec!.payload_enc)).toEqual([1, 2, 3]);
    restored.close();
    expect(verifyBackup(target).users).toBe(1);
  });

  it('refuses a missing source and an existing target', async () => {
    const dir = tempDir();
    await expect(backupDatabase(join(dir, 'nope.sqlite'), join(dir, 'b.sqlite'))).rejects.toThrow(/not found/);
    const src = join(dir, 'gym.sqlite');
    openDatabase(src).close();
    await backupDatabase(src, join(dir, 'b.sqlite'));
    await expect(backupDatabase(src, join(dir, 'b.sqlite'))).rejects.toThrow(/already exists/);
  });

  it('names default backups with a UTC timestamp', () => {
    expect(defaultBackupPath('/b', new Date(Date.UTC(2026, 10, 18, 21, 5, 9, 123)))).toBe(join('/b', 'gym-20261118T210509Z.sqlite'));
  });
});
