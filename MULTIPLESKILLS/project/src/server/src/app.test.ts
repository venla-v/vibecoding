import { describe, expect, it } from 'vitest';
import { buildServer } from './app.ts';
import { loadConfig } from './config.ts';

describe('server', () => {
  it('GET /health returns ok', async () => {
    const app = buildServer({ config: loadConfig({ NODE_ENV: 'test' }) });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    await app.close();
  });
});

describe('config', () => {
  it('uses per-environment defaults', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).dbPath).toBe(':memory:');
    expect(loadConfig({}).env).toBe('development');
    expect(loadConfig({ NODE_ENV: 'production', DATA_KEY: 'k', PORT: '8080' })).toMatchObject({
      env: 'production', port: 8080, dataKey: 'k',
    });
  });

  it('requires DATA_KEY in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/DATA_KEY/);
  });
});
