/**
 * Client for the backend auth/account endpoints (FR-31, FR-32, FR-35).
 *
 *   const auth = new AuthApiClient({ baseUrl, tokenStore });
 *   await auth.login(email, password);       // tokens saved in the TokenStore
 *   await auth.me();                          // authorized; refreshes once on 401
 *
 * Tokens are kept in a {@link TokenStore}; the app implements it with secure storage
 * (expo-secure-store). Authorized calls retry exactly once after a refresh when the server
 * answers 401; if the refresh fails with 401 the session is over and the tokens are cleared.
 */
import { ApiError, NetworkError, requestJson, type FetchFn, type JsonRequest } from './http';

export interface PublicUser {
  id: string;
  email: string | null;
  createdAt: number;
  hasPassword: boolean;
  providers: string[];
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: PublicUser;
}

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  user?: PublicUser;
}

/** Persistent storage for the session tokens (secure storage on the device). */
export interface TokenStore {
  load(): Promise<StoredTokens | null>;
  save(tokens: StoredTokens): Promise<void>;
  clear(): Promise<void>;
}

/** Non-persistent TokenStore (tests, or a session that should not survive a restart). */
export class MemoryTokenStore implements TokenStore {
  private tokens: StoredTokens | null = null;
  constructor(initial?: StoredTokens | null) {
    this.tokens = initial ?? null;
  }
  async load(): Promise<StoredTokens | null> {
    return this.tokens;
  }
  async save(tokens: StoredTokens): Promise<void> {
    this.tokens = { ...tokens };
  }
  async clear(): Promise<void> {
    this.tokens = null;
  }
}

export type OAuthProvider = 'apple' | 'google';

export interface AuthApiClientOptions {
  baseUrl: string;
  tokenStore: TokenStore;
  fetch?: FetchFn;
  /** Called when the session ended (refresh rejected); the app shows the signed-out state. */
  onSessionExpired?: () => void;
}

export class AuthApiClient {
  readonly baseUrl: string;
  private readonly tokenStore: TokenStore;
  private readonly fetchFn?: FetchFn;
  private readonly onSessionExpired?: () => void;
  private refreshing: Promise<string | null> | null = null;

  constructor(opts: AuthApiClientOptions) {
    this.baseUrl = opts.baseUrl;
    this.tokenStore = opts.tokenStore;
    this.fetchFn = opts.fetch;
    this.onSessionExpired = opts.onSessionExpired;
  }

  private request<T>(req: JsonRequest): Promise<T> {
    return requestJson<T>(this.baseUrl, req, this.fetchFn);
  }

  private async startSession(res: TokenResponse): Promise<TokenResponse> {
    await this.tokenStore.save({ accessToken: res.accessToken, refreshToken: res.refreshToken, user: res.user });
    return res;
  }

  async isSignedIn(): Promise<boolean> {
    return (await this.tokenStore.load()) !== null;
  }

  /** The user cached with the tokens (no network). */
  async currentUser(): Promise<PublicUser | null> {
    return (await this.tokenStore.load())?.user ?? null;
  }

  async register(email: string, password: string): Promise<TokenResponse> {
    return this.startSession(await this.request<TokenResponse>({ method: 'POST', path: '/auth/register', body: { email, password } }));
  }

  async login(email: string, password: string): Promise<TokenResponse> {
    return this.startSession(await this.request<TokenResponse>({ method: 'POST', path: '/auth/login', body: { email, password } }));
  }

  /** Sign in with an Apple / Google ID token obtained by the platform SDK. */
  /**
   * Platform sign-in. `nonce` is the RAW nonce bound to the ID token (Apple got SHA-256(nonce) hex,
   * Google the nonce itself); the server checks the token's `nonce` claim and accepts it once.
   */
  async oauthSignIn(provider: OAuthProvider, idToken: string, nonce?: string): Promise<TokenResponse> {
    const body = nonce === undefined ? { idToken } : { idToken, nonce };
    return this.startSession(
      await this.request<TokenResponse>({ method: 'POST', path: `/auth/oauth/${provider}`, body }),
    );
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.request({ method: 'POST', path: '/auth/password-reset/request', body: { email } });
  }

  async confirmPasswordReset(token: string, newPassword: string): Promise<void> {
    await this.request({ method: 'POST', path: '/auth/password-reset/confirm', body: { token, newPassword } });
  }

  /** Current access token, or null when signed out (no network). */
  async getAccessToken(): Promise<string | null> {
    return (await this.tokenStore.load())?.accessToken ?? null;
  }

  /**
   * Exchange the refresh token for new tokens (single-flight). Returns the new access token, or null
   * when signed out / the session was rejected (tokens are then cleared). Network errors propagate
   * and keep the tokens.
   */
  refreshAccessToken(): Promise<string | null> {
    if (!this.refreshing) {
      this.refreshing = this.doRefresh().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  private async doRefresh(): Promise<string | null> {
    const stored = await this.tokenStore.load();
    if (!stored) return null;
    try {
      const res = await this.request<TokenResponse>({
        method: 'POST',
        path: '/auth/refresh',
        body: { refreshToken: stored.refreshToken },
      });
      await this.startSession(res);
      return res.accessToken;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 400)) {
        await this.tokenStore.clear();
        this.onSessionExpired?.();
        return null;
      }
      throw err;
    }
  }

  /** Perform an authorized request; on 401 refresh once and retry. Throws ApiError(401, 'not_signed_in') when signed out. */
  async authorized<T>(req: Omit<JsonRequest, 'accessToken'>): Promise<T> {
    const token = await this.getAccessToken();
    if (!token) throw new ApiError(401, 'not_signed_in', 'Not signed in');
    try {
      return await this.request<T>({ ...req, accessToken: token });
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) throw err;
      const fresh = await this.refreshAccessToken();
      if (!fresh) throw new ApiError(401, 'session_expired', 'Session expired, please sign in again');
      return this.request<T>({ ...req, accessToken: fresh });
    }
  }

  async me(): Promise<PublicUser> {
    const res = await this.authorized<{ user: PublicUser }>({ path: '/me' });
    const stored = await this.tokenStore.load();
    if (stored) await this.tokenStore.save({ ...stored, user: res.user });
    return res.user;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.authorized({ method: 'POST', path: '/auth/password/change', body: { currentPassword, newPassword } });
  }

  /**
   * Sign out: revoke the session on the server (best effort) and forget the tokens.
   * Local workout data is NOT touched (the app keeps working offline).
   */
  async logout(): Promise<void> {
    const stored = await this.tokenStore.load();
    await this.tokenStore.clear();
    if (!stored) return;
    try {
      await this.request({
        method: 'POST',
        path: '/auth/logout',
        accessToken: stored.accessToken,
        body: { refreshToken: stored.refreshToken },
      });
    } catch (err) {
      if (!(err instanceof ApiError) && !(err instanceof NetworkError)) throw err;
      /* offline or already revoked: the session expires on the server by inactivity */
    }
  }

  /**
   * FR-35: delete the account and all server data. Password accounts must pass the password.
   * Tokens are cleared on success; the app should then call `db.deleteAllLocalData()`.
   */
  async deleteAccount(password?: string): Promise<void> {
    await this.authorized({ method: 'DELETE', path: '/me', body: password === undefined ? {} : { password } });
    await this.tokenStore.clear();
  }
}
