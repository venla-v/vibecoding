import React from 'react';
import { Text, type TextProps } from 'react-native';
import { fontSize } from '../theme/palettes';
import { useTheme } from '../theme/ThemeProvider';

export type TextVariant = 'body' | 'small' | 'title' | 'large' | 'muted';

/**
 * Themed text. Font scaling is left ON (NFR-6: scalable text) – never pass
 * allowFontScaling={false}.
 */
export function AppText({ variant = 'body', style, ...rest }: TextProps & { variant?: TextVariant }) {
  const { colors } = useTheme();
  const size =
    variant === 'title' ? fontSize.title : variant === 'large' ? fontSize.large : variant === 'body' ? fontSize.body : fontSize.small;
  return (
    <Text
      accessibilityRole={variant === 'title' || variant === 'large' ? 'header' : undefined}
      style={[
        {
          color: variant === 'muted' ? colors.textMuted : colors.text,
          fontSize: size,
          fontWeight: variant === 'title' || variant === 'large' ? '700' : '400',
        },
        style,
      ]}
      {...rest}
    />
  );
}
