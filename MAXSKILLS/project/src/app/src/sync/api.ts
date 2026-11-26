import type { BaseRecord } from '@workout/core';
import type { CollectionName } from '../data/repository';

export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8787';

export interface User { id: number; email: string }
export interface AuthResponse { token: string; user: User }
export type Changes = Partial<Record<CollectionName, BaseRecord[]>>;
export interface SyncRequest { since?: string; changes: Changes }
export interface ServerConflict { collection: string; id: string; kept: BaseRecord; discarded: BaseRecord }
export interface SyncResponse { serverTime: string; cursor: string; changes: Changes; conflicts: ServerConflict[] }

/** status 0 + code 'network' = no response (offline, timeout, DNS). */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export function createApiClient({ baseUrl = DEFAULT_API_URL, fetchImpl = fetch, timeoutMs = 15_000 }: { baseUrl?: string; fetchImpl?: typeof fetch; timeoutMs?: number } = {}) {
  async function request<T>(method: string, path: string, { token, body }: { token?: string; body?: unknown } = {}): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method,
        signal: ctrl.signal,
        headers: { Accept: 'application/json', ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'network', 'Cannot reach the server');
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => undefined);
    if (!res.ok) {
      const e = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
      throw new ApiError(res.status, e?.code ?? `http-${res.status}`, e?.message ?? `Request failed (${res.status})`);
    }
    return data as T;
  }

  return {
    register: (email: string, password: string) => request<AuthResponse>('POST', '/api/auth/register', { body: { email, password } }),
    login: (email: string, password: string) => request<AuthResponse>('POST', '/api/auth/login', { body: { email, password } }),
    logout: (token: string) => request<void>('POST', '/api/auth/logout', { token }),
    me: (token: string) => request<{ user: User }>('GET', '/api/me', { token }),
    requestReset: (email: string) => request<void>('POST', '/api/auth/password-reset/request', { body: { email } }),
    confirmReset: (resetToken: string, newPassword: string) => request<void>('POST', '/api/auth/password-reset/confirm', { body: { token: resetToken, newPassword } }),
    changePassword: (token: string, currentPassword: string, newPassword: string) => request<void>('POST', '/api/auth/change-password', { token, body: { currentPassword, newPassword } }),
    sync: (token: string, body: SyncRequest) => request<SyncResponse>('POST', '/api/sync', { token, body }),
    // shortcut: JSON only (the app builds CSV locally from its own data); add a text path if server CSV is ever needed.
    exportData: (token: string) => request<unknown>('GET', '/api/export?format=json', { token }),
    deleteAccount: (token: string, password: string) => request<void>('DELETE', '/api/account', { token, body: { password } }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
