import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Storefront,
  Buildings,
  CashRegister,
  List,
  Bell,
  BellRinging,
  CaretDown,
  Key,
} from "@phosphor-icons/react";
import { ThemeSelector, useAppTheme } from "ui";
import { BranchSelector } from "./BranchSelector";
import { usePosShift } from "../../hooks/usePosShift";
import { usePosPolicies } from "../../hooks/usePosPolicies";
import { useNotificationCenterStore } from "../../store/notificationCenter.store";
import {
  formatShiftOpenedDateTime,
  isShiftStaleOver18Hours,
} from "../../utils/dateManagua";

interface HeaderProps {
  onOpenMobileMenu: () => void;
  onOpenChangePassword?: () => void;
  businessName?: string;
  activeBranchName?: string;
  user?: any;
  roleLabel: string;
  branches?: any[];
  isPosActive: boolean;
  isCobrosOnly?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenMobileMenu,
  onOpenChangePassword,
  businessName,
  activeBranchName,
  user,
  roleLabel,
  branches,
  isPosActive,
  isCobrosOnly = false,
}) => {
  const { theme, setTheme } = useAppTheme();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(e.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [userMenuOpen]);

  const canReadCashRegisterAndPolicies =
    !isCobrosOnly &&
    isPosActive &&
    user?.role !== "VENDEDOR" &&
    user?.role !== "WAITER";
  const { isOpen: isShiftOpen, openedAt: shiftOpenedAt } = usePosShift(
    canReadCashRegisterAndPolicies,
  );
  const isShiftStale = isShiftOpen && isShiftStaleOver18Hours(shiftOpenedAt);
  const { requireOpenShiftToSell } = usePosPolicies(
    canReadCashRegisterAndPolicies,
  );
  const { items, readByScope, snoozedByScope, openDrawer } =
    useNotificationCenterStore();

  const { unreadCount, hasUnreadCritical } = useMemo(() => {
    const scopeKey = `${user?.businessId || "none"}:${user?.id || "anon"}`;
    const readMap = readByScope[scopeKey] || {};
    const snoozedMap = snoozedByScope[scopeKey] || {};
    const nowMs = Date.now();
    let count = 0;
    let critical = false;
    for (const item of items) {
      if ((snoozedMap[item.fingerprint] || 0) > nowMs) continue;
      if (!readMap[item.fingerprint]) {
        count++;
        if (item.severity === "CRITICAL") critical = true;
      }
    }
    return { unreadCount: count, hasUnreadCritical: critical };
  }, [items, readByScope, snoozedByScope, user?.businessId, user?.id]);

  // Reloj en vivo (zona horaria Managua / es-NI)
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Estado de conexión a internet
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const dateStr = currentTime.toLocaleDateString("es-NI", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "America/Managua",
  });

  const timeStr = currentTime.toLocaleTimeString("es-NI", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "America/Managua",
  });

  const hasMultipleBranches = Boolean(branches && branches.length > 1);

  const renderCashStatusChip = () => {
    if (isShiftOpen) {
      return (
        <span
          title={
            shiftOpenedAt
              ? `Caja web · Abierta el ${formatShiftOpenedDateTime(shiftOpenedAt)}`
              : "Caja web abierta"
          }
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${
            isShiftStale
              ? "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/60"
              : "bg-nx-accent-soft text-nx-accent-ink border-nx-accent-border"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isShiftStale ? "bg-amber-500" : "bg-nx-accent"
            }`}
          />
          Caja web
        </span>
      );
    }
    if (requireOpenShiftToSell === false) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-nx-ink-3 shrink-0" />
          Sin caja
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
        Caja cerrada
      </span>
    );
  };

  return (
    <header
      data-testid="app-header"
      className="bg-nx-surface border-b border-nx-border select-none z-30 shrink-0"
    >
      {/* Primera fila: menú, identidad, sucursal/caja en escritorio (y caja en móvil si hay 1 sucursal), notificaciones y usuario */}
      <div className="h-12 flex items-center justify-between gap-1.5 sm:gap-2 px-3 sm:px-4">
        {/* Lado izquierdo: Botón móvil + Identidad del Negocio + Sucursal + Estado de Caja */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer shrink-0"
            aria-label="Abrir menú"
          >
            <List size={20} weight="bold" />
          </button>

          {/* Logo e identidad (en móvil/tablet con varias sucursales el nombre activo va en el selector; en <360 px evita recortar a 1 letra) */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center shrink-0">
              <Storefront size={16} weight="regular" />
            </div>
            <span
              className={`${
                hasMultipleBranches
                  ? "hidden lg:inline"
                  : "hidden min-[360px]:inline"
              } text-xs sm:text-sm font-semibold text-nx-ink truncate`}
            >
              {businessName || (isCobrosOnly ? "NEXOL Cobros" : "NEXOL POS")}
            </span>
          </div>

          {/* Sucursal en escritorio/tablet (ocultar si coincide exactamente con el nombre del negocio cuando solo hay 1 sucursal) */}
          {(hasMultipleBranches ||
            (activeBranchName &&
              activeBranchName.trim().toLowerCase() !==
                (businessName || "").trim().toLowerCase())) && (
            <>
              <div className="h-4 w-[1px] bg-nx-border-strong shrink-0 hidden sm:block" />
              <div
                className="hidden sm:flex items-center space-x-1.5 shrink-0"
                title="Sucursal activa"
              >
                <Buildings
                  size={16}
                  className="text-nx-ink-2"
                  weight="regular"
                />
                {hasMultipleBranches ? (
                  <BranchSelector />
                ) : (
                  <span className="text-xs font-medium text-nx-ink-2 truncate max-w-[140px] sm:max-w-[200px]">
                    {activeBranchName}
                  </span>
                )}
              </div>
            </>
          )}

          {/* Estado de Caja en fila principal: siempre en escritorio/tablet, y en móvil solo cuando hay 1 sucursal */}
          {canReadCashRegisterAndPolicies && (
            <>
              <div
                className={`h-4 w-[1px] bg-nx-border-strong shrink-0 ${
                  hasMultipleBranches ? "hidden sm:block" : "block"
                }`}
              />
              <div
                data-testid="header-cash-status-primary"
                className={`${
                  hasMultipleBranches ? "hidden sm:flex" : "flex"
                } items-center space-x-1.5 shrink-0`}
                title="Estado de caja"
              >
                <CashRegister
                  size={16}
                  className="text-nx-ink-2 hidden sm:inline"
                  weight="regular"
                />
                {renderCashStatusChip()}
              </div>
            </>
          )}
        </div>

        {/* Centro: Reloj en vivo (Managua) — visible desde xl para evitar solapar en tablets 768-1024 px */}
        <div className="hidden xl:flex items-center space-x-2 text-xs text-nx-ink-2 font-medium shrink-0 px-3">
          <span>{dateStr}</span>
          <span>•</span>
          <span className="font-semibold text-nx-ink">{timeStr}</span>
        </div>

        {/* Lado derecho: Indicador "En línea" (escritorio) + Notificaciones + Usuario y Rol */}
        <div className="flex items-center gap-0.5 sm:gap-3 -mr-1 sm:mr-0 shrink-0">
          {/* Indicador de conexión en escritorio/tablet (en móvil sin conexión va en franja dedicada para no encimar) */}
          <div
            className="hidden sm:flex items-center space-x-1.5 text-xs font-medium text-nx-ink-2 px-2 py-1 select-none shrink-0"
            title={isOnline ? "En línea" : "Sin conexión"}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOnline ? "bg-nx-accent" : "bg-nx-ink-3"
              }`}
            />
            <span>{isOnline ? "En línea" : "Sin conexión"}</span>
          </div>

          {/* Centro de notificaciones (oculto en negocios solo NEXOL Cobros) */}
          {!isCobrosOnly && (
            <button
              type="button"
              onClick={openDrawer}
              aria-label="Notificaciones del sistema"
              title={
                unreadCount > 0
                  ? `${unreadCount} ${unreadCount === 1 ? "notificación nueva" : "notificaciones nuevas"}`
                  : "Notificaciones del sistema"
              }
              className={`flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2 sm:px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                unreadCount > 0 && hasUnreadCritical
                  ? "bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60 hover:bg-red-100 dark:hover:bg-red-950/70"
                  : unreadCount > 0
                    ? "bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-950/70"
                    : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 border border-transparent"
              }`}
            >
              {unreadCount > 0 && hasUnreadCritical ? (
                <BellRinging
                  size={16}
                  weight="fill"
                  className="text-red-600 dark:text-red-400 shrink-0"
                />
              ) : (
                <Bell
                  size={16}
                  weight={unreadCount > 0 ? "fill" : "regular"}
                  className={
                    unreadCount > 0
                      ? "text-amber-600 dark:text-amber-400 shrink-0"
                      : "text-nx-ink-2 shrink-0"
                  }
                />
              )}
              {unreadCount > 0 && (
                <span
                  className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold leading-none ${
                    hasUnreadCritical
                      ? "bg-red-600 text-white"
                      : "bg-amber-500 text-white"
                  }`}
                >
                  {unreadCount}
                </span>
              )}
            </button>
          )}

          <div className="h-4 w-[1px] bg-nx-border-strong shrink-0 hidden sm:block" />

          {/* Usuario y Rol con menú de apariencia */}
          <div ref={userMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setUserMenuOpen((prev) => !prev)}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              aria-label="Menú de usuario"
              className="flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2 py-1 rounded-lg hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              <div className="text-right hidden sm:block">
                <div className="text-xs font-medium text-nx-ink truncate max-w-[140px]">
                  {user?.name || "Usuario"}
                </div>
                <div className="text-xs text-nx-ink-2 font-normal">
                  {roleLabel}
                </div>
              </div>
              <CaretDown
                size={14}
                className={`text-nx-ink-3 transition-transform ${userMenuOpen ? "rotate-180" : ""}`}
              />
            </button>

            {userMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-24px)] rounded-xl bg-nx-surface border border-nx-border shadow-lg p-3 z-50 space-y-3"
              >
                <div className="pb-2 border-b border-nx-border">
                  <p className="text-xs font-semibold text-nx-ink truncate">
                    {user?.name || "Usuario"}
                  </p>
                  <p className="text-xs text-nx-ink-2 truncate mt-0.5">
                    {roleLabel}
                  </p>
                </div>

                {onOpenChangePassword && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="header-change-password-btn"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onOpenChangePassword();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 min-h-[44px] sm:min-h-[40px] rounded-lg text-xs font-medium text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer text-left"
                  >
                    <Key size={16} className="text-nx-ink-2 shrink-0" />
                    <span>Cambiar mi contraseña</span>
                  </button>
                )}

                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-nx-ink-2">
                    Apariencia
                  </p>
                  <ThemeSelector
                    value={theme}
                    onChange={setTheme}
                    className="w-full [&>button]:flex-1 [&>button]:px-2"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Segunda fila móvil (solo con más de una sucursal): selector de sucursal + estado completo de caja */}
      {hasMultipleBranches && (
        <div
          data-testid="header-mobile-branch-row"
          className="sm:hidden flex items-center justify-between gap-2 px-3 py-1.5 border-t border-nx-border bg-nx-surface-2/40"
        >
          <div className="flex-1 min-w-0">
            <BranchSelector isMobile />
          </div>
          {canReadCashRegisterAndPolicies && (
            <div
              data-testid="header-cash-status-mobile"
              className="flex items-center shrink-0"
              title="Estado de caja"
            >
              {renderCashStatusChip()}
            </div>
          )}
        </div>
      )}

      {/* Aviso móvil sin conexión (franja dedicada para nunca encimar con la primera ni segunda fila) */}
      {!isOnline && (
        <div
          data-testid="header-mobile-offline-bar"
          className="sm:hidden flex items-center justify-center gap-1.5 px-3 py-1.5 border-t border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/50 text-xs font-medium text-amber-800 dark:text-amber-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
          <span>Sin conexión</span>
        </div>
      )}
    </header>
  );
};
