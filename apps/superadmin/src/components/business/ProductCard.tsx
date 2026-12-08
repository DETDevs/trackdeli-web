import React from 'react';
import {
  Gear,
  ClockCounterClockwise,
  Plus,
  CreditCard,
  WarningCircle,
} from '@phosphor-icons/react';
import { Badge } from '../ui/Badge';
import { formatDateShort } from '../../utils/format';
import { BusinessProductType } from '../../hooks/useBusinessProducts';

interface ProductCardProps {
  productType: BusinessProductType;
  title: string;
  subtitle: string;
  activateButtonLabel?: string;
  icon: React.ReactNode;
  iconActiveThemeClass: string;
  isActive: boolean;
  autoRenew?: boolean;
  renewalCanceledAt?: string | null;
  coverageEndDate?: string | null;
  activatedAt?: string | null;
  deactivatedAt?: string | null;
  inactiveDescription: string;
  isMembershipProduct?: boolean;
  onAuditClick: () => void;
  onConfigureClick: () => void;
  onDeactivateClick?: () => void;
  onCancelRenewalClick?: () => void;
  onDeactivateNowClick?: () => void;
  onActivateClick?: () => void;
  onRegisterPaymentClick?: () => void;
  children?: React.ReactNode;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  productType,
  title,
  subtitle,
  activateButtonLabel,
  icon,
  iconActiveThemeClass,
  isActive,
  autoRenew = true,
  renewalCanceledAt,
  coverageEndDate,
  activatedAt,
  deactivatedAt,
  inactiveDescription,
  isMembershipProduct = false,
  onAuditClick,
  onConfigureClick,
  onDeactivateClick,
  onCancelRenewalClick,
  onDeactivateNowClick,
  onActivateClick,
  onRegisterPaymentClick,
  children,
}) => {
  const isCanceledRenewal = isActive && isMembershipProduct && autoRenew === false;

  return (
    <div
      className={`p-4 sm:p-6 rounded-2xl border transition-all flex flex-col justify-between h-full ${
        isActive
          ? isCanceledRenewal
            ? 'border-amber-200/80 dark:border-amber-800/60 bg-nx-surface shadow-2xs hover:shadow-xs'
            : 'border-nx-border bg-nx-surface shadow-2xs hover:shadow-xs'
          : 'border-dashed border-nx-border-strong bg-nx-surface-2/60'
      }`}
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                isActive
                  ? iconActiveThemeClass
                  : 'bg-nx-surface-2 text-nx-ink-3 border border-nx-border'
              }`}
            >
              {icon}
            </div>
            <div className="min-w-0">
              <h4 className="font-semibold text-sm text-nx-ink leading-tight truncate">
                {title}
              </h4>
              <p className="text-xs text-nx-ink-3 mt-0.5 line-clamp-1">{subtitle}</p>
            </div>
          </div>

          {isActive ? (
            isCanceledRenewal ? (
              <Badge variant="warning" dot size="sm" className="shrink-0">
                Activo — no se renovará
              </Badge>
            ) : (
              <Badge variant="success" dot size="sm" className="shrink-0">
                Activo
              </Badge>
            )
          ) : (
            <Badge variant="neutral" dot size="sm" className="shrink-0">
              Inactivo
            </Badge>
          )}
        </div>

        {/* Date and Details / Inactive notice */}
        <div className="space-y-2.5 pt-1 text-xs">
          <div className="flex items-center justify-between gap-1 flex-wrap text-xs text-nx-ink-3 pb-1.5 border-b border-nx-border">
            <span className="font-medium text-nx-ink-2">
              {isActive
                ? isCanceledRenewal && coverageEndDate
                  ? 'Vence el'
                  : 'Fecha de activación'
                : deactivatedAt
                ? 'Última baja / vencimiento'
                : activatedAt
                ? 'Última activación'
                : 'Fecha de activación'}
            </span>
            <span
              className={`font-semibold ${
                !isActive && deactivatedAt
                  ? 'text-amber-800 dark:text-amber-200'
                  : isCanceledRenewal
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-nx-ink'
              }`}
            >
              {isActive
                ? isCanceledRenewal && coverageEndDate
                  ? formatDateShort(coverageEndDate)
                  : activatedAt
                  ? formatDateShort(activatedAt)
                  : 'Activado'
                : deactivatedAt
                ? formatDateShort(deactivatedAt)
                : activatedAt
                ? formatDateShort(activatedAt)
                : 'Sin contratar'}
            </span>
          </div>

          {isCanceledRenewal && (
            <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <WarningCircle size={16} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-semibold">
                  Renovación cancelada{renewalCanceledAt ? ` (${formatDateShort(renewalCanceledAt)})` : ''}:
                </span>{' '}
                El servicio seguirá activo hasta el{' '}
                <strong>{coverageEndDate ? formatDateShort(coverageEndDate) : 'fin del período'}</strong>. Para reactivar la renovación, registra un nuevo pago.
              </div>
            </div>
          )}

          {isActive ? (
            children
          ) : (
            <div className="p-3.5 rounded-xl bg-nx-surface-2/70 border border-nx-border text-nx-ink-2 text-xs leading-relaxed min-h-[64px] flex flex-col justify-center space-y-2">
              <p>{inactiveDescription}</p>
              {isMembershipProduct && (
                <div className="flex items-center gap-1.5 text-xs font-medium text-nx-accent-ink bg-nx-accent-soft px-2.5 py-1 rounded-lg border border-nx-accent-border w-fit">
                  <CreditCard size={13} weight="duotone" className="shrink-0" />
                  <span>Se activa al registrar un pago de membresía</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="pt-4 mt-5 border-t border-nx-border space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onAuditClick}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 -ml-1 rounded-lg text-xs font-medium text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ClockCounterClockwise size={14} />
            <span>Auditoría</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {isActive ? (
              isMembershipProduct ? (
                <>
                  <button
                    type="button"
                    onClick={onConfigureClick}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium text-nx-ink-2 bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
                  >
                    <Gear size={13} />
                    <span>Configurar</span>
                  </button>

                  {autoRenew === false ? (
                    <button
                      type="button"
                      onClick={onRegisterPaymentClick}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
                    >
                      <CreditCard size={13} weight="bold" />
                      <span>Renovar pago</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onCancelRenewalClick}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-medium text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100/80 dark:hover:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/60 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Cancelar renovación</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onConfigureClick}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium text-nx-ink-2 bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
                  >
                    <Gear size={13} />
                    <span>Configurar</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDeactivateClick}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-medium text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100/80 dark:hover:bg-red-950/60 border border-red-200/60 dark:border-red-800/60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Desactivar</span>
                  </button>
                </>
              )
            ) : isMembershipProduct ? (
              <button
                id={`btn-register-payment-${productType.toLowerCase()}`}
                data-testid={`btn-register-payment-${productType.toLowerCase()}`}
                type="button"
                onClick={onRegisterPaymentClick}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-xs font-medium text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <CreditCard size={13} weight="bold" />
                <span>Registrar pago</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onActivateClick}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-xs font-medium text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <Plus size={13} weight="bold" />
                <span>{activateButtonLabel || `Activar ${title}`}</span>
              </button>
            )}
          </div>
        </div>

        {isActive && isMembershipProduct && (
          <div className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={onDeactivateNowClick}
              className="text-xs text-nx-ink-3 hover:text-red-600 dark:hover:text-red-300 transition-colors cursor-pointer underline-offset-2 hover:underline"
            >
              Desactivar ahora (corte inmediato)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
