import type { RequestHandler } from 'express';
import { unauthorized } from '../lib/errors.js';
import type { SessionService } from './sessions.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireAuth. The ONLY source of the acting user's identity (NFR-21). */
      userId?: string;
      sessionId?: string;
    }
  }
}

/** Bearer-token authentication. Rejects missing, unknown, expired or revoked sessions (NFR-21, NFR-22). */
export function requireAuth(sessions: SessionService): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    const match = header ? /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(header) : null;
    if (!match?.[1]) return next(unauthorized());
    const session = sessions.authenticate(match[1]);
    if (!session) return next(unauthorized('Session expired or invalid'));
    req.userId = session.user_id;
    req.sessionId = session.id;
    next();
  };
}

/** Narrowing helper for handlers behind requireAuth. */
export function authed(req: { userId?: string; sessionId?: string }): { userId: string; sessionId: string } {
  if (!req.userId || !req.sessionId) throw unauthorized();
  return { userId: req.userId, sessionId: req.sessionId };
}
