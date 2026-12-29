import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  PencilSimple,
  Trash,
  ArrowCounterClockwise,
  MagnifyingGlass,
  WarningCircle,
  Plus,
  Truck,
  CheckCircle,
  Eye,
  CircleNotch,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  type PosPurchase,
  type PosProductItem,
  type PosSupplier,
  type PosCategory,
  type PosSettingsData,
  type CheckPurchaseInvoiceResponse,
  type PurchaseNegativeStockItem,
  type UpdatePosPurchaseDto,
  getPosPurchaseById,
  getPosSuppliers,
  getPosProducts,
  getPosCategories,
  getMyBusiness,
  getPosSettings,
  checkPosPurchaseInvoice,
  updatePosPurchase,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { usePosWebDevice } from '../../hooks/usePosWebDevice';
import { BarcodeScanButton } from '../common/BarcodeScanButton';
import {
  barcodesMatchEquivalent,
  lookupProductByBarcodeViaApi,
} from '../../utils/barcodeMatching';
import { formatManaguaDate, getManaguaTodayYMD } from '../../utils/dateManagua';
import { formatCurrency, formatQuantity } from '../../utils/formatters';
import { extractApiErrorMessage, generateIdempotencyKey } from '../../utils/productCost';
import { SupplierModal } from '../pos/inventory/SupplierModal';
import { ProductModal } from '../pos/inventory/ProductModal';
import { resolveSaleUnitsConfig } from '../../utils/presentationHelpers';
import {
  type EditablePackagingLevel,
  buildEditableLevelsFromStoredItem,
  computeBaseUnitCost,
  computeBaseUnitsTotal,
  packagingLevelsEqual,
  pluralizeUnitLabel,
  resolveBaseUnitLabel,
  roundFactor,
  serializePackagingLevelsForApi,
} from '../../utils/packagingLevels';
import {
  PurchasePackagingEditor,
  PurchaseUnitButton,
} from './PurchasePackagingEditor';
import {
  computePurchaseFinancialSummary,
  hasPurchaseFinancialBreakdown,
  normalizeTaxRateDecimal,
  round2,
} from '../../utils/purchaseFinancials';

interface CorrectionDraftItem {
  key: string;
  originalItemId?: string;
  productId: string;
  productName: string;
  unit: string;
  tracksBatches: boolean;
  presentationId: string;
  presentationName: string | null;
  conversionFactor: number;
  packagingLevels: EditablePackagingLevel[];
  baseUnitLabel: string | null;
  quantityInput: string;
  quantity: number;
  unitCostInput: string;
  unitCost: number;
  unitCostEdited: boolean;
  // 452c: preservar desglose por línea en compras con IVA o descuento
  grossUnitCost?: number | null;
  lineDiscountPct?: number | null;
  lineDiscountAmount?: number | null;
  taxExempt?: boolean;
  lotNumber: string;
  expiryDate: string;
  updatePrice: boolean;
  newPriceInput: string;
  isRemoved: boolean;
  original?: {
    presentationId: string;
    presentationName: string | null;
    conversionFactor: number;
    packagingLevels: EditablePackagingLevel[];
    quantity: number;
    unitCost: number;
    lotNumber: string;
    expiryDate: string;
  };
}

export interface CorrectPurchaseModalProps {
  isOpen: boolean;
  purchaseId: string | null;
  currency?: string;
  onClose: () => void;
  onSuccess: (updatedPurchase: PosPurchase) => void;
  onViewPurchase?: (purchaseId: string) => void;
}

const toYmd = (val?: string | null): string => {
  if (!val) return '';
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return '';
};

const formatDateOnly = (val?: string | null): string => {
  if (!val) return '—';
  const ymd = toYmd(val);
  return formatManaguaDate(ymd || val);
};

const isItemModified = (it: CorrectionDraftItem): boolean => {
  if (!it.original || it.isRemoved) return false;
  return (
    Math.round(it.quantity * 1000) !== Math.round(it.original.quantity * 1000) ||
    Math.round(it.unitCost * 10000) !== Math.round(it.original.unitCost * 10000) ||
    (it.presentationId || '') !== (it.original.presentationId || '') ||
    roundFactor(it.conversionFactor) !== roundFactor(it.original.conversionFactor) ||
    !packagingLevelsEqual(it.packagingLevels, it.original.packagingLevels) ||
    (it.lotNumber.trim() || '') !== (it.original.lotNumber || '') ||
    (it.expiryDate || '') !== (it.original.expiryDate || '')
  );
};

