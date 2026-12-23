import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CaretDown,
  CaretUp,
  Package,
  Plus,
  Trash,
  X,
} from '@phosphor-icons/react';
import {
  getPosPresentations,
  type PackagingSaveMode,
  type PosProductItem,
  type PosProductPresentation,
} from 'api-client';
import { formatCurrency } from '../../utils/formatters';
import type { SuggestedSaleForm } from '../../utils/presentationHelpers';
import {
  type EditablePackagingLevel,
  MAX_PACKAGING_PARENT_LEVELS,
  buildEditableLevelsFromPresentation,
  computeBaseUnitCost,
  computeBaseUnitsTotal,
  computePackagingFactor,
  formatCompactUnitButtonLabel,
  pluralizeUnitLabel,
  roundFactor,
} from '../../utils/packagingLevels';

function sanitizePositiveDecimal(raw: string): string {
  const cleaned = raw.replace(/[-+eE]/g, '').replace(',', '.');
  if (cleaned === '') return '';
  return cleaned.replace(/^0+(?=\d)/, '');
}

export interface PurchaseUnitButtonProps {
  levels: EditablePackagingLevel[];
  presentationName?: string | null;
  conversionFactor: number;
  baseUnitLabel: string;
  isOpen: boolean;
  disabled?: boolean;
  alertSeverity?: 'NONE' | 'YELLOW' | 'RED' | string | null;
  testId?: string;
  onToggle: () => void;
}

/**
 * Botón compacto para abrir/cerrar el editor de presentaciones en una línea de compra.
 * Muestra "Caja × 40" o "Unidad ▾". Enter o Espacio abren/cierran el editor.
 */
