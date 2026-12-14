import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCobrosSettings,
  updateCobrosSettings,
  parseApiError,
  type CobrosSettings,
  type CobrosLateFeeType,
  type CobrosLateFeeMode,
  type CobrosLateFeeAppliesTo,
  type CobrosPartialPaymentOrder,
  type CobrosChargeSelection,
  type CobrosSiblingDiscountType,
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
  Sparkle,
} from '@phosphor-icons/react';
import { useAuthStore } from '../../store/auth.store';

interface PoliciesFormState {
  lateFeeEnabled: boolean;
  graceDays: string;
  lateFeeType: CobrosLateFeeType;
  lateFeeValue: string;
  lateFeeMode: CobrosLateFeeMode;
  lateFeeMaxAmount: string;
  lateFeeAppliesTo: CobrosLateFeeAppliesTo;
  allowLateFeeWaiver: boolean;

  allowPartialPayments: boolean;
  partialPaymentOrder: CobrosPartialPaymentOrder;
  chargeSelection: CobrosChargeSelection;

  acceptCashNio: boolean;
  acceptCashUsd: boolean;
  acceptTransfer: boolean;
  allowMixedCurrency: boolean;

  discountsEnabled: boolean;
  siblingDiscountEnabled: boolean;
  siblingDiscountType: CobrosSiblingDiscountType;
  siblingDiscountValue: string;
  siblingDiscountAppliesFrom: string;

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

function formatCordobas(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  if (Number.isInteger(rounded)) {
    return `C$${rounded.toLocaleString('es-NI')}`;
  }
  return `C$${rounded.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface SwitchRowProps {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({
  id,
  label,
  help,
  checked,
  disabled = false,
  onChange,
}) => (
  <div className="flex items-start justify-between gap-4 py-2.5">
    <div className="min-w-0">
      <label
        htmlFor={id}
        className={`block text-sm font-medium text-nx-ink ${
          disabled ? 'cursor-default' : 'cursor-pointer'
        }`}
      >
        {label}
      </label>
      <p className="text-xs text-nx-ink-2 mt-0.5 leading-relaxed">{help}</p>
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors mt-0.5 ${
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
      } ${checked ? 'bg-nx-btn-primary-bg' : 'bg-nx-border-strong'}`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-nx-surface transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const CobrosPoliciesPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const isReadOnly = user?.role === 'CAJERO';
  const queryKey = ['cobros', 'settings', user?.businessId];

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
      queryClient.setQueryData(queryKey, updated);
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

  // Ejemplo en vivo de mora: mensualidad de C$600 que vence el 5 de marzo y se paga el 20 de mayo (76 días después)
  const liveExample = useMemo(() => {
    if (!form) return '';
    const samplePrincipal = 600;
    const sampleDaysLate = 76;

    if (!form.lateFeeEnabled) {
      return 'Con la mora desactivada, una mensualidad de C$600 que vence el 5 de marzo y se paga el 20 de mayo lleva C$0 de mora.';
    }

    const grace = parseInt(form.graceDays, 10);
    const effectiveGrace = Number.isInteger(grace) && grace >= 0 ? grace : 0;

    if (sampleDaysLate <= effectiveGrace) {
      return `Con ${effectiveGrace} días de gracia, una mensualidad de C$600 que vence el 5 de marzo y se paga el 20 de mayo todavía no genera mora (C$0).`;
    }

    const rawVal = Number(form.lateFeeValue);
    if (Number.isNaN(rawVal) || rawVal <= 0) {
      return 'Ingresá un valor de mora mayor que 0 para ver el ejemplo de cálculo.';
    }

    const baseFee =
      form.lateFeeType === 'PERCENT'
        ? (samplePrincipal * rawVal) / 100
        : rawVal;

    const effectiveDaysAfterGrace = sampleDaysLate - effectiveGrace;
    const monthsCharged = Math.max(1, Math.ceil(effectiveDaysAfterGrace / 30));

    let computedFee =
      form.lateFeeMode === 'MONTHLY_ACCUMULATIVE'
        ? baseFee * monthsCharged
        : baseFee;

    let capApplied = false;
    if (form.lateFeeMaxAmount.trim() !== '') {
      const cap = Number(form.lateFeeMaxAmount);
      if (!Number.isNaN(cap) && cap > 0 && computedFee > cap) {
        computedFee = cap;
        capApplied = true;
      }
    }

    const detailParts: string[] = [];
    if (form.lateFeeMode === 'MONTHLY_ACCUMULATIVE') {
      detailParts.push(
        `${monthsCharged} ${monthsCharged === 1 ? 'mes' : 'meses'} tras ${effectiveGrace} ${
          effectiveGrace === 1 ? 'día' : 'días'
        } de gracia`,
      );
    } else if (effectiveGrace > 0) {
      detailParts.push(
        `cobrando una sola vez tras ${effectiveGrace} ${
          effectiveGrace === 1 ? 'día' : 'días'
        } de gracia`,
      );
    }
    if (capApplied) {
      detailParts.push('con tope máximo aplicado');
    }

    const suffix = detailParts.length > 0 ? ` (${detailParts.join(', ')})` : '';
    return `Una mensualidad de C$600 que vence el 5 de marzo y se paga el 20 de mayo lleva ${formatCordobas(
      computedFee,
    )} de mora${suffix}.`;
  }, [form]);

  const validateForm = (state: PoliciesFormState): string | null => {
    // 1. Métodos de pago: al menos 1 habilitado
    if (!state.acceptCashNio && !state.acceptCashUsd && !state.acceptTransfer) {
      return 'Debés mantener al menos un método de pago habilitado (efectivo en córdobas, efectivo en dólares o transferencia).';
    }

    // 2. Días de gracia: entero 0–60
    const graceNum = Number(state.graceDays);
    if (
      state.graceDays.trim() === '' ||
      !Number.isInteger(graceNum) ||
      graceNum < 0 ||
      graceNum > 60
    ) {
      return 'Los días de gracia deben ser un número entero entre 0 y 60.';
    }

    // 3. Valor de la mora: > 0 y ≤ 100 si es porcentaje
    const lateFeeVal = Number(state.lateFeeValue);
    if (state.lateFeeValue.trim() === '' || Number.isNaN(lateFeeVal) || lateFeeVal <= 0) {
      return 'El valor de la mora debe ser mayor que 0.';
    }
    if (state.lateFeeType === 'PERCENT' && lateFeeVal > 100) {
      return 'El porcentaje de mora no puede ser mayor a 100%.';
    }

    // 4. Tope máximo de mora: vacío (null) o > 0
    if (state.lateFeeMaxAmount.trim() !== '') {
      const maxVal = Number(state.lateFeeMaxAmount);
      if (Number.isNaN(maxVal) || maxVal <= 0) {
        return 'El tope máximo de mora debe ser mayor que 0 o quedar vacío.';
      }
    }

    // 5. Descuento por hermanos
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

    // 6. Prefijo y pie de recibo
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

  const updateField = <K extends keyof PoliciesFormState>(
    key: K,
    value: PoliciesFormState[K],
  ) => {
    setFormError(null);
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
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

  if (!form) return null;

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink disabled:opacity-60 disabled:cursor-not-allowed';

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl mx-auto space-y-6 pb-10">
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

        {!isReadOnly && (
          <button
            type="submit"
            disabled={!canSubmit || mutation.isPending}
            className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-sm font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <FloppyDisk size={17} weight="bold" />
            <span>{mutation.isPending ? 'Guardando...' : 'Guardar cambios'}</span>
          </button>
        )}
      </div>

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

        <SwitchRow
          id="cobros-late-fee-enabled"
          label="Activar mora por pago atrasado"
          help="Si la desactivás, las cuotas vencidas no generarán recargo automático."
          checked={form.lateFeeEnabled}
          disabled={isReadOnly}
          onChange={(val) => updateField('lateFeeEnabled', val)}
        />

        {form.lateFeeEnabled && (
          <div className="space-y-5 pt-2 border-t border-nx-border">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="cobros-grace-days"
                  className="block text-xs font-semibold text-nx-ink mb-1.5"
                >
                  Días de gracia
                </label>
                <input
                  id="cobros-grace-days"
                  type="number"
                  min={0}
                  max={60}
                  step={1}
                  disabled={isReadOnly}
                  value={form.graceDays}
                  onChange={(e) => updateField('graceDays', e.target.value)}
                  className={inputClass}
                />
                <p className="text-xs text-nx-ink-2 mt-1">
                  Días después del vencimiento antes de cobrar mora (0 a 60).
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-nx-ink mb-1.5">
                  Tipo de mora
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-nx-surface-2 border border-nx-border">
                  {(
                    [
                      { value: 'FIXED' as CobrosLateFeeType, label: 'Monto fijo' },
                      { value: 'PERCENT' as CobrosLateFeeType, label: 'Porcentaje' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => updateField('lateFeeType', opt.value)}
                      className={`h-8 px-2 rounded-md text-xs font-medium transition-colors ${
                        isReadOnly ? 'cursor-not-allowed' : 'cursor-pointer'
                      } ${
                        form.lateFeeType === opt.value
                          ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                          : 'text-nx-ink-2 hover:text-nx-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-nx-ink-2 mt-1">
                  Elegí si es una suma fija en córdobas o un porcentaje.
                </p>
              </div>

              <div>
                <label
                  htmlFor="cobros-late-fee-value"
                  className="block text-xs font-semibold text-nx-ink mb-1.5"
                >
                  {form.lateFeeType === 'PERCENT' ? 'Porcentaje (%)' : 'Monto en C$'}
                </label>
                <input
                  id="cobros-late-fee-value"
                  type="number"
                  min={0.01}
                  max={form.lateFeeType === 'PERCENT' ? 100 : undefined}
                  step="any"
                  disabled={isReadOnly}
                  value={form.lateFeeValue}
                  onChange={(e) => updateField('lateFeeValue', e.target.value)}
                  className={inputClass}
                />
                <p className="text-xs text-nx-ink-2 mt-1">
                  {form.lateFeeType === 'PERCENT'
                    ? 'Mayor a 0 y hasta 100% del monto de la cuota.'
                    : 'Monto en córdobas que se aplica por mora.'}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-nx-ink mb-2">
                ¿Cómo se cobra?
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      value: 'ONCE_PER_CHARGE' as CobrosLateFeeMode,
                      title: 'Una sola vez por cuota vencida',
                      desc: 'El recargo se aplica una única vez al vencer los días de gracia.',
                    },
                    {
                      value: 'MONTHLY_ACCUMULATIVE' as CobrosLateFeeMode,
                      title: 'Se suma cada mes que la cuota siga sin pagarse',
                      desc: 'Cada mes adicional de atraso vuelve a sumar la mora.',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => updateField('lateFeeMode', opt.value)}
                    className={`p-3.5 rounded-xl border text-left transition-all ${
                      isReadOnly ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                    } ${
                      form.lateFeeMode === opt.value
                        ? 'border-nx-ink bg-nx-surface-2 ring-1 ring-nx-ink'
                        : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2/60'
                    }`}
                  >
                    <p className="text-xs sm:text-sm font-semibold text-nx-ink">
                      {opt.title}
                    </p>
                    <p className="text-xs text-nx-ink-2 mt-1 leading-relaxed">
                      {opt.desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="cobros-late-fee-max"
                  className="block text-xs font-semibold text-nx-ink mb-1.5"
                >
                  Tope máximo de mora en C$ (opcional)
                </label>
                <input
                  id="cobros-late-fee-max"
                  type="number"
                  min={0.01}
                  step="any"
                  disabled={isReadOnly}
                  value={form.lateFeeMaxAmount}
                  onChange={(e) => updateField('lateFeeMaxAmount', e.target.value)}
                  placeholder="Sin tope"
                  className={inputClass}
                />
                <p className="text-xs text-nx-ink-2 mt-1">
                  Dejalo vacío si no querés poner un límite máximo por cuota.
                </p>
              </div>

              <div>
                <label
                  htmlFor="cobros-late-fee-applies"
                  className="block text-xs font-semibold text-nx-ink mb-1.5"
                >
                  A qué cargos aplica
                </label>
                <select
                  id="cobros-late-fee-applies"
                  disabled={isReadOnly}
                  value={form.lateFeeAppliesTo}
                  onChange={(e) =>
                    updateField(
                      'lateFeeAppliesTo',
                      e.target.value as CobrosLateFeeAppliesTo,
                    )
                  }
                  className={inputClass}
                >
                  <option value="TUITION_ONLY">Solo mensualidades</option>
                  <option value="TUITION_AND_ENROLLMENT">
                    Mensualidades y matrícula
                  </option>
                  <option value="ALL">Todos los cargos</option>
                </select>
                <p className="text-xs text-nx-ink-2 mt-1">
                  Indicá qué conceptos generan mora cuando se atrasan.
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-nx-border">
              <SwitchRow
                id="cobros-allow-waiver"
                label="Permitir que el encargado exonere la mora"
                help="Autoriza al encargado a quitar la mora de una cuota al momento de cobrar."
                checked={form.allowLateFeeWaiver}
                disabled={isReadOnly}
                onChange={(val) => updateField('allowLateFeeWaiver', val)}
              />
            </div>
          </div>
        )}

        {/* Ejemplo en vivo */}
        <div
          data-testid="cobros-live-example"
          className="p-4 rounded-xl bg-nx-accent-soft border border-nx-accent-border flex items-start gap-3"
        >
          <Sparkle
            size={18}
            weight="fill"
            className="text-nx-accent-ink shrink-0 mt-0.5"
          />
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-nx-accent-ink">
              Ejemplo en vivo
            </p>
            <p className="text-xs sm:text-sm text-nx-ink leading-relaxed">
              {liveExample}
            </p>
          </div>
        </div>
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

        <SwitchRow
          id="cobros-allow-partial"
          label="Permitir abonos parciales"
          help="Permite cobrar una parte del saldo pendiente y dejar el resto abierto."
          checked={form.allowPartialPayments}
          disabled={isReadOnly}
          onChange={(val) => updateField('allowPartialPayments', val)}
        />

        {form.allowPartialPayments && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-nx-border">
            <div>
              <label
                htmlFor="cobros-partial-order"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Primero se paga
              </label>
              <select
                id="cobros-partial-order"
                disabled={isReadOnly}
                value={form.partialPaymentOrder}
                onChange={(e) =>
                  updateField(
                    'partialPaymentOrder',
                    e.target.value as CobrosPartialPaymentOrder,
                  )
                }
                className={inputClass}
              >
                <option value="LATE_FEE_FIRST">La mora</option>
                <option value="PRINCIPAL_FIRST">La cuota</option>
              </select>
              <p className="text-xs text-nx-ink-2 mt-1">
                Define a qué parte se descuenta primero un abono parcial.
              </p>
            </div>

            <div>
              <label
                htmlFor="cobros-charge-selection"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Orden de los meses
              </label>
              <select
                id="cobros-charge-selection"
                disabled={isReadOnly}
                value={form.chargeSelection}
                onChange={(e) =>
                  updateField(
                    'chargeSelection',
                    e.target.value as CobrosChargeSelection,
                  )
                }
                className={inputClass}
              >
                <option value="OLDEST_FIRST">Siempre el más atrasado primero</option>
                <option value="FREE">El cajero elige</option>
              </select>
              <p className="text-xs text-nx-ink-2 mt-1">
                Establece si el sistema exige cancelar primero el mes más antiguo.
              </p>
            </div>
          </div>
        )}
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
          <SwitchRow
            id="cobros-cash-nio"
            label="Efectivo en córdobas (C$)"
            help="Permite recibir pagos en moneda nacional."
            checked={form.acceptCashNio}
            disabled={isReadOnly}
            onChange={(val) => updateField('acceptCashNio', val)}
          />
          <SwitchRow
            id="cobros-cash-usd"
            label="Efectivo en dólares (US$)"
            help="Permite recibir pagos en dólares usando la tasa de cambio configurada."
            checked={form.acceptCashUsd}
            disabled={isReadOnly}
            onChange={(val) => updateField('acceptCashUsd', val)}
          />
          <SwitchRow
            id="cobros-transfer"
            label="Transferencia bancaria"
            help="Pide número de referencia al registrar el pago."
            checked={form.acceptTransfer}
            disabled={isReadOnly}
            onChange={(val) => updateField('acceptTransfer', val)}
          />
          <SwitchRow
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

        <div className="divide-y divide-nx-border">
          <SwitchRow
            id="cobros-discounts-enabled"
            label="Becas por alumno"
            help="Permite asignar un porcentaje o monto de beca en la ficha de cada alumno."
            checked={form.discountsEnabled}
            disabled={isReadOnly}
            onChange={(val) => updateField('discountsEnabled', val)}
          />
          <SwitchRow
            id="cobros-sibling-enabled"
            label="Descuento por hermanos"
            help="Aplica un descuento automático cuando una familia tiene varios hijos inscritos."
            checked={form.siblingDiscountEnabled}
            disabled={isReadOnly}
            onChange={(val) => updateField('siblingDiscountEnabled', val)}
          />
        </div>

        {form.siblingDiscountEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-nx-border">
            <div>
              <label className="block text-xs font-semibold text-nx-ink mb-1.5">
                Tipo de descuento
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-nx-surface-2 border border-nx-border">
                {(
                  [
                    {
                      value: 'PERCENT' as CobrosSiblingDiscountType,
                      label: 'Porcentaje',
                    },
                    {
                      value: 'FIXED' as CobrosSiblingDiscountType,
                      label: 'Monto fijo',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => updateField('siblingDiscountType', opt.value)}
                    className={`h-8 px-2 rounded-md text-xs font-medium transition-colors ${
                      isReadOnly ? 'cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      form.siblingDiscountType === opt.value
                        ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                        : 'text-nx-ink-2 hover:text-nx-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-nx-ink-2 mt-1">
                Porcentaje sobre la cuota o monto fijo en C$.
              </p>
            </div>

            <div>
              <label
                htmlFor="cobros-sibling-value"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                {form.siblingDiscountType === 'PERCENT'
                  ? 'Valor (%)'
                  : 'Valor (C$)'}
              </label>
              <input
                id="cobros-sibling-value"
                type="number"
                min={0}
                max={form.siblingDiscountType === 'PERCENT' ? 100 : undefined}
                step="any"
                disabled={isReadOnly}
                value={form.siblingDiscountValue}
                onChange={(e) =>
                  updateField('siblingDiscountValue', e.target.value)
                }
                className={inputClass}
              />
              <p className="text-xs text-nx-ink-2 mt-1">
                {form.siblingDiscountType === 'PERCENT'
                  ? 'De 0 a 100%.'
                  : 'Monto en córdobas (mayor o igual a 0).'}
              </p>
            </div>

            <div>
              <label
                htmlFor="cobros-sibling-from"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Desde qué hijo aplica
              </label>
              <input
                id="cobros-sibling-from"
                type="number"
                min={2}
                max={20}
                step={1}
                disabled={isReadOnly}
                value={form.siblingDiscountAppliesFrom}
                onChange={(e) =>
                  updateField('siblingDiscountAppliesFrom', e.target.value)
                }
                className={inputClass}
              />
              <p className="text-xs text-nx-ink-2 mt-1">
                Ej. 2 aplica desde el segundo hijo (rango 2 a 20).
              </p>
            </div>
          </div>
        )}
      </section>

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
              className={inputClass}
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
  );
};
