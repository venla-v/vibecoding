import request from 'supertest';
import { createApp } from '../src/app.js';
import { testConfig, type AppConfig } from '../src/config.js';
import { InMemoryMailer } from '../src/auth/mailer.js';
import { createLogger, type LogRecord } from '../src/lib/logger.js';
import { syncModule } from '../src/sync/routes.js';

export function makeTestApp(overrides: Partial<AppConfig> = {}) {
  const clock = { t: Date.UTC(2026, 0, 1) };
  const mailer = new InMemoryMailer();
  const logs: LogRecord[] = [];
  const config = testConfig(overrides);
  const { app, services } = createApp(config, {
    mailer,
    now: () => clock.t,
    logger: createLogger('debug', (r) => logs.push(r)),
  }, [syncModule]);
  const advance = (ms: number) => {
    clock.t += ms;
  };
  return { app, services, config, mailer, logs, clock, advance, api: () => request(app) };
}

export type TestApp = ReturnType<typeof makeTestApp>;

export async function register(t: TestApp, email = 'alice@example.com', password = 'correct horse') {
  const res = await t.api().post('/api/v1/auth/register').send({ email, password });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { user: { id: string; email: string }; token: string };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export const HOUR = 3600_000;
export const DAY = 24 * HOUR;
