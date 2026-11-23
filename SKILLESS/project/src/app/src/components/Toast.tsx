import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export interface ToastOptions {
  message: string;
  /** Optional action button, e.g. "Undo". */
  actionLabel?: string;
  onAction?: () => void;
  /** Milliseconds before the toast hides (default 5000). */
  durationMs?: number;
}

interface ToastApi {
  show(opts: ToastOptions): void;
  /** Shorthand for an "X deleted — Undo" toast (NFR-5). */
  showUndo(message: string, onUndo: () => void): void;
  hide(): void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastOptions | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { colors, radii, spacing, minTouch } = useTheme();
  const insets = useSafeAreaInsets();

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setToast(null);
  }, []);

  const show = useCallback(
    (opts: ToastOptions) => {
      if (timer.current) clearTimeout(timer.current);
      setToast(opts);
      AccessibilityInfo.announceForAccessibility?.(opts.message);
      timer.current = setTimeout(hide, opts.durationMs ?? 5000);
    },
    [hide],
  );

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const api = useMemo<ToastApi>(
    () => ({ show, hide, showUndo: (message, onUndo) => show({ message, actionLabel: t('common.undo'), onAction: onUndo }) }),
    [show, hide],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.host, { paddingBottom: insets.bottom + 72 }]}>
          <View
            accessibilityLiveRegion="polite"
            style={[styles.toast, { backgroundColor: colors.text, borderRadius: radii.md, padding: spacing.md, gap: spacing.md }]}
          >
            <AppText style={{ color: colors.background, flex: 1 }}>{toast.message}</AppText>
            {toast.actionLabel ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={toast.actionLabel}
                onPress={() => {
                  toast.onAction?.();
                  hide();
                }}
                style={{ minHeight: minTouch, minWidth: minTouch, justifyContent: 'center', paddingHorizontal: spacing.sm }}
              >
                <AppText variant="bodyStrong" style={{ color: colors.background, textDecorationLine: 'underline' }}>
                  {toast.actionLabel}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

/** Show a transient message, optionally with an Undo action. */
export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

const styles = StyleSheet.create({
  host: { justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 16 },
  toast: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 560 },
});
