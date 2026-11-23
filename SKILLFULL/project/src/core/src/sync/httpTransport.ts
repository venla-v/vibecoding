/**
 * SyncTransport over HTTP against the backend's /sync endpoints.
 *
 *   new HttpSyncTransport({
 *     baseUrl,
 *     getAccessToken: () => auth.getAccessToken(),
 *     refreshAccessToken: () => auth.refreshAccessToken(), // optional: retry once after a 401
 *   });
 */
import { ApiError, requestJson, type FetchFn, type JsonRequest } from '../api/http';
import type { PullOptions, PullResponse, PushRequest, PushResponse, SyncTransport } from './protocol';

export interface HttpSyncTransportOptions {
  baseUrl: string;
  getAccessToken: () => Promise<string | null> | string | null;
  refreshAccessToken?: () => Promise<string | null>;
  fetch?: FetchFn;
}

export class HttpSyncTransport implements SyncTransport {
  constructor(private readonly opts: HttpSyncTransportOptions) {}

  private async call<T>(req: Omit<JsonRequest, 'accessToken'>): Promise<T> {
    const token = await this.opts.getAccessToken();
    if (!token) throw new ApiError(401, 'not_signed_in', 'Not signed in');
    try {
      return await requestJson<T>(this.opts.baseUrl, { ...req, accessToken: token }, this.opts.fetch);
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401 || !this.opts.refreshAccessToken) throw err;
      const fresh = await this.opts.refreshAccessToken();
      if (!fresh) throw new ApiError(401, 'session_expired', 'Session expired, please sign in again');
      return requestJson<T>(this.opts.baseUrl, { ...req, accessToken: fresh }, this.opts.fetch);
    }
  }

  push(req: PushRequest): Promise<PushResponse> {
    return this.call<PushResponse>({ method: 'POST', path: '/sync/push', body: req });
  }

  pull(since: number, limit: number, opts?: PullOptions): Promise<PullResponse> {
    return this.call<PullResponse>({
      path: '/sync/pull',
      query: { since, limit, deviceId: opts?.deviceId, knownSeq: opts?.knownSeq },
    });
  }
}
