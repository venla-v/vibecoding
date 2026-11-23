/**
 * Typed client for the backend REST API (`/api/v1`, see src/backend/README.md).
 *
 * - Bearer token from `getToken()`; a 401 on an authenticated call calls `onUnauthorized()`
 *   (session expired or revoked, NFR-22) and throws `ApiError('unauthorized')`.
 * - Timeouts (AbortController), network failures and server errors are mapped to `ApiError` codes
 *   that have i18n messages (`account.errors.<code>`).
 * - `fetch` is injectable for tests.
 */
import type { ServerRecord, SyncConflict, SyncPushPayload, SyncResponse, SyncCollection } from '@workout/core';
import { isAllowedApiUrl } from './config';

export type ApiErrorCode =
  | 'network'
  | 'timeout'
  | 'insecure_url'
  | 'unauthorized'
  | 'invalid_credentials'
  | 'email_taken'
  | 'weak_password'
  | 'invalid_token'
  | 'invalid_id_token'
  | 'rate_limited'
  | 'https_required'
  | 'bad_request'
  | 'not_found'
  | 'server'
  | 'unknown';

const KNOWN_CODES: readonly string[] = [
  'unauthorized',
  'invalid_credentials',
  'email_taken',
  'weak_password',
  'invalid_token',
  'invalid_id_token',
  'rate_limited',
  'https_required',
  'bad_request',
  'not_found',
];

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  /** Raw server error code (may be more specific than `code`). */
  readonly serverCode?: string;
  constructor(code: ApiErrorCode, status = 0, message?: string, serverCode?: string) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.serverCode = serverCode;
  }
  /** Connectivity problem: the request may succeed later (sync goes "offline" and retries). */
  get isNetwork(): boolean {
    return this.code === 'network' || this.code === 'timeout';
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

export interface PublicUser {
  id: string;
  email: string | null;
  hasPassword: boolean;
  providers: string[];
  createdAt: string;
  settings?: Record<string, unknown>;
}

export interface AuthResult {
  user: PublicUser;
  token: string;
  expiresAt: string;
  isNewUser?: boolean;
}

export type SocialProvider = 'apple' | 'google';

export interface ExportFileDto {
  filename: string;
  mimeType: string;
  content: string;
}

export interface JsonExport {
  exportedAt: string;
  format: 'json';
  account: unknown;
  records: Partial<Record<SyncCollection, ServerRecord[]>>;
  conflicts: unknown[];
}

export interface ApiClientOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  getToken?: () => string | null | undefined;
  onUnauthorized?: () => void;
  timeoutMs?: number;
  /** Dev build: allow plain http (NFR-17 forbids it in release builds, except loopback). */
  dev?: boolean;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export class ApiClient {
  readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly opts: ApiClientOptions;

  constructor(opts: ApiClientOptions) {
    this.opts = opts;
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.fetchFn = opts.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  }

  private async request<T>(method: Method, path: string, body?: unknown, auth = true): Promise<T> {
    if (!isAllowedApiUrl(this.baseUrl, this.opts.dev ?? (typeof __DEV__ !== 'undefined' ? __DEV__ : true))) {
      throw new ApiError('insecure_url', 0, 'The server address must use HTTPS');
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth) {
      const token = this.opts.getToken?.();
      if (!token) throw new ApiError('unauthorized', 401, 'Not signed in');
      headers.Authorization = `Bearer ${token}`;
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller?.abort();
    }, this.opts.timeoutMs ?? 20000);

    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}/api/v1${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller?.signal,
      });
    } catch (e) {
      throw new ApiError(timedOut ? 'timeout' : 'network', 0, e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 204) return undefined as T;
    let json: unknown;
    try {
      const text = await res.text();
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }
    if (res.ok) return json as T;

    const err = (json as { error?: { code?: unknown; message?: unknown } } | undefined)?.error;
    const serverCode = typeof err?.code === 'string' ? err.code : undefined;
    const message = typeof err?.message === 'string' ? err.message : `HTTP ${res.status}`;
    let code: ApiErrorCode;
    if (serverCode && KNOWN_CODES.includes(serverCode)) code = serverCode as ApiErrorCode;
    else if (serverCode === 'invalid_sync_payload' || res.status === 400) code = 'bad_request';
    else if (res.status === 401) code = 'unauthorized';
    else if (res.status === 429) code = 'rate_limited';
    else if (res.status >= 500) code = 'server';
    else code = 'unknown';
    // NFR-22: the session was revoked or has expired.
    if (auth && res.status === 401) this.opts.onUnauthorized?.();
    throw new ApiError(code, res.status, message, serverCode);
  }

  // --- auth (no token) ---
  register(email: string, password: string): Promise<AuthResult> {
    return this.request('POST', '/auth/register', { email, password }, false);
  }
  login(email: string, password: string): Promise<AuthResult> {
    return this.request('POST', '/auth/login', { email, password }, false);
  }
  socialSignIn(provider: SocialProvider, idToken: string): Promise<AuthResult> {
    return this.request('POST', '/auth/social', { provider, idToken }, false);
  }
  forgotPassword(email: string): Promise<void> {
    return this.request('POST', '/auth/password/forgot', { email }, false);
  }
  resetPassword(token: string, newPassword: string): Promise<void> {
    return this.request('POST', '/auth/password/reset', { token, newPassword }, false);
  }

  // --- authenticated ---
  logout(): Promise<void> {
    return this.request('POST', '/auth/logout');
  }
  logoutAll(): Promise<void> {
    return this.request('POST', '/auth/logout-all');
  }
  changePassword(currentPassword: string, newPassword: string): Promise<{ revokedSessions: number }> {
    return this.request('POST', '/auth/password/change', { currentPassword, newPassword });
  }
  me(): Promise<{ user: PublicUser }> {
    return this.request('GET', '/me');
  }
  /** FR-35 / TR-9: `{password}` or, for accounts without a password, `{confirm: 'DELETE'}`. */
  deleteAccount(confirmation: { password: string } | { confirm: 'DELETE' }): Promise<void> {
    return this.request('DELETE', '/me', confirmation);
  }
  sync(payload: SyncPushPayload, limit?: number): Promise<SyncResponse> {
    return this.request('POST', `/sync${limit ? `?limit=${limit}` : ''}`, payload);
  }
  conflicts(): Promise<{ conflicts: (SyncConflict & { createdAt?: string })[] }> {
    return this.request('GET', '/sync/conflicts');
  }
  resolveConflict(key: string): Promise<void> {
    return this.request('POST', `/sync/conflicts/${encodeURIComponent(key)}/resolve`);
  }
  exportJson(): Promise<JsonExport> {
    return this.request('GET', '/me/export?format=json');
  }
  exportCsv(unit: 'kg' | 'lb'): Promise<{ exportedAt: string; unit: string; files: ExportFileDto[] }> {
    return this.request('GET', `/me/export?format=csv&unit=${unit}`);
  }
}
