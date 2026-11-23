import { generateKeyPair, SignJWT, type JWTVerifyGetKey } from 'jose';
import request from 'supertest';
import { createApp, type App } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { openDatabase, type Db } from '../src/db.js';
import { MemoryMailer } from '../src/mailer.js';
import { createSilentLogger } from '../src/logger.js';
import { createJwksOAuthVerifier } from '../src/auth/oauth.js';

export class FakeClock {
  constructor(public t = Date.UTC(2026, 0, 1)) {}
  now = (): number => this.t;
  advance(ms: number): void {
    this.t += ms;
  }
}

export const APPLE_AUD = 'com.example.gym';
export const GOOGLE_AUD = 'google-client-id.apps.googleusercontent.com';

export interface TestContext {
  app: App;
  db: Db;
  mailer: MemoryMailer;
  clock: FakeClock;
  config: AppConfig;
  signIdToken: (
    provider: 'apple' | 'google',
    claims: Record<string, unknown>,
    opts?: { aud?: string; iss?: string; expSecondsFromNow?: number },
  ) => Promise<string>;
}

export async function makeTestContext(overrides: Partial<AppConfig> = {}, opts: { db?: Db } = {}): Promise<TestContext> {
  const config: AppConfig = {
    ...loadConfig({ APP_ENV: 'test' }),
    ...overrides,
  };
  const db = opts.db ?? openDatabase(':memory:');
  const mailer = new MemoryMailer();
  const clock = new FakeClock();
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const getKey: JWTVerifyGetKey = async () => publicKey;
  const oauthVerifier = createJwksOAuthVerifier(
    {
      apple: { getKey, issuers: ['https://appleid.apple.com'], audiences: [APPLE_AUD] },
      google: {
        getKey,
        issuers: ['https://accounts.google.com', 'accounts.google.com'],
        audiences: [GOOGLE_AUD],
      },
    },
    clock,
  );
  const app = createApp({ config, db, mailer, clock, oauthVerifier, logger: createSilentLogger() });
  const signIdToken: TestContext['signIdToken'] = async (provider, claims, opts = {}) => {
    const iss = opts.iss ?? (provider === 'apple' ? 'https://appleid.apple.com' : 'https://accounts.google.com');
    const aud = opts.aud ?? (provider === 'apple' ? APPLE_AUD : GOOGLE_AUD);
    const nowSec = Math.floor(clock.now() / 1000);
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(iss)
      .setAudience(aud)
      .setIssuedAt(nowSec)
      .setExpirationTime(nowSec + (opts.expSecondsFromNow ?? 600))
      .sign(privateKey);
  };
  return { app, db, mailer, clock, config, signIdToken };
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string | null };
}

export async function register(app: App, email: string, password = 'correct horse'): Promise<Tokens> {
  const res = await request(app).post('/auth/register').send({ email, password });
  if (res.status !== 201) throw new Error(`register failed ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as Tokens;
}

export async function login(app: App, email: string, password = 'correct horse') {
  return request(app).post('/auth/login').send({ email, password });
}
