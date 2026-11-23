import { buildServer } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const app = buildServer({ config });
try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
