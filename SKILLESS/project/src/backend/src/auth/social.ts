import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export type SocialProvider = 'apple' | 'google';

export interface VerifiedSocialIdentity {
  provider: SocialProvider;
  subject: string;
  email?: string;
  emailVerified: boolean;
}

export class SocialTokenError extends Error {}

/** Verifies a platform ID token (Sign in with Apple / Google Sign-In) (NFR-20). */
export interface SocialTokenVerifier {
  verify(provider: SocialProvider, idToken: string): Promise<VerifiedSocialIdentity>;
}

interface ProviderConfig {
  issuers: string[];
  jwksUrl: string;
  audiences: string[];
}

const PROVIDERS: Record<SocialProvider, Omit<ProviderConfig, 'audiences'>> = {
  apple: { issuers: ['https://appleid.apple.com'], jwksUrl: 'https://appleid.apple.com/auth/keys' },
  google: {
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
  },
};

/**
 * Production verifier: checks the JWT signature against the provider's published JWKS
 * (cached by jose), plus issuer, audience (our client ids) and expiry.
 */
export class JwksSocialTokenVerifier implements SocialTokenVerifier {
  private readonly keySets = new Map<SocialProvider, JWTVerifyGetKey>();

  constructor(
    private readonly audiences: Record<SocialProvider, string[]>,
    /** Injectable for tests (e.g. a local JWKS). */
    keySetFactory: (provider: SocialProvider, jwksUrl: string) => JWTVerifyGetKey = (_p, url) => createRemoteJWKSet(new URL(url)),
  ) {
    for (const p of Object.keys(PROVIDERS) as SocialProvider[]) {
      this.keySets.set(p, keySetFactory(p, PROVIDERS[p].jwksUrl));
    }
  }

  async verify(provider: SocialProvider, idToken: string): Promise<VerifiedSocialIdentity> {
    const audience = this.audiences[provider];
    if (!audience || audience.length === 0) throw new SocialTokenError(`${provider} sign-in is not configured`);
    const keySet = this.keySets.get(provider);
    if (!keySet) throw new SocialTokenError('unknown provider');
    try {
      const { payload } = await jwtVerify(idToken, keySet, {
        issuer: PROVIDERS[provider].issuers,
        audience,
        algorithms: ['RS256', 'ES256'],
      });
      if (typeof payload.sub !== 'string' || !payload.sub) throw new SocialTokenError('token has no subject');
      const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : undefined;
      // Apple sends email_verified as "true"/"false" strings in some cases.
      const ev = payload.email_verified;
      return { provider, subject: payload.sub, email, emailVerified: ev === true || ev === 'true' };
    } catch (err) {
      if (err instanceof SocialTokenError) throw err;
      throw new SocialTokenError('invalid id token');
    }
  }
}

/**
 * Fake verifier for tests and local development. Accepts tokens of the form
 * "fake:<subject>[:<email>]"; the email is treated as verified.
 */
export class FakeSocialTokenVerifier implements SocialTokenVerifier {
  async verify(provider: SocialProvider, idToken: string): Promise<VerifiedSocialIdentity> {
    const [prefix, subject, email] = idToken.split(':');
    if (prefix !== 'fake' || !subject) throw new SocialTokenError('invalid id token');
    return { provider, subject, email: email?.toLowerCase(), emailVerified: Boolean(email) };
  }
}
