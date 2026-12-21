import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle,
  Eye,
  MagnifyingGlass,
  Plus,
  Sparkle,
  Trash,
  Truck,
  Warning,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import {
  checkPosPurchaseInvoice,
  fetchPosPurchasePackagingSuggestions,
  type AiInvoiceScanCandidate,
  type AiInvoiceScanDuplicateInvoice,
  type AiInvoiceScanMatchSource,
  type AiInvoiceScanMatchStatus,
  type AiInvoiceScanResponse,
  type PackagingAlert,
  type PackagingProposal,
  type PackagingSaveMode,
  type PosProductItem,
  type PosSupplier,
} from 'api-client';
import { formatManaguaDate, getManaguaTodayYMD } from '../../utils/dateManagua';
import { formatCurrency, formatQuantity } from '../../utils/formatters';
import type { SuggestedSaleForm } from '../../utils/presentationHelpers';
import {
  type EditablePackagingLevel,
  buildEditableLevelsFromProposal,
  computeBaseUnitsTotal,
  formatSuggestedQuantityButtonLabel,
  pluralizeUnitLabel,
  resolveBaseUnitLabel,
  roundFactor,
} from '../../utils/packagingLevels';
import {
  PurchasePackagingEditor,
  PurchaseUnitButton,
} from './PurchasePackagingEditor';

export type ScanCostMode = 'WITHOUT_TAX' | 'WITH_TAX';

export interface ScanReviewLine {
  lineKey: string;
  lineNumber: number;
  supplierCode: string | null;
  barcode: string | null;
  description: string;
  unit: string | null;
  quantityInput: string;
  quantity: number;
  unitCostWithoutTax: number;
  unitCostWithTax: number | null;
  unitCostInput: string;
  unitCost: number;
  lotNumber: string;
  expiryDate: string;
  confidence: string;
  matchStatus: AiInvoiceScanMatchStatus;
  matchSource: AiInvoiceScanMatchSource;
  productId: string | null;
  productName: string | null;
  productUnit: string;
  tracksBatches: boolean;
  presentationId: string | null;
  presentationName: string | null;
  conversionFactor: number;
  packagingLevels: EditablePackagingLevel[];
  packagingSaveMode: PackagingSaveMode;
  packagingProposal: PackagingProposal | null;
  packagingAlert: PackagingAlert | null;
  baseUnitLabel: string | null;
  candidates: AiInvoiceScanCandidate[];
  sharedCandidateWith: number[];
}

const UNKNOWN_MEASURE_TEXT =
  'No se pudo comparar la medida. Revisá que sea el mismo producto.';

