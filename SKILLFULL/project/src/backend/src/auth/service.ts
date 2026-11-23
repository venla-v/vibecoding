/**
 * Auth business logic: registration, login, sessions (refresh rotation, inactivity expiry, revocation),
 * password change/reset, platform sign-in and account deletion. HTTP-agnostic; throws HttpError.
 */
import { randomUUID } from 'node:crypto';
import type { AppConfig } from '../config.js';
import type { Clock } from '../clock.js';
import type { Db } from '../db.js';
import { HttpError, conflict, forbidden, unauthorized } from '../errors.js';
import type { Logger } from '../logger.js';
import type { Mailer } from '../mailer.js';
import type { UserDataRegistry } from '../userData.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { AccessTokenService, randomToken, safeEqual, sha256 } from './tokens.js';
import { AuthStore, type UserRow } from './store.js';
import { expectedNonceClaim, type OAuthProvider, type OAuthVerifier } from './oauth.js';

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: PublicUser;
}

export interface PublicUser {
  id: string;
  email: string | null;
  createdAt: number;
  hasPassword: boolean;
  providers: string[];
}

export interface AuthContext {
  userId: string;
  sessionId: string;
}

const invalidCredentials = () => unauthorized('Invalid email or password', 'invalid_credentials');
const invalidRefresh = () => unauthorized('Invalid refresh token', 'invalid_refresh_token');

export interface AuthServiceDeps {
  config: AppConfig;
  db: Db;
  clock: Clock;
  mailer: Mailer;
  oauthVerifier: OAuthVerifier;
  logger: Logger;
  userData: UserDataRegistry;
}

export class AuthService {
  private readonly store: AuthStore;
  private readonly tokens: AccessTokenService;
  private dummyHash?: Promise<string>;

  constructor(private readonly deps: AuthServiceDeps) {
    this.store = new AuthStore(deps.db);
    const c = deps.config;
    this.tokens = new AccessTokenService(c.jwtSecret, c.jwtIssuer, c.accessTokenTtlSec, deps.clock);
    // Core auth tables take part in account deletion like any other user data.
    deps.userData.register('password_reset_tokens', (_db, id) => this.store.deleteUserResetTokens(id));
    deps.userData.register('oauth_identities', (_db, id) => this.store.deleteUserIdentities(id));
    deps.userData.register('auth_sessions', (_db, id) => this.store.deleteUserSessions(id));
  }

  private now(): number {
    return this.deps.clock.now();
  }

  publicUser(u: UserRow): PublicUser {
    return {
      id: u.id,
      email: u.email,
      createdAt: u.created_at,
      hasPassword: u.password_hash !== null,
      providers: this.store.identityProviders(u.id),
    };
  }

  getUser(userId: string): PublicUser {
    const u = this.store.userById(userId);
    if (!u) throw unauthorized();
    return this.publicUser(u);
  }

  private async startSession(user: UserRow): Promise<TokenResponse> {
    const now = this.now();
    const sessionId = randomUUID();
    const secret = randomToken();
    this.store.insertSession({
      id: sessionId,
      user_id: user.id,
      refresh_hash: sha256(secret),
      created_at: now,
      authenticated_at: now,
      last_used_at: now,
      revoked_at: null,
    });
    return this.tokenResponse(user, sessionId, secret);
  }

  private async tokenResponse(user: UserRow, sessionId: string, secret: string): Promise<TokenResponse> {
    return {
      accessToken: await this.tokens.sign({ userId: user.id, sessionId }),
      refreshToken: `${sessionId}.${secret}`,
      tokenType: 'Bearer',
      expiresIn: this.tokens.expiresIn,
      user: this.publicUser(user),
    };
  }

  async register(email: string, password: string): Promise<TokenResponse> {
    if (this.store.userByEmail(email)) throw conflict('An account with this email already exists', 'email_taken');
    const hash = await hashPassword(password, this.deps.config.scrypt);
    const now = this.now();
    const user: UserRow = { id: randomUUID(), email, password_hash: hash, created_at: now, updated_at: now };
    try {
      this.store.insertUser(user);
    } catch (err) {
      if (String(err).includes('UNIQUE')) throw conflict('An account with this email already exists', 'email_taken');
      throw err;
    }
    this.deps.logger.info('user registered', { userId: user.id });
    return this.startSession(user);
  }

  private async checkPassword(user: UserRow | undefined, password: string): Promise<boolean> {
    if (!user?.password_hash) {
      // Equalise timing for unknown users / passwordless accounts to avoid account enumeration.
      this.dummyHash ??= hashPassword('dummy-password', this.deps.config.scrypt);
      await verifyPassword(password, await this.dummyHash);
      return false;
    }
    return verifyPassword(password, user.password_hash);
  }

