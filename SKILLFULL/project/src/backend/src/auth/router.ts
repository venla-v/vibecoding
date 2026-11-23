/** /auth/* endpoints (public; protected by rate limiting, except where noted). */
import { Router } from 'express';
import { notFound } from '../errors.js';
import { authOf, bearerToken, requireAuth } from '../middleware/requireAuth.js';
import { OAUTH_PROVIDERS, type OAuthProvider } from './oauth.js';
import type { AuthService } from './service.js';
import { normalizeEmail, requireString, validateNewPassword, MAX_PASSWORD } from './validation.js';

export function createAuthRouter(auth: AuthService): Router {
  const r = Router();

  r.post('/register', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = validateNewPassword(req.body?.password);
    res.status(201).json(await auth.register(email, password));
  });

  r.post('/login', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = requireString(req.body?.password, 'password', MAX_PASSWORD);
    res.json(await auth.login(email, password));
  });

  r.post('/refresh', async (req, res) => {
    res.json(await auth.refresh(requireString(req.body?.refreshToken, 'refreshToken', 512)));
  });

  // Idempotent: revokes the session identified by the bearer token and/or the refresh token.
  r.post('/logout', async (req, res) => {
    let sessionId: string | undefined;
    const token = bearerToken(req.headers.authorization);
    if (token) {
      try {
        sessionId = (await auth.authenticate(token)).sessionId;
      } catch {
        /* expired/invalid access token: fall back to refresh token */
      }
    }
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
    await auth.logout({ sessionId, refreshToken });
    res.status(204).end();
  });

  r.post('/password/change', requireAuth(auth), async (req, res) => {
    const current = requireString(req.body?.currentPassword, 'currentPassword', MAX_PASSWORD);
    const next = validateNewPassword(req.body?.newPassword, 'newPassword');
    await auth.changePassword(authOf(req), current, next);
    res.status(204).end();
  });

  r.post('/password-reset/request', async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    await auth.requestPasswordReset(email);
    res.status(202).json({ status: 'accepted' });
  });

  r.post('/password-reset/confirm', async (req, res) => {
    const token = requireString(req.body?.token, 'token', 512);
    const newPassword = validateNewPassword(req.body?.newPassword, 'newPassword');
    await auth.confirmPasswordReset(token, newPassword);
    res.status(204).end();
  });

  r.post('/oauth/:provider', async (req, res) => {
    const provider = req.params.provider as OAuthProvider;
    if (!OAUTH_PROVIDERS.includes(provider)) throw notFound('Unknown sign-in provider');
    const idToken = requireString(req.body?.idToken, 'idToken', 8192);
    const nonce = req.body?.nonce === undefined || req.body?.nonce === null ? undefined : requireString(req.body.nonce, 'nonce', 256);
    res.json(await auth.oauthSignIn(provider, idToken, nonce));
  });

  return r;
}
