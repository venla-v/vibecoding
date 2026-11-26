export interface Config { nodeEnv: 'development' | 'test' | 'production'; port: number; dbPath: string; corsOrigins: string[]; sessionIdleDays: number }

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const nodeEnv = (['development', 'test', 'production'] as const).find((e) => e === env.NODE_ENV) ?? 'development';
  const corsOrigins = (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (nodeEnv === 'production' && !corsOrigins.length) throw new Error('CORS_ORIGINS must be set in production');
  return {
    nodeEnv,
    port: Number(env.PORT) || 8787,
    dbPath: env.DB_PATH ?? (nodeEnv === 'test' ? ':memory:' : './data/dev.db'),
    corsOrigins: corsOrigins.length ? corsOrigins : ['*'], // '*' only reachable outside production
    sessionIdleDays: Number(env.SESSION_IDLE_DAYS) || 30,
  };
}
