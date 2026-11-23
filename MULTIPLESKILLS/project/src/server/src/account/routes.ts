import type { FastifyInstance } from 'fastify';
import { findUserById } from '../auth/service.ts';
import { verifyPassword } from '../crypto.ts';
import { rowToRecord } from '../sync/routes.ts';

export function accountRoutes(app: FastifyInstance): void {
  const { db, dataKey: key } = app;

  app.get('/account', { onRequest: app.requireAuth }, async (req) => {
    const u = findUserById(db, req.userId)!;
    return { id: u.id, email: u.email, createdAt: u.created_at };
  });

  // GDPR access/portability (NFR-24): everything stored about the user, decrypted.
  app.get('/account/export', { onRequest: app.requireAuth }, async (req) => {
    const uid = req.userId;
    const u = findUserById(db, uid)!;
    type Row = Parameters<typeof rowToRecord>[2];
    const records = (db.prepare('SELECT * FROM records WHERE user_id = ? ORDER BY tbl, id').all(uid) as unknown as Row[])
      .map((r) => rowToRecord(key, uid, r));
    const conflicts = (db.prepare('SELECT * FROM conflicts WHERE user_id = ? ORDER BY id').all(uid) as unknown as (Row & { kept: string; created_at: string })[])
      .map((r) => ({ ...rowToRecord(key, uid, r), kept: r.kept, savedAt: r.created_at }));
    return { user: { id: u.id, email: u.email, createdAt: u.created_at }, records, conflicts };
  });

  // FR-35 / TR-9: sessions, reset tokens, records and conflicts go with the user via ON DELETE CASCADE.
  app.delete('/account', {
    onRequest: app.requireAuth,
    schema: { body: { type: 'object', required: ['password'], properties: { password: { type: 'string', maxLength: 1024 } } } },
  }, async (req, reply) => {
    const u = findUserById(db, req.userId)!;
    if (!(await verifyPassword((req.body as { password: string }).password, u.password_hash))) {
      return reply.code(403).send({ error: 'password is wrong' });
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
    return reply.code(204).send();
  });
}
