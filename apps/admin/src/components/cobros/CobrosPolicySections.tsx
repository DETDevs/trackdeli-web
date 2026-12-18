import React from 'react';
import { Sparkle } from '@phosphor-icons/react';
import type {
  CobrosChargeSelection,
  CobrosLateFeeAppliesTo,
  CobrosLateFeeMode,
  CobrosLateFeeType,
  CobrosPartialPaymentOrder,
  CobrosSiblingDiscountType,
} from 'api-client';
import type { CobrosVocabulary } from '../../utils/cobrosVocabulary';

export const COBROS_INPUT_CLASS =
  'w-full h-10 px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink disabled:opacity-60 disabled:cursor-not-allowed';

export function formatCordobas(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  if (Number.isInteger(rounded)) {
    return `C$${rounded.toLocaleString('es-NI')}`;
  }
  return `C$${rounded.toLocaleString('es-NI', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface CobrosLateFeeFormSlice {
  lateFeeEnabled: boolean;
  graceDays: string;
  lateFeeType: CobrosLateFeeType;
  lateFeeValue: string;
  lateFeeMode: CobrosLateFeeMode;
  lateFeeMaxAmount: string;
  lateFeeAppliesTo: CobrosLateFeeAppliesTo;
  allowLateFeeWaiver: boolean;
}

export interface CobrosPartialPaymentsFormSlice {
  allowPartialPayments: boolean;
  partialPaymentOrder: CobrosPartialPaymentOrder;
  chargeSelection: CobrosChargeSelection;
}

export interface CobrosDiscountsFormSlice {
  discountsEnabled: boolean;
  siblingDiscountEnabled: boolean;
  siblingDiscountType: CobrosSiblingDiscountType;
  siblingDiscountValue: string;
  siblingDiscountAppliesFrom: string;
}

export function computeCobrosLateFeeExample(
  form: CobrosLateFeeFormSlice,
  vocab: CobrosVocabulary,
): string {
  const samplePrincipal = 600;
  const sampleDaysLate = 76;

  if (!form.lateFeeEnabled) {
    return `Con la mora desactivada, ${vocab.liveExampleChargeLower} de C$600 que vence el 5 de marzo y se paga el 20 de mayo lleva C$0 de mora.`;
  }

  const grace = parseInt(form.graceDays, 10);
  const effectiveGrace = Number.isInteger(grace) && grace >= 0 ? grace : 0;

  if (sampleDaysLate <= effectiveGrace) {
    return `Con ${effectiveGrace} días de gracia, ${vocab.liveExampleChargeLower} de C$600 que vence el 5 de marzo y se paga el 20 de mayo todavía no genera mora (C$0).`;
  }

  const rawVal = Number(form.lateFeeValue);
  if (Number.isNaN(rawVal) || rawVal <= 0) {
    return 'Ingresá un valor de mora mayor que 0 para ver el ejemplo de cálculo.';
  }

  const baseFee =
    form.lateFeeType === 'PERCENT' ? (samplePrincipal * rawVal) / 100 : rawVal;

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
  return `${vocab.liveExampleChargeCapitalized} de C$600 que vence el 5 de marzo y se paga el 20 de mayo lleva ${formatCordobas(
    computedFee,
  )} de mora${suffix}.`;
}

export interface CobrosSwitchRowProps {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

export const CobrosSwitchRow: React.FC<CobrosSwitchRowProps> = ({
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

interface CobrosLateFeeFieldsProps {
  idPrefix: string;
  values: CobrosLateFeeFormSlice;
  vocab: CobrosVocabulary;
  disabled: boolean;
  maxGraceDays?: number;
  onChange: <K extends keyof CobrosLateFeeFormSlice>(
    key: K,
    value: CobrosLateFeeFormSlice[K],
  ) => void;
}

export const CobrosLateFeeFields: React.FC<CobrosLateFeeFieldsProps> = ({
  idPrefix,
  values,
  vocab,
  disabled,
  maxGraceDays = 60,
  onChange,
}) => {
  const liveExample = computeCobrosLateFeeExample(values, vocab);
  const safeAppliesTo: CobrosLateFeeAppliesTo =
    !vocab.showEnrollmentInLateFee &&
    values.lateFeeAppliesTo === 'TUITION_AND_ENROLLMENT'
      ? 'TUITION_ONLY'
      : values.lateFeeAppliesTo;

  return (
    <div className="space-y-5">
      <CobrosSwitchRow
        id={`${idPrefix}-late-fee-enabled`}
        label="Activar mora por pago atrasado"
        help="Si la desactivás, las cuotas vencidas no generarán recargo automático."
        checked={values.lateFeeEnabled}
        disabled={disabled}
        onChange={(val) => onChange('lateFeeEnabled', val)}
      />

      {values.lateFeeEnabled && (
        <div className="space-y-5 pt-2 border-t border-nx-border">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`${idPrefix}-grace-days`}
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Días de gracia
              </label>
              <input
                id={`${idPrefix}-grace-days`}
                type="number"
                min={0}
                max={maxGraceDays}
                step={1}
                disabled={disabled}
                value={values.graceDays}
                onChange={(e) => onChange('graceDays', e.target.value)}
                className={COBROS_INPUT_CLASS}
              />
              <p className="text-xs text-nx-ink-2 mt-1">
                Días después del vencimiento antes de cobrar mora (0 a {maxGraceDays}).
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
                    disabled={disabled}
                    onClick={() => onChange('lateFeeType', opt.value)}
                    className={`h-8 px-2 rounded-md text-xs font-medium transition-colors ${
                      disabled ? 'cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      values.lateFeeType === opt.value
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
                htmlFor={`${idPrefix}-late-fee-value`}
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                {values.lateFeeType === 'PERCENT' ? 'Porcentaje (%)' : 'Monto en C$'}
              </label>
              <input
                id={`${idPrefix}-late-fee-value`}
                type="number"
                min={0.01}
                max={values.lateFeeType === 'PERCENT' ? 100 : undefined}
                step="any"
                disabled={disabled}
                value={values.lateFeeValue}
                onChange={(e) => onChange('lateFeeValue', e.target.value)}
                className={COBROS_INPUT_CLASS}
              />
              <p className="text-xs text-nx-ink-2 mt-1">
                {values.lateFeeType === 'PERCENT'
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
                  disabled={disabled}
                  onClick={() => onChange('lateFeeMode', opt.value)}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    disabled ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                  } ${
                    values.lateFeeMode === opt.value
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
                htmlFor={`${idPrefix}-late-fee-max`}
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Tope máximo de mora en C$ (opcional)
              </label>
              <input
                id={`${idPrefix}-late-fee-max`}
                type="number"
                min={0.01}
                step="any"
                disabled={disabled}
                value={values.lateFeeMaxAmount}
                onChange={(e) => onChange('lateFeeMaxAmount', e.target.value)}
                placeholder="Sin tope"
                className={COBROS_INPUT_CLASS}
              />
              <p className="text-xs text-nx-ink-2 mt-1">
                Dejalo vacío si no querés poner un límite máximo por cuota.
              </p>
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-late-fee-applies`}
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                A qué cargos aplica
              </label>
              <select
                id={`${idPrefix}-late-fee-applies`}
                disabled={disabled}
                value={safeAppliesTo}
                onChange={(e) =>
                  onChange(
                    'lateFeeAppliesTo',
                    e.target.value as CobrosLateFeeAppliesTo,
                  )
                }
                className={COBROS_INPUT_CLASS}
              >
                {vocab.lateFeeAppliesOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-nx-ink-2 mt-1">
                Indicá qué conceptos generan mora cuando se atrasan.
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-nx-border">
            <CobrosSwitchRow
              id={`${idPrefix}-allow-waiver`}
              label="Permitir que el encargado exonere la mora"
              help="Autoriza al encargado a quitar la mora de una cuota al momento de cobrar."
              checked={values.allowLateFeeWaiver}
              disabled={disabled}
              onChange={(val) => onChange('allowLateFeeWaiver', val)}
            />
          </div>
        </div>
      )}

      <div
        data-testid={`${idPrefix}-live-example`}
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
    </div>
  );
};

interface CobrosPartialPaymentsFieldsProps {
  idPrefix: string;
  values: CobrosPartialPaymentsFormSlice;
  vocab: CobrosVocabulary;
  disabled: boolean;
  onChange: <K extends keyof CobrosPartialPaymentsFormSlice>(
    key: K,
    value: CobrosPartialPaymentsFormSlice[K],
  ) => void;
}

export const CobrosPartialPaymentsFields: React.FC<
  CobrosPartialPaymentsFieldsProps
> = ({ idPrefix, values, vocab, disabled, onChange }) => (
  <div className="space-y-4">
    <CobrosSwitchRow
      id={`${idPrefix}-allow-partial`}
      label="Permitir abonos parciales"
      help="Permite cobrar una parte del saldo pendiente y dejar el resto abierto."
      checked={values.allowPartialPayments}
      disabled={disabled}
      onChange={(val) => onChange('allowPartialPayments', val)}
    />

    {values.allowPartialPayments && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-nx-border">
        <div>
          <label
            htmlFor={`${idPrefix}-partial-order`}
            className="block text-xs font-semibold text-nx-ink mb-1.5"
          >
            Primero se paga
          </label>
          <select
            id={`${idPrefix}-partial-order`}
            disabled={disabled}
            value={values.partialPaymentOrder}
            onChange={(e) =>
              onChange(
                'partialPaymentOrder',
                e.target.value as CobrosPartialPaymentOrder,
              )
            }
            className={COBROS_INPUT_CLASS}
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
            htmlFor={`${idPrefix}-charge-selection`}
            className="block text-xs font-semibold text-nx-ink mb-1.5"
          >
            {vocab.chargeSelectionLabel}
          </label>
          <select
            id={`${idPrefix}-charge-selection`}
            disabled={disabled}
            value={values.chargeSelection}
            onChange={(e) =>
              onChange(
                'chargeSelection',
                e.target.value as CobrosChargeSelection,
              )
            }
            className={COBROS_INPUT_CLASS}
          >
            <option value="OLDEST_FIRST">{vocab.chargeSelectionOldestLabel}</option>
            <option value="FREE">El cajero elige</option>
          </select>
          <p className="text-xs text-nx-ink-2 mt-1">{vocab.chargeSelectionHelp}</p>
        </div>
      </div>
    )}
  </div>
);

interface CobrosDiscountsFieldsProps {
  idPrefix: string;
  values: CobrosDiscountsFormSlice;
  vocab: CobrosVocabulary;
  disabled: boolean;
  onChange: <K extends keyof CobrosDiscountsFormSlice>(
    key: K,
    value: CobrosDiscountsFormSlice[K],
  ) => void;
}

export const CobrosDiscountsFields: React.FC<CobrosDiscountsFieldsProps> = ({
  idPrefix,
  values,
  vocab,
  disabled,
  onChange,
}) => {
  if (!vocab.showScholarships && !vocab.showSiblingDiscount) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div className="divide-y divide-nx-border">
        {vocab.showScholarships && (
          <CobrosSwitchRow
            id={`${idPrefix}-discounts-enabled`}
            label="Becas por alumno"
            help="Permite asignar un porcentaje o monto de beca en la ficha de cada alumno."
            checked={values.discountsEnabled}
            disabled={disabled}
            onChange={(val) => onChange('discountsEnabled', val)}
          />
        )}
        {vocab.showSiblingDiscount && (
          <CobrosSwitchRow
            id={`${idPrefix}-sibling-enabled`}
            label="Descuento por hermanos"
            help="Aplica un descuento automático cuando una familia tiene varios hijos inscritos."
            checked={values.siblingDiscountEnabled}
            disabled={disabled}
            onChange={(val) => onChange('siblingDiscountEnabled', val)}
          />
        )}
      </div>

      {vocab.showSiblingDiscount && values.siblingDiscountEnabled && (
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
                  disabled={disabled}
                  onClick={() => onChange('siblingDiscountType', opt.value)}
                  className={`h-8 px-2 rounded-md text-xs font-medium transition-colors ${
                    disabled ? 'cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    values.siblingDiscountType === opt.value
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
              htmlFor={`${idPrefix}-sibling-value`}
              className="block text-xs font-semibold text-nx-ink mb-1.5"
            >
              {values.siblingDiscountType === 'PERCENT' ? 'Valor (%)' : 'Valor (C$)'}
            </label>
            <input
              id={`${idPrefix}-sibling-value`}
              type="number"
              min={0}
              max={values.siblingDiscountType === 'PERCENT' ? 100 : undefined}
              step="any"
              disabled={disabled}
              value={values.siblingDiscountValue}
              onChange={(e) => onChange('siblingDiscountValue', e.target.value)}
              className={COBROS_INPUT_CLASS}
            />
            <p className="text-xs text-nx-ink-2 mt-1">
              {values.siblingDiscountType === 'PERCENT'
                ? 'De 0 a 100%.'
                : 'Monto en córdobas (mayor o igual a 0).'}
            </p>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-sibling-from`}
              className="block text-xs font-semibold text-nx-ink mb-1.5"
            >
              Desde qué hijo aplica
            </label>
            <input
              id={`${idPrefix}-sibling-from`}
              type="number"
              min={2}
              max={20}
              step={1}
              disabled={disabled}
              value={values.siblingDiscountAppliesFrom}
              onChange={(e) =>
                onChange('siblingDiscountAppliesFrom', e.target.value)
              }
              className={COBROS_INPUT_CLASS}
            />
            <p className="text-xs text-nx-ink-2 mt-1">
              Ej. 2 aplica desde el segundo hijo (rango 2 a 20).
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
