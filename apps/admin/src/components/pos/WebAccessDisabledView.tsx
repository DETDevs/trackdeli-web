import React from 'react';
import { LockKey, Globe, SignOut, ArrowLeft } from '@phosphor-icons/react';
import { NavLink } from 'react-router-dom';

interface WebAccessDisabledViewProps {
  isFullScreen?: boolean;
  hasDelivery?: boolean;
  onLogout?: () => void;
}

export const WebAccessDisabledView: React.FC<WebAccessDisabledViewProps> = ({
  isFullScreen = false,
  hasDelivery = false,
  onLogout,
}) => {
  const cardContent = (
    <div className="max-w-md w-full bg-nx-surface rounded-2xl border border-nx-border shadow-xl shadow-gray-200/40 p-6 sm:p-8 text-center space-y-5">
      {/* Icon & Badge */}
      <div className="relative inline-flex items-center justify-center mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-300 shadow-xs">
          <Globe size={32} weight="duotone" />
        </div>
        <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center text-xs shadow-xs border-2 border-white">
          <LockKey size={12} weight="bold" />
        </div>
      </div>

      <div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/60 dark:border-amber-800/60 mb-2 uppercase tracking-wide">
          Acceso no incluido
        </span>
        <h2 className="text-lg sm:text-xl font-bold text-nx-ink tracking-tight">
          Acceso web no habilitado
        </h2>
      </div>

      {/* Mensaje exacto requerido */}
      <div className="p-4 rounded-xl bg-nx-surface-2/80 border border-nx-border text-sm text-nx-ink-2 leading-relaxed text-center font-medium">
        Tu plan no incluye el acceso web. Pedile al administrador de tu negocio que lo active.
      </div>

      {/* Acciones */}
      <div className="space-y-2.5 pt-2">
        {hasDelivery && (
          <NavLink
            to="/dashboard"
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold rounded-xl transition-colors shadow-xs"
          >
            <ArrowLeft size={16} weight="bold" />
            <span>Ir al panel de Delivery</span>
          </NavLink>
        )}

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nx-surface-2 hover:bg-nx-border text-nx-ink-2 text-xs font-medium rounded-xl transition-colors cursor-pointer"
          >
            <SignOut size={16} weight="regular" />
            <span>Cerrar sesión</span>
          </button>
        )}
      </div>
    </div>
  );

  if (isFullScreen) {
    return (
      <div className="min-h-screen bg-nx-bg flex flex-col items-center justify-center p-4 sm:p-6 select-none">
        {/* Brand Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-9 h-9 bg-nx-btn-primary-bg text-nx-btn-primary-ink rounded-lg flex items-center justify-center font-bold text-sm shadow-xs">
            TD
          </div>
          <div className="font-semibold text-base text-nx-ink tracking-tight">TrackDeli</div>
        </div>

        {cardContent}

        <p className="text-xs text-nx-ink-3 mt-8">
          TrackDeli · Plataforma para Negocios
        </p>
      </div>
    );
  }

  return (
    <div className="py-12 px-4 flex items-center justify-center">
      {cardContent}
    </div>
  );
};
