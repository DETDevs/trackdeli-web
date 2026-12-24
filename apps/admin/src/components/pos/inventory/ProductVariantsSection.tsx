import React, { useState, useMemo } from 'react';
import {
  Plus,
  X,
  Check,
  Question,
  WarningCircle,
  Barcode,
  CircleNotch,
} from '@phosphor-icons/react';
import { generateNextPosBarcode, type PosProductVariantDetail } from 'api-client';
import toast from 'react-hot-toast';
import { formatCurrency } from '../../../utils/formatters';
import { BarcodeScanButton } from '../../common/BarcodeScanButton';
import { lookupProductByBarcodeViaApi } from '../../../utils/barcodeMatching';
import type { ProductField } from './ListFieldSelect';

export const MAX_VARIANTS = 100;

export interface DraftVariantRow {
  comboKey: string;
  label: string;
  variantValues: Record<string, string>;
  existingId?: string;
  existingStock?: number;
  priceText: string;
  costText: string;
  barcode: string;
  sku: string;
  initialStockText: string;
  isActive: boolean;
  excluded: boolean;
  error?: string | null;
  savedOk?: boolean;
}

export interface VariantsDraftState {
  enabled: boolean;
  samePrice: boolean;
  sameCost: boolean;
  selectedAxisKeys: string[];
  axisValues: Record<string, string[]>;
  valuePriceDeltas: Record<string, number>;
  rows: Record<string, DraftVariantRow>;
}

