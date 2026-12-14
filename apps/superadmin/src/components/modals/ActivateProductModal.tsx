import React, { useState, useEffect, useMemo } from 'react';
import { format } from 'date-fns';
import {
  Motorcycle,
  Storefront,
  Coins,
  Receipt,
  ForkKnife,
  ShoppingBag,
  Sparkle,
  Wallet,
  CalendarBlank,
  CheckCircle,
  WarningCircle,
  CreditCard,
  GraduationCap,
  Drop,
  Buildings,
} from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import {
  useActivateProduct,
  useAddProduct,
  useUpdateProductConfig,
  BusinessProductType,
  PosVertical,
  CobrosVertical,
  ProductBillingMode,
  AddProductResponse,
  getProductShortLabel,
} from '../../hooks/useBusinessProducts';
import { BusinessAccountType, BusinessType } from '../../hooks/useBusinesses';
import { getApiErrorMessage } from '../../hooks/useCommercial';
import {
  calculateDueDateFromAnchor,
  formatDateClean,
  parseDateClean,
} from '../../utils/membershipDates';

interface ActivateProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
  accountType?: BusinessAccountType;
  businessAnchorDay?: number | null;
  productType: BusinessProductType;
  isCurrentlyActive?: boolean;
  onOfferFirstPayment?: (productType: BusinessProductType) => void;
  currentDeliveryConfig?: {
    businessType?: BusinessType;
    deliveryMonthlyFee?: number | null;
    commissionRate?: number;
    altCommissionRate?: number;
    altCommissionDistanceKm?: number;
    dispatchTimeoutMin?: number;
  };
  currentPosConfig?: {
    posVertical?: PosVertical | null;
    posMonthlyFee?: number | null;
  };
  currentCarteraConfig?: {
    carteraMonthlyFee?: number | null;
  };
  currentCitasConfig?: {
    citasMonthlyFee?: number | null;
  };
  currentPreventaConfig?: {
    preventaMonthlyFee?: number | null;
    maxRouteSellers?: number | null;
    billingMode?: ProductBillingMode;
  };
  currentCobrosConfig?: {
    cobrosVertical?: CobrosVertical | null;
    cobrosMonthlyFee?: number | null;
    maxDevices?: number | null;
    offlineLoginEnabled?: boolean;
    maxOfflineDays?: number | null;
    billingMode?: ProductBillingMode;
  };
}

