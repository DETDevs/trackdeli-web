import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Trash,
  Sparkle,
  CircleNotch,
  WarningCircle,
  Package,
} from '@phosphor-icons/react';
import {
  createPosPresentation,
  updatePosPresentation,
  deletePosPresentation,
  generateNextPosBarcode,
  type PosProductPresentation,
  type SharedCatalogWarning,
} from 'api-client';
import { formatCurrency } from '../../../utils/formatters';
import { BarcodeScanButton } from '../../common/BarcodeScanButton';
import { lookupProductByBarcodeViaApi } from '../../../utils/barcodeMatching';
import {
  formatSuggestedPriceInput,
  roundUpSuggestedPrice,
} from '../../../utils/productCost';
import {
  getBaseUnitDisplayName,
  getMeasureLabels,
  type SuggestedBaseUnit,
  type SuggestedSaleForm,
} from '../../../utils/presentationHelpers';

export const MAX_ACTIVE_PRESENTATIONS = 5;
export const MAX_TOTAL_PRESENTATIONS = 8;

export interface SaleFormDraftRow {
  key: string;
  existingId?: string;
  name: string;
  factorText: string;
  priceText: string;
  barcode: string;
  sellEnabled?: boolean;
  priceOverridden?: boolean;
  original?: {
    name: string;
    factor: number;
    price: number;
    barcode: string;
    sellEnabled: boolean;
    priceOverridden?: boolean;
  };
  error?: string | null;
  inUse?: boolean;
  busy?: boolean;
}

interface PresentationSuggestion {
  name: string;
  factor: number | null;
}

