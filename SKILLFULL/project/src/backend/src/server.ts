/**
 * Entry point. HTTPS when TLS_CERT_FILE/TLS_KEY_FILE are set (NFR-17); otherwise HTTP with a warning
 * (production must then run behind a TLS-terminating proxy, enforced by loadConfig).
 */
import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { RequestListener } from 'node:http';
import { createApp } from './app.js';
import { loadConfig, type AppConfig } from './config.js';
import { openDatabase } from './db.js';
import { createLogger, type Logger } from './logger.js';
import { ConsoleMailer, type Mailer } from './mailer.js';

export function createServer(config: AppConfig, handler: RequestListener, logger: Logger): http.Server | https.Server {
  if (config.tls.certFile && config.tls.keyFile) {
    return https.createServer(
      { cert: readFileSync(config.tls.certFile), key: readFileSync(config.tls.keyFile), minVersion: 'TLSv1.2' },
      handler,
    );
  }
  logger.warn(
    config.trustProxyTls
      ? 'serving plain HTTP behind a TLS-terminating proxy (TRUST_PROXY_TLS=true)'
      : 'serving plain HTTP without TLS: development only; production must run behind TLS',
  );
  return http.createServer(handler);
}

function productionMailer(logger: Logger): Mailer {
  // No mail provider integrated yet; never print reset tokens to production logs.
  return {
    async send(mail) {
      logger.error('no mail provider configured; email not sent', { subject: mail.subject });
    },
  };
}

export function main(): void {
  const config = loadConfig();
  const logger = createLogger({ level: config.logLevel });
  const db = openDatabase(config.dbPath);
  if (config.dataEncryption.isDevDefault) {
    logger.warn('DATA_ENCRYPTION_KEY not set: using the insecure built-in development key for synced data');
  }
  const mailer = config.env === 'production' ? productionMailer(logger) : new ConsoleMailer();
  const app = createApp({ config, db, logger, mailer });
  const server = createServer(config, app, logger);

  process.on('unhandledRejection', (err) => logger.error('unhandledRejection', { err }));
  process.on('uncaughtException', (err) => {
    logger.error('uncaughtException', { err });
    process.exit(1);
  });
  const shutdown = (signal: string) => {
    logger.info('shutting down', { signal });
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  server.listen(config.port, config.host, () => {
    logger.info('server listening', {
      env: config.env,
      host: config.host,
      port: config.port,
      tls: Boolean(config.tls.certFile),
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
