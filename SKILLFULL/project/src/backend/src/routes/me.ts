/** /me: the signed-in user's account. Mounted behind requireAuth. */
import { Router } from 'express';
import { authOf } from '../middleware/requireAuth.js';
import type { AuthService } from '../auth/service.js';

export function createMeRouter(auth: AuthService): Router {
  const r = Router();
  r.get('/', (req, res) => {
    res.json({ user: auth.getUser(authOf(req).userId) });
  });
  // FR-35: delete account and all associated server data. Body: { password } for password accounts.
  r.delete('/', async (req, res) => {
    await auth.deleteAccount(authOf(req), req.body?.password);
    res.status(204).end();
  });
  return r;
}
