import React, { useMemo, useState } from 'react';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { Button } from '../components';
import { appConfig } from '../config';
import { t } from '../i18n';
import { idTokenFromGoogleResult, newRawNonce, type GoogleAuthResultLike, type PlatformSignInResult } from './platformSignIn';

// Closes the auth popup on web after the redirect back to the app.
WebBrowser.maybeCompleteAuthSession();

/**
 * "Sign in with Google" via expo-auth-session's ID-token flow. Only rendered when a client id is
 * configured for the current platform (the hook throws without one).
 */
export function GoogleSignInButton({ onResult, disabled }: { onResult: (r: PlatformSignInResult) => void; disabled?: boolean }) {
  const ids = appConfig.googleClientIds;
  // Fresh nonce per attempt (the backend accepts each nonce once); changing it rebuilds the request.
  const [nonce, setNonce] = useState(() => newRawNonce());
  const extraParams = useMemo(() => ({ nonce }), [nonce]);
  const [request, , promptAsync] = Google.useIdTokenAuthRequest({
    iosClientId: ids.ios ?? undefined,
    androidClientId: ids.android ?? undefined,
    webClientId: ids.web ?? undefined,
    extraParams,
  });
  return (
    <Button
      testID="signin-google"
      variant="secondary"
      disabled={disabled || !request}
      title={t('account.signInGoogle')}
      onPress={() => {
        const used = nonce;
        promptAsync()
          .then((r) => onResult(idTokenFromGoogleResult(r as GoogleAuthResultLike, used)))
          .catch((e: unknown) => onResult({ status: 'error', message: e instanceof Error ? e.message : String(e) }))
          .finally(() => setNonce(newRawNonce()));
      }}
    />
  );
}
