import React, { useEffect, useState } from 'react';
import {
  DotsThreeVertical,
  Plus,
  ClockCounterClockwise,
} from '@phosphor-icons/react';
import {
  useBusinessProducts,
  BusinessProductType,
  ProductBillingMode,
  ProductBillingSummary,
  getCobrosVerticalLabel,
} from '../../hooks/useBusinessProducts';
import { useBusinessMemberships } from '../../hooks/useMemberships';
import { BusinessAccountType, BusinessType } from '../../hooks/useBusinesses';
import { ActivateProductModal } from '../modals/ActivateProductModal';
import { DeactivateProductModal } from '../modals/DeactivateProductModal';
import { ProductAuditLogModal } from '../modals/ProductAuditLogModal';
import { CancelRenewalModal } from '../modals/CancelRenewalModal';
import { DeactivateNowModal } from '../modals/DeactivateNowModal';
import { formatDateShort } from '../../utils/format';
import { formatDateClean } from '../../utils/membershipDates';

function getOwnBillingBadge(status?: string | null): {
  label: string;
  className: string;
  dotClass: string;
} | null {
  switch ((status || '').toUpperCase()) {
    case 'VIGENTE':
      return {
        label: 'Vigente',
        className: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60',
        dotClass: 'bg-emerald-500',
      };
    case 'POR_VENCER':
      return {
        label: 'Por vencer',
        className: 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/60',
        dotClass: 'bg-amber-500',
      };
    case 'EN_GRACIA':
      return {
        label: 'En gracia',
        className: 'bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-800/60',
        dotClass: 'bg-orange-500',
      };
    case 'VENCIDO':
      return {
        label: 'Vencido',
        className: 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800/60',
        dotClass: 'bg-red-500',
      };
    default:
      return null;
  }
}

interface BusinessProductsSectionProps {
  businessId: string;
  businessName: string;
  accountType?: BusinessAccountType;
  businessType?: BusinessType;
  businessAnchorDay?: number | null;
  businessCommissionRate?: number;
  businessAltCommissionRate?: number;
  businessAltCommissionDistanceKm?: number;
  businessDispatchTimeoutMin?: number;
  salonProfile?: 'RESTAURANTE' | 'TALLER' | null;
  maxDevices?: number | null;
  activeDevices?: number;
  onRegisterPaymentClick?: (productType: BusinessProductType) => void;
}

