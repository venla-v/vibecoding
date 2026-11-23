/**
 * Platform sign-in (NFR-20): obtains an Apple / Google ID token that the backend verifies via
 * AuthApiClient.oauthSignIn(provider, idToken). Buttons are shown only when the provider is
 * configured for the current platform (see src/config.ts); otherwise sign-in falls back to
 * email + password. Google uses expo-auth-session's ID-token flow (a hook, see
 * GoogleSignInButton.tsx); Apple uses expo-apple-authentication (iOS only).
 *
 * Nonce (T-016, NFR-20): every attempt uses a fresh random raw nonce. Apple gets SHA-256(raw) as hex
 * (Apple copies it into the token's `nonce` claim); Google gets the raw nonce in the auth request (it
 * is copied unchanged). The raw nonce is sent to the backend with the ID token, which checks the claim
 * and accepts each nonce once, so a leaked ID token cannot be replayed.
 */
import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import type { OAuthProvider } from '@gym/core';
import { appConfig, type AppConfig } from '../config';

export type PlatformSignInResult =
  | { status: 'success'; idToken: string; /** raw nonce bound to the token */ nonce?: string }
  | { status: 'cancelled' }
  | { status: 'not_configured' }
  | { status: 'error'; message: string };

export interface NonceCrypto {
  randomBytes(n: number): Uint8Array;
  sha256Hex(input: string): Promise<string>;
}

const expoNonceCrypto: NonceCrypto = {
  randomBytes: (n) => Crypto.getRandomBytes(n),
  sha256Hex: (input) =>
    Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input, { encoding: Crypto.CryptoEncoding.HEX }),
};

/** A fresh random raw nonce (32 hex chars from a CSPRNG). */
export function newRawNonce(crypto: NonceCrypto = expoNonceCrypto): string {
  return Array.from(crypto.randomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Raw nonce (sent to our backend) + its SHA-256 hex (sent to Apple). */
export async function createAppleNonce(crypto: NonceCrypto = expoNonceCrypto): Promise<{ raw: string; hashed: string }> {
  const raw = newRawNonce(crypto);
  return { raw, hashed: (await crypto.sha256Hex(raw)).toLowerCase() };
}

/** Google client id for `os`, or null when Google sign-in is not configured there. */
export function googleClientIdFor(config: AppConfig, os: string): string | null {
  if (os === 'ios') return config.googleClientIds.ios;
  if (os === 'android') return config.googleClientIds.android;
  if (os === 'web') return config.googleClientIds.web;
  return null;
}

/** Providers whose buttons should be shown on `os` with `config`. */
export function availablePlatformProviders(config: AppConfig = appConfig, os: string = Platform.OS): OAuthProvider[] {
  const out: OAuthProvider[] = [];
  if (os === 'ios' && config.appleClientId) out.push('apple');
  if (googleClientIdFor(config, os)) out.push('google');
  return out;
}

/** Sign in with Apple; resolves with the identity token (never rejects). */
export async function signInWithApple(
  config: AppConfig = appConfig,
  crypto: NonceCrypto = expoNonceCrypto,
): Promise<PlatformSignInResult> {
  if (Platform.OS !== 'ios' || !config.appleClientId) return { status: 'not_configured' };
  try {
    if (!(await AppleAuthentication.isAvailableAsync())) return { status: 'not_configured' };
    const nonce = await createAppleNonce(crypto);
    const cred = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: nonce.hashed,
    });
    if (!cred.identityToken) return { status: 'error', message: 'No identity token received' };
    return { status: 'success', idToken: cred.identityToken, nonce: nonce.raw };
  } catch (err) {
    if ((err as { code?: string }).code === 'ERR_REQUEST_CANCELED') return { status: 'cancelled' };
    return { status: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

/** Minimal shape of expo-auth-session's AuthSessionResult that we need (kept structural for tests). */
export type GoogleAuthResultLike =
  | { type: 'success'; params: Record<string, string>; authentication?: { idToken?: string } | null }
  | { type: 'error'; error?: { message?: string } | null; params?: Record<string, string> }
  | { type: 'cancel' | 'dismiss' | 'opened' | 'locked' };

/** Extracts the Google ID token from an auth-session result; `nonce` is the raw nonce of that request. */
export function idTokenFromGoogleResult(result: GoogleAuthResultLike | null | undefined, nonce?: string): PlatformSignInResult {
  if (!result) return { status: 'cancelled' };
  if (result.type === 'success') {
    const idToken = result.params.id_token ?? result.authentication?.idToken;
    if (!idToken) return { status: 'error', message: 'No ID token received' };
    return nonce ? { status: 'success', idToken, nonce } : { status: 'success', idToken };
  }
  if (result.type === 'error') return { status: 'error', message: result.error?.message ?? 'Sign-in failed' };
  return { status: 'cancelled' };
}
