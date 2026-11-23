import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoSync, type SyncStatus } from '../../src/sync';

function fakeClient() {
  const c = {
    calls: 0,
    fail: null as Error | null,
    gate: null as Promise<void> | null,
    async sync() {
      c.calls++;
      if (c.gate) await c.gate;
      if (c.fail) throw c.fail;
      return {};
    },
  };
  return c;
}

describe('AutoSync', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('debounces local changes into one sync', async () => {
    const c = fakeClient();
    const a = new AutoSync(c, { debounceMs: 1000, intervalMs: 0 });
    a.notifyLocalChange();
    await vi.advanceTimersByTimeAsync(500);
    a.notifyLocalChange();
    await vi.advanceTimersByTimeAsync(900);
    expect(c.calls).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(c.calls).toBe(1);
    expect(a.getStatus().state).toBe('idle');
    expect(a.getStatus().lastSyncedAt).not.toBeNull();
  });

  it('syncs on start and periodically until stopped', async () => {
    const c = fakeClient();
    const a = new AutoSync(c, { intervalMs: 60_000 });
    a.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(c.calls).toBe(3);
    a.stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(c.calls).toBe(3);
  });

  it('reports status transitions to subscribers and never throws', async () => {
    const c = fakeClient();
    const seen: SyncStatus['state'][] = [];
    const a = new AutoSync(c, { intervalMs: 0 });
    const unsub = a.subscribe((s) => seen.push(s.state));
    c.fail = new Error('boom');
    await expect(a.syncNow()).resolves.toBeUndefined();
    expect(a.getStatus()).toMatchObject({ state: 'error', lastError: 'boom', lastSyncedAt: null });
    c.fail = new TypeError('Network request failed');
    await a.syncNow();
    expect(a.getStatus().state).toBe('offline');
    c.fail = null;
    await a.syncNow();
    expect(a.getStatus()).toMatchObject({ state: 'idle', lastError: null });
    expect(seen).toEqual(['idle', 'syncing', 'error', 'syncing', 'offline', 'syncing', 'idle']);
    unsub();
    a.subscribe(() => {
      throw new Error('bad listener');
    });
    await expect(a.syncNow()).resolves.toBeUndefined();
  });

  it('goes offline on connectivity loss and syncs when back online', async () => {
    const c = fakeClient();
    const a = new AutoSync(c, { debounceMs: 10, intervalMs: 0 });
    a.onConnectivityChange(false);
    expect(a.getStatus().state).toBe('offline');
    a.notifyLocalChange();
    await vi.advanceTimersByTimeAsync(50);
    expect(c.calls).toBe(0);
    a.onConnectivityChange(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(c.calls).toBe(1);
    expect(a.getStatus().state).toBe('idle');
  });

  it('does nothing while disabled (signed out)', async () => {
    const c = fakeClient();
    let enabled = false;
    const a = new AutoSync(c, { intervalMs: 0, isEnabled: () => enabled });
    await a.syncNow();
    expect(c.calls).toBe(0);
    enabled = true;
    await a.syncNow();
    expect(c.calls).toBe(1);
  });

  it('runs one follow-up sync when changes arrive during a sync', async () => {
    const c = fakeClient();
    let release!: () => void;
    c.gate = new Promise((r) => (release = r));
    const a = new AutoSync(c, { intervalMs: 0 });
    const first = a.syncNow();
    void a.syncNow();
    void a.syncNow();
    expect(a.getStatus().state).toBe('syncing');
    c.gate = null;
    release();
    await first;
    expect(c.calls).toBe(2);
  });

  it('stopAndWait cancels timers and a queued re-run and waits for the running sync (T-016)', async () => {
    const c = fakeClient();
    let release!: () => void;
    c.gate = new Promise((r) => (release = r));
    const a = new AutoSync(c, { intervalMs: 60_000, debounceMs: 10 });
    a.start();
    void a.syncNow(); // queues a re-run
    let done = false;
    const p = a.stopAndWait().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    release();
    await p;
    expect(c.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(c.calls).toBe(1);
  });

  it('treats an aborted sync as idle, not as an error', async () => {
    const c = fakeClient();
    c.fail = Object.assign(new Error('Sync aborted'), { name: 'SyncAbortedError' });
    const a = new AutoSync(c, { intervalMs: 0 });
    await a.syncNow();
    expect(a.getStatus()).toMatchObject({ state: 'idle', lastError: null });
  });
});
