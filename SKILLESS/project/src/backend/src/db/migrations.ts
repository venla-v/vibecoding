export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * Schema migrations, applied in order and recorded in schema_migrations.
 *
 * Rule for every table holding user data: it MUST reference users(id) with
 * ON DELETE CASCADE, so that deleting a user removes all their data (FR-35, TR-9).
 *
 * Sync tables (T-006) are added as migration version 2+ below this list
 * (or passed to openDatabase as extraMigrations).
 */
export const migrations: Migration[] = [
  {
    version: 1,
    name: 'auth_core',
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE COLLATE NOCASE,          -- stored lowercase; NULL allowed for social accounts without email
        password_hash TEXT,                        -- NULL for social-only accounts
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        settings TEXT NOT NULL DEFAULT '{}'        -- JSON user settings (units etc.)
      );

      CREATE TABLE auth_identities (
        provider TEXT NOT NULL CHECK (provider IN ('apple', 'google')),
        subject TEXT NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (provider, subject)
      );
      CREATE INDEX idx_auth_identities_user ON auth_identities(user_id);

      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,           -- SHA-256 of the bearer token; the token itself is never stored
        created_at INTEGER NOT NULL,
        last_used_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,               -- absolute maximum lifetime
        revoked_at INTEGER
      );
      CREATE INDEX idx_sessions_user ON sessions(user_id);

      CREATE TABLE password_reset_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER
      );
      CREATE INDEX idx_reset_tokens_user ON password_reset_tokens(user_id);
    `,
  },
  {
    // T-006: sync storage (NFR-12, NFR-14, NFR-31, TR-3). Record content is encrypted (NFR-18):
    // payload_enc / lost_enc hold `v1:<keyId>:<base64>` AES-256-GCM ciphertext; only routing
    // metadata (collection, id, seq, updated_at, deleted) is stored in clear.
    version: 2,
    name: 'sync',
    sql: `
      CREATE TABLE sync_state (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        last_seq INTEGER NOT NULL DEFAULT 0      -- highest seq assigned to this user's records
      );

      CREATE TABLE sync_records (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        collection TEXT NOT NULL,
        id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0,
        payload_enc TEXT NOT NULL,               -- encrypted JSON {data, deviceId}
        PRIMARY KEY (user_id, collection, id)
      );
      CREATE UNIQUE INDEX idx_sync_records_user_seq ON sync_records(user_id, seq);

      CREATE TABLE sync_conflicts (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key TEXT NOT NULL,                       -- SyncConflict.key (deterministic, makes re-pushes idempotent)
        collection TEXT NOT NULL,
        record_id TEXT NOT NULL,
        payload_enc TEXT NOT NULL,               -- encrypted JSON SyncConflict
        created_at INTEGER NOT NULL,
        resolved_at INTEGER,
        PRIMARY KEY (user_id, key)
      );
      CREATE INDEX idx_sync_conflicts_user_open ON sync_conflicts(user_id, resolved_at);
    `,
  },
];
