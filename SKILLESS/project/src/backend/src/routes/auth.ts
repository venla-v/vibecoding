import { Router } from 'express';
import type { AppConfig } from '../config.js';
import type { Database } from '../db/database.js';
import { transaction } from '../db/database.js';
import { HttpError, badRequest } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';
import { rateLimit } from '../lib/rateLimit.js';
import { normalizeEmail, requireObject, requireString, validateNewPassword } from '../lib/validation.js';
import type { Mailer } from '../auth/mailer.js';
import { authed, requireAuth } from '../auth/middleware.js';
import { dummyVerify, hashPassword, verifyPassword } from '../auth/password.js';
import type { SessionService } from '../auth/sessions.js';
import { SocialTokenError, type SocialProvider, type SocialTokenVerifier } from '../auth/social.js';
import { generateToken, hashToken } from '../auth/tokens.js';
import type { UserRepository, UserRow } from '../users.js';

export interface AuthRouterDeps {
  config: AppConfig;
  db: Database;
  users: UserRepository;
  sessions: SessionService;
  mailer: Mailer;
  socialVerifier: SocialTokenVerifier;
  logger: Logger;
  now: () => number;
}

const invalidCredentials = () => new HttpError(401, 'invalid_credentials', 'Invalid email or password');

export function authRouter(d: AuthRouterDeps): Router {
  const r = Router();
  const limit = (name: string) =>
    rateLimit({ name, max: d.config.authRateLimit.max, windowMs: d.config.authRateLimit.windowMs, now: d.now });
  const auth = requireAuth(d.sessions);

  const issueSession = (user: UserRow) => {
    const s = d.sessions.create(user.id);
    return { user: d.users.toPublic(user), token: s.token, expiresAt: new Date(s.expiresAt).toISOString() };
  };

  r.post('/register', limit('register'), async (req, res) => {
    const body = requireObject(req.body);
    const email = normalizeEmail(body.email);
    const password = validateNewPassword(body.password);
    if (d.users.findByEmail(email)) throw new HttpError(409, 'email_taken', 'An account with this email already exists');
    const hash = await hashPassword(password, d.config.scrypt);
    let user: UserRow;
    try {
      user = d.users.create(email, hash);
    } catch (err) {
      // Race on the UNIQUE constraint.
      if (String((err as Error).message).includes('UNIQUE')) {
        throw new HttpError(409, 'email_taken', 'An account with this email already exists');
      }
      throw err;
    }
    d.logger.info('user registered', { userId: user.id });
    res.status(201).json(issueSession(user));
  });

  r.post('/login', limit('login'), async (req, res) => {
    const body = requireObject(req.body);
    if (typeof body.email !== 'string' || typeof body.password !== 'string') throw invalidCredentials();
    const email = body.email.trim().toLowerCase();
    const user = d.users.findByEmail(email);
    if (!user || !user.password_hash) {
      await dummyVerify(body.password, d.config.scrypt);
      throw invalidCredentials();
    }
    if (!(await verifyPassword(body.password, user.password_hash))) throw invalidCredentials();
    res.json(issueSession(user));
  });

  r.post('/logout', auth, (req, res) => {
    d.sessions.revoke(authed(req).sessionId);
    res.status(204).end();
  });

  r.post('/logout-all', auth, (req, res) => {
    d.sessions.revokeAllForUser(authed(req).userId);
    res.status(204).end();
  });

  r.post('/password/forgot', limit('password_forgot'), async (req, res) => {
    const body = requireObject(req.body);
    const email = normalizeEmail(body.email);
    const user = d.users.findByEmail(email);
    if (user?.email) {
      const token = generateToken();
      const now = d.now();
      d.db
        .prepare('INSERT INTO password_reset_tokens (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
        .run(hashToken(token), user.id, now, now + d.config.passwordResetTtlMs);
      const link = `${d.config.resetUrlBase}?token=${encodeURIComponent(token)}`;
      // Not awaited, so the response time does not reveal whether the account exists.
      d.mailer
        .send({
          to: user.email,
          kind: 'password_reset',
          subject: 'Reset your password',
          text: `Use this link within ${Math.round(d.config.passwordResetTtlMs / 60000)} minutes to reset your password:\n${link}\n\nIf you did not request this, ignore this email.`,
          data: { token },
        })
        .catch((err: unknown) => d.logger.error('password reset mail failed', { userId: user.id, err }));
    }
    // Always the same answer: no user enumeration.
    res.status(202).json({ message: 'If an account exists for this email, a reset link has been sent.' });
  });

  r.post('/password/reset', limit('password_reset'), async (req, res) => {
    const body = requireObject(req.body);
    const token = requireString(body.token, 'token', 200);
    const newPassword = validateNewPassword(body.newPassword, 'newPassword');
    const tokenHash = hashToken(token);
    const row = d.db
      .prepare('SELECT user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?')
      .get(tokenHash) as { user_id: string; expires_at: number; used_at: number | null } | undefined;
    if (!row || row.used_at !== null || d.now() >= row.expires_at) {
      throw new HttpError(400, 'invalid_token', 'Reset link is invalid or has expired');
    }
    const hash = await hashPassword(newPassword, d.config.scrypt);
    transaction(d.db, () => {
      // Single use: consume this and every other outstanding token of the user.
      const consumed = d.db
        .prepare('UPDATE password_reset_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL')
        .run(d.now(), tokenHash);
      if (Number(consumed.changes) !== 1) throw new HttpError(400, 'invalid_token', 'Reset link is invalid or has expired');
      d.db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(d.now(), row.user_id);
      d.users.setPassword(row.user_id, hash);
      d.sessions.revokeAllForUser(row.user_id); // NFR-22
    });
    d.logger.info('password reset', { userId: row.user_id });
    res.status(204).end();
  });

  r.post('/password/change', auth, limit('password_change'), async (req, res) => {
    const { userId, sessionId } = authed(req);
    const body = requireObject(req.body);
    const newPassword = validateNewPassword(body.newPassword, 'newPassword');
    const user = d.users.findById(userId);
    if (!user) throw new HttpError(401, 'unauthorized', 'Authentication required');
    if (user.password_hash) {
      if (typeof body.currentPassword !== 'string' || !(await verifyPassword(body.currentPassword, user.password_hash))) {
        throw new HttpError(403, 'invalid_credentials', 'Current password is incorrect');
      }
    }
    d.users.setPassword(userId, await hashPassword(newPassword, d.config.scrypt));
    const revoked = d.sessions.revokeAllForUser(userId, sessionId); // NFR-22: other devices signed out
    res.json({ revokedSessions: revoked });
  });

  r.post('/social', limit('social'), async (req, res) => {
    const body = requireObject(req.body);
    const provider = body.provider;
    if (provider !== 'apple' && provider !== 'google') throw badRequest('provider must be "apple" or "google"');
    const idToken = requireString(body.idToken, 'idToken', 8192);
    let identity;
    try {
      identity = await d.socialVerifier.verify(provider as SocialProvider, idToken);
    } catch (err) {
      if (err instanceof SocialTokenError) throw new HttpError(401, 'invalid_id_token', 'Sign-in token could not be verified');
      throw err;
    }
    const verifiedEmail = identity.emailVerified && identity.email ? identity.email.toLowerCase() : undefined;
    let isNewUser = false;
    const user = transaction(d.db, () => {
      const linked = d.db
        .prepare('SELECT user_id FROM auth_identities WHERE provider = ? AND subject = ?')
        .get(identity.provider, identity.subject) as { user_id: string } | undefined;
      if (linked) {
        if (verifiedEmail && !d.users.findByEmail(verifiedEmail)) d.users.setEmailIfMissing(linked.user_id, verifiedEmail);
        return d.users.findById(linked.user_id)!;
      }
      // Link to an existing account only when the provider vouches for the email address.
      let target = verifiedEmail ? d.users.findByEmail(verifiedEmail) : undefined;
      if (!target) {
        target = d.users.create(verifiedEmail ?? null, null);
        isNewUser = true;
      }
      d.db
        .prepare('INSERT INTO auth_identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)')
        .run(identity.provider, identity.subject, target.id, d.now());
      return target;
    });
    res.status(isNewUser ? 201 : 200).json({ ...issueSession(user), isNewUser });
  });

  return r;
}
