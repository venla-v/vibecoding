import type { DatabaseSync } from 'node:sqlite';
import { randomToken, sha256 } from '../crypto.ts';

const DAY = 24 * 60 * 60 * 1000;
export const IDLE_TIMEOUT_MS = 30 * DAY;
export const ABSOLUTE_TIMEOUT_MS = 180 * DAY;
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export interface UserRow { id: string; email: string; password_hash: string; created_at: string }

export const normEmail = (email: string): string => email.trim().toLowerCase();
export const isEmail = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;

export function findUserByEmail(db: DatabaseSync, email: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
}

export function findUserById(db: DatabaseSync, id: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}

/** Creates a session and returns the raw token; only its SHA-256 is stored. */
export function createSession(db: DatabaseSync, userId: string, now: number): string {
  const token = randomToken();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_used_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, now, now);
  return token;
}

/** Validates a token with sliding idle expiry and absolute expiry; expired sessions are deleted. */
export function authenticate(db: DatabaseSync, token: string, now: number): { userId: string; tokenHash: string } | null {
  const tokenHash = sha256(token);
  const s = db.prepare('SELECT user_id, created_at, last_used_at FROM sessions WHERE token_hash = ?').get(tokenHash) as
    { user_id: string; created_at: number; last_used_at: number } | undefined;
  if (!s) return null;
  if (now - s.last_used_at > IDLE_TIMEOUT_MS || now - s.created_at > ABSOLUTE_TIMEOUT_MS) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  db.prepare('UPDATE sessions SET last_used_at = ? WHERE token_hash = ?').run(now, tokenHash);
  return { userId: s.user_id, tokenHash };
}

/** Revokes all sessions of a user, optionally keeping one (NFR-22). */
export function revokeSessions(db: DatabaseSync, userId: string, exceptTokenHash = ''): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, exceptTokenHash);
}

export function createResetToken(db: DatabaseSync, userId: string, now: number): string {
  const token = randomToken();
  db.prepare('INSERT INTO reset_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(sha256(token), userId, now + RESET_TOKEN_TTL_MS);
  return token;
}

/** Consumes a reset token (single use). Returns the user id if valid and unexpired. */
export function consumeResetToken(db: DatabaseSync, token: string, now: number): string | null {
  const row = db.prepare('DELETE FROM reset_tokens WHERE token_hash = ? RETURNING user_id, expires_at')
    .get(sha256(token)) as { user_id: string; expires_at: number } | undefined;
  return row && row.expires_at > now ? row.user_id : null;
}

/** Fixed-window counter per key. */
// shortcut: in-memory and per process (resets on restart, not shared across instances); move to a shared store when scaling out.
export function rateLimiter(max: number, windowMs: number, now: () => number) {
  const hits = new Map<string, { n: number; until: number }>();
  return (key: string): boolean => {
    const t = now();
    if (hits.size > 10_000) for (const [k, h] of hits) if (h.until <= t) hits.delete(k);
    const h = hits.get(key);
    if (!h || h.until <= t) {
      hits.set(key, { n: 1, until: t + windowMs });
      return true;
    }
    return ++h.n <= max;
  };
}
