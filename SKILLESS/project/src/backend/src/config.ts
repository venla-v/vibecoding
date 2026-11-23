import { createHash } from 'node:crypto';

export type AppEnvironment = 'development' | 'test' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

export interface ScryptParams {
  N: number;
  r: number;
  p: number;
  keyLength: number;
}

export interface AppConfig {
  env: AppEnvironment;
  port: number;
  databasePath: string;
  /** Sliding inactivity timeout for sessions in ms (NFR-22). */
  sessionIdleTimeoutMs: number;
  /** Absolute maximum session lifetime in ms. */
  sessionMaxAgeMs: number;
  passwordResetTtlMs: number;
  /** 32-byte key for encrypting user data at rest (used by the sync module, NFR-18). */
  dataEncryptionKey: Buffer;
  /** Id of dataEncryptionKey; stored with every ciphertext so keys can be rotated (NFR-18). */
  dataEncryptionKeyId: string;
  /** Older keys (id -> 32-byte key) still accepted for decryption during a key rotation. */
  previousDataEncryptionKeys: Record<string, Buffer>;
  /** Value passed to express "trust proxy". */
  trustProxy: boolean | number | string;
  /** Require HTTPS (x-forwarded-proto / TLS) and send HSTS (NFR-17). */
  requireHttps: boolean;
  corsOrigins: string[] | '*';
  jsonBodyLimit: string;
  authRateLimit: { max: number; windowMs: number };
  appleClientIds: string[];
  googleClientIds: string[];
  resetUrlBase: string;
  logLevel: LogLevel;
  scrypt: ScryptParams;
}

export class ConfigError extends Error {}

const KEY_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

const PRODUCTION_SCRYPT: ScryptParams = { N: 2 ** 15, r: 8, p: 1, keyLength: 64 };
/** Cheaper params for tests only; hashes still encode their params so they stay verifiable. */
const TEST_SCRYPT: ScryptParams = { N: 2 ** 10, r: 8, p: 1, keyLength: 64 };

function int(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new ConfigError(`${name} must be a non-negative integer`);
  return n;
}

function list(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseTrustProxy(raw: string | undefined): boolean | number | string {
  if (raw === undefined || raw === '') return false;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const n = Number(raw);
  return Number.isInteger(n) ? n : raw;
}

/**
 * Builds the configuration from environment variables. Separate defaults exist for
 * development, test and production (TR-12); production refuses insecure defaults.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawEnv = env.NODE_ENV ?? 'development';
  if (rawEnv !== 'development' && rawEnv !== 'test' && rawEnv !== 'production') {
    throw new ConfigError(`NODE_ENV must be development, test or production (got "${rawEnv}")`);
  }
  const appEnv: AppEnvironment = rawEnv;
  const isProd = appEnv === 'production';
  const isTest = appEnv === 'test';

  let dataEncryptionKey: Buffer;
  if (env.DATA_ENCRYPTION_KEY) {
    dataEncryptionKey = Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64');
    if (dataEncryptionKey.length !== 32) throw new ConfigError('DATA_ENCRYPTION_KEY must be 32 bytes, base64-encoded');
  } else if (isProd) {
    throw new ConfigError('DATA_ENCRYPTION_KEY is required in production');
  } else {
    // Deterministic, NON-SECRET key for development and tests only.
    dataEncryptionKey = createHash('sha256').update(`workout-app-insecure-${appEnv}-key`).digest();
  }

  const dataEncryptionKeyId = env.DATA_ENCRYPTION_KEY_ID || 'k1';
  if (!KEY_ID_RE.test(dataEncryptionKeyId)) throw new ConfigError('DATA_ENCRYPTION_KEY_ID must match [A-Za-z0-9_-]{1,32}');
  const previousDataEncryptionKeys: Record<string, Buffer> = {};
  for (const entry of list(env.DATA_ENCRYPTION_PREVIOUS_KEYS)) {
    const i = entry.indexOf(':');
    const id = i > 0 ? entry.slice(0, i) : '';
    const key = Buffer.from(entry.slice(i + 1), 'base64');
    if (!KEY_ID_RE.test(id) || key.length !== 32 || id === dataEncryptionKeyId) {
      throw new ConfigError('DATA_ENCRYPTION_PREVIOUS_KEYS must be a comma-separated list of <keyId>:<base64 32-byte key>');
    }
    previousDataEncryptionKeys[id] = key;
  }

  const corsRaw = env.CORS_ORIGINS;
  let corsOrigins: string[] | '*';
  if (corsRaw === '*') {
    if (isProd) throw new ConfigError('CORS_ORIGINS="*" is not allowed in production');
    corsOrigins = '*';
  } else if (corsRaw === undefined || corsRaw === '') {
    corsOrigins = isProd ? [] : '*';
  } else {
    corsOrigins = list(corsRaw);
  }

  const logLevelRaw = env.LOG_LEVEL ?? (isTest ? 'silent' : 'info');
  if (!['debug', 'info', 'warn', 'error', 'silent'].includes(logLevelRaw)) {
    throw new ConfigError('LOG_LEVEL must be one of debug, info, warn, error, silent');
  }

  return {
    env: appEnv,
    port: int(env, 'PORT', 3000),
    databasePath: isTest ? ':memory:' : env.DATABASE_PATH || (isProd ? '' : './data/workout.dev.sqlite'),
    sessionIdleTimeoutMs: int(env, 'SESSION_IDLE_TIMEOUT_SECONDS', 30 * 24 * 3600) * 1000,
    sessionMaxAgeMs: int(env, 'SESSION_MAX_AGE_SECONDS', 180 * 24 * 3600) * 1000,
    passwordResetTtlMs: int(env, 'PASSWORD_RESET_TTL_SECONDS', 3600) * 1000,
    dataEncryptionKey,
    dataEncryptionKeyId,
    previousDataEncryptionKeys,
    trustProxy: parseTrustProxy(env.TRUST_PROXY ?? (isProd ? '1' : undefined)),
    requireHttps: isProd || env.REQUIRE_HTTPS === 'true',
    corsOrigins,
    jsonBodyLimit: env.JSON_BODY_LIMIT || '1mb',
    authRateLimit: {
      max: int(env, 'AUTH_RATE_LIMIT_MAX', 20),
      windowMs: int(env, 'AUTH_RATE_LIMIT_WINDOW_SECONDS', 900) * 1000,
    },
    appleClientIds: list(env.APPLE_CLIENT_IDS),
    googleClientIds: list(env.GOOGLE_CLIENT_IDS),
    resetUrlBase: env.APP_RESET_URL || 'workoutapp://reset-password',
    logLevel: logLevelRaw as LogLevel,
    scrypt: isTest ? TEST_SCRYPT : PRODUCTION_SCRYPT,
  };
}

/** Convenience for tests: test config with overrides. */
export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return { ...loadConfig({ NODE_ENV: 'test' }), ...overrides };
}
