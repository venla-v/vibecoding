// @vitest-environment node
// Runs the REAL server in-process (fastify.inject, in-memory SQLite) against the app's session + sync engine.
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { db, resetDb } from '../data/db';
import { ensureSeeded } from '../data/exerciseLibrary';
import { finishSession, listFinishedSessions, listTemplates, saveActiveSession, saveTemplate, startSession } from '../data/repo';
import { signIn } from './session';
import { syncNow } from './syncEngine';

interface InjectServer {
  inject(o: { method: string; url: string; headers?: Record<string, string>; payload?: string }): Promise<{ statusCode: number; body: string }>;
  close(): Promise<unknown>;
}
let server: InjectServer;

beforeAll(async () => {
  // Non-literal specifier so the app's tsc does not type-check server sources (different tsconfig).
  const serverFile = (f: string) => new URL(`../../../server/src/${f}`, import.meta.url).href;
  const { buildServer } = await import(/* @vite-ignore */ serverFile('app.ts'));
  const { loadConfig } = await import(/* @vite-ignore */ serverFile('config.ts'));
  server = buildServer({ config: loadConfig({ NODE_ENV: 'test' }), logger: false });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const r = await server.inject({
      method: init.method ?? 'GET',
      url: url.replace(/^\/api/, ''),
      headers: init.headers as Record<string, string>,
      payload: init.body as string | undefined,
    });
    return new Response(r.statusCode === 204 || r.statusCode === 202 ? null : r.body, { status: r.statusCode });
  });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await server.close();
});

it('data created offline on device A appears on device B after signing in', async () => {
  // Device A: works offline without an account first.
  await resetDb();
  await ensureSeeded();
  const tpl = await saveTemplate({ name: 'Push day', exercises: [{ exerciseId: 'builtin-bench-press', plannedSets: 3 }] });
  const s = await startSession(tpl.id);
  await saveActiveSession({ ...s, exercises: s.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, reps: 5, weightKg: 80, completed: true })) })) });
  await finishSession(s.id);

  await signIn('register', 'lifter@example.com', 'correct horse');
  expect(await syncNow()).toBe('ok');
  expect(await db.outbox.count()).toBe(0);

  // Device B: fresh database, signs in to the same account.
  await resetDb();
  await ensureSeeded();
  await signIn('login', 'lifter@example.com', 'correct horse');
  expect(await syncNow()).toBe('ok');

  expect((await listTemplates()).map((t) => t.name)).toEqual(['Push day']);
  const sessions = await listFinishedSessions();
  expect(sessions).toHaveLength(1);
  expect(sessions[0].templateId).toBe(tpl.id);
  expect(sessions[0].exercises[0].sets.map((x) => x.weightKg)).toEqual([80, 80, 80]);
});
