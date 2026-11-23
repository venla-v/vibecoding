import { defineConfig, devices } from '@playwright/test';

// Uses the Chromium already in the container (no `playwright install`); override with CHROMIUM_PATH.
const executablePath = process.env.CHROMIUM_PATH ?? '/home/vscode/.cache/ms-playwright/chromium-1255/chrome-linux-arm64/chrome';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1, // tests share one server DB and one browser at a time
  timeout: 60_000,
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    browserName: 'chromium',
    viewport: { width: 390, height: 844 },
    baseURL: 'http://127.0.0.1:4173',
    launchOptions: { executablePath },
    serviceWorkers: 'allow',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      // In-memory DB (NODE_ENV=test), fresh for every run.
      command: 'node server/src/index.ts',
      env: { NODE_ENV: 'test', PORT: '3000' },
      url: 'http://127.0.0.1:3000/health',
      reuseExistingServer: false,
    },
    {
      command: 'npm run build -w app && npm run preview -w app -- --port 4173 --strictPort --host 127.0.0.1',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
