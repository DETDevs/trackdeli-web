import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "../../lib/auth";
import { useAppTheme } from "../../lib/theme";
import { ThemeSelector } from "../../../../../packages/ui/src/ThemeSelector";
import { UserCircle, List, CaretDown, SignOut } from "@phosphor-icons/react";
import { useSuperadminSidebar } from "./Layout";

interface TopBarProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export const TopBar: React.FC<TopBarProps> = ({ title, subtitle, actions }) => {
  const { user, logout } = useAuthStore();
  const { setSidebarOpen } = useSuperadminSidebar();
  const { theme, setTheme } = useAppTheme();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate("/login");
  };

  return (
    <header className="bg-nx-surface border-b border-nx-border shrink-0 px-4 lg:px-8 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 min-h-[40px]">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden p-2 -ml-1 text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer shrink-0"
            aria-label="Abrir menú"
          >
            <List size={20} weight="bold" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] sm:text-base font-semibold text-nx-ink leading-tight truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-nx-ink-2 mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div
          ref={menuRef}
          className="relative flex items-center sm:pl-4 sm:border-l sm:border-nx-border shrink-0 md:order-3"
        >
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label="Menú de usuario"
            className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-nx-surface-2 transition-colors cursor-pointer"
          >
            <div className="text-right hidden xl:block">
              <p className="text-xs font-medium text-nx-ink leading-tight">
                {user?.name || "Super Admin"}
              </p>
              <p className="text-xs text-nx-ink-3">Panel global</p>
            </div>
            <div className="w-8 h-8 rounded-full bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 shrink-0">
              <UserCircle size={22} weight="duotone" />
            </div>
            <CaretDown
              size={14}
              className={`text-nx-ink-3 transition-transform ${menuOpen ? "rotate-180" : ""}`}
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-2 w-72 rounded-xl bg-nx-surface border border-nx-border shadow-lg p-3 z-50 space-y-3"
            >
              <div className="pb-2.5 border-b border-nx-border">
                <p className="text-xs font-semibold text-nx-ink truncate">
                  {user?.name || "Super Admin"}
                </p>
                <p className="text-xs text-nx-ink-3 truncate mt-0.5">
                  {user?.email || "Panel global"}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-nx-ink-2">Apariencia</p>
                <ThemeSelector
                  value={theme}
                  onChange={setTheme}
                  className="w-full [&>button]:flex-1 [&>button]:px-2"
                />
              </div>

              <div className="pt-2 border-t border-nx-border">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-nx-ink-2 hover:text-danger hover:bg-red-50/70 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                >
                  <SignOut size={15} />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {actions && (
          <div className="w-full md:w-auto flex items-center flex-wrap gap-2 md:order-2 md:justify-end">
            {actions}
          </div>
        )}
      </div>
    </header>
  );
};
