import { Alert, Platform } from 'react-native';
import { t } from '@/i18n';

export interface ConfirmOptions {
  title: string;
  message?: string;
  /** Label of the destructive button (default "Delete"). */
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

/**
 * Asks for confirmation before a destructive action (NFR-5). Resolves true when confirmed.
 * Native: platform alert dialog (follows iOS/Android conventions, NFR-4). Web: window.confirm.
 */
export function confirmAction(opts: ConfirmOptions): Promise<boolean> {
  const confirmLabel = opts.confirmLabel ?? t('common.delete');
  const cancelLabel = opts.cancelLabel ?? t('common.cancel');
  if (Platform.OS === 'web') {
    const g = globalThis as { confirm?: (msg: string) => boolean };
    const text = opts.message ? `${opts.title}\n\n${opts.message}` : opts.title;
    return Promise.resolve(g.confirm ? g.confirm(text) : true);
  }
  return new Promise((resolve) => {
    Alert.alert(
      opts.title,
      opts.message,
      [
        { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: opts.destructive === false ? 'default' : 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
