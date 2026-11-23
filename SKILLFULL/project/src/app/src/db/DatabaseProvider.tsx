/**
 * App-wide access to the local GymDatabase plus a tiny change-notification mechanism:
 * after a write, call notifyChanged() (or use `mutate`) and every useDbQuery re-runs.
 */
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { GymDatabase } from '@gym/core';

export interface DatabaseContextValue {
  db: GymDatabase;
  /** Increments after every notified change; part of each useDbQuery's deps. */
  version: number;
  /** Call after a local write: re-runs queries AND tells change listeners (e.g. AutoSync). */
  notifyChanged: () => void;
  /** Re-run queries only (e.g. after sync pulled remote rows), without calling change listeners. */
  refresh: () => void;
  /** Listen to local writes (notifyChanged); returns an unsubscribe function. */
  addChangeListener: (listener: () => void) => () => void;
}

const DatabaseContext = createContext<DatabaseContextValue | null>(null);

export interface DatabaseProviderProps {
  children: React.ReactNode;
  /** Inject a ready database (tests). */
  database?: GymDatabase;
  /** Factory used when `database` is not given (app: openAppDatabase). */
  open?: () => GymDatabase;
  /** Rendered instead of children if opening the database throws. */
  renderError?: (error: Error) => React.ReactNode;
}

type OpenState = { db: GymDatabase; error?: undefined } | { db?: undefined; error: Error };

export function DatabaseProvider({ children, database, open, renderError }: DatabaseProviderProps) {
  // Opened synchronously once, during the first render (NFR-8: no async loading screen).
  const [state] = useState<OpenState>(() => {
    if (database) return { db: database };
    try {
      if (!open) throw new Error('DatabaseProvider needs `database` or `open`');
      return { db: open() };
    } catch (e) {
      return { error: e instanceof Error ? e : new Error(String(e)) };
    }
  });
  const [version, setVersion] = useState(0);
  const listeners = useRef(new Set<() => void>());
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const notifyChanged = useCallback(() => {
    setVersion((v) => v + 1);
    for (const l of listeners.current) {
      try {
        l();
      } catch {
        /* a failing listener must not break the write path */
      }
    }
  }, []);
  const addChangeListener = useCallback((listener: () => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const value = useMemo(
    () => (state.db ? { db: state.db, version, notifyChanged, refresh, addChangeListener } : null),
    [state.db, version, notifyChanged, refresh, addChangeListener],
  );
  if (!value) return <>{renderError ? renderError(state.error!) : null}</>;
  return <DatabaseContext.Provider value={value}>{children}</DatabaseContext.Provider>;
}

export function useDatabase(): DatabaseContextValue {
  const ctx = useContext(DatabaseContext);
  if (!ctx) throw new Error('useDatabase must be used inside <DatabaseProvider>');
  return ctx;
}

/** Shorthand for the GymDatabase itself. */
export function useDb(): GymDatabase {
  return useDatabase().db;
}

/**
 * Run a synchronous read against the database; re-runs when `deps` change or after
 * notifyChanged(). `fn` should be a pure read.
 */
export function useDbQuery<T>(fn: (db: GymDatabase) => T, deps: React.DependencyList = []): T {
  const { db, version } = useDatabase();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => fn(db), [db, version, ...deps]);
}

/** Returns `mutate(fn)`: runs a write in one transaction, then notifies listeners. */
export function useDbMutation(): <T>(fn: (db: GymDatabase) => T) => T {
  const { db, notifyChanged } = useDatabase();
  return useCallback(
    <T,>(fn: (db: GymDatabase) => T): T => {
      try {
        return db.transaction(() => fn(db));
      } finally {
        notifyChanged();
      }
    },
    [db, notifyChanged],
  );
}