export const BusinessProductsSection: React.FC<BusinessProductsSectionProps> = ({
  businessId,
  businessName,
  accountType = 'CLIENTE',
  businessType = 'NEGOCIO',
  businessAnchorDay = null,
  businessCommissionRate,
  businessAltCommissionRate,
  businessAltCommissionDistanceKm,
  businessDispatchTimeoutMin,
  salonProfile,
  maxDevices,
  activeDevices,
  onRegisterPaymentClick,
}) => {
  const { data: productsData, isLoading } = useBusinessProducts(businessId);
  const { data: memberships = [] } = useBusinessMemberships(businessId);

  const [openMenuType, setOpenMenuType] = useState<BusinessProductType | null>(null);

  useEffect(() => {
    if (!openMenuType) return;
    const close = () => setOpenMenuType(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [openMenuType]);

  const [activeModal, setActiveModal] = useState<{
    isOpen: boolean;
    productType: BusinessProductType;
    isCurrentlyActive: boolean;
  } | null>(null);

  const [deactivateModal, setDeactivateModal] = useState<{
    isOpen: boolean;
    productType: BusinessProductType;
  } | null>(null);

  const [cancelRenewalModal, setCancelRenewalModal] = useState<{
    isOpen: boolean;
    productType: BusinessProductType;
    coverageEndDate?: string | null;
  } | null>(null);

  const [deactivateNowModal, setDeactivateNowModal] = useState<{
    isOpen: boolean;
    productType: BusinessProductType;
    isTrial?: boolean;
  } | null>(null);

  const [auditLogModal, setAuditLogModal] = useState<{
    isOpen: boolean;
    productType: BusinessProductType;
  } | null>(null);

  const getProductCoverageEndDate = (type: BusinessProductType): string | null => {
    const sub = productsData?.products?.[type] as any;
    if (sub?.billingMode === 'OWN_PERIOD' && (sub?.billing?.dueDate || sub?.ownPeriodEnd)) {
      return sub.billing?.dueDate || sub.ownPeriodEnd;
    }
    const activeForProduct = memberships.find((m) => {
      if (m.status !== 'ACTIVE' || m.productType) return false;
      const end = new Date(m.endDate);
      if (end < new Date()) return false;
      if (!m.products || m.products.length === 0) return true;
      return m.products.some((p) => p.productType === type);
    });
    const businessOnly = memberships.filter((m) => !m.productType);
    return activeForProduct?.endDate || (businessOnly.length > 0 ? businessOnly[0].endDate : null);
  };

  const deliverySub = productsData?.products?.DELIVERY;
  const posSub = productsData?.products?.POS;
  const carteraSub = productsData?.products?.CARTERA_COBRO;
  const citasSub = productsData?.products?.CITAS;
  const preventaSub = productsData?.products?.PREVENTA;
  const cobrosSub = productsData?.products?.COBROS;

  const isNonBilling = accountType === 'DEMO' || accountType === 'INTERNO';

  const isContractedOwnPeriod = (sub?: {
    status?: string;
    billingMode?: ProductBillingMode;
    isTrial?: boolean;
    activatedAt?: string | null;
    deactivatedAt?: string | null;
    billing?: ProductBillingSummary;
  }): boolean => {
    if (!sub) return false;
    if (sub.status === 'ACTIVE') return true;
    return (
      !isNonBilling &&
      (sub.billingMode === 'OWN_PERIOD' || Boolean(sub.isTrial)) &&
      Boolean(sub.activatedAt) &&
      !sub.deactivatedAt &&
      Boolean(sub.billing?.dueDate || sub.billing?.trialEndsAt)
    );
  };

  // Orden fijo 331b: Sistema POS, Finanzas, Delivery, Citas, Preventa
  const allProductDefs: Array<{
    type: BusinessProductType;
    label: string;
    shortAddLabel: string;
    isActive: boolean;
    isEffectivelyActive: boolean;
    billingMode: ProductBillingMode;
    isTrial: boolean;
    trialEndsAt?: string | null;
    trialDaysLeft?: number | null;
    trialUsedAt?: string | null;
    firstActivatedAt?: string | null;
    ownPeriodStart?: string | null;
    ownDueDate?: string | null;
    ownBillingAnchorDay?: number | null;
    ownStatus?: string | null;
    activatedAt?: string | null;
    autoRenew: boolean;
    isMembershipProduct: boolean;
    detail: string;
    feeLabel: string;
  }> = [
    {
      type: 'POS',
      label: 'Sistema POS',
      shortAddLabel: 'Sistema POS',
      isActive: posSub?.status === 'ACTIVE',
      isEffectivelyActive: posSub?.status === 'ACTIVE',
      billingMode: 'WITH_MEMBERSHIP',
      isTrial: false,
      firstActivatedAt: posSub?.firstActivatedAt ?? posSub?.activatedAt,
      activatedAt: posSub?.activatedAt,
      autoRenew: posSub?.autoRenew ?? true,
      isMembershipProduct: true,
      detail: [
        posSub?.posVertical === 'RETAIL' ? 'Retail' : 'Restaurante',
        salonProfile === 'TALLER' || posSub?.salonProfile === 'TALLER' ? 'Taller' : null,
        maxDevices === null || (maxDevices === undefined && posSub?.maxDevices === null)
          ? 'Computadoras ilimitadas'
          : `${activeDevices ?? 0}/${maxDevices ?? posSub?.maxDevices ?? 1} computadoras`,
      ]
        .filter(Boolean)
        .join(' · '),
      feeLabel: isNonBilling
        ? 'Sin cobro'
        : posSub?.posMonthlyFee
        ? `$${Number(posSub.posMonthlyFee).toFixed(2)} / mes`
        : 'Sin cuota fija',
    },
    {
      type: 'CARTERA_COBRO',
      label: 'Finanzas',
      shortAddLabel: 'Finanzas',
      isActive: isContractedOwnPeriod(carteraSub),
      isEffectivelyActive: carteraSub?.status === 'ACTIVE',
      billingMode: carteraSub?.billingMode || 'WITH_MEMBERSHIP',
      isTrial: Boolean(carteraSub?.isTrial || carteraSub?.billing?.isTrial),
      trialEndsAt: carteraSub?.trialEndsAt || carteraSub?.billing?.trialEndsAt || null,
      trialDaysLeft: carteraSub?.trialDaysLeft ?? carteraSub?.billing?.trialDaysLeft ?? null,
      trialUsedAt: carteraSub?.trialUsedAt ?? null,
      firstActivatedAt: carteraSub?.firstActivatedAt ?? carteraSub?.activatedAt,
      ownPeriodStart: carteraSub?.ownPeriodStart || carteraSub?.billing?.periodStart,
      ownDueDate: carteraSub?.billing?.dueDate || carteraSub?.ownPeriodEnd,
      ownBillingAnchorDay:
        carteraSub?.billing?.billingAnchorDay ?? carteraSub?.ownBillingAnchorDay ?? null,
      ownStatus: carteraSub?.billing?.status ?? null,
      activatedAt: carteraSub?.activatedAt,
      autoRenew: carteraSub?.autoRenew ?? true,
      isMembershipProduct: true,
      detail: 'Cuentas por pagar, gastos y cartera de cobro',
      feeLabel: isNonBilling
        ? 'Sin cobro'
        : carteraSub?.carteraMonthlyFee
        ? `$${Number(carteraSub.carteraMonthlyFee).toFixed(2)} / mes`
        : 'Sin cuota fija',
    },
    {
      type: 'DELIVERY',
      label: 'Delivery',
      shortAddLabel: 'Delivery',
      isActive: isContractedOwnPeriod(deliverySub),
      isEffectivelyActive: deliverySub?.status === 'ACTIVE',
      billingMode: deliverySub?.billingMode || 'WITH_MEMBERSHIP',
      isTrial: Boolean(deliverySub?.isTrial || deliverySub?.billing?.isTrial),
      trialEndsAt: deliverySub?.trialEndsAt || deliverySub?.billing?.trialEndsAt || null,
      trialDaysLeft: deliverySub?.trialDaysLeft ?? deliverySub?.billing?.trialDaysLeft ?? null,
      trialUsedAt: deliverySub?.trialUsedAt ?? null,
      firstActivatedAt: deliverySub?.firstActivatedAt ?? deliverySub?.activatedAt,
      ownPeriodStart: deliverySub?.ownPeriodStart || deliverySub?.billing?.periodStart,
      ownDueDate: deliverySub?.billing?.dueDate || deliverySub?.ownPeriodEnd,
      ownBillingAnchorDay:
        deliverySub?.billing?.billingAnchorDay ?? deliverySub?.ownBillingAnchorDay ?? null,
      ownStatus: deliverySub?.billing?.status ?? null,
      activatedAt: deliverySub?.activatedAt,
      autoRenew: deliverySub?.autoRenew ?? true,
      isMembershipProduct: businessType !== 'EMPRESA_RIDERS',
      detail:
        businessType === 'EMPRESA_RIDERS'
          ? `Comisión ${Math.round(((deliverySub?.commissionRate ?? businessCommissionRate ?? 0.15) as number) * 100)}%`
          : 'Despacho y reparto en moto',
      feeLabel: isNonBilling
        ? 'Sin cobro'
        : businessType === 'EMPRESA_RIDERS'
        ? 'Por comisión'
        : deliverySub?.deliveryMonthlyFee
        ? `$${Number(deliverySub.deliveryMonthlyFee).toFixed(2)} / mes`
        : 'Sin cuota fija',
    },
    {
      type: 'CITAS',
      label: 'Citas',
      shortAddLabel: 'Citas',
      isActive: isContractedOwnPeriod(citasSub),
      isEffectivelyActive: citasSub?.status === 'ACTIVE',
      billingMode: citasSub?.billingMode || 'WITH_MEMBERSHIP',
      isTrial: Boolean(citasSub?.isTrial || citasSub?.billing?.isTrial),
      trialEndsAt: citasSub?.trialEndsAt || citasSub?.billing?.trialEndsAt || null,
      trialDaysLeft: citasSub?.trialDaysLeft ?? citasSub?.billing?.trialDaysLeft ?? null,
      trialUsedAt: citasSub?.trialUsedAt ?? null,
      firstActivatedAt: citasSub?.firstActivatedAt ?? citasSub?.activatedAt,
      ownPeriodStart: citasSub?.ownPeriodStart || citasSub?.billing?.periodStart,
      ownDueDate: citasSub?.billing?.dueDate || citasSub?.ownPeriodEnd,
      ownBillingAnchorDay:
        citasSub?.billing?.billingAnchorDay ?? citasSub?.ownBillingAnchorDay ?? null,
      ownStatus: citasSub?.billing?.status ?? null,
      activatedAt: citasSub?.activatedAt,
      autoRenew: citasSub?.autoRenew ?? true,
      isMembershipProduct: true,
      detail: 'Reservas en línea y agenda',
      feeLabel: isNonBilling
        ? 'Sin cobro'
        : citasSub?.citasMonthlyFee
        ? `$${Number(citasSub.citasMonthlyFee).toFixed(2)} / mes`
        : 'Sin cuota fija',
    },
    {
      type: 'PREVENTA',
      label: 'Preventa',
      shortAddLabel: 'Preventa',
      isActive: isContractedOwnPeriod(preventaSub),
      isEffectivelyActive: preventaSub?.status === 'ACTIVE',
      billingMode: preventaSub?.billingMode || 'WITH_MEMBERSHIP',
      isTrial: Boolean(preventaSub?.isTrial || preventaSub?.billing?.isTrial),
      trialEndsAt: preventaSub?.trialEndsAt || preventaSub?.billing?.trialEndsAt || null,
      trialDaysLeft: preventaSub?.trialDaysLeft ?? preventaSub?.billing?.trialDaysLeft ?? null,
      trialUsedAt: preventaSub?.trialUsedAt ?? null,
      firstActivatedAt: preventaSub?.firstActivatedAt ?? preventaSub?.activatedAt,
      ownPeriodStart: preventaSub?.ownPeriodStart || preventaSub?.billing?.periodStart,
      ownDueDate: preventaSub?.billing?.dueDate || preventaSub?.ownPeriodEnd,
      ownBillingAnchorDay:
        preventaSub?.billing?.billingAnchorDay ?? preventaSub?.ownBillingAnchorDay ?? null,
      ownStatus: preventaSub?.billing?.status ?? null,
      activatedAt: preventaSub?.activatedAt,
      autoRenew: preventaSub?.autoRenew ?? true,
      isMembershipProduct: true,
      detail: `${preventaSub?.routeSellersUsed ?? 0} / ${preventaSub?.maxRouteSellers ?? 4} vendedores`,
      feeLabel: isNonBilling
        ? `$${Number(preventaSub?.preventaMonthlyFee ?? 30).toFixed(2)} / mes · Sin cobro`
        : `$${Number(preventaSub?.preventaMonthlyFee ?? 30).toFixed(2)} / mes`,
    },
    {
      type: 'COBROS',
      label: 'NEXOL Cobros',
      shortAddLabel: 'NEXOL Cobros',
      isActive: isContractedOwnPeriod(cobrosSub),
      isEffectivelyActive: cobrosSub?.status === 'ACTIVE',
      billingMode: cobrosSub?.billingMode || 'WITH_MEMBERSHIP',
      isTrial: Boolean(cobrosSub?.isTrial || cobrosSub?.billing?.isTrial),
      trialEndsAt: cobrosSub?.trialEndsAt || cobrosSub?.billing?.trialEndsAt || null,
      trialDaysLeft: cobrosSub?.trialDaysLeft ?? cobrosSub?.billing?.trialDaysLeft ?? null,
      trialUsedAt: cobrosSub?.trialUsedAt ?? null,
      firstActivatedAt: cobrosSub?.firstActivatedAt ?? cobrosSub?.activatedAt,
      ownPeriodStart: cobrosSub?.ownPeriodStart || cobrosSub?.billing?.periodStart,
      ownDueDate: cobrosSub?.billing?.dueDate || cobrosSub?.ownPeriodEnd,
      ownBillingAnchorDay:
        cobrosSub?.billing?.billingAnchorDay ?? cobrosSub?.ownBillingAnchorDay ?? null,
      ownStatus: cobrosSub?.billing?.status ?? null,
      activatedAt: cobrosSub?.activatedAt,
      autoRenew: cobrosSub?.autoRenew ?? true,
      isMembershipProduct: true,
      detail: [
        getCobrosVerticalLabel(cobrosSub?.cobrosVertical),
        `${cobrosSub?.maxDevices ?? 1} ${
          (cobrosSub?.maxDevices ?? 1) === 1 ? 'computadora' : 'computadoras'
        }`,
        cobrosSub?.offlineLoginEnabled === false
          ? 'Sin acceso offline'
          : `Offline ${cobrosSub?.maxOfflineDays ?? 3} d`,
      ].join(' · '),
      feeLabel: isNonBilling
        ? 'Sin cobro'
        : cobrosSub?.cobrosMonthlyFee
        ? `$${Number(cobrosSub.cobrosMonthlyFee).toFixed(2)} / mes`
        : 'Sin cuota fija',
    },
  ];

  const contracted = allProductDefs.filter((p) => p.isActive);
  const uncontracted = allProductDefs.filter((p) => !p.isActive);

  return (
    <div className="bg-nx-surface rounded-xl border border-nx-border p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-nx-ink">Productos contratados</h3>
          <p className="text-[13px] text-nx-ink-2 mt-0.5">
            Módulos activos en este negocio y sus tarifas vigentes
          </p>
        </div>
        {isLoading && <span className="text-xs text-nx-ink-3">Sincronizando...</span>}
      </div>

      {contracted.length === 0 ? (
        <p className="text-xs text-nx-ink-2 py-2">
          Este negocio no tiene productos activos en este momento.
        </p>
      ) : (
        <div className="divide-y divide-nx-border border-t border-nx-border">
          {contracted.map((item) => {
            const isProductTrial = !isNonBilling && item.isTrial;
            const isTrialExpired =
              isProductTrial && (!item.isEffectivelyActive || (item.ownStatus || '').toUpperCase() === 'VENCIDO');
            const isOwnPeriod = !isNonBilling && !isProductTrial && item.billingMode === 'OWN_PERIOD';
            const ownBadge = isOwnPeriod ? getOwnBillingBadge(item.ownStatus) : null;
            const dotClass = isProductTrial
              ? isTrialExpired
                ? 'bg-red-500'
                : 'bg-purple-500'
              : ownBadge?.dotClass || 'bg-emerald-500';
            const firstStartDate = item.firstActivatedAt || item.activatedAt;
            const ownStartLabel = item.ownPeriodStart
              ? formatDateClean(item.ownPeriodStart)
              : firstStartDate
              ? formatDateShort(firstStartDate)
              : null;

            const trialDaysText =
              item.trialDaysLeft === null || item.trialDaysLeft === undefined
                ? null
                : item.trialDaysLeft === 0
                ? 'vence hoy'
                : item.trialDaysLeft === 1
                ? 'falta 1 día'
                : `faltan ${item.trialDaysLeft} días`;

            const secondLineText = isProductTrial
              ? isTrialExpired
                ? [
                    item.trialEndsAt ? `Terminó el ${formatDateClean(item.trialEndsAt)}` : 'Prueba vencida',
                    item.type === 'PREVENTA' || item.type === 'COBROS' ? item.detail : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : [
                    item.trialEndsAt ? `Termina el ${formatDateClean(item.trialEndsAt)}` : 'Prueba gratis',
                    trialDaysText,
                    item.type === 'PREVENTA' || item.type === 'COBROS' ? item.detail : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
              : isOwnPeriod
              ? [
                  ownStartLabel ? `Desde ${ownStartLabel}` : null,
                  item.ownDueDate ? `Vence ${formatDateClean(item.ownDueDate)}` : null,
                  item.ownBillingAnchorDay ? `Cobro el ${item.ownBillingAnchorDay}` : null,
                  item.type === 'PREVENTA' || item.type === 'COBROS' ? item.detail : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : [
                  firstStartDate ? `Desde ${formatDateShort(firstStartDate)}` : null,
                  isNonBilling
                    ? 'Sin cobro'
                    : !item.isMembershipProduct
                    ? item.detail
                    : 'Se cobra con la membresía',
                  item.type === 'PREVENTA' || item.type === 'POS' || item.type === 'COBROS'
                    ? item.detail
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ');

            return (
              <div
                key={item.type}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`w-2 h-2 rounded-full ${dotClass} shrink-0`} />
                    <span className="text-sm font-semibold text-nx-ink">{item.label}</span>
                    {isProductTrial && !isTrialExpired && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/60">
                        En prueba
                      </span>
                    )}
                    {isTrialExpired && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800/60">
                        Prueba vencida
                      </span>
                    )}
                    {ownBadge && (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${ownBadge.className}`}
                      >
                        {ownBadge.label}
                      </span>
                    )}
                    {!item.autoRenew && !isProductTrial && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                        Renovación cancelada
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-nx-ink-2">{secondLineText}</p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span className="text-xs sm:text-sm font-semibold text-nx-ink font-mono">
                    {isProductTrial ? 'Gratis (en prueba)' : item.feeLabel}
                  </span>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenuType((prev) => (prev === item.type ? null : item.type))
                      }
                      className="w-8 h-8 rounded-lg border border-nx-border-strong hover:bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center cursor-pointer"
                      title={`Acciones de ${item.label}`}
                      aria-label={`Acciones de ${item.label}`}
                    >
                      <DotsThreeVertical size={16} weight="bold" />
                    </button>

                    {openMenuType === item.type && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setOpenMenuType(null)}
                        />
                        <div className="absolute right-0 mt-1 w-56 rounded-xl bg-nx-surface shadow-lg border border-nx-border py-1.5 z-50 text-left">
                          {!isNonBilling && item.isMembershipProduct && onRegisterPaymentClick && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuType(null);
                                onRegisterPaymentClick(item.type);
                              }}
                              className="w-full text-left px-3 py-2 text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
                            >
                              Registrar pago
                            </button>
                          )}
                          {!isProductTrial && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuType(null);
                                setActiveModal({
                                  isOpen: true,
                                  productType: item.type,
                                  isCurrentlyActive: true,
                                });
                              }}
                              className="w-full text-left px-3 py-2 text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
                            >
                              {item.type === 'PREVENTA'
                                ? 'Cambiar tarifa o cupo'
                                : isOwnPeriod
                                ? 'Cambiar tarifa'
                                : 'Configurar'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuType(null);
                              setAuditLogModal({ isOpen: true, productType: item.type });
                            }}
                            className="w-full text-left px-3 py-2 text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
                          >
                            Auditoría
                          </button>
                          {item.isMembershipProduct &&
                            item.autoRenew &&
                            !isNonBilling &&
                            !isProductTrial &&
                            item.isEffectivelyActive && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuType(null);
                                  setCancelRenewalModal({
                                    isOpen: true,
                                    productType: item.type,
                                    coverageEndDate: getProductCoverageEndDate(item.type),
                                  });
                                }}
                                className="w-full text-left px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/60 cursor-pointer"
                              >
                                Cancelar renovación
                              </button>
                            )}
                          <div className="my-1 border-t border-nx-border" />
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuType(null);
                              if (isProductTrial && !isTrialExpired) {
                                setDeactivateNowModal({
                                  isOpen: true,
                                  productType: item.type,
                                  isTrial: true,
                                });
                              } else if (item.isMembershipProduct) {
                                setDeactivateNowModal({ isOpen: true, productType: item.type });
                              } else {
                                setDeactivateModal({ isOpen: true, productType: item.type });
                              }
                            }}
                            className="w-full text-left px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 cursor-pointer"
                          >
                            {isProductTrial && !isTrialExpired ? 'Terminar prueba' : 'Desactivar ahora'}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* No contratados como botones "+ Producto" que abren "Agregar <producto>" */}
      {uncontracted.length > 0 && (
        <div className="pt-3 border-t border-nx-border space-y-2.5">
          <p className="text-[13px] font-medium text-nx-ink-2">No contratados</p>
          <div className="flex flex-wrap items-center gap-2">
            {uncontracted.map((item) => (
              <div
                key={item.type}
                className="inline-flex items-center rounded-lg border border-nx-border-strong bg-nx-surface overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveModal({
                      isOpen: true,
                      productType: item.type,
                      isCurrentlyActive: false,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
                  title={`Agregar ${item.shortAddLabel}`}
                >
                  <Plus size={13} weight="bold" />
                  <span>{item.shortAddLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuditLogModal({ isOpen: true, productType: item.type })}
                  className="px-2 py-1.5 border-l border-nx-border-strong text-xs text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 inline-flex items-center gap-1 cursor-pointer"
                  title={`Auditoría de ${item.label}`}
                >
                  <ClockCounterClockwise size={13} />
                  <span>Auditoría</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeModal?.isOpen && (
        <ActivateProductModal
          isOpen={activeModal.isOpen}
          onClose={() => setActiveModal(null)}
          businessId={businessId}
          businessName={businessName}
          accountType={accountType}
          businessAnchorDay={businessAnchorDay}
          productType={activeModal.productType}
          isCurrentlyActive={activeModal.isCurrentlyActive}
          onOfferFirstPayment={onRegisterPaymentClick}
          currentDeliveryConfig={{
            businessType,
            deliveryMonthlyFee: deliverySub?.deliveryMonthlyFee,
            commissionRate: deliverySub?.commissionRate ?? businessCommissionRate,
            altCommissionRate: deliverySub?.altCommissionRate ?? businessAltCommissionRate,
            altCommissionDistanceKm:
              deliverySub?.altCommissionDistanceKm ?? businessAltCommissionDistanceKm,
            dispatchTimeoutMin:
              deliverySub?.dispatchTimeoutMin ?? businessDispatchTimeoutMin,
          }}
          currentPosConfig={{
            posVertical: posSub?.posVertical,
            posMonthlyFee: posSub?.posMonthlyFee,
          }}
          currentCarteraConfig={{
            carteraMonthlyFee: carteraSub?.carteraMonthlyFee,
          }}
          currentCitasConfig={{
            citasMonthlyFee: citasSub?.citasMonthlyFee,
          }}
          currentPreventaConfig={{
            preventaMonthlyFee: preventaSub?.preventaMonthlyFee,
            maxRouteSellers: preventaSub?.maxRouteSellers,
            billingMode: preventaSub?.billingMode,
          }}
          currentCobrosConfig={{
            cobrosVertical: cobrosSub?.cobrosVertical,
            cobrosMonthlyFee: cobrosSub?.cobrosMonthlyFee,
            maxDevices: cobrosSub?.maxDevices,
            offlineLoginEnabled: cobrosSub?.offlineLoginEnabled,
            maxOfflineDays: cobrosSub?.maxOfflineDays,
            billingMode: cobrosSub?.billingMode,
          }}
        />
      )}

      {deactivateModal?.isOpen && (
        <DeactivateProductModal
          isOpen={deactivateModal.isOpen}
          onClose={() => setDeactivateModal(null)}
          businessId={businessId}
          businessName={businessName}
          productType={deactivateModal.productType}
        />
      )}

      {cancelRenewalModal?.isOpen && (
        <CancelRenewalModal
          isOpen={cancelRenewalModal.isOpen}
          onClose={() => setCancelRenewalModal(null)}
          businessId={businessId}
          businessName={businessName}
          productType={cancelRenewalModal.productType}
          coverageEndDate={cancelRenewalModal.coverageEndDate}
        />
      )}

      {deactivateNowModal?.isOpen && (
        <DeactivateNowModal
          isOpen={deactivateNowModal.isOpen}
          onClose={() => setDeactivateNowModal(null)}
          businessId={businessId}
          businessName={businessName}
          productType={deactivateNowModal.productType}
          isTrial={deactivateNowModal.isTrial}
        />
      )}

      {auditLogModal?.isOpen && (
        <ProductAuditLogModal
          isOpen={auditLogModal.isOpen}
          onClose={() => setAuditLogModal(null)}
          businessId={businessId}
          businessName={businessName}
          productType={auditLogModal.productType}
        />
      )}
    </div>
  );
};
