import {
  SYNC_LIMITS,
  exportAllCsv,
  type BodyweightEntry,
  type Exercise,
  type WorkoutSession,
  type WorkoutTemplate,
  validatePushPayload,
} from '@workout/core';
import { Router } from 'express';
import type { RouteModule } from '../app.js';
import { authed, requireAuth } from '../auth/middleware.js';
import { DataCipher } from '../lib/dataCipher.js';
import { HttpError, badRequest } from '../lib/errors.js';
import { SyncRepository } from './repository.js';

function parseLimit(raw: unknown): number {
  if (raw === undefined) return SYNC_LIMITS.defaultPullLimit;
  const n = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > SYNC_LIMITS.defaultPullLimit) {
    throw badRequest(`limit must be an integer between 1 and ${SYNC_LIMITS.defaultPullLimit}`);
  }
  return n;
}

/**
 * Sync API (NFR-12, NFR-14, NFR-31, TR-3), conflict list, and GDPR data export (FR-34, NFR-24).
 * All routes require a session; the acting user is only ever `req.userId` (NFR-21).
 * Data is encrypted at rest with AES-256-GCM (NFR-18, see lib/dataCipher.ts).
 */
export const syncModule: RouteModule = (api, services, config) => {
  const cipher = new DataCipher(config.dataEncryptionKeyId, config.dataEncryptionKey, config.previousDataEncryptionKeys);
  const repo = new SyncRepository(services.db, cipher, services.now);
  const auth = requireAuth(services.sessions);

  const sync = Router();
  sync.use(auth);

  /** One round trip: push local changes, receive the merge results and everything newer than `since`. */
  sync.post('/', (req, res) => {
    const { userId } = authed(req);
    const limit = parseLimit(req.query.limit);
    const v = validatePushPayload(req.body, { now: services.now() });
    if (!v.ok) throw new HttpError(400, 'invalid_sync_payload', v.error.message, v.error);
    const out = repo.push(userId, v.payload, v.invalid, limit);
    if (out.conflictsStored > 0) services.logger.info('sync conflicts stored', { userId, count: out.conflictsStored });
    res.json({ results: out.results, changes: out.changes, cursor: out.cursor, hasMore: out.hasMore });
  });

  /** Pull only (e.g. paging with hasMore without local changes): same as POST with no changes. */
  sync.get('/changes', (req, res) => {
    const { userId } = authed(req);
    const limit = parseLimit(req.query.limit);
    const sinceRaw = req.query.since ?? '0';
    if (typeof sinceRaw !== 'string' || !/^\d+$/.test(sinceRaw)) throw badRequest('since must be an integer >= 0');
    res.json(repo.changesSince(userId, Number(sinceRaw), limit));
  });

  sync.get('/conflicts', (req, res) => {
    const { userId } = authed(req);
    res.json({ conflicts: repo.listConflicts(userId, { includeResolved: req.query.includeResolved === 'true' }) });
  });

  sync.post('/conflicts/:key/resolve', (req, res) => {
    const { userId } = authed(req);
    const key = req.params.key;
    if (typeof key !== 'string' || !repo.resolveConflict(userId, key)) throw new HttpError(404, 'not_found', 'Conflict not found');
    res.status(204).end();
  });

  api.use('/sync', sync);

  /**
   * GDPR export (NFR-24, FR-34).
   * - format=json (default): account profile (no secrets) + every synced record (tombstones included)
   *   + stored conflicts.
   * - format=csv: core `exportAllCsv` result `{exportedAt, unit, files: [{filename, mimeType, content}]}`
   *   with workouts.csv and bodyweight.csv in the user's unit (account weightUnit, or ?unit=kg|lb).
   */
  api.get('/me/export', auth, (req, res) => {
    const { userId } = authed(req);
    const user = services.users.findById(userId);
    if (!user) throw new HttpError(401, 'unauthorized', 'Authentication required');
    const account = services.users.toPublic(user);
    const format = req.query.format ?? 'json';
    const exportedAt = new Date(services.now()).toISOString();
    const records = repo.allRecords(userId);
    const date = exportedAt.slice(0, 10);

    if (format === 'json') {
      res.setHeader('Content-Disposition', `attachment; filename="workout-export-${date}.json"`);
      res.json({
        exportedAt,
        format: 'json',
        account,
        records,
        conflicts: repo.listConflicts(userId, { includeResolved: true }),
      });
      return;
    }
    if (format === 'csv') {
      const unitRaw = req.query.unit ?? account.settings.weightUnit ?? 'kg';
      if (unitRaw !== 'kg' && unitRaw !== 'lb') throw badRequest('unit must be kg or lb');
      const dataOf = <T>(c: keyof typeof records) => records[c].map((r) => r.data as unknown as T);
      const result = exportAllCsv(
        {
          sessions: dataOf<WorkoutSession>('sessions'),
          bodyweight: dataOf<BodyweightEntry>('bodyweight'),
          exercises: dataOf<Exercise>('exercises'),
          templates: dataOf<WorkoutTemplate>('templates'),
        },
        { unit: unitRaw },
        { now: services.now() },
      );
      res.json(result);
      return;
    }
    throw badRequest('format must be json or csv');
  });
};
