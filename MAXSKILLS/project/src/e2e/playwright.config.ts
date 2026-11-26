import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const API = 8799;
const WEB = 8081;

// Containers without root: libraries unpacked by scripts/setup-local-libs.sh (see README).
const deps = join(here, '.deps');
const localLibs = existsSync(join(deps, 'root'))
  ? {
      LD_LIBRARY_PATH: [join(deps, 'root/usr/lib/aarch64-linux-gnu'), join(deps, 'root/lib/aarch64-linux-gnu'),
        join(deps, 'root/usr/lib/x86_64-linux-gnu'), join(deps, 'root/lib/x86_64-linux-gnu'), process.env.LD_LIBRARY_PATH ?? ''].join(':'),
      FONTCONFIG_FILE: join(deps, 'fonts.conf'),
    }
  : undefined;

export default defineConfig({
  testDir: './tests',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB}`,
    viewport: { width: 390, height: 844 },
    // 'chromium' channel = full browser in new headless mode, so the separate headless-shell download is not needed.
    channel: 'chromium',
    launchOptions: localLibs ? { env: { ...process.env, ...localLibs } as Record<string, string> } : {},
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium' }],
  webServer: [
    {
      // In-memory DB: every run starts with no accounts. CORS is '*' in development.
      command: 'npm start',
      cwd: join(here, '../server'),
      env: { PORT: String(API), NODE_ENV: 'development', DB_PATH: ':memory:' },
      url: `http://localhost:${API}/api/health`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Serves the Expo web export; build it first with EXPO_PUBLIC_API_URL=http://localhost:8799 (see README).
      command: 'node static-server.mjs ../app/dist',
      cwd: here,
      env: { PORT: String(WEB) },
      url: `http://localhost:${WEB}`,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
