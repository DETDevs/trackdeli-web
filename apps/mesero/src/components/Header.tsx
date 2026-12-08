import React, { useEffect, useRef, useState } from 'react';
import {
  User,
  SignOut,
  ArrowLeft,
  Storefront,
  Sun,
  Moon,
  Desktop,
} from '@phosphor-icons/react';
import { useAppTheme } from '../../../../packages/ui/src/theme/ThemeContext';
import { ThemeSelector } from '../../../../packages/ui/src/ThemeSelector';

interface HeaderProps {
  waiterName?: string;
  businessName?: string;
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  onLogout?: () => void;
  rightAction?: React.ReactNode;
}

export const Header: React.FC<HeaderProps> = ({
  waiterName,
  businessName,
  title,
  subtitle,
  onBack,
  onLogout,
  rightAction,
}) => {
  const { theme, setTheme } = useAppTheme();
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        themeMenuRef.current &&
        !themeMenuRef.current.contains(e.target as Node)
      ) {
        setThemeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [themeMenuOpen]);

  return (
    <header className="sticky top-0 z-30 bg-nx-surface/95 backdrop-blur-md border-b border-nx-border px-4 py-3 shadow-xs">
      <div className="max-w-md mx-auto flex items-center justify-between gap-3">
        {/* Left: Back button or Business avatar */}
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="p-2 -ml-2 rounded-xl text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 active:bg-nx-border transition-colors cursor-pointer touch-manipulation flex items-center justify-center shrink-0"
              title="Volver"
            >
              <ArrowLeft size={20} weight="bold" />
            </button>
          ) : (
            <div className="w-9 h-9 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center shrink-0 shadow-2xs">
              <Storefront size={18} weight="duotone" />
            </div>
          )}

          <div className="min-w-0">
            {title ? (
              <>
                <h1 className="text-sm font-bold text-nx-ink truncate leading-tight">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs text-nx-ink-2 truncate leading-tight mt-0.5">
                    {subtitle}
                  </p>
                )}
              </>
            ) : (
              <>
                <h1 className="text-sm font-bold text-nx-ink truncate leading-tight">
                  {businessName || 'Comandero'}
                </h1>
                {waiterName && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 truncate flex items-center gap-1 mt-0.5">
                    <User size={12} weight="bold" />
                    <span>{waiterName}</span>
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Right: custom action, compact theme selector, and Logout */}
        <div className="flex items-center gap-1.5 shrink-0">
          {rightAction}

          <div ref={themeMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setThemeMenuOpen((prev) => !prev)}
              aria-expanded={themeMenuOpen}
              aria-haspopup="menu"
              aria-label="Apariencia"
              title="Apariencia"
              className="p-2 rounded-xl text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer touch-manipulation flex items-center justify-center"
            >
              {theme === 'dark' ? (
                <Moon size={18} weight="bold" />
              ) : theme === 'light' ? (
                <Sun size={18} weight="bold" />
              ) : (
                <Desktop size={18} weight="bold" />
              )}
            </button>

            {themeMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 w-[264px] rounded-2xl bg-nx-surface border border-nx-border shadow-lg p-3 z-50 space-y-2"
              >
                <p className="text-xs font-semibold text-nx-ink-2">Apariencia</p>
                <ThemeSelector
                  value={theme}
                  onChange={(next) => {
                    setTheme(next);
                    setThemeMenuOpen(false);
                  }}
                  className="w-full [&>button]:flex-1 [&>button]:px-1.5 [&>button]:gap-1"
                />
              </div>
            )}
          </div>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="p-2 rounded-xl text-nx-ink-3 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 active:bg-rose-100 dark:active:bg-rose-950/70 transition-colors cursor-pointer touch-manipulation flex items-center justify-center"
              title="Cerrar turno de mesero"
            >
              <SignOut size={19} weight="bold" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
