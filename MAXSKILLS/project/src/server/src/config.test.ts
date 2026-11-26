import { it, expect } from 'vitest';
import { loadConfig } from './config';
it('production requires CORS_ORIGINS', () => {
  expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/CORS_ORIGINS/);
  expect(loadConfig({ NODE_ENV: 'production', CORS_ORIGINS: 'https://a.b,https://c.d' }).corsOrigins).toEqual(['https://a.b', 'https://c.d']);
  expect(loadConfig({}).port).toBe(8787);
  expect(loadConfig({ NODE_ENV: 'test' }).dbPath).toBe(':memory:');
});