export function normalizeVariantKeyText(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function makeCanonicalComboKey(
  values: Record<string, string> | null | undefined,
): string {
  if (!values) return '';
  return Object.keys(values)
    .sort()
    .map((k) => `${k.toLowerCase()}=${normalizeVariantKeyText(values[k] || '')}`)
    .join('|');
}

export function formatVariantValueLabel(
  raw: string,
  suggestions: string[],
  axisKey: string,
): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  const norm = normalizeVariantKeyText(clean);
  const matchedSuggestion = suggestions.find(
    (s) => normalizeVariantKeyText(s) === norm,
  );
  if (matchedSuggestion) return matchedSuggestion;

  // Tallas estándar o siglas cortas en mayúscula (XL, XXXL, S, M, L, XS, XXL)
  const isTallaAxis = normalizeVariantKeyText(axisKey) === 'talla';
  if (/^(x{0,4}[sml]|xs|sm|md|lg|xl|xxl|xxxl)$/i.test(clean)) {
    if (isTallaAxis || clean === clean.toUpperCase()) {
      return clean.toUpperCase();
    }
  }
  if (
    clean === clean.toUpperCase() &&
    /^[A-Z0-9\s-]{2,6}$/.test(clean) &&
    /[A-Z]/.test(clean)
  ) {
    return clean;
  }
  // Valores con dígitos + unidad (ej. "256 GB", "500 ml", "16GB")
  if (/\d/.test(clean)) {
    return clean;
  }

  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

export function extractFieldOptionLabels(field: ProductField): string[] {
  if (Array.isArray(field.fieldOptions) && field.fieldOptions.length > 0) {
    return field.fieldOptions
      .filter((o) => o.isActive !== false)
      .map((o) => o.label);
  }
  if (Array.isArray(field.options)) {
    return field.options
      .map((o) => (typeof o === 'string' ? o : o.isActive !== false ? o.label : ''))
      .filter(Boolean);
  }
  return [];
}

export function countTotalCombinations(
  axisKeys: string[],
  axisValues: Record<string, string[]>,
): number {
  const active = axisKeys
    .map((k) => (axisValues[k] || []).filter(Boolean).length)
    .filter((n) => n > 0);
  if (active.length === 0) return 0;
  return active.reduce((acc, n) => acc * n, 1);
}

export function isComboChecked(
  state: VariantsDraftState,
  comboKey: string,
): boolean {
  const row = state.rows[comboKey];
  if (!row) return true;
  return !row.excluded && row.isActive;
}

export function buildCombinations(
  axisKeys: string[],
  axisValues: Record<string, string[]>,
): Array<{ comboKey: string; label: string; variantValues: Record<string, string> }> {
  const activeAxes = axisKeys
    .map((k) => ({ key: k, values: (axisValues[k] || []).filter(Boolean) }))
    .filter((a) => a.values.length > 0);
  if (activeAxes.length === 0) return [];

  let combos: Array<{ labels: string[]; values: Record<string, string> }> = [
    { labels: [], values: {} },
  ];
  for (const ax of activeAxes) {
    const next: Array<{ labels: string[]; values: Record<string, string> }> = [];
    for (const prefix of combos) {
      for (const val of ax.values) {
        next.push({
          labels: [...prefix.labels, val],
          values: { ...prefix.values, [ax.key]: val },
        });
        if (next.length > MAX_VARIANTS + 1) break;
      }
      if (next.length > MAX_VARIANTS + 1) break;
    }
    combos = next;
  }

  return combos.map((c) => ({
    comboKey: makeCanonicalComboKey(c.values),
    label: c.labels.join(' / '),
    variantValues: c.values,
  }));
}

export function hydrateVariantsDraftFromExisting(
  variantAxes: string[] | null | undefined,
  existingVariants: PosProductVariantDetail[],
  parentPrice: number,
  parentCost: number | null,
): VariantsDraftState {
  const axes = Array.isArray(variantAxes) ? variantAxes.map(String) : [];
  const axisValues: Record<string, string[]> = {};
  for (const k of axes) axisValues[k] = [];

  const rows: Record<string, DraftVariantRow> = {};
  let allSamePrice = true;
  let allSameCost = true;

  for (const v of existingVariants) {
    const vals = (v.variantValues as Record<string, string>) || {};
    const orderedKeys = axes.length > 0 ? axes : Object.keys(vals);
    for (const k of orderedKeys) {
      const val = vals[k];
      if (val) {
        if (!axisValues[k]) axisValues[k] = [];
        const norm = normalizeVariantKeyText(val);
        if (!axisValues[k].some((x) => normalizeVariantKeyText(x) === norm)) {
          axisValues[k].push(val);
        }
      }
    }
    const comboKey = makeCanonicalComboKey(vals);
    const label = orderedKeys.map((k) => vals[k]).filter(Boolean).join(' / ') || v.name;
    if (Math.abs(Number(v.price || 0) - parentPrice) > 0.005) {
      allSamePrice = false;
    }
    const vCost = v.cost ?? null;
    if (vCost != null && parentCost != null && Math.abs(Number(vCost) - parentCost) > 0.005) {
      allSameCost = false;
    }
    rows[comboKey] = {
      comboKey,
      label,
      variantValues: vals,
      existingId: v.id,
      existingStock: Number(v.stock || 0),
      priceText: String(v.price ?? parentPrice),
      costText: vCost != null ? String(vCost) : parentCost != null ? String(parentCost) : '',
      barcode: v.barcode || '',
      sku: v.sku || '',
      initialStockText: '',
      isActive: v.isActive !== false,
      excluded: false,
    };
  }

  return {
    enabled: true,
    samePrice: allSamePrice,
    sameCost: allSameCost,
    selectedAxisKeys: axes.length > 0 ? axes : Object.keys(axisValues),
    axisValues,
    valuePriceDeltas: {},
    rows,
  };
}

function pluralizeAxisUnit(count: number, rawLabel: string): string {
  const lower = rawLabel.trim().toLowerCase();
  if (count === 1) return `1 ${lower}`;
  if (lower.endsWith('z')) return `${count} ${lower.slice(0, -1)}ces`;
  if (/[aeiouáéíóú]$/.test(lower)) return `${count} ${lower}s`;
  if (lower.endsWith('s')) return `${count} ${lower}`;
  return `${count} ${lower}es`;
}

// ==========================================
// MODAL DE AYUDA (ⓘ ¿Cómo funcionan las variantes?)
// ==========================================
export const VariantsHelpModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-nx-surface rounded-2xl shadow-2xl max-w-md w-full border border-nx-border p-5 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-nx-border">
          <h3 className="text-sm font-bold text-nx-ink">¿Cómo funcionan las variantes?</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        <div className="text-xs text-nx-ink-2 space-y-3 leading-relaxed">
          <p>
            <strong className="text-nx-ink font-bold">Opción</strong> es lo que cambia entre una variante y otra, por ejemplo Talla o Color.
          </p>
          <p>
            <strong className="text-nx-ink font-bold">Valores</strong> son las alternativas de cada opción, por ejemplo S, M, L o Rojo, Verde.
          </p>
          <p>
            El sistema combina un valor de cada opción. Cada combinación es una variante con su propio stock y código de barras.
          </p>

          <div className="p-3 bg-purple-50/60 dark:bg-purple-950/40 rounded-xl border border-purple-100 dark:border-purple-800/60 space-y-2">
            <span className="text-xs font-bold text-purple-950 dark:text-purple-200 block">Ejemplo</span>
            <p className="text-xs text-purple-900 dark:text-purple-200">
              Talla (S, M) × Color (Rojo, Verde) = 4 variantes:
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {['Rojo / S', 'Rojo / M', 'Verde / S', 'Verde / M'].map((ex) => (
                <span
                  key={ex}
                  className="px-2 py-0.5 rounded-md bg-nx-surface border border-purple-200 dark:border-purple-800/60 text-purple-950 dark:text-purple-200 text-xs font-medium"
                >
                  {ex}
                </span>
              ))}
            </div>
          </div>

          <p>
            Si un valor cuesta más, poné cuánto más junto al valor (por ejemplo, XL +C$ 20).
          </p>
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-semibold text-xs transition-colors cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// SECCIÓN DE OPCIONES Y VALORES (SECCIÓN 1)
// ==========================================
export interface VariantsOptionsSectionProps {
  state: VariantsDraftState;
  onChange: (next: VariantsDraftState) => void;
  fields: ProductField[];
  isEditingExistingParent: boolean;
  canToggleVariants: boolean;
  parentPriceNum: number;
  currency: string;
  onRequestCreateField?: () => void;
  commonAttributes?: Record<string, any>;
  onRemoveVariantsConfirm?: () => void;
}

export const VariantsOptionsSection: React.FC<VariantsOptionsSectionProps> = ({
  state,
  onChange,
  fields,
  isEditingExistingParent,
  canToggleVariants,
  parentPriceNum,
  currency,
  onRequestCreateField,
  commonAttributes,
}) => {
  const [helpOpen, setHelpOpen] = useState(false);
  const [newValInputs, setNewValInputs] = useState<Record<string, string>>({});
  const [deltaTarget, setDeltaTarget] = useState<{ axisKey: string; value: string } | null>(null);
  const [deltaText, setDeltaText] = useState('');
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [confirmUncheckStock, setConfirmUncheckStock] = useState<{
    targets: Array<{ comboKey: string; label: string; variantValues: Record<string, string> }>;
    stock: number;
    count: number;
  } | null>(null);

  // Ordenar campos: LIST y SELECT primero
  const sortedFields = useMemo(() => {
    return [...fields]
      .filter((f) => f.isActive !== false && !f.key?.endsWith('_id'))
      .sort((a, b) => {
        const rankA = a.dataType === 'LIST' || a.dataType === 'SELECT' ? 0 : 1;
        const rankB = b.dataType === 'LIST' || b.dataType === 'SELECT' ? 0 : 1;
        if (rankA !== rankB) return rankA - rankB;
        return a.label.localeCompare(b.label);
      });
  }, [fields]);

  const combinations = useMemo(
    () => buildCombinations(state.selectedAxisKeys, state.axisValues),
    [state.selectedAxisKeys, state.axisValues],
  );

  const activeAxesSummary = useMemo(() => {
    const active = state.selectedAxisKeys
      .map((k) => {
        const field = fields.find((f) => f.key === k);
        const count = (state.axisValues[k] || []).filter(Boolean).length;
        return {
          key: k,
          label: field?.label || k,
          count,
          values: state.axisValues[k] || [],
        };
      })
      .filter((a) => a.count > 0);
    const total = active.length === 0 ? 0 : active.reduce((acc, a) => acc * a.count, 1);
    const checkedCount = isEditingExistingParent
      ? combinations.filter((c) => isComboChecked(state, c.comboKey)).length
      : total === 0
      ? 0
      : combinations.filter((c) => isComboChecked(state, c.comboKey)).length;
    const breakdown = active.map((a) => pluralizeAxisUnit(a.count, a.label)).join(' × ');
    return { active, total, checkedCount, breakdown };
  }, [state, fields, combinations, isEditingExistingParent]);

  const handleToggleEnabled = (next: boolean) => {
    if (next) {
      onChange({ ...state, enabled: true });
      return;
    }
    const hasOptions =
      state.selectedAxisKeys.length > 0 ||
      Object.values(state.axisValues).some((vals) => vals.length > 0);
    if (!hasOptions) {
      onChange({ ...state, enabled: false });
      return;
    }
    setConfirmRemoveOpen(true);
  };

  const handleConfirmRemove = () => {
    onChange({
      ...state,
      enabled: false,
      selectedAxisKeys: [],
      axisValues: {},
      valuePriceDeltas: {},
      rows: {},
    });
    setConfirmRemoveOpen(false);
  };

  const toggleAxis = (key: string) => {
    if (isEditingExistingParent) return;
    const exists = state.selectedAxisKeys.includes(key);
    if (exists) {
      onChange({
        ...state,
        selectedAxisKeys: state.selectedAxisKeys.filter((k) => k !== key),
      });
      return;
    }
    const carriedVal = commonAttributes?.[key] ? String(commonAttributes[key]).trim() : '';
    const prevVals = state.axisValues[key] || [];
    let nextAxisVals = prevVals;
    if (
      carriedVal &&
      !prevVals.some((v) => normalizeVariantKeyText(v) === normalizeVariantKeyText(carriedVal))
    ) {
      nextAxisVals = [carriedVal, ...prevVals];
    }
    onChange({
      ...state,
      selectedAxisKeys: [...state.selectedAxisKeys, key],
      axisValues: { ...state.axisValues, [key]: nextAxisVals },
    });
  };

  const toggleAxisValue = (axisKey: string, label: string) => {
    const current = state.axisValues[axisKey] || [];
    const norm = normalizeVariantKeyText(label);
    const exists = current.some((v) => normalizeVariantKeyText(v) === norm);
    const next = exists
      ? current.filter((v) => normalizeVariantKeyText(v) !== norm)
      : [...current, label];
    onChange({
      ...state,
      axisValues: { ...state.axisValues, [axisKey]: next },
    });
  };

  const addCustomValue = (axisKey: string) => {
    const raw = (newValInputs[axisKey] || '').trim();
    if (!raw) return;
    const field = fields.find((f) => f.key === axisKey);
    const suggestions = field ? extractFieldOptionLabels(field) : [];
    const formatted = formatVariantValueLabel(raw, suggestions, axisKey);
    if (!formatted) return;

    const current = state.axisValues[axisKey] || [];
    const norm = normalizeVariantKeyText(formatted);
    if (!current.some((v) => normalizeVariantKeyText(v) === norm)) {
      onChange({
        ...state,
        axisValues: { ...state.axisValues, [axisKey]: [...current, formatted] },
      });
    }
    setNewValInputs((prev) => ({ ...prev, [axisKey]: '' }));
  };

  const applyCombosChecked = (
    targets: Array<{ comboKey: string; label: string; variantValues: Record<string, string> }>,
    nextChecked: boolean,
  ) => {
    const commit = () => {
      const nextRows = { ...state.rows };
      for (const c of targets) {
        const existing = nextRows[c.comboKey];
        if (existing?.existingId) {
          nextRows[c.comboKey] = {
            ...existing,
            isActive: nextChecked,
            excluded: false,
            savedOk: false,
            error: null,
          };
        } else {
          const base = existing || {
            comboKey: c.comboKey,
            label: c.label,
            variantValues: c.variantValues,
            priceText: parentPriceNum > 0 ? String(parentPriceNum) : '',
            costText: '',
            barcode: '',
            sku: '',
            initialStockText: '',
            isActive: true,
            excluded: false,
          };
          nextRows[c.comboKey] = {
            ...base,
            isActive: nextChecked,
            excluded: !nextChecked,
            savedOk: false,
            error: null,
          };
        }
      }
      onChange({ ...state, rows: nextRows });
    };

    if (!nextChecked) {
      const withStock = targets
        .map((c) => state.rows[c.comboKey])
        .filter((r) => Boolean(r?.existingId) && Number(r?.existingStock || 0) > 0);

      if (withStock.length > 0) {
        const totalStock = withStock.reduce((sum, r) => sum + Number(r?.existingStock || 0), 0);
        setConfirmUncheckStock({
          targets,
          stock: totalStock,
          count: withStock.length,
        });
        return;
      }
    }

    commit();
  };

  const applyPriceDeltaForValue = () => {
    if (!deltaTarget) return;
    const delta = Number(deltaText.replace(',', '.').trim());
    if (!Number.isFinite(delta)) return;

    const nextRows = { ...state.rows };
    const normTarget = normalizeVariantKeyText(deltaTarget.value);
    for (const c of combinations.slice(0, MAX_VARIANTS)) {
      const val = c.variantValues[deltaTarget.axisKey] || '';
      if (normalizeVariantKeyText(val) === normTarget) {
        const base = nextRows[c.comboKey] || {
          comboKey: c.comboKey,
          label: c.label,
          variantValues: c.variantValues,
          priceText: parentPriceNum > 0 ? String(parentPriceNum) : '',
          costText: '',
          barcode: '',
          sku: '',
          initialStockText: '',
          isActive: true,
          excluded: false,
        };
        const nextPrice = Math.max(0, Math.round((parentPriceNum + delta) * 100) / 100);
        nextRows[c.comboKey] = { ...base, priceText: String(nextPrice), error: null };
      }
    }

    onChange({
      ...state,
      rows: nextRows,
      valuePriceDeltas: {
        ...state.valuePriceDeltas,
        [`${deltaTarget.axisKey}::${deltaTarget.value}`]: delta,
      },
    });
    setDeltaTarget(null);
    setDeltaText('');
  };

  const isLockedExistingNonVariant = !canToggleVariants && !isEditingExistingParent;

  return (
    <div className="pt-3 border-t border-nx-border space-y-3.5">
      {/* Toggle principal */}
      <div className="flex items-center justify-between p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50">
        <div className="pr-3">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-nx-ink">Este producto tiene variantes</span>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="text-nx-ink-3 hover:text-purple-700 dark:hover:text-purple-200 transition-colors cursor-pointer"
              title="¿Cómo funcionan las variantes?"
            >
              <Question size={15} weight="bold" />
            </button>
          </div>
          <span className="text-xs text-nx-ink-2 block mt-0.5">
            {isLockedExistingNonVariant
              ? 'No podés agregar variantes a un producto con stock. Ajustá el stock a 0 primero.'
              : 'Por ejemplo: colores, tallas o capacidades, cada una con su propio stock y código.'}
          </span>
        </div>
        <input
          type="checkbox"
          disabled={!canToggleVariants || isEditingExistingParent}
          checked={state.enabled}
          onChange={(e) => handleToggleEnabled(e.target.checked)}
          className="w-5 h-5 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong shrink-0 cursor-pointer disabled:cursor-not-allowed"
        />
      </div>

      {state.enabled && (
        <div className="space-y-4 pt-1">
          {/* Selector de opciones (ejes) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-nx-ink">
                Opciones (¿en qué varía este producto?)
              </label>
              {onRequestCreateField && !isEditingExistingParent && (
                <button
                  type="button"
                  onClick={onRequestCreateField}
                  className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline flex items-center gap-0.5 cursor-pointer"
                >
                  <Plus size={12} weight="bold" />
                  <span>Nuevo atributo</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {sortedFields.map((field) => {
                const isSelected = state.selectedAxisKeys.includes(field.key);
                return (
                  <button
                    key={field.id}
                    type="button"
                    disabled={isEditingExistingParent && isSelected}
                    onClick={() => toggleAxis(field.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-purple-700 text-white shadow-2xs'
                        : 'bg-nx-surface border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2'
                    }`}
                  >
                    {isSelected && <Check size={13} weight="bold" />}
                    <span>{field.label}</span>
                  </button>
                );
              })}
            </div>
            {state.selectedAxisKeys.length === 0 && (
              <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800/60 font-medium">
                Seleccioná al menos una opción (ej. Talla o Color) para configurar sus variantes.
              </p>
            )}
          </div>

          {/* Valores para cada eje seleccionado */}
          {state.selectedAxisKeys.map((axisKey) => {
            const field = fields.find((f) => f.key === axisKey);
            const label = field?.label || axisKey;
            const suggestions = field ? extractFieldOptionLabels(field) : [];
            const chosen = state.axisValues[axisKey] || [];

            return (
              <div
                key={axisKey}
                className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface space-y-3 shadow-2xs"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-nx-ink">{label}</span>
                    <span className="text-xs text-nx-ink-3 font-normal">
                      ({chosen.length} {chosen.length === 1 ? 'valor' : 'valores'})
                    </span>
                  </div>
                  {!isEditingExistingParent && (
                    <button
                      type="button"
                      onClick={() => toggleAxis(axisKey)}
                      className="text-xs text-nx-ink-3 hover:text-red-600 transition-colors cursor-pointer"
                      title="Quitar opción"
                    >
                      <X size={14} weight="bold" />
                    </button>
                  )}
                </div>

                {/* Sugerencias de valores */}
                {suggestions.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-xs text-nx-ink-2 font-medium block">
                      Valores sugeridos:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestions.map((sug) => {
                        const isPicked = chosen.some(
                          (v) => normalizeVariantKeyText(v) === normalizeVariantKeyText(sug),
                        );
                        const deltaKey = `${axisKey}::${sug}`;
                        const deltaVal = state.valuePriceDeltas[deltaKey];

                        return (
                          <div key={sug} className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleAxisValue(axisKey, sug)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                                isPicked
                                  ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 border border-purple-300 dark:border-purple-800/60'
                                  : 'bg-nx-surface-2 text-nx-ink-2 hover:bg-nx-surface-2 border border-nx-border-strong'
                              }`}
                            >
                              {isPicked && <Check size={12} weight="bold" className="text-purple-700 dark:text-purple-300" />}
                              <span>{sug}</span>
                            </button>

                            {/* Botón + precio */}
                            {isPicked && !state.samePrice && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeltaTarget({ axisKey, value: sug });
                                  setDeltaText(deltaVal != null ? String(deltaVal) : '');
                                }}
                                className="px-1.5 py-0.5 rounded text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 cursor-pointer transition-colors"
                                title="Ajustar precio para este valor"
                              >
                                {deltaVal != null && deltaVal !== 0
                                  ? `${deltaVal > 0 ? '+' : ''}${formatCurrency(deltaVal, currency)}`
                                  : '+ precio'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Valores seleccionados si no estaban en sugerencias */}
                {chosen.filter((c) => !suggestions.some((s) => normalizeVariantKeyText(s) === normalizeVariantKeyText(c))).length > 0 && (
                  <div className="space-y-1">
                    <span className="text-xs text-nx-ink-2 font-medium block">
                      Valores personalizados:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {chosen
                        .filter((c) => !suggestions.some((s) => normalizeVariantKeyText(s) === normalizeVariantKeyText(c)))
                        .map((val) => {
                          const deltaKey = `${axisKey}::${val}`;
                          const deltaVal = state.valuePriceDeltas[deltaKey];

                          return (
                            <div key={val} className="inline-flex items-center gap-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 border border-purple-300 dark:border-purple-800/60">
                                <span>{val}</span>
                                <button
                                  type="button"
                                  onClick={() => toggleAxisValue(axisKey, val)}
                                  className="text-purple-700 dark:text-purple-300 hover:text-red-700 dark:hover:text-red-200 ml-0.5 cursor-pointer"
                                  title="Quitar valor"
                                >
                                  <X size={12} weight="bold" />
                                </button>
                              </span>

                              {/* Botón + precio */}
                              {!state.samePrice && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeltaTarget({ axisKey, value: val });
                                    setDeltaText(deltaVal != null ? String(deltaVal) : '');
                                  }}
                                  className="px-1.5 py-0.5 rounded text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 cursor-pointer transition-colors"
                                  title="Ajustar precio para este valor"
                                >
                                  {deltaVal != null && deltaVal !== 0
                                    ? `${deltaVal > 0 ? '+' : ''}${formatCurrency(deltaVal, currency)}`
                                    : '+ precio'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Input para agregar otro valor */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newValInputs[axisKey] || ''}
                    onChange={(e) =>
                      setNewValInputs((prev) => ({ ...prev, [axisKey]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomValue(axisKey);
                      }
                    }}
                    placeholder={`Otro valor de ${label.toLowerCase()} (ej. XXXL)...`}
                    className="flex-1 h-9 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-purple-600 bg-nx-surface"
                  />
                  <button
                    type="button"
                    disabled={!(newValInputs[axisKey] || '').trim()}
                    onClick={() => addCustomValue(axisKey)}
                    className="px-3 h-9 rounded-xl bg-nx-surface-2 hover:bg-nx-border disabled:opacity-50 text-nx-ink font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Agregar
                  </button>
                </div>

                {chosen.length === 0 && (
                  <p className="text-xs text-red-600 dark:text-red-300 font-medium">
                    Agregá al menos un valor de {label.toLowerCase()} para generar las variantes.
                  </p>
                )}
              </div>
            );
          })}

          {/* Selector de combinaciones: Cuadrícula (2 ejes), Chips (1 eje), Lista (3+ ejes) */}
          {activeAxesSummary.total > 0 && activeAxesSummary.total <= MAX_VARIANTS && (
            <div className="p-4 rounded-xl border border-nx-border-strong bg-nx-surface space-y-3 shadow-2xs">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-nx-ink">¿Qué combinaciones vendés?</h4>
                  <p className="text-xs text-nx-ink-2">
                    Desmarcá las combinaciones que no comercializás.
                  </p>
                </div>
              </div>

              {/* Caso 1 opción: Chips para marcar/desmarcar */}
              {activeAxesSummary.active.length === 1 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {combinations.map((c) => {
                    const checked = isComboChecked(state, c.comboKey);
                    return (
                      <button
                        key={c.comboKey}
                        type="button"
                        onClick={() => applyCombosChecked([c], !checked)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                          checked
                            ? 'bg-purple-700 text-white shadow-2xs'
                            : 'bg-nx-surface-2 border border-nx-border-strong text-nx-ink-3 line-through'
                        }`}
                      >
                        <Check
                          size={14}
                          weight="bold"
                          className={checked ? 'text-white' : 'opacity-0'}
                        />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Caso 2 opciones: Cuadrícula bidimensional */}
              {activeAxesSummary.active.length === 2 && (() => {
                const rowAxis = activeAxesSummary.active[0];
                const colAxis = activeAxesSummary.active[1];
                const comboMap = new Map(combinations.map((c) => [c.comboKey, c]));

                const getRowCombos = (rowVal: string) =>
                  colAxis.values
                    .map((colVal) =>
                      comboMap.get(
                        makeCanonicalComboKey({
                          [rowAxis.key]: rowVal,
                          [colAxis.key]: colVal,
                        }),
                      ),
                    )
                    .filter(Boolean) as typeof combinations;

                const getColCombos = (colVal: string) =>
                  rowAxis.values
                    .map((rowVal) =>
                      comboMap.get(
                        makeCanonicalComboKey({
                          [rowAxis.key]: rowVal,
                          [colAxis.key]: colVal,
                        }),
                      ),
                    )
                    .filter(Boolean) as typeof combinations;

                return (
                  <div className="overflow-x-auto rounded-xl border border-nx-border-strong">
                    <table className="w-full text-center border-collapse">
                      <thead>
                        <tr className="bg-nx-surface-2 border-b border-nx-border-strong text-xs font-bold text-nx-ink-2">
                          <th className="p-2.5 text-left text-nx-ink-2 font-semibold bg-nx-surface-2/70 whitespace-nowrap">
                            {rowAxis.label} \ {colAxis.label}
                          </th>
                          {colAxis.values.map((colVal) => {
                            const colCombos = getColCombos(colVal);
                            const allColChecked =
                              colCombos.length > 0 &&
                              colCombos.every((c) => isComboChecked(state, c.comboKey));
                            return (
                              <th key={colVal} className="p-2.5">
                                <button
                                  type="button"
                                  onClick={() => applyCombosChecked(colCombos, !allColChecked)}
                                  className={`px-2 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                                    allColChecked
                                      ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-800/60'
                                      : 'text-nx-ink-2 hover:bg-nx-border'
                                  }`}
                                  title={`${allColChecked ? 'Desmarcar' : 'Marcar'} toda la columna ${colVal}`}
                                >
                                  {colVal}
                                </button>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nx-border text-xs">
                        {rowAxis.values.map((rowVal) => {
                          const rowCombos = getRowCombos(rowVal);
                          const allRowChecked =
                            rowCombos.length > 0 &&
                            rowCombos.every((c) => isComboChecked(state, c.comboKey));

                          return (
                            <tr key={rowVal} className="hover:bg-nx-surface-2/50 transition-colors">
                              <td className="p-2.5 text-left font-bold text-nx-ink bg-nx-surface-2/40 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => applyCombosChecked(rowCombos, !allRowChecked)}
                                  className={`px-2 py-1 rounded text-xs font-bold transition-colors cursor-pointer ${
                                    allRowChecked
                                      ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-800/60'
                                      : 'text-nx-ink-2 hover:bg-nx-border'
                                  }`}
                                  title={`${allRowChecked ? 'Desmarcar' : 'Marcar'} toda la fila ${rowVal}`}
                                >
                                  {rowVal}
                                </button>
                              </td>

                              {colAxis.values.map((colVal) => {
                                const combo = comboMap.get(
                                  makeCanonicalComboKey({
                                    [rowAxis.key]: rowVal,
                                    [colAxis.key]: colVal,
                                  }),
                                );
                                if (!combo) return <td key={colVal} className="p-2.5">—</td>;
                                const checked = isComboChecked(state, combo.comboKey);

                                return (
                                  <td key={combo.comboKey} className="p-2.5">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => applyCombosChecked([combo], !checked)}
                                      className="w-4 h-4 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong cursor-pointer"
                                      aria-label={combo.label}
                                    />
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()}

              {/* Caso 3+ opciones: Marcar/Desmarcar todas y lista */}
              {activeAxesSummary.active.length >= 3 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applyCombosChecked(combinations, true)}
                      className="px-2.5 py-1 rounded-lg bg-nx-surface-2 hover:bg-nx-border text-xs font-semibold text-nx-ink cursor-pointer"
                    >
                      Marcar todas
                    </button>
                    <button
                      type="button"
                      onClick={() => applyCombosChecked(combinations, false)}
                      className="px-2.5 py-1 rounded-lg border border-nx-border-strong hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
                    >
                      Desmarcar todas
                    </button>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-nx-border border border-nx-border-strong rounded-xl p-2 bg-nx-surface-2/30">
                    {combinations.map((c) => {
                      const checked = isComboChecked(state, c.comboKey);
                      return (
                        <label
                          key={c.comboKey}
                          className="flex items-center gap-2 p-1.5 text-xs font-medium text-nx-ink cursor-pointer hover:bg-nx-surface-2/60 rounded"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => applyCombosChecked([c], !checked)}
                            className="w-4 h-4 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong"
                          />
                          <span className={checked ? 'text-nx-ink' : 'text-nx-ink-3 line-through'}>
                            {c.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Contador en vivo */}
          {activeAxesSummary.total > MAX_VARIANTS ? (
            <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl text-xs text-red-700 dark:text-red-300 font-semibold flex items-center gap-2">
              <WarningCircle size={16} className="shrink-0" />
              <span>
                Son demasiadas combinaciones ({activeAxesSummary.total}). El máximo es {MAX_VARIANTS}.
              </span>
            </div>
          ) : activeAxesSummary.total > 0 ? (
            activeAxesSummary.checkedCount === 0 ? (
              <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl text-xs text-red-700 dark:text-red-300 font-semibold flex items-center gap-2">
                <WarningCircle size={16} className="shrink-0" />
                <span>Marcá al menos una combinación.</span>
              </div>
            ) : (
              <div className="p-3 bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60 rounded-xl text-xs text-purple-900 dark:text-purple-200 font-semibold flex items-center justify-between">
                <span>
                  {isEditingExistingParent
                    ? activeAxesSummary.checkedCount === 1
                      ? `1 variante activa (de ${activeAxesSummary.total})`
                      : `${activeAxesSummary.checkedCount} variantes activas (de ${activeAxesSummary.total})`
                    : activeAxesSummary.checkedCount === 1
                    ? `Se va a crear 1 variante${
                        activeAxesSummary.checkedCount === activeAxesSummary.total
                          ? ` (${activeAxesSummary.breakdown})`
                          : ` (de ${activeAxesSummary.total})`
                      }`
                    : `Se van a crear ${activeAxesSummary.checkedCount} variantes${
                        activeAxesSummary.checkedCount === activeAxesSummary.total
                          ? ` (${activeAxesSummary.breakdown})`
                          : ` (de ${activeAxesSummary.total})`
                      }`}
                </span>
                <span className="text-purple-700 dark:text-purple-300 text-xs font-normal">Máximo 100</span>
              </div>
            )
          ) : null}

          {/* Modal / Dialog inline para + precio */}
          {deltaTarget && (
            <div className="p-3 bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                  Ajuste para «{deltaTarget.value}» sobre el precio base
                </span>
                <button
                  type="button"
                  onClick={() => setDeltaTarget(null)}
                  className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-950"
                >
                  <X size={14} weight="bold" />
                </button>
              </div>
              <p className="text-xs text-emerald-800 dark:text-emerald-200">
                Sumará o restará este monto a todas las variantes con {deltaTarget.value}.
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={deltaText}
                  onChange={(e) => setDeltaText(e.target.value)}
                  placeholder="Ej. 20"
                  className="w-32 h-9 px-3 rounded-xl border border-emerald-300 dark:border-emerald-800/60 bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none"
                />
                <button
                  type="button"
                  onClick={applyPriceDeltaForValue}
                  className="px-3 h-9 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs transition-colors cursor-pointer"
                >
                  Aplicar
                </button>
                <button
                  type="button"
                  onClick={() => setDeltaTarget(null)}
                  className="px-3 h-9 rounded-xl border border-emerald-300 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-xs font-medium hover:bg-emerald-100/50 dark:hover:bg-emerald-950/60 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Ayuda */}
      <VariantsHelpModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* Modal confirmación quitar variantes */}
      {confirmRemoveOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-nx-surface rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4 border border-nx-border">
            <h3 className="text-sm font-bold text-nx-ink">¿Quitar las variantes?</h3>
            <p className="text-xs text-nx-ink-2">
              Se perderán las opciones y combinaciones que cargaste para este producto.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRemoveOpen(false)}
                className="px-3 py-2 rounded-xl border border-nx-border-strong text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRemove}
                className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Quitar variantes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmación desmarcar con stock */}
      {confirmUncheckStock && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-nx-surface rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4 border border-nx-border">
            <h3 className="text-sm font-bold text-nx-ink">
              {confirmUncheckStock.count === 1 ? 'Desactivar variante' : 'Desactivar variantes'}
            </h3>
            <p className="text-xs text-nx-ink-2">
              {confirmUncheckStock.count === 1
                ? `Esta variante tiene ${confirmUncheckStock.stock} en stock. ¿Desactivarla igual?`
                : `${confirmUncheckStock.count} variantes tienen stock (${confirmUncheckStock.stock} en total). ¿Desactivarlas igual?`}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmUncheckStock(null)}
                className="px-3 py-2 rounded-xl border border-nx-border-strong text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const targets = confirmUncheckStock.targets;
                  const nextRows = { ...state.rows };
                  for (const c of targets) {
                    const existing = nextRows[c.comboKey];
                    if (existing?.existingId) {
                      nextRows[c.comboKey] = {
                        ...existing,
                        isActive: false,
                        excluded: false,
                        savedOk: false,
                        error: null,
                      };
                    } else {
                      nextRows[c.comboKey] = {
                        ...(existing || {
                          comboKey: c.comboKey,
                          label: c.label,
                          variantValues: c.variantValues,
                          priceText: parentPriceNum > 0 ? String(parentPriceNum) : '',
                          costText: '',
                          barcode: '',
                          sku: '',
                          initialStockText: '',
                          isActive: false,
                          excluded: true,
                        }),
                        isActive: false,
                        excluded: true,
                        savedOk: false,
                        error: null,
                      };
                    }
                  }
                  onChange({ ...state, rows: nextRows });
                  setConfirmUncheckStock(null);
                }}
                className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Desactivar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ==========================================
// SECCIÓN DE TABLA DE COMBINACIONES (SECCIÓN 2 / PRECIOS)
// ==========================================
export interface VariantsTableSectionProps {
  state: VariantsDraftState;
  onChange: (next: VariantsDraftState) => void;
  isEditingExistingParent: boolean;
  parentPriceNum: number;
  parentCostNum: number | null;
  currency: string;
  canManageCost: boolean;
  isReadOnly: boolean;
  unit: string;
}

export const VariantsTableSection: React.FC<VariantsTableSectionProps> = ({
  state,
  onChange,
  isEditingExistingParent,
  parentPriceNum,
  parentCostNum,
  currency,
  canManageCost,
  isReadOnly,
  unit,
}) => {
  const [bulkStockText, setBulkStockText] = useState('');
  const [confirmDeactivateRow, setConfirmDeactivateRow] = useState<DraftVariantRow | null>(null);

  const combinations = useMemo(
    () => buildCombinations(state.selectedAxisKeys, state.axisValues),
    [state.selectedAxisKeys, state.axisValues],
  );

  const visibleRows: DraftVariantRow[] = useMemo(() => {
    return combinations
      .slice(0, MAX_VARIANTS)
      .filter((c) => isComboChecked(state, c.comboKey))
      .map((c) => {
        const existing = state.rows[c.comboKey];
        if (existing) return existing;
        return {
          comboKey: c.comboKey,
          label: c.label,
          variantValues: c.variantValues,
          priceText: parentPriceNum > 0 ? String(parentPriceNum) : '',
          costText: parentCostNum != null ? String(parentCostNum) : '',
          barcode: '',
          sku: '',
          initialStockText: '',
          isActive: true,
          excluded: false,
        };
      });
  }, [combinations, state, parentPriceNum, parentCostNum]);

  const activeCount = visibleRows.length;

  const totalExistingStock = useMemo(
    () => visibleRows.reduce((sum, r) => sum + Number(r.existingStock || 0), 0),
    [visibleRows],
  );

  const [generatingComboKey, setGeneratingComboKey] = useState<string | null>(null);

  const updateRow = (comboKey: string, patch: Partial<DraftVariantRow>) => {
    const base = state.rows[comboKey] || visibleRows.find((r) => r.comboKey === comboKey);
    if (!base) return;
    onChange({
      ...state,
      rows: {
        ...state.rows,
        [comboKey]: { ...base, ...patch, savedOk: false, error: null },
      },
    });
  };

  const handleGenerateVariantBarcode = async (row: DraftVariantRow) => {
    if (
      row.barcode.trim() &&
      !window.confirm(
        `La variante "${row.label}" ya tiene un código de barras. ¿Querés reemplazarlo por uno nuevo?`,
      )
    ) {
      return;
    }
    setGeneratingComboKey(row.comboKey);
    try {
      const res = await generateNextPosBarcode();
      updateRow(row.comboKey, { barcode: res.barcode });
      toast.success(`Código ${res.barcode} generado para ${row.label}.`);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'No se pudo generar el código de barras.',
      );
    } finally {
      setGeneratingComboKey(null);
    }
  };

  const [duplicateBarcodeNoticeByCombo, setDuplicateBarcodeNoticeByCombo] = useState<
    Record<string, string>
  >({});

  const handleScanVariantBarcode = async (row: DraftVariantRow, code: string) => {
    updateRow(row.comboKey, { barcode: code });
    setDuplicateBarcodeNoticeByCombo((prev) => {
      if (!prev[row.comboKey]) return prev;
      const next = { ...prev };
      delete next[row.comboKey];
      return next;
    });
    const check = await lookupProductByBarcodeViaApi(code);
    if (check.status === 'found' && check.product.id !== row.existingId) {
      const msg = `Este código ya lo usa «${check.product.name}».`;
      setDuplicateBarcodeNoticeByCombo((prev) => ({ ...prev, [row.comboKey]: msg }));
      toast.error(msg);
    } else if (check.status === 'error') {
      const msg = 'No se pudo comprobar si el código ya está en uso.';
      setDuplicateBarcodeNoticeByCombo((prev) => ({ ...prev, [row.comboKey]: msg }));
      toast.error(msg);
    }
  };

  const handleToggleRowActive = (row: DraftVariantRow) => {
    if (row.isActive) {
      // Intenta desactivar
      if (row.existingId && Number(row.existingStock || 0) > 0) {
        setConfirmDeactivateRow(row);
        return;
      }
      updateRow(row.comboKey, { isActive: false, excluded: !row.existingId });
    } else {
      // Reactivar
      updateRow(row.comboKey, { isActive: true, excluded: false });
    }
  };

  const applyStockToAll = () => {
    const clean = bulkStockText.trim();
    if (!clean) return;
    const nextRows = { ...state.rows };
    for (const r of visibleRows) {
      if (!r.existingId) {
        nextRows[r.comboKey] = { ...r, initialStockText: clean };
      }
    }
    onChange({ ...state, rows: nextRows });
    setBulkStockText('');
  };

  if (!state.enabled || visibleRows.length === 0) return null;

  return (
    <div className="pt-3 border-t border-nx-border space-y-3.5">
      {/* Encabezado y switches Mismo precio / Mismo costo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-xs font-bold text-nx-ink flex items-center gap-2">
            <span>Combinaciones de variantes</span>
            <span className="px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 text-xs font-bold">
              {activeCount} {activeCount === 1 ? 'activa' : 'activas'}
            </span>
          </h4>
          {isEditingExistingParent && (
            <p className="text-xs text-nx-ink-2 mt-0.5">
              Stock total actual: <strong className="text-nx-ink font-bold">{totalExistingStock} {unit}</strong>
            </p>
          )}
        </div>

        {/* Toggles Mismo precio / Mismo costo */}
        <div className="flex items-center gap-4 flex-wrap">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={isReadOnly}
              checked={state.samePrice}
              onChange={(e) => onChange({ ...state, samePrice: e.target.checked })}
              className="w-4 h-4 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong cursor-pointer"
            />
            <span className="text-xs font-semibold text-nx-ink">Mismo precio</span>
          </label>

          {canManageCost && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={state.sameCost}
                onChange={(e) => onChange({ ...state, sameCost: e.target.checked })}
                className="w-4 h-4 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong cursor-pointer"
              />
              <span className="text-xs font-semibold text-nx-ink">Mismo costo</span>
            </label>
          )}
        </div>
      </div>

      {/* Aplicar stock inicial a todas (solo si hay nuevas) */}
      {visibleRows.some((r) => !r.existingId) && !isReadOnly && (
        <div className="flex items-center gap-2 p-2.5 bg-nx-surface-2 rounded-xl border border-nx-border-strong">
          <span className="text-xs font-semibold text-nx-ink-2 whitespace-nowrap">
            Stock inicial:
          </span>
          <input
            type="number"
            step="any"
            min="0"
            value={bulkStockText}
            onChange={(e) => setBulkStockText(e.target.value)}
            placeholder="Cantidad para todas (ej. 5)"
            className="w-48 h-8 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
          />
          <button
            type="button"
            disabled={!bulkStockText.trim()}
            onClick={applyStockToAll}
            className="px-3 h-8 rounded-lg bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white font-semibold text-xs transition-colors cursor-pointer"
          >
            Aplicar a todas
          </button>
        </div>
      )}

      {/* Tabla de combinaciones */}
      <div className="overflow-x-auto rounded-xl border border-nx-border-strong bg-nx-surface">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="bg-nx-surface-2 border-b border-nx-border-strong text-xs font-bold text-nx-ink-2">
              <th className="py-2.5 px-3">Combinación</th>
              <th className="py-2.5 px-3 text-right">Precio ({currency})</th>
              {canManageCost && <th className="py-2.5 px-3 text-right">Costo ({currency})</th>}
              <th className="py-2.5 px-3">Código de barras</th>
              <th className="py-2.5 px-3">SKU</th>
              <th className="py-2.5 px-3 text-right">
                {visibleRows.some((r) => !r.existingId) ? 'Stock inicial' : 'Stock actual'}
              </th>
              <th className="py-2.5 px-3 text-center">Activa</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-nx-border text-xs">
            {visibleRows.map((row) => {
              const rowPriceVal = state.samePrice ? String(parentPriceNum) : row.priceText;
              const rowCostVal = state.sameCost
                ? parentCostNum != null
                  ? String(parentCostNum)
                  : ''
                : row.costText;

              return (
                <tr
                  key={row.comboKey}
                  className={`hover:bg-nx-surface-2/60 transition-colors ${
                    !row.isActive ? 'opacity-60 bg-nx-surface-2/40' : ''
                  }`}
                >
                  {/* Nombre de combinación */}
                  <td className="py-2.5 px-3">
                    <span className="font-bold text-nx-ink block">{row.label}</span>
                    {row.error && (
                      <p className="text-xs text-red-600 dark:text-red-300 font-medium mt-0.5">{row.error}</p>
                    )}
                    {row.savedOk && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                        <Check size={12} weight="bold" />
                        <span>Guardada</span>
                      </span>
                    )}
                  </td>

                  {/* Precio */}
                  <td className="py-2.5 px-3 text-right">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={isReadOnly || state.samePrice}
                      value={rowPriceVal}
                      onChange={(e) => updateRow(row.comboKey, { priceText: e.target.value })}
                      placeholder="0.00"
                      className={`w-24 h-8 px-2 rounded-lg border text-xs font-mono text-right text-nx-ink focus:outline-none ${
                        state.samePrice
                          ? 'bg-nx-surface-2 border-nx-border-strong text-nx-ink-2'
                          : 'border-nx-border-strong focus:border-purple-600 bg-nx-surface'
                      }`}
                    />
                  </td>

                  {/* Costo */}
                  {canManageCost && (
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={isReadOnly || state.sameCost}
                        value={rowCostVal}
                        onChange={(e) => updateRow(row.comboKey, { costText: e.target.value })}
                        placeholder="0.00"
                        className={`w-24 h-8 px-2 rounded-lg border text-xs font-mono text-right text-nx-ink focus:outline-none ${
                          state.sameCost
                            ? 'bg-nx-surface-2 border-nx-border-strong text-nx-ink-2'
                            : 'border-nx-border-strong focus:border-purple-600 bg-nx-surface'
                        }`}
                      />
                    </td>
                  )}

                  {/* Código de barras (pistola USB o generación automática) */}
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={row.barcode}
                        onChange={(e) => updateRow(row.comboKey, { barcode: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.currentTarget.blur();
                          }
                        }}
                        placeholder="Escanear / escribir..."
                        className="w-32 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600 bg-nx-surface"
                      />
                      {!isReadOnly && (
                        <BarcodeScanButton
                          compact
                          title={`Escanear código de variante (${row.label})`}
                          label="Escanear código"
                          testId={`variant-scan-btn-${row.comboKey}`}
                          className="h-8 px-2 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          onDetected={(code) => handleScanVariantBarcode(row, code)}
                        />
                      )}
                      {!isReadOnly && (
                        <button
                          type="button"
                          disabled={generatingComboKey === row.comboKey}
                          onClick={() => handleGenerateVariantBarcode(row)}
                          title="Generar código de barras"
                          className="h-8 px-2 rounded-lg border border-purple-200 dark:border-purple-800/60 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-950/60 text-purple-800 dark:text-purple-200 text-xs font-semibold transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {generatingComboKey === row.comboKey ? (
                            <CircleNotch size={13} className="animate-spin" />
                          ) : (
                            <Barcode size={14} weight="bold" />
                          )}
                          <span>Generar</span>
                        </button>
                      )}
                    </div>
                    {duplicateBarcodeNoticeByCombo[row.comboKey] && (
                      <p role="alert" className="mt-1 text-xs text-amber-800 dark:text-amber-200 font-medium">
                        {duplicateBarcodeNoticeByCombo[row.comboKey]}
                      </p>
                    )}
                  </td>

                  {/* SKU */}
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={row.sku}
                      onChange={(e) => updateRow(row.comboKey, { sku: e.target.value })}
                      placeholder="SKU..."
                      className="w-24 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600 bg-nx-surface"
                    />
                  </td>

                  {/* Stock inicial o actual */}
                  <td className="py-2.5 px-3 text-right">
                    {row.existingId ? (
                      <span className="font-bold text-nx-ink text-xs font-mono">
                        {row.existingStock ?? 0} {unit}
                      </span>
                    ) : (
                      <input
                        type="number"
                        step="any"
                        min="0"
                        disabled={isReadOnly}
                        value={row.initialStockText}
                        onChange={(e) =>
                          updateRow(row.comboKey, { initialStockText: e.target.value })
                        }
                        placeholder="0"
                        className="w-20 h-8 px-2 rounded-lg border border-nx-border-strong text-xs font-mono text-right text-nx-ink focus:outline-none focus:border-purple-600 bg-nx-surface"
                      />
                    )}
                  </td>

                  {/* Activa */}
                  <td className="py-2.5 px-3 text-center">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={row.isActive}
                      onChange={() => handleToggleRowActive(row)}
                      className="w-4 h-4 text-purple-600 dark:text-purple-300 rounded border-nx-border-strong cursor-pointer"
                      title={row.isActive ? 'Variante activa' : 'Variante inactiva'}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Modal confirmación desactivar variante con stock */}
      {confirmDeactivateRow && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-nx-surface rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4 border border-nx-border">
            <h3 className="text-sm font-bold text-nx-ink">Desactivar variante</h3>
            <p className="text-xs text-nx-ink-2">
              La variante <strong className="text-nx-ink">{confirmDeactivateRow.label}</strong> tiene{' '}
              {confirmDeactivateRow.existingStock} en stock. ¿Desactivarla igual?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeactivateRow(null)}
                className="px-3 py-2 rounded-xl border border-nx-border-strong text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  updateRow(confirmDeactivateRow.comboKey, {
                    isActive: false,
                    excluded: !confirmDeactivateRow.existingId,
                  });
                  setConfirmDeactivateRow(null);
                }}
                className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Desactivar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
