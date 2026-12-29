import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Truck,
  Trash,
  MagnifyingGlass,
  WarningCircle,
  Package,
  Plus,
  CheckCircle,
  CalendarBlank,
  Camera,
  FileText,
  FilePdf,
  Sparkle,
  ArrowsClockwise,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { BarcodeScanButton } from '../common/BarcodeScanButton';
import {
  barcodesMatchEquivalent,
  lookupProductByBarcodeViaApi,
} from '../../utils/barcodeMatching';
import {
  type PosPurchase,
  type PosProductItem,
  type PosSupplier,
  type PosCategory,
  type PosSettingsData,
  type AiInvoiceScanErrorPayload,
  type PackagingSaveMode,
  type PurchasePriceSuggestions,
  type PurchasePriceSuggestionItem,
  type ApplyPurchasePresentationUpdateInput,
  createPosPurchase,
  previewPosPurchasePriceSuggestions,
  fetchPosPurchasePackagingSuggestions,
  applyPosPurchasePriceUpdates,
  scanPosPurchaseInvoice,
  getPosSuppliers,
  getPosProducts,
  getPosCategories,
  getMyBusiness,
  getPosSettings,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { usePosWebDevice } from '../../hooks/usePosWebDevice';
import {
  formatManaguaDate,
  formatManaguaDateTime,
  getManaguaTodayYMD,
} from '../../utils/dateManagua';
import { formatCalendarDate } from '../../utils/batchExpiry';
import { formatCurrency, formatQuantity } from '../../utils/formatters';
import { extractApiErrorMessage, generateIdempotencyKey } from '../../utils/productCost';
import { resolveSaleUnitsConfig } from '../../utils/presentationHelpers';
import {
  type EditablePackagingLevel,
  buildEditableLevelsFromProposal,
  computeBaseUnitCost,
  computeBaseUnitsTotal,
  formatLineBaseUnitsBreakdown,
  pluralizeUnitLabel,
  resolveBaseUnitLabel,
  roundFactor,
  serializePackagingLevelsForApi,
  shouldAutoApplyPackagingProposal,
} from '../../utils/packagingLevels';
import {
  PurchasePackagingEditor,
  PurchaseUnitButton,
} from './PurchasePackagingEditor';
import { SupplierModal } from '../pos/inventory/SupplierModal';
import { ProductModal, type ProductQuickCreateDraft } from '../pos/inventory/ProductModal';
import {
  InvoiceScanReview,
  buildScanReviewDraft,
  isConfirmedNoTaxInvoice,
  isScanTaxDecisionPending,
  resolveEffectiveScanTaxRate,
  type ScanReviewDraft,
  type ScanReviewLine,
} from './InvoiceScanReview';
import {
  computePurchaseFinancialSummary,
  normalizeTaxRateDecimal,
  round2,
  round4,
} from '../../utils/purchaseFinancials';

const ALLOWED_SCAN_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const ALLOWED_SCAN_EXT_REGEX = /\.(jpe?g|png|webp|pdf)$/i;
const MAX_SCAN_FILES = 6;
const MAX_SCAN_FILE_BYTES = 10 * 1024 * 1024;
const MAX_SCAN_TOTAL_BYTES = 12 * 1024 * 1024;
const SCAN_SLOW_NOTICE_MS = 20000;
const BIG_COST_CHANGE_PCT = 50;

interface ScanPageItem {
  id: string;
  file: File;
  previewUrl: string | null;
}

const isInvoicePdfFile = (file: File): boolean => {
  const mime = String(file.type || '').toLowerCase();
  const nameLower = String(file.name || '').toLowerCase();
  return mime === 'application/pdf' || nameLower.endsWith('.pdf');
};

const formatInvoiceFileSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const validateInvoiceFile = (file: File): string | null => {
  if (!file) {
    return 'Seleccioná un archivo de factura (JPG, PNG, WEBP o PDF).';
  }
  const mime = String(file.type || '').toLowerCase();
  const validMime = mime ? ALLOWED_SCAN_MIME_TYPES.has(mime) : false;
  const validExt = ALLOWED_SCAN_EXT_REGEX.test(file.name || '');

  if (!validMime && !validExt) {
    return 'Formato no soportado. Subí una foto JPG, PNG, WEBP o un archivo PDF.';
  }
  if (file.size > MAX_SCAN_FILE_BYTES) {
    return 'El archivo supera el límite de 10 MB.';
  }
  if (file.size <= 0) {
    return 'El archivo está vacío.';
  }
  return null;
};

const validateInvoiceFilesBatch = (
  existingFiles: File[],
  incomingFiles: File[],
): string | null => {
  if (!incomingFiles || incomingFiles.length === 0) {
    return 'Seleccioná al menos un archivo (JPG, PNG, WEBP o PDF).';
  }
  if (existingFiles.length + incomingFiles.length > MAX_SCAN_FILES) {
    return `Podés subir hasta ${MAX_SCAN_FILES} páginas por factura.`;
  }
  for (const file of incomingFiles) {
    const singleErr = validateInvoiceFile(file);
    if (singleErr) return singleErr;
  }
  const totalBytes = [...existingFiles, ...incomingFiles].reduce(
    (sum, f) => sum + (Number(f.size) || 0),
    0,
  );
  if (totalBytes > MAX_SCAN_TOTAL_BYTES) {
    return 'Los archivos juntos superan el límite total de 12 MB. Quitá alguno o reducí su tamaño.';
  }
  return null;
};

const SCAN_ERROR_MESSAGES_BY_CODE: Record<string, string> = {
  INVOICE_AI_UNAVAILABLE:
    'El servicio de lectura está con mucha demanda y no pudo leer la factura. Probá de nuevo en un minuto.',
  INVOICE_AI_TIMEOUT:
    'La lectura tardó más de lo normal. Probá de nuevo. Si la factura es muy larga, subí solo las páginas con los productos.',
  INVOICE_AI_RATE_LIMITED:
    'Se hicieron muchas lecturas seguidas. Esperá un minuto y probá de nuevo.',
  INVOICE_AI_MODEL_UNAVAILABLE:
    'La lectura con IA no está disponible por ahora. Podés registrar la compra a mano. Avisale a NEXOL.',
  INVOICE_AI_NOT_CONFIGURED:
    'La lectura con IA no está disponible por ahora. Podés registrar la compra a mano. Avisale a NEXOL.',
  INVOICE_AI_EMPTY_RESPONSE:
    'No se encontraron productos en la imagen. Revisá que la factura se vea completa y con buena luz, y probá de nuevo.',
};

const DEFAULT_RETRYABLE_SCAN_CODES = new Set([
  'INVOICE_AI_UNAVAILABLE',
  'INVOICE_AI_TIMEOUT',
  'INVOICE_AI_RATE_LIMITED',
  'INVOICE_AI_EMPTY_RESPONSE',
]);

interface ScanErrorState {
  message: string;
  detailLine: string | null;
  copyText: string | null;
  retryable: boolean;
}

interface ExpiredConfirmRow {
  key: string;
  productName: string;
  expiryDate: string;
}

interface PurchaseDraftItem {
  productId: string;
  productName: string;
  unit: string;
  previousCost: number | null;
  tracksBatches: boolean;
  presentationId: string | null;
  presentationName: string | null;
  conversionFactor: number;
  packagingLevels: EditablePackagingLevel[];
  packagingSaveMode: PackagingSaveMode;
  baseUnitLabel: string | null;
  quantityInput: string;
  quantity: number;
  unitCostInput: string;
  unitCost: number;
  subtotal: number;
  lotNumber: string;
  expiryDate: string;
}

interface PendingPresentationPriceUpdate {
  productId: string;
  presentationId: string | null;
  name: string;
  newPrice: number;
  sellEnabled: boolean;
}

interface FactorChangeConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  targetProductId: string | null;
  targetPresentationId: string | null;
  presentationName: string;
  retryOpts?: {
    forceDuplicate?: boolean;
    bypassExpiredConfirm?: boolean;
    priceAction?: 'KEEP_ALL' | 'SELECTED';
    selectedPriceOverrides?: Record<string, number>;
    selectedPresentationUpdates?: PendingPresentationPriceUpdate[];
  };
}

export interface CreatePurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newPurchase: PosPurchase) => void;
  onViewPurchase?: (purchaseId: string) => void;
  currency?: string;
}

const isBarcodeLikeQuery = (raw: string): boolean => {
  const q = raw.trim();
  return q.length >= 4 && !/\s/.test(q) && /^[A-Za-z0-9\-]+$/.test(q) && /\d/.test(q);
};

