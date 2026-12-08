import { useCallback, useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'nexol-theme';

export interface UseThemeOptions {
  /**
   * Preferencia por defecto cuando no hay nada guardado en localStorage.
   * Mientras dure la migración (349a-349e) es 'light'.
   */
  defaultPreference?: ThemePreference;
}

const getSystemDark = (): boolean => {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

export const normalizeThemePreference = (
  raw: string | null | undefined,
  defaultPreference: ThemePreference = 'light',
): ThemePreference => {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  if (raw === 'auto') return 'system';
  return defaultPreference;
};

export const readStoredTheme = (
  defaultPreference: ThemePreference = 'light',
): ThemePreference => {
  if (typeof window === 'undefined') return defaultPreference;
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return normalizeThemePreference(saved, defaultPreference);
  } catch {
    return defaultPreference;
  }
};

export const resolveThemePreference = (pref: ThemePreference): ResolvedTheme => {
  const isDark = pref === 'dark' || (pref === 'system' && getSystemDark());
  return isDark ? 'dark' : 'light';
};

export const applyThemePreference = (pref: ThemePreference): ResolvedTheme => {
  const resolved = resolveThemePreference(pref);
  if (typeof document !== 'undefined') {
    const html = document.documentElement;
    if (pref === 'dark' || pref === 'light') {
      html.setAttribute('data-theme', pref);
    } else {
      html.removeAttribute('data-theme');
    }
    html.classList.toggle('dark', resolved === 'dark');
  }
  return resolved;
};

export const useTheme = (options?: UseThemeOptions) => {
  const defaultPreference: ThemePreference = options?.defaultPreference ?? 'light';

  const [theme, setThemeState] = useState<ThemePreference>(() =>
    readStoredTheme(defaultPreference),
  );
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    applyThemePreference(readStoredTheme(defaultPreference)),
  );

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignorar errores de almacenamiento (modo privado / cuota)
    }
    setResolvedTheme(applyThemePreference(next));
  }, []);

  useEffect(() => {
    setResolvedTheme(applyThemePreference(theme));

    if (typeof window === 'undefined') return;

    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const handleMediaChange = () => {
      if (theme === 'system') {
        setResolvedTheme(applyThemePreference('system'));
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
      const synced = readStoredTheme(defaultPreference);
      setThemeState(synced);
      setResolvedTheme(applyThemePreference(synced));
    };

    mq?.addEventListener('change', handleMediaChange);
    window.addEventListener('storage', handleStorage);

    return () => {
      mq?.removeEventListener('change', handleMediaChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, [theme, defaultPreference]);

  return { theme, setTheme, resolvedTheme };
};
