/**
 * E2E helper (T-013): runs the REAL backend (src/backend) in a child process on a random port.
 *
 * Why a child process and not in-process: the backend is an ESM package (Express 5, `jose`,
 * `node:sqlite`, `.js`-suffixed imports) while the app's Jest runs babel/CommonJS with the jest-expo
 * preset. Loading the backend in Jest's module registry would need a second transform setup; starting
 * it with the backend's own `tsx` keeps both sides exactly as they run in production. The test talks
 * to it over real HTTP (global `fetch`) and opens the SQLite file read-only to inspect rows.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export interface RunningBackend {
  baseUrl: string;
  dbPath: string;
  stop(): Promise<void>;
}

const APP_DIR = path.resolve(__dirname, '../..');
const BACKEND_DIR = path.resolve(APP_DIR, '../backend');

export async function startBackend(timeoutMs = 30000): Promise<RunningBackend> {
  const dir = mkdtempSync(path.join(tmpdir(), 'workout-e2e-'));
  const dbPath = path.join(dir, 'e2e.sqlite');
  const tsx = path.join(BACKEND_DIR, 'node_modules', '.bin', 'tsx');
  // The backend's tsconfig makes tsx resolve `@workout/core` like the backend itself does
  // (the app's tsconfig `paths` would point tsx at the core TS sources compiled as CommonJS).
  const child: ChildProcess = spawn(
    tsx,
    ['--tsconfig', path.join(BACKEND_DIR, 'tsconfig.json'), path.join(APP_DIR, 'e2e', 'backendServer.mjs')],
    {
      cwd: BACKEND_DIR,
      env: { ...process.env, NODE_ENV: 'test', E2E_DB_PATH: dbPath },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );

  const port = await new Promise<number>((resolve, reject) => {
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`backend did not start within ${timeoutMs} ms\n${out}\n${err}`));
    }, timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => {
      out += chunk.toString();
      const m = /E2E_READY (\d+)/.exec(out);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      err += chunk.toString();
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`backend exited with code ${code}\n${out}\n${err}`));
    });
  });

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    dbPath,
    stop: () =>
      new Promise<void>((resolve) => {
        const done = () => {
          rmSync(dir, { recursive: true, force: true });
          resolve();
        };
        if (child.exitCode !== null) return done();
        child.once('exit', done);
        child.kill('SIGTERM');
      }),
  };
}
