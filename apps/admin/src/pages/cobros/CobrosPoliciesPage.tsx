import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCobrosSettings,
  updateCobrosSettings,
  parseApiError,
  type CobrosSettings,
  type UpdateCobrosSettingsDto,
} from 'api-client';
import toast from 'react-hot-toast';
import {
  Info,
  WarningCircle,
  LockSimple,
  CheckCircle,
  FloppyDisk,
  ClockCountdown,
  Coins,
  CreditCard,
  Percent,
  Receipt,
  SlidersHorizontal,
  Buildings,
} from '@phosphor-icons/react';
import { useAuthStore } from '../../store/auth.store';
import { useMyProducts } from '../../hooks/useMyProducts';
import { getCobrosVocabulary } from '../../utils/cobrosVocabulary';
import {
  COBROS_INPUT_CLASS,
  CobrosDiscountsFields,
  CobrosLateFeeFields,
  CobrosPartialPaymentsFields,
  CobrosSwitchRow,
  type CobrosDiscountsFormSlice,
  type CobrosLateFeeFormSlice,
  type CobrosPartialPaymentsFormSlice,
} from '../../components/cobros/CobrosPolicySections';
import { CobrosUnitsTab } from '../../components/cobros/CobrosUnitsTab';

interface PoliciesFormState
  extends CobrosLateFeeFormSlice,
    CobrosPartialPaymentsFormSlice,
    CobrosDiscountsFormSlice {
  acceptCashNio: boolean;
  acceptCashUsd: boolean;
  acceptTransfer: boolean;
  allowMixedCurrency: boolean;

  receiptPrefix: string;
  receiptFooter: string;
}

function toFormState(settings: CobrosSettings): PoliciesFormState {
  return {
    lateFeeEnabled: settings.lateFeeEnabled,
    graceDays: String(settings.graceDays ?? 0),
    lateFeeType: settings.lateFeeType,
    lateFeeValue: String(settings.lateFeeValue ?? 0),
    lateFeeMode: settings.lateFeeMode,
    lateFeeMaxAmount:
      settings.lateFeeMaxAmount !== null && settings.lateFeeMaxAmount !== undefined
        ? String(settings.lateFeeMaxAmount)
        : '',
    lateFeeAppliesTo: settings.lateFeeAppliesTo,
    allowLateFeeWaiver: settings.allowLateFeeWaiver,

    allowPartialPayments: settings.allowPartialPayments,
    partialPaymentOrder: settings.partialPaymentOrder,
    chargeSelection: settings.chargeSelection,

    acceptCashNio: settings.acceptCashNio,
    acceptCashUsd: settings.acceptCashUsd,
    acceptTransfer: settings.acceptTransfer,
    allowMixedCurrency: settings.allowMixedCurrency,

    discountsEnabled: settings.discountsEnabled,
    siblingDiscountEnabled: settings.siblingDiscountEnabled,
    siblingDiscountType: settings.siblingDiscountType,
    siblingDiscountValue: String(settings.siblingDiscountValue ?? 0),
    siblingDiscountAppliesFrom: String(settings.siblingDiscountAppliesFrom ?? 2),

    receiptPrefix: settings.receiptPrefix ?? 'REC',
    receiptFooter: settings.receiptFooter ?? '',
  };
}

type ConfigTab = 'policies' | 'units';

