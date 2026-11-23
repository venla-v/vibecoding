/**
 * Express app factory (no listen). All collaborators are injected so tests can use an in-memory DB,
 * a MemoryMailer, a fake clock and a local OAuth key pair.
 *
 * Adding feature routes (e.g. sync in T-006): pass an extension in `deps.extensions`:
 *   createApp({ ..., extensions: [(ctx) => {
 *     ctx.userData.register('workouts', (db, userId) => db.run('DELETE FROM workouts WHERE user_id = ?', userId));
 *     ctx.mount('/sync', createSyncRouter(ctx)); // protected by requireAuth by default; use authOf(req).userId
 *   }] })
 */
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import { systemClock, type Clock } from './clock.js';
import type { Db } from './db.js';
import { createLogger, type Logger } from './logger.js';
import { ConsoleMailer, safeMailer, type Mailer } from './mailer.js';
import { createDefaultOAuthVerifier, type OAuthVerifier } from './auth/oauth.js';
import { AuthService } from './auth/service.js';
import { createAuthRouter } from './auth/router.js';
import { createMeRouter } from './routes/me.js';
import { requireAuth } from './middleware/requireAuth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { authRateLimit } from './middleware/rateLimit.js';
import { UserDataRegistry } from './userData.js';
import { installSync } from './sync/router.js';

export type App = Express;

export interface AppContext {
  config: AppConfig;
  db: Db;
  clock: Clock;
  logger: Logger;
  auth: AuthService;
  userData: UserDataRegistry;
  /** Mounts a router; `auth: true` (default) puts it behind requireAuth (NFR-21). */
  mount(path: string, router: Router, opts?: { auth?: boolean }): void;
}

export type AppExtension = (ctx: AppContext) => void;

export interface AppDeps {
  config: AppConfig;
  db: Db;
  mailer?: Mailer;
  clock?: Clock;
  oauthVerifier?: OAuthVerifier;
  logger?: Logger;
  extensions?: AppExtension[];
}

export function createApp(deps: AppDeps): App {
  const { config, db } = deps;
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger ?? createLogger({ level: config.logLevel });
  const mailer = safeMailer(deps.mailer ?? new ConsoleMailer(), logger);
  const oauthVerifier =
    deps.oauthVerifier ??
    createDefaultOAuthVerifier({ apple: config.oauth.appleClientIds, google: config.oauth.googleClientIds }, clock);
  const userData = new UserDataRegistry();
  const auth = new AuthService({ config, db, clock, mailer, oauthVerifier, logger, userData });

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxyTls) app.set('trust proxy', 1);
  app.use(helmet());
  app.use(requestLogger(logger));
  app.use(express.json({ limit: config.bodyLimit }));

  app.get('/health', (_req, res) => {
    db.get('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.use('/auth', authRateLimit(config.rateLimit), createAuthRouter(auth));

  const ctx: AppContext = {
    config,
    db,
    clock,
    logger,
    auth,
    userData,
    mount(path, router, opts = {}) {
      if (opts.auth === false) app.use(path, router);
      else app.use(path, requireAuth(auth), router);
    },
  };
  ctx.mount('/me', createMeRouter(auth));
  installSync(ctx); // /sync (FR-31): built in, so DELETE /me always covers sync data
  for (const ext of deps.extensions ?? []) ext(ctx);

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
