import express, { type NextFunction, type Request, type Response } from 'express';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { exportWorkoutsCsv, mergeRecords, type BaseRecord, type WorkoutSession } from '@workout/core';
import type { Config } from './config';
import { COLLECTIONS, initSchema, type Collection } from './db';
import type { Mailer } from './mailer';

export interface AppDeps { db: DatabaseSync; mailer: Mailer; config: Config; now?: () => Date }

const DAY = 86400_000, ABSOLUTE_DAYS = 90, RESET_MS = 30 * 60_000, MAX_RECORDS = 5000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const bad = (message: string) => new HttpError(400, 'invalid-input', message);

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
const scryptAsync = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((res, rej) => scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))));
async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await scryptAsync(pw, salt)).toString('hex')}`;
}
async function verifyPassword(pw: string, stored: string | undefined): Promise<boolean> {
  const [s, h] = (stored ?? '00:00').split(':');
  const got = await scryptAsync(pw, Buffer.from(s, 'hex')); // runs even for unknown users to even out timing
  const want = Buffer.from(h, 'hex');
  return !!stored && want.length === got.length && timingSafeEqual(got, want);
}

const str = (v: unknown, what: string, max = 254): string => {
  if (typeof v !== 'string' || !v.length || v.length > max) throw bad(`${what} is required`);
  return v;
};
const password = (v: unknown, what = 'password') => {
  const p = str(v, what, 200);
  if (p.length < 8) throw bad(`${what} must be at least 8 characters`);
  return p;
};
const email = (v: unknown) => {
  const e = str(v, 'email').trim().toLowerCase();
  if (!EMAIL_RE.test(e)) throw bad('email is invalid');
  return e;
};
const isoDate = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;

const isStr = (v: unknown) => typeof v === 'string';
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const isSet = (x: any) => x && isStr(x.id) && isNum(x.reps) && isNum(x.weightKg) && typeof x.completed === 'boolean';
const isSessionEx = (x: any) => x && isStr(x.exerciseId) && isStr(x.exerciseName) && Array.isArray(x.sets) && x.sets.every(isSet);
/** Minimal shape check; tombstones (deleted: true) may omit content fields. */
function validContent(c: Collection, r: any): boolean {
  if (r.deleted !== undefined && typeof r.deleted !== 'boolean') return false;
  if (r.deleted) return true;
  switch (c) {
    case 'sessions': return Array.isArray(r.exercises) && r.exercises.every(isSessionEx);
    case 'templates': return isStr(r.name) && Array.isArray(r.exercises);
    case 'exercises': return isStr(r.name);
    case 'bodyweights': return isStr(r.date) && isNum(r.weightKg);
    case 'settings': return r.unit === 'kg' || r.unit === 'lb';
  }
}

type AuthedRequest = Request & { userId: number; tokenHash: string };

export function createApp({ db, mailer, config, now = () => new Date() }: AppDeps) {
  initSchema(db);
  const app = express();
  const iso = () => now().toISOString();
  const q = (sql: string) => db.prepare(sql);
  const tx = <T>(fn: () => T): T => {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const origin = req.headers.origin;
    const allowed = config.corsOrigins.includes('*') ? '*' : origin && config.corsOrigins.includes(origin) ? origin : undefined;
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', allowed);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    next();
  });
  if (config.nodeEnv !== 'test')
    app.use((req, res, next) => { // never logs bodies, queries or emails
      const t = Date.now();
      res.on('finish', () => console.log(JSON.stringify({ level: 'info', method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - t })));
      next();
    });
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '5mb' }));

  // shortcut: in-memory limiter, per process and unbounded keys; swap for a shared store if scaled out.
  const hits = new Map<string, { n: number; reset: number }>();
  const bump = (key: string, max: number, t: number) => {
    const h = hits.get(key);
    if (!h || h.reset <= t) { hits.set(key, { n: 1, reset: t + 60_000 }); return; }
    if (++h.n > max) throw new HttpError(429, 'rate-limited', 'Too many attempts, try again later');
  };
  // per IP (30/min) and per IP+email (10/min, email capped at 254 chars); expired entries swept when the map grows
  const limit = (req: Request, scope: string) => {
    const t = now().getTime();
    if (hits.size > 1000) for (const [k, h] of hits) if (h.reset <= t) hits.delete(k);
    bump(`${scope}|${req.ip}`, 30, t);
    bump(`${scope}|${req.ip}|${String(req.body?.email ?? '').slice(0, 254).toLowerCase()}`, 10, t);
  };

  const createSession = (userId: number) => {
    const token = newToken(), t = iso();
    q('INSERT INTO sessions (token_hash, user_id, created_at, last_used_at) VALUES (?,?,?,?)').run(sha256(token), userId, t, t);
    return token;
  };
  const authed = (req: Request, _res: Response, next: NextFunction) => {
    const m = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
    const unauthorized = new HttpError(401, 'unauthorized', 'Authentication required');
    if (!m) throw unauthorized;
    const hash = sha256(m[1]);
    const s = q('SELECT user_id, created_at, last_used_at FROM sessions WHERE token_hash = ?').get(hash) as { user_id: number; created_at: string; last_used_at: string } | undefined;
    const t = now().getTime();
    if (!s || Date.parse(s.created_at) + ABSOLUTE_DAYS * DAY <= t || Date.parse(s.last_used_at) + config.sessionIdleDays * DAY <= t) {
      if (s) q('DELETE FROM sessions WHERE token_hash = ?').run(hash);
      throw unauthorized;
    }
    q('UPDATE sessions SET last_used_at = ? WHERE token_hash = ?').run(iso(), hash);
    Object.assign(req, { userId: s.user_id, tokenHash: hash });
    next();
  };
  const userOf = (id: number) => q('SELECT id, email FROM users WHERE id = ?').get(id) as { id: number; email: string };
  const publicUser = (u: { id: number; email: string }) => ({ id: u.id, email: u.email });

  app.get('/api/health', (_req, res) => { res.json({ ok: true }); });

  app.post('/api/auth/register', async (req, res) => {
    limit(req, 'register');
    const e = email(req.body?.email), pw = password(req.body?.password);
    if (q('SELECT 1 FROM users WHERE email = ?').get(e)) throw new HttpError(409, 'email-taken', 'Email already registered');
    const ph = await hashPassword(pw);
    let id: number;
    try { id = Number(q('INSERT INTO users (email, password_hash, created_at) VALUES (?,?,?)').run(e, ph, iso()).lastInsertRowid); }
    catch (err) { // concurrent duplicate register loses the race on the UNIQUE index
      if (/UNIQUE/i.test(String((err as Error).message))) throw new HttpError(409, 'email-taken', 'Email already registered');
      throw err;
    }
    res.status(201).json({ token: createSession(id), user: { id, email: e } });
  });

  app.post('/api/auth/login', async (req, res) => {
    limit(req, 'login');
    const e = String(req.body?.email ?? '').trim().toLowerCase(), pw = req.body?.password;
    const u = q('SELECT id, email, password_hash FROM users WHERE email = ?').get(e) as { id: number; email: string; password_hash: string } | undefined;
    const ok = await verifyPassword(typeof pw === 'string' ? pw.slice(0, 200) : '', u?.password_hash);
    if (!u || !ok) throw new HttpError(401, 'invalid-credentials', 'Invalid email or password');
    res.json({ token: createSession(u.id), user: publicUser(u) });
  });

  app.post('/api/auth/logout', authed, (req, res) => {
    q('DELETE FROM sessions WHERE token_hash = ?').run((req as AuthedRequest).tokenHash);
    res.status(204).end();
  });
  app.get('/api/me', authed, (req, res) => { res.json({ user: publicUser(userOf((req as AuthedRequest).userId)) }); });

  app.post('/api/auth/password-reset/request', async (req, res) => {
    limit(req, 'reset');
    const e = email(req.body?.email);
    const u = q('SELECT id FROM users WHERE email = ?').get(e) as { id: number } | undefined;
    if (u) {
      const token = newToken();
      q('INSERT INTO reset_tokens (token_hash, user_id, expires_at) VALUES (?,?,?)').run(sha256(token), u.id, new Date(now().getTime() + RESET_MS).toISOString());
      // not awaited: response time must not reveal whether the account exists; no PII in the log
      Promise.resolve()
        .then(() => mailer.send({ to: e, subject: 'Reset your password', text: `Use this code to reset your password within 30 minutes.\nYour password reset token: ${token}\nIf you did not request this, ignore this message.` }))
        .catch((err: unknown) => console.error(JSON.stringify({ level: 'error', msg: 'mail-failed', kind: 'password-reset', error: (err as Error)?.name ?? 'Error' })));
    }
    res.status(202).json({ ok: true });
  });

  app.post('/api/auth/password-reset/confirm', async (req, res) => {
    const token = str(req.body?.token, 'token', 200), pw = password(req.body?.newPassword, 'newPassword');
    const hash = sha256(token);
    const row = q('SELECT user_id, expires_at FROM reset_tokens WHERE token_hash = ?').get(hash) as { user_id: number; expires_at: string } | undefined;
    if (row) q('DELETE FROM reset_tokens WHERE token_hash = ?').run(hash); // single use, even if expired
    if (!row || Date.parse(row.expires_at) <= now().getTime()) throw new HttpError(400, 'invalid-token', 'Invalid or expired token');
    const ph = await hashPassword(pw);
    tx(() => {
      q('UPDATE users SET password_hash = ? WHERE id = ?').run(ph, row.user_id);
      q('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
      q('DELETE FROM reset_tokens WHERE user_id = ?').run(row.user_id);
    });
    res.status(204).end();
  });

  app.post('/api/auth/change-password', authed, async (req, res) => {
    const { userId, tokenHash } = req as AuthedRequest;
    const cur = str(req.body?.currentPassword, 'currentPassword', 200), pw = password(req.body?.newPassword, 'newPassword');
    const u = q('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string };
    if (!(await verifyPassword(cur, u.password_hash))) throw new HttpError(401, 'invalid-credentials', 'Current password is wrong');
    const ph = await hashPassword(pw);
    tx(() => {
      q('UPDATE users SET password_hash = ? WHERE id = ?').run(ph, userId);
      q('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, tokenHash);
      q('DELETE FROM reset_tokens WHERE user_id = ?').run(userId);
    });
    res.status(204).end();
  });

  const loadAll = (userId: number, since?: number) => {
    const out: Record<string, BaseRecord[]> = {};
    const rows = (since
      ? q('SELECT collection, data FROM records WHERE user_id = ? AND seq > ? ORDER BY collection, id').all(userId, since)
      : q('SELECT collection, data FROM records WHERE user_id = ? ORDER BY collection, id').all(userId)) as { collection: string; data: string }[];
    for (const r of rows) (out[r.collection] ??= []).push(JSON.parse(r.data));
    return out;
  };

  app.post('/api/sync', authed, (req, res) => {
    const { userId } = req as AuthedRequest;
    const { since, changes } = req.body ?? {};
    if (since !== undefined && !(typeof since === 'string' && /^\d{1,15}$/.test(since))) throw bad('since must be the cursor from a previous sync');
    if (changes === null || typeof changes !== 'object' || Array.isArray(changes)) throw bad('changes must be an object');
    let total = 0;
    const latest = now().getTime() + DAY;
    for (const [c, list] of Object.entries<unknown>(changes)) {
      if (!(COLLECTIONS as readonly string[]).includes(c)) throw bad(`unknown collection ${c}`);
      if (!Array.isArray(list)) throw bad(`${c} must be an array`);
      total += list.length;
      for (const r of list)
        if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id || r.id.length > 200 || !isoDate(r.updatedAt)) throw bad(`invalid record in ${c}`);
        else if (Date.parse(r.updatedAt) > latest) throw bad(`updatedAt too far in the future in ${c}`);
        else if (!validContent(c as Collection, r)) throw bad(`invalid content in ${c}`);
    }
    if (total > MAX_RECORDS) throw bad(`at most ${MAX_RECORDS} records per request`);

    const t = iso();
    const conflicts: unknown[] = [];
    let cursor = 0;
    tx(() => {
      // per-user monotonic sequence: immune to clock steps and same-ms writes (unlike timestamps)
      const seq = (q('SELECT COALESCE(MAX(seq),0)+1 AS n FROM records WHERE user_id = ?').get(userId) as { n: number }).n;
      const get = q('SELECT data FROM records WHERE user_id = ? AND collection = ? AND id = ?');
      const put = q('INSERT OR REPLACE INTO records (user_id, collection, id, data, seq) VALUES (?,?,?,?,?)');
      const logConflict = q('INSERT INTO conflicts (user_id, collection, record_id, kept, discarded, created_at) VALUES (?,?,?,?,?,?)');
      for (const [c, list] of Object.entries<BaseRecord[]>(changes)) for (const r of list) {
        const row = get.get(userId, c, r.id) as { data: string } | undefined;
        if (!row) { put.run(userId, c, r.id, JSON.stringify(r), seq); continue; }
        const existing: BaseRecord = JSON.parse(row.data);
        const { merged, conflicts: cs } = mergeRecords([existing], [r]);
        for (const x of cs) {
          logConflict.run(userId, c, x.id, JSON.stringify(x.kept), JSON.stringify(x.discarded), t);
          conflicts.push({ collection: c, id: x.id, kept: x.kept, discarded: x.discarded });
        }
        if (JSON.stringify(merged[0]) !== row.data) put.run(userId, c, r.id, JSON.stringify(merged[0]), seq);
      }
      cursor = (q('SELECT COALESCE(MAX(seq),0) AS n FROM records WHERE user_id = ?').get(userId) as { n: number }).n;
    });
    // serverTime is informational only; clients must send `cursor` back as `since`.
    res.json({ serverTime: t, cursor: String(cursor), changes: loadAll(userId, since === undefined ? undefined : Number(since)), conflicts });
  });

  app.get('/api/export', authed, (req, res) => {
    const { userId } = req as AuthedRequest;
    const format = req.query.format ?? 'json';
    if (format !== 'json' && format !== 'csv') throw bad('format must be json or csv');
    const data = loadAll(userId);
    for (const c of Object.keys(data)) data[c] = data[c].filter((r) => !r.deleted);
    if (format === 'json') {
      const conflicts = (q('SELECT collection, record_id, kept, discarded, created_at FROM conflicts WHERE user_id = ? ORDER BY id').all(userId) as { collection: string; record_id: string; kept: string; discarded: string; created_at: string }[])
        .map((c) => ({ collection: c.collection, id: c.record_id, at: c.created_at, kept: JSON.parse(c.kept), discarded: JSON.parse(c.discarded) }));
      res.json({ user: publicUser(userOf(userId)), exportedAt: iso(), data, conflicts });
      return;
    }
    const unit = (data.settings as unknown as { unit?: string; updatedAt: string }[] | undefined)?.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0]?.unit === 'lb' ? 'lb' : 'kg';
    res.attachment('workouts.csv').send(exportWorkoutsCsv((data.sessions ?? []) as WorkoutSession[], unit));
  });

  app.delete('/api/account', authed, async (req, res) => {
    const { userId } = req as AuthedRequest;
    const u = q('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string };
    const pw = req.body?.password;
    if (typeof pw !== 'string' || !(await verifyPassword(pw.slice(0, 200), u.password_hash))) throw new HttpError(401, 'invalid-credentials', 'Password is wrong');
    tx(() => { // explicit deletes in addition to ON DELETE CASCADE
      for (const t of ['records', 'conflicts', 'sessions', 'reset_tokens']) q(`DELETE FROM ${t} WHERE user_id = ?`).run(userId);
      q('DELETE FROM users WHERE id = ?').run(userId);
    });
    res.status(204).end();
  });

  app.use((_req, _res, next) => next(new HttpError(404, 'not-found', 'Not found')));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const e = err as { status?: number; type?: string };
    if (err instanceof HttpError) { res.status(err.status).json({ error: { code: err.code, message: err.message } }); return; }
    if (e.status === 413) { res.status(413).json({ error: { code: 'payload-too-large', message: 'Request body too large' } }); return; }
    if (e.status && e.status < 500) { res.status(400).json({ error: { code: 'invalid-input', message: 'Malformed request' } }); return; }
    console.error(JSON.stringify({ level: 'error', stack: err instanceof Error ? err.stack : String(err) }));
    res.status(500).json({ error: { code: 'internal', message: 'Internal server error' } });
  });
  return app;
}
