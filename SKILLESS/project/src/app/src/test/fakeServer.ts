/**
 * In-memory fake of the backend API for tests (same protocol: core `processPush` / `changesSince`).
 * `server.fetch` can be passed to `ApiClient` / `AppProviders account={{ fetch }}`.
 */
import {
  changesSince,
  processPush,
  syncKey,
  validatePushPayload,
  type ServerRecord,
  type SyncConflict,
} from '@workout/core';

interface FakeUser {
  id: string;
  email: string;
  password: string | null;
  providers: string[];
  records: Map<string, ServerRecord>;
  lastSeq: number;
  conflicts: Map<string, SyncConflict>;
}

export interface FakeServerOptions {
  /** Max records per pull when the client passes no limit. */
  pullLimit?: number;
}

export class FakeServer {
  users = new Map<string, FakeUser>();
  tokens = new Map<string, string>(); // token -> userId
  resetTokens = new Map<string, string>(); // token -> userId
  offline = false;
  requests: { method: string; path: string; body?: unknown }[] = [];
  private n = 0;

  constructor(private readonly opts: FakeServerOptions = {}) {}

  userByEmail(email: string) {
    return [...this.users.values()].find((u) => u.email === email.toLowerCase());
  }

  private issue(user: FakeUser, status = 200, extra: Record<string, unknown> = {}) {
    const token = `tok-${++this.n}`;
    this.tokens.set(token, user.id);
    return this.json(status, {
      user: { id: user.id, email: user.email, hasPassword: user.password !== null, providers: user.providers, createdAt: '2026-01-01T00:00:00.000Z' },
      token,
      expiresAt: '2027-01-01T00:00:00.000Z',
      ...extra,
    });
  }

  private json(status: number, body?: unknown): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (body === undefined ? '' : JSON.stringify(body)),
    } as Response;
  }

  private error(status: number, code: string) {
    return this.json(status, { error: { code, message: code } });
  }

  createUser(email: string, password: string | null, providers: string[] = []): FakeUser {
    const user: FakeUser = {
      id: `user-${++this.n}`,
      email: email.toLowerCase(),
      password,
      providers,
      records: new Map(),
      lastSeq: 0,
      conflicts: new Map(),
    };
    this.users.set(user.id, user);
    return user;
  }

  fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('Network request failed');
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    this.requests.push({ method, path, body });
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    const userId = auth?.startsWith('Bearer ') ? this.tokens.get(auth.slice(7)) : undefined;
    const user = userId ? this.users.get(userId) : undefined;
    const key = `${method} ${path}`;

    switch (key) {
      case 'POST /auth/register': {
        if (this.userByEmail(body.email)) return this.error(409, 'email_taken');
        if (String(body.password).length < 8) return this.error(400, 'weak_password');
        return this.issue(this.createUser(body.email, body.password), 201);
      }
      case 'POST /auth/login': {
        const u = this.userByEmail(body.email);
        if (!u || u.password !== body.password) return this.error(401, 'invalid_credentials');
        return this.issue(u);
      }
      case 'POST /auth/social': {
        const [, sub] = String(body.idToken).split(':');
        const email = `${sub}@${body.provider}.example`;
        const u = this.userByEmail(email) ?? this.createUser(email, null, [body.provider]);
        return this.issue(u, 200, { isNewUser: false });
      }
      case 'POST /auth/password/forgot': {
        const u = this.userByEmail(body.email);
        if (u) this.resetTokens.set(`reset-${u.id}`, u.id);
        return this.json(202, { ok: true });
      }
      case 'POST /auth/password/reset': {
        const uid = this.resetTokens.get(body.token);
        if (!uid) return this.error(400, 'invalid_token');
        this.resetTokens.delete(body.token);
        this.users.get(uid)!.password = body.newPassword;
        for (const [t, id] of this.tokens) if (id === uid) this.tokens.delete(t);
        return this.json(204);
      }
    }

    if (!user) return this.error(401, 'unauthorized');
    switch (key) {
      case 'POST /auth/logout':
        this.tokens.delete(auth!.slice(7));
        return this.json(204);
      case 'POST /auth/logout-all':
        for (const [t, id] of this.tokens) if (id === user.id) this.tokens.delete(t);
        return this.json(204);
      case 'POST /auth/password/change': {
        if (user.password !== body.currentPassword) return this.error(403, 'invalid_credentials');
        user.password = body.newPassword;
        return this.json(200, { revokedSessions: 0 });
      }
      case 'GET /me':
        return this.json(200, { user: { id: user.id, email: user.email } });
      case 'DELETE /me': {
        const ok = user.password === null ? body?.confirm === 'DELETE' : body?.password === user.password;
        if (!ok) return this.error(403, 'invalid_credentials');
        this.users.delete(user.id);
        for (const [t, id] of this.tokens) if (id === user.id) this.tokens.delete(t);
        return this.json(204);
      }
      case 'POST /sync': {
        const v = validatePushPayload(body);
        if (!v.ok) return this.error(400, 'invalid_sync_payload');
        const out = processPush((c, id) => user.records.get(syncKey(c, id)), v.payload.changes, user.lastSeq, v.invalid);
        for (const w of out.writes) user.records.set(syncKey(w.collection, w.id), w);
        for (const c of out.conflicts) user.conflicts.set(c.key, c);
        user.lastSeq = out.lastSeq;
        const limit = Number(url.searchParams.get('limit')) || this.opts.pullLimit;
        return this.json(200, { results: out.results, ...changesSince(user.records.values(), v.payload.since, limit) });
      }
      case 'GET /sync/conflicts':
        return this.json(200, { conflicts: [...user.conflicts.values()] });
      case 'GET /me/export': {
        const records: Record<string, ServerRecord[]> = {};
        for (const r of user.records.values()) (records[r.collection] ??= []).push(r);
        return this.json(200, { exportedAt: 'now', format: 'json', account: { email: user.email }, records, conflicts: [] });
      }
    }
    return this.error(404, 'not_found');
  }) as typeof fetch;
}
