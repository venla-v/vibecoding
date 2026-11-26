import { useColorScheme } from 'react-native';

const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
// Base sizes; React Native scales them with the system font size (allowFontScaling stays on).
const fontSize = { small: 14, body: 16, large: 20, title: 26 };

// All text colours meet WCAG AA 4.5:1 on background and surface (checked in __tests__/theme.test.ts).
export const themes = {
  light: {
    dark: false,
    colors: {
      background: '#FFFFFF', surface: '#F1F3F6', text: '#111418', textMuted: '#4A5361', primary: '#0B57D0',
      onPrimary: '#FFFFFF', danger: '#B3261E', border: '#6B7280', success: '#1E6B30',
    },
    spacing, fontSize,
  },
  dark: {
    dark: true,
    colors: {
      background: '#101214', surface: '#1C1F24', text: '#F2F4F7', textMuted: '#B8BFCA', primary: '#8AB4F8',
      onPrimary: '#0B1F44', danger: '#F2B8B5', border: '#8A929E', success: '#7DD99A',
    },
    spacing, fontSize,
  },
};

export type Theme = (typeof themes)['light'];

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? themes.dark : themes.light;
}
