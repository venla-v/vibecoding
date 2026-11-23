/**
 * Automatic sync triggers while signed in (NFR-12):
 * - right away on start (sign-in / app launch with a stored session),
 * - when the app returns to the foreground,
 * - a few seconds after local changes (debounced),
 * - periodically, and sooner while offline (retry).
 */
import { AppState, type AppStateStatus } from 'react-native';
import type { AppStore } from '@/store';
import type { SyncEngine } from './syncEngine';

export interface AutoSyncOptions {
  engine: SyncEngine;
  store: AppStore;
  debounceMs?: number;
  intervalMs?: number;
  offlineRetryMs?: number;
  /** For tests: replace the RN AppState subscription. */
  subscribeAppState?: (fn: (s: AppStateStatus) => void) => () => void;
}

export function startAutoSync(opts: AutoSyncOptions): () => void {
  const { engine, store } = opts;
  const debounceMs = opts.debounceMs ?? 5000;
  const intervalMs = opts.intervalMs ?? 5 * 60_000;
  const offlineRetryMs = opts.offlineRetryMs ?? 30_000;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const run = () => {
    if (stopped) return;
    clearTimeout(debounceTimer);
    debounceTimer = undefined;
    void engine.syncNow().then((out) => {
      if (stopped || out.ok || !out.error?.isNetwork) return;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(run, offlineRetryMs);
    });
  };

  const unsubStore = store.subscribe((next, prev) => {
    // A local edit always replaces the dirty map; sync results are applied by the engine (ignored).
    if (next.sync.dirty === prev.sync.dirty || engine.applying) return;
    if (Object.keys(next.sync.dirty).length === 0) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(run, debounceMs);
  });

  const subscribeAppState =
    opts.subscribeAppState ??
    ((fn: (s: AppStateStatus) => void) => {
      const sub = AppState.addEventListener('change', fn);
      return () => sub.remove();
    });
  const unsubApp = subscribeAppState((s) => {
    if (s === 'active') run();
  });

  const interval = setInterval(run, intervalMs);
  run();

  return () => {
    stopped = true;
    clearTimeout(debounceTimer);
    clearTimeout(retryTimer);
    clearInterval(interval);
    unsubStore();
    unsubApp();
  };
}
