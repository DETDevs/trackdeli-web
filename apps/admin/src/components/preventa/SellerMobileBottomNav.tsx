import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { MapPinLine, Receipt } from '@phosphor-icons/react';

interface SellerMobileBottomNavProps {
  pendingOrdersCount?: number;
  needsReviewCount?: number;
}

export const SellerMobileBottomNav: React.FC<SellerMobileBottomNavProps> = ({
  pendingOrdersCount = 0,
  needsReviewCount = 0,
}) => {
  const location = useLocation();
  const isRouteActive = location.pathname.startsWith('/preventa/inicio');
  const isOrdersActive = location.pathname.startsWith('/preventa/mis-pedidos');
  const badgeCount = pendingOrdersCount + needsReviewCount;

  return (
    <nav
      aria-label="Navegación de preventa"
      className="fixed bottom-0 inset-x-0 z-30 bg-nx-surface border-t border-nx-border-strong px-3 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="max-w-md mx-auto grid grid-cols-2 gap-2">
        <NavLink
          to="/preventa/inicio"
          className={`min-h-[48px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
            isRouteActive
              ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
              : 'bg-nx-surface text-nx-ink-2 hover:bg-nx-surface-2'
          }`}
        >
          <MapPinLine size={18} weight={isRouteActive ? 'fill' : 'regular'} />
          <span>Mi ruta</span>
        </NavLink>

        <NavLink
          to="/preventa/mis-pedidos"
          className={`min-h-[48px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors relative ${
            isOrdersActive
              ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
              : 'bg-nx-surface text-nx-ink-2 hover:bg-nx-surface-2'
          }`}
        >
          <Receipt size={18} weight={isOrdersActive ? 'fill' : 'regular'} />
          <span>Mis pedidos</span>
          {badgeCount > 0 && (
            <span
              className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold ${
                needsReviewCount > 0
                  ? 'bg-red-600 text-white'
                  : isOrdersActive
                    ? 'bg-amber-400 text-nx-ink'
                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
              }`}
            >
              {badgeCount}
            </span>
          )}
        </NavLink>
      </div>
    </nav>
  );
};
