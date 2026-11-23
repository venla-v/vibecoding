import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { accountRoutes } from './account/routes.ts';
import { authenticate } from './auth/service.ts';
import { authRoutes } from './auth/routes.ts';
import { loadConfig, type Config } from './config.ts';
import { deriveKey } from './crypto.ts';
import { openDb } from './db.ts';
import { MemoryMailer, type Mailer } from './mailer.ts';
import { syncRoutes } from './sync/routes.ts';

export interface BuildOptions {
  config?: Config;
  logger?: boolean;
  mailer?: Mailer;
  /** Injectable clock (ms since epoch) for tests. */
  now?: () => number;
}

const BODY_LIMIT = 5 * 1024 * 1024;

export function buildServer(opts: BuildOptions = {}): FastifyInstance {
  const config = opts.config ?? loadConfig();
  const https = config.tlsCert && config.tlsKey
    ? { cert: readFileSync(config.tlsCert), key: readFileSync(config.tlsKey) }
    : null;
  const app = Fastify({ logger: opts.logger ?? config.env !== 'test', bodyLimit: BODY_LIMIT, https }) as unknown as FastifyInstance;

  const db = openDb(config.dbPath);
  app.decorate('config', config);
  app.decorate('db', db);
  app.decorate('dataKey', deriveKey(config.dataKey));
  app.decorate('now', opts.now ?? Date.now);
  app.decorate('mailer', opts.mailer ?? new MemoryMailer(config.env === 'test' ? undefined : (m) => app.log.info(m)));
  app.decorateRequest('userId', '');
  app.decorateRequest('sessionHash', '');
  app.decorate('requireAuth', async (req: FastifyRequest, reply: FastifyReply) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    const s = m ? authenticate(db, m[1], app.now()) : null;
    if (!s) return reply.code(401).send({ error: 'not authenticated' });
    req.userId = s.userId;
    req.sessionHash = s.tokenHash;
  });
  app.addHook('onClose', async () => db.close());

  // CORS for the app origin only.
  app.addHook('onRequest', async (req, reply) => {
    if (req.headers.origin === config.appOrigin) {
      reply.header('access-control-allow-origin', config.appOrigin).header('vary', 'Origin');
    }
  });
  app.options('*', async (_req, reply) => reply
    .header('access-control-allow-methods', 'GET, POST, DELETE')
    .header('access-control-allow-headers', 'authorization, content-type')
    .header('access-control-max-age', '600')
    .code(204).send());

  // Security headers on every response (JSON API: nothing may be framed, sniffed or cached).
  app.addHook('onSend', async (_req, reply, payload) => {
    reply.headers({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      'cache-control': 'no-store',
      ...(config.env === 'production' || https ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
    });
    return payload;
  });

  app.get('/health', async () => ({ ok: true }));
  authRoutes(app);
  accountRoutes(app);
  syncRoutes(app);
  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
    db: DatabaseSync;
    dataKey: Buffer;
    now: () => number;
    mailer: Mailer;
    requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
  interface FastifyRequest {
    userId: string;
    sessionHash: string;
  }
}
