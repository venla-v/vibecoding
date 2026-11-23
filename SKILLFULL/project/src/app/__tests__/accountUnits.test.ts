import { ApiError, NetworkError, fixedClock, setClock } from '@gym/core';
import { readConfig, DEV_API_BASE_URL } from '../src/config';
import { authErrorMessage, validateEmail, validateNewPassword } from '../src/account/authErrors';
import { createHash, randomBytes } from 'crypto';
import {
  availablePlatformProviders,
  createAppleNonce,
  googleClientIdFor,
  idTokenFromGoogleResult,
  newRawNonce,
  signInWithApple,
  type NonceCrypto,
} from '../src/account/platformSignIn';
import { SecureTokenStore } from '../src/account/SecureTokenStore';
import { MemoryStorage } from '../src/account/secureStorage';
import { buildBodyweightCsvFile, buildServerJsonFile, buildWorkoutsCsvFile } from '../src/export/exportData';
import { describeConflict } from '../src/sync/conflictFormat';
import { t } from '../src/i18n';
import { createTestDatabase } from './testDb';

describe('config', () => {
  it('defaults to the dev API URL and hides providers', () => {
    const c = readConfig({});
    expect(c.apiBaseUrl).toBe(DEV_API_BASE_URL);
    expect(c.appleClientId).toBeNull();
    expect(availablePlatformProviders(c, 'ios')).toEqual([]);
  });
  it('reads EXPO_PUBLIC_* values', () => {
    const c = readConfig({
      EXPO_PUBLIC_API_URL: 'https://api.example.eu/',
      EXPO_PUBLIC_APPLE_CLIENT_ID: 'com.example.gymlog',
      EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: 'android-id',
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: ' ',
    });
    expect(c.apiBaseUrl).toBe('https://api.example.eu');
    expect(availablePlatformProviders(c, 'ios')).toEqual(['apple']);
    expect(availablePlatformProviders(c, 'android')).toEqual(['google']);
    expect(availablePlatformProviders(c, 'web')).toEqual([]);
    expect(googleClientIdFor(c, 'android')).toBe('android-id');
  });
});

describe('platform sign-in helpers', () => {
  it('extracts the Google ID token', () => {
    expect(idTokenFromGoogleResult({ type: 'success', params: { id_token: 'tok' } })).toEqual({ status: 'success', idToken: 'tok' });
    expect(idTokenFromGoogleResult({ type: 'success', params: {}, authentication: { idToken: 'tok2' } })).toEqual({
      status: 'success',
      idToken: 'tok2',
    });
    expect(idTokenFromGoogleResult({ type: 'success', params: {} }).status).toBe('error');
    expect(idTokenFromGoogleResult({ type: 'cancel' })).toEqual({ status: 'cancelled' });
    expect(idTokenFromGoogleResult({ type: 'error', error: { message: 'x' } })).toEqual({ status: 'error', message: 'x' });
  });
  it('creates fresh nonces; Apple gets the SHA-256 hex of the raw nonce (T-016)', async () => {
    const nodeCrypto: NonceCrypto = {
      randomBytes: (n) => new Uint8Array(randomBytes(n)),
      sha256Hex: async (x) => createHash('sha256').update(x).digest('hex'),
    };
    const a = newRawNonce(nodeCrypto);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(newRawNonce(nodeCrypto)).not.toBe(a);
    const n = await createAppleNonce(nodeCrypto);
    expect(n.hashed).toBe(createHash('sha256').update(n.raw).digest('hex'));
    expect(idTokenFromGoogleResult({ type: 'success', params: { id_token: 'tok' } }, 'raw-n')).toEqual({
      status: 'success',
      idToken: 'tok',
      nonce: 'raw-n',
    });
  });
  it('Apple sign-in reports not_configured without a client id', async () => {
    expect(await signInWithApple(readConfig({}))).toEqual({ status: 'not_configured' });
  });
});

