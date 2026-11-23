import { Text, type TextProps } from 'react-native';
import { useTheme, type TypographyVariant } from '@/theme';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  tone?: 'default' | 'muted' | 'primary' | 'danger' | 'success' | 'onPrimary';
}

/** Themed text. Font scaling stays enabled (NFR-6). */
export function AppText({ variant = 'body', tone = 'default', style, ...rest }: AppTextProps) {
  const { colors, typography } = useTheme();
  const color =
    tone === 'muted'
      ? colors.textMuted
      : tone === 'primary'
        ? colors.primary
        : tone === 'danger'
          ? colors.danger
          : tone === 'success'
            ? colors.success
            : tone === 'onPrimary'
              ? colors.onPrimary
              : colors.text;
  const role = variant === 'title' || variant === 'display' || variant === 'heading' ? 'header' : undefined;
  return <Text accessibilityRole={role} {...rest} style={[typography[variant], { color }, style]} />;
}
