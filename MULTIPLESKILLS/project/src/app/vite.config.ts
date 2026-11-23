/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

const apiProxy = { '/api': { target: 'http://127.0.0.1:3000', rewrite: (p: string) => p.replace(/^\/api/, '') } };

/** Writes sw.js with every built file (bundle + public/) in its precache list. */
function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(c) { publicDir = c.publicDir; },
    // writeBundle (not generateBundle) so index.html, emitted late by Vite, is in the bundle.
    writeBundle(opts, bundle) {
      const built = [...Object.keys(bundle), ...readdirSync(publicDir)].filter((f) => !f.endsWith('.map') && f !== 'sw.js');
      const files = ['/', ...new Set(built.map((f) => '/' + f))];
      const hash = createHash('sha256').update(Object.values(bundle).map((c) => ('code' in c ? c.code : String(c.source))).join()).digest('hex').slice(0, 12);
      const source = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
        .replace('__PRECACHE__', JSON.stringify(files))
        .replace('__VERSION__', hash);
      writeFileSync(join(opts.dir!, 'sw.js'), source);
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Dev and preview: the sync server runs on :3000; the app calls it as /api (same origin, no CORS).
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
});
