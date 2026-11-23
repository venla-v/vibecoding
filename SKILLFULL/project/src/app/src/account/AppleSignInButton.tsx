import React from 'react';
import { Button } from '../components';
import { t } from '../i18n';
import { signInWithApple, type PlatformSignInResult } from './platformSignIn';

/** "Sign in with Apple" (iOS only; rendered only when configured). */
export function AppleSignInButton({ onResult, disabled }: { onResult: (r: PlatformSignInResult) => void; disabled?: boolean }) {
  return (
    <Button
      testID="signin-apple"
      variant="secondary"
      disabled={disabled}
      title={t('account.signInApple')}
      onPress={() => {
        void signInWithApple().then(onResult);
      }}
    />
  );
}
