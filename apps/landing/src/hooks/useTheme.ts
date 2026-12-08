import { useCallback } from 'react';
import {
  THEME_STORAGE_KEY,
  applyThemePreference as applySharedThemePreference,
  readStoredTheme as readSharedStoredTheme,
  useTheme as useSharedTheme,
  type ResolvedTheme,
  type ThemePreference as SharedThemePreference,
} from '../../../../packages/ui/src/theme/useTheme';

export type ThemePreference = 'light' | 'dark' | 'auto';
export type { ResolvedTheme };

const toShared = (pref: ThemePreference): SharedThemePreference =>
  pref === 'auto' ? 'system' : pref;

const fromShared = (pref: SharedThemePreference): ThemePreference =>
  pref === 'system' ? 'auto' : pref;

export const readStoredTheme = (): ThemePreference =>
  fromShared(readSharedStoredTheme('system'));

export const applyThemePreference = (pref: ThemePreference): ResolvedTheme =>
  applySharedThemePreference(toShared(pref));

export const useTheme = () => {
  const { theme: sharedTheme, setTheme: setSharedTheme, resolvedTheme } = useSharedTheme({
    defaultPreference: 'system',
  });

  const setTheme = useCallback(
    (next: ThemePreference) => {
      if (next === 'auto') {
        try {
          window.localStorage.removeItem(THEME_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        setSharedTheme('system');
        try {
          window.localStorage.removeItem(THEME_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        return;
      }
      setSharedTheme(next);
    },
    [setSharedTheme],
  );

  return {
    theme: fromShared(sharedTheme),
    setTheme,
    resolvedTheme,
  };
};