export const CreatePurchaseModal: React.FC<CreatePurchaseModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onViewPurchase,
  currency = 'NIO',
}) => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { deviceId, deviceSecret } = usePosWebDevice(isOpen);

  const [supplierId, setSupplierId] = useState<string>('');
  const [invoiceNumber, setInvoiceNumber] = useState<string>('');
  const [purchaseDate, setPurchaseDate] = useState<string>(getManaguaTodayYMD());
  const [notes, setNotes] = useState<string>('');
  const [items, setItems] = useState<PurchaseDraftItem[]>([]);

  // Búsqueda y agregado de productos
  const [productSearch, setProductSearch] = useState('');
  const [isSearchingProduct, setIsSearchingProduct] = useState(false);
  const [sessionSuppliers, setSessionSuppliers] = useState<PosSupplier[]>([]);
  const [sessionProducts, setSessionProducts] = useState<PosProductItem[]>([]);

  // Submodales de alta rápida (se mantienen sobre este modal sin perder la compra en curso)
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [quickSupplierInitialName, setQuickSupplierInitialName] = useState('');
  const [quickSupplierInitialTaxId, setQuickSupplierInitialTaxId] = useState('');
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [quickProductInitialName, setQuickProductInitialName] = useState('');
  const [quickProductInitialBarcode, setQuickProductInitialBarcode] = useState('');
  const [quickProductInitialSku, setQuickProductInitialSku] = useState('');
  const [quickProductInitialUnit, setQuickProductInitialUnit] = useState<string | undefined>(
    undefined,
  );
  const [quickProductInitialCost, setQuickProductInitialCost] = useState<string | number>('');
  const [creatingProductForLineKey, setCreatingProductForLineKey] = useState<string | null>(
    null,
  );
  const scanCreateDraftsRef = useRef<Map<string, ProductQuickCreateDraft>>(new Map());

  // Lectura de factura con IA (paso en memoria; nunca se persiste)
  const [step, setStep] = useState<'manual' | 'scan_review'>('manual');
  const [scanDraft, setScanDraft] = useState<ScanReviewDraft | null>(null);
  const [scanPages, setScanPages] = useState<ScanPageItem[]>([]);
  const [isMultiPageMode, setIsMultiPageMode] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanSlowWarning, setScanSlowWarning] = useState(false);
  const [scanError, setScanError] = useState<ScanErrorState | null>(null);
  const [copiedScanDetail, setCopiedScanDetail] = useState(false);
  const [aiDisabledByServer, setAiDisabledByServer] = useState(false);

  // Confirmaciones y estado de envío
  const [expiredItemsToConfirm, setExpiredItemsToConfirm] = useState<ExpiredConfirmRow[] | null>(
    null,
  );
  const [duplicateConfirmMessage, setDuplicateConfirmMessage] = useState<string | null>(null);
  const [factorChangeConfirm, setFactorChangeConfirm] =
    useState<FactorChangeConfirmState | null>(null);
  const [priceSuggestionsModal, setPriceSuggestionsModal] =
    useState<PurchasePriceSuggestions | null>(null);
  const [selectedSuggestionIds, setSelectedSuggestionIds] = useState<Record<string, boolean>>({});
  const [presentationPriceDrafts, setPresentationPriceDrafts] = useState<
    Record<string, Record<string, { priceText: string; sellEnabled: boolean }>>
  >({});
  const [presPriceError, setPresPriceError] = useState<string | null>(null);
  const [expandedManualPkgProductId, setExpandedManualPkgProductId] = useState<string | null>(
    null,
  );
  const [isLoadingPricePreview, setIsLoadingPricePreview] = useState(false);
  const [savedPurchase, setSavedPurchase] = useState<PosPurchase | null>(null);

  // 452c (HACER A.6): Sección opcional colapsada "IVA y descuento de la factura" en compra manual
  const [manualFinOpen, setManualFinOpen] = useState(false);
  const [manualDiscountMode, setManualDiscountMode] = useState<'PCT' | 'AMOUNT'>('PCT');
  const [manualDiscountStr, setManualDiscountStr] = useState('');
  const [manualTaxRateStr, setManualTaxRateStr] = useState('');
  const [manualTaxAmountStr, setManualTaxAmountStr] = useState('');
  const [manualTaxEditedManually, setManualTaxEditedManually] = useState(false);
  const [manualCostIncludesTax, setManualCostIncludesTax] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const loadingPricePreviewRef = useRef(false);
  const lastPriceDecisionRef = useRef<{
    priceAction?: 'KEEP_ALL' | 'SELECTED';
    selectedPriceOverrides?: Record<string, number>;
    selectedPresentationUpdates?: PendingPresentationPriceUpdate[];
  }>({});
  const idempotencyKeyRef = useRef<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const scanPagesRef = useRef<ScanPageItem[]>([]);
  const lastScanFilesRef = useRef<File[]>([]);
  const scanAbortRef = useRef<AbortController | null>(null);
  const scanSlowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const todayYMD = getManaguaTodayYMD();

  const { data: fetchedSuppliers = [] } = useQuery<PosSupplier[]>({
    queryKey: ['pos', 'suppliers'],
    queryFn: () => getPosSuppliers(),
    enabled: isOpen,
    staleTime: 60000,
  });

  const { data: fetchedProducts = [] } = useQuery<PosProductItem[]>({
    queryKey: ['pos', 'products', 'purchase-selector'],
    queryFn: () => getPosProducts({ isActive: true }),
    enabled: isOpen,
    staleTime: 30000,
  });

  const { data: categories = [] } = useQuery<PosCategory[]>({
    queryKey: ['pos', 'categories'],
    queryFn: () => getPosCategories(),
    enabled: isOpen,
    staleTime: 60000,
  });

  const { data: business } = useQuery<any>({
    queryKey: ['business', 'me'],
    queryFn: () => getMyBusiness(),
    enabled: isOpen,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: posSettings } = useQuery<PosSettingsData | null>({
    queryKey: ['pos', 'settings'],
    queryFn: () => getPosSettings(),
    enabled: isOpen,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const businessTracksBatches = Boolean(
    business?.tracksBatches ?? (user as any)?.business?.tracksBatches,
  );
  const businessTaxRate =
    (posSettings as any)?.taxRate ??
    (business as any)?.taxRate ??
    (user as any)?.business?.taxRate ??
    null;

  const saleUnitsConfig = useMemo(
    () =>
      resolveSaleUnitsConfig({
        settingsSaleUnits: (posSettings as any)?.saleUnits,
        businessSaleUnits: (business as any)?.saleUnits,
        currentBusinessId: user?.businessId,
        industryCode: (business as any)?.industry?.code ?? (user as any)?.business?.industry?.code,
        industryName: (business as any)?.industry?.name ?? (user as any)?.business?.industry?.name,
        businessType: (business as any)?.businessType,
        posVertical: (business as any)?.posVertical,
      }),
    [posSettings, business, user?.businessId, user?.business],
  );

  const userRole = String(user?.role || '').toUpperCase();
  const canRoleScanInvoice = userRole === 'ENCARGADO' || userRole === 'SUPERADMIN';
  const rawAiInvoiceScanEnabled =
    posSettings?.aiInvoiceScanEnabled ??
    posSettings?.ai_invoice_scan_enabled ??
    business?.aiInvoiceScanEnabled ??
    business?.ai_invoice_scan_enabled ??
    false;
  const canScanInvoice =
    canRoleScanInvoice && Boolean(rawAiInvoiceScanEnabled) && !aiDisabledByServer;

  const suppliers = useMemo(() => {
    const map = new Map<string, PosSupplier>();
    for (const s of fetchedSuppliers) map.set(s.id, s);
    for (const s of sessionSuppliers) map.set(s.id, s);
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [fetchedSuppliers, sessionSuppliers]);

  const allProducts = useMemo(() => {
    const map = new Map<string, PosProductItem>();
    for (const p of fetchedProducts) map.set(p.id, p);
    for (const p of sessionProducts) map.set(p.id, p);
    return Array.from(map.values());
  }, [fetchedProducts, sessionProducts]);

  const clearScanTimersAndAbort = () => {
    if (scanSlowTimerRef.current) {
      clearTimeout(scanSlowTimerRef.current);
      scanSlowTimerRef.current = null;
    }
    if (copiedTimerRef.current) {
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
    if (scanAbortRef.current) {
      scanAbortRef.current.abort();
      scanAbortRef.current = null;
    }
  };

  const revokeAllScanPagePreviews = () => {
    for (const p of scanPagesRef.current) {
      if (p.previewUrl) {
        try {
          URL.revokeObjectURL(p.previewUrl);
        } catch {
          // Ignorar errores de revocación
        }
      }
    }
    scanPagesRef.current = [];
  };

  const clearScanState = () => {
    clearScanTimersAndAbort();
    revokeAllScanPagePreviews();
    lastScanFilesRef.current = [];
    setScanPages([]);
    setIsMultiPageMode(false);
    setIsDraggingFile(false);
    setStep('manual');
    setScanDraft(null);
    setIsScanning(false);
    setScanSlowWarning(false);
    setScanError(null);
    setCopiedScanDetail(false);
    setCreatingProductForLineKey(null);
    setQuickSupplierInitialName('');
    setQuickSupplierInitialTaxId('');
    setQuickProductInitialCost('');
    setQuickProductInitialSku('');
    setQuickProductInitialUnit(undefined);
    scanCreateDraftsRef.current.clear();
  };

  const resetDraft = (generateNewKey: boolean) => {
    if (generateNewKey || !idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey('pur');
    }
    setSupplierId('');
    setInvoiceNumber('');
    setPurchaseDate(getManaguaTodayYMD());
    setNotes('');
    setItems([]);
    setProductSearch('');
    setIsSearchingProduct(false);
    setExpiredItemsToConfirm(null);
    setDuplicateConfirmMessage(null);
    setFactorChangeConfirm(null);
    setPriceSuggestionsModal(null);
    setSelectedSuggestionIds({});
    setPresentationPriceDrafts({});
    setPresPriceError(null);
    setExpandedManualPkgProductId(null);
    setIsLoadingPricePreview(false);
    loadingPricePreviewRef.current = false;
    lastPriceDecisionRef.current = {};
    setSavedPurchase(null);
    setErrorMsg(null);
    setManualFinOpen(false);
    setManualDiscountMode('PCT');
    setManualDiscountStr('');
    setManualTaxRateStr('');
    setManualTaxAmountStr('');
    setManualTaxEditedManually(false);
    setManualCostIncludesTax(false);
    clearScanState();
    submittingRef.current = false;
    setIsSubmitting(false);
  };

  useEffect(() => {
    if (isOpen) {
      setSessionSuppliers([]);
      setSessionProducts([]);
      setIsSupplierModalOpen(false);
      setIsProductModalOpen(false);
      setAiDisabledByServer(false);
      resetDraft(true);
    } else {
      clearScanState();
      idempotencyKeyRef.current = '';
      submittingRef.current = false;
    }
    return () => {
      clearScanTimersAndAbort();
      revokeAllScanPagePreviews();
    };
  }, [isOpen]);

  const filteredProducts = useMemo(() => {
    const term = productSearch.toLowerCase().trim();
    if (!term) return [];
    return allProducts
      .filter((p) => {
        if (p.isActive === false || p.type === 'SERVICE') return false;
        const nameMatch = (p.name || '').toLowerCase().includes(term);
        const barcodeMatch = (p.barcode || '').toLowerCase().includes(term);
        const skuMatch = (p.sku || '').toLowerCase().includes(term);
        return nameMatch || barcodeMatch || skuMatch;
      })
      .slice(0, 10);
  }, [allProducts, productSearch]);

  // 452c (HACER A.6): Resumen financiero opcional para compra manual (solo si el usuario lo abrió e ingresó IVA o descuento)
  const manualFinancialPreview = useMemo(() => {
    if (!manualFinOpen || items.length === 0) return null;
    const rawDisc = parseFloat(manualDiscountStr.replace(',', '.'));
    const validDisc = Number.isFinite(rawDisc) && rawDisc > 0 ? rawDisc : 0;
    const rawRatePct = parseFloat(manualTaxRateStr.replace(',', '.'));
    const rateDec =
      Number.isFinite(rawRatePct) && rawRatePct > 0
        ? normalizeTaxRateDecimal(rawRatePct)
        : null;
    const rawTaxManual = parseFloat(manualTaxAmountStr.replace(',', '.'));
    const validTaxManual =
      manualTaxEditedManually && Number.isFinite(rawTaxManual) && rawTaxManual >= 0
        ? round2(rawTaxManual)
        : null;

    // Calcular base sin IVA de las líneas manuales
    const rawLinesSum = round2(items.reduce((acc, it) => acc + round2(it.quantity * it.unitCost), 0));
    const linesExTax =
      manualCostIncludesTax && rateDec && rateDec > 0
        ? round2(rawLinesSum / (1 + rateDec))
        : rawLinesSum;
    const discAmt =
      manualDiscountMode === 'PCT'
        ? round2(linesExTax * (Math.min(100, validDisc) / 100))
        : round2(validDisc);
    const discPct =
      manualDiscountMode === 'PCT'
        ? validDisc > 0
          ? Math.min(100, validDisc)
          : null
        : discAmt > 0 && linesExTax > 0
          ? round4((discAmt / linesExTax) * 100)
          : null;
    const netSub = round2(Math.max(0, linesExTax - discAmt));
    const taxAmt =
      validTaxManual != null
        ? validTaxManual
        : rateDec && rateDec > 0
          ? round2(netSub * rateDec)
          : 0;

    const hasAnyValue = discAmt > 0 || taxAmt > 0;
    if (!hasAnyValue) return null;

    return computePurchaseFinancialSummary({
      lines: items.map((it) => ({
        quantity: it.quantity,
        unitCost: it.unitCost,
        conversionFactor: it.conversionFactor,
      })),
      subtotal: linesExTax,
      discountAmount: discAmt,
      discountPct: discPct,
      taxAmount: taxAmt,
      taxRate: rateDec,
      invoiceTotal: round2(netSub + taxAmt),
      costIncludesTax: manualCostIncludesTax,
      applyGeneralDiscountToItems: true,
    });
  }, [
    manualFinOpen,
    items,
    manualDiscountMode,
    manualDiscountStr,
    manualTaxRateStr,
    manualTaxAmountStr,
    manualTaxEditedManually,
    manualCostIncludesTax,
  ]);

  if (!isOpen) return null;

  const findExactCodeProduct = (rawQuery: string): PosProductItem | undefined => {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return undefined;
    return allProducts.find(
      (p) =>
        p.isActive !== false &&
        p.type !== 'SERVICE' &&
        (barcodesMatchEquivalent(p.barcode, rawQuery) ||
          (p.sku && p.sku.trim().toLowerCase() === q) ||
          (Array.isArray(p.presentations) &&
            p.presentations.some((pr) => barcodesMatchEquivalent(pr.barcode, rawQuery)))),
    );
  };

  const addOrIncrementProduct = (p: PosProductItem) => {
    const rawPrevCost =
      p.cost !== undefined && p.cost !== null ? Number(p.cost) : null;
    const prevCost =
      rawPrevCost !== null && Number.isFinite(rawPrevCost) ? rawPrevCost : null;
    const initialCost = prevCost !== null && prevCost >= 0 ? prevCost : 0;

    setItems((prev) => {
      const existing = prev.find((it) => it.productId === p.id);
      if (existing) {
        const nextQty = Number((existing.quantity + 1).toFixed(3));
        return prev.map((it) =>
          it.productId === p.id
            ? {
                ...it,
                quantity: nextQty,
                quantityInput: String(nextQty),
                subtotal: Number((nextQty * it.unitCost).toFixed(2)),
              }
            : it,
        );
      }

      return [
        ...prev,
        {
          productId: p.id,
          productName: p.name,
          unit: p.unit || 'UND',
          previousCost: prevCost,
          tracksBatches: Boolean(p.tracksBatches),
          presentationId: null,
          presentationName: null,
          conversionFactor: 1,
          packagingLevels: [],
          packagingSaveMode: 'PURCHASE_ONLY',
          baseUnitLabel: null,
          quantityInput: '1',
          quantity: 1,
          unitCostInput: prevCost !== null ? String(initialCost) : '',
          unitCost: initialCost,
          subtotal: Number(initialCost.toFixed(2)),
          lotNumber: '',
          expiryDate: '',
        },
      ];
    });

    // 390e / 401c: En compra manual, pedir propuesta de empaque y auto-aplicar solo si es confirmada
    void fetchPosPurchasePackagingSuggestions({
      supplierId: supplierId || undefined,
      items: [{ productId: p.id, quantity: 1, unitCost: Math.max(0, initialCost || 0) }],
    }).then((suggestions) => {
      const prop = suggestions?.[0]?.packagingProposal;
      if (!prop || !shouldAutoApplyPackagingProposal(prop)) return;
      const propLevels = buildEditableLevelsFromProposal(prop);
      const propFactor = roundFactor(Number(prop.conversionFactor) || 1);
      if (propFactor <= 1 && propLevels.length === 0) return;
      setItems((prev) =>
        prev.map((curr) => {
          if (curr.productId !== p.id) return curr;
          // No pisar si el usuario ya configuró un empaque manualmente
          if (curr.packagingLevels.length > 0 || Number(curr.conversionFactor || 1) > 1) {
            return curr;
          }
          return {
            ...curr,
            packagingLevels: propLevels,
            conversionFactor: propFactor,
            presentationId: prop.presentationId ?? null,
            presentationName: prop.packagingName || propLevels[0]?.name || null,
            baseUnitLabel: prop.baseUnitLabel ?? null,
          };
        }),
      );
    });

    setProductSearch('');
    setIsSearchingProduct(false);
    setErrorMsg(null);
  };

  const handleOpenQuickCreateProduct = (term: string) => {
    const clean = term.trim();
    setCreatingProductForLineKey(null);
    setQuickProductInitialCost('');
    setQuickProductInitialSku('');
    setQuickProductInitialUnit(undefined);
    if (isBarcodeLikeQuery(clean)) {
      setQuickProductInitialBarcode(clean);
      setQuickProductInitialName('');
    } else {
      setQuickProductInitialName(clean);
      setQuickProductInitialBarcode('');
    }
    setIsSearchingProduct(false);
    setIsProductModalOpen(true);
  };

  const handleOpenQuickCreateProductForScanLine = (
    line: ScanReviewLine,
    finalBaseUnitCost?: number,
  ) => {
    const factor = roundFactor(Number(line.conversionFactor || 1));
    const fallbackBaseCost =
      factor > 1
        ? computeBaseUnitCost(Number(line.unitCost || 0), factor)
        : Number(line.unitCost || 0);
    const rawBaseCost =
      finalBaseUnitCost != null &&
      Number.isFinite(finalBaseUnitCost) &&
      finalBaseUnitCost > 0
        ? finalBaseUnitCost
        : fallbackBaseCost;
    const baseCost4 = Math.round(rawBaseCost * 10000) / 10000;

    // 421b + 452c: precargar con el costo final neto (descuento de línea + general, criterio IVA y factor)
    setCreatingProductForLineKey(line.lineKey);
    setQuickProductInitialName((line.description || '').trim());
    setQuickProductInitialBarcode((line.barcode || '').trim());
    setQuickProductInitialSku((line.supplierCode || '').trim());
    setQuickProductInitialUnit((line.unit || '').trim());
    setQuickProductInitialCost(
      Number.isFinite(baseCost4) && baseCost4 > 0 ? baseCost4 : '',
    );
    setIsProductModalOpen(true);
  };

  const handleOpenQuickCreateSupplier = (initial?: { name: string; taxId: string }) => {
    setQuickSupplierInitialName(initial?.name || '');
    setQuickSupplierInitialTaxId(initial?.taxId || '');
    setIsSupplierModalOpen(true);
  };

  const handleMoveScanPage = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= scanPages.length) return;
    setScanPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      scanPagesRef.current = copy;
      return copy;
    });
  };

  const handleRemoveScanPage = (id: string) => {
    setScanError(null);
    setScanPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {
          // Ignorar errores de revocación
        }
      }
      const next = prev.filter((p) => p.id !== id);
      scanPagesRef.current = next;
      return next;
    });
  };

  const runInvoiceScan = async (files: File[]) => {
    if (!files || files.length === 0) return;
    setScanError(null);
    setCopiedScanDetail(false);
    setErrorMsg(null);

    const validationErr = validateInvoiceFilesBatch([], files);
    if (validationErr) {
      setScanError({
        message: validationErr,
        detailLine: null,
        copyText: null,
        retryable: false,
      });
      return;
    }

    lastScanFilesRef.current = [...files];

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setScanError({
        message: 'Para leer una factura necesitás conexión a internet.',
        detailLine: null,
        copyText: null,
        retryable: true,
      });
      return;
    }

    clearScanTimersAndAbort();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    setIsScanning(true);
    setScanSlowWarning(false);

    scanSlowTimerRef.current = setTimeout(() => {
      setScanSlowWarning(true);
    }, SCAN_SLOW_NOTICE_MS);

    const selectedSupplierId = supplierId.trim() || undefined;

    try {
      const scanResult = await scanPosPurchaseInvoice(files, {
        signal: controller.signal,
        supplierScoped: true,
        ...(selectedSupplierId ? { supplierId: selectedSupplierId } : {}),
      });

      if (controller.signal.aborted) return;

      const nextDraft = buildScanReviewDraft(scanResult, allProducts, selectedSupplierId);
      setScanDraft(nextDraft);
      setStep('scan_review');
      setScanError(null);
    } catch (err: any) {
      if (
        controller.signal.aborted ||
        err?.code === 'ERR_CANCELED' ||
        err?.name === 'CanceledError' ||
        err?.name === 'AbortError'
      ) {
        return;
      }

      const status: number | undefined = err?.response?.status;
      const rawData = (err?.response?.data || {}) as AiInvoiceScanErrorPayload;
      const rawCode =
        typeof rawData.code === 'string' && rawData.code.trim()
          ? rawData.code.trim()
          : null;
      const code =
        rawCode || (err?.code === 'ECONNABORTED' ? 'INVOICE_AI_TIMEOUT' : null);
      const apiMsg = extractApiErrorMessage(err, '');

      const providerStatus =
        typeof rawData.providerStatus === 'number' &&
        Number.isFinite(rawData.providerStatus)
          ? rawData.providerStatus
          : null;
      const providerReason =
        typeof rawData.providerReason === 'string' && rawData.providerReason.trim()
          ? rawData.providerReason.trim()
          : null;
      const scanId =
        typeof rawData.scanId === 'string' && rawData.scanId.trim()
          ? rawData.scanId.trim()
          : null;

      const providerPart =
        providerStatus !== null && providerReason
          ? `${providerStatus} ${providerReason}`
          : providerStatus !== null
            ? String(providerStatus)
            : providerReason;
      const shortRef = scanId ? `ref ${scanId.slice(0, 8).toLowerCase()}` : null;
      const fullRef = scanId ? `ref ${scanId.toLowerCase()}` : null;

      const displayParts = [providerPart, shortRef].filter(Boolean) as string[];
      const fullParts = [providerPart, fullRef].filter(Boolean) as string[];

      const fallbackDetail = code || (status ? `HTTP ${status}` : 'ERROR_RED');
      const detailLine =
        displayParts.length > 0 ? displayParts.join(' · ') : fallbackDetail;
      const fullDetailLine =
        fullParts.length > 0 ? fullParts.join(' · ') : fallbackDetail;

      const managuaNow = formatManaguaDateTime(new Date().toISOString());
      const copyText = [
        code ? `Código: ${code}` : null,
        `Detalle: ${fullDetailLine}`,
        `Fecha y hora (Managua): ${managuaNow}`,
      ]
        .filter(Boolean)
        .join('\n');

      if (status === 403 && code === 'INVOICE_AI_DISABLED') {
        setAiDisabledByServer(true);
        queryClient.invalidateQueries({ queryKey: ['pos', 'settings'] });
        queryClient.invalidateQueries({ queryKey: ['business', 'me'] });
        setScanError({
          message:
            apiMsg ||
            'La lectura de facturas con IA no está activada para tu negocio.',
          detailLine,
          copyText,
          retryable: false,
        });
        return;
      }

      if (status === 429 && code !== 'INVOICE_AI_RATE_LIMITED') {
        const usedToday = rawData.usedToday;
        const dailyLimit = rawData.dailyLimit;
        const base =
          apiMsg || 'Llegaste al límite de lecturas de facturas de hoy.';
        const hasUsageText = /usaste\s+\d+\s+de\s+\d+/i.test(base);
        const usageSuffix =
          !hasUsageText &&
          typeof usedToday === 'number' &&
          typeof dailyLimit === 'number'
            ? ` Usaste ${usedToday} de ${dailyLimit} lecturas hoy.`
            : '';
        setScanError({
          message: `${base}${usageSuffix}`,
          detailLine,
          copyText,
          retryable: false,
        });
        return;
      }

      if (status === 413) {
        setScanError({
          message:
            apiMsg ||
            'Los archivos superan el límite total de 12 MB. Quitá alguno o reducí su tamaño.',
          detailLine,
          copyText,
          retryable: false,
        });
        return;
      }

      const causeMessage = code ? SCAN_ERROR_MESSAGES_BY_CODE[code] : undefined;
      const message =
        causeMessage ||
        (code === 'INVOICE_AI_TOO_LONG'
          ? apiMsg || 'La factura es muy larga. Probá subir solo algunas páginas.'
          : !code
            ? 'No pudimos leer la factura ahora. Podés registrar la compra a mano.'
            : apiMsg ||
              'No pudimos leer la factura ahora. Podés registrar la compra a mano.');

      const canRetry =
        code === 'INVOICE_AI_NOT_CONFIGURED' ||
        code === 'INVOICE_AI_DISABLED' ||
        code === 'INVOICE_AI_LIMIT_REACHED' ||
        code === 'INVOICE_AI_TOO_LONG'
          ? false
          : typeof rawData.retryable === 'boolean'
            ? rawData.retryable
            : code
              ? DEFAULT_RETRYABLE_SCAN_CODES.has(code)
              : !err?.response;

      setScanError({
        message,
        detailLine,
        copyText,
        retryable: canRetry,
      });
    } finally {
      if (scanSlowTimerRef.current) {
        clearTimeout(scanSlowTimerRef.current);
        scanSlowTimerRef.current = null;
      }
      if (scanAbortRef.current === controller) {
        scanAbortRef.current = null;
      }
      setIsScanning(false);
      setScanSlowWarning(false);
    }
  };

  const handleSelectScanFiles = (fileList: FileList | File[] | null | undefined) => {
    const incoming = fileList ? Array.from(fileList) : [];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (incoming.length === 0) return;

    setScanError(null);
    setCopiedScanDetail(false);
    setErrorMsg(null);

    // Con 1 solo archivo fuera de modo multipágina: lee de inmediato (flujo actual, campo `file`)
    if (!isMultiPageMode && scanPagesRef.current.length === 0 && incoming.length === 1) {
      const validationErr = validateInvoiceFilesBatch([], incoming);
      if (validationErr) {
        lastScanFilesRef.current = [];
        setScanError({
          message: validationErr,
          detailLine: null,
          copyText: null,
          retryable: false,
        });
        return;
      }
      void runInvoiceScan([incoming[0]]);
      return;
    }

    // 2+ archivos a la vez, o ya en modo multipágina / sumando páginas: validar y agregar a la lista ordenada
    const existingFiles = scanPagesRef.current.map((p) => p.file);
    const validationErr = validateInvoiceFilesBatch(existingFiles, incoming);
    if (validationErr) {
      setScanError({
        message: validationErr,
        detailLine: null,
        copyText: null,
        retryable: false,
      });
      return;
    }

    const newItems: ScanPageItem[] = incoming.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: isInvoicePdfFile(file) ? null : URL.createObjectURL(file),
    }));

    setScanPages((prev) => {
      const next = [...prev, ...newItems];
      scanPagesRef.current = next;
      return next;
    });
    setIsMultiPageMode(true);
  };

  const handleScanFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleSelectScanFiles(e.target.files);
  };

  const handleRetryScan = () => {
    const files = lastScanFilesRef.current;
    if (!files || files.length === 0 || isScanning) return;
    void runInvoiceScan(files);
  };

  const handleCopyScanDetail = async () => {
    const text = scanError?.copyText;
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedScanDetail(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        setCopiedScanDetail(false);
        copiedTimerRef.current = null;
      }, 2000);
    } catch {
      // Silencioso si el navegador bloquea el portapapeles
    }
  };

  const handleCancelScan = () => {
    clearScanTimersAndAbort();
    setIsScanning(false);
    setScanSlowWarning(false);
  };

  const handleProductSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const clean = productSearch.trim();
    if (!clean) return;

    const exact = findExactCodeProduct(clean);
    if (exact) {
      addOrIncrementProduct(exact);
      return;
    }

    if (filteredProducts.length > 0) {
      setIsSearchingProduct(true);
      return;
    }

    setIsSearchingProduct(true);
  };

  const handleQuantityChange = (productId: string, rawVal: string) => {
    const parsed = parseFloat(rawVal.replace(',', '.'));
    const safeQty = rawVal.trim() === '' || isNaN(parsed) || parsed < 0 ? 0 : parsed;
    setItems((prev) =>
      prev.map((it) =>
        it.productId === productId
          ? {
              ...it,
              quantityInput: rawVal,
              quantity: safeQty,
              subtotal: Number((safeQty * it.unitCost).toFixed(2)),
            }
          : it,
      ),
    );
  };

  const handleCostChange = (productId: string, rawVal: string) => {
    const parsed = parseFloat(rawVal.replace(',', '.'));
    const safeCost = rawVal.trim() === '' || isNaN(parsed) || parsed < 0 ? 0 : parsed;
    setItems((prev) =>
      prev.map((it) =>
        it.productId === productId
          ? {
              ...it,
              unitCostInput: rawVal,
              unitCost: safeCost,
              subtotal: Number((it.quantity * safeCost).toFixed(2)),
            }
          : it,
      ),
    );
  };

  const handleLotChange = (productId: string, val: string) => {
    setItems((prev) =>
      prev.map((it) => (it.productId === productId ? { ...it, lotNumber: val } : it)),
    );
  };

  const handleExpiryChange = (productId: string, val: string) => {
    setItems((prev) =>
      prev.map((it) => (it.productId === productId ? { ...it, expiryDate: val } : it)),
    );
    if (errorMsg) setErrorMsg(null);
  };

  const handleRemoveItem = (productId: string) => {
    setItems((prev) => prev.filter((it) => it.productId !== productId));
    if (expandedManualPkgProductId === productId) {
      setExpandedManualPkgProductId(null);
    }
  };

  const totalPurchasePreview = items.reduce((sum, it) => sum + it.subtotal, 0);

  const submitPurchase = async (opts?: {
    forceDuplicate?: boolean;
    bypassExpiredConfirm?: boolean;
    priceAction?: 'KEEP_ALL' | 'SELECTED';
    selectedPriceOverrides?: Record<string, number>;
    selectedPresentationUpdates?: PendingPresentationPriceUpdate[];
    manualItemsOverride?: PurchaseDraftItem[];
    scanLinesOverride?: ScanReviewLine[];
  }) => {
    if (submittingRef.current || loadingPricePreviewRef.current) return;

    const fromScanReview = step === 'scan_review' && Boolean(scanDraft);
    if (fromScanReview && scanDraft && isScanTaxDecisionPending(scanDraft)) {
      return;
    }

    const activeSupplierId = fromScanReview ? scanDraft!.supplierId : supplierId;
    const activeInvoiceNumber = fromScanReview ? scanDraft!.invoiceNumber : invoiceNumber;
    const activePurchaseDate = fromScanReview ? scanDraft!.purchaseDate : purchaseDate;
    const activeNotes = fromScanReview ? scanDraft!.notes : notes;

    const effectiveScanLines = opts?.scanLinesOverride ?? scanDraft?.lines ?? [];
    const effectiveManualItems = opts?.manualItemsOverride ?? items;

    const normalizedItems = fromScanReview
      ? effectiveScanLines.map((ln) => {
          const factor = roundFactor(Number(ln.conversionFactor || 1));
          const serializedLevels = serializePackagingLevelsForApi(ln.packagingLevels || []);
          const saveMode: PackagingSaveMode =
            ln.packagingSaveMode === 'SAVE_TO_PRODUCT' ? 'SAVE_TO_PRODUCT' : 'PURCHASE_ONLY';
          return {
            key: ln.lineKey,
            productId: ln.productId || '',
            productName: ln.productName || ln.description,
            unit: ln.presentationName || ln.productUnit || 'UND',
            tracksBatches: ln.tracksBatches,
            quantity: ln.quantity,
            unitCost: ln.unitCost,
            lotNumber: ln.lotNumber,
            expiryDate: ln.expiryDate,
            supplierCode: ln.supplierCode || undefined,
            presentationId: ln.presentationId || undefined,
            presentationName: ln.presentationName || ln.packagingLevels?.[0]?.name || undefined,
            conversionFactor: factor,
            packagingLevels: serializedLevels,
            packagingSaveMode: saveMode,
            grossUnitCost: ln.grossUnitCost ?? null,
            lineDiscountPct: ln.lineDiscountPct ?? null,
            lineDiscountAmount: ln.lineDiscountAmount ?? null,
            taxExempt: Boolean(ln.taxExempt),
            printedLineTotal: ln.printedLineTotal ?? null,
            unresolved: ln.matchStatus !== 'MATCHED' || !ln.productId,
          };
        })
      : effectiveManualItems.map((it) => {
          const factor = roundFactor(Number(it.conversionFactor || 1));
          const serializedLevels = serializePackagingLevelsForApi(it.packagingLevels || []);
          const saveMode: PackagingSaveMode =
            it.packagingSaveMode === 'SAVE_TO_PRODUCT' ? 'SAVE_TO_PRODUCT' : 'PURCHASE_ONLY';
          return {
            key: it.productId,
            productId: it.productId,
            productName: it.productName,
            unit: it.presentationName || it.unit,
            tracksBatches: it.tracksBatches,
            quantity: it.quantity,
            unitCost: it.unitCost,
            lotNumber: it.lotNumber,
            expiryDate: it.expiryDate,
            supplierCode: undefined as string | undefined,
            presentationId: it.presentationId || undefined,
            presentationName: it.presentationName || it.packagingLevels?.[0]?.name || undefined,
            conversionFactor: factor,
            packagingLevels: serializedLevels,
            packagingSaveMode: saveMode,
            grossUnitCost: null as number | null,
            lineDiscountPct: null as number | null,
            lineDiscountAmount: null as number | null,
            taxExempt: false,
            printedLineTotal: null as number | null,
            unresolved: false,
          };
        });

    if (normalizedItems.length === 0) {
      setErrorMsg('Debés agregar al menos un producto a la compra.');
      return;
    }

    if (fromScanReview && normalizedItems.some((it) => it.unresolved)) {
      setErrorMsg(
        'Asigná un producto a cada línea o quitala para registrar la compra.',
      );
      return;
    }

    for (const it of normalizedItems) {
      if (!Number.isFinite(it.quantity) || it.quantity <= 0) {
        setErrorMsg(`La cantidad de «${it.productName}» debe ser mayor a 0.`);
        return;
      }
      if (!Number.isFinite(it.unitCost) || it.unitCost < 0) {
        setErrorMsg(`El costo por ${it.unit} de «${it.productName}» no puede ser negativo.`);
        return;
      }
    }

    if (businessTracksBatches) {
      for (const it of normalizedItems) {
        if (it.tracksBatches && !it.expiryDate.trim()) {
          setErrorMsg(
            `El producto «${it.productName}» controla lotes y requiere fecha de vencimiento.`,
          );
          setTimeout(() => {
            const el = document.getElementById(`purchase-expiry-${it.key}`);
            if (el) {
              el.focus();
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }, 50);
          return;
        }
      }

      if (!opts?.bypassExpiredConfirm && !opts?.forceDuplicate && !opts?.priceAction) {
        const expired: ExpiredConfirmRow[] = normalizedItems
          .filter((it) => it.tracksBatches && it.expiryDate && it.expiryDate < todayYMD)
          .map((it) => ({
            key: it.key,
            productName: it.productName,
            expiryDate: it.expiryDate,
          }));
        if (expired.length > 0) {
          setExpiredItemsToConfirm(expired);
          return;
        }
      }
    }

    const autoUpdatePriceOnPurchase = Boolean(
      (business as any)?.autoUpdatePriceOnPurchase ??
        (posSettings as any)?.autoUpdatePriceOnPurchase ??
        (user as any)?.business?.autoUpdatePriceOnPurchase,
    );

    const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
    const hasAnySaveToProductPackaging = normalizedItems.some(
      (it) =>
        it.packagingSaveMode === 'SAVE_TO_PRODUCT' &&
        Array.isArray(it.packagingLevels) &&
        it.packagingLevels.length > 0,
    );

    // 386f + 390e: Vista previa de precios sugeridos por proveedor o presentaciones nuevas (solo lectura, timeout 5 s, fallback silencioso)
    if (
      (!autoUpdatePriceOnPurchase || hasAnySaveToProductPackaging) &&
      !opts?.forceDuplicate &&
      !opts?.priceAction &&
      (Boolean(activeSupplierId) || hasAnySaveToProductPackaging) &&
      !isOfflineNow
    ) {
      loadingPricePreviewRef.current = true;
      setIsLoadingPricePreview(true);
      let preview: PurchasePriceSuggestions | null = null;
      try {
        preview = await previewPosPurchasePriceSuggestions({
          ...(activeSupplierId ? { supplierId: activeSupplierId } : {}),
          items: normalizedItems.map((it) => ({
            productId: it.productId,
            unitCost: it.unitCost,
            ...(it.conversionFactor > 1 ? { conversionFactor: it.conversionFactor } : {}),
            ...(it.presentationId ? { presentationId: it.presentationId } : {}),
            ...(it.packagingLevels ? { packagingLevels: it.packagingLevels } : {}),
            ...(it.conversionFactor > 1 || it.packagingLevels
              ? { packagingSaveMode: it.packagingSaveMode }
              : {}),
          })),
        });
      } finally {
        loadingPricePreviewRef.current = false;
        setIsLoadingPricePreview(false);
      }

      if (preview !== null) {
        const sameGroup = [
          ...(preview.sameSupplier || []),
          ...(preview.general || []),
        ];
        const otherGroup = preview.otherSupplier || [];
        if (sameGroup.length > 0 || otherGroup.length > 0) {
          const initialChecked: Record<string, boolean> = {};
          const initialPresDrafts: Record<
            string,
            Record<string, { priceText: string; sellEnabled: boolean }>
          > = {};
          for (const s of [...sameGroup, ...otherGroup]) {
            initialChecked[s.productId] = sameGroup.includes(s);
            if (Array.isArray(s.presentations) && s.presentations.length > 0) {
              initialPresDrafts[s.productId] = {};
              for (const pr of s.presentations) {
                const pKey = pr.presentationId || pr.name;
                const initPrice =
                  Number(pr.suggestedPrice) > 0
                    ? Number(pr.suggestedPrice)
                    : Number(pr.currentPrice) > 0
                      ? Number(pr.currentPrice)
                      : 0;
                initialPresDrafts[s.productId][pKey] = {
                  priceText: initPrice > 0 ? String(Math.round(initPrice * 100) / 100) : '',
                  sellEnabled: Boolean(pr.sellEnabled),
                };
              }
            }
          }
          setSelectedSuggestionIds(initialChecked);
          setPresentationPriceDrafts(initialPresDrafts);
          setPresPriceError(null);
          setPriceSuggestionsModal(preview);
          return;
        }
      }
    }

    const resolvedPriceAction =
      opts?.priceAction ??
      (opts?.forceDuplicate ? lastPriceDecisionRef.current.priceAction : undefined);
    const resolvedPriceOverrides =
      opts?.selectedPriceOverrides ??
      (opts?.forceDuplicate ? lastPriceDecisionRef.current.selectedPriceOverrides : undefined);
    const resolvedPresUpdatesInput =
      opts?.selectedPresentationUpdates ??
      (opts?.forceDuplicate ? lastPriceDecisionRef.current.selectedPresentationUpdates : undefined);

    lastPriceDecisionRef.current = {
      priceAction: resolvedPriceAction,
      selectedPriceOverrides: resolvedPriceOverrides,
      selectedPresentationUpdates: resolvedPresUpdatesInput,
    };

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey('pur');
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const detectedTaxLinePrices =
        fromScanReview &&
        (scanDraft?.response?.taxDetection?.linePrices === 'INCLUDED' ||
          scanDraft?.response?.taxDetection?.linePrices === 'EXCLUDED')
          ? scanDraft.response.taxDetection.linePrices
          : undefined;

      // 452c: Construir campos financieros de cabecera para factura leída o compra manual con IVA/descuento
      let headerFinancialFields: {
        subtotal?: number;
        discountAmount?: number;
        discountPct?: number;
        taxAmount?: number;
        taxRate?: number;
        invoiceTotal?: number;
        costIncludesTax?: boolean;
        applyGeneralDiscountToItems?: boolean;
      } = {};
      let sendLineFinancials = false;

      if (fromScanReview && scanDraft) {
        const scanResp = scanDraft.response;
        const confirmedNoTax = isConfirmedNoTaxInvoice(scanResp);
        const lp =
          scanResp.taxDetection?.linePrices ??
          (scanResp.header?.linesIncludeTax ? 'INCLUDED' : null);
        const detectedOrigin =
          lp === 'INCLUDED' || lp === 'EXCLUDED' ? lp : null;
        const effOrigin = confirmedNoTax
          ? 'NO_TAX'
          : (detectedOrigin ?? scanDraft.taxOriginChoice);
        const effRate = resolveEffectiveScanTaxRate(
          scanResp,
          businessTaxRate,
          effOrigin === 'INCLUDED' || effOrigin === 'EXCLUDED',
        );
        const isWithTaxCost =
          scanDraft.costMode === 'WITH_TAX' ||
          (scanDraft.costMode === null && effOrigin === 'INCLUDED');
        const hasTax = Boolean(
          !confirmedNoTax &&
            effOrigin !== 'NO_TAX' &&
            (scanDraft.headerTaxAmount > 0 || effRate > 0),
        );
        const rateDec = hasTax && effRate > 0 ? round4(effRate) : null;
        const discAmt = round2(Math.max(0, Number(scanDraft.headerDiscountAmount || 0)));
        const linesEdited = Boolean(
          scanDraft.linesRemovedOrEdited ||
            effectiveScanLines.some((l) => Boolean(l.lineEditedForCheck)),
        );
        const liveLinesExTax = round2(
          normalizedItems.reduce((acc, it) => {
            const basis = round2(it.quantity * it.unitCost);
            if (!isWithTaxCost || !hasTax || it.taxExempt || !rateDec) return acc + basis;
            return acc + round2(basis / (1 + rateDec));
          }, 0),
        );
        const usePrinted = !linesEdited && !scanDraft.headerEditedManually;
        const effSub =
          usePrinted && scanDraft.headerSubtotal != null
            ? scanDraft.headerSubtotal
            : scanDraft.headerEditedManually && scanDraft.headerSubtotal != null
              ? scanDraft.headerSubtotal
              : liveLinesExTax;
        const effNetSub = round2(Math.max(0, effSub - discAmt));
        const taxableRatio = (() => {
          if (liveLinesExTax <= 0) return 1;
          const tSum = normalizedItems.reduce((acc, it) => {
            if (it.taxExempt) return acc;
            const basis = round2(it.quantity * it.unitCost);
            if (!isWithTaxCost || !hasTax || !rateDec) return acc + basis;
            return acc + round2(basis / (1 + rateDec));
          }, 0);
          return Math.min(1, Math.max(0, tSum / liveLinesExTax));
        })();
        const effTax = !hasTax
          ? 0
          : scanDraft.headerEditedManually || !linesEdited
            ? scanDraft.headerTaxAmount
            : rateDec
              ? round2(effNetSub * taxableRatio * rateDec)
              : scanDraft.headerTaxAmount;

        const scanFin = computePurchaseFinancialSummary({
          lines: normalizedItems.map((it) => ({
            quantity: it.quantity,
            unitCost: it.unitCost,
            conversionFactor: it.conversionFactor,
            taxExempt: it.taxExempt,
          })),
          subtotal: effSub,
          discountAmount: discAmt,
          discountPct: scanDraft.headerDiscountPct,
          taxAmount: effTax,
          taxRate: rateDec,
          invoiceTotal: scanDraft.headerPrintedTotal,
          costIncludesTax: isWithTaxCost,
          applyGeneralDiscountToItems: true,
        });

        const shouldSendScanFinancials = Boolean(
          scanFin.taxAmount > 0 ||
            scanFin.discountAmount > 0 ||
            scanDraft.costMode !== null ||
            normalizedItems.some(
              (it) =>
                (it.lineDiscountPct != null && it.lineDiscountPct > 0) ||
                (it.lineDiscountAmount != null && it.lineDiscountAmount > 0) ||
                it.taxExempt,
            ),
        );

        if (shouldSendScanFinancials) {
          sendLineFinancials = true;
          headerFinancialFields = {
            subtotal: scanFin.subtotal,
            discountAmount: scanFin.discountAmount,
            ...(scanFin.discountPct != null ? { discountPct: scanFin.discountPct } : {}),
            taxAmount: scanFin.taxAmount,
            ...(scanFin.taxRate != null ? { taxRate: scanFin.taxRate } : {}),
            invoiceTotal: scanFin.invoiceTotal,
            costIncludesTax: isWithTaxCost,
            applyGeneralDiscountToItems: true,
          };
        }
      } else if (manualFinancialPreview) {
        headerFinancialFields = {
          subtotal: manualFinancialPreview.subtotal,
          discountAmount: manualFinancialPreview.discountAmount,
          ...(manualFinancialPreview.discountPct != null
            ? { discountPct: manualFinancialPreview.discountPct }
            : {}),
          taxAmount: manualFinancialPreview.taxAmount,
          ...(manualFinancialPreview.taxRate != null
            ? { taxRate: manualFinancialPreview.taxRate }
            : {}),
          invoiceTotal: manualFinancialPreview.invoiceTotal,
          costIncludesTax: manualCostIncludesTax,
          applyGeneralDiscountToItems: true,
        };
      }

      const payload = {
        supplierId: activeSupplierId || undefined,
        invoiceNumber: activeInvoiceNumber.trim() || undefined,
        purchaseDate: activePurchaseDate ? `${activePurchaseDate}T12:00:00.000Z` : undefined,
        notes: activeNotes.trim() || undefined,
        paymentCondition: 'CONTADO' as const,
        ...(opts?.forceDuplicate ? { force: true } : {}),
        ...(detectedTaxLinePrices ? { taxLinePrices: detectedTaxLinePrices } : {}),
        ...headerFinancialFields,
        items: normalizedItems.map((it) => {
          const isItemBatchTracked = businessTracksBatches && it.tracksBatches;
          const cleanLot = it.lotNumber.trim();
          const cleanSupplierCode = it.supplierCode?.trim();
          const hasSelectedOverride =
            resolvedPriceAction === 'SELECTED' &&
            resolvedPriceOverrides !== undefined &&
            Object.prototype.hasOwnProperty.call(resolvedPriceOverrides, it.productId);
          const priceFields =
            resolvedPriceAction === 'SELECTED'
              ? hasSelectedOverride
                ? { updatePrice: true, newPrice: resolvedPriceOverrides![it.productId] }
                : { updatePrice: false }
              : resolvedPriceAction === 'KEEP_ALL'
                ? { updatePrice: false }
                : {};
          const hasPackagingPayload = it.conversionFactor > 1 || Boolean(it.packagingLevels);
          return {
            productId: it.productId,
            ...(it.presentationId ? { presentationId: it.presentationId } : {}),
            ...(hasPackagingPayload ? { conversionFactor: it.conversionFactor } : {}),
            ...(it.presentationName ? { presentationName: it.presentationName } : {}),
            ...(it.packagingLevels ? { packagingLevels: it.packagingLevels } : {}),
            ...(hasPackagingPayload ? { packagingSaveMode: it.packagingSaveMode } : {}),
            quantity: it.quantity,
            unitCost: it.unitCost,
            ...(sendLineFinancials
              ? {
                  ...(it.grossUnitCost != null ? { grossUnitCost: it.grossUnitCost } : {}),
                  ...(it.lineDiscountPct != null ? { lineDiscountPct: it.lineDiscountPct } : {}),
                  ...(it.lineDiscountAmount != null
                    ? { lineDiscountAmount: it.lineDiscountAmount }
                    : {}),
                  ...(it.taxExempt ? { taxExempt: true } : {}),
                }
              : {}),
            ...(cleanSupplierCode ? { supplierCode: cleanSupplierCode } : {}),
            ...(cleanLot ? { lotNumber: cleanLot } : {}),
            ...(isItemBatchTracked && it.expiryDate ? { expiryDate: it.expiryDate } : {}),
            ...priceFields,
          };
        }),
      };

      const res = await createPosPurchase(payload, {
        'X-Device-Id': deviceId || undefined,
        'X-Device-Secret': deviceSecret || undefined,
        'Idempotency-Key': idempotencyKeyRef.current,
      });

      // 390e: Aplicar precios y "Se vende así" de presentaciones (resolviendo IDs recién creados en savedPresentations)
      if (
        res?.id &&
        Array.isArray(resolvedPresUpdatesInput) &&
        resolvedPresUpdatesInput.length > 0
      ) {
        const savedPres = Array.isArray(res.savedPresentations) ? res.savedPresentations : [];
        const byProduct = new Map<string, ApplyPurchasePresentationUpdateInput[]>();
        for (const u of resolvedPresUpdatesInput) {
          let targetId = u.presentationId;
          if (!targetId) {
            const found = savedPres.find(
              (sp) =>
                sp.productId === u.productId &&
                String(sp.name || '').trim().toLowerCase() ===
                  String(u.name || '').trim().toLowerCase(),
            );
            targetId = found?.presentationId ?? null;
          }
          if (targetId) {
            const list = byProduct.get(u.productId) || [];
            list.push({
              presentationId: targetId,
              newPrice: u.newPrice,
              sellEnabled: u.sellEnabled,
            });
            byProduct.set(u.productId, list);
          }
        }
        const itemsPayload = Array.from(byProduct.entries()).map(
          ([productId, presentationUpdates]) => ({
            productId,
            presentationUpdates,
          }),
        );
        if (itemsPayload.length > 0) {
          try {
            await applyPosPurchasePriceUpdates(res.id, {
              items: itemsPayload,
            });
          } catch (presErr: any) {
            setErrorMsg(
              extractApiErrorMessage(
                presErr,
                'La compra se guardó, pero no se pudieron actualizar algunos precios de presentación.',
              ),
            );
          }
        }
      }

      // Solo rotamos la clave tras éxito 2xx y descartamos el borrador de escaneo
      idempotencyKeyRef.current = generateIdempotencyKey('pur');
      setExpiredItemsToConfirm(null);
      setDuplicateConfirmMessage(null);
      setFactorChangeConfirm(null);
      setPriceSuggestionsModal(null);
      setSelectedSuggestionIds({});
      setPresentationPriceDrafts({});
      setPresPriceError(null);
      lastPriceDecisionRef.current = {};
      clearScanState();
      setSavedPurchase(res);

      queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'inventory'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'batches'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'expiring-batches'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'purchases'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'payables'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'suppliers'] });
      queryClient.invalidateQueries({ queryKey: ['backoffice'] });

      onSuccess(res);
    } catch (err: any) {
      const status = err?.response?.status;
      const errData = err?.response?.data;
      const errCode = errData?.code;

      if (status === 409 && errCode === 'DUPLICATE_PURCHASE_INVOICE') {
        setDuplicateConfirmMessage(
          extractApiErrorMessage(
            err,
            'Ya existe una compra registrada con esa factura para este proveedor.',
          ),
        );
        return;
      }

      // 390e: 409 cambio de contenido en una presentación existente sin ventas
      if (status === 409 && errCode === 'PRESENTATION_FACTOR_CHANGE_REQUIRES_CONFIRMATION') {
        const targetPresId: string | null = errData?.presentationId || null;
        const targetProductId: string | null =
          errData?.productId ||
          normalizedItems.find(
            (it) =>
              (targetPresId &&
                (it.presentationId === targetPresId ||
                  (it.packagingLevels || []).some((lv) => lv.presentationId === targetPresId))) ||
              false,
          )?.productId ||
          null;
        const matchedItem =
          (targetProductId
            ? normalizedItems.find((it) => it.productId === targetProductId)
            : null) ||
          normalizedItems.find(
            (it) =>
              it.packagingSaveMode === 'SAVE_TO_PRODUCT' &&
              (it.packagingLevels || []).length > 0,
          ) ||
          null;
        const matchedLevel =
          (targetPresId
            ? (matchedItem?.packagingLevels || []).find(
                (lv) => lv.presentationId === targetPresId,
              )
            : null) || matchedItem?.packagingLevels?.[0];
        const presName = String(
          errData?.presentationName ||
            errData?.name ||
            errData?.details?.presentationName ||
            matchedLevel?.name ||
            matchedItem?.presentationName ||
            '',
        ).trim();
        const currentFactor = errData?.currentFactor ?? errData?.existingFactor ?? '';
        const nextFactor = errData?.requestedFactor ?? errData?.newFactor ?? '';
        const msgText =
          currentFactor && nextFactor
            ? presName
              ? `La presentación "${presName}" tiene ${currentFactor} unidades. ¿Cambiarla a ${nextFactor}?`
              : `Esta presentación tiene ${currentFactor} unidades. ¿Cambiarla a ${nextFactor}?`
            : errData?.message ||
              (presName
                ? `La presentación "${presName}" tiene otro contenido guardado. ¿Querés actualizarla?`
                : 'Esta presentación tiene otro contenido guardado. ¿Querés actualizarla?');

        idempotencyKeyRef.current = generateIdempotencyKey('pur');
        setFactorChangeConfirm({
          title: 'Cambiar contenido de presentación',
          message: msgText,
          confirmLabel: nextFactor ? `Sí, cambiar a ${nextFactor}` : 'Sí, cambiar',
          targetProductId,
          targetPresentationId: targetPresId,
          presentationName: presName,
          retryOpts: {
            forceDuplicate: opts?.forceDuplicate,
            bypassExpiredConfirm: true,
            priceAction: resolvedPriceAction,
            selectedPriceOverrides: resolvedPriceOverrides,
            selectedPresentationUpdates: resolvedPresUpdatesInput,
          },
        });
        return;
      }

      setErrorMsg(extractApiErrorMessage(err, 'No se pudo registrar la compra.'));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleResolveFactorChangeConfirm = (confirmChange: boolean) => {
    if (!factorChangeConfirm) return;
    const {
      targetProductId,
      targetPresentationId,
      presentationName,
      retryOpts,
    } = factorChangeConfirm;
    setFactorChangeConfirm(null);

    const applyConfirmToLevels = (levels: EditablePackagingLevel[]) => {
      const matchedAny = levels.some(
        (lv) =>
          (targetPresentationId && lv.presentationId === targetPresentationId) ||
          (presentationName &&
            lv.name.trim().toLowerCase() === presentationName.toLowerCase()),
      );
      return levels.map((lv) => {
        const matchesPres =
          !matchedAny ||
          (targetPresentationId && lv.presentationId === targetPresentationId) ||
          (presentationName &&
            lv.name.trim().toLowerCase() === presentationName.toLowerCase());
        return matchesPres ? { ...lv, confirmFactorChange: true } : lv;
      });
    };

    if (step === 'scan_review' && scanDraft) {
      const nextLines = scanDraft.lines.map((ln) => {
        if (targetProductId && ln.productId !== targetProductId) return ln;
        if (confirmChange) {
          return {
            ...ln,
            packagingLevels: applyConfirmToLevels(ln.packagingLevels || []),
          };
        }
        return { ...ln, packagingSaveMode: 'PURCHASE_ONLY' as PackagingSaveMode };
      });
      setScanDraft((prev) => (prev ? { ...prev, lines: nextLines } : prev));
      void submitPurchase({
        ...retryOpts,
        scanLinesOverride: nextLines,
      });
      return;
    }

    const nextManual = items.map((it) => {
      if (targetProductId && it.productId !== targetProductId) return it;
      if (confirmChange) {
        return {
          ...it,
          packagingLevels: applyConfirmToLevels(it.packagingLevels || []),
        };
      }
      return { ...it, packagingSaveMode: 'PURCHASE_ONLY' as PackagingSaveMode };
    });
    setItems(nextManual);
    void submitPurchase({
      ...retryOpts,
      manualItemsOverride: nextManual,
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitPurchase();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
        <div
          className={`bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong w-full ${
            step === 'scan_review' && scanDraft && !savedPurchase
              ? 'max-w-5xl'
              : 'max-w-2xl'
          } max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200`}
        >
          {/* Header */}
          <div className="px-4 sm:px-5 py-4 border-b border-nx-border flex items-center justify-between gap-2 bg-blue-50/60 dark:bg-blue-950/40 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-2xs shrink-0">
                <Truck size={22} weight="bold" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-nx-ink truncate">
                  {savedPurchase
                    ? 'Compra registrada'
                    : step === 'scan_review' && scanDraft
                      ? 'Revisar factura leída'
                      : 'Registrar compra a proveedor'}
                </h3>
                <p className="text-xs text-blue-800 dark:text-blue-200 truncate">
                  {savedPurchase
                    ? 'Existencias y lotes ingresados al inventario'
                    : step === 'scan_review' && scanDraft
                      ? 'Verificá los productos, cantidades y costos antes de guardar'
                      : 'Suma existencias al inventario y actualiza el último costo'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting || isLoadingPricePreview}
              aria-label="Cerrar modal"
              className="w-11 h-11 rounded-xl hover:bg-blue-100 dark:hover:bg-blue-950/60 text-nx-ink-2 hover:text-nx-ink flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              <X size={20} weight="bold" />
            </button>
          </div>

          {savedPurchase ? (
            /* Resumen post-guardado con los datos y lotes asignados por el API */
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-2.5 text-emerald-900 dark:text-emerald-200">
                <CheckCircle size={20} weight="fill" className="text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-xs text-emerald-950 dark:text-emerald-200">
                    La compra quedó registrada correctamente
                  </p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 break-words">
                    {savedPurchase.supplier?.name || 'Sin proveedor asignado'} ·{' '}
                    {savedPurchase.invoiceNumber
                      ? `Comprobante ${savedPurchase.invoiceNumber}`
                      : 'Sin n.º de comprobante'}{' '}
                    · {formatManaguaDate(savedPurchase.purchaseDate)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-nx-ink">
                    Detalle ingresado ({savedPurchase.items?.length || 0})
                  </span>
                  <span className="font-bold font-mono text-sm text-nx-ink">
                    Total: {formatCurrency(Number(savedPurchase.total || 0), currency)}
                  </span>
                </div>

                <div className="space-y-2">
                  {(savedPurchase.items || []).map((item) => {
                    const assignedLot = item.lotNumber || item.batchNumber;
                    const factor = roundFactor(Number(item.conversionFactor || 1));
                    const hasPkg = factor > 1;
                    const pkgLabelRaw =
                      item.presentationName ||
                      item.packagingLevels?.[0]?.name ||
                      'caja';
                    const pkgLabel = pluralizeUnitLabel(pkgLabelRaw, Number(item.quantity)).toLowerCase();
                    const baseLabel = resolveBaseUnitLabel(item.product);
                    const baseQty =
                      item.baseQty != null && Number(item.baseQty) > 0
                        ? Number(item.baseQty)
                        : computeBaseUnitsTotal(Number(item.quantity), factor);
                    const basePlural = pluralizeUnitLabel(baseLabel, baseQty).toLowerCase();
                    const baseCost = computeBaseUnitCost(Number(item.unitCost || 0), factor);
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/70 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-bold text-xs text-nx-ink break-words">
                            {item.product?.name || 'Producto'}
                          </span>
                          <span className="font-bold font-mono text-xs text-nx-ink shrink-0">
                            {formatCurrency(Number(item.subtotal || 0), currency)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-nx-ink-2">
                          {hasPkg ? (
                            <span>
                              {item.quantity} {pkgLabel} ({baseQty} {basePlural}) ·{' '}
                              {formatCurrency(Number(item.unitCost || 0), currency)}/
                              {pkgLabelRaw.trim().toLowerCase()} ·{' '}
                              {formatCurrency(baseCost, currency)}/{baseLabel.toLowerCase()}
                            </span>
                          ) : (
                            <span>
                              {formatQuantity(item.quantity, item.product?.unit || 'UND')} ×{' '}
                              {formatCurrency(Number(item.unitCost || 0), currency)}
                            </span>
                          )}
                          {assignedLot && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 font-mono font-semibold text-xs">
                              Lote: {assignedLot}
                            </span>
                          )}
                          {item.expiryDate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-nx-surface border border-nx-border-strong text-nx-ink-2 text-xs">
                              <CalendarBlank size={13} />
                              <span>
                                Vence:{' '}
                                {formatManaguaDate(
                                  /^\d{4}-\d{2}-\d{2}/.test(String(item.expiryDate))
                                    ? String(item.expiryDate).slice(0, 10)
                                    : item.expiryDate,
                                )}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => resetDraft(true)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
                >
                  Registrar otra compra
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold transition-colors cursor-pointer"
                >
                  Listo
                </button>
              </div>
            </div>
          ) : step === 'scan_review' && scanDraft ? (
            <InvoiceScanReview
              draft={scanDraft}
              onChangeDraft={(updater) =>
                setScanDraft((prev) => (prev ? updater(prev) : prev))
              }
              suppliers={suppliers}
              products={allProducts}
              businessCurrency={currency}
              businessTracksBatches={businessTracksBatches}
              businessTaxRate={businessTaxRate}
              isSubmitting={isSubmitting || isLoadingPricePreview}
              errorMsg={errorMsg}
              onClearError={() => setErrorMsg(null)}
              onBack={() => {
                setErrorMsg(null);
                setStep('manual');
              }}
              onSubmit={(opts) => submitPurchase({ forceDuplicate: Boolean(opts?.forceDuplicate) })}
              onOpenCreateSupplier={(initial) => handleOpenQuickCreateSupplier(initial)}
              onOpenCreateProductForLine={handleOpenQuickCreateProductForScanLine}
              onViewPurchase={onViewPurchase}
              formSuggestions={saleUnitsConfig.formSuggestions}
            />
          ) : (
            /* Formulario de captura */
            <form onSubmit={handleFormSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              {/* Inputs ocultos para lectura de factura con IA (archivo múltiple + cámara en celular) */}
              {canScanInvoice && (
                <>
                  <input
                    ref={fileInputRef}
                    data-testid="scan-file-input"
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                    onChange={handleScanFileSelected}
                    className="hidden"
                    aria-hidden="true"
                  />
                  <input
                    ref={cameraInputRef}
                    data-testid="scan-camera-input"
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleScanFileSelected}
                    className="hidden"
                    aria-hidden="true"
                  />

                  <div
                    onDragOver={(e) => {
                      if (isScanning || isSubmitting) return;
                      e.preventDefault();
                      setIsDraggingFile(true);
                    }}
                    onDragLeave={() => setIsDraggingFile(false)}
                    onDrop={(e) => {
                      if (isScanning || isSubmitting) return;
                      e.preventDefault();
                      setIsDraggingFile(false);
                      handleSelectScanFiles(e.dataTransfer.files);
                    }}
                    className={`p-3.5 rounded-2xl border transition-colors space-y-2.5 ${
                      isDraggingFile
                        ? 'border-blue-500 dark:border-blue-400 border-dashed bg-blue-100/60 dark:bg-blue-950/50'
                        : 'border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/30'
                    }`}
                  >
                    {isScanning ? (
                      <div
                        data-testid="scan-loading-state"
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-5 h-5 border-2 border-blue-600 dark:border-blue-300 border-t-transparent rounded-full animate-spin shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-blue-950 dark:text-blue-100">
                              Leyendo la factura…
                            </p>
                            {scanSlowWarning ? (
                              <p
                                data-testid="scan-slow-notice"
                                className="text-xs text-amber-800 dark:text-amber-300"
                              >
                                Está tardando más de lo normal; seguimos intentando.
                              </p>
                            ) : (
                              <p className="text-xs text-blue-800 dark:text-blue-200">
                                Extrayendo productos, cantidades y costos para que los revisés.
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          data-testid="scan-cancel-btn"
                          onClick={handleCancelScan}
                          className="w-full sm:w-auto min-h-[40px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink cursor-pointer shrink-0"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : isMultiPageMode || scanPages.length > 0 ? (
                      <div data-testid="scan-multipage-panel" className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-nx-ink-2">
                            Si la factura viene en varias fotos, agregalas en orden y sin repetir
                            renglones.
                          </p>
                          <span
                            data-testid="scan-pages-counter"
                            className="text-xs font-semibold text-nx-ink tabular-nums shrink-0"
                          >
                            {scanPages.length} de {MAX_SCAN_FILES} archivos ·{' '}
                            {formatInvoiceFileSize(
                              scanPages.reduce((sum, p) => sum + p.file.size, 0),
                            )}{' '}
                            / 12 MB
                          </span>
                        </div>

                        {scanPages.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isSubmitting}
                            className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-nx-border-strong hover:border-nx-ink bg-nx-surface text-center space-y-1 cursor-pointer disabled:opacity-50"
                          >
                            <p className="text-xs font-semibold text-nx-ink">
                              Agregá las fotos o documentos de la factura en orden
                            </p>
                            <p className="text-xs text-nx-ink-2">
                              JPG, PNG, WEBP o PDF · Hasta {MAX_SCAN_FILES} páginas, 12 MB en total
                            </p>
                          </button>
                        ) : (
                          <div
                            data-testid="scan-pages-list"
                            className="space-y-2 max-h-60 overflow-y-auto pr-0.5"
                          >
                            {scanPages.map((page, idx) => (
                              <div
                                key={page.id}
                                data-testid={`scan-page-row-${idx}`}
                                className="p-2.5 rounded-xl bg-nx-surface border border-nx-border-strong flex items-center gap-2.5"
                              >
                                {page.previewUrl ? (
                                  <img
                                    src={page.previewUrl}
                                    alt={`Página ${idx + 1}`}
                                    className="w-12 h-12 rounded-lg object-cover border border-nx-border shrink-0"
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60 flex items-center justify-center shrink-0">
                                    <FilePdf size={22} weight="regular" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold text-nx-ink">
                                    Página {idx + 1} de {scanPages.length}
                                  </div>
                                  <div className="text-xs text-nx-ink-2 truncate">
                                    {page.file.name} · {formatInvoiceFileSize(page.file.size)}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    data-testid={`scan-page-up-${idx}`}
                                    disabled={idx === 0 || isSubmitting}
                                    onClick={() => handleMoveScanPage(idx, -1)}
                                    title="Subir página"
                                    aria-label="Subir página"
                                    className="w-8 h-8 rounded-lg border border-nx-border-strong hover:bg-nx-surface-2 text-nx-ink-2 hover:text-nx-ink inline-flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                  >
                                    <ArrowUp size={14} weight="bold" />
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`scan-page-down-${idx}`}
                                    disabled={idx === scanPages.length - 1 || isSubmitting}
                                    onClick={() => handleMoveScanPage(idx, 1)}
                                    title="Bajar página"
                                    aria-label="Bajar página"
                                    className="w-8 h-8 rounded-lg border border-nx-border-strong hover:bg-nx-surface-2 text-nx-ink-2 hover:text-nx-ink inline-flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                                  >
                                    <ArrowDown size={14} weight="bold" />
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`scan-page-remove-${idx}`}
                                    disabled={isSubmitting}
                                    onClick={() => handleRemoveScanPage(page.id)}
                                    title="Quitar página"
                                    aria-label="Quitar página"
                                    className="w-8 h-8 rounded-lg border border-nx-border-strong hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-700 dark:hover:text-red-300 hover:border-red-300 dark:hover:border-red-700 text-nx-ink-2 inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash size={14} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              data-testid="scan-add-page-btn"
                              disabled={scanPages.length >= MAX_SCAN_FILES || isSubmitting}
                              onClick={() => fileInputRef.current?.click()}
                              className="min-h-[40px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Plus size={14} weight="bold" />
                              <span>Agregar otra página</span>
                            </button>
                            <button
                              type="button"
                              disabled={scanPages.length >= MAX_SCAN_FILES || isSubmitting}
                              onClick={() => cameraInputRef.current?.click()}
                              className="sm:hidden min-h-[40px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Camera size={15} weight="bold" />
                              <span>Tomar foto</span>
                            </button>
                            {scanPages.length === 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setScanError(null);
                                  setIsMultiPageMode(false);
                                }}
                                className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-nx-ink-2 hover:text-nx-ink cursor-pointer"
                              >
                                Cancelar
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            data-testid="scan-submit-pages-btn"
                            disabled={scanPages.length === 0 || isSubmitting}
                            onClick={() => {
                              void runInvoiceScan(scanPages.map((p) => p.file));
                            }}
                            className="w-full sm:w-auto min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <Sparkle size={14} weight="fill" />
                            <span>Leer factura</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                              <Sparkle size={18} weight="duotone" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-nx-ink">
                                Cargar desde factura del proveedor
                              </p>
                              <p className="text-xs text-nx-ink-2">
                                Subí hasta {MAX_SCAN_FILES} fotos o PDF de la misma factura (JPG,
                                PNG, WEBP o PDF · máx. 10 MB por archivo, 12 MB en total).
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              disabled={isSubmitting}
                              className="min-h-[42px] px-3.5 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <FileText size={16} weight="bold" />
                              <span>Leer factura con foto o PDF</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => cameraInputRef.current?.click()}
                              disabled={isSubmitting}
                              className="sm:hidden min-h-[42px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              <Camera size={16} weight="bold" />
                              <span>Tomar foto</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-blue-200/70 dark:border-blue-800/50">
                          <span className="text-xs text-nx-ink-2">
                            ¿Tu factura viene en varias páginas o fotos?
                          </span>
                          <button
                            type="button"
                            data-testid="scan-multipage-mode-btn"
                            disabled={isSubmitting}
                            onClick={() => {
                              setScanError(null);
                              setIsMultiPageMode(true);
                            }}
                            className="min-h-[36px] px-3 rounded-xl border border-blue-300 dark:border-blue-700 bg-nx-surface hover:bg-blue-100/70 dark:hover:bg-blue-900/40 text-xs font-semibold text-blue-800 dark:text-blue-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Plus size={14} weight="bold" />
                            <span>Armar factura de varias páginas</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {scanDraft && !isScanning && (
                      <div className="pt-2 border-t border-blue-200/70 dark:border-blue-800/50 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-blue-900 dark:text-blue-200">
                          Tenés una factura leída lista para revisar ({scanDraft.lines.length}{' '}
                          {scanDraft.lines.length === 1 ? 'línea' : 'líneas'}).
                        </span>
                        <button
                          type="button"
                          onClick={() => setStep('scan_review')}
                          className="min-h-[36px] px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Volver a la revisión
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {scanError && (
                <div
                  data-testid="scan-error-banner"
                  className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 rounded-xl space-y-2.5 text-xs text-amber-950 dark:text-amber-200"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <WarningCircle
                      size={18}
                      weight="fill"
                      className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p
                        data-testid="scan-error-message"
                        className="font-semibold break-words"
                      >
                        {scanError.message}
                      </p>
                      {scanError.detailLine && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-nx-ink-2">
                          <span
                            data-testid="scan-error-detail"
                            className="font-mono break-all"
                          >
                            Detalle: {scanError.detailLine}
                          </span>
                          {scanError.copyText && (
                            <button
                              type="button"
                              data-testid="scan-copy-detail-btn"
                              onClick={handleCopyScanDetail}
                              className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              {copiedScanDetail ? (
                                <>
                                  <Check size={13} weight="bold" />
                                  <span>Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={13} weight="bold" />
                                  <span>Copiar detalle</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {scanError.retryable && lastScanFilesRef.current.length > 0 && (
                      <button
                        type="button"
                        data-testid="scan-retry-btn"
                        disabled={isScanning}
                        onClick={handleRetryScan}
                        className="min-h-[38px] px-3.5 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <ArrowsClockwise size={14} weight="bold" />
                        <span>Probar de nuevo</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setScanError(null);
                        searchInputRef.current?.focus();
                      }}
                      className="min-h-[38px] px-3 rounded-xl border border-amber-400 dark:border-amber-700 bg-nx-surface hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold text-amber-950 dark:text-amber-100 shrink-0 cursor-pointer"
                    >
                      Registrar la compra a mano
                    </button>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl flex items-start gap-2.5 text-xs text-red-800 dark:text-red-200">
                  <WarningCircle size={18} weight="fill" className="text-red-600 dark:text-red-300 shrink-0 mt-0.5" />
                  <span className="break-words">{errorMsg}</span>
                </div>
              )}

              {/* Datos generales de la compra */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-semibold text-xs text-nx-ink block">Proveedor</label>
                    <button
                      type="button"
                      onClick={() => handleOpenQuickCreateSupplier()}
                      className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                    >
                      <Plus size={12} weight="bold" />
                      <span>Nuevo proveedor</span>
                    </button>
                  </div>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                  >
                    <option value="">Sin proveedor asignado</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="font-semibold text-xs text-nx-ink block">
                    N.º de comprobante
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="Ej. COMP-00123"
                    className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 min-w-0">
                  <label className="font-semibold text-xs text-nx-ink block">
                    Fecha de compra
                  </label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="font-semibold text-xs text-nx-ink block">
                    Observaciones / Notas
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Compra al contado, referencia interna, etc."
                    className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
              </div>

              {/* Buscador de productos + escaneo Enter + creación rápida */}
              <div className="space-y-1.5 pt-2 border-t border-nx-border">
                <label className="font-semibold text-xs text-nx-ink block">
                  Agregar productos a la compra
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <MagnifyingGlass
                      size={16}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={productSearch}
                      onFocus={() => setIsSearchingProduct(true)}
                      onChange={(e) => {
                        setProductSearch(e.target.value);
                        setIsSearchingProduct(true);
                      }}
                      onKeyDown={handleProductSearchKeyDown}
                      placeholder="Buscá por nombre, código o escaneá código de barras..."
                      className="w-full h-11 pl-10 pr-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink shadow-2xs"
                    />

                    {isSearchingProduct && productSearch.trim() !== '' && (
                      <div className="absolute top-full left-0 right-0 mt-1 bg-nx-surface rounded-2xl border border-nx-border-strong shadow-xl overflow-hidden z-20 divide-y divide-nx-border max-h-64 overflow-y-auto">
                        {filteredProducts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => addOrIncrementProduct(p)}
                            className="w-full text-left p-3 hover:bg-nx-surface-2 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-xs text-nx-ink break-words">
                                {p.name}
                              </p>
                              <p className="text-xs text-nx-ink-2">
                                {p.sku || p.barcode || 'Sin código'} · Existencia:{' '}
                                {formatQuantity(p.stock || 0, p.unit || 'UND')}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-xs font-mono font-semibold text-nx-ink-2 block">
                                Costo: {formatCurrency(p.cost || 0, currency)}
                              </span>
                              <span className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                                + Agregar
                              </span>
                            </div>
                          </button>
                        ))}

                        {filteredProducts.length === 0 && (
                          <div className="p-3 text-xs text-nx-ink-2">
                            No encontramos ningún producto con «{productSearch.trim()}».
                          </div>
                        )}

                        {!findExactCodeProduct(productSearch) && (
                          <button
                            type="button"
                            onClick={() => handleOpenQuickCreateProduct(productSearch)}
                            className="w-full min-h-[44px] px-3 py-2.5 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-950/60 text-purple-800 dark:text-purple-200 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors text-left"
                          >
                            <Plus size={16} weight="bold" className="shrink-0" />
                            <span className="break-words">
                              Crear producto nuevo «{productSearch.trim()}»
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <BarcodeScanButton
                    title="Escanear producto para compra"
                    testId="create-purchase-scan-btn"
                    onManualEntry={() => searchInputRef.current?.focus()}
                    onDetected={async (code) => {
                      const localHit = findExactCodeProduct(code);
                      if (localHit) {
                        addOrIncrementProduct(localHit);
                        toast.success(`Agregado: ${localHit.name}`);
                        return;
                      }
                      const apiHit = await lookupProductByBarcodeViaApi(code, user?.businessId);
                      if (apiHit.status === 'found') {
                        addOrIncrementProduct(apiHit.product);
                        toast.success(`Agregado: ${apiHit.product.name}`);
                      } else if (apiHit.status === 'error') {
                        setProductSearch(code);
                        setIsSearchingProduct(true);
                        toast.error('No se pudo comprobar');
                      } else {
                        setProductSearch(code);
                        setIsSearchingProduct(true);
                        toast.error('No encontramos ningún producto con ese código.');
                      }
                    }}
                  />
                </div>
              </div>

              {/* Líneas de productos agregados */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-nx-ink">
                    Productos agregados ({items.length})
                  </span>
                  <span className="text-xs font-bold font-mono text-nx-ink">
                    Total estimado: {formatCurrency(totalPurchasePreview, currency)}
                  </span>
                </div>

                {items.length === 0 ? (
                  <div className="p-6 text-center bg-nx-surface-2/70 border border-nx-border rounded-2xl text-nx-ink-2 space-y-1">
                    <Package size={28} className="mx-auto text-nx-ink-3 mb-1" />
                    <p className="text-xs font-semibold text-nx-ink-2">
                      Todavía no agregaste productos
                    </p>
                    <p className="text-xs text-nx-ink-2">
                      Buscá arriba o creá un producto nuevo para ingresarlo en esta compra.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((it) => {
                      const prodObj = allProducts.find((p) => p.id === it.productId);
                      const itemFactor = roundFactor(Number(it.conversionFactor || 1));
                      const baseUnitLabel = resolveBaseUnitLabel(prodObj, it.baseUnitLabel);
                      const baseUnitCost = computeBaseUnitCost(it.unitCost, itemFactor);
                      const isManualPkgOpen = expandedManualPkgProductId === it.productId;
                      const unitDisplay = it.presentationName || baseUnitLabel;
                      const requiresLot = businessTracksBatches && it.tracksBatches;
                      const isExpiredDate = Boolean(
                        requiresLot && it.expiryDate && it.expiryDate < todayYMD,
                      );

                      return (
                        <div
                          key={it.productId}
                          data-testid={`manual-purchase-row-${it.productId}`}
                          className="p-3 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h4 className="font-bold text-xs text-nx-ink break-words">
                                  {it.productName}
                                </h4>
                                <span className="px-2 py-0.5 rounded-md bg-nx-surface-2 text-nx-ink-2 font-semibold text-xs">
                                  {it.unit}
                                </span>
                              </div>
                              <p className="text-xs text-nx-ink-2">
                                {it.previousCost !== null
                                  ? `Antes ${formatCurrency(it.previousCost, currency)} / ${baseUnitLabel.toLowerCase()}`
                                  : `Sin costo anterior por ${baseUnitLabel.toLowerCase()}`}
                                {itemFactor > 1 && (
                                  <span className="ml-1.5 font-mono text-nx-ink">
                                    · Ahora {formatCurrency(baseUnitCost, currency)} /{' '}
                                    {baseUnitLabel.toLowerCase()}
                                  </span>
                                )}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(it.productId)}
                              aria-label={`Quitar ${it.productName}`}
                              className="w-11 h-11 rounded-xl text-nx-ink-3 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                            >
                              <Trash size={17} />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2 border-t border-nx-border items-end">
                            <div>
                              <label className="text-xs text-nx-ink-2 block font-semibold mb-1">
                                Cantidad ({unitDisplay})
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0.001"
                                data-testid={`manual-qty-${it.productId}`}
                                value={it.quantityInput}
                                onChange={(e) =>
                                  handleQuantityChange(it.productId, e.target.value)
                                }
                                placeholder="1"
                                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs font-bold text-nx-ink focus:outline-none focus:border-nx-ink font-mono"
                              />
                            </div>

                            <div>
                              <span className="text-xs text-nx-ink-2 block font-semibold mb-1">
                                Unidad / empaque
                              </span>
                              <div className="h-11 flex items-center">
                                <PurchaseUnitButton
                                  testId={`manual-unit-btn-${it.productId}`}
                                  levels={it.packagingLevels}
                                  presentationName={it.presentationName}
                                  conversionFactor={itemFactor}
                                  baseUnitLabel={baseUnitLabel}
                                  isOpen={isManualPkgOpen}
                                  onToggle={() =>
                                    setExpandedManualPkgProductId(
                                      isManualPkgOpen ? null : it.productId,
                                    )
                                  }
                                />
                              </div>
                            </div>

                            <div>
                              <label className="text-xs text-nx-ink-2 block font-semibold mb-1">
                                Costo por {unitDisplay}
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                data-testid={`manual-cost-${it.productId}`}
                                value={it.unitCostInput}
                                onChange={(e) => handleCostChange(it.productId, e.target.value)}
                                placeholder="0.00"
                                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs font-bold text-nx-ink focus:outline-none focus:border-nx-ink font-mono"
                              />
                            </div>

                            <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between sm:justify-center">
                              <span className="text-xs text-nx-ink-2 font-semibold">Subtotal</span>
                              <div className="text-right">
                                <span className="text-sm font-bold font-mono text-nx-ink block">
                                  {formatCurrency(it.subtotal, currency)}
                                </span>
                                {itemFactor > 1 && (
                                  <span className="text-xs text-nx-ink-2 block break-words">
                                    {formatLineBaseUnitsBreakdown({
                                      quantity: it.quantity,
                                      packagingName:
                                        it.packagingLevels?.[0]?.name ||
                                        it.presentationName ||
                                        'empaque',
                                      conversionFactor: itemFactor,
                                      baseUnitLabel,
                                    })}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {isManualPkgOpen && (
                            <PurchasePackagingEditor
                              testId={`manual-packaging-editor-${it.productId}`}
                              productId={it.productId}
                              product={prodObj}
                              quantity={it.quantity}
                              unitCost={it.unitCost}
                              baseUnitLabel={baseUnitLabel}
                              levels={it.packagingLevels}
                              presentationId={it.presentationId}
                              presentationName={it.presentationName}
                              conversionFactor={itemFactor}
                              saveMode={it.packagingSaveMode}
                              currency={currency}
                              formSuggestions={saleUnitsConfig.formSuggestions}
                              onChange={(next) => {
                                setItems((prev) =>
                                  prev.map((curr) =>
                                    curr.productId === it.productId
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
                                );
                              }}
                              onClose={() => setExpandedManualPkgProductId(null)}
                            />
                          )}

                          {requiresLot && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-nx-border bg-purple-50/40 dark:bg-purple-950/40 p-2.5 rounded-xl">
                              <div>
                                <label className="text-xs text-nx-ink block font-semibold mb-1">
                                  Lote (opcional)
                                </label>
                                <input
                                  type="text"
                                  maxLength={100}
                                  value={it.lotNumber}
                                  onChange={(e) => handleLotChange(it.productId, e.target.value)}
                                  placeholder="Automático"
                                  className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink font-mono focus:outline-none focus:border-purple-600"
                                />
                                <p className="mt-1 text-xs text-nx-ink-2">
                                  Automático si lo dejás vacío.
                                </p>
                              </div>

                              <div>
                                <label className="text-xs text-nx-ink block font-semibold mb-1">
                                  Vencimiento <span className="text-red-600 dark:text-red-300">*</span>
                                </label>
                                <input
                                  id={`purchase-expiry-${it.productId}`}
                                  type="date"
                                  value={it.expiryDate}
                                  onChange={(e) => handleExpiryChange(it.productId, e.target.value)}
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

              {/* 452c (HACER A.6): Sección opcional colapsada "IVA y descuento de la factura" */}
              {items.length > 0 && (
                <div className="rounded-2xl border border-nx-border-strong bg-nx-surface-2/50 overflow-hidden">
                  <button
                    type="button"
                    data-testid="manual-toggle-financials-btn"
                    onClick={() => {
                      setManualFinOpen((prev) => {
                        const next = !prev;
                        if (next && !manualTaxRateStr) {
                          const defaultPct =
                            businessTaxRate != null && businessTaxRate > 0
                              ? Math.round(
                                  (businessTaxRate > 1 ? businessTaxRate : businessTaxRate * 100) *
                                    100,
                                ) / 100
                              : 15;
                          setManualTaxRateStr(String(defaultPct));
                        }
                        return next;
                      });
                    }}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
                  >
                    <span>IVA y descuento de la factura (opcional)</span>
                    <span className="text-blue-700 dark:text-blue-300">
                      {manualFinOpen ? 'Ocultar' : 'Agregar'}
                    </span>
                  </button>

                  {manualFinOpen && (
                    <div
                      data-testid="manual-financials-section"
                      className="px-4 pb-4 pt-2 border-t border-nx-border space-y-3 text-xs"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label
                            htmlFor="manual-fin-discount"
                            className="block text-nx-ink-2 font-medium mb-1"
                          >
                            Descuento general (sin IVA)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              id="manual-fin-discount"
                              data-testid="manual-fin-discount-input"
                              type="number"
                              step="0.01"
                              min="0"
                              value={manualDiscountStr}
                              onChange={(e) => setManualDiscountStr(e.target.value)}
                              placeholder="0"
                              className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-nx-ink"
                            />
                            <select
                              aria-label="Tipo de descuento"
                              value={manualDiscountMode}
                              onChange={(e) =>
                                setManualDiscountMode(
                                  e.target.value === 'AMOUNT' ? 'AMOUNT' : 'PCT',
                                )
                              }
                              className="h-10 px-2.5 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink"
                            >
                              <option value="PCT">%</option>
                              <option value="AMOUNT">{currency === 'USD' ? 'US$' : 'C$'}</option>
                            </select>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="manual-fin-tax-rate"
                            className="block text-nx-ink-2 font-medium mb-1"
                          >
                            IVA (%)
                          </label>
                          <input
                            id="manual-fin-tax-rate"
                            data-testid="manual-fin-tax-rate-input"
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            value={manualTaxRateStr}
                            onChange={(e) => {
                              setManualTaxRateStr(e.target.value);
                              setManualTaxEditedManually(false);
                            }}
                            placeholder="15"
                            className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-nx-ink"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="manual-fin-tax-amount"
                            className="block text-nx-ink-2 font-medium mb-1"
                          >
                            Monto de IVA
                          </label>
                          <input
                            id="manual-fin-tax-amount"
                            data-testid="manual-fin-tax-amount-input"
                            type="number"
                            step="0.01"
                            min="0"
                            value={
                              manualTaxEditedManually
                                ? manualTaxAmountStr
                                : manualFinancialPreview
                                  ? manualFinancialPreview.taxAmount.toFixed(2)
                                  : '0.00'
                            }
                            onChange={(e) => {
                              setManualTaxAmountStr(e.target.value);
                              setManualTaxEditedManually(true);
                            }}
                            className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-nx-ink"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-nx-ink-2 font-medium">
                          Costos ingresados en las líneas:
                        </span>
                        <button
                          type="button"
                          onClick={() => setManualCostIncludesTax(false)}
                          className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                            !manualCostIncludesTax
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100'
                              : 'bg-nx-surface border-nx-border-strong text-nx-ink-2'
                          }`}
                        >
                          Sin IVA
                        </button>
                        <button
                          type="button"
                          onClick={() => setManualCostIncludesTax(true)}
                          className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                            manualCostIncludesTax
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100'
                              : 'bg-nx-surface border-nx-border-strong text-nx-ink-2'
                          }`}
                        >
                          Con IVA
                        </button>
                      </div>

                      {manualFinancialPreview && (
                        <div className="p-3 rounded-xl bg-nx-surface border border-nx-border space-y-1">
                          <div className="flex items-center justify-between font-mono">
                            <span className="font-sans text-nx-ink-2">Subtotal</span>
                            <span className="text-nx-ink">
                              {formatCurrency(manualFinancialPreview.subtotal, currency)}
                            </span>
                          </div>
                          {manualFinancialPreview.discountAmount > 0 && (
                            <div className="flex items-center justify-between font-mono text-emerald-800 dark:text-emerald-300">
                              <span className="font-sans">
                                Descuento
                                {manualFinancialPreview.discountPct != null
                                  ? ` (${round2(manualFinancialPreview.discountPct)} %)`
                                  : ''}
                              </span>
                              <span>
                                −{formatCurrency(manualFinancialPreview.discountAmount, currency)}
                              </span>
                            </div>
                          )}
                          {manualFinancialPreview.taxAmount > 0 && (
                            <div className="flex items-center justify-between font-mono">
                              <span className="font-sans text-nx-ink-2">IVA</span>
                              <span className="text-nx-ink">
                                {formatCurrency(manualFinancialPreview.taxAmount, currency)}
                              </span>
                            </div>
                          )}
                          <div className="pt-1 border-t border-nx-border flex items-center justify-between font-mono font-bold text-nx-ink">
                            <span className="font-sans">Total a pagar</span>
                            <span>
                              {formatCurrency(manualFinancialPreview.invoiceTotal, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between font-mono text-nx-ink-2">
                            <span className="font-sans">
                              Costo que entra al inventario (
                              {manualCostIncludesTax ? 'con IVA' : 'sin IVA'})
                            </span>
                            <span>
                              {formatCurrency(manualFinancialPreview.inventoryCostTotal, currency)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting || isLoadingPricePreview}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="save-purchase-btn"
                  disabled={isSubmitting || isLoadingPricePreview || items.length === 0}
                  className="w-full sm:w-auto min-h-[44px] px-6 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting || isLoadingPricePreview ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Truck size={16} weight="bold" />
                      <span>
                        Guardar compra (
                        {formatCurrency(
                          manualFinancialPreview
                            ? manualFinancialPreview.invoiceTotal
                            : totalPurchasePreview,
                          currency,
                        )}
                        )
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Confirmación de lote con fecha ya vencida */}
      {expiredItemsToConfirm && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <WarningCircle size={22} weight="fill" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-nx-ink">
                    ¿Registrar lote vencido?
                  </h4>
                  <p className="text-xs text-nx-ink-2 mt-1">
                    Los siguientes productos tienen una fecha de vencimiento anterior a hoy:
                  </p>
                </div>
              </div>

              <ul className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-1 text-xs text-amber-950 dark:text-amber-200">
                {expiredItemsToConfirm.map((it) => (
                  <li key={it.key} className="break-words">
                    • <strong>{it.productName}</strong> — vence el{' '}
                    {formatCalendarDate(it.expiryDate)}
                  </li>
                ))}
              </ul>
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExpiredItemsToConfirm(null)}
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
              >
                Revisar fechas
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setExpiredItemsToConfirm(null);
                  submitPurchase({ bypassExpiredConfirm: true });
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
              >
                Registrar de todos modos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación de comprobante duplicado (409 DUPLICATE_PURCHASE_INVOICE) */}
      {duplicateConfirmMessage && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <WarningCircle size={22} weight="fill" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-nx-ink">Comprobante duplicado</h4>
                  <p className="text-xs text-nx-ink-2 mt-1 break-words">
                    {duplicateConfirmMessage}
                  </p>
                </div>
              </div>
              <p className="text-xs text-nx-ink-2">
                ¿Querés registrar igualmente esta compra con el mismo n.º de comprobante?
              </p>
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDuplicateConfirmMessage(null)}
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setDuplicateConfirmMessage(null);
                  submitPurchase({ forceDuplicate: true, bypassExpiredConfirm: true });
                }}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Registrar de todos modos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación 409 PRESENTATION_FACTOR_CHANGE_REQUIRES_CONFIRMATION (390e) */}
      {factorChangeConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="factor-change-confirm-modal"
          className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="p-5 space-y-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <WarningCircle size={22} weight="fill" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h4 className="text-sm font-bold text-nx-ink">
                    {factorChangeConfirm.title}
                  </h4>
                  <p className="text-xs text-nx-ink-2 leading-relaxed break-words">
                    {factorChangeConfirm.message}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2">
              <button
                type="button"
                data-testid="factor-change-purchase-only-btn"
                disabled={isSubmitting}
                onClick={() => handleResolveFactorChangeConfirm(false)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink hover:bg-nx-surface-2 cursor-pointer disabled:opacity-50"
              >
                Solo para esta compra
              </button>
              <button
                type="button"
                data-testid="factor-change-confirm-btn"
                disabled={isSubmitting}
                onClick={() => handleResolveFactorChangeConfirm(true)}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {factorChangeConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Aviso de precios sugeridos por cambio de costo antes de guardar (386f + 390e presentaciones) */}
      {priceSuggestionsModal && (() => {
        const sameGroup: PurchasePriceSuggestionItem[] = [
          ...(priceSuggestionsModal.sameSupplier || []),
          ...(priceSuggestionsModal.general || []),
        ];
        const otherGroup: PurchasePriceSuggestionItem[] =
          priceSuggestionsModal.otherSupplier || [];
        const allGroup = [...sameGroup, ...otherGroup];
        const hasAnyPresentations = allGroup.some(
          (item) => Array.isArray(item.presentations) && item.presentations.length > 0,
        );
        const selectedCount = allGroup.filter((item) =>
          Boolean(selectedSuggestionIds[item.productId]),
        ).length;

        const renderSuggestionRow = (item: PurchasePriceSuggestionItem) => {
          const checked = Boolean(selectedSuggestionIds[item.productId]);
          const hasPct =
            item.costChangePercent !== null &&
            item.costChangePercent !== undefined &&
            Number.isFinite(Number(item.costChangePercent));
          const pct = hasPct ? Number(item.costChangePercent) : 0;
          const pctSign = pct > 0 ? '+' : '';
          const isBigChange = hasPct && Math.abs(pct) >= BIG_COST_CHANGE_PCT;
          const presList = Array.isArray(item.presentations) ? item.presentations : [];

          return (
            <div
              key={item.productId}
              data-testid={`price-suggestion-row-${item.productId}`}
              className="py-2.5 px-2.5 space-y-2 hover:bg-nx-surface-2/60 transition-colors"
            >
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid={`price-suggestion-checkbox-${item.productId}`}
                  checked={checked}
                  onChange={(e) => {
                    const isChecked = e.target.checked;
                    setSelectedSuggestionIds((prev) => ({
                      ...prev,
                      [item.productId]: isChecked,
                    }));
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-nx-border-strong text-nx-ink focus:ring-0 shrink-0 cursor-pointer"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-nx-ink text-xs break-words">
                      {item.name}
                    </span>
                    {item.sku && (
                      <span className="font-mono text-xs text-nx-ink-2">
                        ({item.sku})
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-nx-ink-2 break-words">
                    {item.comparisonLabel}
                  </div>
                  <div className="text-xs text-nx-ink-2 tabular-nums break-words">
                    Costo {formatCurrency(item.previousCost, currency)} →{' '}
                    <strong className="text-nx-ink font-semibold">
                      {formatCurrency(item.newCost, currency)}
                    </strong>
                    {hasPct ? ` (${pctSign}${pct.toFixed(1)} %)` : ''} · Precio sugerido{' '}
                    <strong className="text-nx-ink font-semibold">
                      {formatCurrency(item.suggestedPrice, currency)}
                    </strong>{' '}
                    (actual {formatCurrency(item.currentPrice, currency)})
                  </div>
                  {isBigChange && (
                    <div
                      data-testid={`price-suggestion-big-change-${item.productId}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-medium"
                    >
                      <WarningCircle size={13} weight="fill" className="shrink-0" />
                      <span>Cambio grande de costo: revisalo</span>
                    </div>
                  )}
                </div>
              </label>

              {/* 390e: Tabla de presentaciones (desktop) y filas apiladas (celular) */}
              {presList.length > 0 && (
                <div
                  data-testid={`price-suggestion-presentations-${item.productId}`}
                  className="sm:ml-6 rounded-xl border border-nx-border-strong bg-nx-surface overflow-hidden"
                >
                  <div className="hidden sm:grid sm:grid-cols-[1.4fr_0.9fr_1fr_0.8fr] gap-2 px-2.5 py-1.5 bg-nx-surface-2 border-b border-nx-border text-xs font-semibold text-nx-ink-2 items-center">
                    <span>Presentación</span>
                    <span className="text-right">Costo calc.</span>
                    <span className="text-right">Precio sugerido</span>
                    <span className="text-center">Se vende así</span>
                  </div>
                  <div className="divide-y divide-nx-border">
                    {presList.map((pr) => {
                      const pKey = pr.presentationId || pr.name;
                      const draft = presentationPriceDrafts[item.productId]?.[pKey] ?? {
                        priceText:
                          Number(pr.suggestedPrice) > 0
                            ? String(Math.round(Number(pr.suggestedPrice) * 100) / 100)
                            : '',
                        sellEnabled: Boolean(pr.sellEnabled),
                      };
                      return (
                        <div
                          key={pKey}
                          className="p-2.5 sm:py-1.5 grid grid-cols-1 sm:grid-cols-[1.4fr_0.9fr_1fr_0.8fr] gap-2 items-center text-xs"
                        >
                          <div className="font-medium text-nx-ink break-words">
                            {pr.name} (×{Number(pr.factor)})
                            {pr.isNew && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-nx-accent-soft text-nx-accent-ink border border-nx-accent-border text-xs font-medium">
                                Nueva
                              </span>
                            )}
                          </div>
                          <div className="flex sm:block items-center justify-between sm:text-right font-mono text-nx-ink-2 tabular-nums">
                            <span className="sm:hidden font-sans text-nx-ink-2">Costo calc.:</span>
                            <span>{formatCurrency(Number(pr.newCost || 0), currency)}</span>
                          </div>
                          <div className="flex sm:justify-end items-center justify-between gap-2">
                            <span className="sm:hidden text-nx-ink-2">Precio sugerido:</span>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              data-testid={`pres-price-input-${item.productId}-${pKey}`}
                              value={draft.priceText}
                              onChange={(e) => {
                                const val = e.target.value.replace(',', '.');
                                if (val !== '' && !/^\d*\.?\d*$/.test(val)) return;
                                setPresPriceError(null);
                                setPresentationPriceDrafts((prev) => ({
                                  ...prev,
                                  [item.productId]: {
                                    ...(prev[item.productId] || {}),
                                    [pKey]: { ...draft, priceText: val },
                                  },
                                }));
                              }}
                              placeholder="0.00"
                              className="w-24 min-h-[34px] px-2 py-1 text-right font-mono text-xs bg-nx-surface-2 border border-nx-border-strong rounded-lg text-nx-ink focus:outline-none focus:border-nx-ink"
                            />
                          </div>
                          <div className="flex sm:justify-center items-center justify-between gap-2">
                            <span className="sm:hidden text-nx-ink-2">Se vende así:</span>
                            <input
                              type="checkbox"
                              data-testid={`pres-sell-toggle-${item.productId}-${pKey}`}
                              checked={Boolean(draft.sellEnabled)}
                              onChange={(e) => {
                                const nextSell = e.target.checked;
                                const numPrice = parseFloat(draft.priceText);
                                if (nextSell && (!Number.isFinite(numPrice) || numPrice <= 0)) {
                                  setPresPriceError(
                                    'Poné un precio de venta antes de habilitar la venta de esta presentación.',
                                  );
                                  return;
                                }
                                setPresPriceError(null);
                                setPresentationPriceDrafts((prev) => ({
                                  ...prev,
                                  [item.productId]: {
                                    ...(prev[item.productId] || {}),
                                    [pKey]: { ...draft, sellEnabled: nextSell },
                                  },
                                }));
                              }}
                              className="h-4 w-4 rounded border-nx-border-strong text-nx-ink focus:ring-0 cursor-pointer"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        };

        return (
          <div
            data-testid="price-suggestions-modal"
            className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <div
              className={`bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full ${
                hasAnyPresentations ? 'max-w-2xl' : 'max-w-xl'
              } max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in duration-200`}
            >
              <div className="p-5 pb-3 flex items-start gap-3 shrink-0">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <WarningCircle size={22} weight="fill" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-nx-ink">
                    Precios sugeridos por cambio de costo
                  </h4>
                  <p className="text-xs text-nx-ink-2 mt-0.5">
                    Elegí a qué productos querés actualizarles el precio de venta al guardar esta
                    compra.
                  </p>
                </div>
              </div>

              {presPriceError && (
                <div
                  role="alert"
                  data-testid="price-suggestions-pres-error"
                  className="mx-5 mb-2 p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-800/70 text-red-800 dark:text-red-200 text-xs flex items-center gap-2 shrink-0"
                >
                  <WarningCircle size={15} weight="fill" className="shrink-0" />
                  <span>{presPriceError}</span>
                </div>
              )}

              <div className="px-5 pb-3 overflow-y-auto space-y-3 flex-1">
                {sameGroup.length > 0 && (
                  <div
                    data-testid="price-suggestions-same-section"
                    className="border border-nx-border-strong rounded-xl overflow-hidden bg-nx-surface-2/60"
                  >
                    <div className="px-3 py-2 bg-nx-surface border-b border-nx-border text-xs font-semibold text-nx-ink">
                      Cambió el costo con este proveedor
                    </div>
                    <div className="divide-y divide-nx-border">
                      {sameGroup.map(renderSuggestionRow)}
                    </div>
                  </div>
                )}

                {otherGroup.length > 0 && (
                  <div
                    data-testid="price-suggestions-other-section"
                    className="border border-nx-border-strong rounded-xl overflow-hidden bg-nx-surface-2/60"
                  >
                    <div className="px-3 py-2 bg-nx-surface border-b border-nx-border space-y-0.5">
                      <div className="text-xs font-semibold text-nx-ink">
                        Costo anterior de otro proveedor
                      </div>
                      <p className="text-xs text-nx-ink-2">
                        Antes lo comprabas a otro proveedor; el costo puede ser distinto sin que
                        haya subido o bajado.
                      </p>
                    </div>
                    <div className="divide-y divide-nx-border">
                      {otherGroup.map(renderSuggestionRow)}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="price-suggestions-revisar-btn"
                  disabled={isSubmitting}
                  onClick={() => {
                    setPriceSuggestionsModal(null);
                    setPresPriceError(null);
                  }}
                  className="w-full sm:w-auto min-h-[42px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface text-nx-ink-2 hover:bg-nx-surface-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  Revisar
                </button>
                <button
                  type="button"
                  data-testid="price-suggestions-mantener-btn"
                  disabled={isSubmitting}
                  onClick={() => {
                    setPriceSuggestionsModal(null);
                    setPresPriceError(null);
                    void submitPurchase({
                      bypassExpiredConfirm: true,
                      priceAction: 'KEEP_ALL',
                    });
                  }}
                  className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-nx-ink hover:bg-nx-surface-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Mantener
                </button>
                <button
                  type="button"
                  data-testid="price-suggestions-update-selected-btn"
                  disabled={isSubmitting || (selectedCount === 0 && !hasAnyPresentations)}
                  onClick={() => {
                    const overrides: Record<string, number> = {};
                    const presUpdates: PendingPresentationPriceUpdate[] = [];

                    for (const item of allGroup) {
                      if (selectedSuggestionIds[item.productId]) {
                        overrides[item.productId] = item.suggestedPrice;
                      }
                      for (const pr of item.presentations || []) {
                        const pKey = pr.presentationId || pr.name;
                        const d = presentationPriceDrafts[item.productId]?.[pKey];
                        if (!d) continue;
                        const numPrice = parseFloat(d.priceText);
                        if (d.sellEnabled && (!Number.isFinite(numPrice) || numPrice <= 0)) {
                          setPresPriceError(
                            'Poné un precio de venta antes de habilitar la venta de esta presentación.',
                          );
                          return;
                        }
                        if (Number.isFinite(numPrice) && numPrice >= 0) {
                          presUpdates.push({
                            productId: item.productId,
                            presentationId: pr.presentationId,
                            name: pr.name,
                            newPrice: Math.round(numPrice * 100) / 100,
                            sellEnabled: Boolean(d.sellEnabled),
                          });
                        }
                      }
                    }

                    setPriceSuggestionsModal(null);
                    setPresPriceError(null);
                    void submitPurchase({
                      bypassExpiredConfirm: true,
                      priceAction: 'SELECTED',
                      selectedPriceOverrides: overrides,
                      selectedPresentationUpdates: presUpdates,
                    });
                  }}
                  className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shadow-xs disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  Actualizar seleccionados
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Alta rápida de proveedor */}
      <SupplierModal
        isOpen={isSupplierModalOpen}
        initialName={quickSupplierInitialName}
        initialTaxId={quickSupplierInitialTaxId}
        existingSuppliers={suppliers}
        onClose={() => setIsSupplierModalOpen(false)}
        onSaved={(created) => {
          setSessionSuppliers((prev) => [
            created,
            ...prev.filter((s) => s.id !== created.id),
          ]);
          setSupplierId(created.id);
          setScanDraft((prev) =>
            prev ? { ...prev, supplierId: created.id } : prev,
          );
          setIsSupplierModalOpen(false);
          queryClient.invalidateQueries({ queryKey: ['pos', 'suppliers'] });
        }}
        onSelectExisting={(existing) => {
          setSupplierId(existing.id);
          setScanDraft((prev) =>
            prev ? { ...prev, supplierId: existing.id } : prev,
          );
          setIsSupplierModalOpen(false);
        }}
      />

      {/* Alta rápida de producto */}
      <ProductModal
        isOpen={isProductModalOpen}
        product={null}
        categories={categories}
        business={business}
        posSettings={posSettings}
        currency={currency}
        initialName={quickProductInitialName}
        initialBarcode={quickProductInitialBarcode}
        initialSku={quickProductInitialSku}
        initialCost={quickProductInitialCost}
        initialUnit={creatingProductForLineKey ? quickProductInitialUnit : undefined}
        initialDraft={
          creatingProductForLineKey
            ? scanCreateDraftsRef.current.get(creatingProductForLineKey) ?? null
            : null
        }
        onSaveDraftOnClose={
          creatingProductForLineKey
            ? (draft) => {
                scanCreateDraftsRef.current.set(creatingProductForLineKey, draft);
              }
            : undefined
        }
        availableProducts={allProducts}
        onSelectExistingProduct={
          creatingProductForLineKey
            ? (existing) => {
                const targetKey = creatingProductForLineKey;
                scanCreateDraftsRef.current.delete(targetKey);
                setScanDraft((prev) =>
                  prev
                    ? {
                        ...prev,
                        lines: prev.lines.map((ln) =>
                          ln.lineKey === targetKey
                            ? {
                                ...ln,
                                matchStatus: 'MATCHED',
                                matchSource: null,
                                productId: existing.id,
                                productName: existing.name,
                                productUnit: existing.unit || 'UND',
                                tracksBatches: Boolean(existing.tracksBatches),
                                packagingAlert: null,
                              }
                            : ln,
                        ),
                      }
                    : prev,
                );
                setCreatingProductForLineKey(null);
                setQuickProductInitialSku('');
                setQuickProductInitialUnit(undefined);
                setIsProductModalOpen(false);
              }
            : undefined
        }
        lockInitialStockZero={true}
        onClose={() => {
          setIsProductModalOpen(false);
          setCreatingProductForLineKey(null);
          setQuickProductInitialSku('');
          setQuickProductInitialUnit(undefined);
        }}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
        }}
        onCategoriesChanged={() => {
          queryClient.invalidateQueries({ queryKey: ['pos', 'categories'] });
        }}
        onProductCreated={(newProd) => {
          setSessionProducts((prev) => [newProd, ...prev.filter((p) => p.id !== newProd.id)]);
          if (creatingProductForLineKey) {
            const targetKey = creatingProductForLineKey;
            scanCreateDraftsRef.current.delete(targetKey);
            setScanDraft((prev) =>
              prev
                ? {
                    ...prev,
                    lines: prev.lines.map((ln) =>
                      ln.lineKey === targetKey
                        ? {
                            ...ln,
                            matchStatus: 'MATCHED',
                            matchSource: null,
                            productId: newProd.id,
                            productName: newProd.name,
                            productUnit: newProd.unit || 'UND',
                            tracksBatches: Boolean(newProd.tracksBatches),
                            presentationId: null,
                            packagingAlert: null,
                          }
                        : ln,
                    ),
                  }
                : prev,
            );
            setCreatingProductForLineKey(null);
            setQuickProductInitialSku('');
            setQuickProductInitialUnit(undefined);
          } else {
            addOrIncrementProduct(newProd);
          }
          setIsProductModalOpen(false);
        }}
      />
    </>
  );
};
