/**
 * Configuration from environment variables with dev/test/production profiles (APP_ENV).
 * Production refuses to start without a strong JWT secret and TLS (direct or via a trusted proxy).
 */
import { createHash, randomBytes } from 'node:crypto';

export type AppEnv = 'development' | 'test' | 'production';

export interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

export interface AppConfig {
  env: AppEnv;
  host: string;
  port: number;
  dbPath: string;
  jwtSecret: string;
  jwtIssuer: string;
  accessTokenTtlSec: number;
  sessionInactivityMs: number;
  resetTokenTtlMs: number;
  /** Max age of a session's last real sign-in for sensitive actions without a password (DELETE /me for OAuth-only users). */
  recentAuthMs: number;
  scrypt: ScryptParams;
  oauth: {
    appleClientIds: string[];
    googleClientIds: string[];
    /** NFR-20: require a sign-in nonce bound to the ID token (OAUTH_REQUIRE_NONCE; default true in production). */
    requireNonce: boolean;
  };
  tls: { certFile?: string; keyFile?: string };
  trustProxyTls: boolean;
  rateLimit: { windowMs: number; max: number };
  bodyLimit: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error' | 'silent';
  /** NFR-18: AES-256-GCM keys for synced user data at rest. */
  dataEncryption: DataEncryptionConfig;
}

export interface DataEncryptionConfig {
  /** Version used for new writes. */
  currentVersion: number;
  /** All known keys by version (current + old ones still needed to decrypt). */
  keys: Map<number, Buffer>;
  /** True when no DATA_ENCRYPTION_KEY was given and an insecure built-in dev/test key is used. */
  isDevDefault: boolean;
}

function parseKey(b64: string, name: string): Buffer {
  const key = Buffer.from(b64.trim(), 'base64');
  if (key.length !== 32) throw new Error(`${name} must be 32 bytes, base64-encoded (e.g. openssl rand -base64 32)`);
  return key;
}

/**
 * DATA_ENCRYPTION_KEY (base64, 32 bytes), DATA_ENCRYPTION_KEY_VERSION (default 1) and
 * DATA_ENCRYPTION_OLD_KEYS ("<version>:<base64>,...") for decrypting rows written with rotated-out keys.
 */
export function loadDataEncryption(env: Env, isProd: boolean): DataEncryptionConfig {
  const keys = new Map<number, Buffer>();
  const raw = env.DATA_ENCRYPTION_KEY ?? '';
  const currentVersion = int(env, 'DATA_ENCRYPTION_KEY_VERSION', 1);
  if (!Number.isInteger(currentVersion) || currentVersion < 1) throw new Error('DATA_ENCRYPTION_KEY_VERSION must be >= 1');
  for (const entry of list(env.DATA_ENCRYPTION_OLD_KEYS)) {
    const i = entry.indexOf(':');
    const v = Number(entry.slice(0, i));
    if (i < 1 || !Number.isInteger(v) || v < 1) throw new Error('DATA_ENCRYPTION_OLD_KEYS entries must look like <version>:<base64 key>');
    keys.set(v, parseKey(entry.slice(i + 1), `DATA_ENCRYPTION_OLD_KEYS version ${v}`));
  }
  if (raw) {
    keys.set(currentVersion, parseKey(raw, 'DATA_ENCRYPTION_KEY'));
    return { currentVersion, keys, isDevDefault: false };
  }
  if (isProd) throw new Error('DATA_ENCRYPTION_KEY must be set in production (32 bytes, base64)');
  // Fixed, publicly known key for development/test so a dev database stays readable across restarts.
  keys.set(currentVersion, createHash('sha256').update('gym-backend insecure development data key').digest());
  return { currentVersion, keys, isDevDefault: true };
}

type Env = Record<string, string | undefined>;

function int(env: Env, key: string, def: number): number {
  const v = env[key];
  if (v === undefined || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid number in ${key}`);
  return n;
}

function list(v: string | undefined): string[] {
  return (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function loadConfig(env: Env = process.env): AppConfig {
  const rawEnv = env.APP_ENV ?? (env.NODE_ENV === 'production' ? 'production' : 'development');
  if (!['development', 'test', 'production'].includes(rawEnv)) throw new Error(`Invalid APP_ENV: ${rawEnv}`);
  const appEnv = rawEnv as AppEnv;
  const isProd = appEnv === 'production';
  const isTest = appEnv === 'test';

  let jwtSecret = env.JWT_SECRET ?? '';
  if (isProd) {
    if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be set (at least 32 characters) in production');
  } else if (!jwtSecret) {
    // Ephemeral secret for dev/test: tokens do not survive a restart, which is fine outside production.
    jwtSecret = randomBytes(32).toString('base64url');
  }

  const tls = { certFile: env.TLS_CERT_FILE || undefined, keyFile: env.TLS_KEY_FILE || undefined };
  if (Boolean(tls.certFile) !== Boolean(tls.keyFile)) throw new Error('TLS_CERT_FILE and TLS_KEY_FILE must be set together');
  const trustProxyTls = env.TRUST_PROXY_TLS === 'true';
  if (isProd && !tls.certFile && !trustProxyTls) {
    throw new Error('Production requires TLS: set TLS_CERT_FILE/TLS_KEY_FILE or TRUST_PROXY_TLS=true behind a TLS proxy');
  }

  return {
    env: appEnv,
    host: env.HOST ?? (isProd ? '0.0.0.0' : '127.0.0.1'),
    port: int(env, 'PORT', 3000),
    dbPath: env.DB_PATH ?? (isTest ? ':memory:' : './data/gym.sqlite'),
    jwtSecret,
    jwtIssuer: env.JWT_ISSUER ?? 'gym-backend',
    accessTokenTtlSec: int(env, 'ACCESS_TOKEN_TTL_SEC', 15 * 60),
    sessionInactivityMs: int(env, 'SESSION_INACTIVITY_DAYS', 30) * 24 * 3600 * 1000,
    resetTokenTtlMs: int(env, 'RESET_TOKEN_TTL_MIN', 60) * 60 * 1000,
    recentAuthMs: int(env, 'RECENT_AUTH_MIN', 5) * 60 * 1000,
    // OWASP-recommended scrypt cost in dev/prod; cheap in tests for speed (params are stored with each hash).
    scrypt: isTest ? { N: 1024, r: 8, p: 1 } : { N: 1 << 15, r: 8, p: 1 },
    oauth: {
      appleClientIds: list(env.APPLE_CLIENT_IDS),
      googleClientIds: list(env.GOOGLE_CLIENT_IDS),
      requireNonce: env.OAUTH_REQUIRE_NONCE === undefined || env.OAUTH_REQUIRE_NONCE === '' ? isProd : env.OAUTH_REQUIRE_NONCE === 'true',
    },
    tls,
    trustProxyTls,
    rateLimit: {
      windowMs: int(env, 'AUTH_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
      max: int(env, 'AUTH_RATE_LIMIT_MAX', isTest ? 10_000 : 50),
    },
    bodyLimit: env.BODY_LIMIT ?? '1mb',
    logLevel: (env.LOG_LEVEL as AppConfig['logLevel']) ?? (isTest ? 'silent' : 'info'),
    dataEncryption: loadDataEncryption(env, isProd),
  };
}
