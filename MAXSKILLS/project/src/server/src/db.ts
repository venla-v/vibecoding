import type { DatabaseSync } from 'node:sqlite';

export const COLLECTIONS = ['exercises', 'templates', 'sessions', 'bodyweights', 'settings'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL, last_used_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reset_tokens (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS records (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL,
      data TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (user_id, collection, id));
    CREATE INDEX IF NOT EXISTS records_seq ON records (user_id, seq);
    CREATE TABLE IF NOT EXISTS conflicts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      collection TEXT NOT NULL, record_id TEXT NOT NULL, kept TEXT NOT NULL, discarded TEXT NOT NULL, created_at TEXT NOT NULL);
  `);
}