export const CobrosPoliciesPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const isReadOnly = user?.role === 'CAJERO';
  const queryKey = ['cobros', 'settings', user?.businessId];
  const { cobrosVertical } = useMyProducts(user?.role !== 'SUPERADMIN');

  const [activeTab, setActiveTab] = useState<ConfigTab>('policies');
  const [form, setForm] = useState<PoliciesFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const hydratedBusinessRef = useRef<string | null>(null);

  const {
    data: serverSettings,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<CobrosSettings>({
    queryKey,
    queryFn: () => getCobrosSettings(),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: (failureCount, err: any) => {
      const status = err?.response?.status;
      if (status === 402 || status === 403) return false;
      return failureCount < 1;
    },
  });

  // Estado multi-unidad en vivo desde GET /cobros/settings (con respaldo de sesión)
  const isMultiUnit = Boolean(
    serverSettings?.cobrosMultiUnitEnabled ??
      user?.business?.cobrosMultiUnitEnabled ??
      false,
  );

  // Si se desactiva multi-unidad, volver a la pestaña de políticas generales
  useEffect(() => {
    if (!isMultiUnit && activeTab !== 'policies') {
      setActiveTab('policies');
    }
  }, [isMultiUnit, activeTab]);

  // En negocios sin multi-unidad el formulario general conserva el vocabulario de la vertical
  // (para COLEGIO es texto por texto idéntico a hoy).
  const globalVocab = useMemo(
    () => getCobrosVocabulary(cobrosVertical || 'COLEGIO'),
    [cobrosVertical],
  );

  // 403 COBROS_DISABLED → redirigir al inicio normal
  useEffect(() => {
    const status = (error as any)?.response?.status;
    const code = (error as any)?.response?.data?.code;
    if (status === 403 && code === 'COBROS_DISABLED') {
      window.dispatchEvent(new CustomEvent('trackdeli:cobros_disabled'));
    }
  }, [error]);

  useEffect(() => {
    if (!serverSettings) return;
    const targetBiz = serverSettings.businessId || user?.businessId || '__default__';
    if (hydratedBusinessRef.current !== targetBiz) {
      hydratedBusinessRef.current = targetBiz;
      setForm(toFormState(serverSettings));
      setFormError(null);
    }
  }, [serverSettings, user?.businessId]);

  const mutation = useMutation({
    mutationFn: (diff: UpdateCobrosSettingsDto) => updateCobrosSettings(diff),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, (prev: CobrosSettings | undefined) => ({
        ...(prev || {}),
        ...updated,
        cobrosMultiUnitEnabled:
          updated.cobrosMultiUnitEnabled ?? prev?.cobrosMultiUnitEnabled,
        cobrosUnits: updated.cobrosUnits ?? prev?.cobrosUnits,
      }));
      setForm(toFormState(updated));
      setFormError(null);
      toast.success('Políticas guardadas');
    },
    onError: (err: any) => {
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      if (status === 403 && code === 'COBROS_DISABLED') {
        window.dispatchEvent(new CustomEvent('trackdeli:cobros_disabled'));
        return;
      }
      const msg = parseApiError(err, 'No se pudieron guardar las políticas.');
      setFormError(msg);
      toast.error(msg);
    },
  });

  // Construir objeto solo con los campos modificados respecto a serverSettings
  const changedFields = useMemo((): UpdateCobrosSettingsDto => {
    if (!form || !serverSettings) return {};
    const diff: UpdateCobrosSettingsDto = {};

    if (form.lateFeeEnabled !== serverSettings.lateFeeEnabled) {
      diff.lateFeeEnabled = form.lateFeeEnabled;
    }

    const parsedGrace = parseInt(form.graceDays, 10);
    if (!Number.isNaN(parsedGrace) && parsedGrace !== serverSettings.graceDays) {
      diff.graceDays = parsedGrace;
    }

    if (form.lateFeeType !== serverSettings.lateFeeType) {
      diff.lateFeeType = form.lateFeeType;
    }

    const parsedLateFeeValue = Number(form.lateFeeValue);
    if (
      form.lateFeeValue.trim() !== '' &&
      !Number.isNaN(parsedLateFeeValue) &&
      parsedLateFeeValue !== Number(serverSettings.lateFeeValue)
    ) {
      diff.lateFeeValue = parsedLateFeeValue;
    }

    if (form.lateFeeMode !== serverSettings.lateFeeMode) {
      diff.lateFeeMode = form.lateFeeMode;
    }

    const nextMaxAmount =
      form.lateFeeMaxAmount.trim() === '' ? null : Number(form.lateFeeMaxAmount);
    const prevMaxAmount =
      serverSettings.lateFeeMaxAmount === null ||
      serverSettings.lateFeeMaxAmount === undefined
        ? null
        : Number(serverSettings.lateFeeMaxAmount);
    if (
      (nextMaxAmount === null && prevMaxAmount !== null) ||
      (nextMaxAmount !== null && !Number.isNaN(nextMaxAmount) && nextMaxAmount !== prevMaxAmount)
    ) {
      diff.lateFeeMaxAmount = nextMaxAmount;
    }

    if (form.lateFeeAppliesTo !== serverSettings.lateFeeAppliesTo) {
      diff.lateFeeAppliesTo = form.lateFeeAppliesTo;
    }

    if (form.allowLateFeeWaiver !== serverSettings.allowLateFeeWaiver) {
      diff.allowLateFeeWaiver = form.allowLateFeeWaiver;
    }

    if (form.allowPartialPayments !== serverSettings.allowPartialPayments) {
      diff.allowPartialPayments = form.allowPartialPayments;
    }

    if (form.partialPaymentOrder !== serverSettings.partialPaymentOrder) {
      diff.partialPaymentOrder = form.partialPaymentOrder;
    }

    if (form.chargeSelection !== serverSettings.chargeSelection) {
      diff.chargeSelection = form.chargeSelection;
    }

    if (form.acceptCashNio !== serverSettings.acceptCashNio) {
      diff.acceptCashNio = form.acceptCashNio;
    }

    if (form.acceptCashUsd !== serverSettings.acceptCashUsd) {
      diff.acceptCashUsd = form.acceptCashUsd;
    }

    if (form.acceptTransfer !== serverSettings.acceptTransfer) {
      diff.acceptTransfer = form.acceptTransfer;
    }

    if (form.allowMixedCurrency !== serverSettings.allowMixedCurrency) {
      diff.allowMixedCurrency = form.allowMixedCurrency;
    }

    if (form.discountsEnabled !== serverSettings.discountsEnabled) {
      diff.discountsEnabled = form.discountsEnabled;
    }

    if (form.siblingDiscountEnabled !== serverSettings.siblingDiscountEnabled) {
      diff.siblingDiscountEnabled = form.siblingDiscountEnabled;
    }

    if (form.siblingDiscountType !== serverSettings.siblingDiscountType) {
      diff.siblingDiscountType = form.siblingDiscountType;
    }

    const parsedSiblingVal = Number(form.siblingDiscountValue);
    if (
      form.siblingDiscountValue.trim() !== '' &&
      !Number.isNaN(parsedSiblingVal) &&
      parsedSiblingVal !== Number(serverSettings.siblingDiscountValue)
    ) {
      diff.siblingDiscountValue = parsedSiblingVal;
    }

    const parsedSiblingFrom = parseInt(form.siblingDiscountAppliesFrom, 10);
    if (
      !Number.isNaN(parsedSiblingFrom) &&
      parsedSiblingFrom !== serverSettings.siblingDiscountAppliesFrom
    ) {
      diff.siblingDiscountAppliesFrom = parsedSiblingFrom;
    }

    const trimmedPrefix = form.receiptPrefix.trim();
    if (trimmedPrefix !== (serverSettings.receiptPrefix ?? '')) {
      diff.receiptPrefix = trimmedPrefix;
    }

    const nextFooter = form.receiptFooter.trim() === '' ? null : form.receiptFooter;
    const prevFooter = serverSettings.receiptFooter ?? null;
    if (nextFooter !== prevFooter) {
      diff.receiptFooter = nextFooter;
    }

    return diff;
  }, [form, serverSettings]);

  const hasUnsavedChanges = Object.keys(changedFields).length > 0;
  const isRawFormDirty = useMemo(() => {
    if (!form || !serverSettings) return false;
    const baseline = toFormState(serverSettings);
    return (Object.keys(baseline) as Array<keyof PoliciesFormState>).some(
      (k) => form[k] !== baseline[k],
    );
  }, [form, serverSettings]);
  const canSubmit = hasUnsavedChanges || isRawFormDirty;

  const validateForm = (state: PoliciesFormState): string | null => {
    if (!state.acceptCashNio && !state.acceptCashUsd && !state.acceptTransfer) {
      return 'Debés mantener al menos un método de pago habilitado (efectivo en córdobas, efectivo en dólares o transferencia).';
    }

    const graceNum = Number(state.graceDays);
    if (
      state.graceDays.trim() === '' ||
      !Number.isInteger(graceNum) ||
      graceNum < 0 ||
      graceNum > 60
    ) {
      return 'Los días de gracia deben ser un número entero entre 0 y 60.';
    }

    const lateFeeVal = Number(state.lateFeeValue);
    if (state.lateFeeValue.trim() === '' || Number.isNaN(lateFeeVal) || lateFeeVal <= 0) {
      return 'El valor de la mora debe ser mayor que 0.';
    }
    if (state.lateFeeType === 'PERCENT' && lateFeeVal > 100) {
      return 'El porcentaje de mora no puede ser mayor a 100%.';
    }

    if (state.lateFeeMaxAmount.trim() !== '') {
      const maxVal = Number(state.lateFeeMaxAmount);
      if (Number.isNaN(maxVal) || maxVal <= 0) {
        return 'El tope máximo de mora debe ser mayor que 0 o quedar vacío.';
      }
    }

    const sibVal = Number(state.siblingDiscountValue);
    if (state.siblingDiscountValue.trim() === '' || Number.isNaN(sibVal) || sibVal < 0) {
      return 'El valor del descuento por hermanos debe ser mayor o igual a 0.';
    }
    if (state.siblingDiscountType === 'PERCENT' && sibVal > 100) {
      return 'El porcentaje de descuento por hermanos no puede ser mayor a 100%.';
    }

    const sibFrom = Number(state.siblingDiscountAppliesFrom);
    if (
      state.siblingDiscountAppliesFrom.trim() === '' ||
      !Number.isInteger(sibFrom) ||
      sibFrom < 2 ||
      sibFrom > 20
    ) {
      return 'Indicá desde qué hijo aplica el descuento con un número entero entre 2 y 20.';
    }

    const prefix = state.receiptPrefix.trim();
    if (!/^[A-Za-z0-9-]{1,10}$/.test(prefix)) {
      return 'El prefijo del recibo debe tener entre 1 y 10 caracteres (solo letras, números o guion).';
    }

    if (state.receiptFooter.length > 1000) {
      return 'El pie del recibo no puede superar los 1000 caracteres.';
    }

    return null;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !form) return;

    const validationError = validateForm(form);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    if (!hasUnsavedChanges) return;

    setFormError(null);
    mutation.mutate(changedFields);
  };

  const patchForm = (patch: Partial<PoliciesFormState>) => {
    setFormError(null);
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateField = <K extends keyof PoliciesFormState>(
    key: K,
    value: PoliciesFormState[K],
  ) => {
    patchForm({ [key]: value } as Partial<PoliciesFormState>);
  };

  if (isLoading && !form) {
    return (
      <div className="max-w-4xl mx-auto py-16 flex items-center justify-center gap-3 text-sm text-nx-ink-2">
        <div className="w-5 h-5 border-2 border-nx-ink border-t-transparent rounded-full animate-spin" />
        <span>Cargando políticas de cobro...</span>
      </div>
    );
  }

  const isPaymentRequired = (error as any)?.response?.status === 402;
  if (isError && !form) {
    return (
      <div className="max-w-4xl mx-auto">
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-6 space-y-3">
          <div className="flex items-start gap-3">
            <WarningCircle
              size={22}
              weight="fill"
              className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
            />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-nx-ink">
                {isPaymentRequired
                  ? 'Membresía vencida o pago pendiente'
                  : 'No pudimos cargar las políticas'}
              </h2>
              <p className="text-xs text-nx-ink-2 leading-relaxed">
                {parseApiError(
                  error,
                  'Ocurrió un error al consultar las políticas de cobro.',
                )}
              </p>
            </div>
          </div>
          {!isPaymentRequired && (
            <button
              type="button"
              onClick={() => refetch()}
              className="h-9 px-4 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              Reintentar
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!form || !serverSettings) return null;

  const showGlobalDiscounts =
    isMultiUnit ||
    globalVocab.showScholarships ||
    globalVocab.showSiblingDiscount;

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-10">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-nx-ink tracking-tight">
            Configuración · Políticas
          </h1>
          <p className="text-sm text-nx-ink-2 mt-1">
            Definí las reglas de mora, abonos, métodos de pago, descuentos y recibo.
          </p>
        </div>

        {!isReadOnly && activeTab === 'policies' && (
          <button
            type="button"
            disabled={!canSubmit || mutation.isPending}
            onClick={() => {
              const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
              handleSubmit(fakeEvent);
            }}
            className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-sm font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <FloppyDisk size={17} weight="bold" />
            <span>{mutation.isPending ? 'Guardando...' : 'Guardar cambios'}</span>
          </button>
        )}
      </div>

      {/* Pestañas (solo visibles cuando el negocio tiene múltiples unidades de cobro) */}
      {isMultiUnit && (
        <div
          role="tablist"
          aria-label="Secciones de configuración de NEXOL Cobros"
          className="inline-flex flex-wrap gap-1.5 p-1 rounded-xl bg-nx-surface-2 border border-nx-border"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'policies'}
            data-testid="cobros-tab-policies"
            onClick={() => setActiveTab('policies')}
            className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'policies'
                ? 'bg-nx-surface text-nx-ink shadow-xs border border-nx-border'
                : 'text-nx-ink-2 hover:text-nx-ink'
            }`}
          >
            <SlidersHorizontal size={16} />
            <span>Políticas generales</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'units'}
            data-testid="cobros-tab-units"
            onClick={() => setActiveTab('units')}
            className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'units'
                ? 'bg-nx-surface text-nx-ink shadow-xs border border-nx-border'
                : 'text-nx-ink-2 hover:text-nx-ink'
            }`}
          >
            <Buildings size={16} />
            <span>Unidades de cobro</span>
          </button>
        </div>
      )}

      {/* Aviso de solo lectura para Cajero */}
      {isReadOnly && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-center gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <LockSimple size={18} weight="bold" className="shrink-0" />
          <span>
            Estás viendo estas políticas en modo solo lectura. Solo el encargado
            puede modificarlas.
          </span>
        </div>
      )}

      {isMultiUnit && activeTab === 'units' ? (
        <CobrosUnitsTab serverSettings={serverSettings} isReadOnly={isReadOnly} />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Aviso fijo superior */}
          <div className="p-4 rounded-xl bg-nx-surface-2 border border-nx-border flex items-start gap-3">
            <Info
              size={18}
              weight="fill"
              className="text-nx-ink-2 shrink-0 mt-0.5"
            />
            <p className="text-xs sm:text-sm text-nx-ink leading-relaxed">
              Los cambios aplican a los cargos que se generen desde hoy. Los cargos ya
              generados conservan su regla de mora.
            </p>
          </div>

          {/* Error de validación o del API */}
          {formError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 text-xs sm:text-sm flex items-start gap-2.5"
            >
              <WarningCircle
                size={18}
                weight="fill"
                className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
              />
              <p className="leading-relaxed">{formError}</p>
            </div>
          )}

          {/* 1. MORA */}
          <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-nx-border">
              <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink">
                <ClockCountdown size={18} />
              </div>
              <div>
                <h2 className="text-base font-semibold text-nx-ink">Mora</h2>
                <p className="text-xs text-nx-ink-2">
                  Reglas de recargo cuando una cuota se paga después de su fecha de vencimiento.
                </p>
              </div>
            </div>

            <CobrosLateFeeFields
              idPrefix="cobros"
              values={form}
              vocab={isMultiUnit ? getCobrosVocabulary('COLEGIO') : globalVocab}
              disabled={isReadOnly}
              maxGraceDays={60}
              onChange={(key, value) => patchForm({ [key]: value })}
            />
          </section>

          {/* 2. ABONOS */}
          <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-nx-border">
              <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink">
                <Coins size={18} />
              </div>
              <div>
                <h2 className="text-base font-semibold text-nx-ink">Abonos</h2>
                <p className="text-xs text-nx-ink-2">
                  Controlá si se aceptan pagos parciales y en qué orden se aplican.
                </p>
              </div>
            </div>

            <CobrosPartialPaymentsFields
              idPrefix="cobros"
              values={form}
              vocab={isMultiUnit ? getCobrosVocabulary('COLEGIO') : globalVocab}
              disabled={isReadOnly}
              onChange={(key, value) => patchForm({ [key]: value })}
            />
          </section>

          {/* 3. MÉTODOS DE PAGO */}
          <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-2">
            <div className="flex items-center gap-2.5 pb-3 border-b border-nx-border mb-2">
              <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink">
                <CreditCard size={18} />
              </div>
              <div>
                <h2 className="text-base font-semibold text-nx-ink">
                  Métodos de pago
                </h2>
                <p className="text-xs text-nx-ink-2">
                  Activá los medios de cobro habilitados en caja. Debe quedar al menos uno activo.
                </p>
              </div>
            </div>

            <div className="divide-y divide-nx-border">
              <CobrosSwitchRow
                id="cobros-cash-nio"
                label="Efectivo en córdobas (C$)"
                help="Permite recibir pagos en moneda nacional."
                checked={form.acceptCashNio}
                disabled={isReadOnly}
                onChange={(val) => updateField('acceptCashNio', val)}
              />
              <CobrosSwitchRow
                id="cobros-cash-usd"
                label="Efectivo en dólares (US$)"
                help="Permite recibir pagos en dólares usando la tasa de cambio configurada."
                checked={form.acceptCashUsd}
                disabled={isReadOnly}
                onChange={(val) => updateField('acceptCashUsd', val)}
              />
              <CobrosSwitchRow
                id="cobros-transfer"
                label="Transferencia bancaria"
                help="Pide número de referencia al registrar el pago."
                checked={form.acceptTransfer}
                disabled={isReadOnly}
                onChange={(val) => updateField('acceptTransfer', val)}
              />
              <CobrosSwitchRow
                id="cobros-mixed-currency"
                label="Permitir pagar con córdobas y dólares en el mismo cobro"
                help="Deja combinar efectivo en C$ y US$ dentro de un mismo recibo."
                checked={form.allowMixedCurrency}
                disabled={isReadOnly}
                onChange={(val) => updateField('allowMixedCurrency', val)}
              />
            </div>
          </section>

          {/* 4. DESCUENTOS */}
          {showGlobalDiscounts && (
            <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-nx-border">
                <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink">
                  <Percent size={18} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-nx-ink">Descuentos</h2>
                  <p className="text-xs text-nx-ink-2">
                    Configurá becas individuales y beneficios para familias con varios hijos.
                  </p>
                </div>
              </div>

              <CobrosDiscountsFields
                idPrefix="cobros"
                values={form}
                vocab={getCobrosVocabulary('COLEGIO')}
                disabled={isReadOnly}
                onChange={(key, value) => patchForm({ [key]: value })}
              />
            </section>
          )}

          {/* 5. RECIBO */}
          <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-nx-border">
              <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink">
                <Receipt size={18} />
              </div>
              <div>
                <h2 className="text-base font-semibold text-nx-ink">Recibo</h2>
                <p className="text-xs text-nx-ink-2">
                  Personalizá la numeración y el texto final del recibo impreso.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="cobros-receipt-prefix"
                  className="block text-xs font-semibold text-nx-ink mb-1.5"
                >
                  Prefijo del recibo
                </label>
                <input
                  id="cobros-receipt-prefix"
                  type="text"
                  maxLength={10}
                  disabled={isReadOnly}
                  value={form.receiptPrefix}
                  onChange={(e) => updateField('receiptPrefix', e.target.value)}
                  placeholder="REC"
                  className={COBROS_INPUT_CLASS}
                />
                <p className="text-xs text-nx-ink-2 mt-1">
                  1 a 10 letras, números o guion (ej. REC).
                </p>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="cobros-receipt-footer"
                    className="block text-xs font-semibold text-nx-ink"
                  >
                    Pie del recibo
                  </label>
                  <span className="text-xs text-nx-ink-3">
                    {form.receiptFooter.length} / 1000
                  </span>
                </div>
                <textarea
                  id="cobros-receipt-footer"
                  rows={3}
                  maxLength={1000}
                  disabled={isReadOnly}
                  value={form.receiptFooter}
                  onChange={(e) => updateField('receiptFooter', e.target.value)}
                  placeholder="Ej. Gracias por su pago puntual. Conserve este recibo para cualquier consulta."
                  className="w-full p-3 rounded-lg border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <p className="text-xs text-nx-ink-2 mt-1">
                  Mensaje opcional que se imprime al pie de cada recibo.
                </p>
              </div>
            </div>
          </section>

          {/* Pie con botón guardar repetido para comodidad en formularios largos */}
          {!isReadOnly && (
            <div className="flex items-center justify-between gap-3 pt-2">
              <p className="text-xs text-nx-ink-2 flex items-center gap-1.5">
                {hasUnsavedChanges ? (
                  <span>
                    Tenés {Object.keys(changedFields).length}{' '}
                    {Object.keys(changedFields).length === 1
                      ? 'cambio sin guardar'
                      : 'cambios sin guardar'}
                    .
                  </span>
                ) : (
                  <>
                    <CheckCircle size={15} className="text-nx-accent" />
                    <span>Todo guardado.</span>
                  </>
                )}
              </p>

              <button
                type="submit"
                disabled={!canSubmit || mutation.isPending}
                className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-sm font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              >
                <FloppyDisk size={17} weight="bold" />
                <span>{mutation.isPending ? 'Guardando...' : 'Guardar cambios'}</span>
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
};
