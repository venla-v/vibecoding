import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { ThemePreference } from '@workout/core';
import { buildTheme, type ColorScheme, type Theme } from './tokens';

const ThemeContext = createContext<Theme>(buildTheme('light'));

/** Resolves the effective scheme from the user preference and the OS setting (NFR-4). */
export function resolveScheme(pref: ThemePreference | undefined, system: string | null | undefined): ColorScheme {
  if (pref === 'light' || pref === 'dark') return pref;
  return system === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ preference, children }: { preference?: ThemePreference; children: ReactNode }) {
  const system = useColorScheme();
  const scheme = resolveScheme(preference, system);
  const theme = useMemo(() => buildTheme(scheme), [scheme]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

/** Current theme tokens (colors, spacing, typography, minTouch). */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