describe('auth error messages', () => {
  it('maps backend codes and network errors', () => {
    expect(authErrorMessage(new ApiError(401, 'invalid_credentials', 'x'))).toBe(t('account.error.invalidCredentials'));
    expect(authErrorMessage(new ApiError(409, 'email_taken', 'x'))).toBe(t('account.error.emailTaken'));
    expect(authErrorMessage(new ApiError(409, 'account_exists_sign_in_with_password', 'x'))).toBe(
      t('account.error.accountExistsPassword'),
    );
    expect(authErrorMessage(new ApiError(409, 'account_exists_sign_in_with_other_provider', 'x'))).toBe(
      t('account.error.accountExistsOtherProvider'),
    );
    expect(authErrorMessage(new ApiError(400, 'validation_error', 'password must be at least 8 characters'))).toBe(
      t('account.error.passwordTooShort'),
    );
    expect(authErrorMessage(new ApiError(400, 'validation_error', 'email is invalid'))).toBe(t('account.error.invalidEmail'));
    expect(authErrorMessage(new ApiError(429, 'rate_limited', 'x'))).toBe(t('account.error.rateLimited'));
    expect(authErrorMessage(new ApiError(503, 'http_503', 'x'))).toBe(t('account.error.server'));
    expect(authErrorMessage(new NetworkError('offline'))).toBe(t('account.error.network'));
    expect(authErrorMessage(new Error('boom'))).toBe(t('account.error.unknown'));
  });
  it('validates email and passwords', () => {
    expect(validateEmail('a@b.co')).toBeNull();
    expect(validateEmail('nope')).toBe(t('account.error.invalidEmail'));
    expect(validateNewPassword('1234567')).toBe(t('account.error.passwordTooShort'));
    expect(validateNewPassword('12345678', '12345679')).toBe(t('account.error.passwordMismatch'));
    expect(validateNewPassword('12345678', '12345678')).toBeNull();
  });
});

describe('SecureTokenStore', () => {
  it('round-trips tokens and ignores corrupt data', async () => {
    const storage = new MemoryStorage();
    const store = new SecureTokenStore(storage);
    expect(await store.load()).toBeNull();
    await store.save({ accessToken: 'a', refreshToken: 'r' });
    expect(await store.load()).toEqual({ accessToken: 'a', refreshToken: 'r' });
    await store.clear();
    expect(await store.load()).toBeNull();
    await storage.setItem('gym.auth.tokens', '{not json');
    expect(await store.load()).toBeNull();
  });
});

describe('CSV export files (FR-34)', () => {
  afterEach(() => setClock());
  it('builds workouts and bodyweight CSV in the user unit', () => {
    const db = createTestDatabase();
    const T0 = new Date(2026, 10, 2, 9, 0).getTime();
    const clock = fixedClock(T0);
    setClock(clock);
    const bench = db.exercises.list()[0]!;
    const s = db.workouts.startEmpty('Push day');
    const se = db.workouts.addExercise(s.id, bench.id);
    db.workouts.updateSet(se.sets[0]!.id, { reps: 5, weightKg: 100, completed: true });
    clock.advance(30 * 60000);
    db.workouts.finish(s.id);
    db.bodyweight.add('2026-11-01', 80);

    const w = buildWorkoutsCsvFile(db, 'lb', T0);
    expect(w.filename).toBe('gym-workouts-2026-11-02.csv');
    expect(w.mimeType).toBe('text/csv');
    const lines = w.content.trim().split(/\r?\n/);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines[1]).toContain('Push day');
    expect(lines[1]).toContain(bench.name);
    expect(lines[1]).toContain('lb');

    const b = buildBodyweightCsvFile(db, 'kg', T0);
    expect(b.content.trim().split(/\r?\n/)).toEqual(['date,weight,unit', '2026-11-01,80,kg']);
    expect(JSON.parse(buildServerJsonFile({ a: 1 }, T0).content)).toEqual({ a: 1 });
  });
});

describe('conflict description', () => {
  it('describes a remote win on a set with weights in the user unit', () => {
    const db = createTestDatabase();
    const bench = db.exercises.list()[0]!;
    const s = db.workouts.startEmpty('W');
    const se = db.workouts.addExercise(s.id, bench.id);
    const set = db.workouts.updateSet(se.sets[0]!.id, { reps: 5, weightKg: 100 });
    const c = db.syncState.recordConflict({
      tableName: 'sets',
      recordId: set.id,
      source: 'pull',
      winner: 'remote',
      losingRow: { ...set, weightKg: 90, reps: 5, completed: true, updatedAt: set.updatedAt - 10 },
      winningUpdatedAt: set.updatedAt,
    });
    const d = describeConflict(db, c, 'kg');
    expect(d.title).toBe(t('conflicts.table.sets'));
    expect(d.kept).toContain(t('conflicts.source.otherDevice'));
    expect(d.replaced).toContain(t('conflicts.source.thisDevice'));
    expect(d.changes).toEqual(
      expect.arrayContaining([
        { field: t('conflicts.field.weightKg'), kept: '100 kg', replaced: '90 kg' },
        { field: t('conflicts.field.completed'), kept: t('conflicts.value.no'), replaced: t('conflicts.value.yes') },
      ]),
    );
    expect(d.changes.find((x) => x.field === t('conflicts.field.reps'))).toBeUndefined();
  });
});
