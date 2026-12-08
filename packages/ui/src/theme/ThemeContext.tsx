import React, { createContext, useContext } from 'react';
import {
  useTheme,
  type ResolvedTheme,
  type ThemePreference,
  type UseThemeOptions,
} from './useTheme';

export interface ThemeContextValue {
  theme: ThemePreference;
  setTheme: (next: ThemePreference) => void;
  resolvedTheme: ResolvedTheme;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => {},
  resolvedTheme: 'light',
});

export interface ThemeProviderProps extends UseThemeOptions {
  children: React.ReactNode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  children,
  defaultPreference = 'light',
}) => {
  const value = useTheme({ defaultPreference });
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useAppTheme = (): ThemeContextValue => useContext(ThemeContext);