const newRowKey = () => `form_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const parseNum = (t: string): number => parseFloat((t || '').replace(',', '.').trim());

const formatQtyClean = (n: number): string => {
  const rounded = Math.round(n * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
};

export function draftRowFromPresentation(p: PosProductPresentation): SaleFormDraftRow {
  const sellEnabled = p.sellEnabled !== false;
  return {
    key: p.id,
    existingId: p.id,
    name: p.name,
    factorText: String(Number(p.factor)),
    priceText: String(Number(p.price)),
    barcode: p.barcode || '',
    sellEnabled,
    priceOverridden: Boolean(p.priceOverridden),
    original: {
      name: p.name,
      factor: Number(p.factor),
      price: Number(p.price),
      barcode: p.barcode || '',
      sellEnabled,
      priceOverridden: Boolean(p.priceOverridden),
    },
  };
}

export function isBlankSaleFormRow(r: SaleFormDraftRow): boolean {
  return (
    !r.existingId &&
    !r.name.trim() &&
    !r.factorText.trim() &&
    !r.priceText.trim() &&
    !r.barcode.trim()
  );
}

export function validateSaleFormRows(rows: SaleFormDraftRow[]): {
  rows: SaleFormDraftRow[];
  error: string | null;
} {
  let error: string | null = null;
  const names = new Set<string>();
  const activeRows = rows.filter((r) => !isBlankSaleFormRow(r));
  const validated = activeRows.map((r) => {
    let rowErr: string | null = null;
    const name = r.name.trim();
    const factor = parseNum(r.factorText);
    const price = parseNum(r.priceText);
    const sellEnabled = r.sellEnabled !== false;
    if (!name) rowErr = 'Escribí el nombre de la forma de venta.';
    else if (names.has(name.toLowerCase())) rowErr = 'Ya hay otra forma con ese nombre.';
    else if (!(factor > 0)) rowErr = '«Contiene» debe ser un número mayor a 0.';
    else if (isNaN(price) || price < 0) rowErr = 'Ingresá un precio válido (0 o mayor).';
    else if (sellEnabled && price <= 0) {
      rowErr = 'Poné un precio de venta antes de habilitar la venta de esta presentación.';
    }
    if (name) names.add(name.toLowerCase());
    if (rowErr && !error) error = rowErr;
    return { ...r, error: rowErr };
  });
  return { rows: validated, error };
}

/**
 * Sincroniza las formas de venta contra el API al guardar el producto:
 * crea las nuevas y actualiza solo los campos modificados en las existentes
 * (sin tocar precio mayorista, precio de etiqueta ni costo existentes).
 */
export async function syncSaleFormRows(
  productId: string,
  rows: SaleFormDraftRow[],
  businessId?: string,
  isSharedCatalog: boolean = false,
): Promise<{ rows: SaleFormDraftRow[]; failures: number; warnings: SharedCatalogWarning[] }> {
  let failures = 0;
  const out: SaleFormDraftRow[] = [];
  const warnings: SharedCatalogWarning[] = [];
  const activeRows = rows.filter((r) => !isBlankSaleFormRow(r));

  for (let i = 0; i < activeRows.length; i++) {
    const r = activeRows[i];
    const name = r.name.trim();
    const factor = parseNum(r.factorText);
    const price = parseNum(r.priceText);
    const barcode = r.barcode.trim();
    const nextSellEnabled = r.sellEnabled !== false;
    const nextPriceOverridden = Boolean(r.priceOverridden);

    try {
      if (!r.existingId) {
        const created = await createPosPresentation(
          productId,
          {
            name,
            factor,
            price,
            barcode: barcode || null,
            sellEnabled: nextSellEnabled,
            sortOrder: i + 1,
            ...(isSharedCatalog && nextPriceOverridden ? { priceOverridden: true } : {}),
          },
          businessId,
        );
        if (Array.isArray(created.sharedCatalogWarnings)) {
          warnings.push(...created.sharedCatalogWarnings);
        }
        out.push({ ...draftRowFromPresentation(created), key: r.key });
      } else {
        const o = r.original;
        const patch: Record<string, any> = {};
        const priceChanged = !o || o.price !== price;
        const sellEnabledChanged = !o || o.sellEnabled !== nextSellEnabled;
        const overrideChanged =
          isSharedCatalog && Boolean(o?.priceOverridden) !== nextPriceOverridden;

        if (!o || o.name !== name) patch.name = name;
        if (!o || o.factor !== factor) patch.factor = factor;
        if (priceChanged) patch.price = price;
        if (!o || o.barcode !== barcode) patch.barcode = barcode || null;
        if (sellEnabledChanged) patch.sellEnabled = nextSellEnabled;
        if (overrideChanged) {
          patch.priceOverridden = nextPriceOverridden;
        }

        if (Object.keys(patch).length > 0) {
          const updated = await updatePosPresentation(
            productId,
            r.existingId,
            patch,
            businessId,
          );
          if (Array.isArray(updated.sharedCatalogWarnings)) {
            warnings.push(...updated.sharedCatalogWarnings);
          }
          out.push({ ...draftRowFromPresentation(updated), key: r.key });
        } else {
          out.push({ ...r, error: null });
        }
      }
    } catch (err: any) {
      failures += 1;
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'No se pudo guardar esta forma de venta.';
      out.push({ ...r, error: Array.isArray(msg) ? msg.join('. ') : String(msg) });
    }
  }

  return { rows: out, failures, warnings };
}

interface ProductPresentationsSectionProps {
  rows: SaleFormDraftRow[];
  onChange: (nextRows: SaleFormDraftRow[]) => void;
  productId?: string | null;
  unit: string;
  baseUnitName?: string;
  measureDisplayOverride?: string;
  baseUnits?: SuggestedBaseUnit[];
  formSuggestions?: SuggestedSaleForm[];
  basePrice: number;
  baseCost?: number | null;
  baseBarcode?: string;
  currency?: string;
  isReadOnly?: boolean;
  isLoading?: boolean;
  isSharedCatalog?: boolean;
  businessId?: string;
  error?: string | null;
}

export const ProductPresentationsSection: React.FC<ProductPresentationsSectionProps> = ({
  rows,
  onChange,
  productId,
  unit,
  baseUnitName = '',
  measureDisplayOverride,
  baseUnits = [],
  formSuggestions = [],
  basePrice,
  baseCost = null,
  baseBarcode = '',
  currency = 'NIO',
  isReadOnly = false,
  isLoading = false,
  isSharedCatalog = false,
  businessId,
  error,
}) => {
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);
  const nameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const factorInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const priceInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const rawBaseName =
    measureDisplayOverride?.trim() || getBaseUnitDisplayName({ baseUnitName, unit });
  const measureLabels = useMemo(
    () => getMeasureLabels(rawBaseName, baseUnits, formSuggestions),
    [rawBaseName, baseUnits, formSuggestions],
  );
  const displayBaseUnit = measureLabels.display;
  const measureSingular = measureLabels.singular;
  const measurePlural = measureLabels.plural;

  // Sugerencias del rubro filtradas por la medida elegida (forBaseUnit === medida o forBaseUnit === null)
  const suggestions = useMemo<PresentationSuggestion[]>(() => {
    const baseLower = displayBaseUnit.trim().toLowerCase();
    if (formSuggestions.length > 0) {
      return formSuggestions
        .filter((s) => !s.forBaseUnit || s.forBaseUnit.trim().toLowerCase() === baseLower)
        .map((s) => ({
          name: s.name,
          factor: s.contains != null && s.contains > 0 ? s.contains : null,
        }));
    }
    return [
      { name: 'Docena', factor: 12 },
      { name: 'Caja', factor: null },
      { name: 'Paquete', factor: null },
    ];
  }, [formSuggestions, displayBaseUnit]);

  const updateRow = (key: string, patch: Partial<SaleFormDraftRow>) => {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const removeRowLocal = (key: string) => {
    onChange(rows.filter((r) => r.key !== key));
  };

  const handleAddEmptyRow = () => {
    if (isReadOnly || rows.length >= MAX_TOTAL_PRESENTATIONS) return;
    const key = newRowKey();
    onChange([
      ...rows,
      { key, name: '', factorText: '', priceText: '', barcode: '', sellEnabled: true },
    ]);
    setTimeout(() => {
      nameInputRefs.current[key]?.focus();
    }, 30);
  };

  const handlePickSuggestion = (s: PresentationSuggestion) => {
    if (isReadOnly) return;
    const blankRow = rows.find((r) => isBlankSaleFormRow(r));
    const factorStr = s.factor != null && s.factor > 0 ? String(s.factor) : '';
    let targetKey: string;

    if (blankRow) {
      targetKey = blankRow.key;
      onChange(
        rows.map((r) =>
          r.key === blankRow.key
            ? { ...r, name: s.name, factorText: factorStr, error: null }
            : r,
        ),
      );
    } else {
      if (rows.length >= MAX_TOTAL_PRESENTATIONS) return;
      targetKey = newRowKey();
      onChange([
        ...rows,
        {
          key: targetKey,
          name: s.name,
          factorText: factorStr,
          priceText: '',
          barcode: '',
          sellEnabled: true,
        },
      ]);
    }

    setTimeout(() => {
      if (s.factor == null) {
        factorInputRefs.current[targetKey]?.focus();
      } else {
        priceInputRefs.current[targetKey]?.focus();
      }
    }, 30);
  };

  const handleRemove = async (row: SaleFormDraftRow) => {
    if (isReadOnly) return;
    if (!row.existingId || !productId) {
      removeRowLocal(row.key);
      return;
    }
    updateRow(row.key, { busy: true, error: null });
    try {
      await deletePosPresentation(productId, row.existingId, businessId);
      removeRowLocal(row.key);
    } catch (err: any) {
      const code = err?.response?.data?.code;
      const msg = err?.response?.data?.message || '';
      if (code === 'PRESENTATION_IN_USE' || String(msg).includes('Ya se usó')) {
        updateRow(row.key, {
          busy: false,
          inUse: true,
          error:
            'Esta forma ya tiene ventas. La podés desactivar para que no aparezca al vender.',
        });
      } else {
        updateRow(row.key, {
          busy: false,
          error: msg || 'No se pudo quitar esta forma de venta.',
        });
      }
    }
  };

  const handleDeactivate = async (row: SaleFormDraftRow) => {
    if (isReadOnly || !row.existingId || !productId) return;
    updateRow(row.key, { busy: true });
    try {
      await updatePosPresentation(productId, row.existingId, { isActive: false }, businessId);
      removeRowLocal(row.key);
    } catch (err: any) {
      updateRow(row.key, {
        busy: false,
        error: err?.response?.data?.message || 'No se pudo desactivar esta forma de venta.',
      });
    }
  };

  const handleGenerateBarcode = async (row: SaleFormDraftRow) => {
    if (isReadOnly || row.busy || generatingKey) return;
    setGeneratingKey(row.key);
    try {
      const res = await generateNextPosBarcode();
      if (res?.barcode) {
        updateRow(row.key, { barcode: res.barcode, error: null });
      }
    } catch (err: any) {
      updateRow(row.key, {
        error: err?.response?.data?.message || 'No se pudo generar el código de barras.',
      });
    } finally {
      setGeneratingKey(null);
    }
  };

  const handleScanPresentationBarcode = async (row: SaleFormDraftRow, code: string) => {
    if (isReadOnly || row.busy) return;
    updateRow(row.key, { barcode: code, error: null });
    const check = await lookupProductByBarcodeViaApi(code);
    if (check.status === 'found') {
      const isSameOwnPresentation =
        Boolean(productId && check.product.id === productId) &&
        Boolean(row.existingId && check.presentation?.id === row.existingId);
      if (!isSameOwnPresentation) {
        updateRow(row.key, {
          error: `Este código ya lo usa «${check.product.name}».`,
        });
      }
    } else if (check.status === 'error') {
      updateRow(row.key, {
        error: 'No se pudo comprobar si el código ya está en uso.',
      });
    }
  };

  const preventEnterSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
    }
  };

  const helpBoxText = useMemo(() => {
    const firstValid = rows.find(
      (r) => r.name.trim().length > 0 && parseNum(r.factorText) > 0,
    );
    if (firstValid) {
      const fName = firstValid.name.trim().toLowerCase();
      const fFactor = parseNum(firstValid.factorText);
      const unitWord = fFactor === 1 ? measureSingular : measurePlural;
      return `Contiene: cuántas ${measurePlural} trae cada forma. Al vender 1 ${fName} se descuentan ${formatQtyClean(fFactor)} ${unitWord} del inventario.`;
    }
    return `Contiene: cuántas ${measurePlural} trae cada forma.`;
  }, [rows, measurePlural, measureSingular]);

  const currencyLabel = currency === 'USD' ? 'US$' : 'C$';

  return (
    <div className="space-y-3">
      {/* Sugeridas rápidas dinámicas según la medida (paridad Desktop) */}
      {!isReadOnly && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-nx-ink-2 mr-1">Sugeridas:</span>
          {suggestions.map((s) => {
            const label =
              s.factor != null && s.factor > 0
                ? `+ ${s.name} (${formatQtyClean(s.factor)} ${
                    s.factor === 1 ? measureSingular : measurePlural
                  })`
                : `+ ${s.name}`;
            return (
              <button
                key={s.name}
                type="button"
                disabled={rows.length >= MAX_TOTAL_PRESENTATIONS}
                onClick={() => handlePickSuggestion(s)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium bg-nx-surface hover:bg-purple-50 dark:hover:bg-purple-950/60 text-nx-ink hover:text-purple-800 dark:hover:text-purple-200 border border-nx-border-strong hover:border-purple-300 transition-colors cursor-pointer disabled:opacity-50"
              >
                {label}
              </button>
            );
          })}
          <button
            type="button"
            disabled={rows.length >= MAX_TOTAL_PRESENTATIONS}
            onClick={handleAddEmptyRow}
            className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium bg-nx-surface hover:bg-nx-surface-2 text-nx-ink border border-dashed border-nx-border-strong hover:border-nx-ink-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            + Otra
          </button>
        </div>
      )}

      {/* Tabla inline de formas de venta (sin modal anidado, paridad Desktop) */}
      <div className="border border-nx-border-strong rounded-xl overflow-hidden bg-nx-surface">
        {/* Encabezado de columnas en pantallas medianas/grandes */}
        <div className="hidden sm:grid sm:grid-cols-[1.35fr_0.95fr_1.05fr_1.75fr_auto] gap-2 px-3 py-2 bg-nx-surface-2/90 text-xs font-semibold text-nx-ink-2 border-b border-nx-border-strong items-center">
          <span>Nombre</span>
          <span>Contiene ({measurePlural})</span>
          <span>Precio ({currencyLabel})</span>
          <span>Código de barras</span>
          <span className="w-8" />
        </div>

        {/* Fila base fija */}
        <div className="grid grid-cols-2 sm:grid-cols-[1.35fr_0.95fr_1.05fr_1.75fr_auto] gap-2 px-3 py-2.5 items-center bg-nx-surface-2/70 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-semibold text-nx-ink truncate">{displayBaseUnit}</span>
            <span className="px-1.5 py-0.5 rounded text-xs font-semibold bg-nx-border-strong text-nx-ink-2 shrink-0">
              Base
            </span>
          </div>
          <span className="font-mono text-nx-ink-2 tabular-nums text-right sm:text-left">
            <span className="sm:hidden text-nx-ink-2 font-sans mr-1">Contiene:</span>1
          </span>
          <span className="font-mono font-semibold text-nx-ink tabular-nums">
            {formatCurrency(basePrice || 0, currency)}
          </span>
          <span
            className="font-mono text-nx-ink-2 truncate text-right sm:text-left"
            title="Usa el código de barras del producto"
          >
            {baseBarcode?.trim() || 'Usa el código del producto'}
          </span>
          <span className="hidden sm:block w-8" />
        </div>

        {/* Estado cargando */}
        {isLoading && (
          <div className="px-3 py-3 border-t border-nx-border-strong text-xs text-nx-ink-2 text-center">
            Cargando formas de venta...
          </div>
        )}

        {/* Filas editables inline */}
        {!isLoading &&
          rows.map((row) => {
            const factor = parseNum(row.factorText);
            const priceNum = parseNum(row.priceText);
            const hasValidPrice =
              row.priceText.trim() !== '' && !isNaN(priceNum) && priceNum >= 0;
            const suggested =
              factor > 0 && basePrice > 0
                ? roundUpSuggestedPrice(basePrice * factor)
                : null;
            const rowNameClean = row.name.trim();
            const rowNameLower = rowNameClean.toLowerCase() || 'forma';
            const isSellEnabled = row.sellEnabled !== false;
            const unitCostTotal =
              baseCost !== null && baseCost >= 0 && factor > 0
                ? baseCost * factor
                : null;
            const formProfit =
              isSellEnabled && unitCostTotal !== null && hasValidPrice
                ? Math.round((priceNum - unitCostTotal) * 100) / 100
                : null;

            const summaryParts: string[] = [];
            if (factor > 0 && rowNameClean) {
              summaryParts.push(
                `1 ${rowNameLower} = ${formatQtyClean(factor)} ${
                  factor === 1 ? measureSingular : measurePlural
                }`,
              );
            }
            if (unitCostTotal !== null) {
              summaryParts.push(`Costo ${formatCurrency(unitCostTotal, currency)}`);
            }
            if (suggested != null) {
              summaryParts.push(`Sugerido ${formatCurrency(suggested, currency)}`);
            }
            if (formProfit !== null && rowNameClean) {
              summaryParts.push(
                `Ganancia ${formatCurrency(formProfit, currency)} por ${rowNameLower}`,
              );
            }

            const warnContainsOne = factor === 1;
            const warnLossAmount =
              isSellEnabled &&
              unitCostTotal !== null &&
              unitCostTotal > 0 &&
              hasValidPrice &&
              priceNum < unitCostTotal
                ? Math.round((unitCostTotal - priceNum) * 100) / 100
                : null;

            return (
              <div
                key={row.key}
                className="px-3 py-2.5 border-t border-nx-border-strong space-y-2 bg-nx-surface"
              >
                <div className="grid grid-cols-1 sm:grid-cols-[1.35fr_0.95fr_1.05fr_1.75fr_auto] gap-2 items-start">
                  <div>
                    <label className="sm:hidden block text-xs font-semibold text-nx-ink-2 mb-1">
                      Nombre
                    </label>
                    <input
                      ref={(el) => {
                        nameInputRefs.current[row.key] = el;
                      }}
                      type="text"
                      disabled={isReadOnly || row.busy}
                      value={row.name}
                      onKeyDown={preventEnterSubmit}
                      onChange={(e) =>
                        updateRow(row.key, { name: e.target.value, error: null })
                      }
                      placeholder={
                        suggestions[0]?.name ? `Ej. ${suggestions[0].name}` : 'Ej. Caja'
                      }
                      maxLength={100}
                      className="w-full h-10 border border-nx-border-strong rounded-lg px-2.5 text-xs text-nx-ink focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:contents gap-2">
                    <div>
                      <label className="sm:hidden block text-xs font-semibold text-nx-ink-2 mb-1">
                        Contiene ({measurePlural})
                      </label>
                      <input
                        ref={(el) => {
                          factorInputRefs.current[row.key] = el;
                        }}
                        type="text"
                        inputMode="decimal"
                        disabled={isReadOnly || row.busy}
                        value={row.factorText}
                        onKeyDown={preventEnterSubmit}
                        onChange={(e) => {
                          const v = e.target.value.replace(',', '.');
                          if (v === '' || /^\d*\.?\d*$/.test(v)) {
                            updateRow(row.key, { factorText: v, error: null });
                          }
                        }}
                        placeholder={
                          suggestions[0]?.factor ? String(suggestions[0].factor) : '10'
                        }
                        className="w-full h-10 border border-nx-border-strong rounded-lg px-2.5 text-xs font-mono tabular-nums text-nx-ink focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2"
                      />
                    </div>

                    <div>
                      <label className="sm:hidden block text-xs font-semibold text-nx-ink-2 mb-1">
                        Precio ({currencyLabel})
                      </label>
                      <input
                        ref={(el) => {
                          priceInputRefs.current[row.key] = el;
                        }}
                        type="text"
                        inputMode="decimal"
                        disabled={isReadOnly || row.busy}
                        value={row.priceText}
                        onKeyDown={preventEnterSubmit}
                        onChange={(e) => {
                          const v = e.target.value.replace(',', '.');
                          if (v === '' || /^\d*\.?\d*$/.test(v)) {
                            updateRow(row.key, { priceText: v, error: null });
                          }
                        }}
                        placeholder={
                          suggested != null ? formatSuggestedPriceInput(suggested) : '0.00'
                        }
                        className="w-full h-10 border border-nx-border-strong rounded-lg px-2.5 text-xs font-mono font-semibold tabular-nums text-nx-ink focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="sm:hidden block text-xs font-semibold text-nx-ink-2 mb-1">
                      Código de barras (opcional)
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        disabled={isReadOnly || row.busy}
                        value={row.barcode}
                        onKeyDown={preventEnterSubmit}
                        onChange={(e) =>
                          updateRow(row.key, { barcode: e.target.value, error: null })
                        }
                        placeholder="Opcional"
                        maxLength={50}
                        className="w-full min-w-0 h-10 bg-nx-surface border border-nx-border-strong rounded-lg px-2 text-xs font-mono text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600 disabled:bg-nx-surface-2"
                      />
                      {!isReadOnly && (
                        <BarcodeScanButton
                          compact
                          disabled={row.busy}
                          title={`Escanear código (${row.name || 'forma de venta'})`}
                          label="Escanear código"
                          testId={`presentation-scan-btn-${row.key}`}
                          onDetected={(code) => handleScanPresentationBarcode(row, code)}
                        />
                      )}
                      {!isReadOnly && (
                        <button
                          type="button"
                          disabled={row.busy || generatingKey === row.key}
                          onClick={() => handleGenerateBarcode(row)}
                          title="Generar código de barras"
                          className="h-10 px-2 bg-nx-surface-2 hover:bg-purple-50 dark:hover:bg-purple-950/60 border border-nx-border-strong hover:border-purple-300 rounded-lg text-xs font-medium text-nx-ink-2 hover:text-purple-800 dark:hover:text-purple-200 flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {generatingKey === row.key ? (
                            <CircleNotch size={13} className="animate-spin" />
                          ) : (
                            <Sparkle size={13} weight="fill" className="text-amber-500" />
                          )}
                          <span>Generar</span>
                        </button>
                      )}
                      {!isReadOnly && (
                        <button
                          type="button"
                          disabled={row.busy}
                          onClick={() => handleRemove(row)}
                          title="Quitar esta forma"
                          className="sm:hidden w-10 h-10 flex items-center justify-center text-nx-ink-3 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {row.busy ? (
                            <CircleNotch size={15} className="animate-spin" />
                          ) : (
                            <Trash size={16} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {!isReadOnly && (
                    <button
                      type="button"
                      disabled={row.busy}
                      onClick={() => handleRemove(row)}
                      title="Quitar esta forma"
                      className="hidden sm:flex w-8 h-10 items-center justify-center text-nx-ink-3 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {row.busy ? (
                        <CircleNotch size={14} className="animate-spin" />
                      ) : (
                        <Trash size={16} />
                      )}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {!isSellEnabled && (
                      <span
                        data-testid={`sale-form-purchase-only-badge-${row.key}`}
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong"
                      >
                        Solo compra
                      </span>
                    )}
                    <label className="inline-flex items-center gap-1.5 text-xs text-nx-ink cursor-pointer select-none">
                      <input
                        type="checkbox"
                        data-testid={`sale-form-sell-enabled-${row.key}`}
                        disabled={isReadOnly || row.busy}
                        checked={isSellEnabled}
                        onChange={(e) => {
                          const nextVal = e.target.checked;
                          if (nextVal && (!hasValidPrice || priceNum <= 0)) {
                            updateRow(row.key, {
                              sellEnabled: false,
                              error:
                                'Poné un precio de venta antes de habilitar la venta de esta presentación.',
                            });
                            return;
                          }
                          updateRow(row.key, { sellEnabled: nextVal, error: null });
                        }}
                        className="rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 disabled:opacity-60"
                      />
                      <span className="font-medium">Se vende así</span>
                    </label>
                  </div>
                  {summaryParts.length > 0 && (
                    <p className="text-xs text-nx-ink-2 tabular-nums">
                      {summaryParts.join(' · ')}
                    </p>
                  )}
                </div>

                {isSharedCatalog && (
                  <label className="inline-flex items-start gap-2 pt-0.5 text-xs text-nx-ink-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={isReadOnly || row.busy}
                      checked={Boolean(row.priceOverridden)}
                      onChange={(e) =>
                        updateRow(row.key, {
                          priceOverridden: e.target.checked,
                          error: null,
                        })
                      }
                      className="mt-0.5 rounded border-nx-border-strong text-purple-700 dark:text-purple-300 focus:ring-purple-600 disabled:opacity-60"
                    />
                    <span>
                      <span className="font-medium text-nx-ink">
                        Usar precio propio en esta sucursal
                      </span>
                      <span className="text-nx-ink-2">
                        {' '}
                        {row.priceOverridden
                          ? '(no cambia al editar en otras sucursales)'
                          : '(se copia a sucursales sin precio propio)'}
                      </span>
                    </span>
                  </label>
                )}

                {warnContainsOne && (
                  <p className="text-xs text-amber-800 dark:text-amber-200 font-medium flex items-center gap-1.5">
                    <WarningCircle size={14} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
                    <span>
                      Esta forma es igual a la medida base. Usala solo si trae más de 1{' '}
                      {measureSingular}.
                    </span>
                  </p>
                )}

                {warnLossAmount !== null && (
                  <p className="text-xs text-amber-800 dark:text-amber-200 font-medium flex items-center gap-1.5">
                    <WarningCircle size={14} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
                    <span>
                      Con este precio perdés {formatCurrency(warnLossAmount, currency)} por{' '}
                      {rowNameLower}.
                    </span>
                  </p>
                )}

                {row.error && (
                  <div className="flex items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300 font-medium bg-red-50/70 dark:bg-red-950/40 px-2.5 py-2 rounded-lg border border-red-200 dark:border-red-800/60">
                    <span className="flex items-center gap-1.5">
                      <WarningCircle size={14} weight="fill" className="shrink-0 text-red-600 dark:text-red-300" />
                      <span>{row.error}</span>
                    </span>
                    {row.inUse && (
                      <button
                        type="button"
                        onClick={() => handleDeactivate(row)}
                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0"
                      >
                        Desactivar
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
      </div>

      {/* Botón agregar forma de venta */}
      {!isReadOnly && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={rows.length >= MAX_TOTAL_PRESENTATIONS}
            onClick={handleAddEmptyRow}
            className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 hover:bg-purple-50 dark:hover:bg-purple-950/60 flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus size={13} weight="bold" />
            <span>Agregar forma de venta</span>
          </button>
          {rows.length >= MAX_TOTAL_PRESENTATIONS && (
            <span className="text-xs text-nx-ink-2">
              Máximo {MAX_TOTAL_PRESENTATIONS} presentaciones activas.
            </span>
          )}
        </div>
      )}

      {/* Ayuda dinámica (paridad Desktop) */}
      <div className="p-2.5 bg-blue-50/70 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-800/60 rounded-xl flex items-start gap-2 text-xs text-blue-900 dark:text-blue-200">
        <Package size={15} className="shrink-0 mt-0.5 text-blue-700 dark:text-blue-300" />
        <span>{helpBoxText}</span>
      </div>

      {error && (
        <p className="text-xs text-red-700 dark:text-red-300 font-medium flex items-center gap-1.5">
          <WarningCircle size={14} weight="fill" className="shrink-0 text-red-600 dark:text-red-300" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};
