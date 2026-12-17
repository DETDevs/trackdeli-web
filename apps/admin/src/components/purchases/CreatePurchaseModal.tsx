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
  Sparkle,
  ArrowsClockwise,
  Copy,
  Check,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type PosPurchase,
  type PosProductItem,
  type PosSupplier,
  type PosCategory,
  type PosSettingsData,
  type AiInvoiceScanErrorPayload,
  createPosPurchase,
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
import { SupplierModal } from '../pos/inventory/SupplierModal';
import { ProductModal } from '../pos/inventory/ProductModal';
import {
  InvoiceScanReview,
  buildScanReviewDraft,
  type ScanReviewDraft,
  type ScanReviewLine,
} from './InvoiceScanReview';

const ALLOWED_SCAN_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const ALLOWED_SCAN_EXT_REGEX = /\.(jpe?g|png|webp|pdf)$/i;
const MAX_SCAN_FILE_BYTES = 10 * 1024 * 1024;
const SCAN_SLOW_NOTICE_MS = 20000;

const SCAN_ERROR_MESSAGES_BY_CODE: Record<string, string> = {
  INVOICE_AI_UNAVAILABLE:
    'Google está con mucha demanda y no pudo leer la factura. Probá de nuevo en un minuto.',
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
  quantityInput: string;
  quantity: number;
  unitCostInput: string;
  unitCost: number;
  subtotal: number;
  lotNumber: string;
  expiryDate: string;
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
  const [quickProductInitialCost, setQuickProductInitialCost] = useState('');
  const [creatingProductForLineKey, setCreatingProductForLineKey] = useState<string | null>(
    null,
  );

  // Lectura de factura con IA (paso en memoria; nunca se persiste)
  const [step, setStep] = useState<'manual' | 'scan_review'>('manual');
  const [scanDraft, setScanDraft] = useState<ScanReviewDraft | null>(null);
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
  const [savedPurchase, setSavedPurchase] = useState<PosPurchase | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const lastScanFileRef = useRef<File | null>(null);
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

  const clearScanState = () => {
    clearScanTimersAndAbort();
    lastScanFileRef.current = null;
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
    setSavedPurchase(null);
    setErrorMsg(null);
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

  if (!isOpen) return null;

  const findExactCodeProduct = (rawQuery: string): PosProductItem | undefined => {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return undefined;
    return allProducts.find(
      (p) =>
        p.isActive !== false &&
        p.type !== 'SERVICE' &&
        ((p.barcode && p.barcode.trim().toLowerCase() === q) ||
          (p.sku && p.sku.trim().toLowerCase() === q)),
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

    setProductSearch('');
    setIsSearchingProduct(false);
    setErrorMsg(null);
  };

  const handleOpenQuickCreateProduct = (term: string) => {
    const clean = term.trim();
    setCreatingProductForLineKey(null);
    setQuickProductInitialCost('');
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

  const handleOpenQuickCreateProductForScanLine = (line: ScanReviewLine) => {
    setCreatingProductForLineKey(line.lineKey);
    setQuickProductInitialName((line.description || '').trim());
    setQuickProductInitialBarcode((line.barcode || '').trim());
    setQuickProductInitialCost(
      Number.isFinite(line.unitCost) && line.unitCost > 0 ? String(line.unitCost) : '',
    );
    setIsProductModalOpen(true);
  };

  const handleOpenQuickCreateSupplier = (initial?: { name: string; taxId: string }) => {
    setQuickSupplierInitialName(initial?.name || '');
    setQuickSupplierInitialTaxId(initial?.taxId || '');
    setIsSupplierModalOpen(true);
  };

  const runInvoiceScan = async (file: File) => {
    setScanError(null);
    setCopiedScanDetail(false);
    setErrorMsg(null);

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
      const scanResult = await scanPosPurchaseInvoice(file, {
        signal: controller.signal,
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
      const code =
        typeof rawData.code === 'string' && rawData.code.trim()
          ? rawData.code.trim()
          : null;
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
            'La lectura de facturas con IA no está activada para este negocio.',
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

  const handleScanFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanError(null);
    setCopiedScanDetail(false);
    setErrorMsg(null);

    const mime = (file.type || '').toLowerCase();
    const validType =
      (mime && ALLOWED_SCAN_MIME_TYPES.has(mime)) ||
      ALLOWED_SCAN_EXT_REGEX.test(file.name || '');

    if (!validType) {
      lastScanFileRef.current = null;
      setScanError({
        message:
          'Formato no permitido. Subí una foto JPG, PNG, WEBP o un archivo PDF.',
        detailLine: null,
        copyText: null,
        retryable: false,
      });
      return;
    }

    if (file.size > MAX_SCAN_FILE_BYTES) {
      lastScanFileRef.current = null;
      setScanError({
        message:
          'El archivo supera el límite de 10 MB. Probá con una foto más liviana o un PDF más pequeño.',
        detailLine: null,
        copyText: null,
        retryable: false,
      });
      return;
    }

    lastScanFileRef.current = file;
    await runInvoiceScan(file);
  };

  const handleRetryScan = () => {
    const file = lastScanFileRef.current;
    if (!file || isScanning) return;
    runInvoiceScan(file);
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
  };

  const totalPurchasePreview = items.reduce((sum, it) => sum + it.subtotal, 0);

  const submitPurchase = async (opts?: {
    forceDuplicate?: boolean;
    bypassExpiredConfirm?: boolean;
  }) => {
    if (submittingRef.current) return;

    const fromScanReview = step === 'scan_review' && Boolean(scanDraft);

    const activeSupplierId = fromScanReview ? scanDraft!.supplierId : supplierId;
    const activeInvoiceNumber = fromScanReview ? scanDraft!.invoiceNumber : invoiceNumber;
    const activePurchaseDate = fromScanReview ? scanDraft!.purchaseDate : purchaseDate;
    const activeNotes = fromScanReview ? scanDraft!.notes : notes;

    const normalizedItems = fromScanReview
      ? scanDraft!.lines.map((ln) => ({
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
          unresolved: ln.matchStatus !== 'MATCHED' || !ln.productId,
        }))
      : items.map((it) => ({
          key: it.productId,
          productId: it.productId,
          productName: it.productName,
          unit: it.unit,
          tracksBatches: it.tracksBatches,
          quantity: it.quantity,
          unitCost: it.unitCost,
          lotNumber: it.lotNumber,
          expiryDate: it.expiryDate,
          supplierCode: undefined as string | undefined,
          presentationId: undefined as string | undefined,
          unresolved: false,
        }));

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

      if (!opts?.bypassExpiredConfirm && !opts?.forceDuplicate) {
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

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey('pur');
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const payload = {
        supplierId: activeSupplierId || undefined,
        invoiceNumber: activeInvoiceNumber.trim() || undefined,
        purchaseDate: activePurchaseDate ? `${activePurchaseDate}T12:00:00.000Z` : undefined,
        notes: activeNotes.trim() || undefined,
        paymentCondition: 'CONTADO' as const,
        ...(opts?.forceDuplicate ? { force: true } : {}),
        items: normalizedItems.map((it) => {
          const isItemBatchTracked = businessTracksBatches && it.tracksBatches;
          const cleanLot = it.lotNumber.trim();
          const cleanSupplierCode = it.supplierCode?.trim();
          return {
            productId: it.productId,
            ...(it.presentationId ? { presentationId: it.presentationId } : {}),
            quantity: it.quantity,
            unitCost: it.unitCost,
            ...(cleanSupplierCode ? { supplierCode: cleanSupplierCode } : {}),
            ...(cleanLot ? { lotNumber: cleanLot } : {}),
            ...(isItemBatchTracked && it.expiryDate ? { expiryDate: it.expiryDate } : {}),
          };
        }),
      };

      const res = await createPosPurchase(payload, {
        'X-Device-Id': deviceId || undefined,
        'X-Device-Secret': deviceSecret || undefined,
        'Idempotency-Key': idempotencyKeyRef.current,
      });

      // Solo rotamos la clave tras éxito 2xx y descartamos el borrador de escaneo
      idempotencyKeyRef.current = generateIdempotencyKey('pur');
      setExpiredItemsToConfirm(null);
      setDuplicateConfirmMessage(null);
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
      if (
        err?.response?.status === 409 &&
        err?.response?.data?.code === 'DUPLICATE_PURCHASE_INVOICE'
      ) {
        setDuplicateConfirmMessage(
          extractApiErrorMessage(
            err,
            'Ya existe una compra registrada con esa factura para este proveedor.',
          ),
        );
        return;
      }

      setErrorMsg(extractApiErrorMessage(err, 'No se pudo registrar la compra.'));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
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
              disabled={isSubmitting}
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
                          <span>
                            {formatQuantity(item.quantity, item.product?.unit || 'UND')} ×{' '}
                            {formatCurrency(Number(item.unitCost || 0), currency)}
                          </span>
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
              isSubmitting={isSubmitting}
              errorMsg={errorMsg}
              onClearError={() => setErrorMsg(null)}
              onBack={() => {
                setErrorMsg(null);
                setStep('manual');
              }}
              onSubmit={() => submitPurchase()}
              onOpenCreateSupplier={(initial) => handleOpenQuickCreateSupplier(initial)}
              onOpenCreateProductForLine={handleOpenQuickCreateProductForScanLine}
              onViewPurchase={onViewPurchase}
            />
          ) : (
            /* Formulario de captura */
            <form onSubmit={handleFormSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              {/* Inputs ocultos para lectura de factura con IA (archivo general + cámara en celular) */}
              {canScanInvoice && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                    onChange={handleScanFileSelected}
                    className="hidden"
                    aria-hidden="true"
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleScanFileSelected}
                    className="hidden"
                    aria-hidden="true"
                  />

                  <div className="p-3.5 rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/30 space-y-2.5">
                    {isScanning ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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
                                Está tardando más de lo normal. Google tiene mucha demanda;
                                seguimos intentando.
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
                          onClick={handleCancelScan}
                          className="w-full sm:w-auto min-h-[40px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink cursor-pointer shrink-0"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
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
                              Subí una foto o PDF (JPG, PNG, WEBP o PDF · máx. 10 MB) y revisá
                              el borrador antes de guardar.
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
                    {scanError.retryable && lastScanFileRef.current && (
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
                <div className="relative">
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
                    className="w-full h-11 pl-10 pr-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink focus:outline-none focus:border-nx-ink shadow-2xs"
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
                      const requiresLot = businessTracksBatches && it.tracksBatches;
                      const isExpiredDate = Boolean(
                        requiresLot && it.expiryDate && it.expiryDate < todayYMD,
                      );

                      return (
                        <div
                          key={it.productId}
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
                                  ? `Antes ${formatCurrency(it.previousCost, currency)} / ${it.unit}`
                                  : `Sin costo anterior por ${it.unit}`}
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

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-nx-border">
                            <div>
                              <label className="text-xs text-nx-ink-2 block font-semibold mb-1">
                                Cantidad ({it.unit})
                              </label>
                              <input
                                type="number"
                                step="any"
                                min="0.001"
                                value={it.quantityInput}
                                onChange={(e) =>
                                  handleQuantityChange(it.productId, e.target.value)
                                }
                                placeholder="1"
                                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs font-bold text-nx-ink focus:outline-none focus:border-nx-ink font-mono"
                              />
                            </div>

                            <div>
                              <label className="text-xs text-nx-ink-2 block font-semibold mb-1">
                                Costo por {it.unit}
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={it.unitCostInput}
                                onChange={(e) => handleCostChange(it.productId, e.target.value)}
                                placeholder="0.00"
                                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs font-bold text-nx-ink focus:outline-none focus:border-nx-ink font-mono"
                              />
                            </div>

                            <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between sm:justify-center">
                              <span className="text-xs text-nx-ink-2 font-semibold">Subtotal</span>
                              <span className="text-sm font-bold font-mono text-nx-ink">
                                {formatCurrency(it.subtotal, currency)}
                              </span>
                            </div>
                          </div>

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

              {/* Actions */}
              <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || items.length === 0}
                  className="w-full sm:w-auto min-h-[44px] px-6 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Truck size={16} weight="bold" />
                      <span>
                        Guardar compra ({formatCurrency(totalPurchasePreview, currency)})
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
        initialCost={quickProductInitialCost}
        lockInitialStockZero={true}
        onClose={() => {
          setIsProductModalOpen(false);
          setCreatingProductForLineKey(null);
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
            setScanDraft((prev) =>
              prev
                ? {
                    ...prev,
                    lines: prev.lines.map((ln) =>
                      ln.lineKey === targetKey
                        ? {
                            ...ln,
                            matchStatus: 'MATCHED',
                            productId: newProd.id,
                            productName: newProd.name,
                            productUnit: newProd.unit || 'UND',
                            tracksBatches: Boolean(newProd.tracksBatches),
                          }
                        : ln,
                    ),
                  }
                : prev,
            );
            setCreatingProductForLineKey(null);
          } else {
            addOrIncrementProduct(newProd);
          }
          setIsProductModalOpen(false);
        }}
      />
    </>
  );
};
