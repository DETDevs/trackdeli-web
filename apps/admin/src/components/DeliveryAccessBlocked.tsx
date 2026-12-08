import React from 'react';
import {
  Storefront,
  SignOut,
  WhatsappLogo,
  LockKey,
} from '@phosphor-icons/react';

interface DeliveryAccessBlockedProps {
  businessName?: string;
  onLogout: () => void;
}

export const DeliveryAccessBlocked: React.FC<DeliveryAccessBlockedProps> = ({
  businessName,
  onLogout,
}) => {
  const whatsappUrl = `https://wa.me/50588068133?text=${encodeURIComponent(
    `Hola, deseo activar los servicios de mi negocio (${businessName || 'mi negocio'}) en TrackDeli.`
  )}`;

  return (
    <div className="min-h-screen bg-nx-bg flex flex-col items-center justify-center p-4 sm:p-6 select-none">
      {/* Brand Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="w-9 h-9 bg-nx-btn-primary-bg text-nx-btn-primary-ink rounded-lg flex items-center justify-center font-bold text-sm shadow-xs">
          TD
        </div>
        <div className="font-semibold text-base text-nx-ink tracking-tight">TrackDeli</div>
      </div>

      {/* Main Alert Card */}
      <div className="max-w-md w-full bg-nx-surface rounded-2xl border border-nx-border shadow-xl shadow-gray-200/50 p-6 sm:p-8 text-center space-y-5">
        {/* Icon & Status Badge */}
        <div className="relative inline-flex items-center justify-center mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-300 shadow-xs">
            <Storefront size={34} weight="duotone" />
          </div>
          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center text-xs shadow-xs border-2 border-white">
            <LockKey size={12} weight="bold" />
          </div>
        </div>

        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/60 dark:border-amber-800/60 mb-2.5 uppercase tracking-wide">
            Panel restringido
          </span>
          <h2 className="text-lg sm:text-xl font-bold text-nx-ink tracking-tight">
            Servicio no habilitado
          </h2>
          {businessName && (
            <p className="text-xs text-nx-ink-2 font-medium mt-1">
              Negocio: <span className="text-nx-ink font-semibold">{businessName}</span>
            </p>
          )}
        </div>

        {/* Informative message */}
        <div className="p-4 rounded-xl bg-nx-surface-2/80 border border-nx-border text-xs text-nx-ink-2 leading-relaxed text-left">
          Tu negocio no tiene un servicio activo (Delivery o POS) en esta plataforma web. Contacta a soporte para activar o renovar la membresía de tu negocio.
        </div>

        {/* Actions */}
        <div className="space-y-2.5 pt-2">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nx-accent hover:bg-nx-accent-hover text-white text-xs font-semibold rounded-xl transition-colors shadow-xs"
          >
            <WhatsappLogo size={16} weight="fill" />
            <span>Solicitar activación de servicios</span>
          </a>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nx-surface-2 hover:bg-nx-border text-nx-ink-2 text-xs font-medium rounded-xl transition-colors cursor-pointer"
          >
            <SignOut size={16} weight="regular" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {/* Footer */}
      <p className="text-xs text-nx-ink-3 mt-8">
        TrackDeli · Plataforma para Negocios
      </p>
    </div>
  );
};