  async login(email: string, password: string): Promise<TokenResponse> {
    const user = this.store.userByEmail(email);
    if (!(await this.checkPassword(user, password)) || !user) throw invalidCredentials();
    return this.startSession(user);
  }

  /** Verifies an access token and that its session is live; updates the session's last activity. */
  async authenticate(accessToken: string): Promise<AuthContext> {
    const claims = await this.tokens.verify(accessToken);
    if (!claims) throw unauthorized('Invalid or expired access token');
    const s = this.store.sessionById(claims.sessionId);
    const now = this.now();
    if (!s || s.user_id !== claims.userId || s.revoked_at !== null) throw unauthorized('Session revoked');
    if (now - s.last_used_at > this.deps.config.sessionInactivityMs) {
      this.store.revokeSession(s.id, now);
      throw unauthorized('Session expired', 'session_expired');
    }
    this.store.touchSession(s.id, now);
    return { userId: s.user_id, sessionId: s.id };
  }

  private parseRefresh(token: string): { sessionId: string; secret: string } | null {
    const i = token.indexOf('.');
    if (i <= 0 || i === token.length - 1) return null;
    return { sessionId: token.slice(0, i), secret: token.slice(i + 1) };
  }

  async refresh(refreshToken: string): Promise<TokenResponse> {
    const parsed = this.parseRefresh(refreshToken);
    if (!parsed) throw invalidRefresh();
    const now = this.now();
    const s = this.store.sessionById(parsed.sessionId);
    if (!s || s.revoked_at !== null) throw invalidRefresh();
    if (now - s.last_used_at > this.deps.config.sessionInactivityMs) {
      this.store.revokeSession(s.id, now);
      throw unauthorized('Session expired', 'session_expired');
    }
    const presented = sha256(parsed.secret);
    if (!safeEqual(presented, s.refresh_hash)) {
      // A rotated-out refresh token was replayed: assume theft and kill the session.
      this.store.revokeSession(s.id, now);
      this.deps.logger.warn('refresh token reuse detected; session revoked', { userId: s.user_id, sessionId: s.id });
      throw invalidRefresh();
    }
    const secret = randomToken();
    if (!this.store.rotateRefresh(s.id, presented, sha256(secret), now)) throw invalidRefresh();
    const user = this.store.userById(s.user_id);
    if (!user) throw invalidRefresh();
    return this.tokenResponse(user, s.id, secret);
  }

  async logout(opts: { sessionId?: string; refreshToken?: string }): Promise<void> {
    const now = this.now();
    if (opts.sessionId) this.store.revokeSession(opts.sessionId, now);
    if (opts.refreshToken) {
      const parsed = this.parseRefresh(opts.refreshToken);
      const s = parsed && this.store.sessionById(parsed.sessionId);
      if (s && parsed && safeEqual(sha256(parsed.secret), s.refresh_hash)) this.store.revokeSession(s.id, now);
    }
  }

  async changePassword(auth: AuthContext, currentPassword: string, newPassword: string): Promise<void> {
    const user = this.store.userById(auth.userId);
    if (!user) throw unauthorized();
    if (!user.password_hash) throw forbidden('Account has no password; use password reset to set one', 'no_password');
    if (!(await verifyPassword(currentPassword, user.password_hash))) {
      throw unauthorized('Current password is incorrect', 'invalid_credentials');
    }
    const hash = await hashPassword(newPassword, this.deps.config.scrypt);
    const now = this.now();
    this.store.transaction(() => {
      this.store.setPassword(user.id, hash, now);
      this.store.revokeUserSessions(user.id, now, auth.sessionId);
      this.store.invalidateUserResetTokens(user.id, now);
    });
    this.deps.logger.info('password changed; other sessions revoked', { userId: user.id });
  }

  /** Always succeeds from the caller's view (no account enumeration). */
  async requestPasswordReset(email: string): Promise<void> {
    const user = this.store.userByEmail(email);
    if (!user || !user.email) return;
    const token = randomToken();
    const now = this.now();
    this.store.insertResetToken({
      id: randomUUID(),
      user_id: user.id,
      token_hash: sha256(token),
      expires_at: now + this.deps.config.resetTokenTtlMs,
      used_at: null,
    });
    const minutes = Math.round(this.deps.config.resetTokenTtlMs / 60000);
    await this.deps.mailer.send({
      to: user.email,
      subject: 'Reset your password',
      text:
        `Someone asked to reset the password for your account.\n\n` +
        `Reset code: ${token}\n\nEnter it in the app within ${minutes} minutes. ` +
        `If this was not you, ignore this email.`,
      meta: { kind: 'password_reset', token },
    });
  }