export const ActivateProductModal: React.FC<ActivateProductModalProps> = ({
  isOpen,
  onClose,
  businessId,
  businessName,
  accountType = 'CLIENTE',
  businessAnchorDay = null,
  productType,
  isCurrentlyActive = false,
  onOfferFirstPayment,
  currentDeliveryConfig,
  currentPosConfig,
  currentCarteraConfig,
  currentCitasConfig,
  currentPreventaConfig,
  currentCobrosConfig,
}) => {
  const activateMutation = useActivateProduct();
  const addProductMutation = useAddProduct();
  const updateConfigMutation = useUpdateProductConfig();

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const isNonBilling = accountType === 'DEMO' || accountType === 'INTERNO';

  const [businessType, setBusinessType] = useState<BusinessType>('NEGOCIO');
  const [deliveryMonthlyFee, setDeliveryMonthlyFee] = useState('');
  const [commissionRate, setCommissionRate] = useState('15');
  const [altCommissionRate, setAltCommissionRate] = useState('12');
  const [altCommissionDistanceKm, setAltCommissionDistanceKm] = useState('40');
  const [dispatchTimeoutMin, setDispatchTimeoutMin] = useState('3');

  const [posVertical, setPosVertical] = useState<PosVertical>('RESTAURANTE');
  const [posMonthlyFee, setPosMonthlyFee] = useState('');

  const [carteraMonthlyFee, setCarteraMonthlyFee] = useState('');
  const [citasMonthlyFee, setCitasMonthlyFee] = useState('');
  const [preventaMonthlyFee, setPreventaMonthlyFee] = useState('30');
  const [maxRouteSellers, setMaxRouteSellers] = useState('4');

  const [cobrosVertical, setCobrosVertical] = useState<CobrosVertical>('COLEGIO');
  const [cobrosMonthlyFee, setCobrosMonthlyFee] = useState('');
  const [cobrosMaxDevices, setCobrosMaxDevices] = useState('1');
  const [cobrosOfflineLoginEnabled, setCobrosOfflineLoginEnabled] = useState(true);
  const [cobrosMaxOfflineDays, setCobrosMaxOfflineDays] = useState('3');

  const [billingMode, setBillingMode] = useState<ProductBillingMode>('OWN_PERIOD');
  const [startsAt, setStartsAt] = useState(todayStr);
  const [startWithTrial, setStartWithTrial] = useState(false);
  const [trialDays, setTrialDays] = useState('7');
  const [trialAlreadyUsedError, setTrialAlreadyUsedError] = useState<string | null>(null);
  const [grantAnotherTrial, setGrantAnotherTrial] = useState(false);
  const [forceReason, setForceReason] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [addedOwnPeriodResult, setAddedOwnPeriodResult] = useState<AddProductResponse | null>(null);

  const isDelivery = productType === 'DELIVERY';
  const isPos = productType === 'POS';
  const isCartera = productType === 'CARTERA_COBRO';
  const isCitas = productType === 'CITAS';
  const isPreventa = productType === 'PREVENTA';
  const isCobros = productType === 'COBROS';

  const supportsOwnPeriod =
    !isNonBilling &&
    !isPos &&
    !(isDelivery && businessType === 'EMPRESA_RIDERS');

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setAddedOwnPeriodResult(null);
    setStartsAt(format(new Date(), 'yyyy-MM-dd'));
    setStartWithTrial(false);
    setTrialDays('7');
    setTrialAlreadyUsedError(null);
    setGrantAnotherTrial(false);
    setForceReason('');
    setReason('');

    if (productType === 'DELIVERY') {
      setBusinessType(currentDeliveryConfig?.businessType || 'NEGOCIO');
      setDeliveryMonthlyFee(
        currentDeliveryConfig?.deliveryMonthlyFee !== null &&
          currentDeliveryConfig?.deliveryMonthlyFee !== undefined
          ? String(currentDeliveryConfig.deliveryMonthlyFee)
          : ''
      );
      setCommissionRate(
        currentDeliveryConfig?.commissionRate !== undefined
          ? String(Math.round(currentDeliveryConfig.commissionRate * 100))
          : '15'
      );
      setAltCommissionRate(
        currentDeliveryConfig?.altCommissionRate !== undefined
          ? String(Math.round(currentDeliveryConfig.altCommissionRate * 100))
          : '12'
      );
      setAltCommissionDistanceKm(
        String(currentDeliveryConfig?.altCommissionDistanceKm ?? 40)
      );
      setDispatchTimeoutMin(String(currentDeliveryConfig?.dispatchTimeoutMin ?? 3));
      setBillingMode('WITH_MEMBERSHIP');
    } else if (productType === 'POS') {
      setPosVertical(currentPosConfig?.posVertical || 'RESTAURANTE');
      setPosMonthlyFee(
        currentPosConfig?.posMonthlyFee !== null && currentPosConfig?.posMonthlyFee !== undefined
          ? String(currentPosConfig.posMonthlyFee)
          : ''
      );
      setBillingMode('WITH_MEMBERSHIP');
    } else if (productType === 'CARTERA_COBRO') {
      setCarteraMonthlyFee(
        currentCarteraConfig?.carteraMonthlyFee !== null &&
          currentCarteraConfig?.carteraMonthlyFee !== undefined
          ? String(currentCarteraConfig.carteraMonthlyFee)
          : ''
      );
      setBillingMode('WITH_MEMBERSHIP');
    } else if (productType === 'CITAS') {
      setCitasMonthlyFee(
        currentCitasConfig?.citasMonthlyFee !== null &&
          currentCitasConfig?.citasMonthlyFee !== undefined
          ? String(currentCitasConfig.citasMonthlyFee)
          : ''
      );
      setBillingMode('WITH_MEMBERSHIP');
    } else if (productType === 'PREVENTA') {
      setPreventaMonthlyFee(
        currentPreventaConfig?.preventaMonthlyFee !== null &&
          currentPreventaConfig?.preventaMonthlyFee !== undefined
          ? String(currentPreventaConfig.preventaMonthlyFee)
          : '30'
      );
      setMaxRouteSellers(
        currentPreventaConfig?.maxRouteSellers !== null &&
          currentPreventaConfig?.maxRouteSellers !== undefined
          ? String(currentPreventaConfig.maxRouteSellers)
          : '4'
      );
      setBillingMode(
        isNonBilling
          ? 'WITH_MEMBERSHIP'
          : !isCurrentlyActive
          ? 'OWN_PERIOD'
          : currentPreventaConfig?.billingMode || 'OWN_PERIOD'
      );
    } else if (productType === 'COBROS') {
      setCobrosVertical(currentCobrosConfig?.cobrosVertical || 'COLEGIO');
      setCobrosMonthlyFee(
        currentCobrosConfig?.cobrosMonthlyFee !== null &&
          currentCobrosConfig?.cobrosMonthlyFee !== undefined
          ? String(currentCobrosConfig.cobrosMonthlyFee)
          : ''
      );
      setCobrosMaxDevices(
        currentCobrosConfig?.maxDevices !== null &&
          currentCobrosConfig?.maxDevices !== undefined
          ? String(currentCobrosConfig.maxDevices)
          : '1'
      );
      setCobrosOfflineLoginEnabled(currentCobrosConfig?.offlineLoginEnabled ?? true);
      setCobrosMaxOfflineDays(
        currentCobrosConfig?.maxOfflineDays !== null &&
          currentCobrosConfig?.maxOfflineDays !== undefined
          ? String(currentCobrosConfig.maxOfflineDays)
          : '3'
      );
      setBillingMode(
        isNonBilling
          ? 'WITH_MEMBERSHIP'
          : currentCobrosConfig?.billingMode || 'WITH_MEMBERSHIP'
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, productType, isCurrentlyActive, isNonBilling]);

  const ownPeriodPreview = useMemo(() => {
    if (!supportsOwnPeriod || billingMode !== 'OWN_PERIOD' || startWithTrial) return null;
    const start = parseDateClean(startsAt);
    if (!start) return null;
    const anchor = start.getDate();
    const end = calculateDueDateFromAnchor(start, anchor);
    return {
      startText: formatDateClean(start),
      endText: formatDateClean(end),
      anchorDay: anchor,
    };
  }, [supportsOwnPeriod, billingMode, startsAt, startWithTrial]);

  const trialEndPreview = useMemo(() => {
    if (!supportsOwnPeriod || !startWithTrial) return null;
    const days = parseInt(trialDays, 10);
    if (!Number.isInteger(days) || days < 1 || days > 30) return null;
    const end = new Date();
    end.setDate(end.getDate() + days);
    return {
      days,
      endText: formatDateClean(end),
    };
  }, [supportsOwnPeriod, startWithTrial, trialDays]);

  const isPending =
    addProductMutation.isPending ||
    updateConfigMutation.isPending ||
    activateMutation.isPending;

  const shortLabel = getProductShortLabel(productType);
  const title = addedOwnPeriodResult
    ? `${shortLabel} agregado`
    : `${isCurrentlyActive ? 'Configurar' : 'Agregar'} ${shortLabel}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (isPreventa) {
      const feeNum = preventaMonthlyFee.trim() !== '' ? Number(preventaMonthlyFee) : 30;
      if (Number.isNaN(feeNum) || feeNum < 0) {
        setFormError('La tarifa mensual no puede ser negativa.');
        return;
      }
      const sellersNum = parseInt(maxRouteSellers, 10);
      if (!Number.isInteger(sellersNum) || sellersNum < 1 || sellersNum > 4) {
        setFormError('El cupo de vendedores debe estar entre 1 y 4.');
        return;
      }
    }

    if (isCobros) {
      if (cobrosMonthlyFee.trim() !== '') {
        const feeNum = Number(cobrosMonthlyFee);
        if (Number.isNaN(feeNum) || feeNum < 0) {
          setFormError('La tarifa mensual no puede ser negativa.');
          return;
        }
      }
      const devicesNum = parseInt(cobrosMaxDevices, 10);
      if (!Number.isInteger(devicesNum) || devicesNum < 1) {
        setFormError('El cupo de computadoras debe ser un número entero mayor o igual a 1.');
        return;
      }
      if (cobrosOfflineLoginEnabled) {
        const offDays = parseInt(cobrosMaxOfflineDays, 10);
        if (!Number.isInteger(offDays) || offDays < 1 || offDays > 30) {
          setFormError('Los días de login offline deben estar entre 1 y 30.');
          return;
        }
      }
    }

    // 1. Modo edición de producto ya contratado
    if (isCurrentlyActive) {
      if (isPos || (isDelivery && businessType === 'EMPRESA_RIDERS')) {
        const dto = isPos
          ? {
              posVertical,
              posMonthlyFee: posMonthlyFee ? Number(posMonthlyFee) : undefined,
              reason: reason.trim() || undefined,
            }
          : {
              commissionRate: Number(commissionRate) / 100 || 0.15,
              altCommissionRate: Number(altCommissionRate) / 100 || 0.12,
              altCommissionDistanceKm: Number(altCommissionDistanceKm) || 40,
              dispatchTimeoutMin: Number(dispatchTimeoutMin) || 3,
              reason: reason.trim() || undefined,
            };

        activateMutation.mutate(
          { businessId, productType, dto },
          {
            onSuccess: () => onClose(),
            onError: (err: any) => {
              setFormError(getApiErrorMessage(err, 'No se pudo guardar la configuración.'));
            },
          }
        );
        return;
      }

      const updateDto = isPreventa
        ? {
            monthlyPrice: preventaMonthlyFee.trim() !== '' ? Number(preventaMonthlyFee) : 30,
            preventaMonthlyFee: preventaMonthlyFee.trim() !== '' ? Number(preventaMonthlyFee) : 30,
            maxRouteSellers: parseInt(maxRouteSellers, 10) || 4,
            reason: reason.trim() || undefined,
          }
        : isCobros
        ? {
            cobrosVertical,
            monthlyPrice: cobrosMonthlyFee.trim() !== '' ? Number(cobrosMonthlyFee) : undefined,
            cobrosMonthlyFee: cobrosMonthlyFee.trim() !== '' ? Number(cobrosMonthlyFee) : undefined,
            maxDevices: parseInt(cobrosMaxDevices, 10) || 1,
            offlineLoginEnabled: cobrosOfflineLoginEnabled,
            maxOfflineDays: cobrosOfflineLoginEnabled
              ? parseInt(cobrosMaxOfflineDays, 10) || 3
              : undefined,
            reason: reason.trim() || undefined,
          }
        : isDelivery
        ? {
            monthlyPrice: deliveryMonthlyFee.trim() !== '' ? Number(deliveryMonthlyFee) : undefined,
            deliveryMonthlyFee:
              deliveryMonthlyFee.trim() !== '' ? Number(deliveryMonthlyFee) : undefined,
            reason: reason.trim() || undefined,
          }
        : isCartera
        ? {
            monthlyPrice: carteraMonthlyFee.trim() !== '' ? Number(carteraMonthlyFee) : undefined,
            carteraMonthlyFee:
              carteraMonthlyFee.trim() !== '' ? Number(carteraMonthlyFee) : undefined,
            reason: reason.trim() || undefined,
          }
        : {
            monthlyPrice: citasMonthlyFee.trim() !== '' ? Number(citasMonthlyFee) : undefined,
            citasMonthlyFee: citasMonthlyFee.trim() !== '' ? Number(citasMonthlyFee) : undefined,
            reason: reason.trim() || undefined,
          };

      updateConfigMutation.mutate(
        { businessId, productType, dto: updateDto },
        {
          onSuccess: () => onClose(),
          onError: (err: any) => {
            setFormError(getApiErrorMessage(err, 'No se pudo actualizar la configuración.'));
          },
        }
      );
      return;
    }

    // 2. Modo agregar producto nuevo
    if (isPos || (isDelivery && businessType === 'EMPRESA_RIDERS')) {
      const dto = isPos
        ? {
            posVertical,
            posMonthlyFee: posMonthlyFee ? Number(posMonthlyFee) : undefined,
            reason: reason.trim() || undefined,
          }
        : {
            commissionRate: Number(commissionRate) / 100 || 0.15,
            altCommissionRate: Number(altCommissionRate) / 100 || 0.12,
            altCommissionDistanceKm: Number(altCommissionDistanceKm) || 40,
            dispatchTimeoutMin: Number(dispatchTimeoutMin) || 3,
            reason: reason.trim() || undefined,
          };

      activateMutation.mutate(
        { businessId, productType, dto },
        {
          onSuccess: () => onClose(),
          onError: (err: any) => {
            setFormError(getApiErrorMessage(err, `No se pudo agregar ${shortLabel}.`));
          },
        }
      );
      return;
    }

    const effectiveMode: ProductBillingMode = supportsOwnPeriod
      ? billingMode
      : 'WITH_MEMBERSHIP';

    let parsedTrialDays: number | undefined;
    if (supportsOwnPeriod && startWithTrial) {
      const days = parseInt(trialDays, 10);
      if (!Number.isInteger(days) || days < 1 || days > 30) {
        setFormError('Los días de prueba deben ser un número entero entre 1 y 30.');
        return;
      }
      parsedTrialDays = days;

      if (trialAlreadyUsedError && !grantAnotherTrial) {
        setFormError('Activá la opción "Dar otra prueba" e indicá el motivo para continuar.');
        return;
      }
      if (grantAnotherTrial && !forceReason.trim()) {
        setFormError('Indicá un motivo para otorgar una nueva prueba gratis.');
        return;
      }
    }

    const monthlyPrice = isPreventa
      ? preventaMonthlyFee.trim() !== ''
        ? Number(preventaMonthlyFee)
        : 30
      : isCobros
      ? cobrosMonthlyFee.trim() !== ''
        ? Number(cobrosMonthlyFee)
        : undefined
      : isDelivery
      ? deliveryMonthlyFee.trim() !== ''
        ? Number(deliveryMonthlyFee)
        : undefined
      : isCartera
      ? carteraMonthlyFee.trim() !== ''
        ? Number(carteraMonthlyFee)
        : undefined
      : citasMonthlyFee.trim() !== ''
      ? Number(citasMonthlyFee)
      : undefined;

    addProductMutation.mutate(
      {
        businessId,
        dto: {
          productType,
          monthlyPrice,
          maxRouteSellers: isPreventa ? parseInt(maxRouteSellers, 10) || 4 : undefined,
          cobrosVertical: isCobros ? cobrosVertical : undefined,
          cobrosMonthlyFee:
            isCobros && cobrosMonthlyFee.trim() !== '' ? Number(cobrosMonthlyFee) : undefined,
          maxDevices: isCobros ? parseInt(cobrosMaxDevices, 10) || 1 : undefined,
          offlineLoginEnabled: isCobros ? cobrosOfflineLoginEnabled : undefined,
          maxOfflineDays:
            isCobros && cobrosOfflineLoginEnabled
              ? parseInt(cobrosMaxOfflineDays, 10) || 3
              : undefined,
          billingMode: effectiveMode,
          startsAt: !parsedTrialDays && effectiveMode === 'OWN_PERIOD' ? startsAt : undefined,
          trialDays: parsedTrialDays,
          force: parsedTrialDays && grantAnotherTrial ? true : undefined,
          reason:
            parsedTrialDays && grantAnotherTrial
              ? forceReason.trim()
              : reason.trim() || undefined,
        },
      },
      {
        onSuccess: (res) => {
          if (
            !res.isTrial &&
            effectiveMode === 'OWN_PERIOD' &&
            !isNonBilling &&
            onOfferFirstPayment
          ) {
            setAddedOwnPeriodResult(res);
          } else {
            onClose();
          }
        },
        onError: (err: any) => {
          const code = err?.response?.data?.code;
          const msg = getApiErrorMessage(err, `No se pudo agregar ${shortLabel}.`);
          if (code === 'PRODUCT_TRIAL_ALREADY_USED') {
            setTrialAlreadyUsedError(msg);
          }
          setFormError(msg);
        },
      }
    );
  };

  if (addedOwnPeriodResult) {
    const startStr =
      addedOwnPeriodResult.subscription?.ownPeriodStart ||
      addedOwnPeriodResult.billing?.periodStart;
    const endStr =
      addedOwnPeriodResult.subscription?.ownPeriodEnd ||
      addedOwnPeriodResult.billing?.periodEnd;
    const anchorDay =
      addedOwnPeriodResult.billing?.billingAnchorDay ??
      addedOwnPeriodResult.subscription?.ownBillingAnchorDay;
    const fee =
      addedOwnPeriodResult.subscription?.monthlyPrice ??
      addedOwnPeriodResult.billing?.nextChargeAmount;

    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={title}
        subtitle={`Negocio: ${businessName}`}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-3">
            <CheckCircle size={22} weight="fill" className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-emerald-950 dark:text-emerald-200">
              <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                {shortLabel} ya está activo con su propia fecha de cobro
              </p>
              {startStr && endStr && (
                <p className="leading-relaxed">
                  Primer período: del <strong>{formatDateClean(startStr)}</strong> al{' '}
                  <strong>{formatDateClean(endStr)}</strong>.
                  {anchorDay ? ` Día de cobro: ${anchorDay}.` : ''}
                </p>
              )}
              {fee !== null && fee !== undefined && (
                <p className="text-emerald-800 dark:text-emerald-200">
                  Tarifa mensual: <strong className="font-mono">${Number(fee).toFixed(2)}</strong>.
                  La fecha de la membresía del negocio no cambió.
                </p>
              )}
            </div>
          </div>

          <p className="text-xs text-nx-ink-2 leading-relaxed">
            Si el cliente ya pagó este primer período de {shortLabel}, podés registrarlo ahora mismo
            sin tocar la membresía del negocio.
          </p>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-xl border border-nx-border-strong text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              Listo
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOfferFirstPayment?.(productType);
              }}
              className="h-10 px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CreditCard size={15} weight="bold" />
              <span>Registrar el primer pago</span>
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={`Negocio: ${businessName}`}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center shrink-0">
            {isDelivery ? (
              <Motorcycle size={18} />
            ) : isPos ? (
              <Receipt size={18} />
            ) : isCartera ? (
              <Wallet size={18} />
            ) : isPreventa ? (
              <ShoppingBag size={18} />
            ) : isCobros ? (
              <GraduationCap size={18} />
            ) : (
              <CalendarBlank size={18} />
            )}
          </div>
          <div>
            <p className="text-xs font-semibold text-nx-ink">
              {isDelivery
                ? 'Despacho y asignación de repartidores'
                : isPos
                ? 'Punto de venta para operaciones en local'
                : isCartera
                ? 'Módulo de créditos a clientes y cuentas por cobrar'
                : isPreventa
                ? 'Preventa y levantamiento de pedidos en ruta'
                : isCobros
                ? 'Cobros recurrentes, cuotas y control de mora'
                : 'Reservas en línea y gestión de citas'}
            </p>
            <p className="text-xs text-nx-ink-2 mt-0.5 leading-relaxed">
              {isDelivery
                ? 'Permite a los repartidores recibir órdenes, calcular comisiones y gestionar rutas.'
                : isPos
                ? 'Habilita apertura de cajas, ventas, inventario y emisión de comprobantes.'
                : isCartera
                ? 'Permite ventas a crédito en terminales POS, abonos parciales y control de cartera.'
                : isPreventa
                ? 'Habilita vendedores en ruta desde el teléfono (sin consumir cupo de navegadores) y control de bodega y entregas.'
                : isCobros
                ? 'Habilita panel de cobros recurrentes, gestión de políticas de mora, recibos y caja en escritorio.'
                : 'Habilita la página pública de reservas, agenda por profesional y confirmaciones.'}
            </p>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 text-xs flex items-start gap-2"
          >
            <WarningCircle size={16} weight="fill" className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{formError}</p>
          </div>
        )}

        {isDelivery && (
          <div className="space-y-3.5">
            {!isCurrentlyActive && (
              <div>
                <label className="block text-xs font-semibold text-nx-ink-2 mb-2">
                  Modelo operativo de Delivery
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBusinessType('NEGOCIO')}
                    className={`p-3 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between text-left ${
                      businessType === 'NEGOCIO'
                        ? 'border-nx-ink bg-nx-surface-2/70'
                        : 'border-nx-border-strong hover:border-nx-border-strong bg-nx-surface'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <div
                        className={`p-1.5 rounded-lg ${
                          businessType === 'NEGOCIO'
                            ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                            : 'bg-nx-surface-2 text-nx-ink-2'
                        }`}
                      >
                        <Storefront size={16} />
                      </div>
                      <div>
                        <p className="font-semibold text-xs text-nx-ink">Comercio común</p>
                        <p className="text-xs text-nx-ink-2">Tarifa mensual</p>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBusinessType('EMPRESA_RIDERS')}
                    className={`p-3 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between text-left ${
                      businessType === 'EMPRESA_RIDERS'
                        ? 'border-nx-ink bg-nx-surface-2/70'
                        : 'border-nx-border-strong hover:border-nx-border-strong bg-nx-surface'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <div
                        className={`p-1.5 rounded-lg ${
                          businessType === 'EMPRESA_RIDERS'
                            ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                            : 'bg-nx-surface-2 text-nx-ink-2'
                        }`}
                      >
                        <Motorcycle size={16} />
                      </div>
                      <div>
                        <p className="font-semibold text-xs text-nx-ink">Empresa de riders</p>
                        <p className="text-xs text-nx-ink-2">Comisión por envío</p>
                      </div>
                    </div>
                  </button>
                </div>
              </div>
            )}

            {businessType === 'EMPRESA_RIDERS' && (
              <div className="bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl p-3.5 space-y-3">
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <Coins size={15} className="text-amber-700 dark:text-amber-300" />
                  <span>Tasas y tiempos</span>
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                      Comisión base (%)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      max="100"
                      value={commissionRate}
                      onChange={(e) => setCommissionRate(e.target.value)}
                      placeholder="15"
                      className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                      Distancia larga (%)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      max="100"
                      value={altCommissionRate}
                      onChange={(e) => setAltCommissionRate(e.target.value)}
                      placeholder="12"
                      className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                      Umbral distancia (km)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={altCommissionDistanceKm}
                      onChange={(e) => setAltCommissionDistanceKm(e.target.value)}
                      placeholder="40"
                      className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                      Tiempo de despacho (min)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      max="60"
                      value={dispatchTimeoutMin}
                      onChange={(e) => setDispatchTimeoutMin(e.target.value)}
                      placeholder="3"
                      className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                    />
                  </div>
                </div>
              </div>
            )}

            {businessType === 'NEGOCIO' && (
              <div>
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                  Tarifa mensual en USD
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-nx-ink-2 font-mono">
                    $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={deliveryMonthlyFee}
                    onChange={(e) => setDeliveryMonthlyFee(e.target.value)}
                    placeholder="35.00"
                    className="w-full h-10 pl-7 pr-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {isPos && (
          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-nx-ink-2 mb-2">
                Vertical de punto de venta
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPosVertical('RESTAURANTE')}
                  className={`p-3.5 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between text-left ${
                    posVertical === 'RESTAURANTE'
                      ? 'border-nx-ink bg-nx-surface-2/70'
                      : 'border-nx-border-strong hover:border-nx-border-strong bg-nx-surface'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <div
                      className={`p-1.5 rounded-lg ${
                        posVertical === 'RESTAURANTE'
                          ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                          : 'bg-nx-surface-2 text-nx-ink-2'
                      }`}
                    >
                      <ForkKnife size={16} />
                    </div>
                    <p className="font-semibold text-xs text-nx-ink">Restaurante</p>
                  </div>
                  <p className="text-xs text-nx-ink-2 leading-snug">
                    Mesas, comanderas de cocina y cuentas divididas.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPosVertical('RETAIL')}
                  className={`p-3.5 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between text-left ${
                    posVertical === 'RETAIL'
                      ? 'border-nx-ink bg-nx-surface-2/70'
                      : 'border-nx-border-strong hover:border-nx-border-strong bg-nx-surface'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <div
                      className={`p-1.5 rounded-lg ${
                        posVertical === 'RETAIL'
                          ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                          : 'bg-nx-surface-2 text-nx-ink-2'
                      }`}
                    >
                      <ShoppingBag size={16} />
                    </div>
                    <p className="font-semibold text-xs text-nx-ink">Retail</p>
                  </div>
                  <p className="text-xs text-nx-ink-2 leading-snug">
                    Código de barras, control de stock y caja rápida.
                  </p>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                Tarifa mensual en USD
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-nx-ink-2 font-mono">
                  $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={posMonthlyFee}
                  onChange={(e) => setPosMonthlyFee(e.target.value)}
                  placeholder="40.00"
                  className="w-full h-10 pl-7 pr-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                />
              </div>
            </div>
          </div>
        )}

        {isCartera && (
          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">
              Tarifa mensual en USD
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-nx-ink-2 font-mono">
                $
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={carteraMonthlyFee}
                onChange={(e) => setCarteraMonthlyFee(e.target.value)}
                placeholder="30.00"
                className="w-full h-10 pl-7 pr-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
              />
            </div>
          </div>
        )}

        {isCitas && (
          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">
              Tarifa mensual en USD
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-nx-ink-2 font-mono">
                $
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={citasMonthlyFee}
                onChange={(e) => setCitasMonthlyFee(e.target.value)}
                placeholder="25.00"
                className="w-full h-10 pl-7 pr-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
              />
            </div>
          </div>
        )}

        {isPreventa && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                Tarifa mensual (USD)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-nx-ink-2 font-mono">
                  $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={preventaMonthlyFee}
                  onChange={(e) => setPreventaMonthlyFee(e.target.value)}
                  placeholder="30.00"
                  className="w-full h-10 pl-7 pr-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                />
              </div>
              <p className="text-xs text-nx-ink-2 mt-1">
                Por defecto $30.00 al mes.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                Cupo de vendedores (1 a 4)
              </label>
              <input
                type="number"
                step="1"
                min="1"
                max="4"
                value={maxRouteSellers}
                onChange={(e) => setMaxRouteSellers(e.target.value)}
                placeholder="4"
                className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
              />
              <p className="text-xs text-nx-ink-2 mt-1">
                Vendedores de ruta activos permitidos (por defecto 4).
              </p>
            </div>
          </div>
        )}

        {isCobros && (
          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-nx-ink-2 mb-2">
                Vertical de NEXOL Cobros
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      value: 'COLEGIO' as CobrosVertical,
                      label: 'Colegio',
                      desc: 'Alumnos, grados, mensualidades y matrícula.',
                      icon: <GraduationCap size={16} />,
                    },
                    {
                      value: 'AGUA' as CobrosVertical,
                      label: 'Agua',
                      desc: 'Servicios mensuales de agua potable.',
                      icon: <Drop size={16} />,
                    },
                    {
                      value: 'GENERICO' as CobrosVertical,
                      label: 'Genérico',
                      desc: 'Cuotas periódicas para otros rubros.',
                      icon: <Buildings size={16} />,
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCobrosVertical(opt.value)}
                    className={`p-3 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between text-left ${
                      cobrosVertical === opt.value
                        ? 'border-nx-ink bg-nx-surface-2/70'
                        : 'border-nx-border-strong hover:border-nx-border-strong bg-nx-surface'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <div
                        className={`p-1.5 rounded-lg ${
                          cobrosVertical === opt.value
                            ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                            : 'bg-nx-surface-2 text-nx-ink-2'
                        }`}
                      >
                        {opt.icon}
                      </div>
                      <p className="font-semibold text-xs text-nx-ink">{opt.label}</p>
                    </div>
                    <p className="text-xs text-nx-ink-2 leading-snug">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                  Cupo de computadoras
                </label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={cobrosMaxDevices}
                  onChange={(e) => setCobrosMaxDevices(e.target.value)}
                  placeholder="1"
                  className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                />
                <p className="text-xs text-nx-ink-2 mt-1">
                  Equipos de escritorio autorizados para cobrar.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                  Tarifa mensual en USD (opcional)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-nx-ink-2 font-mono">
                    $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={cobrosMonthlyFee}
                    onChange={(e) => setCobrosMonthlyFee(e.target.value)}
                    placeholder="Opcional"
                    className="w-full h-10 pl-7 pr-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                  />
                </div>
                <p className="text-xs text-nx-ink-2 mt-1">
                  Dejalo vacío si no tiene cuota fija aparte.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/60 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-nx-ink block">
                    Permitir inicio de sesión sin internet
                  </span>
                  <span className="text-xs text-nx-ink-2 block mt-0.5 leading-relaxed">
                    Permite ingresar a la aplicación de escritorio si se corta la conexión.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cobrosOfflineLoginEnabled}
                  aria-label="Permitir inicio de sesión sin internet"
                  onClick={() => setCobrosOfflineLoginEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    cobrosOfflineLoginEnabled ? 'bg-nx-btn-primary-bg' : 'bg-nx-border-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                      cobrosOfflineLoginEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {cobrosOfflineLoginEnabled && (
                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-nx-border">
                  <label
                    htmlFor="cobros-max-offline-days"
                    className="text-xs font-medium text-nx-ink-2"
                  >
                    Días máximos sin conexión (1 a 30)
                  </label>
                  <input
                    id="cobros-max-offline-days"
                    type="number"
                    step="1"
                    min="1"
                    max="30"
                    value={cobrosMaxOfflineDays}
                    onChange={(e) => setCobrosMaxOfflineDays(e.target.value)}
                    className="w-24 h-9 px-3 rounded-lg border border-nx-border-strong text-xs font-semibold text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Prueba gratis del producto (solo al agregar en cuentas CLIENTE para productos que no sean POS ni Riders) */}
        {!isCurrentlyActive && supportsOwnPeriod && (
          <div className="space-y-3 pt-2 border-t border-nx-border">
            <div className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/70 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-nx-ink block">
                    Empezar con prueba gratis
                  </span>
                  <span className="text-xs text-nx-ink-2 block mt-0.5 leading-relaxed">
                    No se cobra. Al terminar, si no paga, el producto se desactiva solo.
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={startWithTrial}
                  aria-label="Empezar con prueba gratis"
                  onClick={() => {
                    const next = !startWithTrial;
                    setStartWithTrial(next);
                    setFormError(null);
                    if (!next) {
                      setTrialAlreadyUsedError(null);
                      setGrantAnotherTrial(false);
                      setForceReason('');
                    }
                  }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    startWithTrial ? 'bg-nx-btn-primary-bg' : 'bg-nx-border-strong'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
                      startWithTrial ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {startWithTrial && (
                <div className="space-y-2.5 pt-2 border-t border-nx-border">
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor="activate-product-trial-days"
                      className="text-xs font-medium text-nx-ink-2"
                    >
                      Días de prueba (1 a 30)
                    </label>
                    <input
                      id="activate-product-trial-days"
                      type="number"
                      step="1"
                      min="1"
                      max="30"
                      value={trialDays}
                      onChange={(e) => setTrialDays(e.target.value)}
                      className="w-24 h-9 px-3 rounded-lg border border-nx-border-strong text-xs font-semibold text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                    />
                  </div>

                  {trialEndPreview && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200">
                      Prueba gratis por <strong>{trialEndPreview.days} {trialEndPreview.days === 1 ? 'día' : 'días'}</strong>{' '}
                      (hasta el <strong>{trialEndPreview.endText}</strong>). No afecta la membresía del negocio.
                    </div>
                  )}

                  {trialAlreadyUsedError && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 space-y-2.5">
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={grantAnotherTrial}
                          onChange={(e) => {
                            setGrantAnotherTrial(e.target.checked);
                            setFormError(null);
                          }}
                          className="mt-0.5 rounded border-amber-400 text-nx-ink focus:ring-nx-ink w-4 h-4"
                        />
                        <span className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                          Dar otra prueba
                        </span>
                      </label>

                      {grantAnotherTrial && (
                        <div>
                          <label
                            htmlFor="activate-product-force-reason"
                            className="block text-xs font-medium text-amber-950 dark:text-amber-200 mb-1"
                          >
                            Motivo para dar otra prueba *
                          </label>
                          <input
                            id="activate-product-force-reason"
                            type="text"
                            value={forceReason}
                            onChange={(e) => {
                              setForceReason(e.target.value);
                              setFormError(null);
                            }}
                            placeholder="Ej. El cliente no pudo probarlo la primera vez"
                            className="w-full h-9 px-3 rounded-lg border border-amber-300 dark:border-amber-800/60 text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Cómo se cobra (solo al agregar en cuentas CLIENTE para productos que admiten OWN_PERIOD) */}
        {!isCurrentlyActive && supportsOwnPeriod && (
          <div className="space-y-2.5 pt-2 border-t border-nx-border">
            <label className="block text-xs font-semibold text-nx-ink">
              {startWithTrial ? 'Al terminar la prueba, cómo se cobra' : 'Cómo se cobra'}
            </label>

            <div className="space-y-2">
              <button
                type="button"
                role="radio"
                aria-checked={billingMode === 'OWN_PERIOD'}
                onClick={() => setBillingMode('OWN_PERIOD')}
                className={`w-full p-3 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                  billingMode === 'OWN_PERIOD'
                    ? 'border-nx-ink ring-1 ring-nx-ink bg-nx-surface-2'
                    : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong'
                }`}
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                    billingMode === 'OWN_PERIOD' ? 'border-nx-ink' : 'border-nx-border-strong'
                  }`}
                >
                  {billingMode === 'OWN_PERIOD' && (
                    <span className="w-2 h-2 rounded-full bg-nx-btn-primary-bg" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-nx-ink">
                    Con su propia fecha
                  </span>
                  <span className="block text-xs text-nx-ink-2 leading-relaxed mt-0.5">
                    Se cobra cada mes desde la fecha de inicio. No cambia la fecha de la membresía.
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={billingMode === 'WITH_MEMBERSHIP'}
                onClick={() => setBillingMode('WITH_MEMBERSHIP')}
                className={`w-full p-3 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                  billingMode === 'WITH_MEMBERSHIP'
                    ? 'border-nx-ink ring-1 ring-nx-ink bg-nx-surface-2'
                    : 'border-nx-border-strong bg-nx-surface hover:border-nx-border-strong'
                }`}
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                    billingMode === 'WITH_MEMBERSHIP' ? 'border-nx-ink' : 'border-nx-border-strong'
                  }`}
                >
                  {billingMode === 'WITH_MEMBERSHIP' && (
                    <span className="w-2 h-2 rounded-full bg-nx-btn-primary-bg" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-nx-ink">
                    Junto con la membresía
                  </span>
                  <span className="block text-xs text-nx-ink-2 leading-relaxed mt-0.5">
                    {businessAnchorDay
                      ? `Se suma al cobro del día ${businessAnchorDay}.`
                      : 'Se suma al cobro de la membresía del negocio.'}
                  </span>
                </span>
              </button>
            </div>

            {!startWithTrial && billingMode === 'OWN_PERIOD' && (
              <div className="space-y-2 pt-1">
                <div>
                  <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                    Fecha de inicio
                  </label>
                  <input
                    type="date"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                  />
                </div>

                {ownPeriodPreview && (
                  <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-950 dark:text-emerald-200">
                    Primer período: del <strong>{ownPeriodPreview.startText}</strong> al{' '}
                    <strong>{ownPeriodPreview.endText}</strong>. Día de cobro:{' '}
                    <strong>{ownPeriodPreview.anchorDay}</strong>.
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-nx-border">
          <label className="block text-xs font-medium text-nx-ink-2 mb-1">
            Motivo del cambio (opcional, para auditoría)
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              isCurrentlyActive
                ? 'Ej. Ajuste de tarifa o cupo acordado con el negocio'
                : 'Ej. Activación solicitada por el cliente'
            }
            className="w-full h-10 px-3 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-nx-border">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-nx-border-strong text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="h-10 flex items-center gap-1.5 px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Sparkle size={14} />
            <span>
              {isPending
                ? 'Guardando...'
                : isCurrentlyActive
                ? 'Guardar cambios'
                : startWithTrial && grantAnotherTrial
                ? 'Dar otra prueba'
                : startWithTrial
                ? `Iniciar prueba de ${shortLabel}`
                : `Agregar ${shortLabel}`}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
