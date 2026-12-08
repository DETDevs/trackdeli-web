import React, { createContext, useContext } from 'react';
import {
  useTheme,
  type ResolvedTheme,
  type ThemePreference,
} from '../../../../packages/ui/src/theme/useTheme';

interface ThemeContextValue {
  theme: ThemePreference;
  setTheme: (next: ThemePreference) => void;
  resolvedTheme: ResolvedTheme;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => {},
  resolvedTheme: 'light',
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const value = useTheme({ defaultPreference: 'light' });
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useAppTheme = (): ThemeContextValue => useContext(ThemeContext);
export type { ThemePreference, ResolvedTheme };
