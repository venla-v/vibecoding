import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { hashPassword, verifyPassword } from '../crypto.ts';
import {
  consumeResetToken, createResetToken, createSession, findUserByEmail, findUserById, isEmail, normEmail,
  rateLimiter, revokeSessions,
} from './service.ts';

const password = { type: 'string', minLength: 8, maxLength: 1024 } as const;
const email = { type: 'string', maxLength: 254 } as const;
const credentials = {
  body: { type: 'object', required: ['email', 'password'], properties: { email, password } },
} as const;

const RATE_MAX = 10;
const RATE_WINDOW_MS = 15 * 60 * 1000;

export function authRoutes(app: FastifyInstance): void {
  const { db } = app;
  const loginLimit = rateLimiter(RATE_MAX, RATE_WINDOW_MS, app.now);
  const resetLimit = rateLimiter(RATE_MAX, RATE_WINDOW_MS, app.now);
  // Verifying against a dummy hash for unknown emails keeps login timing the same (no account enumeration).
  const dummyHash = hashPassword(randomUUID());

  app.post('/auth/register', { schema: credentials }, async (req, reply) => {
    const body = req.body as { email: string; password: string };
    const addr = normEmail(body.email);
    if (!isEmail(addr)) return reply.code(400).send({ error: 'invalid email' });
    if (findUserByEmail(db, addr)) return reply.code(409).send({ error: 'email already registered' });
    const hash = await hashPassword(body.password);
    const id = randomUUID();
    try {
      db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)')
        .run(id, addr, hash, new Date(app.now()).toISOString());
    } catch {
      return reply.code(409).send({ error: 'email already registered' }); // lost a race on the UNIQUE email
    }
    return reply.code(201).send({ token: createSession(db, id, app.now()), user: { id, email: addr } });
  });

  app.post('/auth/login', { schema: credentials }, async (req, reply) => {
    const body = req.body as { email: string; password: string };
    const addr = normEmail(body.email);
    if (!loginLimit(`${req.ip}|${addr}`)) return reply.code(429).send({ error: 'too many attempts' });
    const user = findUserByEmail(db, addr);
    const ok = await verifyPassword(body.password, user?.password_hash ?? await dummyHash);
    if (!user || !ok) return reply.code(401).send({ error: 'invalid email or password' });
    return { token: createSession(db, user.id, app.now()), user: { id: user.id, email: user.email } };
  });

  app.post('/auth/logout', { onRequest: app.requireAuth }, async (req, reply) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionHash);
    return reply.code(204).send();
  });

  app.post('/auth/password-reset/request', {
    schema: { body: { type: 'object', required: ['email'], properties: { email } } },
  }, async (req, reply) => {
    const addr = normEmail((req.body as { email: string }).email);
    if (resetLimit(`${req.ip}|${addr}`)) {
      const user = findUserByEmail(db, addr);
      if (user) {
        const token = createResetToken(db, user.id, app.now());
        await app.mailer.send(user.email, 'Reset your password',
          `Use this code to reset your password within 1 hour:\n\n${token}\n\nIf you did not ask for this, ignore this email.`);
      }
    }
    return reply.code(202).send({ ok: true }); // same answer whether or not the account exists
  });

  app.post('/auth/password-reset/confirm', {
    schema: {
      body: { type: 'object', required: ['token', 'newPassword'], properties: { token: { type: 'string', maxLength: 200 }, newPassword: password } },
    },
  }, async (req, reply) => {
    const body = req.body as { token: string; newPassword: string };
    const userId = consumeResetToken(db, body.token, app.now());
    if (!userId) return reply.code(400).send({ error: 'invalid or expired token' });
    const hash = await hashPassword(body.newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
    db.prepare('DELETE FROM reset_tokens WHERE user_id = ?').run(userId);
    revokeSessions(db, userId);
    return reply.code(204).send();
  });

  app.post('/auth/change-password', {
    onRequest: app.requireAuth,
    schema: {
      body: { type: 'object', required: ['currentPassword', 'newPassword'], properties: { currentPassword: { type: 'string', maxLength: 1024 }, newPassword: password } },
    },
  }, async (req, reply) => {
    const body = req.body as { currentPassword: string; newPassword: string };
    const user = findUserById(db, req.userId)!;
    if (!(await verifyPassword(body.currentPassword, user.password_hash))) {
      return reply.code(403).send({ error: 'current password is wrong' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(body.newPassword), user.id);
    revokeSessions(db, user.id, req.sessionHash);
    return reply.code(204).send();
  });
}
