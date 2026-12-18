import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getCobrosUnits,
  createCobrosUnit,
  updateCobrosUnit,
  parseApiError,
  type CobrosSettings,
  type CobrosUnit,
  type CobrosUnitPolicyOverrides,
  type CobrosUnitsListResponse,
  type CobrosVertical,
  type CreateCobrosUnitDto,
  type UpdateCobrosUnitDto,
} from 'api-client';
import toast from 'react-hot-toast';
import {
  Plus,
  PencilSimple,
  Eye,
  Power,
  ArrowLeft,
  FloppyDisk,
  WarningCircle,
  CheckCircle,
  GraduationCap,
  Drop,
  Buildings,
  ClockCountdown,
  Coins,
  Percent,
  Receipt,
  CircleNotch,
} from '@phosphor-icons/react';
import { useAuthStore } from '../../store/auth.store';
import { getCobrosVocabulary } from '../../utils/cobrosVocabulary';
import {
  COBROS_INPUT_CLASS,
  CobrosDiscountsFields,
  CobrosLateFeeFields,
  CobrosPartialPaymentsFields,
  formatCordobas,
  type CobrosDiscountsFormSlice,
  type CobrosLateFeeFormSlice,
  type CobrosPartialPaymentsFormSlice,
} from './CobrosPolicySections';

const LATE_FEE_OVERRIDE_KEYS: Array<keyof CobrosUnitPolicyOverrides> = [
  'lateFeeEnabled',
  'graceDays',
  'lateFeeType',
  'lateFeeValue',
  'lateFeeMode',
  'lateFeeMaxAmount',
  'lateFeeAppliesTo',
  'allowLateFeeWaiver',
];

const PARTIAL_OVERRIDE_KEYS: Array<keyof CobrosUnitPolicyOverrides> = [
  'allowPartialPayments',
  'partialPaymentOrder',
  'chargeSelection',
];

const DISCOUNT_OVERRIDE_KEYS: Array<keyof CobrosUnitPolicyOverrides> = [
  'discountsEnabled',
  'siblingDiscountEnabled',
  'siblingDiscountType',
  'siblingDiscountValue',
  'siblingDiscountAppliesFrom',
];

const VERTICAL_OPTIONS: Array<{ value: CobrosVertical; label: string }> = [
  { value: 'COLEGIO', label: 'Colegio' },
  { value: 'AGUA', label: 'Comité de agua' },
  { value: 'GENERICO', label: 'Genérico' },
];

function hasAnyKey(
  overrides: CobrosUnitPolicyOverrides | null | undefined,
  keys: Array<keyof CobrosUnitPolicyOverrides>,
): boolean {
  if (!overrides) return false;
  return keys.some((k) => overrides[k] !== undefined);
}

interface UnitEditorState {
  name: string;
  verticalType: CobrosVertical;
  receiptPrefix: string;
  studentPrefix: string;
  receiptTitle: string;
  receiptTaxId: string;
  receiptPhone: string;
  receiptAddress: string;
  receiptFooter: string;
  isDefault: boolean;

  useGeneralLateFee: boolean;
  lateFee: CobrosLateFeeFormSlice;

  useGeneralPartial: boolean;
  partial: CobrosPartialPaymentsFormSlice;

  useGeneralDiscounts: boolean;
  discounts: CobrosDiscountsFormSlice;
}

function buildLateFeeSlice(
  base: CobrosSettings,
  ov?: CobrosUnitPolicyOverrides | null,
): CobrosLateFeeFormSlice {
  const maxAmt =
    ov?.lateFeeMaxAmount !== undefined
      ? ov.lateFeeMaxAmount
      : base.lateFeeMaxAmount;
  return {
    lateFeeEnabled:
      ov?.lateFeeEnabled !== undefined
        ? Boolean(ov.lateFeeEnabled)
        : Boolean(base.lateFeeEnabled),
    graceDays: String(ov?.graceDays ?? base.graceDays ?? 0),
    lateFeeType: ov?.lateFeeType ?? base.lateFeeType,
    lateFeeValue: String(ov?.lateFeeValue ?? base.lateFeeValue ?? 0),
    lateFeeMode: ov?.lateFeeMode ?? base.lateFeeMode,
    lateFeeMaxAmount:
      maxAmt !== null && maxAmt !== undefined ? String(maxAmt) : '',
    lateFeeAppliesTo: ov?.lateFeeAppliesTo ?? base.lateFeeAppliesTo,
    allowLateFeeWaiver:
      ov?.allowLateFeeWaiver !== undefined
        ? Boolean(ov.allowLateFeeWaiver)
        : Boolean(base.allowLateFeeWaiver),
  };
}

function buildPartialSlice(
  base: CobrosSettings,
  ov?: CobrosUnitPolicyOverrides | null,
): CobrosPartialPaymentsFormSlice {
  return {
    allowPartialPayments:
      ov?.allowPartialPayments !== undefined
        ? Boolean(ov.allowPartialPayments)
        : Boolean(base.allowPartialPayments),
    partialPaymentOrder: ov?.partialPaymentOrder ?? base.partialPaymentOrder,
    chargeSelection: ov?.chargeSelection ?? base.chargeSelection,
  };
}