const normalizeWordToken = (word: string): string =>
  word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const renderCandidateNote = (
  noteText: string,
  differingWords?: AiInvoiceScanCandidate['differingWords'],
): React.ReactNode => {
  const words = [
    ...(Array.isArray(differingWords?.invoice) ? differingWords.invoice : []),
    ...(Array.isArray(differingWords?.candidate) ? differingWords.candidate : []),
  ]
    .map(normalizeWordToken)
    .filter(Boolean);

  if (words.length === 0) return noteText;

  const targetSet = new Set(words);
  const segments = noteText.split(/([^\p{L}\p{N}]+)/u);

  return segments.map((segment, idx) => {
    if (!segment) return null;
    if (targetSet.has(normalizeWordToken(segment))) {
      return (
        <mark
          key={idx}
          className="px-1 py-0.5 rounded bg-amber-200/80 dark:bg-amber-800/70 text-amber-950 dark:text-amber-100 font-bold"
        >
          {segment}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{segment}</React.Fragment>;
  });
};

const LEGEND_DISMISSED_KEY = 'nexol_invoice_scan_legend_dismissed_v1';

const readLegendDismissed = (): boolean => {
  try {
    return typeof window !== 'undefined' &&
      window.localStorage.getItem(LEGEND_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
};

const writeLegendDismissed = (): void => {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LEGEND_DISMISSED_KEY, '1');
    }
  } catch {
    // Ignorar errores de almacenamiento (modo privado / cuota)
  }
};

const formatLineList = (nums: number[]): string => {
  const uniqueSorted = Array.from(new Set(nums)).sort((a, b) => a - b);
  if (uniqueSorted.length === 0) return '';
  if (uniqueSorted.length === 1) return String(uniqueSorted[0]);
  if (uniqueSorted.length === 2) return `${uniqueSorted[0]} y ${uniqueSorted[1]}`;
  return `${uniqueSorted.slice(0, -1).join(', ')} y ${uniqueSorted[uniqueSorted.length - 1]}`;
};

export interface ScanReviewDraft {
  scanId: string;
  response: AiInvoiceScanResponse;
  supplierId: string;
  invoiceNumber: string;
  purchaseDate: string;
  notes: string;
  costMode: ScanCostMode;
  lines: ScanReviewLine[];
}

const LOOSE_UNIT_TOKENS = new Set([
  'c/u',
  'cu',
  'c.u',
  'c.u.',
  'uni',
  'uni.',
  'und',
  'und.',
  'unid',
  'unid.',
  'unidad',
  'unidades',
  'pieza',
  'piezas',
  'pza',
  'pza.',
  'pzas',
  'u',
  'u.',
]);

const isLooseInvoiceUnit = (raw?: string | null): boolean => {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return true;
  return LOOSE_UNIT_TOKENS.has(clean);
};

const MATCH_SOURCE_LABELS: Record<string, string> = {
  LEARNED_CODE: 'Código aprendido',
  BARCODE: 'Código de barras',
  SKU: 'SKU',
};

const toYmd = (val?: string | null): string => {
  if (!val) return '';
  const s = String(val).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
};

export function buildScanReviewDraft(
  scan: AiInvoiceScanResponse,
  products: PosProductItem[],
  fallbackSupplierId?: string,
): ScanReviewDraft {
  const productsById = new Map<string, PosProductItem>();
  for (const p of products) productsById.set(p.id, p);

  const lines: ScanReviewLine[] = (scan.lines || []).map((ln, idx) => {
    const matchedProd = ln.productId ? productsById.get(ln.productId) : undefined;
    const qty = Number(ln.quantity);
    const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 1;
    const costNoTax = Number(ln.unitCost);
    const safeCostNoTax = Number.isFinite(costNoTax) && costNoTax >= 0 ? costNoTax : 0;
    const rawWithTax =
      ln.unitCostWithTax !== undefined && ln.unitCostWithTax !== null
        ? Number(ln.unitCostWithTax)
        : null;
    const safeCostWithTax =
      rawWithTax !== null && Number.isFinite(rawWithTax) && rawWithTax >= 0
        ? rawWithTax
        : null;

    // 390e: la raíz solo refleja presentación real guardada; la propuesta inferida llega en `packagingProposal`
    const proposal = ln.packagingProposal ?? null;
    const proposalLevels = buildEditableLevelsFromProposal(proposal);
    const rootFactor = roundFactor(Number(ln.conversionFactor || 1));
    const hasRealRootPresentation = Boolean(ln.presentationId && rootFactor > 1);
    const initialLevels: EditablePackagingLevel[] =
      proposalLevels.length > 0
        ? proposalLevels
        : hasRealRootPresentation
          ? [
              {
                name: String(ln.presentationName || 'Caja').trim() || 'Caja',
                containsNext: rootFactor,
                containsNextText: String(rootFactor),
                presentationId: ln.presentationId ?? null,
              },
            ]
          : [];
    const effectiveFactor =
      proposal && Number(proposal.conversionFactor) > 1
        ? roundFactor(Number(proposal.conversionFactor))
        : hasRealRootPresentation
          ? rootFactor
          : 1;
    const effectivePresId = ln.presentationId ?? proposal?.presentationId ?? null;
    const effectivePresName =
      ln.presentationName || proposal?.packagingName || initialLevels[0]?.name || null;

    return {
      lineKey: `scan-${scan.scanId}-${ln.lineNumber ?? idx}-${idx}`,
      lineNumber: ln.lineNumber ?? idx + 1,
      supplierCode: ln.supplierCode || null,
      barcode: ln.barcode || null,
      description: ln.description || `Línea ${idx + 1}`,
      unit: ln.unit || null,
      quantityInput: String(safeQty),
      quantity: safeQty,
      unitCostWithoutTax: safeCostNoTax,
      unitCostWithTax: safeCostWithTax,
      unitCostInput: String(safeCostNoTax),
      unitCost: safeCostNoTax,
      lotNumber: (ln.lotNumber || '').trim(),
      expiryDate: toYmd(ln.expiryDate),
      confidence: String(ln.confidence || 'high').toLowerCase(),
      matchStatus: ln.matchStatus || (ln.productId ? 'MATCHED' : 'UNMATCHED'),
      matchSource: ln.matchSource || null,
      productId: ln.productId || null,
      productName: ln.productName || matchedProd?.name || null,
      productUnit: matchedProd?.unit || 'UND',
      tracksBatches: Boolean(matchedProd?.tracksBatches),
      presentationId: effectivePresId,
      presentationName: effectivePresName,
      conversionFactor: effectiveFactor,
      packagingLevels: initialLevels,
      packagingSaveMode: 'PURCHASE_ONLY',
      packagingProposal: proposal,
      packagingAlert: ln.packagingAlert ?? null,
      baseUnitLabel: proposal?.baseUnitLabel ?? null,
      candidates: Array.isArray(ln.candidates) ? ln.candidates : [],
      sharedCandidateWith: Array.isArray(ln.sharedCandidateWith)
        ? ln.sharedCandidateWith.filter((n) => typeof n === 'number' && Number.isFinite(n))
        : [],
    };
  });

  const parsedDate = toYmd(scan.header?.invoiceDate) || getManaguaTodayYMD();

  return {
    scanId: scan.scanId,
    response: scan,
    supplierId: scan.matchedSupplier?.id || fallbackSupplierId || '',
    invoiceNumber: (scan.header?.invoiceNumber || '').trim(),
    purchaseDate: parsedDate,
    notes: '',
    costMode: 'WITHOUT_TAX',
    lines,
  };
}

export interface InvoiceScanReviewProps {
  draft: ScanReviewDraft;
  onChangeDraft: (updater: (prev: ScanReviewDraft) => ScanReviewDraft) => void;
  suppliers: PosSupplier[];
  products: PosProductItem[];
  businessCurrency: string;
  businessTracksBatches: boolean;
  isSubmitting: boolean;
  errorMsg: string | null;
  onClearError: () => void;
  onBack: () => void;
  onSubmit: () => void;
  onOpenCreateSupplier: (initial: { name: string; taxId: string }) => void;
  onOpenCreateProductForLine: (line: ScanReviewLine) => void;
  onViewPurchase?: (purchaseId: string) => void;
  formSuggestions?: SuggestedSaleForm[];
}

export const InvoiceScanReview: React.FC<InvoiceScanReviewProps> = ({
  draft,
  onChangeDraft,
  suppliers,
  products,
  businessCurrency,
  businessTracksBatches,
  isSubmitting,
  errorMsg,
  onClearError,
  onBack,
  onSubmit,
  onOpenCreateSupplier,
  onOpenCreateProductForLine,
  onViewPurchase,
  formSuggestions = [],
}) => {
  const [searchingLineKey, setSearchingLineKey] = useState<string | null>(null);
  const [expandedPackagingLineKey, setExpandedPackagingLineKey] = useState<string | null>(null);
  const [lineSearchQuery, setLineSearchQuery] = useState('');
  const [showLegend, setShowLegend] = useState<boolean>(() => !readLegendDismissed());
  const [duplicateProductConfirm, setDuplicateProductConfirm] = useState<{
    lineKey: string;
    existingLineNumber: number;
    productId: string;
    productName: string;
    productUnit: string;
    tracksBatches: boolean;
  } | null>(null);

  // Bloquear atajos de teclado (Esc, F12) por detrás mientras esté abierto el diálogo de confirmación
  useEffect(() => {
    if (!duplicateProductConfirm) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDuplicateProductConfirm(null);
      } else if (e.key === 'F12') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [duplicateProductConfirm]);
  const [liveDuplicateInvoice, setLiveDuplicateInvoice] =
    useState<AiInvoiceScanDuplicateInvoice | null>(
      draft.response.checks?.duplicateInvoice || null,
    );

  // Re-verificar factura duplicada en vivo si el usuario cambia proveedor o n.º de factura
  useEffect(() => {
    const initialSupplierId = draft.response.matchedSupplier?.id || '';
    const initialInv = (draft.response.header?.invoiceNumber || '').trim();
    const curInv = draft.invoiceNumber.trim();

    if (draft.supplierId === initialSupplierId && curInv === initialInv) {
      setLiveDuplicateInvoice(draft.response.checks?.duplicateInvoice || null);
      return;
    }

    if (!draft.supplierId || !curInv) {
      setLiveDuplicateInvoice(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await checkPosPurchaseInvoice({
          supplierId: draft.supplierId,
          invoiceNumber: curInv,
        });
        if (!cancelled) {
          setLiveDuplicateInvoice(res.isDuplicate && res.duplicate ? res.duplicate : null);
        }
      } catch {
        // Silencioso: el servidor validará igualmente al guardar (409)
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    draft.supplierId,
    draft.invoiceNumber,
    draft.response.matchedSupplier?.id,
    draft.response.header?.invoiceNumber,
    draft.response.checks?.duplicateInvoice,
  ]);

  const todayYMD = getManaguaTodayYMD();
  const { response } = draft;
  const header = response.header;
  const checks = response.checks;
  const warnings = Array.isArray(response.warnings) ? response.warnings : [];

  const displayCurrency = businessCurrency || 'NIO';
  const invoiceCurrency = header?.currency || displayCurrency;

  const hasAnyWithTaxCost = useMemo(
    () => draft.lines.some((ln) => ln.unitCostWithTax !== null),
    [draft.lines],
  );

  const unresolvedCount = useMemo(
    () => draft.lines.filter((ln) => ln.matchStatus !== 'MATCHED' || !ln.productId).length,
    [draft.lines],
  );

  const linesSum = useMemo(
    () =>
      draft.lines.reduce((acc, ln) => {
        const sub = ln.quantity * ln.unitCost;
        return acc + (Number.isFinite(sub) ? sub : 0);
      }, 0),
    [draft.lines],
  );

  // Referencia de cuadre en vivo (misma regla que 382a):
  // - En "Costo sin IVA": si la factura trae IVA > 0, se compara (suma de líneas + IVA) contra header.total.
  // - En "Costo con IVA" (o sin IVA): se compara suma de líneas contra header.total.
  const reconciliation = useMemo(() => {
    const taxVal =
      header?.tax !== null && header?.tax !== undefined && Number.isFinite(Number(header.tax))
        ? Number(header.tax)
        : null;
    const totalVal =
      header?.total !== null && header?.total !== undefined && Number.isFinite(Number(header.total))
        ? Number(header.total)
        : null;
    const subtotalVal =
      header?.subtotal !== null && header?.subtotal !== undefined && Number.isFinite(Number(header.subtotal))
        ? Number(header.subtotal)
        : null;

    const referenceTotal = totalVal ?? subtotalVal;

    if (referenceTotal === null) {
      return {
        hasReference: false,
        referenceTotal: 0,
        difference: 0,
        isMismatch: false,
        appliedTax: null as number | null,
      };
    }

    const applyTax =
      draft.costMode === 'WITHOUT_TAX' &&
      totalVal !== null &&
      taxVal !== null &&
      taxVal > 0;
    const comparedSum = applyTax
      ? Number((linesSum + taxVal).toFixed(2))
      : Number(linesSum.toFixed(2));

    const diff = Number((comparedSum - referenceTotal).toFixed(2));
    const tolerance = Math.max(0.05, Math.abs(referenceTotal) * 0.0005);
    return {
      hasReference: true,
      referenceTotal,
      difference: diff,
      isMismatch: Math.abs(diff) > tolerance,
      appliedTax: applyTax ? taxVal : null,
    };
  }, [draft.costMode, header?.subtotal, header?.tax, header?.total, linesSum]);

  const productsById = useMemo(() => {
    const map = new Map<string, PosProductItem>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const filteredProductsForLine = useMemo(() => {
    const term = lineSearchQuery.trim().toLowerCase();
    const activeNonService = products.filter(
      (p) => p.isActive !== false && p.type !== 'SERVICE',
    );
    if (!term) return activeNonService.slice(0, 8);
    return activeNonService
      .filter((p) => {
        const nameMatch = (p.name || '').toLowerCase().includes(term);
        const skuMatch = (p.sku || '').toLowerCase().includes(term);
        const barMatch = (p.barcode || '').toLowerCase().includes(term);
        return nameMatch || skuMatch || barMatch;
      })
      .slice(0, 10);
  }, [products, lineSearchQuery]);

  const handleCostModeChange = (nextMode: ScanCostMode) => {
    if (nextMode === 'WITH_TAX' && !hasAnyWithTaxCost) return;
    onChangeDraft((prev) => ({
      ...prev,
      costMode: nextMode,
      lines: prev.lines.map((ln) => {
        const nextCost =
          nextMode === 'WITH_TAX' && ln.unitCostWithTax !== null
            ? ln.unitCostWithTax
            : ln.unitCostWithoutTax;
        return {
          ...ln,
          unitCost: nextCost,
          unitCostInput: String(nextCost),
        };
      }),
    }));
  };

  const applyProductAssignment = (params: {
    lineKey: string;
    productId: string;
    productName: string;
    productUnit: string;
    tracksBatches: boolean;
  }) => {
    const currentLine = draft.lines.find((ln) => ln.lineKey === params.lineKey);
    onChangeDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((ln) =>
        ln.lineKey === params.lineKey
          ? {
              ...ln,
              matchStatus: 'MATCHED',
              productId: params.productId,
              productName: params.productName,
              productUnit: params.productUnit,
              tracksBatches: params.tracksBatches,
              presentationId: null,
              presentationName: null,
              conversionFactor: 1,
              packagingLevels: [],
              packagingSaveMode: 'PURCHASE_ONLY',
              packagingProposal: null,
              packagingAlert: null,
              baseUnitLabel: null,
            }
          : ln,
      ),
    }));
    setSearchingLineKey(null);
    setLineSearchQuery('');
    onClearError();

    // 390e: Al cambiar el producto de una línea, pedir propuesta y semáforo al API
    if (currentLine) {
      void fetchPosPurchasePackagingSuggestions({
        supplierId: draft.supplierId || undefined,
        items: [
          {
            productId: params.productId,
            quantity: Number(currentLine.quantity) || 1,
            unitCost: Number(currentLine.unitCost) || 0,
            unitText: currentLine.unit,
            description: currentLine.description,
          },
        ],
      }).then((suggestions) => {
        const hit = suggestions?.[0];
        if (!hit) return;
        const prop = hit.packagingProposal ?? null;
        const nextLevels = buildEditableLevelsFromProposal(prop);
        const nextFactor =
          prop && Number(prop.conversionFactor) > 1
            ? roundFactor(Number(prop.conversionFactor))
            : 1;
        onChangeDraft((prev) => ({
          ...prev,
          lines: prev.lines.map((curr) => {
            if (curr.lineKey !== params.lineKey || curr.productId !== params.productId) {
              return curr;
            }
            return {
              ...curr,
              packagingProposal: prop,
              packagingAlert: hit.packagingAlert ?? null,
              packagingLevels: nextLevels,
              conversionFactor: nextFactor,
              presentationId: prop?.presentationId ?? null,
              presentationName: prop?.packagingName || nextLevels[0]?.name || null,
              baseUnitLabel: prop?.baseUnitLabel ?? null,
            };
          }),
        }));
      });
    }
  };

  const requestAssignProduct = (params: {
    lineKey: string;
    productId: string;
    productName: string;
    productUnit: string;
    tracksBatches: boolean;
  }) => {
    // Compara solo contra líneas activas (las quitadas ya fueron removidas de draft.lines)
    const existingLine = draft.lines.find(
      (other) =>
        other.lineKey !== params.lineKey &&
        other.matchStatus === 'MATCHED' &&
        other.productId === params.productId,
    );

    if (existingLine) {
      setDuplicateProductConfirm({
        ...params,
        existingLineNumber: existingLine.lineNumber,
      });
      return;
    }

    applyProductAssignment(params);
  };

  const handleAssignProduct = (lineKey: string, product: PosProductItem) => {
    requestAssignProduct({
      lineKey,
      productId: product.id,
      productName: product.name,
      productUnit: product.unit || 'UND',
      tracksBatches: Boolean(product.tracksBatches),
    });
  };

  const handleConfirmCandidate = (lineKey: string, cand: AiInvoiceScanCandidate) => {
    const prod = productsById.get(cand.productId);
    requestAssignProduct({
      lineKey,
      productId: cand.productId,
      productName: prod?.name || cand.name,
      productUnit: prod?.unit || 'UND',
      tracksBatches: Boolean(prod?.tracksBatches),
    });
  };

  const handleLineQuantityChange = (lineKey: string, rawVal: string) => {
    const parsed = parseFloat(rawVal.replace(',', '.'));
    const safeQty = rawVal.trim() === '' || Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
    onChangeDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((ln) =>
        ln.lineKey === lineKey
          ? { ...ln, quantityInput: rawVal, quantity: safeQty }
          : ln,
      ),
    }));
  };

  const handleLineCostChange = (lineKey: string, rawVal: string) => {
    const parsed = parseFloat(rawVal.replace(',', '.'));
    const safeCost = rawVal.trim() === '' || Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
    onChangeDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((ln) =>
        ln.lineKey === lineKey
          ? { ...ln, unitCostInput: rawVal, unitCost: safeCost }
          : ln,
      ),
    }));
  };

  const handleLineLotChange = (lineKey: string, val: string) => {
    onChangeDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((ln) =>
        ln.lineKey === lineKey ? { ...ln, lotNumber: val } : ln,
      ),
    }));
  };

  const handleLineExpiryChange = (lineKey: string, val: string) => {
    onChangeDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((ln) =>
        ln.lineKey === lineKey ? { ...ln, expiryDate: val } : ln,
      ),
    }));
    onClearError();
  };

  const handleRemoveLine = (lineKey: string) => {
    onChangeDraft((prev) => ({
      ...prev,
      lines: prev.lines.filter((ln) => ln.lineKey !== lineKey),
    }));
    if (searchingLineKey === lineKey) {
      setSearchingLineKey(null);
      setLineSearchQuery('');
    }
    if (expandedPackagingLineKey === lineKey) {
      setExpandedPackagingLineKey(null);
    }
    onClearError();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (duplicateProductConfirm) return;
    onSubmit();
  };

  const activeLineNumbers = useMemo(
    () => new Set(draft.lines.map((l) => l.lineNumber)),
    [draft.lines],
  );

  return (
    <form
      onSubmit={handleFormSubmit}
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <div className="p-4 sm:p-5 overflow-y-auto overflow-x-hidden space-y-4 flex-1 text-xs">
        {errorMsg && (
          <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl flex items-start gap-2.5 text-xs text-red-800 dark:text-red-200">
            <WarningCircle
              size={18}
              weight="fill"
              className="text-red-600 dark:text-red-300 shrink-0 mt-0.5"
            />
            <span className="break-words">{errorMsg}</span>
          </div>
        )}

        {/* Banner superior de borrador IA */}
        <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
          <Sparkle
            size={18}
            weight="duotone"
            className="text-blue-700 dark:text-blue-300 shrink-0 mt-0.5"
          />
          <div className="min-w-0 space-y-0.5">
            <p className="font-bold text-xs">
              Borrador leído de la factura ({draft.lines.length}{' '}
              {draft.lines.length === 1 ? 'línea' : 'líneas'})
            </p>
            <p className="text-xs text-blue-800 dark:text-blue-200">
              Revisá proveedor, productos, cantidades y costos antes de registrar la compra.
              Nada se guarda hasta que confirmés.
            </p>
          </div>
        </div>

        {/* Avisos de la lectura */}
        <div className="space-y-2">
          {/* Cuadre en vivo */}
          {reconciliation.hasReference ? (
            <div
              data-testid="invoice-reconciliation"
              className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                reconciliation.isMismatch
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                {reconciliation.isMismatch ? (
                  <Warning
                    size={18}
                    weight="fill"
                    className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                  />
                ) : (
                  <CheckCircle
                    size={18}
                    weight="fill"
                    className="text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5"
                  />
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold break-words">
                    Suma de líneas{' '}
                    <span className="font-mono font-bold">
                      {formatCurrency(linesSum, displayCurrency)}
                    </span>
                    {reconciliation.appliedTax !== null && (
                      <>
                        {' '}
                        (+ IVA{' '}
                        <span className="font-mono">
                          {formatCurrency(reconciliation.appliedTax, displayCurrency)}
                        </span>
                        )
                      </>
                    )}{' '}
                    · Total de la factura{' '}
                    <span className="font-mono font-bold">
                      {formatCurrency(reconciliation.referenceTotal, displayCurrency)}
                    </span>{' '}
                    · Diferencia{' '}
                    <span className="font-mono font-bold">
                      {reconciliation.difference > 0 ? '+' : ''}
                      {formatCurrency(reconciliation.difference, displayCurrency)}
                    </span>
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${
                  reconciliation.isMismatch
                    ? 'bg-amber-100 dark:bg-amber-900/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100'
                    : 'bg-emerald-100 dark:bg-emerald-900/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100'
                }`}
              >
                {reconciliation.isMismatch ? 'Con diferencia' : 'Cuadra'}
              </span>
            </div>
          ) : (
            <div className="p-3 rounded-xl border border-nx-border bg-nx-surface-2 text-xs text-nx-ink-2">
              Suma de líneas:{' '}
              <strong className="font-mono text-nx-ink">
                {formatCurrency(linesSum, displayCurrency)}
              </strong>
            </div>
          )}

          {/* Moneda diferente */}
          {checks?.currencyMismatch && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200">
              <Warning
                size={18}
                weight="fill"
                className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
              />
              <span className="break-words">
                La factura está en <strong>{invoiceCurrency}</strong> y tu negocio trabaja en{' '}
                <strong>{displayCurrency}</strong>. Revisá y convertí los costos antes de
                registrar.
              </span>
            </div>
          )}

          {/* Factura duplicada */}
          {liveDuplicateInvoice && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200">
              <div className="flex items-start gap-2 min-w-0">
                <Warning
                  size={18}
                  weight="fill"
                  className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                />
                <span className="break-words">
                  Ya existe la factura{' '}
                  <strong className="font-mono">
                    {liveDuplicateInvoice.invoiceNumber}
                  </strong>{' '}
                  de este proveedor (
                  {formatManaguaDate(liveDuplicateInvoice.date)} ·{' '}
                  <span className="font-mono font-semibold">
                    {formatCurrency(
                      Number(liveDuplicateInvoice.total || 0),
                      displayCurrency,
                    )}
                  </span>
                  ).
                </span>
              </div>
              {onViewPurchase && (
                <button
                  type="button"
                  onClick={() => onViewPurchase(liveDuplicateInvoice.purchaseId)}
                  className="min-h-[36px] px-3 rounded-lg border border-amber-400 dark:border-amber-700 bg-nx-surface hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold text-amber-950 dark:text-amber-100 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Eye size={14} weight="bold" />
                  <span>Ver compra</span>
                </button>
              )}
            </div>
          )}

          {/* Warnings del API */}
          {warnings.map((w, idx) => (
            <div
              key={idx}
              className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200"
            >
              <WarningCircle
                size={17}
                weight="fill"
                className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
              />
              <span className="break-words">{w}</span>
            </div>
          ))}
        </div>

        {/* Cabecera editable */}
        <div className="p-3.5 sm:p-4 rounded-2xl border border-nx-border bg-nx-surface-2/50 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="scan-supplier"
                  className="font-semibold text-xs text-nx-ink block"
                >
                  Proveedor
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onOpenCreateSupplier({
                      name: (header?.supplierName || '').trim(),
                      taxId: (header?.supplierTaxId || '').trim(),
                    })
                  }
                  className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                >
                  <Plus size={12} weight="bold" />
                  <span>Crear proveedor</span>
                </button>
              </div>
              <select
                id="scan-supplier"
                value={draft.supplierId}
                onChange={(e) =>
                  onChangeDraft((prev) => ({ ...prev, supplierId: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
              >
                <option value="">Sin proveedor asignado</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {!draft.supplierId && (
                <div className="space-y-1.5 pt-1">
                  {header?.supplierName && header.supplierName.trim() !== '' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs text-nx-ink-2 break-words">
                        Leído en factura:{' '}
                        <strong className="text-nx-ink">{header.supplierName.trim()}</strong>
                        {header.supplierTaxId ? ` (RUC: ${header.supplierTaxId})` : ''}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCreateSupplier({
                            name: header.supplierName!.trim(),
                            taxId: (header.supplierTaxId || '').trim(),
                          })
                        }
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/60 text-xs font-semibold text-blue-800 dark:text-blue-200 inline-flex items-center gap-1 cursor-pointer break-words text-left"
                      >
                        <Plus size={13} weight="bold" className="shrink-0" />
                        <span className="break-words">
                          Crear proveedor &quot;{header.supplierName.trim()}&quot;
                        </span>
                      </button>
                    </div>
                  )}
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    Sin proveedor no se guardan los códigos para la próxima vez.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1 min-w-0">
              <label
                htmlFor="scan-invoice-number"
                className="font-semibold text-xs text-nx-ink block"
              >
                N.º de factura
              </label>
              <input
                id="scan-invoice-number"
                type="text"
                maxLength={100}
                value={draft.invoiceNumber}
                onChange={(e) =>
                  onChangeDraft((prev) => ({ ...prev, invoiceNumber: e.target.value }))
                }
                placeholder="Ej. FAC-00123 (opcional)"
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1 min-w-0">
              <label
                htmlFor="scan-invoice-date"
                className="font-semibold text-xs text-nx-ink block"
              >
                Fecha de compra
              </label>
              <input
                id="scan-invoice-date"
                type="date"
                value={draft.purchaseDate}
                onChange={(e) =>
                  onChangeDraft((prev) => ({ ...prev, purchaseDate: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label
                htmlFor="scan-notes"
                className="font-semibold text-xs text-nx-ink block"
              >
                Observaciones (opcional)
              </label>
              <input
                id="scan-notes"
                type="text"
                value={draft.notes}
                onChange={(e) =>
                  onChangeDraft((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="Notas sobre la compra..."
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
              />
            </div>
          </div>
        </div>

        {/* Interruptor global de costo (sin IVA / con IVA) */}
        <div className="p-3 rounded-2xl border border-nx-border bg-nx-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-nx-ink">Modo de costo para toda la compra</p>
            <p className="text-xs text-nx-ink-2">
              {hasAnyWithTaxCost
                ? 'Podés alternar entre costo sin IVA o con IVA y ajustar cualquier línea a mano.'
                : 'Esta factura no trae desglose de IVA por línea; podés editar cada costo a mano.'}
            </p>
          </div>
          <div
            role="group"
            aria-label="Modo de costo"
            className="inline-flex rounded-xl border border-nx-border-strong bg-nx-surface-2 p-1 shrink-0 w-full sm:w-auto"
          >
            <button
              type="button"
              onClick={() => handleCostModeChange('WITHOUT_TAX')}
              className={`flex-1 sm:flex-initial min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                draft.costMode === 'WITHOUT_TAX'
                  ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Costo sin IVA
            </button>
            <button
              type="button"
              disabled={!hasAnyWithTaxCost}
              onClick={() => handleCostModeChange('WITH_TAX')}
              className={`flex-1 sm:flex-initial min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                draft.costMode === 'WITH_TAX'
                  ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Costo con IVA
            </button>
          </div>
        </div>

        {/* Leyenda de estados (cerrable y recordada en localStorage) */}
        {showLegend && (
          <div
            data-testid="scan-status-legend"
            className="p-3 rounded-xl border border-nx-border bg-nx-surface-2/80 flex items-start justify-between gap-2.5 text-xs text-nx-ink-2 leading-relaxed"
          >
            <p className="min-w-0 break-words">
              Cada línea de la factura debe quedar unida a un producto de tu inventario.{' '}
              <strong className="text-emerald-800 dark:text-emerald-200">Listo:</strong> ya está
              unida.{' '}
              <strong className="text-amber-900 dark:text-amber-200">Revisar:</strong> confirmá
              si es el producto correcto.{' '}
              <strong className="text-red-800 dark:text-red-200">Falta producto:</strong>{' '}
              buscalo en tu inventario o crealo.
            </p>
            <button
              type="button"
              aria-label="Cerrar ayuda"
              onClick={() => {
                setShowLegend(false);
                writeLegendDismissed();
              }}
              className="w-8 h-8 rounded-lg hover:bg-nx-surface text-nx-ink-3 hover:text-nx-ink flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <X size={15} weight="bold" />
            </button>
          </div>
        )}

        {/* Líneas leídas (tarjetas responsivas sin scroll horizontal) */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-bold text-xs text-nx-ink">
                Líneas leídas ({draft.lines.length})
              </span>
              <button
                type="button"
                onClick={() => setShowLegend(true)}
                className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
              >
                ¿Qué significa cada estado?
              </button>
            </div>
            {unresolvedCount > 0 ? (
              <span
                data-testid="scan-unresolved-counter"
                className="text-xs font-semibold text-red-700 dark:text-red-300"
              >
                {unresolvedCount === 1
                  ? 'A 1 línea le falta su producto'
                  : `A ${unresolvedCount} líneas les falta su producto`}
              </span>
            ) : (
              <span
                data-testid="scan-unresolved-counter"
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-300"
              >
                Todas las líneas tienen su producto
              </span>
            )}
          </div>

          {draft.lines.length === 0 ? (
            <div className="p-6 text-center rounded-2xl border border-nx-border bg-nx-surface-2 text-xs text-nx-ink-2">
              Quitaste todas las líneas. Volvé para subir otra factura o cargar los productos a
              mano.
            </div>
          ) : (
            <div className="space-y-3">
              {draft.lines.map((ln) => {
                const isLowConfidence = ln.confidence === 'low';
                const isMatched = ln.matchStatus === 'MATCHED' && Boolean(ln.productId);
                const isSuggested = ln.matchStatus === 'SUGGESTED';
                const matchedProd = ln.productId ? productsById.get(ln.productId) : undefined;
                const apiAlert = ln.packagingAlert ?? null;
                const apiAlertSeverity = String(apiAlert?.severity || 'NONE').toUpperCase();
                const showApiAlert =
                  isMatched &&
                  Boolean(apiAlert) &&
                  (apiAlertSeverity === 'YELLOW' || apiAlertSeverity === 'RED') &&
                  Boolean(apiAlert?.message);
                // Compatible con API viejo: solo si NO llegó `packagingAlert`, mostrar aviso genérico de unidad
                const showUnitWarning =
                  !apiAlert &&
                  isMatched &&
                  !ln.presentationId &&
                  Number(ln.conversionFactor || 1) <= 1 &&
                  Boolean(ln.unit) &&
                  !isLooseInvoiceUnit(ln.unit);
                const baseUnitLabel = resolveBaseUnitLabel(matchedProd, ln.baseUnitLabel);
                const baseUnitsTotal = computeBaseUnitsTotal(ln.quantity, ln.conversionFactor);
                const isPkgOpen = expandedPackagingLineKey === ln.lineKey;
                const requiresLot = businessTracksBatches && ln.tracksBatches;
                const showLotBlock =
                  requiresLot || Boolean(ln.lotNumber || ln.expiryDate);
                const isExpiredDate = Boolean(
                  requiresLot && ln.expiryDate && ln.expiryDate < todayYMD,
                );
                const isSearchingThis = searchingLineKey === ln.lineKey;
                const lineSubtotal = ln.quantity * ln.unitCost;

                const cardBorderClass = isLowConfidence
                  ? 'border-amber-400 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/25'
                  : isMatched
                    ? 'border-nx-border bg-nx-surface'
                    : isSuggested
                      ? 'border-amber-300 dark:border-amber-800/70 bg-amber-50/25 dark:bg-amber-950/20'
                      : 'border-red-300 dark:border-red-800/70 bg-red-50/25 dark:bg-red-950/20';

                return (
                  <div
                    key={ln.lineKey}
                    data-testid={`scan-line-${ln.lineNumber}`}
                    className={`p-3.5 rounded-2xl border shadow-2xs space-y-3 ${cardBorderClass}`}
                  >
                    {/* Encabezado de la línea */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-mono font-semibold text-nx-ink-3">
                            #{ln.lineNumber}
                          </span>
                          {isMatched ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60">
                              Listo
                            </span>
                          ) : isSuggested ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-800/60">
                              Revisar
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800/60">
                              Falta producto
                            </span>
                          )}
                          {isMatched && ln.matchSource && MATCH_SOURCE_LABELS[ln.matchSource] && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                              {MATCH_SOURCE_LABELS[ln.matchSource]}
                            </span>
                          )}
                          {isLowConfidence && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900/60 text-amber-950 dark:text-amber-100 border border-amber-300 dark:border-amber-700">
                              Lectura con poca certeza
                            </span>
                          )}
                        </div>

                        <p className="font-bold text-xs text-nx-ink break-words">
                          {ln.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-nx-ink-2">
                          {ln.supplierCode && (
                            <span className="font-mono">Cód. proveedor: {ln.supplierCode}</span>
                          )}
                          {ln.barcode && (
                            <span className="font-mono">Barras: {ln.barcode}</span>
                          )}
                          {ln.unit && (
                            <span>
                              Unidad en factura: <strong className="text-nx-ink">{ln.unit}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveLine(ln.lineKey)}
                        aria-label={`Quitar línea ${ln.lineNumber}`}
                        title="Quitar línea"
                        className="w-11 h-11 rounded-xl text-nx-ink-3 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash size={17} />
                      </button>
                    </div>

                    {/* Producto vinculado o resolución */}
                    <div className="p-2.5 rounded-xl bg-nx-surface-2/70 border border-nx-border space-y-2">
                      {isMatched ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs text-nx-ink-2 block">
                              Producto en catálogo
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <strong className="text-xs text-nx-ink break-words">
                                {ln.productName}
                              </strong>
                              <span className="px-2 py-0.5 rounded-md bg-nx-surface border border-nx-border text-xs font-semibold text-nx-ink-2">
                                {ln.presentationName
                                  ? ln.presentationName
                                  : ln.productUnit}
                              </span>
                              {ln.unit && (
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60 text-xs font-medium">
                                  Factura: {ln.unit}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchingLineKey(isSearchingThis ? null : ln.lineKey);
                              setLineSearchQuery('');
                            }}
                            className="min-h-[36px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer shrink-0"
                          >
                            {isSearchingThis ? 'Cerrar búsqueda' : 'Cambiar'}
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {/* Aviso de líneas que comparten el mismo producto sugerido */}
                          {(() => {
                            const activeShared = (ln.sharedCandidateWith || []).filter(
                              (num) => num !== ln.lineNumber && activeLineNumbers.has(num),
                            );
                            if (activeShared.length === 0) return null;
                            const sharedLabel = formatLineList([
                              ln.lineNumber,
                              ...activeShared,
                            ]);
                            return (
                              <div
                                data-testid={`shared-candidate-warning-${ln.lineNumber}`}
                                className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800/60 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200"
                              >
                                <Warning
                                  size={16}
                                  weight="fill"
                                  className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                                />
                                <span className="break-words">
                                  Las líneas {sharedLabel} sugieren el mismo producto. Revisá
                                  que no sean medidas distintas.
                                </span>
                              </div>
                            );
                          })()}

                          {/* Comparación lado a lado y candidatos sugeridos (hasta 3) */}
                          {isSuggested && ln.candidates.length > 0 && (
                            <div className="space-y-2">
                              <div className="p-2.5 rounded-xl bg-nx-surface border border-nx-border text-xs">
                                <span className="text-nx-ink-2 font-semibold">
                                  Leído en la factura:{' '}
                                </span>
                                <span className="font-bold text-nx-ink break-words">
                                  {ln.description}
                                </span>
                              </div>

                              <div className="space-y-2">
                                {ln.candidates.slice(0, 3).map((cand, candIdx) => {
                                  const isMeasureOk = cand.measureCheck === 'OK';
                                  const isQuickConfirmBlocked =
                                    cand.quickConfirmAllowed === false;
                                  const hasDifferingWords = Boolean(
                                    cand.differingWords &&
                                      ((cand.differingWords.invoice?.length ?? 0) > 0 ||
                                        (cand.differingWords.candidate?.length ?? 0) > 0),
                                  );
                                  const codeTag = cand.sku || cand.barcode;
                                  const rawNote = (cand.note || '').trim();
                                  const hasSupplierSignalNote =
                                    Boolean(rawNote) &&
                                    (cand.supplierSignal === 'HISTORY' ||
                                      cand.supplierSignal === 'CODE' ||
                                      rawNote.startsWith('Mismo proveedor:'));

                                  const noteText =
                                    hasDifferingWords && rawNote
                                      ? rawNote
                                      : isMeasureOk
                                        ? rawNote
                                        : hasSupplierSignalNote
                                          ? rawNote
                                          : UNKNOWN_MEASURE_TEXT;

                                  const isGreenReason =
                                    isMeasureOk &&
                                    !isQuickConfirmBlocked &&
                                    !hasDifferingWords;

                                  return (
                                    <div
                                      key={cand.productId}
                                      data-testid={`scan-candidate-${ln.lineNumber}-${candIdx}`}
                                      className="p-3 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-nx-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                                    >
                                      <div className="min-w-0 flex-1 space-y-1.5">
                                        <p className="text-xs text-nx-ink break-words leading-snug">
                                          <span className="text-nx-ink-2 font-semibold">
                                            ¿Es este?{' '}
                                          </span>
                                          <strong className="text-nx-ink">
                                            {cand.name}
                                          </strong>
                                          {codeTag && (
                                            <span className="text-nx-ink-2 font-mono ml-1">
                                              ({codeTag})
                                            </span>
                                          )}
                                        </p>

                                        {noteText && (
                                          <div
                                            data-testid={`scan-candidate-note-${ln.lineNumber}-${candIdx}`}
                                            data-note-tone={isGreenReason ? 'green' : 'amber'}
                                            className={`inline-flex items-start gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium break-words ${
                                              isGreenReason
                                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
                                                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200'
                                            }`}
                                          >
                                            {isGreenReason ? (
                                              <CheckCircle
                                                size={15}
                                                weight="fill"
                                                className="text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5"
                                              />
                                            ) : (
                                              <Warning
                                                size={15}
                                                weight="fill"
                                                className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                                              />
                                            )}
                                            <span className="break-words">
                                              {hasDifferingWords
                                                ? renderCandidateNote(
                                                    noteText,
                                                    cand.differingWords,
                                                  )
                                                : noteText}
                                            </span>
                                          </div>
                                        )}
                                      </div>

                                      <button
                                        type="button"
                                        data-testid={`scan-candidate-confirm-${ln.lineNumber}-${candIdx}`}
                                        data-confirm-mode={
                                          isQuickConfirmBlocked ? 'neutral' : 'quick'
                                        }
                                        onClick={() =>
                                          handleConfirmCandidate(ln.lineKey, cand)
                                        }
                                        className={
                                          isQuickConfirmBlocked
                                            ? 'w-full sm:w-auto min-h-[40px] px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors'
                                            : 'w-full sm:w-auto min-h-[40px] px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-semibold text-emerald-900 dark:text-emerald-100 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors'
                                        }
                                      >
                                        {!isQuickConfirmBlocked && (
                                          <Check size={14} weight="bold" />
                                        )}
                                        <span>
                                          {isQuickConfirmBlocked
                                            ? 'Elegir este'
                                            : 'Sí, es este'}
                                        </span>
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Acciones para buscar o crear */}
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSearchingLineKey(isSearchingThis ? null : ln.lineKey);
                                setLineSearchQuery('');
                              }}
                              className="min-h-[38px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <MagnifyingGlass size={14} weight="bold" />
                              <span>
                                {isSearchingThis ? 'Cerrar buscador' : 'Buscar en inventario'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenCreateProductForLine(ln)}
                              className="min-h-[38px] px-3 rounded-xl border border-purple-300 dark:border-purple-700 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-950/60 text-xs font-semibold text-purple-900 dark:text-purple-200 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus size={14} weight="bold" />
                              <span>Crear producto</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Buscador inline para elegir producto del catálogo */}
                      {isSearchingThis && (
                        <div className="pt-2 border-t border-nx-border space-y-2">
                          <div className="relative">
                            <MagnifyingGlass
                              size={15}
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
                            />
                            <input
                              type="text"
                              autoFocus
                              value={lineSearchQuery}
                              onChange={(e) => setLineSearchQuery(e.target.value)}
                              placeholder="Buscá por nombre, SKU o código de barras..."
                              className="w-full h-10 pl-9 pr-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
                            />
                          </div>

                          <div className="rounded-xl border border-nx-border bg-nx-surface divide-y divide-nx-border max-h-48 overflow-y-auto">
                            {filteredProductsForLine.length === 0 ? (
                              <div className="p-2.5 text-xs text-nx-ink-2">
                                No encontramos productos con esa búsqueda.
                              </div>
                            ) : (
                              filteredProductsForLine.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => handleAssignProduct(ln.lineKey, p)}
                                  className="w-full text-left px-3 py-2 hover:bg-nx-surface-2 flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <p className="font-semibold text-xs text-nx-ink break-words">
                                      {p.name}
                                    </p>
                                    <p className="text-xs text-nx-ink-2">
                                      {p.sku || p.barcode || 'Sin código'} · Existencia:{' '}
                                      {formatQuantity(p.stock || 0, p.unit || 'UND')}
                                    </p>
                                  </div>
                                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                                    Usar este
                                  </span>
                                </button>
                              ))
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenCreateProductForLine(ln)}
                              className="w-full min-h-[40px] px-3 py-2 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-950/60 text-purple-900 dark:text-purple-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus size={14} weight="bold" />
                              <span className="break-words">
                                Crear producto nuevo «{ln.description}»
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Aviso de empaque del API (390e: YELLOW ámbar / RED rojo + botón cantidad sugerida) */}
                    {showApiAlert && apiAlert && (
                      <div
                        data-testid={`scan-packaging-alert-${ln.lineNumber}`}
                        className={`p-2.5 rounded-xl border text-xs space-y-2 ${
                          apiAlertSeverity === 'RED'
                            ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800/70 text-red-900 dark:text-red-200'
                            : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <WarningCircle
                            size={16}
                            weight="fill"
                            className={`shrink-0 mt-0.5 ${
                              apiAlertSeverity === 'RED'
                                ? 'text-red-600 dark:text-red-300'
                                : 'text-amber-600 dark:text-amber-300'
                            }`}
                          />
                          <span className="break-words">{apiAlert.message}</span>
                        </div>
                        {apiAlert.suggestedQuantity != null &&
                          Number(apiAlert.suggestedQuantity) > 0 && (
                            <button
                              type="button"
                              data-testid={`scan-apply-suggested-qty-${ln.lineNumber}`}
                              onClick={() => {
                                const nextQty = Number(apiAlert.suggestedQuantity);
                                onChangeDraft((prev) => ({
                                  ...prev,
                                  lines: prev.lines.map((curr) =>
                                    curr.lineKey === ln.lineKey
                                      ? {
                                          ...curr,
                                          quantity: nextQty,
                                          quantityInput: String(nextQty),
                                          packagingAlert: {
                                            ...apiAlert,
                                            severity: 'NONE',
                                            suggestedQuantity: null,
                                          },
                                        }
                                      : curr,
                                  ),
                                }));
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-nx-surface border border-nx-border-strong text-nx-ink font-semibold text-xs hover:bg-nx-surface-2 transition-colors cursor-pointer"
                            >
                              {formatSuggestedQuantityButtonLabel({
                                suggestedQuantity: Number(apiAlert.suggestedQuantity),
                                packagingName:
                                  ln.packagingLevels[0]?.name ||
                                  ln.presentationName ||
                                  ln.packagingProposal?.packagingName ||
                                  'caja',
                                conversionFactor: ln.conversionFactor,
                                baseUnitLabel,
                              })}
                            </button>
                          )}
                      </div>
                    )}

                    {/* Aviso genérico legado (solo si el API viejo no envió packagingAlert) */}
                    {showUnitWarning && (
                      <div
                        data-testid={`scan-unit-warning-${ln.lineNumber}`}
                        className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200"
                      >
                        <Warning
                          size={16}
                          weight="fill"
                          className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                        />
                        <span className="break-words">
                          La factura dice <strong>{ln.unit}</strong>. Revisá que la cantidad y
                          el costo estén en la unidad del producto.
                        </span>
                      </div>
                    )}

                    {/* Cantidad, presentación, costo y total */}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                      <div>
                        <label
                          htmlFor={`scan-qty-${ln.lineKey}`}
                          className="text-xs text-nx-ink-2 block font-semibold mb-1"
                        >
                          Cantidad ({ln.presentationName || baseUnitLabel})
                        </label>
                        <input
                          id={`scan-qty-${ln.lineKey}`}
                          data-testid={`scan-qty-${ln.lineNumber}`}
                          type="number"
                          step="any"
                          min="0.001"
                          value={ln.quantityInput}
                          onChange={(e) =>
                            handleLineQuantityChange(ln.lineKey, e.target.value)
                          }
                          className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-bold text-nx-ink font-mono focus:outline-none focus:border-nx-ink"
                        />
                      </div>

                      <div>
                        <span className="text-xs text-nx-ink-2 block font-semibold mb-1">
                          Unidad / empaque
                        </span>
                        {isMatched && ln.productId ? (
                          <div className="h-11 flex items-center">
                            <PurchaseUnitButton
                              testId={`scan-unit-btn-${ln.lineNumber}`}
                              levels={ln.packagingLevels}
                              presentationName={ln.presentationName}
                              conversionFactor={ln.conversionFactor}
                              baseUnitLabel={baseUnitLabel}
                              isOpen={isPkgOpen}
                              alertSeverity={apiAlert?.severity}
                              onToggle={() =>
                                setExpandedPackagingLineKey(isPkgOpen ? null : ln.lineKey)
                              }
                            />
                          </div>
                        ) : (
                          <div className="h-11 px-3 rounded-xl border border-nx-border bg-nx-surface-2 flex items-center text-xs text-nx-ink-2 font-medium">
                            {ln.unit || 'UND'}
                          </div>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`scan-cost-${ln.lineKey}`}
                          className="text-xs text-nx-ink-2 block font-semibold mb-1"
                        >
                          Costo unitario ({displayCurrency})
                        </label>
                        <input
                          id={`scan-cost-${ln.lineKey}`}
                          data-testid={`scan-cost-${ln.lineNumber}`}
                          type="number"
                          step="any"
                          min="0"
                          value={ln.unitCostInput}
                          onChange={(e) =>
                            handleLineCostChange(ln.lineKey, e.target.value)
                          }
                          className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-bold text-nx-ink font-mono focus:outline-none focus:border-nx-ink"
                        />
                      </div>

                      <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between sm:justify-center">
                        <span className="text-xs text-nx-ink-2 font-semibold">Total línea</span>
                        <div className="text-right">
                          <span
                            data-testid={`scan-line-total-${ln.lineNumber}`}
                            className="text-sm font-bold font-mono text-nx-ink block"
                          >
                            {formatCurrency(lineSubtotal, displayCurrency)}
                          </span>
                          {Number(ln.conversionFactor || 1) > 1 && (
                            <span
                              data-testid={`scan-line-base-units-${ln.lineNumber}`}
                              className="text-xs text-nx-ink-2 block whitespace-nowrap"
                            >
                              {baseUnitsTotal}{' '}
                              {pluralizeUnitLabel(baseUnitLabel, baseUnitsTotal).toLowerCase()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Editor de niveles inline */}
                    {isPkgOpen && isMatched && ln.productId && (
                      <PurchasePackagingEditor
                        testId={`scan-packaging-editor-${ln.lineNumber}`}
                        productId={ln.productId}
                        product={matchedProd}
                        quantity={ln.quantity}
                        unitCost={ln.unitCost}
                        baseUnitLabel={baseUnitLabel}
                        levels={ln.packagingLevels}
                        presentationId={ln.presentationId}
                        presentationName={ln.presentationName}
                        conversionFactor={ln.conversionFactor}
                        saveMode={ln.packagingSaveMode}
                        currency={displayCurrency}
                        formSuggestions={formSuggestions}
                        onChange={(next) => {
                          onChangeDraft((prev) => ({
                            ...prev,
                            lines: prev.lines.map((curr) =>
                              curr.lineKey === ln.lineKey
                                ? {
                                    ...curr,
                                    packagingLevels: next.levels,
                                    conversionFactor: next.conversionFactor,
                                    presentationId: next.presentationId,
                                    presentationName: next.presentationName,
                                    packagingSaveMode: next.saveMode,
                                  }
                                : curr,
                            ),
                          }));
                        }}
                        onClose={() => setExpandedPackagingLineKey(null)}
                      />
                    )}

                    {/* Lote y vencimiento si aplica o si vino en la factura */}
                    {showLotBlock && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-nx-border bg-purple-50/40 dark:bg-purple-950/35 p-2.5 rounded-xl">
                        <div>
                          <label className="text-xs text-nx-ink block font-semibold mb-1">
                            Lote (opcional)
                          </label>
                          <input
                            type="text"
                            maxLength={100}
                            value={ln.lotNumber}
                            onChange={(e) =>
                              handleLineLotChange(ln.lineKey, e.target.value)
                            }
                            placeholder="Automático"
                            className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink font-mono focus:outline-none focus:border-purple-600"
                          />
                        </div>

                        <div>
                          <label className="text-xs text-nx-ink block font-semibold mb-1">
                            Vencimiento{' '}
                            {requiresLot && (
                              <span className="text-red-600 dark:text-red-300">*</span>
                            )}
                          </label>
                          <input
                            id={`purchase-expiry-${ln.lineKey}`}
                            type="date"
                            value={ln.expiryDate}
                            onChange={(e) =>
                              handleLineExpiryChange(ln.lineKey, e.target.value)
                            }
                            className={`w-full h-11 px-3 rounded-xl border bg-nx-surface text-xs text-nx-ink focus:outline-none ${
                              isExpiredDate
                                ? 'border-amber-500 focus:border-amber-600'
                                : 'border-nx-border-strong focus:border-purple-600'
                            }`}
                          />
                          {isExpiredDate && (
                            <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-200">
                              Esta fecha ya venció; te pediremos confirmación al guardar.
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer fijo: solo "Volver" y "Registrar compra" */}
      <div className="px-4 sm:px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          {unresolvedCount > 0 ? (
            <p
              data-testid="scan-footer-pending"
              className="text-xs font-semibold text-red-700 dark:text-red-300"
            >
              Asigná un producto a cada línea o quitala para registrar la compra.
            </p>
          ) : (
            <p className="text-xs text-nx-ink-2">
              Total a registrar:{' '}
              <strong className="font-mono text-nx-ink">
                {formatCurrency(linesSum, displayCurrency)}
              </strong>
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={onBack}
            disabled={isSubmitting}
            className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowLeft size={15} weight="bold" />
            <span>Volver</span>
          </button>

          <button
            type="submit"
            disabled={isSubmitting || draft.lines.length === 0 || unresolvedCount > 0}
            className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-xs transition-colors inline-flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <Truck size={16} weight="bold" />
                <span>Registrar compra</span>
              </>
            )}
          </button>
        </div>
      </div>
      {/* Confirmación cuando el producto ya está asignado a otra línea activa */}
      {duplicateProductConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dup-product-confirm-title"
          className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Warning size={22} weight="fill" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h4
                    id="dup-product-confirm-title"
                    className="text-sm font-bold text-nx-ink"
                  >
                    Producto repetido en la factura
                  </h4>
                  <p className="text-xs text-nx-ink-2 break-words">
                    Este producto ya está en la línea{' '}
                    <strong>{duplicateProductConfirm.existingLineNumber}</strong>. ¿Usarlo
                    también aquí?
                  </p>
                  <p className="text-xs font-semibold text-nx-ink break-words pt-0.5">
                    {duplicateProductConfirm.productName}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDuplicateProductConfirm(null)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                No, dejar pendiente
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = duplicateProductConfirm;
                  setDuplicateProductConfirm(null);
                  applyProductAssignment(target);
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                Sí, usar también aquí
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
