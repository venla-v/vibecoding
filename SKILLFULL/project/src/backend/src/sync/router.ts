/** /sync/* endpoints (behind requireAuth; every call is scoped to authOf(req).userId, NFR-21). */
import { Router } from 'express';
import type { AppContext } from '../app.js';
import { authOf } from '../middleware/requireAuth.js';
import { DataCipher } from './crypto.js';
import { parsePullQuery, parsePushBody, SyncService } from './service.js';

export function createSyncRouter(sync: SyncService): Router {
  const r = Router();
  r.post('/push', (req, res) => {
    res.json(sync.push(authOf(req).userId, parsePushBody(req.body)));
  });
  r.get('/pull', (req, res) => {
    res.json(sync.pull(authOf(req).userId, parsePullQuery(req.query as Record<string, unknown>)));
  });
  r.get('/export', (req, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="gym-data-export.json"');
    res.json(sync.export(authOf(req).userId));
  });
  return r;
}

/** App extension installing sync: routes under /sync and the account-deletion hook (FR-35, TR-9). */
export function installSync(ctx: AppContext): SyncService {
  const service = new SyncService(ctx.db, new DataCipher(ctx.config.dataEncryption), ctx.clock);
  ctx.userData.register('sync', (db, userId) => service.deleteUserData(db, userId));
  ctx.mount('/sync', createSyncRouter(service));
  return service;
}