  async confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    const invalid = () => new HttpError(400, 'invalid_reset_token', 'Reset token is invalid or expired');
    const row = this.store.resetTokenByHash(sha256(token));
    const now = this.now();
    if (!row || row.used_at !== null || row.expires_at <= now) throw invalid();
    const hash = await hashPassword(newPassword, this.deps.config.scrypt);
    this.store.transaction(() => {
      if (!this.store.consumeResetToken(row.id, now)) throw invalid();
      this.store.setPassword(row.user_id, hash, now);
      this.store.invalidateUserResetTokens(row.user_id, now);
      this.store.revokeUserSessions(row.user_id, now);
    });
    this.deps.logger.info('password reset; all sessions revoked', { userId: row.user_id });
  }

  /**
   * Platform sign-in (NFR-20). `nonce` is the raw nonce the app bound to the ID token (see
   * expectedNonceClaim); it is required when config.oauth.requireNonce and is single-use.
   * Linking (T-016): an identity is only ever attached to a NEW account or found by provider subject.
   * An existing account with the same email is never linked automatically, because registration does
   * not verify email ownership (pre-account takeover) - the user signs in the original way instead.
   */
  async oauthSignIn(provider: OAuthProvider, idToken: string, nonce?: string): Promise<TokenResponse> {
    let identity;
    try {
      identity = await this.deps.oauthVerifier.verify(provider, idToken);
    } catch (err) {
      this.deps.logger.info('oauth token rejected', { provider, reason: (err as Error).message });
      throw unauthorized('Invalid identity token', 'invalid_id_token');
    }
    const now = this.now();
    if (nonce !== undefined || this.deps.config.oauth.requireNonce || identity.nonce !== null) {
      if (nonce === undefined || identity.nonce === null || !safeEqual(identity.nonce, expectedNonceClaim(provider, nonce))) {
        this.deps.logger.info('oauth token rejected', { provider, reason: 'nonce mismatch or missing' });
        throw unauthorized('Invalid identity token', 'invalid_id_token');
      }
    }
    const user = this.store.transaction((): UserRow => {
      if (nonce !== undefined && !this.store.useNonce(sha256(`${provider}:${nonce}`), identity.expiresAt, now)) {
        throw unauthorized('Invalid identity token', 'invalid_id_token');
      }
      const linked = this.store.identity(provider, identity.subject);
      if (linked) {
        const u = this.store.userById(linked.user_id);
        if (u) return u;
      }
      const byEmail = identity.email ? this.store.userByEmail(identity.email) : undefined;
      if (byEmail) {
        if (byEmail.password_hash) {
          throw conflict(
            'An account with this email already exists; sign in with your email and password',
            'account_exists_sign_in_with_password',
          );
        }
        throw conflict(
          'An account with this email already exists; sign in with the method you used before',
          'account_exists_sign_in_with_other_provider',
        );
      }
      const u: UserRow = { id: randomUUID(), email: identity.email, password_hash: null, created_at: now, updated_at: now };
      this.store.insertUser(u);
      this.store.insertIdentity(provider, identity.subject, u.id, identity.email, now);
      return u;
    });
    return this.startSession(user);
  }

  /**
   * FR-35 / TR-9: deletes the user and all registered user data. Requires re-authentication:
   * the current password for password accounts, or a sign-in within `recentAuthMs` for OAuth-only accounts.
   */
  async deleteAccount(auth: AuthContext, password: unknown): Promise<void> {
    const user = this.store.userById(auth.userId);
    if (!user) throw unauthorized();
    if (user.password_hash) {
      if (typeof password !== 'string' || !(await verifyPassword(password, user.password_hash))) {
        throw unauthorized('Password confirmation failed', 'invalid_credentials');
      }
    } else {
      const s = this.store.sessionById(auth.sessionId);
      if (!s || this.now() - s.authenticated_at > this.deps.config.recentAuthMs) {
        throw forbidden('Please sign in again before deleting your account', 'reauthentication_required');
      }
    }
    this.deps.db.transaction(() => {
      this.deps.userData.deleteAll(this.deps.db, user.id);
      this.store.deleteUser(user.id);
    });
    this.deps.logger.info('account deleted', { userId: user.id });
  }
}
