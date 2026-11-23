import Constants from 'expo-constants';

export const DEFAULT_API_URL = 'http://localhost:3000';

/**
 * Backend base URL (without `/api/v1`). Order: `expo.extra.apiUrl` in app config, then the
 * `EXPO_PUBLIC_API_URL` env var (inlined at build time), then http://localhost:3000 (development).
 */
export function resolveApiBaseUrl(): string {
  const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: unknown };
  const fromExtra = typeof extra.apiUrl === 'string' && extra.apiUrl.trim() ? extra.apiUrl.trim() : undefined;
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim() || undefined;
  return (fromExtra ?? fromEnv ?? DEFAULT_API_URL).replace(/\/+$/, '');
}

/** True for loopback / emulator hosts, where plain http is acceptable during development. */
export function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|\[::1\])(:\d+)?(\/|$)/i.test(url);
}

/**
 * NFR-17: release builds only talk to the backend over HTTPS. Plain http is allowed in development
 * builds and for loopback addresses.
 */
export function isAllowedApiUrl(url: string, dev: boolean): boolean {
  if (/^https:\/\//i.test(url)) return true;
  if (!/^http:\/\//i.test(url)) return false;
  return dev || isLocalUrl(url);
}
