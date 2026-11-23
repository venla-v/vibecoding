import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ApiClient, createDefaultSessionStorage, resolveApiBaseUrl, type SessionStorage } from '@/api';
import { useAppStoreApi } from '@/store';
import { AccountService, type AccountServiceOptions, type AccountSnapshot } from './accountService';

/** Options for the account/sync layer; tests inject `fetch`, `sessionStorage`, timers etc. */
export interface AccountConfig {
  baseUrl?: string;
  fetch?: typeof fetch;
  sessionStorage?: SessionStorage;
  socialProviders?: AccountServiceOptions['socialProviders'];
  autoSync?: AccountServiceOptions['autoSync'];
  maxChanges?: number;
  timeoutMs?: number;
}

const AccountContext = createContext<AccountService | null>(null);

/** Creates the account service for the (hydrated) app store and loads a stored session. */
export function AccountProvider({ config, children }: { config?: AccountConfig; children: ReactNode }) {
  const store = useAppStoreApi();
  const [service] = useState(
    () =>
      new AccountService({
        store,
        sessionStorage: config?.sessionStorage ?? createDefaultSessionStorage(),
        socialProviders: config?.socialProviders,
        autoSync: config?.autoSync,
        maxChanges: config?.maxChanges,
        api: (hooks) =>
          new ApiClient({
            baseUrl: config?.baseUrl ?? resolveApiBaseUrl(),
            fetch: config?.fetch,
            timeoutMs: config?.timeoutMs,
            ...hooks,
          }),
      }),
  );
  useEffect(() => {
    void service.init();
    return () => service.dispose();
  }, [service]);
  return <AccountContext.Provider value={service}>{children}</AccountContext.Provider>;
}

export function useAccountService(): AccountService {
  const s = useContext(AccountContext);
  if (!s) throw new Error('useAccount must be used inside <AccountProvider>');
  return s;
}

/** Account + sync state; re-renders on changes. */
export function useAccount(): AccountSnapshot {
  const s = useAccountService();
  return useSyncExternalStore(s.subscribe, s.getSnapshot, s.getSnapshot);
}
