import { Router } from 'express';
import { HttpError, badRequest } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';
import { requireObject } from '../lib/validation.js';
import { authed, requireAuth } from '../auth/middleware.js';
import { verifyPassword } from '../auth/password.js';
import type { SessionService } from '../auth/sessions.js';
import { validateSettingsPatch, type UserRepository } from '../users.js';

export interface MeRouterDeps {
  users: UserRepository;
  sessions: SessionService;
  logger: Logger;
}

/** Endpoints for the authenticated user. Identity comes only from the session (NFR-21). */
export function meRouter(d: MeRouterDeps): Router {
  const r = Router();
  r.use(requireAuth(d.sessions));

  const currentUser = (userId: string) => {
    const user = d.users.findById(userId);
    if (!user) throw new HttpError(401, 'unauthorized', 'Authentication required');
    return user;
  };

  r.get('/', (req, res) => {
    res.json({ user: d.users.toPublic(currentUser(authed(req).userId)) });
  });

  r.patch('/settings', (req, res) => {
    const { userId } = authed(req);
    currentUser(userId);
    const settings = d.users.updateSettings(userId, validateSettingsPatch(req.body));
    res.json({ settings });
  });

  /**
   * Account deletion (FR-35, TR-9, NFR-24). Password accounts must confirm with their password;
   * social-only accounts confirm with { confirm: "DELETE" }.
   */
  r.delete('/', async (req, res) => {
    const { userId } = authed(req);
    const user = currentUser(userId);
    const body = requireObject(req.body ?? {});
    if (user.password_hash) {
      if (typeof body.password !== 'string') throw badRequest('password is required to delete the account');
      if (!(await verifyPassword(body.password, user.password_hash))) {
        throw new HttpError(403, 'invalid_credentials', 'Password is incorrect');
      }
    } else if (body.confirm !== 'DELETE') {
      throw badRequest('confirm: "DELETE" is required to delete the account');
    }
    d.sessions.revokeAllForUser(userId);
    d.users.delete(userId); // cascades to sessions, identities, reset tokens and all synced data
    d.logger.info('account deleted', { userId });
    res.status(204).end();
  });

  return r;
}
