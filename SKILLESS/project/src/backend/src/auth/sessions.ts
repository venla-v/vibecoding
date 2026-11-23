import { randomUUID } from 'node:crypto';
import type { Database } from '../db/database.js';
import { generateToken, hashToken } from './tokens.js';

export interface SessionRow {
  id: string;
  user_id: string;
  created_at: number;
  last_used_at: number;
  expires_at: number;
  revoked_at: number | null;
}

export interface SessionPolicy {
  idleTimeoutMs: number;
  maxAgeMs: number;
}

/** Session store: opaque bearer tokens, only their SHA-256 is stored (NFR-22). */
export class SessionService {
  constructor(
    private readonly db: Database,
    private readonly policy: SessionPolicy,
    private readonly now: () => number,
  ) {}

  create(userId: string): { token: string; sessionId: string; expiresAt: number } {
    const token = generateToken();
    const id = randomUUID();
    const now = this.now();
    const expiresAt = now + this.policy.maxAgeMs;
    this.db
      .prepare('INSERT INTO sessions (id, user_id, token_hash, created_at, last_used_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, userId, hashToken(token), now, now, expiresAt);
    return { token, sessionId: id, expiresAt };
  }

  /** Returns the active session for a token and slides its idle window, or null if invalid/expired/revoked. */
  authenticate(token: string): SessionRow | null {
    const row = this.db
      .prepare('SELECT id, user_id, created_at, last_used_at, expires_at, revoked_at FROM sessions WHERE token_hash = ?')
      .get(hashToken(token)) as SessionRow | undefined;
    if (!row) return null;
    const now = this.now();
    if (row.revoked_at !== null) return null;
    if (now >= row.expires_at || now - row.last_used_at >= this.policy.idleTimeoutMs) {
      // Expired: mark revoked so it can never be revived.
      this.db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(now, row.id);
      return null;
    }
    this.db.prepare('UPDATE sessions SET last_used_at = ? WHERE id = ?').run(now, row.id);
    return { ...row, last_used_at: now };
  }

  revoke(sessionId: string): void {
    this.db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(this.now(), sessionId);
  }

  /** Revokes all sessions of a user, optionally keeping one (e.g. the current one on password change). */
  revokeAllForUser(userId: string, exceptSessionId?: string): number {
    const res = this.db
      .prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?')
      .run(this.now(), userId, exceptSessionId ?? null);
    return Number(res.changes);
  }

  /** Housekeeping: delete sessions that are long dead. */
  purgeExpired(): number {
    const now = this.now();
    const res = this.db
      .prepare('DELETE FROM sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?) OR last_used_at < ?')
      .run(now, now - 7 * 24 * 3600 * 1000, now - this.policy.idleTimeoutMs);
    return Number(res.changes);
  }
}
