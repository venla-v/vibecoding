import type { SyncRecord } from '../data/repo';

/** HTTP error from the sync server. Network failures are not ApiErrors (fetch rejects with TypeError). */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface User { id: string; email: string }
export interface AuthResult { token: string; user: User }
export interface SyncConflict { table: string; id: string; kept: 'server' | 'client' }
export interface SyncResponse { cursor: number; changes: SyncRecord[]; conflicts: SyncConflict[] }

export const API_BASE: string = import.meta.env.VITE_API_URL ?? '/api';

export type Api = ReturnType<typeof createApi>;

/** Typed client for the server API (see src/server/README.md). fetch is injectable for tests. */
export function createApi(fetchFn: typeof fetch = (...a) => fetch(...a), base = API_BASE) {
  async function req<T>(method: string, path: string, opts: { token?: string; body?: unknown } = {}): Promise<T> {
    const headers: Record<string, string> = {};
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    const res = await fetchFn(base + path, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new ApiError(res.status, (err as { error?: string }).error ?? res.statusText);
    }
    return (res.status === 204 || res.status === 202 ? undefined : await res.json()) as T;
  }

  return {
    register: (email: string, password: string) => req<AuthResult>('POST', '/auth/register', { body: { email, password } }),
    login: (email: string, password: string) => req<AuthResult>('POST', '/auth/login', { body: { email, password } }),
    logout: (token: string) => req<void>('POST', '/auth/logout', { token }),
    requestPasswordReset: (email: string) => req<void>('POST', '/auth/password-reset/request', { body: { email } }),
    confirmPasswordReset: (token: string, newPassword: string) =>
      req<void>('POST', '/auth/password-reset/confirm', { body: { token, newPassword } }),
    changePassword: (token: string, currentPassword: string, newPassword: string) =>
      req<void>('POST', '/auth/change-password', { token, body: { currentPassword, newPassword } }),
    getAccount: (token: string) => req<User & { createdAt: string }>('GET', '/account', { token }),
    exportAccount: (token: string) => req<unknown>('GET', '/account/export', { token }),
    deleteAccount: (token: string, password: string) => req<void>('DELETE', '/account', { token, body: { password } }),
    sync: (token: string, cursor: number | null, changes: SyncRecord[]) =>
      req<SyncResponse>('POST', '/sync', { token, body: { cursor, changes } }),
  };
}

export const api = createApi();
