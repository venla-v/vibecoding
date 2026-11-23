/**
 * Registry of per-user data deleters (FR-35, TR-9). Every module that stores user data registers a
 * deleter here; DELETE /me runs all of them in one transaction, then deletes the user row.
 * Sync tables (T-006) must call `registry.register(...)` for their tables.
 */
import type { Db } from './db.js';

export type UserDataDeleter = (db: Db, userId: string) => void;

export class UserDataRegistry {
  private readonly deleters: { name: string; fn: UserDataDeleter }[] = [];

  register(name: string, fn: UserDataDeleter): void {
    this.deleters.push({ name, fn });
  }

  names(): string[] {
    return this.deleters.map((d) => d.name);
  }

  deleteAll(db: Db, userId: string): void {
    db.transaction(() => {
      for (const d of this.deleters) d.fn(db, userId);
    });
  }
}