function buildDiscountsSlice(
  base: CobrosSettings,
  ov?: CobrosUnitPolicyOverrides | null,
): CobrosDiscountsFormSlice {
  return {
    discountsEnabled:
      ov?.discountsEnabled !== undefined
        ? Boolean(ov.discountsEnabled)
        : Boolean(base.discountsEnabled),
    siblingDiscountEnabled:
      ov?.siblingDiscountEnabled !== undefined
        ? Boolean(ov.siblingDiscountEnabled)
        : Boolean(base.siblingDiscountEnabled),
    siblingDiscountType: ov?.siblingDiscountType ?? base.siblingDiscountType,
    siblingDiscountValue: String(
      ov?.siblingDiscountValue ?? base.siblingDiscountValue ?? 0,
    ),
    siblingDiscountAppliesFrom: String(
      ov?.siblingDiscountAppliesFrom ?? base.siblingDiscountAppliesFrom ?? 2,
    ),
  };
}

function buildNewUnitState(base: CobrosSettings): UnitEditorState {
  return {
    name: '',
    verticalType: 'GENERICO',
    receiptPrefix: '',
    studentPrefix: 'C',
    receiptTitle: '',
    receiptTaxId: '',
    receiptPhone: '',
    receiptAddress: '',
    receiptFooter: '',
    isDefault: false,
    useGeneralLateFee: true,
    lateFee: buildLateFeeSlice(base, null),
    useGeneralPartial: true,
    partial: buildPartialSlice(base, null),
    useGeneralDiscounts: true,
    discounts: buildDiscountsSlice(base, null),
  };
}

function buildEditUnitState(
  unit: CobrosUnit,
  base: CobrosSettings,
): UnitEditorState {
  const ov = unit.policyOverrides;
  return {
    name: unit.name || '',
    verticalType: unit.verticalType || 'COLEGIO',
    receiptPrefix: unit.receiptPrefix || '',
    studentPrefix:
      unit.studentPrefix || (unit.verticalType === 'COLEGIO' ? 'A' : 'C'),
    receiptTitle: unit.receiptTitle || '',
    receiptTaxId: unit.receiptTaxId || '',
    receiptPhone: unit.receiptPhone || '',
    receiptAddress: unit.receiptAddress || '',
    receiptFooter: unit.receiptFooter || '',
    isDefault: Boolean(unit.isDefault),
    useGeneralLateFee: !hasAnyKey(ov, LATE_FEE_OVERRIDE_KEYS),
    lateFee: buildLateFeeSlice(base, ov),
    useGeneralPartial: !hasAnyKey(ov, PARTIAL_OVERRIDE_KEYS),
    partial: buildPartialSlice(base, ov),
    useGeneralDiscounts: !hasAnyKey(ov, DISCOUNT_OVERRIDE_KEYS),
    discounts: buildDiscountsSlice(base, ov),
  };
}

function summarizeGeneralLateFee(base: CobrosSettings): string {
  if (!base.lateFeeEnabled) {
    return 'Mora desactivada.';
  }
  const valueStr =
    base.lateFeeType === 'PERCENT'
      ? `${base.lateFeeValue}%`
      : formatCordobas(Number(base.lateFeeValue) || 0);
  const modeStr =
    base.lateFeeMode === 'MONTHLY_ACCUMULATIVE'
      ? 'mensual acumulativa'
      : 'una sola vez';
  return `Mora activa: ${valueStr} (${modeStr}), ${base.graceDays} ${
    base.graceDays === 1 ? 'día' : 'días'
  } de gracia.`;
}

function summarizeGeneralPartial(base: CobrosSettings): string {
  if (!base.allowPartialPayments) {
    return 'No permite abonos parciales.';
  }
  const order =
    base.partialPaymentOrder === 'PRINCIPAL_FIRST' ? 'la cuota' : 'la mora';
  const selection =
    base.chargeSelection === 'FREE'
      ? 'el cajero elige la cuota'
      : 'siempre la más atrasada primero';
  return `Abonos parciales activos: primero se paga ${order}, ${selection}.`;
}

function summarizeGeneralDiscounts(base: CobrosSettings): string {
  const parts: string[] = [];
  if (base.discountsEnabled) parts.push('becas por alumno activas');
  if (base.siblingDiscountEnabled) {
    const valStr =
      base.siblingDiscountType === 'PERCENT'
        ? `${base.siblingDiscountValue}%`
        : formatCordobas(Number(base.siblingDiscountValue) || 0);
    parts.push(
      `descuento por hermanos de ${valStr} desde el hijo #${base.siblingDiscountAppliesFrom}`,
    );
  }
  if (parts.length === 0) return 'Sin becas ni descuento por hermanos.';
  return parts.join('; ') + '.';
}