export const PurchaseUnitButton: React.FC<PurchaseUnitButtonProps> = ({
  levels,
  presentationName,
  conversionFactor,
  baseUnitLabel,
  isOpen,
  disabled = false,
  alertSeverity,
  testId,
  onToggle,
}) => {
  const label = formatCompactUnitButtonLabel({
    levels,
    presentationName,
    conversionFactor,
    baseUnitLabel,
  });
  const isMulti = Number(conversionFactor) > 1 || levels.length > 0;
  const sev = String(alertSeverity || 'NONE').toUpperCase();

  const colorClasses =
    sev === 'RED'
      ? 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 border-red-300 dark:border-red-700 font-semibold'
      : sev === 'YELLOW'
        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 font-semibold'
        : isMulti
          ? 'bg-nx-accent-soft text-nx-accent-ink border-nx-accent-border font-semibold'
          : 'bg-nx-surface-2 text-nx-ink border-nx-border-strong hover:border-nx-ink';

  return (
    <button
      type="button"
      data-testid={testId}
      disabled={disabled}
      aria-expanded={isOpen}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      title="Configurar presentación (caja, blíster, unidad)"
      className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-xl border text-xs transition-colors cursor-pointer whitespace-nowrap max-w-full disabled:opacity-50 disabled:cursor-not-allowed ${colorClasses}`}
    >
      <span className="truncate">{label}</span>
      {isOpen ? (
        <CaretUp size={13} weight="bold" className="shrink-0" />
      ) : (
        <CaretDown size={13} weight="bold" className="shrink-0" />
      )}
    </button>
  );
};

export interface PurchasePackagingEditorProps {
  productId?: string | null;
  editorKey?: string;
  product?: Partial<PosProductItem> | null;
  quantity: number;
  unitCost: number;
  baseUnitLabel: string;
  levels: EditablePackagingLevel[];
  presentationId?: string | null;
  presentationName?: string | null;
  conversionFactor: number;
  saveMode: PackagingSaveMode;
  currency?: string;
  formSuggestions?: SuggestedSaleForm[];
  isCorrectionMode?: boolean;
  testId?: string;
  onChange: (next: {
    levels: EditablePackagingLevel[];
    conversionFactor: number;
    presentationId: string | null;
    presentationName: string | null;
    saveMode: PackagingSaveMode;
  }) => void;
  onClose: () => void;
}

const QUICK_PACK_PRESETS: ReadonlyArray<{
  id: 'caja' | 'paquete' | 'docena' | 'otra';
  label: string;
  packName: string;
  defaultQty: number;
}> = [
  { id: 'caja', label: 'Caja', packName: 'Caja', defaultQty: 10 },
  { id: 'paquete', label: 'Paquete', packName: 'Paquete', defaultQty: 10 },
  { id: 'docena', label: 'Docena', packName: 'Docena', defaultQty: 12 },
  { id: 'otra', label: 'Otra', packName: '', defaultQty: 10 },
];

/**
 * Editor liviano de presentaciones por niveles (máx. 3 niveles: 2 contenedores + unidad base).
 * Compartido entre InvoiceScanReview, CreatePurchaseModal y CorrectPurchaseModal.
 */
export const PurchasePackagingEditor: React.FC<PurchasePackagingEditorProps> = ({
  productId,
  editorKey,
  product,
  quantity,
  unitCost,
  baseUnitLabel,
  levels,
  presentationId,
  conversionFactor,
  saveMode,
  currency = 'NIO',
  formSuggestions = [],
  isCorrectionMode = false,
  testId,
  onChange,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const firstLevelNameInputRef = useRef<HTMLInputElement | null>(null);
  const keyId = editorKey || productId || 'line';
  const hasProduct = Boolean(productId);
  const [loadedPresentations, setLoadedPresentations] = useState<PosProductPresentation[]>(() =>
    Array.isArray(product?.presentations) ? product!.presentations! : [],
  );
  const [loadingPres, setLoadingPres] = useState(false);

  const hasVariants = Boolean(
    product?.isVariantParent ||
      (product as any)?.hasVariants ||
      (Array.isArray((product as any)?.variants) && (product as any).variants.length > 0),
  );
  const canSaveToProduct = hasProduct && !hasVariants && !isCorrectionMode;

  useEffect(() => {
    if (!productId) {
      setLoadedPresentations(Array.isArray(product?.presentations) ? product!.presentations! : []);
      return;
    }
    let cancelled = false;
    setLoadingPres(true);
    getPosPresentations(productId, undefined, { includePurchaseOnly: true })
      .then((list) => {
        if (cancelled) return;
        const arr = Array.isArray(list) ? list : [];
        setLoadedPresentations(arr.filter((p) => p.isActive !== false));
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedPresentations(
            Array.isArray(product?.presentations) ? product!.presentations! : [],
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPres(false);
      });
    return () => {
      cancelled = true;
    };
  }, [productId, product?.presentations]);

  const suggestedNames = useMemo(() => {
    const base = formSuggestions.map((f) => f.name).filter(Boolean);
    const defaults = ['Caja', 'Blíster', 'Paquete', 'Docena', 'Fardo', 'Bolsa', 'Rollo'];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const n of [...base, ...defaults]) {
      const k = n.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(n);
      }
    }
    return out;
  }, [formSuggestions]);

  const effectiveFactor = useMemo(
    () => (levels.length > 0 ? computePackagingFactor(levels) : roundFactor(conversionFactor || 1)),
    [levels, conversionFactor],
  );

  const baseUnitsPerPack = effectiveFactor;
  const totalBaseUnits = computeBaseUnitsTotal(quantity, effectiveFactor);
  const baseUnitCost = computeBaseUnitCost(unitCost, effectiveFactor);
  const basePlural = pluralizeUnitLabel(baseUnitLabel, baseUnitsPerPack).toLowerCase();
  const basePluralTotal = pluralizeUnitLabel(baseUnitLabel, totalBaseUnits).toLowerCase();
  const baseSingular = baseUnitLabel.trim().toLowerCase() || 'unidad';

  const emitLevels = (
    nextLevels: EditablePackagingLevel[],
    nextPresId: string | null = presentationId ?? null,
    nextMode: PackagingSaveMode = canSaveToProduct ? saveMode : 'PURCHASE_ONLY',
  ) => {
    const nextFactor = nextLevels.length > 0 ? computePackagingFactor(nextLevels) : 1;
    const nextName = nextLevels.length > 0 ? nextLevels[0].name.trim() || 'Caja' : null;
    onChange({
      levels: nextLevels,
      conversionFactor: nextFactor,
      presentationId: nextLevels.length > 0 ? nextPresId : null,
      presentationName: nextName,
      saveMode: nextLevels.length > 0 ? nextMode : 'PURCHASE_ONLY',
    });
  };

  const handleSelectExisting = (val: string) => {
    if (!val) {
      emitLevels([], null, 'PURCHASE_ONLY');
      return;
    }
    const found = loadedPresentations.find((p) => p.id === val);
    if (!found) return;
    const nextLevels = buildEditableLevelsFromPresentation(found, loadedPresentations);
    emitLevels(nextLevels, found.id, canSaveToProduct ? saveMode : 'PURCHASE_ONLY');
  };

  const handleAddLevel = () => {
    if (levels.length >= MAX_PACKAGING_PARENT_LEVELS) return;
    if (levels.length === 0) {
      const firstName = suggestedNames[0] || 'Caja';
      emitLevels(
        [
          {
            name: firstName,
            containsNext: 10,
            containsNextText: '10',
            presentationId: null,
            sellEnabled: true,
          },
        ],
        null,
      );
      return;
    }
    const innerName =
      suggestedNames.find((n) => n.toLowerCase() !== levels[0].name.trim().toLowerCase()) ||
      'Blíster';
    const nextLevels: EditablePackagingLevel[] = [
      { ...levels[0], containsNext: Math.max(1, levels[0].containsNext || 1) },
      {
        name: innerName,
        containsNext: 10,
        containsNextText: '10',
        presentationId: null,
        sellEnabled: false,
      },
    ];
    emitLevels(nextLevels, levels[0].presentationId ?? null);
  };

  const handleRemoveLevel = (idx: number) => {
    const next = levels.filter((_, i) => i !== idx);
    emitLevels(next, next[0]?.presentationId ?? null);
  };

  const handleLevelNameChange = (idx: number, nextName: string) => {
    const next = levels.map((lv, i) =>
      i === idx ? { ...lv, name: nextName, confirmFactorChange: false } : lv,
    );
    emitLevels(next, idx === 0 ? next[0]?.presentationId ?? null : presentationId ?? null);
  };

  const handleLevelContainsChange = (idx: number, raw: string) => {
    const cleanText = sanitizePositiveDecimal(raw);
    const parsed = parseFloat(cleanText);
    const nextVal = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
    const next = levels.map((lv, i) =>
      i === idx
        ? { ...lv, containsNextText: cleanText, containsNext: nextVal, confirmFactorChange: false }
        : lv,
    );
    emitLevels(next, presentationId ?? null);
  };

  const handleSelectQuickPreset = (preset: (typeof QUICK_PACK_PRESETS)[number]) => {
    const existingQty =
      preset.id === 'docena'
        ? 12
        : levels.length > 0 && Number(levels[0].containsNext) > 1
          ? levels[0].containsNext
          : preset.defaultQty;
    const nextLevels: EditablePackagingLevel[] = [
      {
        name: preset.packName,
        containsNext: existingQty,
        containsNextText: String(existingQty),
        presentationId: null,
        sellEnabled: true,
      },
    ];
    emitLevels(nextLevels, null, canSaveToProduct ? saveMode : 'PURCHASE_ONLY');
    if (preset.id === 'otra') {
      setTimeout(() => firstLevelNameInputRef.current?.focus(), 0);
    }
  };

  const datalistId = `pkg-names-${keyId}`;

  return (
    <div
      ref={containerRef}
      data-testid={testId || `packaging-editor-${keyId}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
      className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong space-y-2.5 text-xs"
    >
      <datalist id={datalistId}>
        {suggestedNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {/* Fila superior: título, presentaciones guardadas (si hay producto) y cerrar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-semibold text-nx-ink shrink-0">
            <Package size={15} className="text-nx-accent shrink-0" />
            <span>Forma de compra</span>
          </span>

          {hasProduct && loadedPresentations.length > 0 && (
            <select
              data-testid={`packaging-preset-select-${keyId}`}
              value={
                presentationId && loadedPresentations.some((p) => p.id === presentationId)
                  ? presentationId
                  : ''
              }
              onChange={(e) => handleSelectExisting(e.target.value)}
              className="min-h-[34px] max-w-full px-2.5 py-1 bg-nx-surface border border-nx-border-strong rounded-lg text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            >
              <option value="">
                {levels.length > 0 ? 'Personalizada / manual' : `${baseUnitLabel} (×1)`}
              </option>
              {loadedPresentations.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (×{Number(p.factor)}){p.sellEnabled === false ? ' · Solo compra' : ''}
                </option>
              ))}
            </select>
          )}

          {loadingPres && <span className="text-nx-ink-3">Cargando…</span>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {levels.length > 0 && levels.length < MAX_PACKAGING_PARENT_LEVELS && (
            <button
              type="button"
              data-testid={`packaging-add-level-${keyId}`}
              onClick={handleAddLevel}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-nx-surface border border-nx-border-strong text-nx-ink hover:bg-nx-surface-2 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus size={12} weight="bold" />
              <span>Nivel</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor de presentación"
            className="w-8 h-8 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* 401c: Opciones rápidas con "Unidad" (1) primero para quitar cualquier empaque de un toque */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={`packaging-option-unidad-${keyId}`}
          onClick={() => emitLevels([], null, 'PURCHASE_ONLY')}
          className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
            levels.length === 0
              ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-btn-primary-bg font-semibold'
              : 'bg-nx-surface text-nx-ink border-nx-border-strong hover:border-nx-ink'
          }`}
        >
          Unidad (1)
        </button>

        {QUICK_PACK_PRESETS.map((preset) => {
          const isSelected =
            levels.length > 0 &&
            (preset.id === 'otra'
              ? !['caja', 'paquete', 'docena'].includes(
                  levels[0].name.trim().toLowerCase(),
                )
              : levels[0].name.trim().toLowerCase() === preset.packName.toLowerCase());
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`packaging-option-${preset.id}-${keyId}`}
              onClick={() => handleSelectQuickPreset(preset)}
              className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-btn-primary-bg font-semibold'
                  : 'bg-nx-surface text-nx-ink border-nx-border-strong hover:border-nx-ink'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Cadena editable de niveles (se apila de forma limpia en 390 px) */}
      {levels.length === 0 ? (
        <div className="text-nx-ink-2 flex flex-wrap items-center gap-1.5 leading-relaxed">
          <span>
            Comprando por <strong className="text-nx-ink">{baseUnitLabel}</strong> (1 por línea).
          </span>
          <span>Elegí Caja, Paquete, Docena u Otra si viene en empaque.</span>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-nx-ink">1</span>
            <input
              ref={firstLevelNameInputRef}
              type="text"
              list={datalistId}
              data-testid={`packaging-level-name-0-${keyId}`}
              value={levels[0].name}
              onChange={(e) => handleLevelNameChange(0, e.target.value)}
              placeholder="Caja"
              aria-label="Nombre del empaque"
              className="w-28 min-h-[36px] px-2 py-1 bg-nx-surface border border-nx-border-strong rounded-lg text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink"
            />
            <span className="text-nx-ink-2 font-semibold">=</span>
            <input
              type="number"
              min={0.001}
              step="any"
              data-testid={`packaging-level-qty-0-${keyId}`}
              value={levels[0].containsNextText}
              onFocus={(e) => e.target.select()}
              onChange={(e) => handleLevelContainsChange(0, e.target.value)}
              aria-label="Cantidad del primer nivel"
              className="w-20 min-h-[36px] px-2 py-1 text-center bg-nx-surface border border-nx-border-strong rounded-lg text-xs font-mono font-semibold text-nx-ink focus:outline-none focus:border-nx-ink"
            />

            {levels.length === 1 ? (
              <>
                <span className="text-nx-ink font-medium">{basePlural}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveLevel(0)}
                  aria-label="Quitar empaque"
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-nx-ink-3 hover:text-red-600 dark:hover:text-red-300 cursor-pointer"
                >
                  <Trash size={14} />
                </button>
              </>
            ) : (
              <>
                <input
                  type="text"
                  list={datalistId}
                  data-testid={`packaging-level-name-1-${keyId}`}
                  value={levels[1].name}
                  onChange={(e) => handleLevelNameChange(1, e.target.value)}
                  placeholder="Blíster"
                  aria-label="Nombre del nivel intermedio"
                  className="w-28 min-h-[36px] px-2 py-1 bg-nx-surface border border-nx-border-strong rounded-lg text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink"
                />
                <span className="text-nx-ink-2 font-semibold">×</span>
                <input
                  type="number"
                  min={0.001}
                  step="any"
                  data-testid={`packaging-level-qty-1-${keyId}`}
                  value={levels[1].containsNextText}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => handleLevelContainsChange(1, e.target.value)}
                  aria-label="Cantidad del segundo nivel"
                  className="w-20 min-h-[36px] px-2 py-1 text-center bg-nx-surface border border-nx-border-strong rounded-lg text-xs font-mono font-semibold text-nx-ink focus:outline-none focus:border-nx-ink"
                />
                <span className="text-nx-ink font-medium">{basePlural}</span>
                <button
                  type="button"
                  data-testid={`packaging-remove-level-1-${keyId}`}
                  onClick={() => handleRemoveLevel(1)}
                  aria-label="Quitar nivel intermedio"
                  title="Quitar nivel intermedio"
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-nx-ink-3 hover:text-red-600 dark:hover:text-red-300 cursor-pointer"
                >
                  <Trash size={14} />
                </button>
              </>
            )}

            <span className="text-nx-ink-2">=</span>
            <span
              data-testid={`packaging-summary-${keyId}`}
              className="font-semibold text-nx-ink tabular-nums break-words"
            >
              {baseUnitsPerPack} {basePlural} · {formatCurrency(baseUnitCost, currency)} por{' '}
              {baseSingular}
            </span>
          </div>
        </div>
      )}

      {/* Resumen de inventario + modo de guardado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-nx-border">
        <span className="text-nx-ink-2 tabular-nums">
          Entran al inventario:{' '}
          <strong className="text-nx-ink">
            {totalBaseUnits} {basePluralTotal}
          </strong>
        </span>

        {!isCorrectionMode && levels.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-nx-ink cursor-pointer">
              <input
                type="radio"
                name={`pkg-save-mode-${keyId}`}
                value="PURCHASE_ONLY"
                checked={!canSaveToProduct || saveMode === 'PURCHASE_ONLY'}
                onChange={() => emitLevels(levels, presentationId ?? null, 'PURCHASE_ONLY')}
                className="cursor-pointer"
              />
              <span>Solo para esta compra</span>
            </label>
            <label
              className={`inline-flex items-center gap-1.5 ${
                canSaveToProduct
                  ? 'text-nx-ink cursor-pointer'
                  : 'text-nx-ink-3 cursor-not-allowed'
              }`}
              title={
                !hasProduct
                  ? 'Asigná o creá el producto para guardar esta presentación.'
                  : hasVariants
                    ? 'Productos con variantes no usan formas de venta.'
                    : 'Crea o actualiza las formas de venta en el producto.'
              }
            >
              <input
                type="radio"
                name={`pkg-save-mode-${keyId}`}
                value="SAVE_TO_PRODUCT"
                disabled={!canSaveToProduct}
                checked={canSaveToProduct && saveMode === 'SAVE_TO_PRODUCT'}
                onChange={() => emitLevels(levels, presentationId ?? null, 'SAVE_TO_PRODUCT')}
                className="cursor-pointer disabled:cursor-not-allowed"
              />
              <span>Guardar en el producto</span>
            </label>
            {!hasProduct && (
              <span className="text-nx-ink-3">Sin producto: solo para esta compra.</span>
            )}
            {hasProduct && hasVariants && (
              <span className="text-nx-ink-3">Producto con variantes: solo esta compra.</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
