import React, { createContext, useContext, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { palettes, type ColorSchemeName, type Palette } from './palettes';

/** 'system' follows the OS setting (NFR-4); later the Settings screen can override. */
export type ThemePreference = 'system' | ColorSchemeName;

export interface Theme {
  scheme: ColorSchemeName;
  colors: Palette;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
}

const ThemeContext = createContext<Theme | null>(null);

export function resolveScheme(pref: ThemePreference, system: string | null | undefined): ColorSchemeName {
  if (pref !== 'system') return pref;
  return system === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({
  children,
  initialPreference = 'system',
  preference: controlled,
  onPreferenceChange,
}: {
  children: React.ReactNode;
  initialPreference?: ThemePreference;
  /** Controlled mode: the preference comes from outside (the stored user settings). */
  preference?: ThemePreference;
  onPreferenceChange?: (p: ThemePreference) => void;
}) {
  const system = useColorScheme();
  const [own, setOwn] = useState<ThemePreference>(initialPreference);
  const preference = controlled ?? own;
  const value = useMemo<Theme>(() => {
    const scheme = resolveScheme(preference, system);
    const setPreference = (p: ThemePreference) => (onPreferenceChange ? onPreferenceChange(p) : setOwn(p));
    return { scheme, colors: palettes[scheme], preference, setPreference };
  }, [preference, system, onPreferenceChange]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('useTheme must be used inside <ThemeProvider>');
  return t;
}