function VerticalBadge({ vertical }: { vertical: CobrosVertical }) {
  const vocab = getCobrosVocabulary(vertical);
  const Icon =
    vertical === 'AGUA'
      ? Drop
      : vertical === 'GENERICO'
        ? Buildings
        : GraduationCap;
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
      <Icon size={13} weight="bold" />
      <span>{vocab.verticalName}</span>
    </span>
  );
}

interface CobrosUnitsTabProps {
  serverSettings: CobrosSettings;
  isReadOnly: boolean;
}

export const CobrosUnitsTab: React.FC<CobrosUnitsTabProps> = ({
  serverSettings,
  isReadOnly,
}) => {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const unitsQueryKey = ['cobros', 'units', user?.businessId];

  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list');
  const [selectedUnit, setSelectedUnit] = useState<CobrosUnit | null>(null);
  const [draft, setDraft] = useState<UnitEditorState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingUnitId, setTogglingUnitId] = useState<string | null>(null);

  const unitsQuery = useQuery<CobrosUnitsListResponse>({
    queryKey: unitsQueryKey,
    queryFn: () => getCobrosUnits({ includeInactive: true }),
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    retry: (failureCount, err: any) => {
      const status = err?.response?.status;
      if (status === 402 || status === 403) return false;
      return failureCount < 1;
    },
  });

  const invalidateRelated = () => {
    queryClient.invalidateQueries({ queryKey: unitsQueryKey });
    queryClient.invalidateQueries({
      queryKey: ['cobros', 'settings', user?.businessId],
    });
  };

  const createMutation = useMutation({
    mutationFn: (dto: CreateCobrosUnitDto) => createCobrosUnit(dto),
    onSuccess: (created) => {
      queryClient.setQueryData<CobrosUnitsListResponse>(unitsQueryKey, (prev) => {
        if (!prev) return prev;
        const nextData = prev.data.map((u) =>
          created.isDefault ? { ...u, isDefault: false } : u,
        );
        return {
          ...prev,
          data: [...nextData, created],
          total: nextData.length + 1,
        };
      });
      invalidateRelated();
      toast.success(`Unidad «${created.name}» creada`);
      setMode('list');
      setSelectedUnit(null);
      setDraft(null);
      setFormError(null);
    },
    onError: (err: any) => {
      const msg = parseApiError(err, 'No se pudo crear la unidad de cobro.');
      setFormError(msg);
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ unitId, dto }: { unitId: string; dto: UpdateCobrosUnitDto }) =>
      updateCobrosUnit(unitId, dto),
    onSuccess: (updated) => {
      queryClient.setQueryData<CobrosUnitsListResponse>(unitsQueryKey, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          data: prev.data.map((u) => {
            if (u.id === updated.id) return updated;
            return updated.isDefault ? { ...u, isDefault: false } : u;
          }),
        };
      });
      invalidateRelated();
      toast.success(`Unidad «${updated.name}» guardada`);
      setMode('list');
      setSelectedUnit(null);
      setDraft(null);
      setFormError(null);
    },
    onError: (err: any) => {
      const msg = parseApiError(err, 'No se pudo actualizar la unidad de cobro.');
      setFormError(msg);
      toast.error(msg);
    },
  });

  const openCreate = () => {
    if (isReadOnly) return;
    setSelectedUnit(null);
    setDraft(buildNewUnitState(serverSettings));
    setFormError(null);
    setActionError(null);
    setMode('create');
  };

  const openEdit = (unit: CobrosUnit) => {
    setSelectedUnit(unit);
    setDraft(buildEditUnitState(unit, serverSettings));
    setFormError(null);
    setActionError(null);
    setMode('edit');
  };

  const backToList = () => {
    if (createMutation.isPending || updateMutation.isPending) return;
    setMode('list');
    setSelectedUnit(null);
    setDraft(null);
    setFormError(null);
  };

  const handleToggleActive = async (unit: CobrosUnit) => {
    if (isReadOnly) return;
    setActionError(null);
    setTogglingUnitId(unit.id);
    try {
      await updateCobrosUnit(unit.id, { isActive: !unit.isActive });
      invalidateRelated();
      toast.success(
        unit.isActive
          ? `Unidad «${unit.name}» desactivada`
          : `Unidad «${unit.name}» reactivada`,
      );
    } catch (err: any) {
      const msg = parseApiError(
        err,
        unit.isActive
          ? 'No se pudo desactivar la unidad de cobro.'
          : 'No se pudo reactivar la unidad de cobro.',
      );
      setActionError(msg);
      toast.error(msg);
    } finally {
      setTogglingUnitId(null);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !draft) return;
    setFormError(null);

    const vocab = getCobrosVocabulary(draft.verticalType);

    const trimmedName = draft.name.trim();
    if (!trimmedName) {
      setFormError('El nombre de la unidad es obligatorio.');
      return;
    }

    const trimmedPrefix = draft.receiptPrefix.trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,10}$/.test(trimmedPrefix)) {
      setFormError(
        'El prefijo del recibo debe tener entre 1 y 10 caracteres (solo letras, números o guion).',
      );
      return;
    }

    const trimmedStudentPrefix = draft.studentPrefix.trim().toUpperCase();
    if (trimmedStudentPrefix && !/^[A-Z0-9-]{1,10}$/.test(trimmedStudentPrefix)) {
      setFormError(
        'El prefijo de código debe tener entre 1 y 10 caracteres (solo letras, números o guion).',
      );
      return;
    }

    const overrides: CobrosUnitPolicyOverrides = {};

    // Bloque Mora
    if (!draft.useGeneralLateFee) {
      if (!draft.lateFee.lateFeeEnabled) {
        overrides.lateFeeEnabled = false;
      } else {
        const graceNum = Number(draft.lateFee.graceDays);
        if (
          draft.lateFee.graceDays.trim() === '' ||
          !Number.isInteger(graceNum) ||
          graceNum < 0 ||
          graceNum > 60
        ) {
          setFormError(
            'Los días de gracia de la unidad deben ser un número entero entre 0 y 60.',
          );
          return;
        }
        const feeVal = Number(draft.lateFee.lateFeeValue);
        if (
          draft.lateFee.lateFeeValue.trim() === '' ||
          Number.isNaN(feeVal) ||
          feeVal <= 0
        ) {
          setFormError('El valor de la mora debe ser mayor que 0.');
          return;
        }
        if (draft.lateFee.lateFeeType === 'PERCENT' && feeVal > 100) {
          setFormError('El porcentaje de mora no puede ser mayor a 100%.');
          return;
        }
        let maxAmt: number | null = null;
        if (draft.lateFee.lateFeeMaxAmount.trim() !== '') {
          const parsedMax = Number(draft.lateFee.lateFeeMaxAmount);
          if (Number.isNaN(parsedMax) || parsedMax <= 0) {
            setFormError(
              'El tope máximo de mora debe ser mayor que 0 o quedar vacío.',
            );
            return;
          }
          maxAmt = parsedMax;
        }
        const safeAppliesTo =
          !vocab.showEnrollmentInLateFee &&
          draft.lateFee.lateFeeAppliesTo === 'TUITION_AND_ENROLLMENT'
            ? 'TUITION_ONLY'
            : draft.lateFee.lateFeeAppliesTo;

        overrides.lateFeeEnabled = true;
        overrides.graceDays = graceNum;
        overrides.lateFeeType = draft.lateFee.lateFeeType;
        overrides.lateFeeValue = feeVal;
        overrides.lateFeeMode = draft.lateFee.lateFeeMode;
        overrides.lateFeeMaxAmount = maxAmt;
        overrides.lateFeeAppliesTo = safeAppliesTo;
        overrides.allowLateFeeWaiver = draft.lateFee.allowLateFeeWaiver;
      }
    }

    // Bloque Abonos
    if (!draft.useGeneralPartial) {
      if (!draft.partial.allowPartialPayments) {
        overrides.allowPartialPayments = false;
      } else {
        overrides.allowPartialPayments = true;
        overrides.partialPaymentOrder = draft.partial.partialPaymentOrder;
        overrides.chargeSelection = draft.partial.chargeSelection;
      }
    }

    // Bloque Descuentos (solo si la vertical soporta becas o descuento por hermanos)
    if (
      (vocab.showScholarships || vocab.showSiblingDiscount) &&
      !draft.useGeneralDiscounts
    ) {
      overrides.discountsEnabled = draft.discounts.discountsEnabled;
      overrides.siblingDiscountEnabled = draft.discounts.siblingDiscountEnabled;
      if (draft.discounts.siblingDiscountEnabled) {
        const sibVal = Number(draft.discounts.siblingDiscountValue);
        if (
          draft.discounts.siblingDiscountValue.trim() === '' ||
          Number.isNaN(sibVal) ||
          sibVal < 0
        ) {
          setFormError(
            'El valor del descuento por hermanos debe ser mayor o igual a 0.',
          );
          return;
        }
        if (draft.discounts.siblingDiscountType === 'PERCENT' && sibVal > 100) {
          setFormError(
            'El porcentaje de descuento por hermanos no puede ser mayor a 100%.',
          );
          return;
        }
        const sibFrom = Number(draft.discounts.siblingDiscountAppliesFrom);
        if (
          draft.discounts.siblingDiscountAppliesFrom.trim() === '' ||
          !Number.isInteger(sibFrom) ||
          sibFrom < 2 ||
          sibFrom > 20
        ) {
          setFormError(
            'Indicá desde qué hijo aplica el descuento con un número entero entre 2 y 20.',
          );
          return;
        }
        overrides.siblingDiscountType = draft.discounts.siblingDiscountType;
        overrides.siblingDiscountValue = sibVal;
        overrides.siblingDiscountAppliesFrom = sibFrom;
      }
    }

    // Si todos los bloques usan la política general, enviar policyOverrides: null
    const policyOverrides: CobrosUnitPolicyOverrides | null =
      Object.keys(overrides).length > 0 ? overrides : null;

    const payload = {
      name: trimmedName,
      verticalType: draft.verticalType,
      receiptPrefix: trimmedPrefix,
      studentPrefix:
        trimmedStudentPrefix || (draft.verticalType === 'COLEGIO' ? 'A' : 'C'),
      receiptTitle: draft.receiptTitle.trim() || null,
      receiptTaxId: draft.receiptTaxId.trim() || null,
      receiptPhone: draft.receiptPhone.trim() || null,
      receiptAddress: draft.receiptAddress.trim() || null,
      receiptFooter: draft.receiptFooter.trim() || null,
      isDefault: draft.isDefault,
      policyOverrides,
    };

    if (mode === 'create') {
      createMutation.mutate(payload);
    } else if (selectedUnit) {
      updateMutation.mutate({ unitId: selectedUnit.id, dto: payload });
    }
  };

  // ── Vista de creación / edición / detalle de unidad ──
  if (mode !== 'list' && draft) {
    const vocab = getCobrosVocabulary(draft.verticalType);
    const isSaving = createMutation.isPending || updateMutation.isPending;
    const showDiscountsSection =
      vocab.showScholarships || vocab.showSiblingDiscount;

    return (
      <form onSubmit={handleSave} className="space-y-6">
        {/* Cabecera del editor */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <button
              type="button"
              onClick={backToList}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-nx-ink-2 hover:text-nx-ink cursor-pointer"
            >
              <ArrowLeft size={14} weight="bold" />
              <span>Volver a unidades de cobro</span>
            </button>
            <h2 className="text-lg font-bold text-nx-ink">
              {mode === 'create'
                ? 'Nueva unidad de cobro'
                : isReadOnly
                  ? `Detalle de unidad · ${selectedUnit?.name || ''}`
                  : `Editar unidad · ${selectedUnit?.name || ''}`}
            </h2>
          </div>

          {!isReadOnly && (
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-sm font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer self-start sm:self-auto shrink-0"
            >
              <FloppyDisk size={17} weight="bold" />
              <span>
                {isSaving
                  ? 'Guardando...'
                  : mode === 'create'
                    ? 'Crear unidad'
                    : 'Guardar unidad'}
              </span>
            </button>
          )}
        </div>

        {formError && (
          <div
            role="alert"
            data-testid="cobros-unit-form-error"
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

        {/* 1. Datos de la unidad y recibo */}
        <section className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-nx-border">
            <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink">
              <Receipt size={18} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-nx-ink">
                Datos de la unidad y recibo
              </h3>
              <p className="text-xs text-nx-ink-2">
                Encabezado, prefijo de numeración y vertical de esta unidad de cobro.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="unit-name"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Nombre de la unidad *
              </label>
              <input
                id="unit-name"
                type="text"
                maxLength={120}
                disabled={isReadOnly}
                value={draft.name}
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, name: e.target.value } : p))
                }
                placeholder="Ej. Parroquia"
                className={COBROS_INPUT_CLASS}
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-nx-ink mb-1.5">
                Vertical *
              </span>
              <div className="flex flex-wrap gap-1.5">
                {VERTICAL_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() =>
                      setDraft((prev) => {
                        if (!prev) return prev;
                        const prevAuto =
                          prev.verticalType === 'COLEGIO' ? 'A' : 'C';
                        const shouldAutoPrefix =
                          mode === 'create' &&
                          (prev.studentPrefix.trim() === '' ||
                            prev.studentPrefix.toUpperCase() === prevAuto);
                        return {
                          ...prev,
                          verticalType: opt.value,
                          studentPrefix: shouldAutoPrefix
                            ? opt.value === 'COLEGIO'
                              ? 'A'
                              : 'C'
                            : prev.studentPrefix,
                        };
                      })
                    }
                    className={`h-10 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                      isReadOnly
                        ? 'opacity-70 cursor-not-allowed'
                        : 'cursor-pointer'
                    } ${
                      draft.verticalType === opt.value
                        ? 'border-nx-ink bg-nx-surface-2 text-nx-ink ring-1 ring-nx-ink'
                        : 'border-nx-border-strong bg-nx-surface text-nx-ink-2 hover:bg-nx-surface-2'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="unit-receipt-prefix"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Prefijo del recibo *
              </label>
              <input
                id="unit-receipt-prefix"
                type="text"
                maxLength={10}
                disabled={isReadOnly}
                value={draft.receiptPrefix}
                onChange={(e) =>
                  setDraft((p) =>
                    p
                      ? { ...p, receiptPrefix: e.target.value.toUpperCase() }
                      : p,
                  )
                }
                placeholder="Ej. PAR"
                className={`${COBROS_INPUT_CLASS} font-mono uppercase`}
              />
              <p className="text-xs text-nx-ink-2 mt-1">
                Debe ser único entre las unidades activas (1 a 10 caracteres).
              </p>
            </div>

            <div>
              <label
                htmlFor="unit-student-prefix"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Prefijo de código de {vocab.entitySingular.toLowerCase()}
              </label>
              <input
                id="unit-student-prefix"
                type="text"
                maxLength={10}
                disabled={isReadOnly}
                value={draft.studentPrefix}
                onChange={(e) =>
                  setDraft((p) =>
                    p
                      ? { ...p, studentPrefix: e.target.value.toUpperCase() }
                      : p,
                  )
                }
                placeholder={draft.verticalType === 'COLEGIO' ? 'A' : 'C'}
                className={`${COBROS_INPUT_CLASS} font-mono uppercase`}
              />
              <p className="text-xs text-nx-ink-2 mt-1">
                Se usa para numerar nuevos {vocab.entityPlural.toLowerCase()} (ej.{' '}
                {draft.verticalType === 'COLEGIO' ? 'A-0001' : 'C-0001'}).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-nx-border">
            <div>
              <label
                htmlFor="unit-receipt-title"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Encabezado del recibo
              </label>
              <input
                id="unit-receipt-title"
                type="text"
                maxLength={180}
                disabled={isReadOnly}
                value={draft.receiptTitle}
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, receiptTitle: e.target.value } : p))
                }
                placeholder="Por defecto usa el nombre de la unidad"
                className={COBROS_INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="unit-receipt-tax-id"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                RUC / identificación
              </label>
              <input
                id="unit-receipt-tax-id"
                type="text"
                maxLength={60}
                disabled={isReadOnly}
                value={draft.receiptTaxId}
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, receiptTaxId: e.target.value } : p))
                }
                placeholder="Opcional"
                className={COBROS_INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="unit-receipt-phone"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Teléfono
              </label>
              <input
                id="unit-receipt-phone"
                type="text"
                maxLength={40}
                disabled={isReadOnly}
                value={draft.receiptPhone}
                onChange={(e) =>
                  setDraft((p) => (p ? { ...p, receiptPhone: e.target.value } : p))
                }
                placeholder="Opcional"
                className={COBROS_INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="unit-receipt-address"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Dirección
              </label>
              <input
                id="unit-receipt-address"
                type="text"
                maxLength={500}
                disabled={isReadOnly}
                value={draft.receiptAddress}
                onChange={(e) =>
                  setDraft((p) =>
                    p ? { ...p, receiptAddress: e.target.value } : p,
                  )
                }
                placeholder="Opcional"
                className={COBROS_INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="unit-receipt-footer"
                className="block text-xs font-semibold text-nx-ink"
              >
                Pie del recibo
              </label>
              <span className="text-xs text-nx-ink-3">
                {draft.receiptFooter.length} / 500
              </span>
            </div>
            <textarea
              id="unit-receipt-footer"
              rows={2}
              maxLength={500}
              disabled={isReadOnly}
              value={draft.receiptFooter}
              onChange={(e) =>
                setDraft((p) => (p ? { ...p, receiptFooter: e.target.value } : p))
              }
              placeholder="Si queda vacío, usa el pie de recibo general del negocio."
              className="w-full p-3 rounded-lg border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>

          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              disabled={
                isReadOnly || Boolean(selectedUnit && !selectedUnit.isActive)
              }
              checked={draft.isDefault}
              onChange={(e) =>
                setDraft((p) => (p ? { ...p, isDefault: e.target.checked } : p))
              }
              className="w-4 h-4 rounded border-nx-border-strong"
            />
            <span className="text-xs sm:text-sm font-medium text-nx-ink">
              Marcar como unidad predeterminada
            </span>
          </label>
        </section>

        {/* 2. Mora de la unidad */}
        <section
          data-testid="unit-override-late-fee"
          className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nx-border">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink shrink-0">
                <ClockCountdown size={18} />
              </div>
              <div>
                <h3 className="text-base font-semibold text-nx-ink">Mora</h3>
                <p className="text-xs text-nx-ink-2">
                  Reglas de recargo por pago atrasado para esta unidad.
                </p>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-nx-ink cursor-pointer shrink-0">
              <input
                type="checkbox"
                data-testid="unit-use-general-late-fee"
                disabled={isReadOnly}
                checked={draft.useGeneralLateFee}
                onChange={(e) => {
                  const next = e.target.checked;
                  setDraft((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      useGeneralLateFee: next,
                      lateFee: next
                        ? prev.lateFee
                        : buildLateFeeSlice(serverSettings, null),
                    };
                  });
                }}
                className="w-4 h-4 rounded border-nx-border-strong"
              />
              <span>Usar la política general</span>
            </label>
          </div>

          {draft.useGeneralLateFee ? (
            <p className="text-xs sm:text-sm text-nx-ink-2 bg-nx-surface-2/60 border border-nx-border rounded-xl p-3.5">
              Usa la política general del negocio:{' '}
              <span className="text-nx-ink font-medium">
                {summarizeGeneralLateFee(serverSettings)}
              </span>
            </p>
          ) : (
            <CobrosLateFeeFields
              idPrefix="unit"
              values={draft.lateFee}
              vocab={vocab}
              disabled={isReadOnly}
              maxGraceDays={60}
              onChange={(key, value) =>
                setDraft((prev) =>
                  prev
                    ? { ...prev, lateFee: { ...prev.lateFee, [key]: value } }
                    : prev,
                )
              }
            />
          )}
        </section>

        {/* 3. Abonos de la unidad */}
        <section
          data-testid="unit-override-partial"
          className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nx-border">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink shrink-0">
                <Coins size={18} />
              </div>
              <div>
                <h3 className="text-base font-semibold text-nx-ink">Abonos</h3>
                <p className="text-xs text-nx-ink-2">
                  Pagos parciales y orden de cobro para esta unidad.
                </p>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-nx-ink cursor-pointer shrink-0">
              <input
                type="checkbox"
                data-testid="unit-use-general-partial"
                disabled={isReadOnly}
                checked={draft.useGeneralPartial}
                onChange={(e) => {
                  const next = e.target.checked;
                  setDraft((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      useGeneralPartial: next,
                      partial: next
                        ? prev.partial
                        : buildPartialSlice(serverSettings, null),
                    };
                  });
                }}
                className="w-4 h-4 rounded border-nx-border-strong"
              />
              <span>Usar la política general</span>
            </label>
          </div>

          {draft.useGeneralPartial ? (
            <p className="text-xs sm:text-sm text-nx-ink-2 bg-nx-surface-2/60 border border-nx-border rounded-xl p-3.5">
              Usa la política general del negocio:{' '}
              <span className="text-nx-ink font-medium">
                {summarizeGeneralPartial(serverSettings)}
              </span>
            </p>
          ) : (
            <CobrosPartialPaymentsFields
              idPrefix="unit"
              values={draft.partial}
              vocab={vocab}
              disabled={isReadOnly}
              onChange={(key, value) =>
                setDraft((prev) =>
                  prev
                    ? { ...prev, partial: { ...prev.partial, [key]: value } }
                    : prev,
                )
              }
            />
          )}
        </section>

        {/* 4. Descuentos de la unidad (oculto para GENERICO / AGUA según vocabulario) */}
        {showDiscountsSection && (
          <section
            data-testid="unit-override-discounts"
            className="bg-nx-surface rounded-2xl border border-nx-border p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nx-border">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink shrink-0">
                  <Percent size={18} />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-nx-ink">
                    Descuentos
                  </h3>
                  <p className="text-xs text-nx-ink-2">
                    {vocab.discountsSubtitle}
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-nx-ink cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  data-testid="unit-use-general-discounts"
                  disabled={isReadOnly}
                  checked={draft.useGeneralDiscounts}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setDraft((prev) => {
                      if (!prev) return prev;
                      return {
                        ...prev,
                        useGeneralDiscounts: next,
                        discounts: next
                          ? prev.discounts
                          : buildDiscountsSlice(serverSettings, null),
                      };
                    });
                  }}
                  className="w-4 h-4 rounded border-nx-border-strong"
                />
                <span>Usar la política general</span>
              </label>
            </div>

            {draft.useGeneralDiscounts ? (
              <p className="text-xs sm:text-sm text-nx-ink-2 bg-nx-surface-2/60 border border-nx-border rounded-xl p-3.5">
                Usa la política general del negocio:{' '}
                <span className="text-nx-ink font-medium">
                  {summarizeGeneralDiscounts(serverSettings)}
                </span>
              </p>
            ) : (
              <CobrosDiscountsFields
                idPrefix="unit"
                values={draft.discounts}
                vocab={vocab}
                disabled={isReadOnly}
                onChange={(key, value) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          discounts: { ...prev.discounts, [key]: value },
                        }
                      : prev,
                  )
                }
              />
            )}
          </section>
        )}

        {!isReadOnly && (
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={backToList}
              className="h-10 px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-sm font-medium text-nx-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-sm font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
            >
              <FloppyDisk size={17} weight="bold" />
              <span>
                {isSaving
                  ? 'Guardando...'
                  : mode === 'create'
                    ? 'Crear unidad'
                    : 'Guardar unidad'}
              </span>
            </button>
          </div>
        )}
      </form>
    );
  }

  // ── Vista de lista de unidades ──
  const units = unitsQuery.data?.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-nx-ink">
            Unidades de cobro
          </h2>
          <p className="text-xs sm:text-sm text-nx-ink-2 mt-0.5">
            Cada unidad maneja su propio encabezado, prefijo de recibo y reglas opcionales
            de mora, abonos o descuentos. Los métodos de pago son compartidos por toda la caja.
          </p>
        </div>

        {!isReadOnly && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer self-start sm:self-auto shrink-0"
          >
            <Plus size={16} weight="bold" />
            <span>Nueva unidad</span>
          </button>
        )}
      </div>

      {actionError && (
        <div
          role="alert"
          data-testid="admin-cobros-unit-action-error"
          className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 text-xs sm:text-sm flex items-start gap-2.5"
        >
          <WarningCircle
            size={18}
            weight="fill"
            className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
          />
          <p className="leading-relaxed">{actionError}</p>
        </div>
      )}

      {unitsQuery.isLoading ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border py-12 flex items-center justify-center gap-2.5 text-sm text-nx-ink-2">
          <CircleNotch size={18} className="animate-spin" />
          <span>Cargando unidades de cobro...</span>
        </div>
      ) : unitsQuery.isError ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-6 space-y-3">
          <p className="text-xs sm:text-sm text-red-700 dark:text-red-300">
            {parseApiError(
              unitsQuery.error,
              'No pudimos cargar las unidades de cobro.',
            )}
          </p>
          <button
            type="button"
            onClick={() => unitsQuery.refetch()}
            className="h-9 px-4 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : units.length === 0 ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-nx-ink">
            No hay unidades de cobro registradas
          </p>
          <p className="text-xs text-nx-ink-2">
            Creá una unidad para separar los recibos y reglas de cada rubro.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {units.map((unit) => {
            const vocab = getCobrosVocabulary(unit.verticalType);
            const hasLateFeeOv = hasAnyKey(
              unit.policyOverrides,
              LATE_FEE_OVERRIDE_KEYS,
            );
            const hasPartialOv = hasAnyKey(
              unit.policyOverrides,
              PARTIAL_OVERRIDE_KEYS,
            );
            const hasDiscountOv = hasAnyKey(
              unit.policyOverrides,
              DISCOUNT_OVERRIDE_KEYS,
            );
            const isRowBusy = togglingUnitId === unit.id;

            return (
              <div
                key={unit.id}
                data-testid={`admin-cobros-unit-${unit.receiptPrefix}`}
                className={`bg-nx-surface rounded-2xl border border-nx-border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  unit.isActive ? '' : 'opacity-70'
                }`}
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-base font-semibold text-nx-ink">
                      {unit.name}
                    </h3>
                    <VerticalBadge vertical={unit.verticalType} />
                    {unit.isDefault && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-nx-accent-soft text-nx-accent-ink border border-nx-accent-border">
                        <CheckCircle size={12} weight="fill" />
                        <span>Predeterminada</span>
                      </span>
                    )}
                    {!unit.isActive && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink-3 border border-nx-border">
                        Inactiva
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-nx-ink-2">
                    <span>
                      Prefijo de recibo:{' '}
                      <strong className="font-mono text-nx-ink">
                        {unit.receiptPrefix}
                      </strong>
                    </span>
                    <span>
                      Prefijo de código:{' '}
                      <strong className="font-mono text-nx-ink">
                        {unit.studentPrefix}
                      </strong>
                    </span>
                    {unit.receiptTaxId && (
                      <span>
                        RUC:{' '}
                        <strong className="text-nx-ink">
                          {unit.receiptTaxId}
                        </strong>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span
                      className={`px-2 py-0.5 rounded-md border ${
                        hasLateFeeOv
                          ? 'bg-nx-accent-soft text-nx-accent-ink border-nx-accent-border font-medium'
                          : 'bg-nx-surface-2 text-nx-ink-2 border-nx-border'
                      }`}
                    >
                      Mora: {hasLateFeeOv ? 'propia' : 'general'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border ${
                        hasPartialOv
                          ? 'bg-nx-accent-soft text-nx-accent-ink border-nx-accent-border font-medium'
                          : 'bg-nx-surface-2 text-nx-ink-2 border-nx-border'
                      }`}
                    >
                      Abonos: {hasPartialOv ? 'propia' : 'general'}
                    </span>
                    {(vocab.showScholarships || vocab.showSiblingDiscount) && (
                      <span
                        className={`px-2 py-0.5 rounded-md border ${
                          hasDiscountOv
                            ? 'bg-nx-accent-soft text-nx-accent-ink border-nx-accent-border font-medium'
                            : 'bg-nx-surface-2 text-nx-ink-2 border-nx-border'
                        }`}
                      >
                        Descuentos: {hasDiscountOv ? 'propia' : 'general'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => openEdit(unit)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer"
                  >
                    {isReadOnly ? (
                      <>
                        <Eye size={15} />
                        <span>Ver detalle</span>
                      </>
                    ) : (
                      <>
                        <PencilSimple size={15} />
                        <span>Editar</span>
                      </>
                    )}
                  </button>

                  {!isReadOnly && (
                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() => handleToggleActive(unit)}
                      className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                        unit.isActive
                          ? 'border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                          : 'border-nx-border-strong text-nx-ink hover:bg-nx-surface-2'
                      }`}
                    >
                      <Power size={15} />
                      <span>
                        {isRowBusy
                          ? 'Guardando...'
                          : unit.isActive
                            ? 'Desactivar'
                            : 'Reactivar'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
