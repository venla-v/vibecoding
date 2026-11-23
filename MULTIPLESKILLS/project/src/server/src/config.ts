export type Env = 'development' | 'test' | 'production';

export interface Config {
  env: Env;
  port: number;
  dbPath: string;
  /** Key material for encrypting user data at rest (NFR-18). */
  dataKey: string;
  /** Origin of the web app allowed by CORS. */
  appOrigin: string;
  /** Optional PEM file paths; when both are set the server speaks HTTPS directly (NFR-17). */
  tlsCert?: string;
  tlsKey?: string;
}

const DEV_KEY = 'dev-only-insecure-key-change-me';

/** Read config from env with separate dev/test/prod defaults (TR-12). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mode: Env =
    env.NODE_ENV === 'production' ? 'production' : env.NODE_ENV === 'test' ? 'test' : 'development';
  const dataKey = env.DATA_KEY ?? (mode === 'production' ? '' : DEV_KEY);
  if (!dataKey) throw new Error('DATA_KEY must be set in production');
  return {
    env: mode,
    port: Number(env.PORT ?? 3000),
    dbPath: env.DB_PATH ?? (mode === 'test' ? ':memory:' : mode === 'production' ? './data/workout.db' : './dev.db'),
    dataKey,
    appOrigin: env.APP_ORIGIN ?? 'http://localhost:5173',
    tlsCert: env.TLS_CERT,
    tlsKey: env.TLS_KEY,
  };
}
