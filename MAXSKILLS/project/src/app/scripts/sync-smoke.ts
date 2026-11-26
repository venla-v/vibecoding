// Two in-memory "devices" sync through a real server: `npm run smoke:sync` (server must run on SMOKE_API_URL).
import assert from 'node:assert/strict';
import { BUILT_IN_EXERCISES, finishWorkout, startWorkout } from '@workout/core';
import { Repository } from '../src/data/repository';
import type { KeyValueStorage } from '../src/data/storage';
import { createApiClient } from '../src/sync/api';
import { syncNow } from '../src/sync/syncService';

const mem = (): KeyValueStorage => { const m = new Map<string, string>(); return { getItem: async (k) => m.get(k) ?? null, setItem: async (k, v) => void m.set(k, v), removeItem: async (k) => void m.delete(k) }; };

async function main() {
  const api = createApiClient({ baseUrl: process.env.SMOKE_API_URL ?? 'http://localhost:8799' });
  const email = `smoke-${Date.now()}@example.com`, password = 'smoke-password-1';
  const reg = await api.register(email, password);
  console.log('registered user id', reg.user.id);

  const a = await Repository.load(mem());
  const bench = BUILT_IN_EXERCISES[0];
  const s = startWorkout({ exercises: [], history: [] });
  s.exercises = [{ id: 'e1', exerciseId: bench.id, exerciseName: bench.name, sets: [{ id: 's1', reps: 5, weightKg: 100, completed: true }] }];
  await a.upsert('sessions', finishWorkout(s));
  console.log('device A push:', await syncNow(a, api, reg.token));

  const login = await api.login(email, password);
  const b = await Repository.load(mem());
  console.log('device B pull:', await syncNow(b, api, login.token));
  assert.equal(b.list('sessions').length, 1);
  assert.equal(b.list('sessions')[0].exercises[0].sets[0].weightKg, 100);
  console.log('device B second sync:', await syncNow(b, api, login.token));

  await api.deleteAccount(login.token, password);
  console.log('OK: device B received the session from device A; test account deleted');
}
main().catch((err) => { console.error('FAILED', err); process.exit(1); });
