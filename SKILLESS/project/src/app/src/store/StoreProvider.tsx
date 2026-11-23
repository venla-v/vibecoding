import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';
import { useStore } from 'zustand';
import { createAppStore, type AppActions, type AppState, type AppStore } from './appStore';
import { createAsyncStorageAdapter } from './storage';
import { selectActions } from './selectors';

const StoreContext = createContext<AppStore | null>(null);

/**
 * Provides the app store. Creates the AsyncStorage-backed store unless `store` is given (tests),
 * starts hydration and flushes pending writes when the app goes to the background (NFR-13).
 */
export function StoreProvider({ store: given, children }: { store?: AppStore; children: ReactNode }) {
  const [store] = useState<AppStore>(() => given ?? createAppStore({ storage: createAsyncStorageAdapter() }));

  useEffect(() => {
    void store.getState().actions.hydrate();
    const sub = RNAppState.addEventListener('change', (next) => {
      if (next !== 'active') void store.getState().actions.flush();
    });
    return () => sub.remove();
  }, [store]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useAppStoreApi(): AppStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useAppStore must be used inside <StoreProvider>');
  return store;
}

/** Subscribe to a slice of app state. Selectors must return stable values (see selectors.ts). */
export function useAppStore<T>(selector: (s: AppState) => T): T {
  return useStore(useAppStoreApi(), selector);
}

/** Stable action functions (never cause re-renders). */
export function useAppActions(): AppActions {
  return useAppStore(selectActions);
}
