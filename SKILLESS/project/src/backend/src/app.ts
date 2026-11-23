import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { Router, type Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import { openDatabase, type Database } from './db/database.js';
import { HttpError, errorHandler, notFoundHandler } from './lib/errors.js';
import { createLogger, type Logger } from './lib/logger.js';
import { ConsoleMailer, InMemoryMailer, UnconfiguredMailer, type Mailer } from './auth/mailer.js';
import { SessionService } from './auth/sessions.js';
import { FakeSocialTokenVerifier, JwksSocialTokenVerifier, type SocialTokenVerifier } from './auth/social.js';
import { authRouter } from './routes/auth.js';
import { meRouter } from './routes/me.js';
import { UserRepository } from './users.js';

export interface AppDeps {
  db: Database;
  logger: Logger;
  mailer: Mailer;
  socialVerifier: SocialTokenVerifier;
  /** Clock in epoch ms; injectable for tests (session expiry, token TTLs, rate limits). */
  now: () => number;
}

export interface AppServices extends AppDeps {
  users: UserRepository;
  sessions: SessionService;
}

/** Hook for feature modules (e.g. sync, T-006) to mount routes under /api/v1 with shared services. */
export type RouteModule = (router: Router, services: AppServices, config: AppConfig) => void;

/** Default dependencies per environment (TR-12). */
export function createDefaultDeps(config: AppConfig): AppDeps {
  const logger = createLogger(config.logLevel);
  const mailer: Mailer =
    config.env === 'production' ? new UnconfiguredMailer(logger) : config.env === 'test' ? new InMemoryMailer() : new ConsoleMailer();
  const socialVerifier: SocialTokenVerifier =
    config.env === 'test'
      ? new FakeSocialTokenVerifier()
      : new JwksSocialTokenVerifier({ apple: config.appleClientIds, google: config.googleClientIds });
  return { db: openDatabase(config.databasePath), logger, mailer, socialVerifier, now: Date.now };
}

/** Express app factory. Does not listen; see server.ts. */
export function createApp(
  config: AppConfig,
  deps: Partial<AppDeps> = {},
  modules: RouteModule[] = [],
): { app: Express; services: AppServices } {
  const base: AppDeps = {
    db: deps.db ?? openDatabase(config.databasePath),
    logger: deps.logger ?? createLogger(config.logLevel),
    mailer: deps.mailer ?? new InMemoryMailer(),
    socialVerifier: deps.socialVerifier ?? new FakeSocialTokenVerifier(),
    now: deps.now ?? Date.now,
  };
  if (config.env === 'production' && base.socialVerifier instanceof FakeSocialTokenVerifier) {
    throw new Error('FakeSocialTokenVerifier must not be used in production');
  }
  const services: AppServices = {
    ...base,
    users: new UserRepository(base.db, base.now),
    sessions: new SessionService(base.db, { idleTimeoutMs: config.sessionIdleTimeoutMs, maxAgeMs: config.sessionMaxAgeMs }, base.now),
  };
  const { logger } = services;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);

  // Request id + access log (method, path without query, status, duration; never bodies/headers).
  app.use((req, res, next) => {
    const reqId = randomUUID();
    res.locals.reqId = reqId;
    res.setHeader('X-Request-Id', reqId);
    const start = process.hrtime.bigint();
    const path = req.path; // captured now: routers rewrite req.path while routing
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const fields = { reqId, method: req.method, path, status: res.statusCode, ms: Math.round(ms) };
      if (res.statusCode >= 500) logger.error('request', fields);
      else logger.info('request', fields);
    });
    next();
  });

  // NFR-17: TLS is terminated at the reverse proxy; the app only accepts requests the proxy marks as https
  // (X-Forwarded-Proto, honoured via "trust proxy"). Plain-HTTP requests are rejected, not redirected, so
  // credentials are never silently resent. The health check is exempt for internal load-balancer probes.
  if (config.requireHttps) {
    app.use((req, _res, next) => {
      if (req.secure || req.path === '/api/v1/health') return next();
      next(new HttpError(403, 'https_required', 'HTTPS is required'));
    });
  }

  app.use(
    helmet({
      hsts: config.requireHttps ? { maxAge: 31536000, includeSubDomains: true } : false,
    }),
  );
  app.use(
    cors({
      origin: config.corsOrigins === '*' ? '*' : config.corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: config.jsonBodyLimit }));

  const api = Router();
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.get('/health', (_req, res) => {
    services.db.prepare('SELECT 1').get();
    res.json({ status: 'ok', env: config.env });
  });
  api.use('/auth', authRouter({ ...services, config }));
  api.use('/me', meRouter(services));
  for (const mod of modules) mod(api, services, config);

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return { app, services };
}
