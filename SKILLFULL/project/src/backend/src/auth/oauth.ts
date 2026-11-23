/**
 * Platform sign-in (NFR-20): verifies Apple / Google ID tokens with jose against the provider JWKS,
 * checking signature, issuer, audience (our client IDs) and expiry. The key source is injectable so
 * tests can use a locally generated key pair.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { createHash } from 'node:crypto';
import type { Clock } from '../clock.js';

export type OAuthProvider = 'apple' | 'google';
export const OAUTH_PROVIDERS: readonly OAuthProvider[] = ['apple', 'google'];

export interface VerifiedIdentity {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  /** The token's `nonce` claim, if any (Apple: SHA-256 hex of the raw nonce; Google: the raw nonce). */
  nonce: string | null;
  /** Token expiry (ms since epoch). */
  expiresAt: number;
}

export interface OAuthVerifier {
  /** Resolves the identity or throws if the token is not valid for this provider. */
  verify(provider: OAuthProvider, idToken: string): Promise<VerifiedIdentity>;
}

export interface ProviderSettings {
  getKey: JWTVerifyGetKey;
  issuers: string[];
  audiences: string[];
}

export function createJwksOAuthVerifier(
  providers: Partial<Record<OAuthProvider, ProviderSettings>>,
  clock: Clock,
): OAuthVerifier {
  return {
    async verify(provider, idToken) {
      const p = providers[provider];
      if (!p || p.audiences.length === 0) throw new Error(`provider ${provider} not configured`);
      const { payload } = await jwtVerify(idToken, p.getKey, {
        issuer: p.issuers,
        audience: p.audiences,
        algorithms: ['RS256', 'ES256'],
        currentDate: new Date(clock.now()),
      });
      if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('missing sub');
      const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : null;
      // Apple sends email_verified as the string "true"; Google as a boolean.
      const ev = payload.email_verified;
      const nonce = typeof payload.nonce === 'string' && payload.nonce ? payload.nonce : null;
      const expiresAt = typeof payload.exp === 'number' ? payload.exp * 1000 : clock.now();
      return { subject: payload.sub, email, emailVerified: ev === true || ev === 'true', nonce, expiresAt };
    },
  };
}

/** Production verifier using the providers' public JWKS endpoints (keys are cached by jose). */
export function createDefaultOAuthVerifier(
  clientIds: { apple: string[]; google: string[] },
  clock: Clock,
): OAuthVerifier {
  return createJwksOAuthVerifier(
    {
      apple: {
        getKey: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
        issuers: ['https://appleid.apple.com'],
        audiences: clientIds.apple,
      },
      google: {
        getKey: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
        issuers: ['https://accounts.google.com', 'accounts.google.com'],
        audiences: clientIds.google,
      },
    },
    clock,
  );
}

/**
 * Nonce conventions (NFR-20). The app generates a random raw nonce per sign-in and sends it to us with
 * the ID token. Apple (Sign in with Apple / ASAuthorizationAppleIDRequest): the app passes
 * SHA-256(raw) as hex to Apple, which copies it unchanged into the token's `nonce` claim.
 * Google (OpenID Connect implicit id_token flow): the app passes the raw nonce in the auth request and
 * Google copies it into the `nonce` claim. Returns the value the token's claim must equal.
 */
export function expectedNonceClaim(provider: OAuthProvider, rawNonce: string): string {
  return provider === 'apple' ? createHash('sha256').update(rawNonce, 'utf8').digest('hex') : rawNonce;
}
