/**
 * Build-time configuration of the app (TR-3). Expo inlines `process.env.EXPO_PUBLIC_*` at bundle
 * time; see src/app/.env.example. Nothing here is secret: OAuth client ids are public identifiers.
 */

export interface AppConfig {
  /** Base URL of the backend (auth + sync). */
  apiBaseUrl: string;
  /** Apple sign-in is offered (iOS only) when set; must be one of the backend's APPLE_CLIENT_IDS. */
  appleClientId: string | null;
  /** Google OAuth client ids per platform; the Google button is shown when the current platform's id is set. */
  googleClientIds: { ios: string | null; android: string | null; web: string | null };
}

export const DEV_API_BASE_URL = 'http://localhost:3000';

function clean(v: string | undefined): string | null {
  const s = v?.trim();
  return s ? s : null;
}

/** Reads the configuration from an env object (pure, unit-tested). */
export function readConfig(env: Record<string, string | undefined>): AppConfig {
  return {
    apiBaseUrl: (clean(env.EXPO_PUBLIC_API_URL) ?? DEV_API_BASE_URL).replace(/\/+$/, ''),
    appleClientId: clean(env.EXPO_PUBLIC_APPLE_CLIENT_ID),
    googleClientIds: {
      ios: clean(env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID),
      android: clean(env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID),
      web: clean(env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID),
    },
  };
}

// Each variable must be referenced literally so Expo's bundler can inline it.
export const appConfig: AppConfig = readConfig({
  EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
  EXPO_PUBLIC_APPLE_CLIENT_ID: process.env.EXPO_PUBLIC_APPLE_CLIENT_ID,
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
});
