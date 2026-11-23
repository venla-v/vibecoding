/**
 * Minimal JSON-over-fetch helper shared by the API clients. Uses the global `fetch`
 * (React Native, browsers, Node >= 18); a custom implementation can be injected for tests.
 */

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** The backend answered with an error status; `code` is the backend's stable error code. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The request did not reach the server (offline, DNS, TLS, timeout). */
export class NetworkError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'NetworkError';
  }
}

export interface JsonRequest {
  method?: 'GET' | 'POST' | 'DELETE' | 'PUT' | 'PATCH';
  path: string;
  body?: unknown;
  accessToken?: string | null;
  query?: Record<string, string | number | undefined>;
}

export function joinUrl(baseUrl: string, path: string, query?: JsonRequest['query']): string {
  let url = baseUrl.replace(/\/+$/, '') + (path.startsWith('/') ? path : `/${path}`);
  const params = Object.entries(query ?? {}).filter(([, v]) => v !== undefined) as [string, string | number][];
  if (params.length) url += '?' + params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
  return url;
}

function defaultFetch(): FetchFn {
  const f = (globalThis as { fetch?: FetchFn }).fetch;
  if (!f) throw new NetworkError('fetch is not available in this environment');
  return f.bind(globalThis);
}

/** Performs a JSON request; resolves with the parsed body (undefined for 204), rejects with ApiError / NetworkError. */
export async function requestJson<T>(baseUrl: string, req: JsonRequest, fetchFn?: FetchFn): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';
  if (req.accessToken) headers.Authorization = `Bearer ${req.accessToken}`;
  let res: Response;
  try {
    res = await (fetchFn ?? defaultFetch())(joinUrl(baseUrl, req.path, req.query), {
      method: req.method ?? 'GET',
      headers,
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
    });
  } catch (err) {
    if (err instanceof NetworkError) throw err;
    throw new NetworkError(err instanceof Error ? err.message : 'Network request failed', err);
  }
  const text = await res.text().catch(() => '');
  let data: unknown;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
  }
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: unknown } } | undefined)?.error;
    throw new ApiError(res.status, e?.code ?? `http_${res.status}`, e?.message ?? `Request failed with status ${res.status}`, e?.details);
  }
  return data as T;
}