export const CorrectPurchaseModal: React.FC<CorrectPurchaseModalProps> = ({
  isOpen,
  purchaseId,
  currency = 'NIO',
  onClose,
  onSuccess,
  onViewPurchase,
}) => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { deviceId, deviceSecret } = usePosWebDevice(isOpen);

  const {
    data: fetchedPurchase,
    isLoading: isLoadingPurchase,
    error: purchaseLoadError,
  } = useQuery<PosPurchase>({
    queryKey: ['pos', 'purchases', 'detail', purchaseId],
    queryFn: () => getPosPurchaseById(purchaseId!),
    enabled: isOpen && Boolean(purchaseId),
    staleTime: 0,
  });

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
    staleTime: 60000,
  });

  const { data: posSettings } = useQuery<PosSettingsData | null>({
    queryKey: ['pos', 'settings'],
    queryFn: () => getPosSettings(),
    enabled: isOpen,
    staleTime: 60000,
  });

  const businessTracksBatches = Boolean(
    business?.tracksBatches ?? (user as any)?.business?.tracksBatches,
  );
  const saleUnitsConfig = useMemo(
    () => resolveSaleUnitsConfig(business || (user as any)?.business),
    [business, user],
  );

  // Header & line states
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getManaguaTodayYMD());
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<CorrectionDraftItem[]>([]);
  const [expandedPkgKey, setExpandedPkgKey] = useState<string | null>(null);

  // 452c: estado financiero solo para compras que ya tienen desglose de IVA o descuento
  const [finCostIncludesTax, setFinCostIncludesTax] = useState<boolean>(false);
  const [finTaxRate, setFinTaxRate] = useState<number | null>(null);
  const [finDiscountAmountStr, setFinDiscountAmountStr] = useState('');
  const [finTaxAmountStr, setFinTaxAmountStr] = useState('');
  const [finTaxEditedManually, setFinTaxEditedManually] = useState(false);
  const [finInvoiceTotalStr, setFinInvoiceTotalStr] = useState('');
  const [finTotalEditedManually, setFinTotalEditedManually] = useState(false);

  // Search & quick-create submodals (reutilizando SupplierModal y ProductModal)
  const [productSearch, setProductSearch] = useState('');
  const [sessionSuppliers, setSessionSuppliers] = useState<PosSupplier[]>([]);
  const [sessionProducts, setSessionProducts] = useState<PosProductItem[]>([]);
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);

  // Live duplicate invoice check
  const [duplicateInfo, setDuplicateInfo] =
    useState<CheckPurchaseInvoiceResponse['duplicate']>(null);

  // Confirmations & special error modals
  const [showSummaryConfirm, setShowSummaryConfirm] = useState(false);
  const [duplicateForceModalMsg, setDuplicateForceModalMsg] = useState<string | null>(null);
  const [negativeStockModal, setNegativeStockModal] = useState<{
    message: string;
    items: PurchaseNegativeStockItem[];
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const hydratedIdRef = useRef<string | null>(null);
  const idempotencyKeyRef = useRef<string>('');

  const suppliers = useMemo(() => {
    const map = new Map<string, PosSupplier>();
    for (const s of fetchedSuppliers) map.set(s.id, s);
    for (const s of sessionSuppliers) map.set(s.id, s);
    if (fetchedPurchase?.supplier && !map.has(fetchedPurchase.supplier.id)) {
      map.set(fetchedPurchase.supplier.id, fetchedPurchase.supplier);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [fetchedSuppliers, sessionSuppliers, fetchedPurchase?.supplier]);

  const allProducts = useMemo(() => {
    const map = new Map<string, PosProductItem>();
    for (const p of fetchedProducts) map.set(p.id, p);
    for (const p of sessionProducts) map.set(p.id, p);
    return Array.from(map.values());
  }, [fetchedProducts, sessionProducts]);

  const productsById = useMemo(() => {
    const map = new Map<string, PosProductItem>();
    for (const p of allProducts) map.set(p.id, p);
    return map;
  }, [allProducts]);

  // Reset when closed
  useEffect(() => {
    if (!isOpen) {
      hydratedIdRef.current = null;
      idempotencyKeyRef.current = '';
      setShowSummaryConfirm(false);
      setDuplicateForceModalMsg(null);
      setNegativeStockModal(null);
      setDuplicateInfo(null);
      setErrorMsg(null);
      setReasonError(null);
      setReason('');
      setProductSearch('');
      setExpandedPkgKey(null);
      setFinCostIncludesTax(false);
      setFinTaxRate(null);
      setFinDiscountAmountStr('');
      setFinTaxAmountStr('');
      setFinTaxEditedManually(false);
      setFinInvoiceTotalStr('');
      setFinTotalEditedManually(false);
    }
  }, [isOpen]);

  // Hydrate once per opened purchase
  useEffect(() => {
    if (!isOpen || !fetchedPurchase) return;
    const key = `${fetchedPurchase.id}::${fetchedPurchase.revision ?? 0}`;
    if (hydratedIdRef.current === key) return;
    hydratedIdRef.current = key;
    idempotencyKeyRef.current = generateIdempotencyKey('pur_corr');

    setSupplierId(fetchedPurchase.supplierId || '');
    setInvoiceNumber(fetchedPurchase.invoiceNumber || '');
    setPurchaseDate(toYmd(fetchedPurchase.purchaseDate) || getManaguaTodayYMD());
    setDueDate(
      toYmd(fetchedPurchase.dueDate || fetchedPurchase.payableAccount?.dueDate),
    );
    setNotes(fetchedPurchase.notes || '');
    setReason('');
    setReasonError(null);
    setErrorMsg(null);
    setShowSummaryConfirm(false);
    setDuplicateForceModalMsg(null);
    setNegativeStockModal(null);

    const hasFin = hasPurchaseFinancialBreakdown(fetchedPurchase);
    if (hasFin) {
      const origTax = Number(fetchedPurchase.taxAmount ?? 0);
      const origDisc = Number(fetchedPurchase.discountAmount ?? 0);
      const origSub = Number(fetchedPurchase.subtotal ?? 0);
      const origNetSub = Math.max(0, round2(origSub - origDisc));
      const inferredRate =
        normalizeTaxRateDecimal(fetchedPurchase.taxRate) ??
        (origTax > 0 && origNetSub > 0 ? Math.round((origTax / origNetSub) * 10000) / 10000 : null);
      setFinCostIncludesTax(Boolean(fetchedPurchase.costIncludesTax));
      setFinTaxRate(inferredRate);
      setFinDiscountAmountStr(origDisc > 0 ? origDisc.toFixed(2) : '0');
      setFinTaxAmountStr(origTax > 0 ? origTax.toFixed(2) : '0');
      setFinTaxEditedManually(false);
      setFinInvoiceTotalStr(Number(fetchedPurchase.total ?? 0).toFixed(2));
      setFinTotalEditedManually(false);
    } else {
      setFinCostIncludesTax(false);
      setFinTaxRate(null);
      setFinDiscountAmountStr('');
      setFinTaxAmountStr('');
      setFinTaxEditedManually(false);
      setFinInvoiceTotalStr('');
      setFinTotalEditedManually(false);
    }

    const hydratedItems: CorrectionDraftItem[] = (fetchedPurchase.items || []).map(
      (it) => {
        const lot = (it.lotNumber || it.batchNumber || '').trim();
        const exp = toYmd(it.expiryDate);
        const presId = it.presentationId || '';
        const qty = Number(it.quantity) || 0;
        const cost = Number(it.unitCostExact ?? it.unitCost) || 0;
        const prod = it.product || productsById.get(it.productId);
        const storedFactor = roundFactor(Number(it.conversionFactor) || 1);
        const storedLevels = buildEditableLevelsFromStoredItem({
          packagingLevels: it.packagingLevels,
          presentationName: it.presentationName,
          conversionFactor: storedFactor,
          presentationId: presId || null,
        });
        const presName =
          it.presentationName?.trim() ||
          storedLevels[0]?.name ||
          null;
        return {
          key: it.id,
          originalItemId: it.id,
          productId: it.productId,
          productName: prod?.name || 'Producto',
          unit: prod?.unit || 'UND',
          tracksBatches: Boolean(
            prod?.tracksBatches || prod?.hasBatches || lot || exp,
          ),
          presentationId: presId,
          presentationName: presName,
          conversionFactor: storedFactor,
          packagingLevels: storedLevels,
          baseUnitLabel: resolveBaseUnitLabel(prod),
          quantityInput: String(qty),
          quantity: qty,
          unitCostInput: String(cost),
          unitCost: cost,
          unitCostEdited: false,
          grossUnitCost: it.grossUnitCost != null ? Number(it.grossUnitCost) : null,
          lineDiscountPct: it.lineDiscountPct != null ? Number(it.lineDiscountPct) : null,
          lineDiscountAmount: it.lineDiscountAmount != null ? Number(it.lineDiscountAmount) : null,
          taxExempt: Boolean(it.taxExempt),
          lotNumber: lot,
          expiryDate: exp,
          updatePrice: false,
          newPriceInput: prod?.price != null ? String(prod.price) : '',
          isRemoved: false,
          original: {
            presentationId: presId,
            presentationName: presName,
            conversionFactor: storedFactor,
            packagingLevels: storedLevels.map((lv) => ({ ...lv })),
            quantity: qty,
            unitCost: cost,
            lotNumber: lot,
            expiryDate: exp,
          },
        };
      },
    );
    setItems(hydratedItems);
    setExpandedPkgKey(null);
  }, [isOpen, fetchedPurchase, productsById]);

  // Debounced live duplicate invoice check
  useEffect(() => {
    if (!isOpen || !purchaseId) return;
    const trimmedInv = invoiceNumber.trim();
    if (!supplierId || !trimmedInv) {
      setDuplicateInfo(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await checkPosPurchaseInvoice({
          supplierId,
          invoiceNumber: trimmedInv,
          excludeId: purchaseId,
        });
        if (!cancelled) {
          setDuplicateInfo(res?.isDuplicate ? res.duplicate : null);
        }
      } catch {
        if (!cancelled) setDuplicateInfo(null);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, purchaseId, supplierId, invoiceNumber]);

  const filteredProducts = useMemo(() => {
    const term = productSearch.toLowerCase().trim();
    if (!term) return [];
    return allProducts
      .filter((p) => {
        if (p.isActive === false || p.type === 'SERVICE' || p.isService) return false;
        const nameMatch = (p.name || '').toLowerCase().includes(term);
        const barcodeMatch = (p.barcode || '').toLowerCase().includes(term);
        const skuMatch = (p.sku || '').toLowerCase().includes(term);
        return nameMatch || barcodeMatch || skuMatch;
      })
      .slice(0, 10);
  }, [allProducts, productSearch]);

  const isCreditPurchase = Boolean(
    fetchedPurchase?.payableAccount ||
      String(fetchedPurchase?.paymentCondition || '').toUpperCase() === 'CREDITO',
  );
  const downPaymentAmount = Number(fetchedPurchase?.downPayment ?? 0);

  const activeItems = useMemo(
    () => items.filter((it) => !it.isRemoved),
    [items],
  );

  const hasOriginalFinancialBreakdown = useMemo(
    () => hasPurchaseFinancialBreakdown(fetchedPurchase),
    [fetchedPurchase],
  );

  const itemsChangedFromOriginal = useMemo(() => {
    const added = items.some((it) => !it.originalItemId && !it.isRemoved);
    const removed = items.some((it) => Boolean(it.originalItemId) && it.isRemoved);
    const modified = items.some((it) => isItemModified(it));
    return added || removed || modified;
  }, [items]);

  const financialPreview = useMemo(() => {
    if (!hasOriginalFinancialBreakdown || !fetchedPurchase) return null;
    const parsedDisc = Number(finDiscountAmountStr.replace(',', '.'));
    const discountAmount =
      finDiscountAmountStr.trim() !== '' && Number.isFinite(parsedDisc) && parsedDisc >= 0
        ? round2(parsedDisc)
        : 0;
    const parsedTax = Number(finTaxAmountStr.replace(',', '.'));
    const origTax = Number(fetchedPurchase.taxAmount ?? 0);
    const origSub = Number(fetchedPurchase.subtotal ?? 0);
    const origDisc = Number(fetchedPurchase.discountAmount ?? 0);
    const origTotal = Number(fetchedPurchase.total ?? 0);

    // Si el usuario no tocó líneas ni montos financieros, conservar exactamente las cifras originales de la compra
    const parsedTotalManual = Number(finInvoiceTotalStr.replace(',', '.'));
    const discUnchanged = Math.abs(discountAmount - origDisc) < 0.005;
    if (!itemsChangedFromOriginal && !finTaxEditedManually && !finTotalEditedManually && discUnchanged) {
      return computePurchaseFinancialSummary({
        lines: activeItems.map((it) => ({
          quantity: it.quantity,
          unitCost: it.unitCost,
          conversionFactor: it.conversionFactor,
          taxExempt: Boolean(it.taxExempt),
        })),
        subtotal: origSub,
        discountAmount: origDisc,
        discountPct: fetchedPurchase.discountPct != null ? Number(fetchedPurchase.discountPct) : null,
        taxAmount: origTax,
        taxRate: finTaxRate,
        invoiceTotal: origTotal,
        costIncludesTax: finCostIncludesTax,
        applyGeneralDiscountToItems: false,
      });
    }

    // Recalcular base neta desde las líneas actuales (los unitCost guardados ya son netos del descuento general)
    const rawLinesSum = round2(
      activeItems.reduce((acc, it) => acc + round2(it.quantity * it.unitCost), 0),
    );
    const effectiveRate = finTaxRate ?? 0;
    const taxableBaseExTax = round2(
      activeItems.reduce((acc, it) => {
        if (it.taxExempt) return acc;
        const lineAmt = round2(it.quantity * it.unitCost);
        if (finCostIncludesTax && effectiveRate > 0) {
          return acc + round2(lineAmt / (1 + effectiveRate));
        }
        return acc + lineAmt;
      }, 0),
    );

    const autoTax =
      effectiveRate > 0
        ? round2(taxableBaseExTax * effectiveRate)
        : origTax > 0 && rawLinesSum > 0 && origTotal > 0
          ? round2(origTax)
          : 0;
    const taxAmount =
      finTaxEditedManually && finTaxAmountStr.trim() !== '' && Number.isFinite(parsedTax) && parsedTax >= 0
        ? round2(parsedTax)
        : autoTax;

    const netSubtotalFromLines = finCostIncludesTax
      ? round2(Math.max(0, rawLinesSum - taxAmount))
      : rawLinesSum;
    const subtotal = round2(netSubtotalFromLines + discountAmount);
    const autoInvoiceTotal = round2(netSubtotalFromLines + taxAmount);
    const invoiceTotal =
      finTotalEditedManually &&
      finInvoiceTotalStr.trim() !== '' &&
      Number.isFinite(parsedTotalManual) &&
      parsedTotalManual >= 0
        ? round2(parsedTotalManual)
        : autoInvoiceTotal;

    return computePurchaseFinancialSummary({
      lines: activeItems.map((it) => ({
        quantity: it.quantity,
        unitCost: it.unitCost,
        conversionFactor: it.conversionFactor,
        taxExempt: Boolean(it.taxExempt),
      })),
      subtotal,
      discountAmount,
      taxAmount,
      taxRate: finTaxRate,
      invoiceTotal,
      costIncludesTax: finCostIncludesTax,
      applyGeneralDiscountToItems: false,
    });
  }, [
    hasOriginalFinancialBreakdown,
    fetchedPurchase,
    activeItems,
    itemsChangedFromOriginal,
    finDiscountAmountStr,
    finTaxAmountStr,
    finTaxEditedManually,
    finInvoiceTotalStr,
    finTotalEditedManually,
    finTaxRate,
    finCostIncludesTax,
  ]);

  const totalBefore = Number(fetchedPurchase?.total ?? 0);
  const totalAfter = useMemo(() => {
    if (hasOriginalFinancialBreakdown && financialPreview) {
      return financialPreview.invoiceTotal;
    }
    return (
      Math.round(
        activeItems.reduce(
          (acc, it) => acc + Math.round(it.quantity * it.unitCost * 100) / 100,
          0,
        ) * 100,
      ) / 100
    );
  }, [hasOriginalFinancialBreakdown, financialPreview, activeItems]);
  const totalDelta = Math.round((totalAfter - totalBefore) * 100) / 100;

  const diffSummary = useMemo(() => {
    const headerChanges: Array<{ label: string; before: string; after: string }> = [];
    if (fetchedPurchase) {
      const origSupplierId = fetchedPurchase.supplierId || '';
      if (supplierId !== origSupplierId) {
        const beforeName =
          suppliers.find((s) => s.id === origSupplierId)?.name ||
          fetchedPurchase.supplier?.name ||
          'Sin proveedor';
        const afterName =
          suppliers.find((s) => s.id === supplierId)?.name || 'Sin proveedor';
        headerChanges.push({
          label: 'Proveedor',
          before: beforeName,
          after: afterName,
        });
      }
      const origInv = (fetchedPurchase.invoiceNumber || '').trim();
      if (invoiceNumber.trim() !== origInv) {
        headerChanges.push({
          label: 'N.º de factura',
          before: origInv || 'Sin número',
          after: invoiceNumber.trim() || 'Sin número',
        });
      }
      const origDate = toYmd(fetchedPurchase.purchaseDate);
      if (purchaseDate !== origDate) {
        headerChanges.push({
          label: 'Fecha de compra',
          before: formatDateOnly(origDate),
          after: formatDateOnly(purchaseDate),
        });
      }
      const origDue = toYmd(
        fetchedPurchase.dueDate || fetchedPurchase.payableAccount?.dueDate,
      );
      if (isCreditPurchase && dueDate !== origDue) {
        headerChanges.push({
          label: 'Fecha de vencimiento',
          before: formatDateOnly(origDue),
          after: formatDateOnly(dueDate),
        });
      }
      const origNotes = (fetchedPurchase.notes || '').trim();
      if (notes.trim() !== origNotes) {
        headerChanges.push({
          label: 'Observaciones',
          before: origNotes || '—',
          after: notes.trim() || '—',
        });
      }
      if (hasOriginalFinancialBreakdown && financialPreview) {
        const origDisc = Number(fetchedPurchase.discountAmount ?? 0);
        if (Math.abs(financialPreview.discountAmount - origDisc) >= 0.01) {
          headerChanges.push({
            label: 'Descuento general',
            before: formatCurrency(origDisc, currency),
            after: formatCurrency(financialPreview.discountAmount, currency),
          });
        }
        const origTax = Number(fetchedPurchase.taxAmount ?? 0);
        if (Math.abs(financialPreview.taxAmount - origTax) >= 0.01) {
          headerChanges.push({
            label: 'IVA',
            before: formatCurrency(origTax, currency),
            after: formatCurrency(financialPreview.taxAmount, currency),
          });
        }
        if (Math.abs(financialPreview.invoiceTotal - Number(fetchedPurchase.total ?? 0)) >= 0.01) {
          headerChanges.push({
            label: 'Total a pagar',
            before: formatCurrency(Number(fetchedPurchase.total ?? 0), currency),
            after: formatCurrency(financialPreview.invoiceTotal, currency),
          });
        }
      }
    }

    const added = items.filter((it) => !it.originalItemId && !it.isRemoved);
    const removed = items.filter((it) => Boolean(it.originalItemId) && it.isRemoved);
    const modified = items.filter((it) => isItemModified(it));

    return {
      headerChanges,
      added,
      removed,
      modified,
      hasAnyChange:
        headerChanges.length > 0 ||
        added.length > 0 ||
        removed.length > 0 ||
        modified.length > 0,
    };
  }, [
    fetchedPurchase,
    supplierId,
    suppliers,
    invoiceNumber,
    purchaseDate,
    dueDate,
    isCreditPurchase,
    notes,
    items,
    hasOriginalFinancialBreakdown,
    financialPreview,
    currency,
  ]);

  if (!isOpen || !purchaseId) return null;

  const handleAddProduct = (p: PosProductItem) => {
    const initialCost = p.cost != null && Number.isFinite(Number(p.cost)) ? Number(p.cost) : 0;
    const newItem: CorrectionDraftItem = {
      key: `new_${p.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: p.id,
      productName: p.name,
      unit: p.unit || 'UND',
      tracksBatches: Boolean(p.tracksBatches || p.hasBatches),
      presentationId: '',
      presentationName: null,
      conversionFactor: 1,
      packagingLevels: [],
      baseUnitLabel: resolveBaseUnitLabel(p),
      quantityInput: '1',
      quantity: 1,
      unitCostInput: String(initialCost),
      unitCost: initialCost,
      unitCostEdited: false,
      lotNumber: '',
      expiryDate: '',
      updatePrice: false,
      newPriceInput: p.price != null ? String(p.price) : '',
      isRemoved: false,
    };
    setItems((prev) => [...prev, newItem]);
    setProductSearch('');
    setErrorMsg(null);
  };

  const updateLine = (key: string, patch: Partial<CorrectionDraftItem>) => {
    setItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, ...patch } : it)),
    );
    setErrorMsg(null);
  };

  const handleRemoveLine = (it: CorrectionDraftItem) => {
    if (it.originalItemId) {
      updateLine(it.key, { isRemoved: true });
    } else {
      setItems((prev) => prev.filter((x) => x.key !== it.key));
    }
  };

  const validateBeforeConfirm = (): boolean => {
    setErrorMsg(null);
    setReasonError(null);

    if (!diffSummary.hasAnyChange) {
      setErrorMsg('No se detectaron cambios en la compra.');
      return false;
    }

    if (activeItems.length === 0) {
      setErrorMsg('La compra debe tener al menos un producto.');
      return false;
    }

    if (hasOriginalFinancialBreakdown && financialPreview) {
      if (financialPreview.allTaxExemptWithTax) {
        setErrorMsg(
          'La compra indica IVA, pero todas las líneas están marcadas como exentas. Revisá el IVA antes de guardar.',
        );
        return false;
      }
      if (financialPreview.discountOrderSuspect) {
        setErrorMsg(
          'El descuento general o el IVA no coinciden con el cálculo esperado (descuento antes de IVA). Revisá los montos antes de guardar.',
        );
        return false;
      }
      if (financialPreview.hasAnyMismatch) {
        setErrorMsg(
          `Los totales de la factura no cuadran (calculado ${formatCurrency(financialPreview.calculatedInvoiceTotal, currency)} vs total ${formatCurrency(financialPreview.invoiceTotal, currency)}). Puede haber cargos no contemplados o un monto distinto en IVA/descuento; revisá antes de guardar.`,
        );
        return false;
      }
    }

    for (const it of activeItems) {
      if (!Number.isFinite(it.quantity) || it.quantity <= 0) {
        setErrorMsg(`La cantidad de "${it.productName}" debe ser mayor a 0.`);
        return false;
      }
      if (!Number.isFinite(it.unitCost) || it.unitCost < 0) {
        setErrorMsg(`El costo unitario de "${it.productName}" no puede ser negativo.`);
        return false;
      }
      if (it.updatePrice) {
        const np = Number(it.newPriceInput.replace(',', '.'));
        if (!it.newPriceInput.trim() || !Number.isFinite(np) || np < 0) {
          setErrorMsg(`Ingresá un nuevo precio de venta válido para "${it.productName}".`);
          return false;
        }
      }
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5 || trimmedReason.length > 300) {
      setReasonError('El motivo de la corrección debe tener entre 5 y 300 caracteres.');
      return false;
    }

    return true;
  };

  const handleRequestReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateBeforeConfirm()) return;
    setShowSummaryConfirm(true);
  };

  const submitCorrection = async (force: boolean) => {
    if (isSubmitting || !purchaseId) return;
    if (!validateBeforeConfirm()) return;

    if (force) {
      idempotencyKeyRef.current = generateIdempotencyKey('pur_corr_force');
    } else if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey('pur_corr');
    }

    const origPurchaseDateYmd = toYmd(fetchedPurchase?.purchaseDate);
    const dto: UpdatePosPurchaseDto = {
      reason: reason.trim(),
      supplierId: supplierId || null,
      invoiceNumber: invoiceNumber.trim() || null,
      ...(purchaseDate && purchaseDate !== origPurchaseDateYmd
        ? { purchaseDate }
        : {}),
      notes: notes.trim() || null,
      ...(isCreditPurchase && dueDate ? { dueDate } : {}),
      ...(force ? { force: true } : {}),
      // 452c: en compras con desglose enviar siempre los campos financieros con applyGeneralDiscountToItems: false
      // (los costos guardados ya son netos del descuento general); en compras legadas sin desglose NO mandar nada.
      ...(hasOriginalFinancialBreakdown && financialPreview
        ? {
            subtotal: financialPreview.subtotal,
            discountAmount: financialPreview.discountAmount,
            ...(financialPreview.discountPct != null
              ? { discountPct: financialPreview.discountPct }
              : {}),
            taxAmount: financialPreview.taxAmount,
            ...(financialPreview.taxRate != null
              ? { taxRate: financialPreview.taxRate }
              : {}),
            invoiceTotal: financialPreview.invoiceTotal,
            costIncludesTax: finCostIncludesTax,
            applyGeneralDiscountToItems: false,
          }
        : {}),
      items: activeItems.map((it) => {
        const parsedNewPrice = Number(it.newPriceInput.replace(',', '.'));
        const orig = it.original;
        const factorNow = roundFactor(it.conversionFactor);
        const factorOrig = orig ? roundFactor(orig.conversionFactor) : 1;
        const levelsChanged = orig
          ? !packagingLevelsEqual(it.packagingLevels, orig.packagingLevels)
          : it.packagingLevels.length > 0;
        const pkgChanged =
          !orig ||
          factorNow !== factorOrig ||
          levelsChanged ||
          (it.presentationId || '') !== (orig.presentationId || '');

        const serializedLevels = serializePackagingLevelsForApi(it.packagingLevels);

        // Si el usuario modificó el factor o niveles en modo corrección, desvincular presentationId
        // cuando ya no coincide con el factor de esa presentación (evita que el API fuerce el factor viejo).
        let effectivePresId: string | null = it.presentationId || null;
        if (pkgChanged && effectivePresId) {
          const prodObj = productsById.get(it.productId);
          const linkedPres = (prodObj?.presentations || []).find(
            (pr) => pr.id === effectivePresId,
          );
          if (
            factorNow <= 1 ||
            !linkedPres ||
            roundFactor(Number(linkedPres.factor)) !== factorNow
          ) {
            effectivePresId = null;
          }
        }

        const costChanged = Boolean(
          it.unitCostEdited &&
            (!orig ||
              Math.round(it.unitCost * 10000) !== Math.round(orig.unitCost * 10000)),
        );

        return {
          ...(it.originalItemId ? { id: it.originalItemId } : {}),
          productId: it.productId,
          ...(pkgChanged
            ? {
                presentationId: effectivePresId,
                conversionFactor: factorNow,
                presentationName:
                  factorNow > 1
                    ? it.packagingLevels[0]?.name?.trim() || it.presentationName || 'Caja'
                    : null,
                packagingLevels: factorNow > 1 ? serializedLevels ?? null : null,
              }
            : effectivePresId
              ? { presentationId: effectivePresId }
              : {}),
          quantity: Number(it.quantity),
          unitCost: Number(it.unitCost),
          ...(costChanged ? { unitCostEdited: true } : {}),
          ...(hasOriginalFinancialBreakdown
            ? {
                ...(it.grossUnitCost != null ? { grossUnitCost: it.grossUnitCost } : {}),
                ...(it.lineDiscountPct != null ? { lineDiscountPct: it.lineDiscountPct } : {}),
                ...(it.lineDiscountAmount != null
                  ? { lineDiscountAmount: it.lineDiscountAmount }
                  : {}),
                ...(it.taxExempt ? { taxExempt: true } : {}),
              }
            : {}),
          lotNumber: it.lotNumber.trim() || null,
          expiryDate: it.expiryDate || null,
          ...(it.updatePrice && Number.isFinite(parsedNewPrice)
            ? { updatePrice: true, newPrice: parsedNewPrice }
            : {}),
        };
      }),
    };

    setIsSubmitting(true);
    setErrorMsg(null);
    setDuplicateForceModalMsg(null);
    setNegativeStockModal(null);

    try {
      const headers: Record<string, string> = {
        'Idempotency-Key': idempotencyKeyRef.current,
      };
      if (deviceId) headers['X-Device-Id'] = deviceId;
      if (deviceSecret) headers['X-Device-Secret'] = deviceSecret;

      const updated = await updatePosPurchase(purchaseId, dto, headers);
      queryClient.invalidateQueries({ queryKey: ['pos', 'purchases'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
      onSuccess(updated);
      onClose();
    } catch (err: any) {
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      const msg = extractApiErrorMessage(err, 'No se pudo corregir la compra.');

      if (status === 409 && code === 'DUPLICATE_PURCHASE_INVOICE') {
        const inv = invoiceNumber.trim();
        setDuplicateForceModalMsg(
          msg || `Ya existe la factura ${inv} de este proveedor. ¿Guardar de todos modos?`,
        );
        return;
      }

      if (status === 422 && code === 'PURCHASE_CORRECTION_NEGATIVE_STOCK') {
        const negItems: PurchaseNegativeStockItem[] = Array.isArray(
          err?.response?.data?.items,
        )
          ? err.response.data.items
          : [];
        setShowSummaryConfirm(false);
        setNegativeStockModal({
          message:
            msg ||
            'No se puede aplicar la corrección porque dejaría productos con stock negativo.',
          items: negItems,
        });
        return;
      }

      if (status === 400 && code === 'CORRECTION_REASON_REQUIRED') {
        setShowSummaryConfirm(false);
        setReasonError(msg);
      }

      setShowSummaryConfirm(false);
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="correct-purchase-title"
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      >
        <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 sm:px-6 py-4 border-b border-nx-border flex items-center justify-between gap-2 bg-nx-surface shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <PencilSimple size={20} weight="duotone" />
              </div>
              <div className="min-w-0">
                <h2
                  id="correct-purchase-title"
                  className="text-sm sm:text-base font-bold text-nx-ink truncate"
                >
                  Corregir compra
                  {fetchedPurchase?.invoiceNumber
                    ? ` · Factura ${fetchedPurchase.invoiceNumber}`
                    : ''}
                </h2>
                <p className="text-xs text-nx-ink-2 truncate">
                  Los cambios ajustan inventario, lotes y saldo del proveedor de forma automática.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              aria-label="Cerrar modal"
              className="w-11 h-11 rounded-xl hover:bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink transition-colors shrink-0 cursor-pointer"
            >
              <X size={20} weight="bold" />
            </button>
          </div>

          {/* Body */}
          <form onSubmit={handleRequestReview} className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
              {isLoadingPurchase && !fetchedPurchase ? (
                <div className="py-14 text-center text-nx-ink-2 flex flex-col items-center gap-2">
                  <CircleNotch size={24} className="animate-spin text-purple-600" />
                  <span>Cargando datos de la compra...</span>
                </div>
              ) : purchaseLoadError && !fetchedPurchase ? (
                <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200">
                  {extractApiErrorMessage(purchaseLoadError, 'No se pudo cargar la compra.')}
                </div>
              ) : (
                <>
                  {errorMsg && (
                    <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 flex items-start gap-2 text-red-800 dark:text-red-200">
                      <WarningCircle size={18} className="shrink-0 text-red-600 dark:text-red-300 mt-0.5" />
                      <span className="font-medium">{errorMsg}</span>
                    </div>
                  )}

                  {/* Aviso ámbar de factura duplicada */}
                  {duplicateInfo && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-amber-950 dark:text-amber-200"
                    >
                      <div className="flex items-start gap-2">
                        <WarningCircle
                          size={18}
                          weight="fill"
                          className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                        />
                        <div>
                          <p className="font-semibold">
                            Ya existe la factura {duplicateInfo.invoiceNumber} de este proveedor.
                          </p>
                          <p className="text-amber-900/90 dark:text-amber-200/90 mt-0.5">
                            Registrada el {formatDateOnly(duplicateInfo.date)} por{' '}
                            <strong className="font-mono">
                              {formatCurrency(Number(duplicateInfo.total), currency)}
                            </strong>
                            .
                          </p>
                        </div>
                      </div>
                      {onViewPurchase && (
                        <button
                          type="button"
                          onClick={() => onViewPurchase(duplicateInfo.purchaseId)}
                          className="min-h-[36px] px-3 rounded-lg bg-nx-surface border border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 font-semibold hover:bg-amber-100 dark:hover:bg-amber-950/60 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <Eye size={14} weight="bold" />
                          <span>Ver compra</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Cabecera de la compra */}
                  <div className="p-4 rounded-2xl border border-nx-border-strong bg-nx-surface-2/40 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            htmlFor="corr-supplier"
                            className="font-semibold text-nx-ink"
                          >
                            Proveedor
                          </label>
                          <button
                            type="button"
                            onClick={() => setIsSupplierModalOpen(true)}
                            className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <Plus size={12} weight="bold" />
                            <span>Nuevo</span>
                          </button>
                        </div>
                        <select
                          id="corr-supplier"
                          value={supplierId}
                          onChange={(e) => setSupplierId(e.target.value)}
                          className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                        >
                          <option value="">Sin proveedor</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="corr-invoice"
                          className="block font-semibold text-nx-ink mb-1"
                        >
                          N.º de factura
                        </label>
                        <input
                          id="corr-invoice"
                          type="text"
                          value={invoiceNumber}
                          onChange={(e) => setInvoiceNumber(e.target.value)}
                          placeholder="Ej. FAC-00124"
                          className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="corr-date"
                          className="block font-semibold text-nx-ink mb-1"
                        >
                          Fecha de compra
                        </label>
                        <input
                          id="corr-date"
                          type="date"
                          value={purchaseDate}
                          onChange={(e) => setPurchaseDate(e.target.value)}
                          className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                        />
                      </div>
                    </div>

                    {/* Forma de pago y anticipo (solo lectura) + Vencimiento si es crédito */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div className="p-3 rounded-xl border border-nx-border bg-nx-surface-2/80">
                        <span className="text-nx-ink-3 block">Forma de pago (solo lectura)</span>
                        <span className="font-semibold text-nx-ink block mt-0.5">
                          {isCreditPurchase ? 'Crédito' : 'Contado'}
                        </span>
                      </div>

                      {isCreditPurchase && (
                        <>
                          <div className="p-3 rounded-xl border border-nx-border bg-nx-surface-2/80">
                            <span className="text-nx-ink-3 block">Anticipo (solo lectura)</span>
                            <span className="font-semibold font-mono text-nx-ink block mt-0.5">
                              {formatCurrency(downPaymentAmount, currency)}
                            </span>
                          </div>
                          <div>
                            <label
                              htmlFor="corr-due-date"
                              className="block font-semibold text-nx-ink mb-1"
                            >
                              Fecha de vencimiento
                            </label>
                            <input
                              id="corr-due-date"
                              type="date"
                              value={dueDate}
                              onChange={(e) => setDueDate(e.target.value)}
                              className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                            />
                          </div>
                        </>
                      )}

                      {!isCreditPurchase && (
                        <div className="sm:col-span-2">
                          <label
                            htmlFor="corr-notes"
                            className="block font-semibold text-nx-ink mb-1"
                          >
                            Observaciones (opcional)
                          </label>
                          <input
                            id="corr-notes"
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Notas sobre la compra..."
                            className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                          />
                        </div>
                      )}
                    </div>

                    {isCreditPurchase && (
                      <div>
                        <label
                          htmlFor="corr-notes-credit"
                          className="block font-semibold text-nx-ink mb-1"
                        >
                          Observaciones (opcional)
                        </label>
                        <input
                          id="corr-notes-credit"
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Notas sobre la compra..."
                          className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                        />
                      </div>
                    )}
                  </div>

                  {/* Buscador para agregar producto */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-nx-ink uppercase tracking-wider">
                        Productos de la compra ({activeItems.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsProductModalOpen(true)}
                        className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={13} weight="bold" />
                        <span>Crear producto nuevo</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <MagnifyingGlass
                          size={16}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3"
                        />
                        <input
                          type="text"
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Buscá un producto por nombre, código o SKU para agregarlo..."
                          className="w-full h-11 pl-9 pr-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600"
                        />
                        {filteredProducts.length > 0 && (
                          <div className="absolute z-20 mt-1 w-full rounded-xl border border-nx-border-strong bg-nx-surface shadow-lg max-h-60 overflow-y-auto divide-y divide-nx-border">
                            {filteredProducts.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleAddProduct(p)}
                                className="w-full px-3.5 py-2.5 text-left hover:bg-nx-surface-2 flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-nx-ink block truncate">
                                    {p.name}
                                  </span>
                                  <span className="text-nx-ink-3 font-mono">
                                    Stock: {formatQuantity(p.stock ?? 0, p.unit || 'UND')}
                                    {p.barcode ? ` · ${p.barcode}` : ''}
                                  </span>
                                </div>
                                <span className="font-mono font-semibold text-purple-700 dark:text-purple-300 shrink-0">
                                  + Agregar
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <BarcodeScanButton
                        title="Escanear producto para corregir compra"
                        testId="correct-purchase-scan-btn"
                        onDetected={async (code) => {
                          const localHit = allProducts.find(
                            (p) =>
                              p.isActive !== false &&
                              p.type !== 'SERVICE' &&
                              (barcodesMatchEquivalent(p.barcode, code) ||
                                (Array.isArray(p.presentations) &&
                                  p.presentations.some((pr) =>
                                    barcodesMatchEquivalent(pr.barcode, code),
                                  ))),
                          );
                          if (localHit) {
                            handleAddProduct(localHit);
                            toast.success(`Agregado: ${localHit.name}`);
                            return;
                          }
                          const apiHit = await lookupProductByBarcodeViaApi(code, user?.businessId);
                          if (apiHit.status === 'found') {
                            handleAddProduct(apiHit.product);
                            toast.success(`Agregado: ${apiHit.product.name}`);
                          } else if (apiHit.status === 'error') {
                            setProductSearch(code);
                            toast.error('No se pudo comprobar');
                          } else {
                            setProductSearch(code);
                            toast.error('No encontramos ningún producto con ese código.');
                          }
                        }}
                      />
                    </div>
                  </div>

                  {/* Lista de líneas con resaltado de cambios y tachado + Deshacer */}
                  <div className="space-y-2.5">
                    {items.map((it) => {
                      const prodObj = productsById.get(it.productId);
                      const showBatchCols = businessTracksBatches || it.tracksBatches;
                      const modified = isItemModified(it);
                      const added = !it.originalItemId && !it.isRemoved;
                      const subtotal = Math.round(it.quantity * it.unitCost * 100) / 100;
                      const baseLabel = it.baseUnitLabel || resolveBaseUnitLabel(prodObj);
                      const factor = roundFactor(it.conversionFactor);
                      const baseQty = computeBaseUnitsTotal(it.quantity, factor);
                      const baseCost = computeBaseUnitCost(it.unitCost, factor);
                      const isPkgOpen = expandedPkgKey === it.key;

                      const rowClasses = it.isRemoved
                        ? 'border-red-200 dark:border-red-800/60 bg-red-50/40 dark:bg-red-950/20 opacity-75'
                        : added
                          ? 'border-emerald-300 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : modified
                            ? 'border-amber-300 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20'
                            : 'border-nx-border-strong bg-nx-surface';

                      return (
                        <div
                          key={it.key}
                          className={`p-3.5 rounded-xl border space-y-2.5 transition-colors ${rowClasses}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span
                                className={`font-semibold text-nx-ink ${
                                  it.isRemoved ? 'line-through text-nx-ink-2' : ''
                                }`}
                              >
                                {it.productName}
                              </span>
                              {it.isRemoved && (
                                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                                  Quitada
                                </span>
                              )}
                              {added && (
                                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60">
                                  Agregada
                                </span>
                              )}
                              {modified && (
                                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800/60">
                                  Modificada
                                </span>
                              )}
                            </div>

                            {it.isRemoved ? (
                              <button
                                type="button"
                                onClick={() => updateLine(it.key, { isRemoved: false })}
                                className="min-h-[34px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <ArrowCounterClockwise size={14} weight="bold" />
                                <span>Deshacer</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRemoveLine(it)}
                                title="Quitar línea"
                                className="p-1.5 rounded-lg text-nx-ink-3 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer shrink-0"
                              >
                                <Trash size={16} />
                              </button>
                            )}
                          </div>

                          {!it.isRemoved && (
                            <>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
                                <div>
                                  <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                                    Cantidad
                                  </label>
                                  <input
                                    type="number"
                                    step={it.unit === 'UND' && factor <= 1 ? '1' : '0.001'}
                                    min={it.unit === 'UND' && factor <= 1 ? '1' : '0.001'}
                                    value={it.quantityInput}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      const n = Number(raw.replace(',', '.'));
                                      updateLine(it.key, {
                                        quantityInput: raw,
                                        quantity: Number.isFinite(n) ? n : 0,
                                      });
                                    }}
                                    className="w-full h-10 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                                  />
                                </div>

                                <div>
                                  <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                                    Unidad / empaque
                                  </label>
                                  <PurchaseUnitButton
                                    levels={it.packagingLevels}
                                    presentationName={it.presentationName}
                                    conversionFactor={factor}
                                    baseUnitLabel={baseLabel}
                                    isOpen={isPkgOpen}
                                    testId={`corr-unit-btn-${it.key}`}
                                    onToggle={() =>
                                      setExpandedPkgKey((prev) =>
                                        prev === it.key ? null : it.key,
                                      )
                                    }
                                  />
                                </div>

                                <div>
                                  <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                                    Costo unitario ({currency})
                                  </label>
                                  <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    data-testid={`corr-unit-cost-${it.key}`}
                                    value={it.unitCostInput}
                                    onChange={(e) => {
                                      const raw = e.target.value;
                                      const n = Number(raw.replace(',', '.'));
                                      updateLine(it.key, {
                                        unitCostInput: raw,
                                        unitCost: Number.isFinite(n) ? n : 0,
                                        unitCostEdited: true,
                                      });
                                    }}
                                    className="w-full h-10 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                                  />
                                </div>

                                <div className="text-right">
                                  <span className="block text-xs text-nx-ink-3">Subtotal</span>
                                  <span className="font-mono font-bold text-sm text-nx-ink block">
                                    {formatCurrency(subtotal, currency)}
                                  </span>
                                  {factor > 1 && (
                                    <span className="block text-xs text-nx-ink-2 font-mono">
                                      = {baseQty} {pluralizeUnitLabel(baseLabel, baseQty).toLowerCase()} ·{' '}
                                      {formatCurrency(baseCost, currency)}/{baseLabel.toLowerCase()}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {isPkgOpen && (
                                <PurchasePackagingEditor
                                  productId={it.productId}
                                  product={prodObj || null}
                                  quantity={it.quantity}
                                  unitCost={it.unitCost}
                                  baseUnitLabel={baseLabel}
                                  levels={it.packagingLevels}
                                  presentationId={it.presentationId || null}
                                  presentationName={it.presentationName}
                                  conversionFactor={factor}
                                  saveMode="PURCHASE_ONLY"
                                  currency={currency}
                                  formSuggestions={saleUnitsConfig.formSuggestions}
                                  isCorrectionMode={true}
                                  testId={`corr-pkg-editor-${it.key}`}
                                  onChange={(next) => {
                                    updateLine(it.key, {
                                      packagingLevels: next.levels,
                                      conversionFactor: next.conversionFactor,
                                      presentationId: next.presentationId || '',
                                      presentationName: next.presentationName,
                                    });
                                  }}
                                  onClose={() => setExpandedPkgKey(null)}
                                />
                              )}

                              {showBatchCols && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                                  <div>
                                    <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                                      Número de lote
                                    </label>
                                    <input
                                      type="text"
                                      value={it.lotNumber}
                                      onChange={(e) =>
                                        updateLine(it.key, { lotNumber: e.target.value })
                                      }
                                      placeholder="Opcional"
                                      className="w-full h-10 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-nx-ink-2 mb-1">
                                      Vencimiento
                                    </label>
                                    <input
                                      type="date"
                                      value={it.expiryDate}
                                      onChange={(e) =>
                                        updateLine(it.key, { expiryDate: e.target.value })
                                      }
                                      className="w-full h-10 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                                    />
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Resumen antes → ahora */}
                  <div className="p-4 rounded-2xl border border-nx-border-strong bg-nx-surface-2/60 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-nx-ink uppercase tracking-wider">
                        Resumen de cambios (antes → ahora)
                      </span>
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-nx-ink-2">
                          {formatCurrency(totalBefore, currency)}
                        </span>
                        <span className="text-nx-ink-3">→</span>
                        <span className="font-bold text-sm text-nx-ink">
                          {formatCurrency(totalAfter, currency)}
                        </span>
                        {totalDelta !== 0 && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              totalDelta > 0
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                            }`}
                          >
                            {totalDelta > 0 ? '+' : ''}
                            {formatCurrency(totalDelta, currency)}
                          </span>
                        )}
                      </div>
                    </div>

                    {!diffSummary.hasAnyChange ? (
                      <p className="text-nx-ink-3">
                        Todavía no hiciste cambios sobre la compra original.
                      </p>
                    ) : (
                      <div className="space-y-1 text-nx-ink-2">
                        {diffSummary.headerChanges.map((hc) => (
                          <p key={hc.label}>
                            <strong>{hc.label}:</strong> {hc.before} →{' '}
                            <strong className="text-nx-ink">{hc.after}</strong>
                          </p>
                        ))}
                        {diffSummary.modified.map((it) => {
                          const orig = it.original!;
                          const baseLbl =
                            it.baseUnitLabel || resolveBaseUnitLabel(productsById.get(it.productId));
                          const origF = roundFactor(orig.conversionFactor);
                          const nowF = roundFactor(it.conversionFactor);
                          const origBase = computeBaseUnitsTotal(orig.quantity, origF);
                          const nowBase = computeBaseUnitsTotal(it.quantity, nowF);
                          const deltaBase = Math.round((nowBase - origBase) * 1000) / 1000;
                          const origUnitStr =
                            origF > 1
                              ? `${orig.quantity} ${pluralizeUnitLabel(
                                  orig.presentationName || 'caja',
                                  orig.quantity,
                                ).toLowerCase()} (${origBase} ${pluralizeUnitLabel(
                                  baseLbl,
                                  origBase,
                                ).toLowerCase()})`
                              : formatQuantity(orig.quantity, it.unit);
                          const nowUnitStr =
                            nowF > 1
                              ? `${it.quantity} ${pluralizeUnitLabel(
                                  it.packagingLevels[0]?.name || it.presentationName || 'caja',
                                  it.quantity,
                                ).toLowerCase()} (${nowBase} ${pluralizeUnitLabel(
                                  baseLbl,
                                  nowBase,
                                ).toLowerCase()})`
                              : formatQuantity(it.quantity, it.unit);
                          return (
                            <p key={`mod-${it.key}`}>
                              <strong>{it.productName}:</strong> {origUnitStr} ×{' '}
                              {formatCurrency(orig.unitCost, currency)} →{' '}
                              <strong className="text-nx-ink">
                                {nowUnitStr} × {formatCurrency(it.unitCost, currency)}
                              </strong>
                              {(origF > 1 || nowF > 1) && deltaBase !== 0 && (
                                <span className="ml-1.5 font-mono text-nx-ink-2">
                                  ({deltaBase > 0 ? `+${deltaBase}` : `−${Math.abs(deltaBase)}`}{' '}
                                  {pluralizeUnitLabel(baseLbl, deltaBase).toLowerCase()})
                                </span>
                              )}
                            </p>
                          );
                        })}
                        {diffSummary.added.map((it) => {
                          const nowF = roundFactor(it.conversionFactor);
                          const baseLbl =
                            it.baseUnitLabel || resolveBaseUnitLabel(productsById.get(it.productId));
                          const nowBase = computeBaseUnitsTotal(it.quantity, nowF);
                          const qtyStr =
                            nowF > 1
                              ? `${it.quantity} ${pluralizeUnitLabel(
                                  it.packagingLevels[0]?.name || it.presentationName || 'caja',
                                  it.quantity,
                                ).toLowerCase()} (${nowBase} ${pluralizeUnitLabel(
                                  baseLbl,
                                  nowBase,
                                ).toLowerCase()})`
                              : formatQuantity(it.quantity, it.unit);
                          return (
                            <p key={`add-${it.key}`} className="text-emerald-800 dark:text-emerald-300">
                              <strong>+ Agregado:</strong> {it.productName} ({qtyStr} ×{' '}
                              {formatCurrency(it.unitCost, currency)})
                            </p>
                          );
                        })}
                        {diffSummary.removed.map((it) => {
                          const orig = it.original!;
                          const origF = roundFactor(orig.conversionFactor);
                          const baseLbl =
                            it.baseUnitLabel || resolveBaseUnitLabel(productsById.get(it.productId));
                          const origBase = computeBaseUnitsTotal(orig.quantity, origF);
                          const qtyStr =
                            origF > 1
                              ? `${orig.quantity} ${pluralizeUnitLabel(
                                  orig.presentationName || 'caja',
                                  orig.quantity,
                                ).toLowerCase()} (${origBase} ${pluralizeUnitLabel(
                                  baseLbl,
                                  origBase,
                                ).toLowerCase()})`
                              : formatQuantity(orig.quantity, it.unit);
                          return (
                            <p key={`rem-${it.key}`} className="text-red-700 dark:text-red-300">
                              <strong>− Quitado:</strong> {it.productName} ({qtyStr})
                            </p>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 452c: Desglose de IVA y descuento para compras que tienen desglose */}
                  {hasOriginalFinancialBreakdown && financialPreview && (
                    <div
                      data-testid="correct-purchase-financials-card"
                      className="p-3.5 rounded-2xl bg-nx-surface-2 border border-nx-border-strong space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-nx-ink">
                          Desglose de factura (IVA y descuento)
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-nx-surface border border-nx-border text-nx-ink-2 font-medium">
                          Costos en inventario: {finCostIncludesTax ? 'con IVA' : 'sin IVA'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label
                            htmlFor="corr-fin-discount"
                            className="block text-nx-ink-2 font-medium mb-1"
                          >
                            Descuento general (sin IVA)
                          </label>
                          <input
                            id="corr-fin-discount"
                            type="number"
                            step="0.01"
                            min="0"
                            value={finDiscountAmountStr}
                            onChange={(e) => {
                              setFinDiscountAmountStr(e.target.value);
                              setErrorMsg(null);
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:border-purple-600 focus:outline-none min-h-[40px]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="corr-fin-tax"
                            className="block text-nx-ink-2 font-medium mb-1"
                          >
                            IVA
                            {finTaxRate != null ? ` (${round2(finTaxRate * 100)} %)` : ''}
                          </label>
                          <input
                            id="corr-fin-tax"
                            type="number"
                            step="0.01"
                            min="0"
                            value={
                              finTaxEditedManually
                                ? finTaxAmountStr
                                : financialPreview.taxAmount.toFixed(2)
                            }
                            onChange={(e) => {
                              setFinTaxAmountStr(e.target.value);
                              setFinTaxEditedManually(true);
                              setErrorMsg(null);
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:border-purple-600 focus:outline-none min-h-[40px]"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="corr-fin-total"
                            className="block text-nx-ink-2 font-medium mb-1"
                          >
                            Total a pagar
                          </label>
                          <input
                            id="corr-fin-total"
                            type="number"
                            step="0.01"
                            min="0"
                            value={
                              finTotalEditedManually
                                ? finInvoiceTotalStr
                                : financialPreview.invoiceTotal.toFixed(2)
                            }
                            onChange={(e) => {
                              setFinInvoiceTotalStr(e.target.value);
                              setFinTotalEditedManually(true);
                              setErrorMsg(null);
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono font-bold text-nx-ink focus:border-purple-600 focus:outline-none min-h-[40px]"
                          />
                        </div>
                      </div>

                      <div className="pt-2 border-t border-nx-border space-y-1">
                        <div className="flex items-center justify-between font-mono">
                          <span className="font-sans text-nx-ink-2">Subtotal</span>
                          <span className="text-nx-ink">
                            {formatCurrency(financialPreview.subtotal, currency)}
                          </span>
                        </div>
                        {financialPreview.discountAmount > 0 && (
                          <div className="flex items-center justify-between font-mono text-emerald-800 dark:text-emerald-300">
                            <span className="font-sans">Descuento</span>
                            <span>−{formatCurrency(financialPreview.discountAmount, currency)}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between font-mono">
                          <span className="font-sans text-nx-ink-2">IVA</span>
                          <span className="text-nx-ink">
                            {formatCurrency(financialPreview.taxAmount, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono font-bold text-nx-ink pt-1 border-t border-nx-border">
                          <span className="font-sans">Total a pagar</span>
                          <span>{formatCurrency(financialPreview.invoiceTotal, currency)}</span>
                        </div>
                        <div className="flex items-center justify-between font-mono text-nx-ink-2">
                          <span className="font-sans">
                            Costo que entra al inventario ({finCostIncludesTax ? 'con IVA' : 'sin IVA'})
                          </span>
                          <span>
                            {formatCurrency(financialPreview.inventoryCostTotal, currency)}
                          </span>
                        </div>
                      </div>

                      {financialPreview.hasAnyMismatch && (
                        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 space-y-1.5">
                          <p className="font-semibold">
                            Los totales no cuadran (calculado{' '}
                            {formatCurrency(financialPreview.calculatedInvoiceTotal, currency)} vs{' '}
                            {formatCurrency(financialPreview.invoiceTotal, currency)}). Puede haber
                            cargos no contemplados o una diferencia en IVA o descuento.
                          </p>
                          {(finTotalEditedManually || finTaxEditedManually) && (
                            <button
                              type="button"
                              onClick={() => {
                                setFinTaxEditedManually(false);
                                setFinTotalEditedManually(false);
                                setErrorMsg(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                            >
                              Restaurar totales calculados
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Motivo obligatorio */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="corr-reason"
                        className="font-semibold text-nx-ink"
                      >
                        Motivo de la corrección <span className="text-red-600 dark:text-red-300">*</span>
                      </label>
                      <span className="text-nx-ink-3 font-mono">
                        {reason.trim().length}/300
                      </span>
                    </div>
                    <textarea
                      id="corr-reason"
                      rows={2}
                      maxLength={300}
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        if (reasonError) setReasonError(null);
                      }}
                      placeholder="Explicá por qué se corrige esta compra (mínimo 5 caracteres)..."
                      className={`w-full px-3 py-2 rounded-xl border text-xs text-nx-ink bg-nx-surface focus:outline-none resize-none ${
                        reasonError
                          ? 'border-red-500 bg-red-50/20 dark:bg-red-950/40'
                          : 'border-nx-border-strong focus:border-purple-600'
                      }`}
                    />
                    {reasonError && (
                      <p className="text-xs text-red-700 dark:text-red-300 font-medium">
                        {reasonError}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-6 py-3 bg-nx-surface-2 border-t border-nx-border flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting || isLoadingPurchase || !fetchedPurchase}
                className="min-h-[44px] px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <CheckCircle size={16} weight="bold" />
                <span>Guardar corrección</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Confirmación antes de enviar la corrección */}
      {showSummaryConfirm && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-nx-surface rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md p-5 space-y-4 text-xs"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                <Truck size={20} weight="duotone" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-nx-ink">
                  Confirmar corrección de compra
                </h3>
                <p className="text-nx-ink-2 mt-0.5">
                  Se va a registrar la corrección y ajustar el stock en el kárdex.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border space-y-1.5">
              <div className="flex items-center justify-between font-mono">
                <span className="text-nx-ink-2">Total anterior:</span>
                <span className="text-nx-ink">{formatCurrency(totalBefore, currency)}</span>
              </div>
              <div className="flex items-center justify-between font-mono">
                <span className="text-nx-ink-2">Nuevo total:</span>
                <span className="font-bold text-nx-ink">{formatCurrency(totalAfter, currency)}</span>
              </div>
              <div className="pt-1.5 border-t border-nx-border">
                <span className="text-nx-ink-3 block">Motivo:</span>
                <span className="font-medium text-nx-ink">{reason.trim()}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowSummaryConfirm(false)}
                className="min-h-[42px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-nx-ink-2 font-semibold hover:bg-nx-surface-2 cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void submitCorrection(false)}
                className="min-h-[42px] px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting && <CircleNotch size={14} className="animate-spin" />}
                <span>{isSubmitting ? 'Guardando...' : 'Confirmar corrección'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación 409 DUPLICATE_PURCHASE_INVOICE */}
      {duplicateForceModalMsg && (
        <div className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-nx-surface rounded-2xl border border-amber-300 dark:border-amber-800/60 shadow-2xl w-full max-w-md p-5 space-y-4 text-xs"
          >
            <div className="flex items-start gap-3">
              <WarningCircle
                size={24}
                weight="fill"
                className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
              />
              <div>
                <h3 className="text-sm font-bold text-nx-ink">Factura duplicada</h3>
                <p className="text-nx-ink-2 mt-1 leading-relaxed">
                  {duplicateForceModalMsg}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setDuplicateForceModalMsg(null);
                  setShowSummaryConfirm(false);
                }}
                className="min-h-[42px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-nx-ink-2 font-semibold hover:bg-nx-surface-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void submitCorrection(true)}
                className="min-h-[42px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting && <CircleNotch size={14} className="animate-spin" />}
                <span>Guardar de todos modos</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 422 PURCHASE_CORRECTION_NEGATIVE_STOCK */}
      {negativeStockModal && (
        <div className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="bg-nx-surface rounded-2xl border border-red-300 dark:border-red-800/60 shadow-2xl w-full max-w-lg p-5 space-y-4 text-xs"
          >
            <div className="flex items-start gap-3">
              <WarningCircle
                size={24}
                weight="fill"
                className="text-red-600 dark:text-red-300 shrink-0 mt-0.5"
              />
              <div>
                <h3 className="text-sm font-bold text-nx-ink">
                  Stock insuficiente para esta corrección
                </h3>
                <p className="text-nx-ink-2 mt-1 leading-relaxed">
                  {negativeStockModal.message}
                </p>
              </div>
            </div>

            {negativeStockModal.items.length > 0 && (
              <div className="rounded-xl border border-nx-border-strong overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-nx-surface-2 border-b border-nx-border text-nx-ink-2 font-semibold">
                    <tr>
                      <th className="py-2 px-3">Producto</th>
                      <th className="py-2 px-3 text-right">Stock actual</th>
                      <th className="py-2 px-3 text-right">Se quitaría</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nx-border">
                    {negativeStockModal.items.map((item, idx) => (
                      <tr key={`${item.productId}-${item.batchNumber || idx}`}>
                        <td className="py-2 px-3 text-nx-ink font-medium">
                          {item.productName}
                          {item.batchNumber && (
                            <span className="block text-nx-ink-3 font-mono">
                              Lote: {item.batchNumber}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-nx-ink">
                          {item.stockActual}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-red-700 dark:text-red-300">
                          {item.cantidadQueSeQuitaria}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setNegativeStockModal(null)}
                className="min-h-[42px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink font-semibold cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submodales reutilizados */}
      <SupplierModal
        isOpen={isOpen && isSupplierModalOpen}
        existingSuppliers={suppliers}
        onClose={() => setIsSupplierModalOpen(false)}
        onSaved={(created) => {
          setSessionSuppliers((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
          setSupplierId(created.id);
          setIsSupplierModalOpen(false);
          queryClient.invalidateQueries({ queryKey: ['pos', 'suppliers'] });
        }}
        onSelectExisting={(existing) => {
          setSupplierId(existing.id);
          setIsSupplierModalOpen(false);
        }}
      />

      <ProductModal
        isOpen={isOpen && isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        product={null}
        categories={categories}
        business={business}
        posSettings={posSettings}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
        }}
        onProductCreated={(created) => {
          setSessionProducts((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
          handleAddProduct(created);
          setIsProductModalOpen(false);
        }}
      />
    </>
  );
};
