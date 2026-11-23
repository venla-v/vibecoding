import { randomUUID } from 'node:crypto';
import type { Database } from './db/database.js';
import { badRequest } from './lib/errors.js';

export interface UserRow {
  id: string;
  email: string | null;
  password_hash: string | null;
  created_at: number;
  updated_at: number;
  settings: string;
}

export interface UserSettings {
  weightUnit?: 'kg' | 'lb';
  defaultRestSeconds?: number;
  theme?: 'system' | 'light' | 'dark';
  analyticsConsent?: boolean;
  crashReportingConsent?: boolean;
}

export const DEFAULT_SETTINGS: Required<Pick<UserSettings, 'weightUnit'>> = { weightUnit: 'kg' };

export interface PublicUser {
  id: string;
  email: string | null;
  hasPassword: boolean;
  providers: string[];
  createdAt: string;
  settings: UserSettings;
}

export class UserRepository {
  constructor(
    private readonly db: Database,
    private readonly now: () => number,
  ) {}

  findById(id: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  }

  findByEmail(email: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as UserRow | undefined;
  }

  create(email: string | null, passwordHash: string | null): UserRow {
    const now = this.now();
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO users (id, email, password_hash, created_at, updated_at, settings) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, email?.toLowerCase() ?? null, passwordHash, now, now, JSON.stringify(DEFAULT_SETTINGS));
    return this.findById(id)!;
  }

  setPassword(id: string, passwordHash: string): void {
    this.db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, this.now(), id);
  }

  setEmailIfMissing(id: string, email: string): void {
    this.db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ? AND email IS NULL').run(email, this.now(), id);
  }

  updateSettings(id: string, patch: UserSettings): UserSettings {
    const row = this.findById(id);
    if (!row) throw new Error('user not found');
    const merged = { ...parseSettings(row.settings), ...patch };
    this.db.prepare('UPDATE users SET settings = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(merged), this.now(), id);
    return merged;
  }

  providers(id: string): string[] {
    return (this.db.prepare('SELECT provider FROM auth_identities WHERE user_id = ? ORDER BY provider').all(id) as {
      provider: string;
    }[]).map((r) => r.provider);
  }

  /** Deletes the user; all user-owned rows go via ON DELETE CASCADE (FR-35, TR-9). */
  delete(id: string): void {
    this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
  }

  toPublic(row: UserRow): PublicUser {
    return {
      id: row.id,
      email: row.email,
      hasPassword: row.password_hash !== null,
      providers: this.providers(row.id),
      createdAt: new Date(row.created_at).toISOString(),
      settings: parseSettings(row.settings),
    };
  }
}

function parseSettings(raw: string): UserSettings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as UserSettings) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Validates a settings patch; unknown keys are rejected so arbitrary data cannot be stored. */
export function validateSettingsPatch(body: unknown): UserSettings {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw badRequest('settings object required');
  const out: UserSettings = {};
  for (const [key, value] of Object.entries(body)) {
    switch (key) {
      case 'weightUnit':
        if (value !== 'kg' && value !== 'lb') throw badRequest('weightUnit must be "kg" or "lb"');
        out.weightUnit = value;
        break;
      case 'defaultRestSeconds':
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 3600) {
          throw badRequest('defaultRestSeconds must be an integer between 0 and 3600');
        }
        out.defaultRestSeconds = value;
        break;
      case 'theme':
        if (value !== 'system' && value !== 'light' && value !== 'dark') throw badRequest('theme must be system, light or dark');
        out.theme = value;
        break;
      case 'analyticsConsent':
      case 'crashReportingConsent':
        if (typeof value !== 'boolean') throw badRequest(`${key} must be a boolean`);
        out[key] = value;
        break;
      default:
        throw badRequest(`unknown setting "${key}"`);
    }
  }
  return out;
}
