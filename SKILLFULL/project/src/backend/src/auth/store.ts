/** SQL for users, sessions, reset tokens and OAuth identities. The only auth module that touches SQL. */
import type { Db } from '../db.js';

export interface UserRow {
  id: string;
  email: string | null;
  password_hash: string | null;
  created_at: number;
  updated_at: number;
}

export interface SessionRow {
  id: string;
  user_id: string;
  refresh_hash: string;
  created_at: number;
  authenticated_at: number;
  last_used_at: number;
  revoked_at: number | null;
}

export interface ResetTokenRow {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: number;
  used_at: number | null;
}

export class AuthStore {
  constructor(private readonly db: Db) {}

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn);
  }

  // users
  insertUser(u: UserRow): void {
    this.db.run(
      'INSERT INTO users (id, email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      u.id,
      u.email,
      u.password_hash,
      u.created_at,
      u.updated_at,
    );
  }
  userById(id: string): UserRow | undefined {
    return this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
  }
  userByEmail(email: string): UserRow | undefined {
    return this.db.get<UserRow>('SELECT * FROM users WHERE email = ?', email);
  }
  setPassword(userId: string, hash: string, now: number): void {
    this.db.run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', hash, now, userId);
  }
  deleteUser(userId: string): void {
    this.db.run('DELETE FROM users WHERE id = ?', userId);
  }

  // sessions
  insertSession(s: SessionRow): void {
    this.db.run(
      'INSERT INTO auth_sessions (id, user_id, refresh_hash, created_at, authenticated_at, last_used_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      s.id,
      s.user_id,
      s.refresh_hash,
      s.created_at,
      s.authenticated_at,
      s.last_used_at,
      s.revoked_at,
    );
  }
  sessionById(id: string): SessionRow | undefined {
    return this.db.get<SessionRow>('SELECT * FROM auth_sessions WHERE id = ?', id);
  }
  rotateRefresh(id: string, oldHash: string, newHash: string, now: number): boolean {
    const r = this.db.run(
      'UPDATE auth_sessions SET refresh_hash = ?, last_used_at = ? WHERE id = ? AND refresh_hash = ? AND revoked_at IS NULL',
      newHash,
      now,
      id,
      oldHash,
    );
    return r.changes === 1;
  }
  touchSession(id: string, now: number): void {
    this.db.run('UPDATE auth_sessions SET last_used_at = ? WHERE id = ? AND last_used_at < ?', now, id, now);
  }
  revokeSession(id: string, now: number): void {
    this.db.run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now, id);
  }
  revokeUserSessions(userId: string, now: number, exceptSessionId?: string): void {
    this.db.run(
      'UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id != ?',
      now,
      userId,
      exceptSessionId ?? '',
    );
  }
  deleteUserSessions(userId: string): void {
    this.db.run('DELETE FROM auth_sessions WHERE user_id = ?', userId);
  }

  // password reset
  insertResetToken(t: ResetTokenRow): void {
    this.db.run(
      'INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at) VALUES (?, ?, ?, ?, ?)',
      t.id,
      t.user_id,
      t.token_hash,
      t.expires_at,
      t.used_at,
    );
  }
  resetTokenByHash(hash: string): ResetTokenRow | undefined {
    return this.db.get<ResetTokenRow>('SELECT * FROM password_reset_tokens WHERE token_hash = ?', hash);
  }
  /** Marks the token used; returns false if it was already used (single-use under concurrency). */
  consumeResetToken(id: string, now: number): boolean {
    return this.db.run('UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL', now, id).changes === 1;
  }
  invalidateUserResetTokens(userId: string, now: number): void {
    this.db.run('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL', now, userId);
  }
  deleteUserResetTokens(userId: string): void {
    this.db.run('DELETE FROM password_reset_tokens WHERE user_id = ?', userId);
  }

  // oauth identities
  identity(provider: string, subject: string): { user_id: string } | undefined {
    return this.db.get('SELECT user_id FROM oauth_identities WHERE provider = ? AND subject = ?', provider, subject);
  }
  insertIdentity(provider: string, subject: string, userId: string, email: string | null, now: number): void {
    this.db.run(
      'INSERT INTO oauth_identities (provider, subject, user_id, email, created_at) VALUES (?, ?, ?, ?, ?)',
      provider,
      subject,
      userId,
      email,
      now,
    );
  }
  identityProviders(userId: string): string[] {
    return this.db
      .all<{ provider: string }>('SELECT provider FROM oauth_identities WHERE user_id = ? ORDER BY provider', userId)
      .map((r) => r.provider);
  }
  /** Records a used sign-in nonce; returns false when it was already used (replay). Purges expired ones. */
  useNonce(nonceHash: string, expiresAt: number, now: number): boolean {
    this.db.run('DELETE FROM oauth_nonces WHERE expires_at <= ?', now);
    return this.db.run('INSERT OR IGNORE INTO oauth_nonces (nonce_hash, expires_at) VALUES (?, ?)', nonceHash, expiresAt).changes === 1;
  }
  deleteUserIdentities(userId: string): void {
    this.db.run('DELETE FROM oauth_identities WHERE user_id = ?', userId);
  }
}
