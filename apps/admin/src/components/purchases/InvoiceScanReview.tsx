import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle,
  Eye,
  Info,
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
  rematchPosPurchaseInvoice,
  type AiInvoiceScanCandidate,
  type AiInvoiceScanDuplicateInvoice,
  type AiInvoiceScanLineCheck,
  type AiInvoiceScanMatchSource,
  type AiInvoiceScanMatchStatus,
  type AiInvoiceScanResponse,
  type AiInvoiceScanReviewAlert,
  type AiInvoiceScanSuspectLine,
  type PackagingAlert,
  type PackagingProposal,
  type PackagingSaveMode,
  type PosProductItem,
  type PosSupplier,
} from 'api-client';
import { formatManaguaDate, getManaguaTodayYMD } from '../../utils/dateManagua';
import { formatCurrency, formatQuantity } from '../../utils/formatters';
import toast from 'react-hot-toast';
import { BarcodeScanButton } from '../common/BarcodeScanButton';
import {
  barcodesMatchEquivalent,
  lookupProductByBarcodeViaApi,
} from '../../utils/barcodeMatching';
import type { SuggestedSaleForm } from '../../utils/presentationHelpers';
import {
  type EditablePackagingLevel,
  buildEditableLevelsFromProposal,
  buildEditableLevelsFromSuggestedPackaging,
  formatLineBaseUnitsBreakdown,
  formatSuggestedQuantityButtonLabel,
  getPendingSuggestedPackaging,
  resolveBaseUnitLabel,
  roundFactor,
  shouldAutoApplyPackagingProposal,
} from '../../utils/packagingLevels';
import {
  PurchasePackagingEditor,
  PurchaseUnitButton,
} from './PurchasePackagingEditor';
import {
  buildLiveSuspectLines,
  checkInvoiceLineLive,
} from '../../utils/invoiceLineCheck';
import {
  computePurchaseFinancialSummary,
  round2,
  round4,
} from '../../utils/purchaseFinancials';

const BLOCKING_REVIEW_ALERT_CODES = new Set([
  'MEASURE_MISMATCH',
  'OTHER_SUPPLIER_PRODUCT',
]);

export type ScanCostMode = 'WITHOUT_TAX' | 'WITH_TAX';
export type ScanTaxOriginChoice = 'INCLUDED' | 'EXCLUDED' | 'NO_TAX';

