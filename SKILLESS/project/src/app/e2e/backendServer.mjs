/**
 * E2E helper (T-013): starts the REAL backend (src/backend, TypeScript sources via tsx) on a random
 * port with a SQLite database file given in E2E_DB_PATH, then prints `E2E_READY <port>` on stdout.
 * Run with `../backend/node_modules/.bin/tsx e2e/backendServer.mjs` (done by src/e2e/backend.ts).
 */
import { createApp } from '../../backend/src/app.ts';
import { testConfig } from '../../backend/src/config.ts';
import { syncModule } from '../../backend/src/sync/routes.ts';

const databasePath = process.env.E2E_DB_PATH;
if (!databasePath) throw new Error('E2E_DB_PATH is required');

// Test environment defaults (in-memory mailer, fake social verifier, cheap scrypt, silent log)
// but with a database FILE, so the test can inspect the rows after account deletion.
const config = testConfig({ databasePath, port: 0 });
const { app, services } = createApp(config, {}, [syncModule]);
const server = app.listen(0, '127.0.0.1', () => {
  const address = server.address();
  process.stdout.write(`E2E_READY ${typeof address === 'object' && address ? address.port : ''}\n`);
});

const stop = () =>
  server.close(() => {
    services.db.close();
    process.exit(0);
  });
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
// Exit when the parent (jest) goes away.
process.stdin.on('end', stop);
process.stdin.resume();
