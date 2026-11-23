/** NFR-21: every non-auth route must pass this middleware; it attaches req.auth = { userId, sessionId }. */
import type { RequestHandler } from 'express';
import { unauthorized } from '../errors.js';
import type { AuthContext, AuthService } from '../auth/service.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header);
  return m ? m[1]! : null;
}

export function requireAuth(auth: AuthService): RequestHandler {
  return async (req, _res, next) => {
    const token = bearerToken(req.headers.authorization);
    if (!token) throw unauthorized();
    req.auth = await auth.authenticate(token);
    next();
  };
}

/** Returns the authenticated context; throws if requireAuth did not run (programming error -> 401, never data leak). */
export function authOf(req: { auth?: AuthContext }): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