export interface ScanReviewLine {
  lineKey: string;
  lineNumber: number;
  supplierCode: string | null;
  barcode: string | null;
  description: string;
  unit: string | null;
  quantityInput: string;
  quantity: number;
  printedUnitCost: number;
  apiUnitCostWithoutTax: number | null;
  apiUnitCostWithTax: number | null;
  unitCostWithoutTax: number;
  unitCostWithTax: number | null;
  unitCostInput: string;
  unitCost: number;
  costEditedManually?: boolean;
  // 452c: descuentos, IVA por línea y sugeridos acotados al proveedor
  grossUnitCost?: number | null;
  lineDiscountPct?: number | null;
  lineDiscountAmount?: number | null;
  unitCostAlreadyNet?: boolean;
  taxExempt?: boolean;
  netUnitCostWithoutTax?: number | null;
  netUnitCostWithTax?: number | null;
  printedLineTotal: number | null;
  initialLineCheck: AiInvoiceScanLineCheck | null;
  lastBaseUnitCost: number | null;
  lineEditedForCheck?: boolean;
  lotNumber: string;
  expiryDate: string;
  confidence: string;
  matchStatus: AiInvoiceScanMatchStatus;
  matchSource: AiInvoiceScanMatchSource;
  productId: string | null;
  productName: string | null;
  productUnit: string;
  tracksBatches: boolean;
  manuallySelectedByUser?: boolean;
  presentationId: string | null;
  presentationName: string | null;
  conversionFactor: number;
  packagingLevels: EditablePackagingLevel[];
  packagingSaveMode: PackagingSaveMode;
  packagingProposal: PackagingProposal | null;
  packagingAlert: PackagingAlert | null;
  packagingTouchedByUser?: boolean;
  packagingSuggestionDismissed?: boolean;
  baseUnitLabel: string | null;
  candidates: AiInvoiceScanCandidate[];
  noSupplierCandidates?: AiInvoiceScanCandidate[];
  otherSupplierCandidates?: AiInvoiceScanCandidate[];
  noSupplierCount?: number;
  otherSupplierCount?: number;
  reviewAlerts?: AiInvoiceScanReviewAlert[];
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
  costMode: ScanCostMode | null;
  taxOriginChoice: ScanTaxOriginChoice | null;
  // 452c: montos financieros de cabecera editables (los impresos nunca cambian solos)
  headerSubtotal: number | null;
  headerDiscountAmount: number;
  headerDiscountPct: number | null;
  headerTaxAmount: number;
  headerPrintedTotal: number | null;
  headerEditedManually?: boolean;
  linesRemovedOrEdited?: boolean;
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

const roundCost4Internal = (val: number): number => {
  if (!Number.isFinite(val) || val < 0) return 0;
  return Math.round(val * 10000) / 10000;
};

const formatCostDisplay = (val: number): string => {
  if (!Number.isFinite(val) || val < 0) return '0';
  return String(Math.round(val * 100) / 100);
};

export function resolveScanTaxRate(scan: AiInvoiceScanResponse): number {
  const rawRate = scan.taxDetection?.taxRate ?? scan.header?.taxRate ?? null;
  if (
    rawRate !== null &&
    rawRate !== undefined &&
    Number.isFinite(Number(rawRate)) &&
    Number(rawRate) > 0
  ) {
    const n = Number(rawRate);
    return n > 1 ? n / 100 : n;
  }
  const tax = Number(scan.taxDetection?.tax ?? scan.header?.tax ?? 0);
  const subtotal = Number(scan.taxDetection?.subtotal ?? scan.header?.subtotal ?? 0);
  if (Number.isFinite(tax) && tax > 0 && Number.isFinite(subtotal) && subtotal > 0) {
    return tax / subtotal;
  }
  return 0;
}

export function normalizeTaxRateDecimal(raw?: number | null): number {
  if (raw === null || raw === undefined) return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 1 ? n / 100 : n;
}

/**
 * 402b: Detecta cuando la factura está comprobada sin IVA (impuesto 0 y sin tasa > 0).
 */
export function isConfirmedNoTaxInvoice(scan: AiInvoiceScanResponse): boolean {
  const td = scan.taxDetection ?? null;
  const header = scan.header;
  if (td?.linePrices === 'INCLUDED' || header?.linesIncludeTax) return false;
  const scanRate = resolveScanTaxRate(scan);
  if (scanRate > 0) return false;

  const rawTax =
    td?.tax !== undefined && td?.tax !== null
      ? Number(td.tax)
      : header?.tax != null
        ? Number(header.tax)
        : null;
  const rawSub =
    td?.subtotal != null
      ? Number(td.subtotal)
      : header?.subtotal != null
        ? Number(header.subtotal)
        : null;
  const rawTot =
    td?.total != null
      ? Number(td.total)
      : header?.total != null
        ? Number(header.total)
        : null;

  if (rawTax !== null && Number.isFinite(rawTax) && rawTax > 0) return false;
  if (
    rawSub !== null &&
    rawTot !== null &&
    Number.isFinite(rawSub) &&
    Number.isFinite(rawTot) &&
    rawTot > rawSub + Math.max(0.05, Math.abs(rawTot) * 0.001)
  ) {
    return false;
  }

  // Impuesto explícitamente 0 o EXCLUDED con tasa 0 y sin diferencia entre subtotal y total
  if (rawTax === 0) return true;
  if (td?.linePrices === 'EXCLUDED' && (rawTax === null || rawTax === 0)) return true;
  return false;
}

/**
 * 402b: Resuelve la tasa de IVA efectiva para cálculos.
 * Si la factura no trae tasa y el usuario indica que sí lleva IVA, usa la del negocio o 15 %.
 */
export function resolveEffectiveScanTaxRate(
  scan: AiInvoiceScanResponse,
  businessTaxRate?: number | null,
  allowBusinessFallback = false,
): number {
  const fromScan = resolveScanTaxRate(scan);
  if (fromScan > 0) return fromScan;
  if (!allowBusinessFallback) return 0;
  const fromBusiness = normalizeTaxRateDecimal(businessTaxRate);
  return fromBusiness > 0 ? fromBusiness : 0.15;
}

/**
 * 402b: Calcula los costos con IVA y sin IVA a partir del costo impreso y el origen elegido.
 * Nunca aplica IVA dos veces.
 */
export function computeScanLineCostsForOrigin(params: {
  printedUnitCost: number;
  apiUnitCostWithoutTax?: number | null;
  apiUnitCostWithTax?: number | null;
  apiLinePrices?: string | null;
  origin: ScanTaxOriginChoice;
  taxRate: number;
}): { unitCostWithoutTax: number; unitCostWithTax: number } {
  const printed = roundCost4Internal(params.printedUnitCost);
  const rate = Number.isFinite(params.taxRate) && params.taxRate > 0 ? params.taxRate : 0;

  if (params.origin === 'NO_TAX' || rate <= 0) {
    return { unitCostWithoutTax: printed, unitCostWithTax: printed };
  }

  if (params.origin === 'INCLUDED') {
    const withTax = printed;
    const withoutTax =
      params.apiLinePrices === 'INCLUDED' &&
      params.apiUnitCostWithoutTax !== null &&
      params.apiUnitCostWithoutTax !== undefined &&
      Number.isFinite(Number(params.apiUnitCostWithoutTax)) &&
      Number(params.apiUnitCostWithoutTax) > 0
        ? roundCost4Internal(Number(params.apiUnitCostWithoutTax))
        : roundCost4Internal(printed / (1 + rate));
    return { unitCostWithoutTax: withoutTax, unitCostWithTax: withTax };
  }

  // EXCLUDED: el IVA se suma al final
  const withoutTax =
    params.apiLinePrices === 'EXCLUDED' &&
    params.apiUnitCostWithoutTax !== null &&
    params.apiUnitCostWithoutTax !== undefined &&
    Number.isFinite(Number(params.apiUnitCostWithoutTax)) &&
    Number(params.apiUnitCostWithoutTax) > 0
      ? roundCost4Internal(Number(params.apiUnitCostWithoutTax))
      : printed;
  const withTax =
    params.apiLinePrices === 'EXCLUDED' &&
    params.apiUnitCostWithTax !== null &&
    params.apiUnitCostWithTax !== undefined &&
    Number.isFinite(Number(params.apiUnitCostWithTax)) &&
    Number(params.apiUnitCostWithTax) > 0
      ? roundCost4Internal(Number(params.apiUnitCostWithTax))
      : roundCost4Internal(withoutTax * (1 + rate));
  return { unitCostWithoutTax: withoutTax, unitCostWithTax: withTax };
}

export function isScanTaxDecisionPending(draft: ScanReviewDraft): boolean {
  const scan = draft.response;
  if (isConfirmedNoTaxInvoice(scan)) return false;
  const lp =
    scan.taxDetection?.linePrices ?? (scan.header?.linesIncludeTax ? 'INCLUDED' : null);
  const detectedOrigin: 'INCLUDED' | 'EXCLUDED' | null =
    lp === 'INCLUDED' || lp === 'EXCLUDED' ? lp : null;
  const effectiveOrigin = detectedOrigin ?? draft.taxOriginChoice;
  if (!effectiveOrigin) return true;
  if (
    (effectiveOrigin === 'INCLUDED' || effectiveOrigin === 'EXCLUDED') &&
    !draft.costMode
  ) {
    return true;
  }
  return false;
}

export function buildScanReviewDraft(
  scan: AiInvoiceScanResponse,
  products: PosProductItem[],
  fallbackSupplierId?: string,
): ScanReviewDraft {
  const productsById = new Map<string, PosProductItem>();
  for (const p of products) productsById.set(p.id, p);

  const taxLinePrices =
    scan.taxDetection?.linePrices ?? (scan.header?.linesIncludeTax ? 'INCLUDED' : 'UNKNOWN');
  const taxRate = resolveScanTaxRate(scan);
  const confirmedNoTax = isConfirmedNoTaxInvoice(scan);
  const initialOrigin: ScanTaxOriginChoice = confirmedNoTax
    ? 'NO_TAX'
    : taxLinePrices === 'INCLUDED'
      ? 'INCLUDED'
      : taxLinePrices === 'EXCLUDED'
        ? 'EXCLUDED'
        : 'NO_TAX';

  const lines: ScanReviewLine[] = (scan.lines || []).map((ln, idx) => {
    const matchedProd = ln.productId ? productsById.get(ln.productId) : undefined;
    const qty = Number(ln.quantity);
    const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 1;
    const readCostRaw = Number(ln.unitCost ?? ln.rawUnitCost ?? 0);
    const readCost = roundCost4Internal(
      Number.isFinite(readCostRaw) && readCostRaw >= 0 ? readCostRaw : 0,
    );

    const apiCostNoTax =
      ln.unitCostWithoutTax !== null &&
      ln.unitCostWithoutTax !== undefined &&
      Number.isFinite(Number(ln.unitCostWithoutTax)) &&
      Number(ln.unitCostWithoutTax) >= 0
        ? roundCost4Internal(Number(ln.unitCostWithoutTax))
        : null;
    const apiCostWithTax =
      ln.unitCostWithTax !== null &&
      ln.unitCostWithTax !== undefined &&
      Number.isFinite(Number(ln.unitCostWithTax)) &&
      Number(ln.unitCostWithTax) >= 0
        ? roundCost4Internal(Number(ln.unitCostWithTax))
        : null;

    const computedCosts = computeScanLineCostsForOrigin({
      printedUnitCost: readCost,
      apiUnitCostWithoutTax: apiCostNoTax,
      apiUnitCostWithTax: apiCostWithTax,
      apiLinePrices: scan.taxDetection?.linePrices ?? null,
      origin: initialOrigin,
      taxRate,
    });
    const safeCostNoTax = computedCosts.unitCostWithoutTax;
    const safeCostWithTax: number | null =
      initialOrigin === 'NO_TAX' ? apiCostWithTax : computedCosts.unitCostWithTax;

    // 401c: Solo se aplica automáticamente un empaque ya confirmado (código proveedor,
    // historial proveedor+producto, presentación guardada del producto, o autoApply: true en 401a).
    // Cualquier inferencia de texto o IA queda como sugerencia y la línea arranca en factor 1.
    const proposal = ln.packagingProposal ?? null;
    const autoApplyProposal = shouldAutoApplyPackagingProposal(proposal);
    const proposalLevels = autoApplyProposal ? buildEditableLevelsFromProposal(proposal) : [];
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
      autoApplyProposal && proposal && Number(proposal.conversionFactor) > 1
        ? roundFactor(Number(proposal.conversionFactor))
        : hasRealRootPresentation
          ? rootFactor
          : 1;
    const effectivePresId =
      ln.presentationId ?? (autoApplyProposal ? (proposal?.presentationId ?? null) : null);
    const effectivePresName =
      effectiveFactor > 1
        ? ln.presentationName ||
          (autoApplyProposal ? proposal?.packagingName : null) ||
          initialLevels[0]?.name ||
          null
        : null;

    return {
      lineKey: `scan-${scan.scanId}-${ln.lineNumber ?? idx}-${idx}`,
      lineNumber: ln.lineNumber ?? idx + 1,
      supplierCode: ln.supplierCode || null,
      barcode: ln.barcode || null,
      description: ln.description || `Línea ${idx + 1}`,
      unit: ln.unit || null,
      quantityInput: String(safeQty),
      quantity: safeQty,
      printedUnitCost: readCost,
      apiUnitCostWithoutTax: apiCostNoTax,
      apiUnitCostWithTax: apiCostWithTax,
      unitCostWithoutTax: safeCostNoTax,
      unitCostWithTax: safeCostWithTax,
      // 402b: Antes de elegir Con IVA / Sin IVA, las líneas muestran el costo impreso de la factura
      unitCostInput: formatCostDisplay(readCost),
      unitCost: readCost,
      costEditedManually: false,
      grossUnitCost:
        ln.grossUnitCost != null && Number.isFinite(Number(ln.grossUnitCost))
          ? roundCost4Internal(Number(ln.grossUnitCost))
          : null,
      lineDiscountPct:
        ln.discountPct != null && Number.isFinite(Number(ln.discountPct)) && Number(ln.discountPct) > 0
          ? Number(ln.discountPct)
          : null,
      lineDiscountAmount:
        ln.lineDiscountAmount != null &&
        Number.isFinite(Number(ln.lineDiscountAmount)) &&
        Number(ln.lineDiscountAmount) > 0
          ? round2(Number(ln.lineDiscountAmount))
          : null,
      unitCostAlreadyNet: Boolean(ln.unitCostAlreadyNet),
      taxExempt: Boolean(ln.taxExempt),
      netUnitCostWithoutTax:
        ln.netUnitCostWithoutTax != null && Number.isFinite(Number(ln.netUnitCostWithoutTax))
          ? roundCost4Internal(Number(ln.netUnitCostWithoutTax))
          : null,
      netUnitCostWithTax:
        ln.netUnitCostWithTax != null && Number.isFinite(Number(ln.netUnitCostWithTax))
          ? roundCost4Internal(Number(ln.netUnitCostWithTax))
          : null,
      printedLineTotal:
        ln.lineTotal !== null && ln.lineTotal !== undefined && Number.isFinite(Number(ln.lineTotal))
          ? Number(ln.lineTotal)
          : null,
      initialLineCheck: ln.lineCheck ?? null,
      lastBaseUnitCost:
        ln.lineCheck?.lastBaseUnitCost !== null &&
        ln.lineCheck?.lastBaseUnitCost !== undefined &&
        Number.isFinite(Number(ln.lineCheck.lastBaseUnitCost)) &&
        Number(ln.lineCheck.lastBaseUnitCost) > 0
          ? Number(ln.lineCheck.lastBaseUnitCost)
          : matchedProd?.cost != null && Number(matchedProd.cost) > 0
            ? Number(matchedProd.cost)
            : null,
      lineEditedForCheck: false,
      lotNumber: (ln.lotNumber || '').trim(),
      expiryDate: toYmd(ln.expiryDate),
      confidence: String(ln.confidence || 'high').toLowerCase(),
      matchStatus: ln.matchStatus || (ln.productId ? 'MATCHED' : 'UNMATCHED'),
      matchSource: ln.matchSource || null,
      productId: ln.productId || null,
      productName: ln.productName || matchedProd?.name || null,
      productUnit: matchedProd?.unit || 'UND',
      tracksBatches: Boolean(matchedProd?.tracksBatches),
      manuallySelectedByUser: false,
      presentationId: effectivePresId,
      presentationName: effectivePresName,
      conversionFactor: effectiveFactor,
      packagingLevels: initialLevels,
      packagingSaveMode: 'PURCHASE_ONLY',
      packagingProposal: proposal,
      packagingAlert: ln.packagingAlert ?? null,
      packagingTouchedByUser: false,
      packagingSuggestionDismissed: false,
      baseUnitLabel: proposal?.baseUnitLabel ?? null,
      candidates: Array.isArray(ln.candidates) ? ln.candidates : [],
      noSupplierCandidates: Array.isArray(ln.noSupplierCandidates)
        ? ln.noSupplierCandidates
        : [],
      otherSupplierCandidates: Array.isArray(ln.otherSupplierCandidates)
        ? ln.otherSupplierCandidates
        : Array.isArray(ln.otherSuppliersCandidates)
          ? ln.otherSuppliersCandidates
          : [],
      noSupplierCount:
        typeof ln.noSupplierCount === 'number'
          ? ln.noSupplierCount
          : Array.isArray(ln.noSupplierCandidates)
            ? ln.noSupplierCandidates.length
            : 0,
      otherSupplierCount:
        typeof ln.otherSupplierCount === 'number'
          ? ln.otherSupplierCount
          : typeof ln.otherSuppliersCount === 'number'
            ? ln.otherSuppliersCount
            : Array.isArray(ln.otherSupplierCandidates)
              ? ln.otherSupplierCandidates.length
              : Array.isArray(ln.otherSuppliersCandidates)
                ? ln.otherSuppliersCandidates.length
                : 0,
      reviewAlerts: Array.isArray(ln.reviewAlerts) ? ln.reviewAlerts : [],
      sharedCandidateWith: Array.isArray(ln.sharedCandidateWith)
        ? ln.sharedCandidateWith.filter((n) => typeof n === 'number' && Number.isFinite(n))
        : [],
    };
  });

  const parsedDate = toYmd(scan.header?.invoiceDate) || getManaguaTodayYMD();
  const rawHeaderSubtotal =
    scan.header?.subtotal != null && Number.isFinite(Number(scan.header.subtotal))
      ? round2(Number(scan.header.subtotal))
      : null;
  const rawHeaderDiscAmt =
    scan.header?.discountAmount != null && Number.isFinite(Number(scan.header.discountAmount))
      ? round2(Math.max(0, Number(scan.header.discountAmount)))
      : 0;
  const rawHeaderDiscPct =
    scan.header?.discountPct != null &&
    Number.isFinite(Number(scan.header.discountPct)) &&
    Number(scan.header.discountPct) > 0
      ? Number(scan.header.discountPct)
      : null;
  const rawHeaderTax =
    scan.header?.tax != null && Number.isFinite(Number(scan.header.tax))
      ? round2(Math.max(0, Number(scan.header.tax)))
      : 0;
  const rawHeaderTotal =
    scan.header?.total != null && Number.isFinite(Number(scan.header.total))
      ? round2(Math.max(0, Number(scan.header.total)))
      : null;

  return {
    scanId: scan.scanId,
    response: scan,
    supplierId: scan.matchedSupplier?.id || fallbackSupplierId || '',
    invoiceNumber: (scan.header?.invoiceNumber || '').trim(),
    purchaseDate: parsedDate,
    notes: '',
    costMode: null,
    taxOriginChoice: null,
    headerSubtotal: rawHeaderSubtotal,
    headerDiscountAmount: rawHeaderDiscAmt,
    headerDiscountPct: rawHeaderDiscPct,
    headerTaxAmount: rawHeaderTax,
    headerPrintedTotal: rawHeaderTotal,
    headerEditedManually: false,
    linesRemovedOrEdited: false,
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
  businessTaxRate?: number | null;
  isSubmitting: boolean;
  errorMsg: string | null;
  onClearError: () => void;
  onBack: () => void;
  onSubmit: (opts?: { forceDuplicate?: boolean }) => void;
  onOpenCreateSupplier: (initial: { name: string; taxId: string }) => void;
  onOpenCreateProductForLine: (line: ScanReviewLine, finalBaseUnitCost?: number) => void;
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
  businessTaxRate = null,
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
  const [costModeConfirm, setCostModeConfirm] = useState<
    | {
        kind: 'COST_MODE';
        nextMode: ScanCostMode;
        editedCount: number;
      }
    | {
        kind: 'TAX_ORIGIN';
        nextOrigin: ScanTaxOriginChoice;
        editedCount: number;
      }
    | null
  >(null);
  const [flaggedLinesConfirm, setFlaggedLinesConfirm] = useState<{
    count: number;
    hasMismatch: boolean;
  } | null>(null);
  // 452c: estado de rematch por proveedor, expansión de candidatos fuera de proveedor, edición de totales y revisiones previas
  const [isRematching, setIsRematching] = useState(false);
  const [rematchError, setRematchError] = useState<string | null>(null);
  const lastRematchedSupplierRef = useRef<string>(draft.supplierId);
  const rematchAbortRef = useRef<AbortController | null>(null);
  const [expandedOtherCandidatesByLine, setExpandedOtherCandidatesByLine] = useState<
    Record<string, boolean>
  >({});
  const [showHeaderTotalsEditor, setShowHeaderTotalsEditor] = useState(false);
  const [useCalcTotalConfirm, setUseCalcTotalConfirm] = useState<{
    printedTotal: number;
    calculatedTotal: number;
    calculatedSubtotal: number;
    calculatedTax: number;
  } | null>(null);
  const [reviewAlertsModalOpen, setReviewAlertsModalOpen] = useState(false);
  const [approvedAlertLines, setApprovedAlertLines] = useState<Record<string, boolean>>({});
  const [shortConfirmModalOpen, setShortConfirmModalOpen] = useState(false);
  const [duplicateInvoiceConfirmOpen, setDuplicateInvoiceConfirmOpen] = useState(false);
  const [highlightedLineNumber, setHighlightedLineNumber] = useState<number | null>(null);
  const [taxPromptMessage, setTaxPromptMessage] = useState<string | null>(null);
  const [highlightTaxQuestion, setHighlightTaxQuestion] = useState(false);
  const taxQuestionRef = useRef<HTMLDivElement | null>(null);
  const highlightTaxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTaxTimerRef.current) clearTimeout(highlightTaxTimerRef.current);
      if (rematchAbortRef.current) rematchAbortRef.current.abort();
    };
  }, []);

  // Bloquear atajos de teclado (Esc, F12) por detrás mientras esté abierto algún diálogo de confirmación
  useEffect(() => {
    if (
      !duplicateProductConfirm &&
      !costModeConfirm &&
      !flaggedLinesConfirm &&
      !useCalcTotalConfirm &&
      !reviewAlertsModalOpen &&
      !shortConfirmModalOpen &&
      !duplicateInvoiceConfirmOpen
    ) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (duplicateInvoiceConfirmOpen) setDuplicateInvoiceConfirmOpen(false);
        else if (shortConfirmModalOpen) setShortConfirmModalOpen(false);
        else if (reviewAlertsModalOpen) setReviewAlertsModalOpen(false);
        else if (useCalcTotalConfirm) setUseCalcTotalConfirm(null);
        else if (flaggedLinesConfirm) setFlaggedLinesConfirm(null);
        else if (costModeConfirm) setCostModeConfirm(null);
        else if (duplicateProductConfirm) setDuplicateProductConfirm(null);
      } else if (e.key === 'F12') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    duplicateProductConfirm,
    costModeConfirm,
    flaggedLinesConfirm,
    useCalcTotalConfirm,
    reviewAlertsModalOpen,
    shortConfirmModalOpen,
    duplicateInvoiceConfirmOpen,
  ]);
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
  const taxDetection = response.taxDetection ?? null;
  const taxLinePrices =
    taxDetection?.linePrices ?? (header?.linesIncludeTax ? 'INCLUDED' : null);

  // 402b: Estado de preguntas de IVA (paridad exacta con desktop 402a)
  const confirmedNoTax = useMemo(() => isConfirmedNoTaxInvoice(response), [response]);
  const detectedTaxOrigin: 'INCLUDED' | 'EXCLUDED' | null = confirmedNoTax
    ? null
    : taxLinePrices === 'INCLUDED' || taxLinePrices === 'EXCLUDED'
      ? taxLinePrices
      : null;
  const effectiveTaxOrigin: ScanTaxOriginChoice | null = confirmedNoTax
    ? 'NO_TAX'
    : (detectedTaxOrigin ?? draft.taxOriginChoice);
  const needsOriginQuestion = !confirmedNoTax && detectedTaxOrigin === null;
  const needsCostQuestion =
    effectiveTaxOrigin === 'INCLUDED' || effectiveTaxOrigin === 'EXCLUDED';
  const isTaxDecisionPending =
    (needsOriginQuestion && !draft.taxOriginChoice) || (needsCostQuestion && !draft.costMode);

  const scanOwnTaxRate = useMemo(() => resolveScanTaxRate(response), [response]);
  const effectiveTaxRate = useMemo(
    () =>
      resolveEffectiveScanTaxRate(
        response,
        businessTaxRate,
        effectiveTaxOrigin === 'INCLUDED' || effectiveTaxOrigin === 'EXCLUDED',
      ),
    [response, businessTaxRate, effectiveTaxOrigin],
  );
  const taxRatePctLabel = `${Math.round((effectiveTaxRate > 0 ? effectiveTaxRate : 0.15) * 100)} %`;

  const exampleLine = useMemo(
    () => draft.lines.find((l) => l.printedUnitCost > 0) ?? draft.lines[0] ?? null,
    [draft.lines],
  );
  const exampleCosts = useMemo(() => {
    if (!exampleLine || !needsCostQuestion || !effectiveTaxOrigin) return null;
    return computeScanLineCostsForOrigin({
      printedUnitCost: exampleLine.printedUnitCost,
      apiUnitCostWithoutTax: exampleLine.apiUnitCostWithoutTax,
      apiUnitCostWithTax: exampleLine.apiUnitCostWithTax,
      apiLinePrices: taxDetection?.linePrices ?? null,
      origin: effectiveTaxOrigin,
      taxRate: effectiveTaxRate,
    });
  }, [
    exampleLine,
    needsCostQuestion,
    effectiveTaxOrigin,
    taxDetection?.linePrices,
    effectiveTaxRate,
  ]);

  const promptTaxDecision = () => {
    const needsOriginNow = needsOriginQuestion && !draft.taxOriginChoice;
    const msg = needsOriginNow
      ? 'Elegí primero si los precios de la factura ya incluyen IVA.'
      : 'Elegí primero con qué costo guardamos los productos.';
    setTaxPromptMessage(msg);
    setHighlightTaxQuestion(true);
    if (highlightTaxTimerRef.current) clearTimeout(highlightTaxTimerRef.current);
    highlightTaxTimerRef.current = setTimeout(() => {
      setHighlightTaxQuestion(false);
      highlightTaxTimerRef.current = null;
    }, 2200);
    if (taxQuestionRef.current && typeof taxQuestionRef.current.scrollIntoView === 'function') {
      taxQuestionRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    window.setTimeout(() => {
      const targetSelector = needsOriginNow
        ? '[data-testid="scan-tax-origin-included"]'
        : '[data-testid="scan-cost-with-tax-btn"]';
      const btn =
        (taxQuestionRef.current?.querySelector(targetSelector) as HTMLButtonElement | null) ||
        (taxQuestionRef.current?.querySelector('button') as HTMLButtonElement | null);
      if (btn) btn.focus();
    }, 120);
  };

  const warnings = Array.isArray(response.warnings) ? response.warnings : [];

  const displayCurrency = businessCurrency || 'NIO';
  const currencySymbol = displayCurrency.toUpperCase() === 'USD' ? 'US$' : 'C$';
  const invoiceCurrency = header?.currency || displayCurrency;

  // 392c: Compatibilidad con API viejo: solo activar marcas/culpables si el API trajo lineCheck o suspectLines/suspectHint
  const hasApiLineCheckSupport = useMemo(
    () =>
      Boolean(
        taxDetection?.suspectLines ||
          taxDetection?.suspectHint ||
          (response.lines || []).some((l) => l.lineCheck != null),
      ),
    [response.lines, taxDetection?.suspectHint, taxDetection?.suspectLines],
  );

  // 392c + 402b: Revisión por línea en vivo (copia exacta de la regla del API 392a)
  const effectiveLineCheckByKey = useMemo(() => {
    const map = new Map<string, AiInvoiceScanLineCheck | null>();
    for (const ln of draft.lines) {
      if (!hasApiLineCheckSupport) {
        map.set(ln.lineKey, null);
        continue;
      }
      if (!ln.lineEditedForCheck && ln.initialLineCheck) {
        map.set(ln.lineKey, ln.initialLineCheck);
        continue;
      }
      const costInReadTaxMode =
        taxLinePrices === 'INCLUDED' &&
        draft.costMode === 'WITHOUT_TAX' &&
        effectiveTaxRate > 0
          ? ln.unitCost * (1 + effectiveTaxRate)
          : taxLinePrices === 'EXCLUDED' &&
              draft.costMode === 'WITH_TAX' &&
              effectiveTaxRate > 0
            ? ln.unitCost / (1 + effectiveTaxRate)
            : ln.unitCost;
      const costWithoutTax =
        draft.costMode === 'WITH_TAX' && effectiveTaxRate > 0
          ? ln.unitCost / (1 + effectiveTaxRate)
          : draft.costMode === null &&
              effectiveTaxOrigin === 'INCLUDED' &&
              effectiveTaxRate > 0
            ? ln.unitCost / (1 + effectiveTaxRate)
            : ln.unitCost;
      map.set(
        ln.lineKey,
        checkInvoiceLineLive({
          quantity: ln.quantity,
          costInReadTaxMode,
          costWithoutTax,
          printedLineTotal: ln.printedLineTotal,
          conversionFactor: ln.conversionFactor,
          lastBaseUnitCost: ln.lastBaseUnitCost,
          currencySymbol,
        }),
      );
    }
    return map;
  }, [
    currencySymbol,
    draft.costMode,
    draft.lines,
    effectiveTaxOrigin,
    effectiveTaxRate,
    hasApiLineCheckSupport,
    taxLinePrices,
  ]);

  const flaggedLines = useMemo(
    () =>
      draft.lines.filter((ln) => {
        const lc = effectiveLineCheckByKey.get(ln.lineKey);
        return lc?.status === 'LINE_TOTAL_MISMATCH' || lc?.status === 'COST_OUTLIER';
      }),
    [draft.lines, effectiveLineCheckByKey],
  );

  const anyLineEditedForCheck = useMemo(
    () => draft.lines.some((ln) => Boolean(ln.lineEditedForCheck)),
    [draft.lines],
  );

  const liveSuspects = useMemo(() => {
    if (!hasApiLineCheckSupport) {
      return {
        suspectLines: [] as AiInvoiceScanSuspectLine[],
        suspectHint: undefined as string | undefined,
      };
    }
    if (
      !anyLineEditedForCheck &&
      draft.lines.length === (response.lines || []).length &&
      taxDetection &&
      (Array.isArray(taxDetection.suspectLines) || taxDetection.suspectHint)
    ) {
      return {
        suspectLines: Array.isArray(taxDetection.suspectLines) ? taxDetection.suspectLines : [],
        suspectHint: taxDetection.suspectHint || undefined,
      };
    }
    return buildLiveSuspectLines(
      draft.lines.map((ln) => ({
        lineNumber: ln.lineNumber,
        description: ln.description,
        quantity: ln.quantity,
        conversionFactor: ln.conversionFactor,
        lineCheck: effectiveLineCheckByKey.get(ln.lineKey) ?? null,
      })),
    );
  }, [
    anyLineEditedForCheck,
    draft.lines,
    effectiveLineCheckByKey,
    hasApiLineCheckSupport,
    response.lines,
    taxDetection,
  ]);

  const unresolvedCount = useMemo(
    () => draft.lines.filter((ln) => ln.matchStatus !== 'MATCHED' || !ln.productId).length,
    [draft.lines],
  );

  const productsById = useMemo(() => {
    const map = new Map<string, PosProductItem>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === draft.supplierId) || null,
    [suppliers, draft.supplierId],
  );
  const selectedSupplierName = selectedSupplier?.name || '';

  // 452c: Al elegir o cambiar de proveedor, recalcular sugeridos, códigos aprendidos y reviewAlerts vía rematch-invoice sin volver a llamar a la IA
  const runRematchForSupplier = async (
    nextSupplierId: string,
    linesSnapshot: ScanReviewLine[],
    opts?: { silent?: boolean },
  ) => {
    if (linesSnapshot.length === 0) return;
    if (rematchAbortRef.current) {
      rematchAbortRef.current.abort();
    }
    const controller = new AbortController();
    rematchAbortRef.current = controller;
    if (!opts?.silent) {
      setIsRematching(true);
      setRematchError(null);
    }
    try {
      const rateDec = effectiveTaxRate > 0 ? round4(effectiveTaxRate) : null;
      const costIncludesTaxFlag =
        draft.costMode === 'WITH_TAX'
          ? true
          : draft.costMode === 'WITHOUT_TAX'
            ? false
            : null;
      const res = await rematchPosPurchaseInvoice(
        {
          supplierId: nextSupplierId || null,
          supplierScoped: true,
          invoiceNumber: draft.invoiceNumber.trim() || null,
          costIncludesTax: costIncludesTaxFlag,
          taxRate: rateDec,
          lines: linesSnapshot.map((ln) => ({
            lineNumber: ln.lineNumber,
            supplierCode: ln.supplierCode,
            barcode: ln.barcode,
            description: ln.description,
            quantity: ln.quantity > 0 ? ln.quantity : 1,
            unit: ln.unit,
            rawUnitCost: ln.printedUnitCost,
            discountPct: ln.lineDiscountPct ?? null,
            unitCost: ln.unitCost,
            unitCostWithoutTax: ln.unitCostWithoutTax,
            unitCostWithTax: ln.unitCostWithTax,
            lineTotal: ln.printedLineTotal,
            taxExempt: Boolean(ln.taxExempt),
            lotNumber: ln.lotNumber || null,
            expiryDate: ln.expiryDate || null,
            selectedProductId:
              ln.manuallySelectedByUser && ln.productId ? ln.productId : null,
            selectedConversionFactor:
              ln.manuallySelectedByUser && ln.productId ? ln.conversionFactor : null,
          })),
        },
        { signal: controller.signal },
      );

      if (controller.signal.aborted) return;

      if (res.duplicateInvoiceWarning !== undefined) {
        setLiveDuplicateInvoice(res.duplicateInvoiceWarning);
      }

      const returnedByLineNum = new Map<number, (typeof res.lines)[number]>();
      for (const rl of res.lines || []) {
        returnedByLineNum.set(rl.lineNumber, rl);
      }

      onChangeDraft((prev) => ({
        ...prev,
        lines: prev.lines.map((ln) => {
          const updated = returnedByLineNum.get(ln.lineNumber);
          if (!updated) return ln;
          const nextNoSup = Array.isArray(updated.noSupplierCandidates)
            ? updated.noSupplierCandidates
            : [];
          const nextOtherSup = Array.isArray(updated.otherSupplierCandidates)
            ? updated.otherSupplierCandidates
            : Array.isArray(updated.otherSuppliersCandidates)
              ? updated.otherSuppliersCandidates
              : [];
          const nextNoSupCount =
            typeof updated.noSupplierCount === 'number'
              ? updated.noSupplierCount
              : nextNoSup.length;
          const nextOtherSupCount =
            typeof updated.otherSupplierCount === 'number'
              ? updated.otherSupplierCount
              : typeof updated.otherSuppliersCount === 'number'
                ? updated.otherSuppliersCount
                : nextOtherSup.length;
          const nextAlerts = Array.isArray(updated.reviewAlerts)
            ? updated.reviewAlerts
            : [];

          // Conservar selección manual del usuario y marcarla para revisión si es de otro proveedor
          if (ln.manuallySelectedByUser && ln.productId) {
            return {
              ...ln,
              candidates: Array.isArray(updated.candidates) ? updated.candidates : [],
              noSupplierCandidates: nextNoSup,
              otherSupplierCandidates: nextOtherSup,
              noSupplierCount: nextNoSupCount,
              otherSupplierCount: nextOtherSupCount,
              reviewAlerts: nextAlerts,
            };
          }

          const matchedProd = updated.productId
            ? productsById.get(updated.productId)
            : undefined;
          const prop = updated.packagingProposal ?? ln.packagingProposal;
          const autoApply =
            !ln.packagingTouchedByUser && shouldAutoApplyPackagingProposal(prop);
          const nextLevels = autoApply
            ? buildEditableLevelsFromProposal(prop)
            : ln.packagingTouchedByUser
              ? ln.packagingLevels
              : [];
          const nextFactor = autoApply && prop && Number(prop.conversionFactor) > 1
            ? roundFactor(Number(prop.conversionFactor))
            : ln.packagingTouchedByUser
              ? ln.conversionFactor
              : 1;

          return {
            ...ln,
            matchStatus:
              updated.matchStatus || (updated.productId ? 'MATCHED' : 'UNMATCHED'),
            matchSource: updated.matchSource || null,
            productId: updated.productId || null,
            productName: updated.productName || matchedProd?.name || null,
            productUnit: matchedProd?.unit || ln.productUnit || 'UND',
            tracksBatches: matchedProd ? Boolean(matchedProd.tracksBatches) : false,
            candidates: Array.isArray(updated.candidates) ? updated.candidates : [],
            noSupplierCandidates: nextNoSup,
            otherSupplierCandidates: nextOtherSup,
            noSupplierCount: nextNoSupCount,
            otherSupplierCount: nextOtherSupCount,
            reviewAlerts: nextAlerts,
            sharedCandidateWith: Array.isArray(updated.sharedCandidateWith)
              ? updated.sharedCandidateWith
              : [],
            packagingProposal: prop,
            packagingAlert: updated.packagingAlert ?? null,
            packagingLevels: nextLevels,
            conversionFactor: nextFactor,
            presentationId: autoApply
              ? (updated.presentationId ?? prop?.presentationId ?? null)
              : ln.packagingTouchedByUser
                ? ln.presentationId
                : null,
            presentationName:
              nextFactor > 1
                ? updated.presentationName ||
                  (autoApply ? prop?.packagingName : null) ||
                  nextLevels[0]?.name ||
                  ln.presentationName
                : null,
            baseUnitLabel: prop?.baseUnitLabel ?? ln.baseUnitLabel,
          };
        }),
      }));
    } catch (err: any) {
      if (
        controller.signal.aborted ||
        err?.code === 'ERR_CANCELED' ||
        err?.name === 'CanceledError' ||
        err?.name === 'AbortError'
      ) {
        return;
      }
      if (!opts?.silent) {
        setRematchError(
          'No se pudieron actualizar las sugerencias para este proveedor. Podés buscar los productos manualmente.',
        );
      }
    } finally {
      if (!opts?.silent && rematchAbortRef.current === controller) {
        setIsRematching(false);
      }
    }
  };

  useEffect(() => {
    if (draft.supplierId === lastRematchedSupplierRef.current) return;
    lastRematchedSupplierRef.current = draft.supplierId;
    setExpandedOtherCandidatesByLine({});
    setApprovedAlertLines({});
    void runRematchForSupplier(draft.supplierId, draft.lines);
  }, [draft.supplierId]);

  const linesSum = useMemo(
    () =>
      draft.lines.reduce((acc, ln) => {
        const sub = ln.quantity * ln.unitCost;
        return acc + (Number.isFinite(sub) ? sub : 0);
      }, 0),
    [draft.lines],
  );

  // 452c: Desglose financiero completo (Total a pagar vs Costo que entra al inventario)
  const scanFinancials = useMemo(() => {
    const isWithTaxCost =
      draft.costMode === 'WITH_TAX' ||
      (draft.costMode === null && effectiveTaxOrigin === 'INCLUDED');
    const hasTax = Boolean(
      !confirmedNoTax &&
        effectiveTaxOrigin !== 'NO_TAX' &&
        (draft.headerTaxAmount > 0 || effectiveTaxRate > 0),
    );
    const rateDec = hasTax && effectiveTaxRate > 0 ? round4(effectiveTaxRate) : null;
    const discAmt = round2(Math.max(0, Number(draft.headerDiscountAmount || 0)));
    const linesWereEdited = Boolean(
      draft.linesRemovedOrEdited || anyLineEditedForCheck,
    );

    // Base sin IVA calculada a partir de las líneas actuales
    const liveLinesExTaxSum = round2(
      draft.lines.reduce((acc, ln) => {
        const lineBasis = round2((Number(ln.quantity) || 0) * (Number(ln.unitCost) || 0));
        if (!isWithTaxCost || !hasTax || ln.taxExempt || !rateDec) return acc + lineBasis;
        return acc + round2(lineBasis / (1 + rateDec));
      }, 0),
    );

    // Si el usuario no editó líneas ni montos, usar los montos impresos de la factura sin recalcular el IVA (HACER A.3).
    // Si cambió cantidad/costo o quitó una línea, recalcular líneas y comparar contra el total impreso sin mover el total impreso solo (HACER A.4).
    const usePrintedHeader = !linesWereEdited && !draft.headerEditedManually;
    const effectiveSubtotal =
      usePrintedHeader && draft.headerSubtotal != null
        ? draft.headerSubtotal
        : draft.headerEditedManually && draft.headerSubtotal != null
          ? draft.headerSubtotal
          : liveLinesExTaxSum;

    const effectiveNetSub = round2(Math.max(0, effectiveSubtotal - discAmt));
    const taxableLiveRatio = (() => {
      if (liveLinesExTaxSum <= 0) return 1;
      const taxableSum = draft.lines.reduce((acc, ln) => {
        if (ln.taxExempt) return acc;
        const lineBasis = round2((Number(ln.quantity) || 0) * (Number(ln.unitCost) || 0));
        if (!isWithTaxCost || !hasTax || !rateDec) return acc + lineBasis;
        return acc + round2(lineBasis / (1 + rateDec));
      }, 0);
      return Math.min(1, Math.max(0, taxableSum / liveLinesExTaxSum));
    })();

    const calculatedTaxWhenLinesEdited =
      hasTax && rateDec
        ? round2(effectiveNetSub * taxableLiveRatio * rateDec)
        : draft.headerTaxAmount;

    const effectiveTaxAmount = !hasTax
      ? 0
      : draft.headerEditedManually || !linesWereEdited
        ? draft.headerTaxAmount
        : calculatedTaxWhenLinesEdited;

    const summary = computePurchaseFinancialSummary({
      lines: draft.lines.map((ln) => ({
        quantity: ln.quantity,
        unitCost: ln.unitCost,
        conversionFactor: ln.conversionFactor,
        taxExempt: Boolean(ln.taxExempt),
      })),
      subtotal: effectiveSubtotal,
      discountAmount: discAmt,
      discountPct: draft.headerDiscountPct,
      taxAmount: effectiveTaxAmount,
      taxRate: rateDec,
      invoiceTotal: draft.headerPrintedTotal,
      costIncludesTax: isWithTaxCost,
      applyGeneralDiscountToItems: true,
    });

    const hasFinancialBreakdown = Boolean(
      summary.taxAmount > 0 ||
        summary.discountAmount > 0 ||
        (hasTax && !confirmedNoTax && effectiveTaxOrigin !== 'NO_TAX'),
    );

    return {
      ...summary,
      costIncludesTax: isWithTaxCost,
      hasFinancialBreakdown,
      linesWereEdited,
      printedTotal: draft.headerPrintedTotal,
    };
  }, [
    draft.lines,
    draft.costMode,
    draft.headerSubtotal,
    draft.headerDiscountAmount,
    draft.headerDiscountPct,
    draft.headerTaxAmount,
    draft.headerPrintedTotal,
    draft.headerEditedManually,
    draft.linesRemovedOrEdited,
    effectiveTaxOrigin,
    effectiveTaxRate,
    confirmedNoTax,
    anyLineEditedForCheck,
  ]);

  const effectiveReviewAlertsByLineKey = useMemo(() => {
    const map = new Map<string, AiInvoiceScanReviewAlert[]>();
    for (const ln of draft.lines) {
      const list: AiInvoiceScanReviewAlert[] = Array.isArray(ln.reviewAlerts)
        ? [...ln.reviewAlerts]
        : [];
      // Respaldo inmediato en cliente si el producto elegido pertenece a otro proveedor
      if (ln.productId && draft.supplierId) {
        const prod = productsById.get(ln.productId);
        const prodSupplierId = prod?.supplierId || prod?.supplier?.id || null;
        if (
          prodSupplierId &&
          prodSupplierId !== draft.supplierId &&
          !list.some((a) => a.code === 'OTHER_SUPPLIER_PRODUCT')
        ) {
          const otherName =
            prod?.supplier?.name ||
            suppliers.find((s) => s.id === prodSupplierId)?.name ||
            'otro proveedor';
          list.unshift({
            code: 'OTHER_SUPPLIER_PRODUCT',
            severity: 'WARNING',
            message: `Este producto pertenece a ${otherName}, no a ${selectedSupplierName || 'este proveedor'}.`,
          });
        }
      }
      map.set(ln.lineKey, list);
    }
    return map;
  }, [draft.lines, draft.supplierId, productsById, suppliers, selectedSupplierName]);

  const linesWithReviewAlerts = useMemo(
    () =>
      draft.lines
        .map((ln) => ({
          line: ln,
          alerts: effectiveReviewAlertsByLineKey.get(ln.lineKey) || [],
        }))
        .filter((entry) => entry.alerts.length > 0),
    [draft.lines, effectiveReviewAlertsByLineKey],
  );

  const hasUnapprovedBlockingAlerts = useMemo(
    () =>
      linesWithReviewAlerts.some(
        ({ line, alerts }) =>
          alerts.some((a) => BLOCKING_REVIEW_ALERT_CODES.has(String(a.code))) &&
          !approvedAlertLines[line.lineKey],
      ),
    [linesWithReviewAlerts, approvedAlertLines],
  );

  const registerDisabledReason = useMemo(() => {
    if (isRematching) return 'Actualizando sugerencias para el proveedor elegido…';
    if (draft.lines.length === 0) return 'No quedan líneas para registrar.';
    if (unresolvedCount > 0) {
      return 'Asigná un producto a cada línea o quitala para registrar la compra.';
    }
    if (isTaxDecisionPending) {
      return 'Elegí primero cómo cargar el IVA para registrar la compra.';
    }
    if (scanFinancials.hasFinancialBreakdown && scanFinancials.allTaxExemptWithTax) {
      return 'La factura tiene IVA, pero todas las líneas están exentas.';
    }
    if (
      scanFinancials.hasFinancialBreakdown &&
      (header?.discountOrderWarning || scanFinancials.discountOrderSuspect) &&
      !draft.headerEditedManually
    ) {
      return 'Revisá y corregí el descuento o el IVA antes de registrar.';
    }
    if (scanFinancials.hasFinancialBreakdown && scanFinancials.hasAnyMismatch) {
      return 'Los totales no cuadran con la factura. Revisá las líneas o usá el total calculado.';
    }
    return null;
  }, [
    isRematching,
    draft.lines.length,
    unresolvedCount,
    isTaxDecisionPending,
    scanFinancials,
    header?.discountOrderWarning,
    draft.headerEditedManually,
  ]);

  // Referencia de cuadre en vivo (391c + 402b, paridad con desktop 402a):
  // - Antes de elegir costo, las líneas muestran el costo impreso: si la factura es EXCLUDED se cuadra
  //   contra el subtotal neto; si es INCLUDED o sin IVA, contra el total.
  // - Después de elegir, WITHOUT_TAX cuadra contra subtotal y WITH_TAX contra total.
  const reconciliation = useMemo(() => {
    const sumCents = draft.lines.reduce((acc, ln) => {
      const qty = Number.isFinite(ln.quantity) ? ln.quantity : 0;
      const cost = Number.isFinite(ln.unitCost) ? ln.unitCost : 0;
      return acc + Math.round(qty * cost * 100);
    }, 0);

    const hasTax = Boolean(
      !confirmedNoTax &&
        effectiveTaxOrigin !== 'NO_TAX' &&
        (effectiveTaxRate > 0 ||
          (taxDetection?.tax != null && Number(taxDetection.tax) > 0) ||
          (header?.tax != null && Number(header.tax) > 0) ||
          (header?.taxRate != null && Number(header.taxRate) > 0)),
    );
    const totalFromScan =
      taxDetection?.total != null && Number.isFinite(Number(taxDetection.total))
        ? Number(taxDetection.total)
        : header?.total != null && Number.isFinite(Number(header.total))
          ? Number(header.total)
          : null;
    const taxFromScan =
      taxDetection?.tax != null && Number.isFinite(Number(taxDetection.tax))
        ? Number(taxDetection.tax)
        : header?.tax != null && Number.isFinite(Number(header.tax))
          ? Number(header.tax)
          : null;
    const subtotalFromScan =
      taxDetection?.subtotal != null && Number(taxDetection.subtotal) > 0
        ? Number(taxDetection.subtotal)
        : header?.subtotal != null && Number(header.subtotal) > 0
          ? Number(header.subtotal)
          : null;

    const compareWithoutTax =
      hasTax &&
      (draft.costMode === 'WITHOUT_TAX' ||
        (draft.costMode === null && effectiveTaxOrigin === 'EXCLUDED'));

    let targetAmount: number | null = null;
    let comparedAgainstSubtotal = false;

    if (compareWithoutTax) {
      if (totalFromScan != null && taxFromScan != null && totalFromScan > taxFromScan) {
        targetAmount = totalFromScan - taxFromScan;
        comparedAgainstSubtotal = true;
      } else if (subtotalFromScan != null) {
        targetAmount = subtotalFromScan;
        comparedAgainstSubtotal = true;
      } else if (totalFromScan != null && effectiveTaxRate > 0) {
        targetAmount = totalFromScan / (1 + effectiveTaxRate);
        comparedAgainstSubtotal = true;
      } else if (totalFromScan != null) {
        targetAmount = totalFromScan;
      }
    } else if (totalFromScan != null) {
      targetAmount = totalFromScan;
    } else if (subtotalFromScan != null) {
      targetAmount = subtotalFromScan;
    }

    if (targetAmount === null) {
      return {
        hasReference: false,
        sumCents,
        referenceTotal: 0,
        difference: 0,
        isMismatch: false,
        comparedAgainstSubtotal: false,
        totalWithTax: totalFromScan,
      };
    }

    const targetCents = Math.round(targetAmount * 100);
    const diffCents = sumCents - targetCents;
    const tolCents = Math.round(Math.max(0.05, Math.abs(targetAmount) * 0.0005) * 100);

    return {
      hasReference: true,
      sumCents,
      referenceTotal: targetCents / 100,
      difference: diffCents / 100,
      isMismatch: Math.abs(diffCents) > tolCents,
      comparedAgainstSubtotal,
      totalWithTax: totalFromScan,
    };
  }, [
    confirmedNoTax,
    draft.costMode,
    draft.lines,
    effectiveTaxOrigin,
    effectiveTaxRate,
    header?.subtotal,
    header?.tax,
    header?.taxRate,
    header?.total,
    taxDetection?.subtotal,
    taxDetection?.tax,
    taxDetection?.total,
  ]);

  const scrollToLineNumber = (lineNumber: number) => {
    const el = document.getElementById(`scan-line-card-${lineNumber}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setHighlightedLineNumber(lineNumber);
    window.setTimeout(() => {
      setHighlightedLineNumber((prev) => (prev === lineNumber ? null : prev));
    }, 2400);
  };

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

  const applyTaxOriginChange = (nextOrigin: ScanTaxOriginChoice, replaceEdited: boolean) => {
    const rateForOrigin = resolveEffectiveScanTaxRate(
      response,
      businessTaxRate,
      nextOrigin === 'INCLUDED' || nextOrigin === 'EXCLUDED',
    );
    const apiLinePrices = taxDetection?.linePrices ?? null;

    setTaxPromptMessage(null);
    onChangeDraft((prev) => {
      const willUpdateDisplayedCosts = nextOrigin === 'NO_TAX' || prev.costMode !== null;
      return {
        ...prev,
        taxOriginChoice: nextOrigin,
        costMode: nextOrigin === 'NO_TAX' ? null : prev.costMode,
        lines: prev.lines.map((ln) => {
          const computed = computeScanLineCostsForOrigin({
            printedUnitCost: ln.printedUnitCost,
            apiUnitCostWithoutTax: ln.apiUnitCostWithoutTax,
            apiUnitCostWithTax: ln.apiUnitCostWithTax,
            apiLinePrices,
            origin: nextOrigin,
            taxRate: rateForOrigin,
          });

          if (!willUpdateDisplayedCosts) {
            return {
              ...ln,
              unitCostWithoutTax: computed.unitCostWithoutTax,
              unitCostWithTax: computed.unitCostWithTax,
            };
          }

          if (!replaceEdited && ln.costEditedManually) {
            return {
              ...ln,
              unitCostWithoutTax: computed.unitCostWithoutTax,
              unitCostWithTax: computed.unitCostWithTax,
            };
          }

          const nextCost =
            nextOrigin === 'NO_TAX'
              ? ln.printedUnitCost
              : prev.costMode === 'WITH_TAX'
                ? computed.unitCostWithTax
                : computed.unitCostWithoutTax;
          const internal4 = roundCost4Internal(nextCost);
          return {
            ...ln,
            unitCostWithoutTax: computed.unitCostWithoutTax,
            unitCostWithTax: computed.unitCostWithTax,
            unitCost: internal4,
            unitCostInput: formatCostDisplay(internal4),
            costEditedManually: false,
          };
        }),
      };
    });
  };

  const handleTaxOriginChange = (nextOrigin: ScanTaxOriginChoice) => {
    if (nextOrigin === draft.taxOriginChoice) return;
    const willUpdateDisplayedCosts = nextOrigin === 'NO_TAX' || draft.costMode !== null;
    const editedCount = willUpdateDisplayedCosts
      ? draft.lines.filter((ln) => Boolean(ln.costEditedManually)).length
      : 0;
    if (editedCount > 0) {
      setCostModeConfirm({ kind: 'TAX_ORIGIN', nextOrigin, editedCount });
      return;
    }
    applyTaxOriginChange(nextOrigin, true);
  };

  const applyCostModeChange = (nextMode: ScanCostMode, replaceEdited: boolean) => {
    const resolvedOrigin: ScanTaxOriginChoice =
      effectiveTaxOrigin ?? 'EXCLUDED';
    const rateForOrigin = resolveEffectiveScanTaxRate(
      response,
      businessTaxRate,
      resolvedOrigin === 'INCLUDED' || resolvedOrigin === 'EXCLUDED',
    );
    const apiLinePrices = taxDetection?.linePrices ?? null;

    setTaxPromptMessage(null);
    onChangeDraft((prev) => ({
      ...prev,
      costMode: nextMode,
      lines: prev.lines.map((ln) => {
        const computed = computeScanLineCostsForOrigin({
          printedUnitCost: ln.printedUnitCost,
          apiUnitCostWithoutTax: ln.apiUnitCostWithoutTax,
          apiUnitCostWithTax: ln.apiUnitCostWithTax,
          apiLinePrices,
          origin: resolvedOrigin,
          taxRate: rateForOrigin,
        });
        if (!replaceEdited && ln.costEditedManually) {
          return {
            ...ln,
            unitCostWithoutTax: computed.unitCostWithoutTax,
            unitCostWithTax: computed.unitCostWithTax,
          };
        }
        const nextCost =
          nextMode === 'WITH_TAX'
            ? computed.unitCostWithTax
            : computed.unitCostWithoutTax;
        const internal4 = roundCost4Internal(nextCost);
        return {
          ...ln,
          unitCostWithoutTax: computed.unitCostWithoutTax,
          unitCostWithTax: computed.unitCostWithTax,
          unitCost: internal4,
          unitCostInput: formatCostDisplay(internal4),
          costEditedManually: false,
        };
      }),
    }));
  };

  const handleCostModeChange = (nextMode: ScanCostMode) => {
    if (nextMode === draft.costMode) return;
    const editedCount = draft.lines.filter((ln) => Boolean(ln.costEditedManually)).length;
    if (editedCount > 0) {
      setCostModeConfirm({ kind: 'COST_MODE', nextMode, editedCount });
      return;
    }
    applyCostModeChange(nextMode, true);
  };

  const applyProductAssignment = (params: {
    lineKey: string;
    productId: string;
    productName: string;
    productUnit: string;
    tracksBatches: boolean;
  }) => {
    const currentLine = draft.lines.find((ln) => ln.lineKey === params.lineKey);
    const keepUserPackaging = Boolean(currentLine?.packagingTouchedByUser);
    const updatedLines = draft.lines.map((ln) =>
      ln.lineKey === params.lineKey
        ? {
            ...ln,
            matchStatus: 'MATCHED' as const,
            productId: params.productId,
            productName: params.productName,
            productUnit: params.productUnit,
            tracksBatches: params.tracksBatches,
            manuallySelectedByUser: true,
            reviewAlerts: [],
            presentationId: null,
            ...(keepUserPackaging
              ? {
                  packagingAlert: null,
                }
              : {
                  presentationName: null,
                  conversionFactor: 1,
                  packagingLevels: [],
                  packagingSaveMode: 'PURCHASE_ONLY' as const,
                  packagingProposal: null,
                  packagingAlert: null,
                  packagingSuggestionDismissed: false,
                  baseUnitLabel: null,
                }),
          }
        : ln,
    );
    onChangeDraft((prev) => ({
      ...prev,
      lines: prev.lines.map((ln) => {
        const hit = updatedLines.find((u) => u.lineKey === ln.lineKey);
        return hit || ln;
      }),
    }));
    setApprovedAlertLines((prev) => {
      const next = { ...prev };
      delete next[params.lineKey];
      return next;
    });
    setSearchingLineKey(null);
    setLineSearchQuery('');
    onClearError();

    // 452c: Actualizar reviewAlerts del API (medida/proveedor) en segundo plano para la línea recién asignada
    if (draft.supplierId) {
      void runRematchForSupplier(draft.supplierId, updatedLines, { silent: true });
    }

    // 401c: Si el usuario ya eligió una forma de compra antes de unir el producto, conservarla.
    // Si no la tocó, pedir propuesta al API y auto-aplicar solo si está confirmada.
    if (currentLine && !keepUserPackaging) {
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
        const autoApply = shouldAutoApplyPackagingProposal(prop);
        const nextLevels = autoApply ? buildEditableLevelsFromProposal(prop) : [];
        const nextFactor =
          autoApply && prop && Number(prop.conversionFactor) > 1
            ? roundFactor(Number(prop.conversionFactor))
            : 1;
        onChangeDraft((prev) => ({
          ...prev,
          lines: prev.lines.map((curr) => {
            if (
              curr.lineKey !== params.lineKey ||
              curr.productId !== params.productId ||
              curr.packagingTouchedByUser
            ) {
              return curr;
            }
            return {
              ...curr,
              packagingProposal: prop,
              packagingAlert: hit.packagingAlert ?? null,
              packagingLevels: nextLevels,
              conversionFactor: nextFactor,
              presentationId: autoApply ? (prop?.presentationId ?? null) : null,
              presentationName:
                nextFactor > 1
                  ? (autoApply ? prop?.packagingName : null) || nextLevels[0]?.name || null
                  : null,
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
      linesRemovedOrEdited: true,
      lines: prev.lines.map((ln) =>
        ln.lineKey === lineKey
          ? { ...ln, quantityInput: rawVal, quantity: safeQty, lineEditedForCheck: true }
          : ln,
      ),
    }));
  };

  const handleLineCostChange = (lineKey: string, rawVal: string) => {
    const parsed = parseFloat(rawVal.replace(',', '.'));
    const safeCost = rawVal.trim() === '' || Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
    onChangeDraft((prev) => ({
      ...prev,
      linesRemovedOrEdited: true,
      lines: prev.lines.map((ln) =>
        ln.lineKey === lineKey
          ? {
              ...ln,
              unitCostInput: rawVal,
              unitCost: roundCost4Internal(safeCost),
              costEditedManually: true,
              lineEditedForCheck: true,
            }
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
      linesRemovedOrEdited: true,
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

  const handleRequestCreateProductForLine = (line: ScanReviewLine) => {
    if (isTaxDecisionPending) {
      setSearchingLineKey(null);
      setLineSearchQuery('');
      promptTaxDecision();
      return;
    }
    // 452c (HACER B.5): pasar el costo final neto (descuento de línea + general, con criterio de IVA elegido, dividido por factor)
    const idx = draft.lines.findIndex((l) => l.lineKey === line.lineKey);
    const computedLine = idx >= 0 ? scanFinancials.lines[idx] : null;
    const finalBase =
      computedLine && Number.isFinite(computedLine.finalBaseUnitCost) && computedLine.finalBaseUnitCost > 0
        ? computedLine.finalBaseUnitCost
        : undefined;
    onOpenCreateProductForLine(line, finalBase);
  };

  const proceedAfterPrimaryConfirm = () => {
    if (liveDuplicateInvoice) {
      setDuplicateInvoiceConfirmOpen(true);
      return;
    }
    onSubmit({ forceDuplicate: false });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      duplicateProductConfirm ||
      costModeConfirm ||
      flaggedLinesConfirm ||
      useCalcTotalConfirm ||
      reviewAlertsModalOpen ||
      shortConfirmModalOpen ||
      duplicateInvoiceConfirmOpen
    ) {
      return;
    }
    if (isTaxDecisionPending) {
      promptTaxDecision();
      return;
    }
    if (registerDisabledReason) {
      return;
    }
    if (flaggedLines.length > 0) {
      const hasMismatch = flaggedLines.some(
        (ln) => effectiveLineCheckByKey.get(ln.lineKey)?.status === 'LINE_TOTAL_MISMATCH',
      );
      setFlaggedLinesConfirm({ count: flaggedLines.length, hasMismatch });
      return;
    }
    if (linesWithReviewAlerts.length > 0) {
      setReviewAlertsModalOpen(true);
      return;
    }
    setShortConfirmModalOpen(true);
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
          {/* Cuadre en vivo (con culpables y botón "Ir a la línea" cuando hay descuadre, 392c) */}
          {reconciliation.hasReference ? (
            <div
              data-testid="invoice-reconciliation"
              data-matches={reconciliation.isMismatch ? 'false' : 'true'}
              className={`p-3 rounded-xl border space-y-2.5 text-xs ${
                reconciliation.isMismatch
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <p className="font-semibold break-words tabular-nums">
                      Suma de líneas{' '}
                      <span className="font-mono font-bold">
                        {formatCurrency(reconciliation.sumCents / 100, displayCurrency)}
                      </span>{' '}
                      ·{' '}
                      {reconciliation.comparedAgainstSubtotal
                        ? 'Subtotal de la factura'
                        : 'Total de la factura'}{' '}
                      <span className="font-mono font-bold">
                        {formatCurrency(reconciliation.referenceTotal, displayCurrency)}
                      </span>{' '}
                      · Diferencia{' '}
                      <span className="font-mono font-bold">
                        {reconciliation.difference > 0 ? '+' : ''}
                        {formatCurrency(reconciliation.difference, displayCurrency)}
                      </span>
                    </p>
                    {reconciliation.comparedAgainstSubtotal && reconciliation.totalWithTax != null && (
                      <p className="text-xs opacity-85 font-mono">
                        Total con IVA: {formatCurrency(reconciliation.totalWithTax, displayCurrency)}
                      </p>
                    )}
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

              {/* 392c: Líneas sospechosas (máx. 3) o pista de línea/descuento faltante */}
              {reconciliation.isMismatch && hasApiLineCheckSupport && (
                <div className="pt-2 border-t border-amber-300/60 dark:border-amber-800/60 space-y-1.5">
                  {liveSuspects.suspectLines.length > 0 ? (
                    <div data-testid="scan-suspect-lines" className="space-y-1.5">
                      <p className="font-semibold text-amber-950 dark:text-amber-100">
                        La diferencia sale de:
                      </p>
                      <div className="space-y-1.5">
                        {liveSuspects.suspectLines.slice(0, 3).map((s) => (
                          <div
                            key={`${s.lineNumber}-${s.status}`}
                            data-testid={`scan-suspect-item-${s.lineNumber}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-100/70 dark:bg-amber-950/60 px-2.5 py-1.5"
                          >
                            <span className="min-w-0 break-words font-medium">
                              {s.description}{' '}
                              <strong className="font-mono">
                                ({s.contribution > 0 ? '+' : ''}
                                {formatCurrency(s.contribution, displayCurrency)})
                              </strong>
                            </span>
                            <button
                              type="button"
                              data-testid={`scan-goto-line-${s.lineNumber}`}
                              onClick={() => scrollToLineNumber(s.lineNumber)}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg bg-nx-surface border border-amber-400 dark:border-amber-700 text-amber-950 dark:text-amber-100 text-xs font-semibold hover:bg-amber-200/60 dark:hover:bg-amber-900/60 shrink-0 cursor-pointer transition-colors"
                            >
                              Ir a la línea
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p
                      data-testid="scan-suspect-hint"
                      className="text-xs text-amber-900 dark:text-amber-200"
                    >
                      Ninguna línea parece mal leída. Puede faltar una línea o un descuento.
                    </p>
                  )}
                </div>
              )}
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

          {/* 452c: Aviso informativo de pronto pago (nunca se aplica a los costos) */}
          {header?.promptPaymentNotice && (
            <div
              data-testid="scan-prompt-payment-notice"
              className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 flex items-start gap-2.5 text-xs text-blue-950 dark:text-blue-200"
            >
              <Info
                size={18}
                weight="fill"
                className="text-blue-600 dark:text-blue-300 shrink-0 mt-0.5"
              />
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold break-words">
                  Pronto pago detectado: {header.promptPaymentNotice}
                </p>
                <p className="text-blue-800 dark:text-blue-300">
                  No se aplicó a los costos.
                </p>
              </div>
            </div>
          )}

          {/* 452c: Aviso de orden descuento/IVA (nunca adivinar; dejar corregir) */}
          {(header?.discountOrderWarning || scanFinancials.discountOrderSuspect) && (
            <div
              data-testid="scan-discount-order-warning"
              className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-300 dark:border-amber-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200"
            >
              <div className="flex items-start gap-2 min-w-0">
                <Warning
                  size={18}
                  weight="fill"
                  className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                />
                <span className="break-words">
                  El descuento general o el IVA no coinciden con el orden esperado (descuento antes
                  de IVA). Revisá y corregí los totales de la factura antes de registrar.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowHeaderTotalsEditor(true)}
                className="min-h-[36px] px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Corregir totales
              </button>
            </div>
          )}

          {/* 452c: Descuadre entre líneas / cálculo y total impreso de la factura */}
          {scanFinancials.hasFinancialBreakdown && scanFinancials.hasAnyMismatch && (
            <div
              data-testid="scan-financial-mismatch-banner"
              className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-300 dark:border-amber-700 space-y-2 text-xs text-amber-950 dark:text-amber-200"
            >
              <div className="flex items-start gap-2">
                <Warning
                  size={18}
                  weight="fill"
                  className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold break-words">
                    Los montos no cuadran con el total impreso de la factura (calculado{' '}
                    <span className="font-mono">
                      {formatCurrency(scanFinancials.calculatedInvoiceTotal, displayCurrency)}
                    </span>{' '}
                    vs impreso{' '}
                    <span className="font-mono">
                      {formatCurrency(scanFinancials.invoiceTotal, displayCurrency)}
                    </span>
                    ).
                  </p>
                  <p className="text-amber-900 dark:text-amber-300">
                    Puede haber cargos no contemplados (como flete) o un cambio en líneas, descuento
                    o IVA. El total impreso no se cambia solo.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="scan-use-calculated-total-btn"
                  onClick={() =>
                    setUseCalcTotalConfirm({
                      printedTotal: scanFinancials.invoiceTotal,
                      calculatedTotal: scanFinancials.calculatedInvoiceTotal,
                      calculatedSubtotal: scanFinancials.subtotal,
                      calculatedTax: scanFinancials.taxAmount,
                    })
                  }
                  className="min-h-[36px] px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Usar el total calculado
                </button>
                <button
                  type="button"
                  onClick={() => setShowHeaderTotalsEditor((v) => !v)}
                  className="min-h-[36px] px-3 rounded-lg border border-amber-400 dark:border-amber-700 bg-nx-surface hover:bg-amber-100/60 dark:hover:bg-amber-900/50 text-amber-950 dark:text-amber-100 text-xs font-semibold cursor-pointer"
                >
                  {showHeaderTotalsEditor ? 'Ocultar edición de totales' : 'Editar totales'}
                </button>
              </div>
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
                  <p
                    data-testid="scan-pick-supplier-first"
                    className="text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg px-2.5 py-1.5"
                  >
                    Elegí primero el proveedor para sugerirte solo sus productos y guardar los
                    códigos para la próxima vez.
                  </p>
                </div>
              )}
              {isRematching && (
                <p
                  data-testid="scan-rematching-indicator"
                  className="text-xs text-blue-700 dark:text-blue-300 font-medium pt-1"
                >
                  Buscando sugerencias de {selectedSupplierName || 'este proveedor'}…
                </p>
              )}
              {rematchError && (
                <p className="text-xs text-amber-800 dark:text-amber-300 pt-1">{rematchError}</p>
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

        {/* 402b: Preguntas sobre el IVA arriba de las líneas (no se muestra en facturas sin IVA comprobadas) */}
        {!confirmedNoTax && (
          <div
            ref={taxQuestionRef}
            data-testid="scan-tax-question-card"
            className={`p-3.5 sm:p-4 rounded-2xl border space-y-3 transition-colors ${
              highlightTaxQuestion
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 dark:border-amber-500 ring-2 ring-amber-400/70 dark:ring-amber-500/60'
                : isTaxDecisionPending
                  ? 'bg-nx-surface-2/80 border-amber-400/80 dark:border-amber-600/80'
                  : 'bg-nx-surface-2/60 border-nx-border-strong'
            }`}
          >
            {/* Lo comprobado por la suma cuando linePrices es INCLUDED o EXCLUDED */}
            {detectedTaxOrigin === 'INCLUDED' && (
              <div
                data-testid="scan-tax-detected-banner"
                className="flex items-start gap-2 text-xs text-blue-900 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/70 rounded-xl px-3 py-2"
              >
                <Info
                  size={16}
                  weight="fill"
                  className="text-blue-600 dark:text-blue-300 shrink-0 mt-0.5"
                />
                <div className="min-w-0">
                  <span className="font-medium break-words">
                    Los precios de esta factura ya incluyen IVA ({taxRatePctLabel}).
                  </span>
                  {taxDetection?.source === 'SUPPLIER_HISTORY' && (
                    <span className="block text-blue-800 dark:text-blue-300 mt-0.5">
                      Este proveedor suele facturar con IVA incluido.
                    </span>
                  )}
                </div>
              </div>
            )}

            {detectedTaxOrigin === 'EXCLUDED' && (
              <div
                data-testid="scan-tax-detected-banner"
                className="flex items-start gap-2 text-xs text-blue-900 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/70 rounded-xl px-3 py-2"
              >
                <Info
                  size={16}
                  weight="fill"
                  className="text-blue-600 dark:text-blue-300 shrink-0 mt-0.5"
                />
                <span className="font-medium break-words">
                  Esta factura suma el IVA al final ({taxRatePctLabel}).
                </span>
              </div>
            )}

            {/* Pregunta 0: solo cuando UNKNOWN o MISMATCH con IVA posible */}
            {needsOriginQuestion && (
              <div data-testid="scan-tax-origin-question" className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-nx-ink">
                    ¿Los precios de cada línea ya incluyen IVA?
                  </span>
                  {(draft.taxOriginChoice === 'INCLUDED' ||
                    draft.taxOriginChoice === 'EXCLUDED') && (
                    <span
                      data-testid="scan-tax-rate-applied"
                      className="text-xs text-nx-ink-2"
                    >
                      IVA usado: <strong className="text-nx-ink">{taxRatePctLabel}</strong>
                      {scanOwnTaxRate <= 0 ? ' (tasa del negocio / estándar)' : ''}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="scan-tax-origin-included"
                    aria-pressed={draft.taxOriginChoice === 'INCLUDED'}
                    onClick={() => handleTaxOriginChange('INCLUDED')}
                    className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nx-ink/50 ${
                      draft.taxOriginChoice === 'INCLUDED'
                        ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-btn-primary-bg'
                        : 'bg-nx-surface text-nx-ink border-nx-border-strong hover:bg-nx-surface-2'
                    }`}
                  >
                    Sí
                  </button>
                  <button
                    type="button"
                    data-testid="scan-tax-origin-excluded"
                    aria-pressed={draft.taxOriginChoice === 'EXCLUDED'}
                    onClick={() => handleTaxOriginChange('EXCLUDED')}
                    className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nx-ink/50 ${
                      draft.taxOriginChoice === 'EXCLUDED'
                        ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-btn-primary-bg'
                        : 'bg-nx-surface text-nx-ink border-nx-border-strong hover:bg-nx-surface-2'
                    }`}
                  >
                    No, se suma al final
                  </button>
                  <button
                    type="button"
                    data-testid="scan-tax-origin-notax"
                    aria-pressed={draft.taxOriginChoice === 'NO_TAX'}
                    onClick={() => handleTaxOriginChange('NO_TAX')}
                    className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nx-ink/50 ${
                      draft.taxOriginChoice === 'NO_TAX'
                        ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-btn-primary-bg'
                        : 'bg-nx-surface text-nx-ink border-nx-border-strong hover:bg-nx-surface-2'
                    }`}
                  >
                    Esta factura no lleva IVA
                  </button>
                </div>
              </div>
            )}

            {/* Pregunta 1: obligatoria siempre que haya IVA, sin opción premarcada */}
            {needsCostQuestion && exampleLine && exampleCosts && (
              <div data-testid="scan-tax-cost-question" className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-nx-ink">
                    ¿Con qué costo guardamos los productos?
                  </span>
                  {draft.costMode && (
                    <span className="text-xs text-nx-ink-2">
                      Podés cambiarlo en cualquier momento.
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    data-testid="scan-cost-with-tax-btn"
                    aria-pressed={draft.costMode === 'WITH_TAX'}
                    onClick={() => handleCostModeChange('WITH_TAX')}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                      draft.costMode === 'WITH_TAX'
                        ? 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 dark:border-emerald-600 ring-1 ring-emerald-400 dark:ring-emerald-600'
                        : 'bg-nx-surface border-nx-border-strong hover:border-nx-ink/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-nx-ink font-mono tabular-nums">
                        Con IVA: {formatCurrency(exampleCosts.unitCostWithTax, displayCurrency)}
                      </span>
                      {draft.costMode === 'WITH_TAX' && (
                        <CheckCircle
                          size={16}
                          weight="fill"
                          className="text-emerald-600 dark:text-emerald-300 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-xs text-nx-ink-2 mt-1 leading-snug">
                      Es lo que pagaste. Elegí esta si no recuperás el IVA.
                    </p>
                  </button>

                  <button
                    type="button"
                    data-testid="scan-cost-without-tax-btn"
                    aria-pressed={draft.costMode === 'WITHOUT_TAX'}
                    onClick={() => handleCostModeChange('WITHOUT_TAX')}
                    className={`text-left p-3 rounded-xl border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 ${
                      draft.costMode === 'WITHOUT_TAX'
                        ? 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-400 dark:border-emerald-600 ring-1 ring-emerald-400 dark:ring-emerald-600'
                        : 'bg-nx-surface border-nx-border-strong hover:border-nx-ink/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-nx-ink font-mono tabular-nums">
                        Sin IVA: {formatCurrency(exampleCosts.unitCostWithoutTax, displayCurrency)}
                      </span>
                      {draft.costMode === 'WITHOUT_TAX' && (
                        <CheckCircle
                          size={16}
                          weight="fill"
                          className="text-emerald-600 dark:text-emerald-300 shrink-0"
                        />
                      )}
                    </div>
                    <p className="text-xs text-nx-ink-2 mt-1 leading-snug">
                      Elegí esta si declarás y descontás el IVA.
                    </p>
                  </button>
                </div>

                <p
                  data-testid="scan-tax-example-label"
                  className="text-xs text-nx-ink-2 break-words"
                >
                  Ejemplo: {exampleLine.description}
                </p>
              </div>
            )}

            {taxPromptMessage && (
              <div
                data-testid="scan-tax-prompt-msg"
                role="alert"
                className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200 text-xs font-medium flex items-center gap-2"
              >
                <WarningCircle
                  size={16}
                  weight="fill"
                  className="text-amber-600 dark:text-amber-300 shrink-0"
                />
                <span>{taxPromptMessage}</span>
              </div>
            )}
          </div>
        )}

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
                const baseUnitLabel = resolveBaseUnitLabel(matchedProd, ln.baseUnitLabel);
                const baseUnitsBreakdown = formatLineBaseUnitsBreakdown({
                  quantity: ln.quantity,
                  packagingName:
                    ln.packagingLevels[0]?.name || ln.presentationName || 'empaque',
                  conversionFactor: ln.conversionFactor,
                  baseUnitLabel,
                });
                const pendingSuggestion =
                  !ln.packagingSuggestionDismissed &&
                  !ln.packagingTouchedByUser &&
                  Number(ln.conversionFactor || 1) <= 1
                    ? getPendingSuggestedPackaging(ln.packagingProposal)
                    : null;
                const pendingSuggestedFactor = pendingSuggestion
                  ? roundFactor(Number(pendingSuggestion.conversionFactor))
                  : null;
                // 401c: No mostrar dos avisos por lo mismo; si es PACKAGING_TEXT_MISMATCH y ya sale "¿Cada una trae N?", dejar solo este
                const suppressDuplicateTextMismatchAlert =
                  Boolean(pendingSuggestion) &&
                  String(apiAlert?.code || '').toUpperCase() === 'PACKAGING_TEXT_MISMATCH';
                const showApiAlert =
                  isMatched &&
                  Boolean(apiAlert) &&
                  !suppressDuplicateTextMismatchAlert &&
                  (apiAlertSeverity === 'YELLOW' || apiAlertSeverity === 'RED') &&
                  Boolean(apiAlert?.message);
                // Compatible con API viejo: solo si NO llegó `packagingAlert`, mostrar aviso genérico de unidad
                const showUnitWarning =
                  !apiAlert &&
                  !pendingSuggestion &&
                  isMatched &&
                  !ln.presentationId &&
                  Number(ln.conversionFactor || 1) <= 1 &&
                  Boolean(ln.unit) &&
                  !isLooseInvoiceUnit(ln.unit);
                const isPkgOpen = expandedPackagingLineKey === ln.lineKey;
                const requiresLot = businessTracksBatches && ln.tracksBatches;
                const showLotBlock =
                  requiresLot || Boolean(ln.lotNumber || ln.expiryDate);
                const isExpiredDate = Boolean(
                  requiresLot && ln.expiryDate && ln.expiryDate < todayYMD,
                );
                const isSearchingThis = searchingLineKey === ln.lineKey;
                const lineSubtotal = ln.quantity * ln.unitCost;
                const lineCheck = effectiveLineCheckByKey.get(ln.lineKey) ?? null;
                const isLineCheckFlagged =
                  lineCheck?.status === 'LINE_TOTAL_MISMATCH' ||
                  lineCheck?.status === 'COST_OUTLIER';
                const isHighlighted = highlightedLineNumber === ln.lineNumber;

                const cardBorderClass = isLineCheckFlagged
                  ? 'border-red-400 dark:border-red-700 bg-red-50/35 dark:bg-red-950/25'
                  : isLowConfidence
                    ? 'border-amber-400 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/25'
                    : isMatched
                      ? 'border-nx-border bg-nx-surface'
                      : isSuggested
                        ? 'border-amber-300 dark:border-amber-800/70 bg-amber-50/25 dark:bg-amber-950/20'
                        : 'border-red-300 dark:border-red-800/70 bg-red-50/25 dark:bg-red-950/20';

                return (
                  <div
                    key={ln.lineKey}
                    id={`scan-line-card-${ln.lineNumber}`}
                    data-testid={`scan-line-${ln.lineNumber}`}
                    className={`p-3.5 rounded-2xl border shadow-2xs space-y-3 transition-shadow ${cardBorderClass} ${
                      isHighlighted ? 'ring-2 ring-amber-500 ring-offset-2 ring-offset-nx-surface' : ''
                    }`}
                  >
                    {/* Encabezado de la línea */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-mono font-semibold text-nx-ink-3">
                            #{ln.lineNumber}
                          </span>
                          {isMatched && !isLineCheckFlagged ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60">
                              Listo
                            </span>
                          ) : isSuggested || (isMatched && isLineCheckFlagged) ? (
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
                                          {cand.supplierName && (
                                            <span className="text-nx-ink-2 ml-1.5">
                                              · {cand.supplierName}
                                            </span>
                                          )}
                                        </p>

                                        {cand.matchReason && (
                                          <p className="text-xs text-nx-ink-2 break-words">
                                            {cand.matchReason}
                                          </p>
                                        )}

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

                          {/* 452c: Sin sugeridos del proveedor elegido + parecidos sin proveedor o de otros */}
                          {(() => {
                            const noSupCands = ln.noSupplierCandidates || [];
                            const otherSupCands = ln.otherSupplierCandidates || [];
                            const extraCount = noSupCands.length + otherSupCands.length;
                            const isOtherOpen = Boolean(
                              expandedOtherCandidatesByLine[ln.lineKey],
                            );
                            if (ln.candidates.length > 0 && extraCount === 0) return null;
                            return (
                              <div className="space-y-2">
                                {draft.supplierId && ln.candidates.length === 0 && (
                                  <p
                                    data-testid={`scan-no-supplier-match-${ln.lineNumber}`}
                                    className="text-xs text-nx-ink-2"
                                  >
                                    No hay productos parecidos de{' '}
                                    <strong className="text-nx-ink">
                                      {selectedSupplierName || 'este proveedor'}
                                    </strong>
                                    .
                                  </p>
                                )}

                                {extraCount > 0 && (
                                  <div className="space-y-2">
                                    <button
                                      type="button"
                                      data-testid={`scan-toggle-other-candidates-${ln.lineNumber}`}
                                      onClick={() =>
                                        setExpandedOtherCandidatesByLine((prev) => ({
                                          ...prev,
                                          [ln.lineKey]: !prev[ln.lineKey],
                                        }))
                                      }
                                      className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
                                    >
                                      {isOtherOpen
                                        ? 'Ocultar parecidos sin proveedor o de otros'
                                        : `Ver ${extraCount} parecidos sin proveedor o de otros`}
                                    </button>

                                    {isOtherOpen && (
                                      <div
                                        data-testid={`scan-other-candidates-panel-${ln.lineNumber}`}
                                        className="p-2.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/60 space-y-2"
                                      >
                                        {noSupCands.length > 0 && (
                                          <div className="space-y-1.5">
                                            <p className="text-xs font-semibold text-nx-ink-2">
                                              Sin proveedor asignado
                                            </p>
                                            {noSupCands.map((cand) => (
                                              <div
                                                key={cand.productId}
                                                className="p-2.5 rounded-lg border border-nx-border bg-nx-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                              >
                                                <div className="min-w-0">
                                                  <p className="text-xs font-semibold text-nx-ink break-words">
                                                    {cand.name}
                                                  </p>
                                                  <p className="text-xs text-nx-ink-2 break-words">
                                                    {cand.matchReason ||
                                                      cand.note ||
                                                      'Sin proveedor asignado'}
                                                  </p>
                                                </div>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleConfirmCandidate(ln.lineKey, cand)
                                                  }
                                                  className="min-h-[36px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink shrink-0 cursor-pointer"
                                                >
                                                  Elegir este
                                                </button>
                                              </div>
                                            ))}
                                          </div>
                                        )}

                                        {otherSupCands.length > 0 && (
                                          <div className="space-y-1.5">
                                            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                                              De otros proveedores
                                            </p>
                                            {otherSupCands.map((cand) => (
                                              <div
                                                key={cand.productId}
                                                className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-nx-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                              >
                                                <div className="min-w-0">
                                                  <p className="text-xs font-semibold text-nx-ink break-words">
                                                    {cand.name}
                                                  </p>
                                                  <p className="text-xs text-amber-800 dark:text-amber-300 break-words">
                                                    Proveedor:{' '}
                                                    <strong>
                                                      {cand.supplierName || 'Otro proveedor'}
                                                    </strong>
                                                    {cand.matchReason
                                                      ? ` · ${cand.matchReason}`
                                                      : ''}
                                                  </p>
                                                </div>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleConfirmCandidate(ln.lineKey, cand)
                                                  }
                                                  className="min-h-[36px] px-3 rounded-lg border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold text-amber-950 dark:text-amber-100 shrink-0 cursor-pointer"
                                                >
                                                  Elegir este
                                                </button>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}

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
                              data-testid={`scan-create-product-${ln.lineNumber}`}
                              onClick={() => handleRequestCreateProductForLine(ln)}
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
                          <div className="flex items-center gap-2">
                            <div className="relative flex-1 min-w-0">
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
                            <BarcodeScanButton
                              compact
                              title="Escanear producto para esta línea"
                              label="Escanear"
                              testId={`invoice-line-scan-btn-${ln.lineNumber}`}
                              onDetected={async (code) => {
                                const localHit = products.find(
                                  (p) =>
                                    barcodesMatchEquivalent(p.barcode, code) ||
                                    (Array.isArray(p.presentations) &&
                                      p.presentations.some((pr) =>
                                        barcodesMatchEquivalent(pr.barcode, code),
                                      )),
                                );
                                if (localHit) {
                                  handleAssignProduct(ln.lineKey, localHit);
                                  return;
                                }
                                const apiHit = await lookupProductByBarcodeViaApi(code);
                                if (apiHit.status === 'found') {
                                  handleAssignProduct(ln.lineKey, apiHit.product);
                                } else if (apiHit.status === 'error') {
                                  setLineSearchQuery(code);
                                  toast.error('No se pudo comprobar');
                                } else {
                                  setLineSearchQuery(code);
                                  toast.error('No encontramos ningún producto con ese código.');
                                }
                              }}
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
                                      {p.supplier?.name ? (
                                        <span className="ml-1.5 font-medium text-nx-ink">
                                          · Proveedor: {p.supplier.name}
                                        </span>
                                      ) : null}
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
                              data-testid={`scan-search-create-product-${ln.lineNumber}`}
                              onClick={() => handleRequestCreateProductForLine(ln)}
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

                    {/* 401c: Sugerencia de empaque deducida de texto/IA (suggestedPackaging; arranca en 1 y solo cambia al tocar "Aplicar") */}
                    {pendingSuggestion && pendingSuggestedFactor !== null && (
                      <div
                        data-testid={`scan-packaging-suggestion-${ln.lineNumber}`}
                        className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950 dark:text-blue-200"
                      >
                        <span className="font-medium">
                          ¿Cada una trae <strong>{pendingSuggestedFactor}</strong>?
                        </span>
                        <button
                          type="button"
                          data-testid={`scan-apply-packaging-suggestion-${ln.lineNumber}`}
                          onClick={() => {
                            const nextLevels =
                              buildEditableLevelsFromSuggestedPackaging(pendingSuggestion);
                            const nextFactor = roundFactor(
                              Number(pendingSuggestion.conversionFactor),
                            );
                            onChangeDraft((prev) => ({
                              ...prev,
                              lines: prev.lines.map((curr) =>
                                curr.lineKey === ln.lineKey
                                  ? {
                                      ...curr,
                                      packagingLevels: nextLevels,
                                      conversionFactor: nextFactor,
                                      presentationId: nextLevels[0]?.presentationId ?? null,
                                      presentationName:
                                        pendingSuggestion.packagingName ||
                                        nextLevels[0]?.name ||
                                        'Caja',
                                      packagingAlert: null,
                                      packagingTouchedByUser: true,
                                      lineEditedForCheck: true,
                                    }
                                  : curr,
                              ),
                            }));
                          }}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors cursor-pointer"
                        >
                          Aplicar
                        </button>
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
                        <div className="h-11 flex items-center">
                          <PurchaseUnitButton
                            testId={`scan-unit-btn-${ln.lineNumber}`}
                            levels={ln.packagingLevels}
                            presentationName={ln.presentationName}
                            conversionFactor={ln.conversionFactor}
                            baseUnitLabel={baseUnitLabel}
                            isOpen={isPkgOpen}
                            alertSeverity={isMatched ? apiAlert?.severity : 'NONE'}
                            onToggle={() =>
                              setExpandedPackagingLineKey(isPkgOpen ? null : ln.lineKey)
                            }
                          />
                        </div>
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
                        {Math.abs(ln.unitCost - ln.printedUnitCost) >= 0.005 && (
                          <p
                            data-testid={`scan-printed-cost-${ln.lineNumber}`}
                            className="mt-1 text-xs text-nx-ink-2 font-mono tabular-nums"
                          >
                            En la factura: {formatCurrency(ln.printedUnitCost, displayCurrency)}
                          </p>
                        )}
                        {/* 452c: Descuento por línea (precio lista, descuento, final) */}
                        {((ln.lineDiscountPct != null && ln.lineDiscountPct > 0) ||
                          (ln.lineDiscountAmount != null && ln.lineDiscountAmount > 0)) && (
                          <p
                            data-testid={`scan-line-discount-${ln.lineNumber}`}
                            className="mt-1 text-xs text-emerald-800 dark:text-emerald-300 font-mono tabular-nums"
                          >
                            {ln.grossUnitCost != null
                              ? `Lista ${formatCurrency(ln.grossUnitCost, displayCurrency)} · `
                              : ''}
                            Desc.{' '}
                            {ln.lineDiscountPct != null && ln.lineDiscountPct > 0
                              ? `−${round2(ln.lineDiscountPct)} %`
                              : `−${formatCurrency(ln.lineDiscountAmount || 0, displayCurrency)}`}
                          </p>
                        )}
                        {/* 452c: Costo final con descuento general repartido */}
                        {(() => {
                          if (scanFinancials.discountAmount <= 0) return null;
                          const lineIdx = draft.lines.findIndex((x) => x.lineKey === ln.lineKey);
                          const finLine = lineIdx >= 0 ? scanFinancials.lines[lineIdx] : null;
                          if (!finLine || Math.abs(finLine.finalUnitCost - ln.unitCost) < 0.005) {
                            return null;
                          }
                          return (
                            <p
                              data-testid={`scan-line-net-after-general-disc-${ln.lineNumber}`}
                              className="mt-1 text-xs text-emerald-800 dark:text-emerald-300 font-mono tabular-nums"
                            >
                              Con desc. general:{' '}
                              {formatCurrency(finLine.finalUnitCost, displayCurrency)}
                            </p>
                          );
                        })()}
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
                          {baseUnitsBreakdown && (
                            <span
                              data-testid={`scan-line-base-units-${ln.lineNumber}`}
                              className="text-xs text-nx-ink-2 block break-words"
                            >
                              {baseUnitsBreakdown}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Editor de niveles inline (disponible siempre, con o sin producto asignado) */}
                    {isPkgOpen && (
                      <PurchasePackagingEditor
                        testId={`scan-packaging-editor-${ln.lineNumber}`}
                        editorKey={ln.lineKey}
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
                                    packagingAlert: null,
                                    packagingTouchedByUser: true,
                                    lineEditedForCheck: true,
                                  }
                                : curr,
                            ),
                          }));
                        }}
                        onClose={() => setExpandedPackagingLineKey(null)}
                      />
                    )}

                    {/* 392c: Alerta roja de revisión de línea (LINE_TOTAL_MISMATCH / COST_OUTLIER) */}
                    {isLineCheckFlagged && lineCheck?.message && (
                      <div
                        data-testid={`scan-line-check-error-${ln.lineNumber}`}
                        className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-800/70 text-red-900 dark:text-red-200 flex items-start gap-2 text-xs"
                      >
                        <WarningCircle
                          size={16}
                          weight="fill"
                          className="text-red-600 dark:text-red-300 shrink-0 mt-0.5"
                        />
                        <span className="break-words font-medium">{lineCheck.message}</span>
                      </div>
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

        {/* 452c: Resumen financiero de la factura (Subtotal, Descuento, IVA, Total a pagar y Costo en inventario) */}
        {draft.lines.length > 0 && (
          <div
            data-testid="scan-financial-summary-card"
            className="p-3.5 sm:p-4 rounded-2xl border border-nx-border-strong bg-nx-surface-2/70 space-y-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-nx-ink">Totales de la factura</span>
              <button
                type="button"
                data-testid="scan-toggle-totals-editor-btn"
                onClick={() => setShowHeaderTotalsEditor((v) => !v)}
                className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
              >
                {showHeaderTotalsEditor ? 'Cerrar edición' : 'Editar totales de factura'}
              </button>
            </div>

            {showHeaderTotalsEditor && (
              <div
                data-testid="scan-header-totals-editor"
                className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-1 pb-2 border-b border-nx-border"
              >
                <div>
                  <label
                    htmlFor="scan-fin-subtotal"
                    className="block text-nx-ink-2 font-medium mb-1"
                  >
                    Subtotal (sin IVA)
                  </label>
                  <input
                    id="scan-fin-subtotal"
                    type="number"
                    step="0.01"
                    min="0"
                    value={
                      draft.headerSubtotal != null
                        ? String(draft.headerSubtotal)
                        : String(scanFinancials.subtotal)
                    }
                    onChange={(e) => {
                      const n = parseFloat(e.target.value.replace(',', '.'));
                      onChangeDraft((prev) => ({
                        ...prev,
                        headerSubtotal: Number.isFinite(n) && n >= 0 ? round2(n) : 0,
                        headerEditedManually: true,
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="scan-fin-discount"
                    className="block text-nx-ink-2 font-medium mb-1"
                  >
                    Descuento general
                  </label>
                  <input
                    id="scan-fin-discount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={String(draft.headerDiscountAmount)}
                    onChange={(e) => {
                      const n = parseFloat(e.target.value.replace(',', '.'));
                      const safeDisc = Number.isFinite(n) && n >= 0 ? round2(n) : 0;
                      onChangeDraft((prev) => ({
                        ...prev,
                        headerDiscountAmount: safeDisc,
                        headerDiscountPct:
                          safeDisc > 0 && scanFinancials.subtotal > 0
                            ? round4((safeDisc / scanFinancials.subtotal) * 100)
                            : null,
                        headerEditedManually: true,
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="scan-fin-tax"
                    className="block text-nx-ink-2 font-medium mb-1"
                  >
                    IVA
                  </label>
                  <input
                    id="scan-fin-tax"
                    type="number"
                    step="0.01"
                    min="0"
                    value={String(draft.headerTaxAmount)}
                    onChange={(e) => {
                      const n = parseFloat(e.target.value.replace(',', '.'));
                      onChangeDraft((prev) => ({
                        ...prev,
                        headerTaxAmount: Number.isFinite(n) && n >= 0 ? round2(n) : 0,
                        headerEditedManually: true,
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="scan-fin-total"
                    className="block text-nx-ink-2 font-medium mb-1"
                  >
                    Total a pagar
                  </label>
                  <input
                    id="scan-fin-total"
                    type="number"
                    step="0.01"
                    min="0"
                    value={
                      draft.headerPrintedTotal != null
                        ? String(draft.headerPrintedTotal)
                        : String(scanFinancials.invoiceTotal)
                    }
                    onChange={(e) => {
                      const n = parseFloat(e.target.value.replace(',', '.'));
                      onChangeDraft((prev) => ({
                        ...prev,
                        headerPrintedTotal: Number.isFinite(n) && n >= 0 ? round2(n) : 0,
                        headerEditedManually: true,
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono font-bold text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-nx-ink-2">Subtotal</span>
                <span data-testid="scan-summary-subtotal" className="font-mono text-nx-ink">
                  {formatCurrency(scanFinancials.subtotal, displayCurrency)}
                </span>
              </div>
              {scanFinancials.discountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-800 dark:text-emerald-300">
                  <span>
                    Descuento
                    {scanFinancials.discountPct != null
                      ? ` (${round2(scanFinancials.discountPct)} %)`
                      : ''}
                  </span>
                  <span data-testid="scan-summary-discount" className="font-mono">
                    −{formatCurrency(scanFinancials.discountAmount, displayCurrency)}
                  </span>
                </div>
              )}
              {scanFinancials.taxAmount > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-nx-ink-2">
                    IVA
                    {scanFinancials.taxRate != null
                      ? ` (${round2(scanFinancials.taxRate * 100)} %)`
                      : ''}
                  </span>
                  <span data-testid="scan-summary-tax" className="font-mono text-nx-ink">
                    {formatCurrency(scanFinancials.taxAmount, displayCurrency)}
                  </span>
                </div>
              )}
              <div className="pt-1.5 border-t border-nx-border flex items-center justify-between">
                <span className="font-bold text-nx-ink text-sm">Total a pagar</span>
                <span
                  data-testid="scan-summary-total-to-pay"
                  className="font-mono font-bold text-nx-ink text-sm"
                >
                  {formatCurrency(scanFinancials.invoiceTotal, displayCurrency)}
                </span>
              </div>
              <div className="flex items-center justify-between text-nx-ink-2 pt-0.5">
                <span>
                  Costo que entra al inventario (
                  {confirmedNoTax || effectiveTaxOrigin === 'NO_TAX'
                    ? 'sin IVA'
                    : scanFinancials.costIncludesTax
                      ? 'con IVA'
                      : 'sin IVA'}
                  )
                </span>
                <span data-testid="scan-summary-inventory-cost" className="font-mono">
                  {formatCurrency(scanFinancials.inventoryCostTotal, displayCurrency)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer fijo: solo "Volver" y "Registrar compra" */}
      <div className="px-4 sm:px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          {registerDisabledReason ? (
            <p
              data-testid={
                unresolvedCount > 0
                  ? 'scan-footer-pending'
                  : isTaxDecisionPending
                    ? 'scan-footer-tax-pending'
                    : 'scan-footer-disabled-reason'
              }
              className={`text-xs font-semibold ${
                unresolvedCount > 0
                  ? 'text-red-700 dark:text-red-300'
                  : 'text-amber-800 dark:text-amber-300'
              }`}
            >
              {registerDisabledReason}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs text-nx-ink-2">
              <span>
                Total a pagar:{' '}
                <strong
                  data-testid="scan-footer-total-to-pay"
                  className="font-mono text-nx-ink"
                >
                  {formatCurrency(scanFinancials.invoiceTotal, displayCurrency)}
                </strong>
              </span>
              <span
                data-testid="scan-footer-tax-badge"
                className="px-2 py-0.5 rounded-md bg-nx-surface border border-nx-border-strong text-nx-ink font-medium"
              >
                {confirmedNoTax || effectiveTaxOrigin === 'NO_TAX'
                  ? 'Factura sin IVA'
                  : draft.costMode === 'WITH_TAX'
                    ? 'Costos con IVA'
                    : 'Costos sin IVA'}
              </span>
            </div>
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
            data-testid="scan-review-register-btn"
            disabled={
              isSubmitting ||
              isRematching ||
              draft.lines.length === 0 ||
              unresolvedCount > 0 ||
              Boolean(
                registerDisabledReason && !isTaxDecisionPending,
              )
            }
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

      {/* 391c: Confirmación al cambiar modo de costo cuando hay líneas editadas a mano */}
      {costModeConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cost-mode-confirm-title"
          data-testid="cost-mode-confirm-modal"
          className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Warning size={22} weight="fill" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h4
                      id="cost-mode-confirm-title"
                      className="text-sm font-bold text-nx-ink"
                    >
                      {costModeConfirm.kind === 'TAX_ORIGIN'
                        ? 'Cambiar opción de IVA'
                        : 'Cambiar modo de costo'}
                    </h4>
                    <p className="text-xs text-nx-ink-2 break-words">
                      Editaste el costo a mano en{' '}
                      {costModeConfirm.editedCount === 1
                        ? '1 línea'
                        : `${costModeConfirm.editedCount} líneas`}
                      .{' '}
                      {costModeConfirm.kind === 'TAX_ORIGIN'
                        ? '¿Querés reemplazar también esos costos al cambiar la opción de IVA?'
                        : '¿Querés reemplazar también esos costos al cambiar de modo?'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cancelar cambio"
                  onClick={() => setCostModeConfirm(null)}
                  className="w-9 h-9 rounded-xl hover:bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink shrink-0 cursor-pointer"
                >
                  <X size={18} weight="bold" />
                </button>
              </div>
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                data-testid="cost-mode-keep-edited-btn"
                onClick={() => {
                  const target = costModeConfirm;
                  setCostModeConfirm(null);
                  if (target.kind === 'TAX_ORIGIN') {
                    applyTaxOriginChange(target.nextOrigin, false);
                  } else {
                    applyCostModeChange(target.nextMode, false);
                  }
                }}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink cursor-pointer"
              >
                Mantener los editados
              </button>
              <button
                type="button"
                data-testid="cost-mode-replace-all-btn"
                onClick={() => {
                  const target = costModeConfirm;
                  setCostModeConfirm(null);
                  if (target.kind === 'TAX_ORIGIN') {
                    applyTaxOriginChange(target.nextOrigin, true);
                  } else {
                    applyCostModeChange(target.nextMode, true);
                  }
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                Sí, reemplazar todos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 392c: Confirmación al registrar compra con líneas marcadas (descuadre / costo fuera de lo normal) */}
      {flaggedLinesConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="flagged-lines-confirm-title"
          data-testid="flagged-lines-confirm-modal"
          className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 flex items-center justify-center shrink-0">
                  <Warning size={22} weight="fill" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h4
                    id="flagged-lines-confirm-title"
                    className="text-sm font-bold text-nx-ink"
                  >
                    Revisar antes de registrar
                  </h4>
                  <p className="text-xs text-nx-ink-2 break-words">
                    {flaggedLinesConfirm.hasMismatch
                      ? `Hay ${
                          flaggedLinesConfirm.count === 1
                            ? '1 línea'
                            : `${flaggedLinesConfirm.count} líneas`
                        } con el total distinto a la factura. ¿Registrar igual?`
                      : `Hay ${
                          flaggedLinesConfirm.count === 1
                            ? '1 línea'
                            : `${flaggedLinesConfirm.count} líneas`
                        } con un costo fuera de lo normal. ¿Registrar igual?`}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                data-testid="flagged-lines-review-btn"
                onClick={() => {
                  const first = flaggedLines[0];
                  setFlaggedLinesConfirm(null);
                  if (first) scrollToLineNumber(first.lineNumber);
                }}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink cursor-pointer"
              >
                Revisar líneas
              </button>
              <button
                type="button"
                data-testid="flagged-lines-confirm-submit-btn"
                onClick={() => {
                  setFlaggedLinesConfirm(null);
                  if (linesWithReviewAlerts.length > 0) {
                    setReviewAlertsModalOpen(true);
                  } else {
                    setShortConfirmModalOpen(true);
                  }
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Registrar igual
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 452c: Confirmación explícita al tocar "Usar el total calculado" (muestra ambas cifras) */}
      {useCalcTotalConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="use-calculated-total-confirm-modal"
          className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Warning size={22} weight="fill" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h4 className="text-sm font-bold text-nx-ink">
                    ¿Reemplazar el total impreso por el calculado?
                  </h4>
                  <p className="text-xs text-nx-ink-2">
                    Revisá ambas cifras antes de confirmar. Si la factura incluye flete u otro
                    cargo, no lo apliques automáticamente.
                  </p>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border space-y-1.5 font-mono">
                <div className="flex items-center justify-between">
                  <span className="font-sans text-nx-ink-2">Total impreso en factura:</span>
                  <span className="text-nx-ink font-semibold">
                    {formatCurrency(useCalcTotalConfirm.printedTotal, displayCurrency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans text-nx-ink-2">Total calculado con las líneas:</span>
                  <span className="text-nx-ink font-bold">
                    {formatCurrency(useCalcTotalConfirm.calculatedTotal, displayCurrency)}
                  </span>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setUseCalcTotalConfirm(null)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-testid="confirm-use-calculated-total-btn"
                onClick={() => {
                  const target = useCalcTotalConfirm;
                  setUseCalcTotalConfirm(null);
                  onChangeDraft((prev) => ({
                    ...prev,
                    headerSubtotal: target.calculatedSubtotal,
                    headerTaxAmount: target.calculatedTax,
                    headerPrintedTotal: target.calculatedTotal,
                    headerEditedManually: true,
                  }));
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                Sí, usar el total calculado
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 452c (HACER D.1 y D.2): Revisión de alertas antes de registrar */}
      {reviewAlertsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="scan-review-alerts-modal"
          className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-nx-border flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Warning size={22} weight="fill" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-nx-ink">
                    Revisá {linesWithReviewAlerts.length}{' '}
                    {linesWithReviewAlerts.length === 1 ? 'producto' : 'productos'} antes de
                    registrar
                  </h4>
                  <p className="text-xs text-nx-ink-2 mt-0.5">
                    Confirmá si el producto elegido es correcto o cambialo antes de guardar.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar revisión"
                onClick={() => setReviewAlertsModalOpen(false)}
                className="w-9 h-9 rounded-xl hover:bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink shrink-0 cursor-pointer"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1 text-xs">
              {linesWithReviewAlerts.map(({ line, alerts }) => {
                const isBlocking = alerts.some((a) =>
                  BLOCKING_REVIEW_ALERT_CODES.has(String(a.code)),
                );
                const isApproved = Boolean(approvedAlertLines[line.lineKey]);
                return (
                  <div
                    key={line.lineKey}
                    data-testid={`review-alert-item-${line.lineNumber}`}
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      isApproved
                        ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/25'
                        : isBlocking
                          ? 'border-amber-400 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/30'
                          : 'border-nx-border-strong bg-nx-surface-2/60'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <p className="text-nx-ink-2">
                        Factura (línea {line.lineNumber}):{' '}
                        <strong className="text-nx-ink">{line.description}</strong>
                      </p>
                      <p className="text-nx-ink-2">
                        Producto elegido:{' '}
                        <strong className="text-nx-ink">{line.productName}</strong>
                      </p>
                    </div>
                    <ul className="space-y-1">
                      {alerts.map((al, aIdx) => (
                        <li
                          key={`${al.code}-${aIdx}`}
                          className="text-amber-950 dark:text-amber-200 font-medium break-words"
                        >
                          • {al.message}
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        data-testid={`review-alert-change-${line.lineNumber}`}
                        onClick={() => {
                          setReviewAlertsModalOpen(false);
                          setSearchingLineKey(line.lineKey);
                          setLineSearchQuery('');
                          scrollToLineNumber(line.lineNumber);
                        }}
                        className="min-h-[38px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink cursor-pointer"
                      >
                        Cambiar
                      </button>
                      <button
                        type="button"
                        data-testid={`review-alert-approve-${line.lineNumber}`}
                        onClick={() =>
                          setApprovedAlertLines((prev) => ({
                            ...prev,
                            [line.lineKey]: !prev[line.lineKey],
                          }))
                        }
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          isApproved
                            ? 'bg-emerald-600 text-white'
                            : 'border border-emerald-400 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                        }`}
                      >
                        <Check size={14} weight="bold" />
                        <span>{isApproved ? 'Confirmado' : 'Es correcto'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-between gap-2 shrink-0">
              <p className="text-xs text-nx-ink-2">
                {hasUnapprovedBlockingAlerts
                  ? 'Confirmá o cambiá las líneas marcadas antes de registrar.'
                  : 'Listo para registrar la compra.'}
              </p>
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setReviewAlertsModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
                >
                  Volver
                </button>
                <button
                  type="button"
                  data-testid="review-alerts-continue-btn"
                  disabled={hasUnapprovedBlockingAlerts}
                  onClick={() => {
                    setReviewAlertsModalOpen(false);
                    proceedAfterPrimaryConfirm();
                  }}
                  className="min-h-[42px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Registrar compra
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 452c (HACER D.3): Confirmación corta cuando no hay alertas */}
      {shortConfirmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="scan-short-confirm-modal"
          className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                  <Truck size={22} weight="duotone" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-nx-ink">
                    Confirmar registro de compra
                  </h4>
                  <p className="text-xs text-nx-ink-2 mt-0.5">
                    Revisá los datos principales antes de ingresar el stock.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-nx-ink-2">Proveedor:</span>
                  <strong className="text-nx-ink text-right break-words">
                    {selectedSupplierName || 'Sin proveedor'}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-nx-ink-2">N.º de factura:</span>
                  <strong className="font-mono text-nx-ink">
                    {draft.invoiceNumber.trim() || 'Sin número'}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-nx-ink-2">Productos:</span>
                  <strong className="font-mono text-nx-ink">
                    {draft.lines.length} {draft.lines.length === 1 ? 'línea' : 'líneas'}
                  </strong>
                </div>
                <div className="pt-1.5 border-t border-nx-border flex items-center justify-between gap-2">
                  <span className="font-bold text-nx-ink">Total a pagar:</span>
                  <strong className="font-mono text-sm text-nx-ink">
                    {formatCurrency(scanFinancials.invoiceTotal, displayCurrency)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShortConfirmModalOpen(false)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                data-testid="scan-short-confirm-submit-btn"
                onClick={() => {
                  setShortConfirmModalOpen(false);
                  proceedAfterPrimaryConfirm();
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                Confirmar y registrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 452c (HACER D.4 + OK #4): Confirmación aparte para factura repetida (solo así se envía force: true) */}
      {duplicateInvoiceConfirmOpen && liveDuplicateInvoice && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="scan-duplicate-invoice-confirm-modal"
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-amber-400 dark:border-amber-700 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Warning size={22} weight="fill" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h4 className="text-sm font-bold text-nx-ink">
                    Esta factura ya está registrada
                  </h4>
                  <p className="text-xs text-nx-ink-2 leading-relaxed">
                    Ya existe la factura{' '}
                    <strong className="font-mono text-nx-ink">
                      {liveDuplicateInvoice.invoiceNumber}
                    </strong>{' '}
                    de este proveedor ({formatManaguaDate(liveDuplicateInvoice.date)} ·{' '}
                    <span className="font-mono font-semibold text-nx-ink">
                      {formatCurrency(
                        Number(liveDuplicateInvoice.total || 0),
                        displayCurrency,
                      )}
                    </span>
                    ). Si la registrás otra vez, el inventario se va a duplicar.
                  </p>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDuplicateInvoiceConfirmOpen(false)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-testid="scan-duplicate-invoice-force-btn"
                onClick={() => {
                  setDuplicateInvoiceConfirmOpen(false);
                  onSubmit({ forceDuplicate: true });
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
              >
                Sí, registrar de todos modos
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
};
