import { createApp, createDefaultDeps } from './app.js';
import { loadConfig } from './config.js';
import { syncModule } from './sync/routes.js';

const config = loadConfig();
if (config.env === 'production' && !config.databasePath) {
  throw new Error('DATABASE_PATH is required in production');
}
const deps = createDefaultDeps(config);
const { app, services } = createApp(config, deps, [syncModule]);
const { logger } = services;

const server = app.listen(config.port, () => {
  logger.info('server listening', { port: config.port, env: config.env });
});

// Periodic cleanup of dead sessions.
const purge = setInterval(() => {
  try {
    services.sessions.purgeExpired();
  } catch (err) {
    logger.error('session purge failed', { err });
  }
}, 60 * 60 * 1000);
purge.unref();

process.on('unhandledRejection', (err) => logger.error('unhandled rejection', { err }));
process.on('uncaughtException', (err) => {
  logger.error('uncaught exception', { err });
  process.exit(1);
});

const shutdown = (signal: string) => {
  logger.info('shutting down', { signal });
  server.close(() => {
    services.db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
