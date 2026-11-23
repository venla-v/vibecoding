/**
 * Thin database access layer over Node's built-in SQLite (node:sqlite).
 * All SQL goes through the `Db` interface so a later move to Postgres (NFR-34) stays localized.
 */
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Param = SQLInputValue;

export interface Db {
  exec(sql: string): void;
  run(sql: string, ...params: Param[]): { changes: number };
  get<T = Record<string, unknown>>(sql: string, ...params: Param[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, ...params: Param[]): T[];
  /** Runs fn atomically; nested calls join the outer transaction. */
  transaction<T>(fn: () => T): T;
  close(): void;
}

const MIGRATIONS: string[] = [
  `CREATE TABLE users (
     id TEXT PRIMARY KEY,
     email TEXT UNIQUE COLLATE NOCASE,
     password_hash TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE auth_sessions (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     refresh_hash TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     authenticated_at INTEGER NOT NULL,
     last_used_at INTEGER NOT NULL,
     revoked_at INTEGER
   );
   CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id);
   CREATE TABLE password_reset_tokens (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     token_hash TEXT NOT NULL UNIQUE,
     expires_at INTEGER NOT NULL,
     used_at INTEGER
   );
   CREATE INDEX idx_reset_user ON password_reset_tokens(user_id);
   CREATE TABLE oauth_identities (
     provider TEXT NOT NULL,
     subject TEXT NOT NULL,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     email TEXT,
     created_at INTEGER NOT NULL,
     PRIMARY KEY (provider, subject)
   );
   CREATE INDEX idx_oauth_user ON oauth_identities(user_id);`,
  // v2 (T-006): sync store. Payloads are AES-256-GCM ciphertext (NFR-18); only ids, timestamps and
  // the server sequence are stored in clear for querying.
  `CREATE TABLE sync_records (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     table_name TEXT NOT NULL,
     record_id TEXT NOT NULL,
     updated_at INTEGER NOT NULL,
     deleted_at INTEGER,
     server_seq INTEGER NOT NULL,
     device_id TEXT NOT NULL,
     key_version INTEGER NOT NULL,
     payload_enc BLOB NOT NULL,
     PRIMARY KEY (user_id, table_name, record_id)
   );
   CREATE INDEX idx_sync_records_user_seq ON sync_records(user_id, server_seq);
   CREATE TABLE sync_conflicts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     table_name TEXT NOT NULL,
     record_id TEXT NOT NULL,
     winner TEXT NOT NULL,
     winning_updated_at INTEGER NOT NULL,
     losing_updated_at INTEGER NOT NULL,
     key_version INTEGER NOT NULL,
     losing_payload_enc BLOB NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX idx_sync_conflicts_user ON sync_conflicts(user_id, created_at);
   CREATE TABLE sync_counter (id INTEGER PRIMARY KEY CHECK (id = 1), value INTEGER NOT NULL);
   INSERT INTO sync_counter (id, value) VALUES (1, 0);`,
  // v3 (T-014): highest server_seq reported to each device (push serverSeq / pull nextSince). A device
  // claiming a higher value than stored here has seen data this database no longer has (restore from an
  // older backup) and is told to re-synchronize.
  `CREATE TABLE sync_devices (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     device_id TEXT NOT NULL,
     known_seq INTEGER NOT NULL,
     PRIMARY KEY (user_id, device_id)
   );`,
  // v4 (T-016): single-use OAuth sign-in nonces (hash of provider + raw nonce), kept until the ID token
  // they were bound to expires. Not user data: holds no user id or email.
  `CREATE TABLE oauth_nonces (
     nonce_hash TEXT PRIMARY KEY,
     expires_at INTEGER NOT NULL
   );`,
];

export function migrate(db: Db, migrations: string[] = MIGRATIONS): void {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
  const row = db.get<{ v: number | null }>('SELECT MAX(version) AS v FROM schema_migrations');
  const current = row?.v ?? 0;
  migrations.forEach((sql, i) => {
    const version = i + 1;
    if (version <= current) return;
    db.transaction(() => {
      db.exec(sql);
      db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', version, Date.now());
    });
  });
}

export function openDatabase(path: string, opts: { migrate?: boolean } = {}): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA foreign_keys = ON');
  if (path !== ':memory:') raw.exec('PRAGMA journal_mode = WAL');
  let depth = 0;
  const db: Db = {
    exec: (sql) => raw.exec(sql),
    run: (sql, ...params) => {
      const r = raw.prepare(sql).run(...params);
      return { changes: Number(r.changes) };
    },
    get: <T>(sql: string, ...params: Param[]) => raw.prepare(sql).get(...params) as T | undefined,
    all: <T>(sql: string, ...params: Param[]) => raw.prepare(sql).all(...params) as T[],
    transaction: <T>(fn: () => T): T => {
      if (depth > 0) return fn();
      raw.exec('BEGIN IMMEDIATE');
      depth++;
      try {
        const result = fn();
        raw.exec('COMMIT');
        return result;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      } finally {
        depth--;
      }
    },
    close: () => raw.close(),
  };
  if (opts.migrate !== false) migrate(db);
  return db;
}
