import { Alert, Platform } from 'react-native';
import { t } from '../i18n';

/**
 * NFR-5: ask before a destructive action. Native: Alert with Cancel + destructive button.
 * Web: Alert.alert has no buttons in react-native-web, so window.confirm is used.
 */
export function confirmDestructive(
  title: string,
  message: string,
  onConfirm: () => void,
  confirmLabel: string = t('common.delete'),
): void {
  if (Platform.OS === 'web') {
    const w = globalThis as { confirm?: (msg: string) => boolean };
    if (w.confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: t('common.cancel'), style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}

export type AccountSwitchChoice = 'wipe' | 'upload' | 'cancel';

/**
 * T-016 (NFR-21/NFR-25): signing in to a different account than the one this device last synced with
 * while local data exists. Never uploads without an explicit choice: dismissing or cancelling the
 * dialog resolves 'cancel'. Native: one Alert with Cancel / Keep and upload / Wipe. Web: two
 * window.confirm steps (wipe? otherwise upload?), each defaulting to "no".
 */
export function chooseAccountSwitch(): Promise<AccountSwitchChoice> {
  return new Promise((resolve) => {
    if (Platform.OS === 'web') {
      const w = globalThis as { confirm?: (msg: string) => boolean };
      if (w.confirm?.(t('account.switch.webWipe'))) return resolve('wipe');
      if (w.confirm?.(t('account.switch.webUpload'))) return resolve('upload');
      return resolve('cancel');
    }
    Alert.alert(
      t('account.switch.title'),
      t('account.switch.message'),
      [
        { text: t('common.cancel'), style: 'cancel', onPress: () => resolve('cancel') },
        { text: t('account.switch.upload'), onPress: () => resolve('upload') },
        { text: t('account.switch.wipe'), style: 'destructive', onPress: () => resolve('wipe') },
      ],
      { cancelable: true, onDismiss: () => resolve('cancel') },
    );
  });
}
