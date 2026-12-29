import React, { useState, useMemo, useRef } from 'react';
import toast from 'react-hot-toast';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CreditCard,
  ArrowLeft,
  WarningCircle,
  MagnifyingGlass,
  ShoppingCart,
  CircleNotch,
  Tag,
  X,
  ClockCounterClockwise,
  CashRegister,
  ArrowsDownUp,
  ArrowsOut,
  ArrowsIn,
  SignOut,
  DotsThreeVertical,
  FileText,
  WifiSlash,
  Storefront,
  Motorcycle,
} from '@phosphor-icons/react';
import {
  getPosCategories,
  getPosProducts,
  createPosSale,
  getMyBusiness,
  getPosSettings,
  getCashRegisterSummary,
  type OtherOpenWebRegisterItem,
  type PosCategory,
  type PosProductItem,
  type PosQuote,
  type PosSettingsData,
  type SaleResponse,
} from 'api-client';
import { usePosWebAccess } from '../../hooks/usePosWebAccess';
import { usePosWebDevice } from '../../hooks/usePosWebDevice';
import { usePosShift } from '../../hooks/usePosShift';
import { usePosPolicies } from '../../hooks/usePosPolicies';
import { usePosOpenCashRegisters } from '../../hooks/useBackoffice';
import { usePosCartStore, checkIfUnitAllowsDecimals } from '../../store/posCart.store';
import { BarcodeScanButton } from '../../components/common/BarcodeScanButton';
import {
  barcodesMatchEquivalent,
  lookupProductByBarcodeViaApi,
} from '../../utils/barcodeMatching';
import { useAuthStore } from '../../store/auth.store';
import { formatCurrency } from '../../utils/formatters';
import { useUserPermissions } from '../../utils/userPermissions';
import {
  getBaseUnitDisplayName,
  pluralizePresentationName,
  pluralizeUnitName,
} from '../../utils/presentationHelpers';
import {
  formatShiftOpenedDateTime,
  formatShiftOpenedShortDate,
  isShiftStaleOver18Hours,
} from '../../utils/dateManagua';
import { type ReceiptBusinessInfo } from '../../utils/receiptPdf';

// Subcomponentes del flujo de cobro
import { OpenShiftModal } from '../../components/pos/cobrar/OpenShiftModal';
import { CloseShiftModal } from '../../components/pos/cobrar/CloseShiftModal';
import { CashMovementsModal } from '../../components/pos/cobrar/CashMovementsModal';
import { ProductCard } from '../../components/pos/cobrar/ProductCard';
import { CartDrawer } from '../../components/pos/cobrar/CartDrawer';
import { VariantSelectorModal } from '../../components/pos/cobrar/VariantSelectorModal';
import { PresentationSelectorModal } from '../../components/pos/cobrar/PresentationSelectorModal';
import { CategorySelector, type CategorySelectorItem } from '../../components/pos/CategorySelector';
import { PaymentModal, type FinalPaymentSubmission } from '../../components/pos/cobrar/PaymentModal';
import { SaleSuccessView } from '../../components/pos/cobrar/SaleSuccessView';
import { NetworkErrorModal } from '../../components/pos/cobrar/NetworkErrorModal';
import { RecentSalesModal } from '../../components/pos/cobrar/RecentSalesModal';
import { SaveAsQuoteModal } from '../../components/pos/cobrar/SaveAsQuoteModal';
import { QuotePrintModal } from '../../components/pos/quotes/QuotePrintModal';
import { ManagerApprovalModal } from '../../components/pos/cobrar/ManagerApprovalModal';

export interface PosCobrarPageProps {
  lockChannel?: boolean;
}

export const PosCobrarPage: React.FC<PosCobrarPageProps> = ({ lockChannel = false }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const branches = useAuthStore((s) => s.branches);

  const isCajero = user?.role === 'CAJERO';
  const isSupervisor = user?.role === 'ENCARGADO' || user?.role === 'SUPERADMIN';
  const perms = useUserPermissions();
  const canEditPos = perms.canEdit('pos', true);
  const canOpenCloseOwnShift =
    perms.canEdit('pos', true) || perms.canEdit('cash_register', true);
  const canEditCashMovements = perms.canEdit('cash_register', true);
  const canReturnToDashboard = !isCajero && perms.canView('reports', true);

  // 1. Niveles de acceso
  const { webBillingEnabled, canCobrar, isLoading: isLoadingAccess } = usePosWebAccess();

  // 2. Dispositivo web (405b: solo registro informativo en segundo plano; no bloquea el cobro)
  const {
    deviceHeaders,
    handleDeviceApiError,
  } = usePosWebDevice(Boolean(webBillingEnabled && canCobrar));

  // 3. Turno de caja (405b: siempre consultado al servidor por usuario)
  const {
    statusData,
    isOpen: isShiftOpen,
    shiftId,
    cashierName,
    openedAt,
    otherOpenWebRegisters,
    isLoading: isLoadingShift,
    openShift,
    isOpening: isOpeningShift,
    closeShift,
    isClosing: isClosingShift,
    closeShiftById,
    isClosingById,
    addMovement,
    isAddingMovement,
    refetch: refetchShift,
  } = usePosShift(Boolean(webBillingEnabled && canCobrar));

  // Para encargados, detectar si también tienen una caja abierta en computadora
  const { data: openRegistersList = [] } = usePosOpenCashRegisters(
    Boolean(isSupervisor && webBillingEnabled && canCobrar && isShiftOpen),
  );
  const hasOwnOpenDesktopRegister = useMemo(
    () =>
      Boolean(
        user?.id &&
          openRegistersList.some(
            (r) =>
              r.cashierId === user.id &&
              (r.registerSource || r.registerType || '').toUpperCase() !== 'WEB',
          ),
      ),
    [openRegistersList, user?.id],
  );

  // 4. Políticas de POS
  const {
    requireOpenShiftToSell,
    blindCashClose,
    cashCloseDiscrepancyPolicy,
    cashCloseTolerance,
    cashCloseMaxRecounts,
    multiCurrencyEnabled,
    discountsEnabled,
    cashierMaxDiscountPercent,
    priceOverrideEnabled,
    isLoading: isLoadingPolicies,
  } = usePosPolicies(Boolean(webBillingEnabled && canCobrar));

  // 5. Carrito
  const cartItems = usePosCartStore((s) => s.items);
  const channel = usePosCartStore((s) => s.channel);
  const setChannel = usePosCartStore((s) => s.setChannel);
  const addItem = usePosCartStore((s) => s.addItem);
  const removeItem = usePosCartStore((s) => s.removeItem);
  const clearCart = usePosCartStore((s) => s.clearCart);
  const sourceQuote = usePosCartStore((s) => s.sourceQuote);
  const discardSourceQuote = usePosCartStore((s) => s.discardSourceQuote);
  const getSubtotal = usePosCartStore((s) => s.getSubtotal);
  const getDiscountAmount = usePosCartStore((s) => s.getDiscountAmount);
  const getTotal = usePosCartStore((s) => s.getTotal);
  const getEffectiveDeliveryFee = usePosCartStore((s) => s.getEffectiveDeliveryFee);
  const getCalculationSummary = usePosCartStore((s) => s.getCalculationSummary);
  const setBusinessContext = usePosCartStore((s) => s.setBusinessContext);

  // Estado de conexión del navegador (obligatorio para convertir proformas)
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  React.useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);
  const isQuoteOfflineBlocked = Boolean(sourceQuote && !isOnline);
  const quoteInitialCustomer = useMemo(() => {
    if (!sourceQuote) return null;
    if (!sourceQuote.customerId && !sourceQuote.customerName?.trim()) return null;
    return {
      id: sourceQuote.customerId || null,
      name: sourceQuote.customerName?.trim() || 'Cliente de proforma',
      phone: sourceQuote.customerPhone || null,
      ruc: sourceQuote.customerRuc || null,
      lastAddressText: sourceQuote.customerAddress || null,
      deliveryReference: null,
      creditLimit: null,
      creditSummary: null,
    };
  }, [sourceQuote]);

  // Estados de modales
  const [isOpenShiftModalOpen, setIsOpenShiftModalOpen] = useState(false);
  const [isCloseShiftModalOpen, setIsCloseShiftModalOpen] = useState(false);
  const [closeShiftModalSessionKey, setCloseShiftModalSessionKey] = useState(0);
  const [otherRegisterToClose, setOtherRegisterToClose] = useState<{
    id: string;
    openedAt: string;
    openingCash: number;
    expectedCash?: number;
    movementsIn?: number | null;
    movementsOut?: number | null;
    creditPaymentsIn?: number | null;
    otherMovementsIn?: number | null;
    tipsSummary?: any;
  } | null>(null);
  const [isCashMovementsModalOpen, setIsCashMovementsModalOpen] = useState(false);
  const [isRecentSalesModalOpen, setIsRecentSalesModalOpen] = useState(false);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSaveAsQuoteOpen, setIsSaveAsQuoteOpen] = useState(false);
  const [printingQuote, setPrintingQuote] = useState<PosQuote | null>(null);
  const [isNetworkErrorModalOpen, setIsNetworkErrorModalOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // 405b: Avisos de caja web (ya abierta / cerrada desde otro lugar)
  const [alreadyOpenNotice, setAlreadyOpenNotice] = useState<string | null>(null);
  const [closedElsewhereNotice, setClosedElsewhereNotice] = useState<string | null>(null);
  const lastKnownOpenShiftIdRef = useRef<string | null>(null);
  const closedLocallyRef = useRef<boolean>(false);

  // Detectar cierre de la caja desde otro navegador sin borrar el carrito
  React.useEffect(() => {
    if (isShiftOpen && shiftId) {
      lastKnownOpenShiftIdRef.current = shiftId;
      closedLocallyRef.current = false;
      setClosedElsewhereNotice(null);
      return;
    }
    if (statusData && !statusData.isOpen) {
      if (lastKnownOpenShiftIdRef.current && !closedLocallyRef.current) {
        setClosedElsewhereNotice(
          'Tu caja se cerró desde otro lugar. Abrí una nueva para seguir vendiendo.',
        );
        setIsPaymentModalOpen(false);
      }
      lastKnownOpenShiftIdRef.current = null;
    }
  }, [isShiftOpen, shiftId, statusData]);

  // Reiniciar seguimiento al cambiar de sucursal o usuario
  React.useEffect(() => {
    lastKnownOpenShiftIdRef.current = null;
    closedLocallyRef.current = false;
    setAlreadyOpenNotice(null);
    setClosedElsewhereNotice(null);
    setOtherRegisterToClose(null);
  }, [user?.businessId, user?.id]);

  // Filtros de productos (persistencia de categoría en la sesión actual)
  const categorySessionKey = `pos_cobrar_category_${user?.businessId || 'default'}`;
  const recentCategoriesKey = `pos_recent_categories_${user?.businessId || 'default'}`;
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(() => {
    if (typeof window === 'undefined') return 'ALL';
    try {
      return window.sessionStorage.getItem(categorySessionKey) || 'ALL';
    } catch {
      return 'ALL';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [variantModalProduct, setVariantModalProduct] = useState<PosProductItem | null>(null);
  const [presentationModalProduct, setPresentationModalProduct] = useState<PosProductItem | null>(null);
  const [pendingPresentationQty, setPendingPresentationQty] = useState<number>(1);
  const [weightModalProduct, setWeightModalProduct] = useState<PosProductItem | null>(null);
  const [weightQtyInput, setWeightQtyInput] = useState<string>('1');

  const tryAddItemWithStockCheck = React.useCallback(
    (product: PosProductItem, presentation?: any | null, qtyToAdd = 1) => {
      const tracksStock = product.trackInventory !== false && product.type !== 'SERVICE';
      if (tracksStock && typeof product.stock === 'number') {
        const factor = presentation ? Number(presentation.factor) || 1 : 1;
        const allowDecimals = !presentation && checkIfUnitAllowsDecimals(product.unit);
        const currentItems = usePosCartStore.getState().items;
        const usedBase = currentItems
          .filter((it) => it.productId === product.id)
          .reduce((acc, it) => acc + Number(it.quantity || 0) * (Number(it.presentationFactor) || 1), 0);
        const remainingBase = Math.max(0, Number(product.stock) - usedBase);
        const maxCanAdd = allowDecimals ? remainingBase / factor : Math.floor(remainingBase / factor);
        if (qtyToAdd > maxCanAdd + 1e-9) {
          const totalPossible = allowDecimals
            ? Math.round((Number(product.stock) / factor) * 1000) / 1000
            : Math.floor(Number(product.stock) / factor);
          const label = presentation
            ? pluralizePresentationName(presentation.name, totalPossible)
            : pluralizeUnitName(getBaseUnitDisplayName(product), totalPossible);
          toast.error(`Solo alcanza para ${totalPossible} ${label}.`);
          return false;
        }
      }
      addItem(product, presentation, qtyToAdd);
      return true;
    },
    [addItem],
  );

  const vibrateScanSuccess = React.useCallback(() => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(60);
      } catch {
        // ignore
      }
    }
  }, []);

  const recordAddedToScannerBanner = React.useCallback(
    (_product: PosProductItem, _presentation?: any | null) => {
      vibrateScanSuccess();
    },
    [vibrateScanSuccess],
  );

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !searchQuery.trim()) return;
    const rawTrimmed = searchQuery.trim();
    // 306c #6: prefijo "5*" antes del código o nombre agrega 5 unidades/formas
    const qtyPrefixMatch = rawTrimmed.match(/^(\d+)\*(.+)$/);
    const qtyToAdd = qtyPrefixMatch ? Math.max(1, parseInt(qtyPrefixMatch[1], 10)) : 1;
    const rawCodeOrQuery = (qtyPrefixMatch ? qtyPrefixMatch[2] : rawTrimmed).trim();
    const q = rawCodeOrQuery.toLowerCase();
    if (!q) return;

    // 1. Coincidencia exacta de código de barras en formas de venta (escáner agrega directo y suma)
    for (const p of products) {
      if (Array.isArray(p.presentations)) {
        const pres = p.presentations.find(
          (pr) => pr.isActive !== false && barcodesMatchEquivalent(pr.barcode, rawCodeOrQuery),
        );
        if (pres) {
          tryAddItemWithStockCheck(p, pres, qtyToAdd);
          setSearchQuery('');
          e.preventDefault();
          return;
        }
      }
    }

    // 2. Coincidencia exacta de código de barras en variantes
    for (const p of products) {
      if (Array.isArray(p.variants)) {
        const v = p.variants.find(
          (va) => va.isActive !== false && barcodesMatchEquivalent(va.barcode, rawCodeOrQuery),
        );
        if (v) {
          tryAddItemWithStockCheck(v as PosProductItem, undefined, qtyToAdd);
          setSearchQuery('');
          e.preventDefault();
          return;
        }
      }
    }

    // 3. Coincidencia exacta de código de barras en productos base
    const matchedProduct = products.find((p) => barcodesMatchEquivalent(p.barcode, rawCodeOrQuery));
    if (matchedProduct) {
      if (matchedProduct.isVariantParent) {
        setVariantModalProduct(matchedProduct);
      } else if (
        Array.isArray(matchedProduct.presentations) &&
        matchedProduct.presentations.filter((pr) => pr.isActive !== false).length > 0
      ) {
        setPendingPresentationQty(qtyToAdd);
        setPresentationModalProduct(matchedProduct);
      } else {
        tryAddItemWithStockCheck(matchedProduct, undefined, qtyToAdd);
      }
      setSearchQuery('');
      e.preventDefault();
      return;
    }

    // 4. Si hay un solo producto en los resultados filtrados (soportando prefijo "5*nombre")
    const candidates = qtyPrefixMatch
      ? products.filter((p) => {
          if (p.name.toLowerCase().includes(q)) return true;
          if (p.sku && p.sku.toLowerCase().includes(q)) return true;
          if (p.barcode && p.barcode.toLowerCase().includes(q)) return true;
          return false;
        })
      : filteredProducts;

    if (candidates.length === 1) {
      const single = candidates[0];
      if (single.isVariantParent) {
        setVariantModalProduct(single);
      } else if (
        Array.isArray(single.presentations) &&
        single.presentations.filter((pr) => pr.isActive !== false).length > 0
      ) {
        setPendingPresentationQty(qtyToAdd);
        setPresentationModalProduct(single);
      } else {
        tryAddItemWithStockCheck(single, undefined, qtyToAdd);
      }
      setSearchQuery('');
      e.preventDefault();
      return;
    }
  };

  React.useEffect(() => {
    try {
      window.sessionStorage.setItem(categorySessionKey, selectedCategoryId);
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  }, [categorySessionKey, selectedCategoryId]);

  // Venta en proceso y resultado
  const [completedSale, setCompletedSale] = useState<SaleResponse | null>(null);
  const [isSubmittingSale, setIsSubmittingSale] = useState(false);
  const [saleErrorMessage, setSaleErrorMessage] = useState<string | null>(null);
  const [previewFallbackNotice, setPreviewFallbackNotice] = useState<string | null>(null);
  const [usePromotionsInSale, setUsePromotionsInSale] = useState<boolean>(true);
  const [pendingDiscountApprovalSubmission, setPendingDiscountApprovalSubmission] =
    useState<FinalPaymentSubmission | null>(null);
  const [discountApprovalMessage, setDiscountApprovalMessage] = useState<string>('');

  // Claves de idempotencia para operaciones de caja (reutilizadas en reintentos hasta éxito)
  const openShiftKeyRef = useRef<string>('');
  const closeShiftKeyRef = useRef<string>('');
  const movementKeyRef = useRef<string>('');

  const handleOpenShiftWithIdempotency = async (dto: any) => {
    if (!openShiftKeyRef.current) {
      openShiftKeyRef.current = window.crypto?.randomUUID ? window.crypto.randomUUID() : `shift-open-${Date.now()}`;
    }
    try {
      const res = await openShift({
        dto,
        deviceHeaders: {
          ...(deviceHeaders || {}),
          'Idempotency-Key': openShiftKeyRef.current,
        },
      });
      openShiftKeyRef.current = '';
      return res;
    } catch (err) {
      throw err;
    }
  };

  const handleOpenShiftSuccess = (res?: any) => {
    setIsOpenShiftModalOpen(false);
    setClosedElsewhereNotice(null);
    closedLocallyRef.current = false;
    if (res?.id) {
      lastKnownOpenShiftIdRef.current = String(res.id);
    }
    if (res?.alreadyOpen === true) {
      const openedLabel = res.openedAt ? formatShiftOpenedDateTime(res.openedAt) : null;
      const rawOpening = res.openingCash ?? res.initialAmount;
      const hasOpening =
        rawOpening !== null &&
        rawOpening !== undefined &&
        Number.isFinite(Number(rawOpening));
      const details = [
        openedLabel ? `abierta el ${openedLabel}` : null,
        hasOpening ? `fondo ${formatCurrency(Number(rawOpening))}` : null,
      ]
        .filter(Boolean)
        .join(', ');
      const msg = details
        ? `Ya tenías una caja abierta (${details}). Seguís con esa.`
        : 'Ya tenías una caja abierta. Seguís con esa.';
      setAlreadyOpenNotice(msg);
      toast(msg);
    } else {
      setAlreadyOpenNotice(null);
    }
    void refetchShift();
  };

  const openCurrentShiftCloseModal = () => {
    setOtherRegisterToClose(null);
    setCloseShiftModalSessionKey((k) => k + 1);
    setIsCloseShiftModalOpen(true);
  };

  const handleOpenOtherRegisterClose = async (reg: OtherOpenWebRegisterItem) => {
    setOtherRegisterToClose({
      id: reg.id,
      openedAt: reg.openedAt,
      openingCash: Number(reg.openingCash ?? 0),
      expectedCash: Number(reg.openingCash ?? 0),
    });
    setCloseShiftModalSessionKey((k) => k + 1);
    setIsCloseShiftModalOpen(true);

    if (isSupervisor) {
      try {
        const summaryRes = await getCashRegisterSummary(reg.id);
        const regData = summaryRes?.register ?? summaryRes;
        if (regData) {
          setOtherRegisterToClose((prev) =>
            prev && prev.id === reg.id
              ? {
                  ...prev,
                  openingCash: Number(regData.openingCash ?? regData.initialAmount ?? prev.openingCash),
                  expectedCash: Number(
                    regData.expectedCash ?? regData.openingCash ?? prev.openingCash,
                  ),
                  movementsIn:
                    summaryRes?.summary?.movementsIn !== undefined
                      ? summaryRes.summary.movementsIn
                      : (regData.movementsIn ?? null),
                  movementsOut:
                    summaryRes?.summary?.movementsOut !== undefined
                      ? summaryRes.summary.movementsOut
                      : (regData.movementsOut ?? null),
                  creditPaymentsIn:
                    summaryRes?.summary?.creditPaymentsIn !== undefined
                      ? summaryRes.summary.creditPaymentsIn
                      : (regData.creditPaymentsIn ?? null),
                  otherMovementsIn:
                    summaryRes?.summary?.otherMovementsIn !== undefined
                      ? summaryRes.summary.otherMovementsIn
                      : (regData.otherMovementsIn ?? null),
                  tipsSummary: regData.tipsSummary ?? summaryRes?.summary?.tipsSummary ?? null,
                }
              : prev,
          );
        }
      } catch {
        // Si falla el resumen detallado, el modal sigue operando con el fondo inicial
      }
    }
  };

  const handleCloseShiftWithIdempotency = async (dto: any) => {
    if (!closeShiftKeyRef.current) {
      closeShiftKeyRef.current = window.crypto?.randomUUID ? window.crypto.randomUUID() : `shift-close-${Date.now()}`;
    }
    try {
      const isClosingOther = Boolean(otherRegisterToClose);
      if (!isClosingOther) {
        closedLocallyRef.current = true;
      }
      const res = isClosingOther
        ? await closeShiftById({
            id: otherRegisterToClose!.id,
            dto,
            deviceHeaders: {
              ...(deviceHeaders || {}),
              'Idempotency-Key': closeShiftKeyRef.current,
            },
          })
        : await closeShift({
            dto,
            deviceHeaders: {
              ...(deviceHeaders || {}),
              'Idempotency-Key': closeShiftKeyRef.current,
            },
          });
      closeShiftKeyRef.current = '';
      if (!isClosingOther) {
        lastKnownOpenShiftIdRef.current = null;
        setAlreadyOpenNotice(null);
      }
      return res;
    } catch (err: any) {
      if (!otherRegisterToClose) {
        closedLocallyRef.current = false;
      }
      // Si el servidor respondió con un error HTTP de negocio (ej. reconteo, PIN o nota requerida),
      // rotar la clave de idempotencia para que el siguiente intento con nuevo conteo o datos no reutilice la clave.
      if (err?.response) {
        closeShiftKeyRef.current = '';
      }
      throw err;
    }
  };

  const handleRefreshShiftForCloseModal = async (): Promise<{ expectedCash?: number | null }> => {
    if (otherRegisterToClose) {
      if (isSupervisor) {
        try {
          const summaryRes = await getCashRegisterSummary(otherRegisterToClose.id);
          const regData = summaryRes?.register ?? summaryRes;
          if (regData) {
            const nextExpected =
              regData.expectedCash != null
                ? Number(regData.expectedCash)
                : Number(regData.openingCash ?? otherRegisterToClose.openingCash);
            setOtherRegisterToClose((prev) =>
              prev && prev.id === otherRegisterToClose.id
                ? {
                    ...prev,
                    openingCash: Number(regData.openingCash ?? regData.initialAmount ?? prev.openingCash),
                    expectedCash: nextExpected,
                    movementsIn:
                      summaryRes?.summary?.movementsIn !== undefined
                        ? summaryRes.summary.movementsIn
                        : (regData.movementsIn ?? null),
                    movementsOut:
                      summaryRes?.summary?.movementsOut !== undefined
                        ? summaryRes.summary.movementsOut
                        : (regData.movementsOut ?? null),
                    creditPaymentsIn:
                      summaryRes?.summary?.creditPaymentsIn !== undefined
                        ? summaryRes.summary.creditPaymentsIn
                        : (regData.creditPaymentsIn ?? null),
                    otherMovementsIn:
                      summaryRes?.summary?.otherMovementsIn !== undefined
                        ? summaryRes.summary.otherMovementsIn
                        : (regData.otherMovementsIn ?? null),
                    tipsSummary: regData.tipsSummary ?? summaryRes?.summary?.tipsSummary ?? null,
                  }
                : prev,
            );
            return { expectedCash: nextExpected };
          }
        } catch {
          // Mantener datos actuales si falla el resumen
        }
      }
      await refetchShift();
      return { expectedCash: null };
    }
    const res = await refetchShift();
    const rawExpected = res.data?.shift?.expectedCash;
    return {
      expectedCash:
        rawExpected != null && Number.isFinite(Number(rawExpected)) ? Number(rawExpected) : null,
    };
  };

  const handleAddMovementWithIdempotency = async (dto: any) => {
    if (!movementKeyRef.current) {
      movementKeyRef.current = window.crypto?.randomUUID ? window.crypto.randomUUID() : `movement-${Date.now()}`;
    }
    try {
      const res = await addMovement({
        dto,
        deviceHeaders: {
          ...(deviceHeaders || {}),
          'Idempotency-Key': movementKeyRef.current,
        },
      });
      movementKeyRef.current = '';
      return res;
    } catch (err) {
      throw err;
    }
  };

  // Pantalla completa toggle para supervisor
  const [isFullscreen, setIsFullscreen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return isCajero || localStorage.getItem('pos_fullscreen') === 'true';
  });

  const toggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    localStorage.setItem('pos_fullscreen', next ? 'true' : 'false');
    window.dispatchEvent(new Event('resize'));
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Consulta de datos del negocio para recibos
  const { data: businessData } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    staleTime: 5 * 60 * 1000,
  });

  // Configuración POS (vertical, canales, cartera) accesible para roles de caja
  const { data: posSettingsData } = useQuery<PosSettingsData>({
    queryKey: ['pos', 'settings'],
    queryFn: () => getPosSettings(),
    enabled: Boolean(webBillingEnabled && canCobrar),
    staleTime: 60 * 1000,
  });

  const resolvedPosVertical = String(
    posSettingsData?.posVertical ??
      (businessData as any)?.posVertical ??
      (user as any)?.business?.posVertical ??
      'RETAIL',
  ).toUpperCase();
  const isTallerBusiness = [
    resolvedPosVertical,
    (posSettingsData as any)?.salonProfile,
    (businessData as any)?.salonProfile,
    (user as any)?.business?.salonProfile,
  ].some((v) => String(v || '').toUpperCase() === 'TALLER');
  const deliveryChannelEnabled = Boolean(posSettingsData?.channels?.delivery?.enabled);
  const defaultDeliveryFee = Number(posSettingsData?.channels?.delivery?.defaultFee ?? 0);
  const deliveryRequireDriver = Boolean(posSettingsData?.channels?.delivery?.requireDriver);
  const effectiveChannel = lockChannel || !deliveryChannelEnabled ? 'MOSTRADOR' : channel;

  React.useEffect(() => {
    if ((lockChannel || (posSettingsData && !deliveryChannelEnabled)) && channel !== 'MOSTRADOR') {
      setChannel('MOSTRADOR');
    }
  }, [lockChannel, posSettingsData, deliveryChannelEnabled, channel, setChannel]);
  const carteraActive = Boolean(
    posSettingsData?.hasCarteraCobro ??
      (businessData as any)?.hasCarteraCobro ??
      (user as any)?.business?.hasCarteraCobro,
  );

  React.useEffect(() => {
    if (businessData) {
      const b = businessData as any;
      setBusinessContext({
        useListPrice: Boolean(b.useListPrice),
        taxEnabled: b.taxEnabled !== undefined ? Boolean(b.taxEnabled) : true,
        taxIncluded: Boolean(b.taxIncluded),
        taxRate: b.taxRate !== undefined && Number(b.taxRate) > 0 ? Number(b.taxRate) : 15,
      });
    }
  }, [businessData, setBusinessContext]);

  const activeBranch = branches?.find((b) => b.id === user?.businessId);
  const businessInfo: ReceiptBusinessInfo = useMemo(() => {
    const b = businessData as any;
    return {
      name: completedSale?.business?.name || activeBranch?.name || b?.name || 'NEXOL POS',
      address: completedSale?.business?.address || b?.posAddress || b?.address || null,
      phone: completedSale?.business?.phone || b?.posPhone || b?.whatsappNumber || b?.phone || null,
      taxId: completedSale?.business?.taxId || b?.taxId || null,
      logoUrl: completedSale?.business?.logoUrl || b?.logoUrl || null,
    };
  }, [completedSale, businessData, activeBranch]);

  // Consulta de categorías
  const { data: categories = [] } = useQuery<PosCategory[]>({
    queryKey: ['pos', 'categories'],
    queryFn: () => getPosCategories(),
    enabled: Boolean(webBillingEnabled && canCobrar),
    staleTime: 60000,
  });

  // Consulta de productos del catálogo (294: con variantes agrupadas)
  const { data: products = [], isLoading: isLoadingProducts } = useQuery<PosProductItem[]>({
    queryKey: ['pos', 'products'],
    queryFn: () => getPosProducts({ groupVariants: true }),
    enabled: Boolean(webBillingEnabled && canCobrar),
    staleTime: 30000,
  });

  const handlePosCameraDetected = React.useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      // 1. Buscar primero en los productos cargados (formas de venta → variantes → producto base)
      let matchedProduct: PosProductItem | null = null;
      let matchedPresentation: any | null = null;

      for (const p of products) {
        if (Array.isArray(p.presentations)) {
          const pres = p.presentations.find(
            (pr) => pr.isActive !== false && barcodesMatchEquivalent(pr.barcode, code),
          );
          if (pres) {
            matchedProduct = p;
            matchedPresentation = pres;
            break;
          }
        }
      }

      if (!matchedProduct) {
        for (const p of products) {
          if (Array.isArray(p.variants)) {
            const v = p.variants.find(
              (va) => va.isActive !== false && barcodesMatchEquivalent(va.barcode, code),
            );
            if (v) {
              matchedProduct = v as PosProductItem;
              break;
            }
          }
        }
      }

      if (!matchedProduct) {
        matchedProduct =
          products.find((p) => barcodesMatchEquivalent(p.barcode, code)) || null;
      }

      // 2. Si no está en la lista cargada, consultar el API (con equivalencia UPC-A ↔ EAN-13)
      if (!matchedProduct) {
        const apiRes = await lookupProductByBarcodeViaApi(code, user?.businessId);
        if (apiRes.status === 'error') {
          toast.error('No se pudo comprobar');
          return;
        }
        if (apiRes.status === 'not_found') {
          toast.error(`Código no encontrado: ${code}`);
          return;
        }
        matchedProduct = apiRes.product;
        matchedPresentation = apiRes.presentation;
      }

      // 3. Respetar exactamente las mismas reglas que la pistola: forma, variante, peso y stock
      if (matchedPresentation) {
        const ok = tryAddItemWithStockCheck(matchedProduct, matchedPresentation, 1);
        if (ok) {
          recordAddedToScannerBanner(matchedProduct, matchedPresentation);
          toast.success(`Agregado: ${matchedProduct.name} (${matchedPresentation.name})`);
        }
        return;
      }

      if (matchedProduct.isVariantParent) {
        setVariantModalProduct(matchedProduct);
        return;
      }

      if (
        Array.isArray(matchedProduct.presentations) &&
        matchedProduct.presentations.filter((pr) => pr.isActive !== false).length > 0
      ) {
        setPendingPresentationQty(1);
        setPresentationModalProduct(matchedProduct);
        return;
      }

      if (checkIfUnitAllowsDecimals(matchedProduct.unit)) {
        setWeightQtyInput('1');
        setWeightModalProduct(matchedProduct);
        return;
      }

      const ok = tryAddItemWithStockCheck(matchedProduct, null, 1);
      if (ok) {
        recordAddedToScannerBanner(matchedProduct, null);
        toast.success(`Agregado: ${matchedProduct.name}`);
      }
    },
    [products, recordAddedToScannerBanner, tryAddItemWithStockCheck, user?.businessId],
  );

  // Filtrado de productos por categoría y texto de búsqueda (soporta variantes y presentaciones)
  const filteredProducts = useMemo(() => {
    let result = products;
    if (selectedCategoryId !== 'ALL') {
      result = result.filter((p) => p.categoryId === selectedCategoryId);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((p) => {
        if (p.name.toLowerCase().includes(q) || (p.barcode && p.barcode.toLowerCase().includes(q))) {
          return true;
        }
        if (Array.isArray(p.presentations) && p.presentations.some((pres) =>
          pres.isActive !== false &&
          (pres.name.toLowerCase().includes(q) || (pres.barcode && pres.barcode.toLowerCase().includes(q)))
        )) {
          return true;
        }
        if (Array.isArray(p.variants) && p.variants.some((v) =>
          v.isActive !== false &&
          (v.name.toLowerCase().includes(q) || (v.barcode && v.barcode.toLowerCase().includes(q)))
        )) {
          return true;
        }
        return false;
      });
    }
    return result;
  }, [products, selectedCategoryId, searchQuery]);

  const cartQuantities = useMemo(() => {
    const map: Record<string, number> = {};
    cartItems.forEach((item) => {
      map[item.id] = (map[item.id] || 0) + item.quantity;
      if (item.id !== item.productId) {
        map[item.productId] = (map[item.productId] || 0) + item.quantity;
      }
    });
    // Para productos padre con variantes, sumar el conteo de los hijos en carrito
    products.forEach((p) => {
      if (p.isVariantParent && Array.isArray(p.variants)) {
        const sumVar = p.variants.reduce((s, v) => s + (map[v.id] || 0), 0);
        if (sumVar > 0) {
          map[p.id] = sumVar;
        }
      }
    });
    return map;
  }, [cartItems, products]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    products.forEach((p) => {
      if (p.categoryId) {
        map[p.categoryId] = (map[p.categoryId] || 0) + 1;
      }
    });
    return map;
  }, [products]);

  const selectorCategories = useMemo<CategorySelectorItem[]>(() => {
    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      count: isLoadingProducts && c._count?.products !== undefined
        ? c._count.products
        : (categoryCounts[c.id] ?? c._count?.products ?? 0),
    }));
  }, [categories, categoryCounts, isLoadingProducts]);

  React.useEffect(() => {
    if (
      selectedCategoryId !== 'ALL' &&
      categories.length > 0 &&
      !categories.some((c) => c.id === selectedCategoryId)
    ) {
      setSelectedCategoryId('ALL');
    }
  }, [categories, selectedCategoryId]);

  const subtotal = getSubtotal();
  const discountAmount = getDiscountAmount();
  const effectiveDeliveryFee = effectiveChannel === 'DOMICILIO' ? getEffectiveDeliveryFee() : 0;
  const total = effectiveChannel === 'DOMICILIO' ? getTotal() : getCalculationSummary().total;
  const totalItemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  // 1. Estados de carga inicial (esperar también la consulta real de caja del usuario)
  if (isLoadingAccess || isLoadingPolicies || (webBillingEnabled && canCobrar && isLoadingShift)) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[350px]">
        <CircleNotch size={28} className="animate-spin text-nx-ink mb-3" />
        <p className="text-xs text-nx-ink-2 font-medium">Cargando punto de venta...</p>
      </div>
    );
  }

  // 2. Cobro web no habilitado
  if (!webBillingEnabled) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 sm:px-6">
        <div className="bg-nx-surface rounded-3xl border border-nx-border p-6 sm:p-8 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-300 mx-auto">
            <CreditCard size={30} weight="duotone" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200/60 dark:border-amber-800/60 uppercase tracking-wide mb-2">
              Módulo adicional
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-nx-ink tracking-tight">
              Cobro web no habilitado
            </h2>
            <p className="text-xs sm:text-sm text-nx-ink-2 mt-2 leading-relaxed">
              El cobro web no está habilitado para este negocio. Pedile al administrador que lo active desde el panel de Superadmin.
            </p>
          </div>
          <div className="pt-2 space-y-2">
            {!isCajero ? (
              <NavLink
                to="/pos/dashboard"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold rounded-xl transition-colors min-h-[44px] cursor-pointer"
              >
                <ArrowLeft size={16} />
                <span>Volver al resumen POS</span>
              </NavLink>
            ) : (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold rounded-xl transition-colors min-h-[44px] cursor-pointer"
              >
                <SignOut size={16} />
                <span>Cerrar sesión</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. Rol no autorizado
  if (!canCobrar) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4 sm:px-6">
        <div className="bg-nx-surface rounded-3xl border border-nx-border p-6 sm:p-8 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200/60 dark:border-red-800/60 flex items-center justify-center text-red-600 dark:text-red-300 mx-auto">
            <WarningCircle size={30} weight="duotone" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border border-red-200/60 dark:border-red-800/60 uppercase tracking-wide mb-2">
              Permiso insuficiente
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-nx-ink tracking-tight">
              Rol no autorizado para cobrar
            </h2>
            <p className="text-xs sm:text-sm text-nx-ink-2 mt-2 leading-relaxed">
              Tu usuario ({user?.role || 'sin rol'}) no tiene permisos para cobrar en el punto de venta.
            </p>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold rounded-xl transition-colors min-h-[44px] cursor-pointer"
            >
              <SignOut size={16} />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Venta completada exitosamente
  if (completedSale) {
    return (
      <div className="h-full overflow-y-auto">
        <SaleSuccessView
          sale={completedSale}
          businessInfo={businessInfo}
          cashierName={cashierName || user?.name || 'Cajero'}
          onNewSale={() => {
            setCompletedSale(null);
            clearCart();
          }}
        />
      </div>
    );
  }

  // 7. Política obligatoria y caja cerrada: Bloquear pantalla con apertura obligatoria
  if (requireOpenShiftToSell && !isShiftOpen && !isCloseShiftModalOpen) {
    const branchDiffers =
      Boolean(activeBranch?.name) &&
      activeBranch?.name.trim().toLowerCase() !== (businessInfo?.name || '').trim().toLowerCase();

    return (
      <div className="h-full overflow-y-auto flex flex-col bg-nx-bg select-none">
        {/* Barra superior compacta */}
        <header className="bg-nx-surface border-b border-nx-border-strong px-3 sm:px-6 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2 shrink-0 shadow-2xs sticky top-0 z-30">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {!isCajero && (
              <NavLink
                to="/pos/dashboard"
                className="p-2 text-nx-ink-2 hover:text-nx-ink rounded-xl hover:bg-nx-surface-2 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 cursor-pointer"
                title="Volver al resumen"
                aria-label="Volver al resumen"
              >
                <ArrowLeft size={18} weight="bold" />
              </NavLink>
            )}
            <div className="hidden sm:flex w-8 h-8 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink items-center justify-center font-bold text-xs shrink-0">
              POS
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm text-nx-ink truncate leading-tight">
                {businessInfo?.name || 'NEXOL POS'}
              </div>
              {branchDiffers && (
                <div className="hidden sm:block text-xs text-nx-ink-2 truncate leading-tight">
                  {activeBranch?.name}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Sin turno</span>
            </span>

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 text-nx-ink-2 hover:text-nx-ink rounded-xl hover:bg-nx-surface-2 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <SignOut size={18} />
            </button>
          </div>
        </header>

        {/* Bloque central amigable de turno requerido */}
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-nx-surface rounded-3xl border border-nx-border p-6 sm:p-8 text-center space-y-5 shadow-sm">
            {closedElsewhereNotice && (
              <div
                role="alert"
                data-testid="shift-closed-elsewhere-alert"
                className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-left space-y-1 text-xs text-amber-950 dark:text-amber-200"
              >
                <div className="flex items-start gap-2">
                  <WarningCircle size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                  <span className="font-semibold leading-relaxed">{closedElsewhereNotice}</span>
                </div>
                {cartItems.length > 0 && (
                  <p className="text-xs text-amber-800 dark:text-amber-300 pl-6">
                    Conservamos tu carrito ({totalItemCount}{' '}
                    {totalItemCount === 1 ? 'producto' : 'productos'}).
                  </p>
                )}
              </div>
            )}

            <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
              <CashRegister size={36} weight="duotone" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-black text-nx-ink tracking-tight">
                Abrí tu turno para empezar a vender
              </h2>
              <p className="text-xs text-nx-ink-2 leading-relaxed max-w-sm mx-auto">
                La política del negocio exige abrir un turno de caja antes de registrar ventas.
              </p>
            </div>
            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                data-testid="open-shift-cta-btn"
                onClick={() => setIsOpenShiftModalOpen(true)}
                className="w-full py-3.5 px-6 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md transition-all flex items-center justify-center gap-2 min-h-[44px] cursor-pointer"
              >
                <CashRegister size={18} />
                <span>Abrir turno de caja</span>
              </button>

              {!isCajero ? (
                <NavLink
                  to="/pos/dashboard"
                  className="w-full block py-2.5 text-xs font-semibold text-nx-ink-2 hover:text-nx-ink transition-colors min-h-[44px] flex items-center justify-center"
                >
                  Volver al panel administrativo
                </NavLink>
              ) : (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full py-2.5 text-xs font-semibold text-nx-ink-2 hover:text-nx-ink transition-colors min-h-[44px] flex items-center justify-center cursor-pointer"
                >
                  Cerrar sesión
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Modal de Apertura de Caja */}
        <OpenShiftModal
          isOpen={isOpenShiftModalOpen}
          onClose={() => setIsOpenShiftModalOpen(false)}
          onSuccess={handleOpenShiftSuccess}
          onAlreadyOpen={() => {
            void refetchShift();
          }}
          onOpenShift={handleOpenShiftWithIdempotency}
          isOpening={isOpeningShift}
        />
      </div>
    );
  }

  // 8. Flujo de cobro final
  const handleFinalSubmitSale = async (paymentData: FinalPaymentSubmission) => {
    if (isSubmittingSale) return;

    // 405b: Consultar siempre al servidor antes de cobrar (sin depender de caché local)
    if (requireOpenShiftToSell) {
      const fresh = await refetchShift();
      if (!fresh.data?.isOpen) {
        const closedMsg = lastKnownOpenShiftIdRef.current
          ? 'Tu caja se cerró desde otro lugar. Abrí una nueva para seguir vendiendo.'
          : 'La caja está cerrada. Debés abrir un turno para registrar ventas.';
        setClosedElsewhereNotice(
          'Tu caja se cerró desde otro lugar. Abrí una nueva para seguir vendiendo.',
        );
        setSaleErrorMessage(closedMsg);
        setIsPaymentModalOpen(false);
        return;
      }
    }

    if (cartItems.length === 0) {
      setSaleErrorMessage('El carrito está vacío. Agrega productos para cobrar.');
      return;
    }

    if (sourceQuote && !navigator.onLine) {
      setSaleErrorMessage('Esta proforma solo se puede convertir en venta con conexión a internet');
      return;
    }

    setIsSubmittingSale(true);
    setSaleErrorMessage(null);

    const isUsingPromos =
      usePromotionsInSale &&
      !previewFallbackNotice &&
      Boolean(usePosCartStore.getState().previewResult);

    const currentCalc = getCalculationSummary();

    const itemsPayload = currentCalc.lines.map((line, idx) => {
      const cartItem = cartItems[idx];
      const isCustom =
        Boolean(cartItem?.isCustomLine) ||
        String(line.productId || '').startsWith('quote-custom-');
      return {
        productId: isCustom ? undefined : line.productId || undefined,
        presentationId: cartItem?.presentationId || undefined,
        productName: line.productName,
        barcode: line.barcode || undefined,
        unitPrice: line.unitPrice,
        quantity: Number(Number(line.quantity).toFixed(3)),
        discount: line.discount || 0,
        priceTier: line.priceTier,
        subtotal: line.subtotal,
        promoDiscount: isUsingPromos ? cartItem?.promoDiscount || undefined : undefined,
        promotionName: isUsingPromos ? cartItem?.promotionName || undefined : undefined,
        listPrice: line.listPrice != null ? line.listPrice : undefined,
        listPriceDiscount: line.listPriceDiscount,
        manualDiscountShare: line.manualDiscountShare,
        taxable: line.taxable,
        taxRate: line.taxRate,
        taxAmount: line.taxAmount,
      };
    });

    const idempotencyKey =
      paymentData.clientGeneratedId ||
      (typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sale-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`);

    const saleDeliveryFee =
      effectiveChannel === 'DOMICILIO'
        ? Math.max(0, Math.round(Number(paymentData.deliveryFee ?? effectiveDeliveryFee ?? 0) * 100) / 100)
        : 0;
    const finalSubtotal = Math.round((currentCalc.subtotal + saleDeliveryFee) * 100) / 100;
    const finalSubtotalBeforeTax = Math.round((currentCalc.subtotalBeforeTax + saleDeliveryFee) * 100) / 100;
    const finalTotal = Math.round((currentCalc.total + saleDeliveryFee) * 100) / 100;

    const salePayload: any = {
      channel: effectiveChannel,
      applyPromotions: isUsingPromos,
      deliveryFee: effectiveChannel === 'DOMICILIO' ? saleDeliveryFee : undefined,
      deliveryAddress:
        effectiveChannel === 'DOMICILIO'
          ? paymentData.deliveryAddress?.trim() || undefined
          : undefined,
      deliveryPhone:
        effectiveChannel === 'DOMICILIO'
          ? paymentData.deliveryPhone?.trim() || paymentData.customerPhone || undefined
          : undefined,
      deliveryReference:
        effectiveChannel === 'DOMICILIO'
          ? paymentData.deliveryReference !== undefined
            ? paymentData.deliveryReference.trim()
            : undefined
          : undefined,
      deliveryDriverId:
        effectiveChannel === 'DOMICILIO'
          ? paymentData.deliveryDriverId || undefined
          : undefined,
      quoteId: sourceQuote?.quoteId || undefined,
      vehicleInfo: sourceQuote?.vehicleInfo || undefined,
      items: itemsPayload,
      subtotal: finalSubtotal,
      discountAmount: currentCalc.discountAmount > 0 ? currentCalc.discountAmount : undefined,
      discount: currentCalc.discountAmount > 0 ? currentCalc.discountAmount : undefined,
      promoDiscountTotal: isUsingPromos && (currentCalc.promoDiscountTotal ?? 0) > 0 ? currentCalc.promoDiscountTotal : undefined,
      subtotalBeforeTax: finalSubtotalBeforeTax,
      total: finalTotal,
      clientTotal: finalTotal,
      taxModel: currentCalc.taxModel,
      taxAmount: currentCalc.taxAmount,
      taxEnabled: currentCalc.taxAmount > 0,
      taxRate: 15,
      listPriceTotal: currentCalc.listPriceTotal,
      listDiscountTotal: currentCalc.listDiscountTotal,
      clientListPriceTotal: currentCalc.listPriceTotal,
      clientListDiscountTotal: currentCalc.listDiscountTotal,
      clientTaxRate: 15,
      clientTaxEnabled: currentCalc.taxAmount > 0,
      clientTaxIncluded: false,
      clientTaxAmount: currentCalc.taxAmount,
      paymentMethod: paymentData.method,
      amountPaid: paymentData.amountPaid,
      amountTendered: paymentData.amountTendered,
      change: paymentData.change,
      reference: paymentData.reference,
      customerName: paymentData.customerName,
      customerPhone: paymentData.customerPhone,
      customerId: paymentData.customerId,
      customerRuc: paymentData.customerRuc,
      notes: paymentData.notes,
      creditDueDate: paymentData.creditDueDate,
      creditPlan: paymentData.creditPlan,
      approvalToken: paymentData.approvalToken,
      discountApprovalToken: paymentData.discountApprovalToken,
      payments: paymentData.payments,
      tip: paymentData.tip,
      sellerId: paymentData.sellerId,
      sellerName: paymentData.sellerName,
      clientGeneratedId: idempotencyKey,
    };

    try {
      const response = await createPosSale(salePayload, {
        ...(deviceHeaders || {}),
        'Idempotency-Key': idempotencyKey,
      });

      setIsPaymentModalOpen(false);
      setIsCartDrawerOpen(false);
      setCompletedSale(response);
      clearCart();

      queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'quotes'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'quote'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'sales'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'cash-register', 'status'] });
      queryClient.invalidateQueries({ queryKey: ['backoffice'] });
    } catch (err: any) {
      const handled = handleDeviceApiError(err);
      if (handled) {
        setIsPaymentModalOpen(false);
        return;
      }

      const isNetError =
        !err.response ||
        err.code === 'ERR_NETWORK' ||
        err.code === 'ECONNABORTED' ||
        err.message?.includes('timeout') ||
        err.message?.includes('Network Error');

      if (isNetError) {
        setSaleErrorMessage(
          sourceQuote
            ? 'Esta proforma solo se puede convertir en venta con conexión a internet'
            : 'No hay conexión. La venta no se registró. Revisá tu internet y volvé a intentar.',
        );
        return;
      }

      const rawData = err?.response?.data;
      const rawMessage = rawData?.message;
      const errCode =
        rawData?.code ??
        (typeof rawMessage === 'object' && rawMessage !== null ? rawMessage.code : undefined);
      const errMsg =
        typeof rawMessage === 'string'
          ? rawMessage
          : typeof rawMessage?.message === 'string'
            ? rawMessage.message
            : Array.isArray(rawMessage)
              ? rawMessage.join(', ')
              : undefined;

      if (errCode === 'QUOTE_ALREADY_CONVERTED') {
        setSaleErrorMessage('Esta proforma ya fue convertida en una venta.');
      } else if (errCode === 'QUOTE_EXPIRED') {
        setSaleErrorMessage('La proforma está vencida o no aplica precio protegido.');
      } else if (errCode === 'QUOTE_CANCELLED') {
        setSaleErrorMessage('Esta proforma fue cancelada y no se puede convertir en venta.');
      } else if (errCode === 'QUOTE_NOT_SENT') {
        setSaleErrorMessage('Esta proforma sigue en borrador; emitila antes de convertirla.');
      } else if (errCode === 'QUOTE_NOT_FOUND') {
        setSaleErrorMessage('No se encontró la proforma asociada a este cobro.');
      } else if (errCode === 'DISCOUNT_LIMIT_EXCEEDED') {
        setDiscountApprovalMessage(
          errMsg ||
            `El descuento aplicado supera el máximo permitido para cajero (${cashierMaxDiscountPercent}%). Ingresá las credenciales del encargado para autorizar.`,
        );
        setPendingDiscountApprovalSubmission({
          ...paymentData,
          clientGeneratedId: idempotencyKey,
        });
      } else if (
        errCode === 'DISCOUNTS_DISABLED' ||
        errCode === 'DISCOUNT_NOT_ALLOWED_ON_ITEM' ||
        errCode === 'DISCOUNT_NOT_ALLOWED'
      ) {
        setSaleErrorMessage(errMsg || 'El descuento aplicado no está permitido.');
      } else if (errCode === 'PRICE_MISMATCH') {
        setSaleErrorMessage(
          errMsg || 'El catálogo de precios cambió. Recargá los productos para actualizar los precios.',
        );
      } else if (errCode === 'VARIANT_PARENT_NOT_SELLABLE') {
        setSaleErrorMessage(errMsg || 'Elegí la talla o el color antes de agregarlo.');
      } else if (errCode === 'QUANTITY_MUST_BE_INTEGER') {
        setSaleErrorMessage(errMsg || 'La unidad de este producto no admite decimales. Ingresá una cantidad entera.');
      } else if (errCode === 'TIP_DISABLED') {
        setSaleErrorMessage(errMsg || 'Las propinas están desactivadas para este negocio.');
      } else if (errCode === 'TIP_NOT_ALLOWED_FOR_CHANNEL') {
        setSaleErrorMessage(errMsg || 'Las propinas solo están permitidas para ventas en mostrador.');
      } else if (err?.response?.status === 400) {
        setSaleErrorMessage(
          errMsg || 'Los datos de la venta o propina no son válidos. Revisá e intentá de nuevo.',
        );
      } else if (err?.response?.status === 422 || errCode === 'INSUFFICIENT_STOCK') {
        setSaleErrorMessage(
          errMsg || 'Uno o más productos no cuentan con stock suficiente para completar la venta.',
        );
      } else if (err?.response?.status === 409 || errCode === 'NO_OPEN_SHIFT') {
        const closedMsg =
          'Tu caja se cerró desde otro lugar. Abrí una nueva para seguir vendiendo.';
        setClosedElsewhereNotice(closedMsg);
        setSaleErrorMessage(closedMsg);
        setIsPaymentModalOpen(false);
        void refetchShift();
      } else {
        setSaleErrorMessage(errMsg || 'No se pudo completar la venta. Revisá los datos ingresados.');
      }
    } finally {
      setIsSubmittingSale(false);
    }
  };

  const showBranchSubtitle =
    Boolean(activeBranch?.name) &&
    activeBranch?.name.trim().toLowerCase() !== (businessInfo?.name || '').trim().toLowerCase();

  return (
    <div className="h-full bg-nx-bg flex flex-col select-none overflow-hidden">
      {/* 1. BARRA SUPERIOR COMPACTA Y FIJA */}
      <header className="bg-nx-surface border-b border-nx-border-strong px-3 sm:px-6 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2 shrink-0 shadow-2xs z-30">
        {/* Identidad del Negocio */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          {canReturnToDashboard && (
            <NavLink
              to="/pos/dashboard"
              className="p-2 -ml-1 text-nx-ink-2 hover:text-nx-ink rounded-xl hover:bg-nx-surface-2 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 cursor-pointer"
              title="Volver al resumen"
              aria-label="Volver al resumen"
            >
              <ArrowLeft size={18} weight="bold" />
            </NavLink>
          )}

          <div className="hidden sm:flex w-8 h-8 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink items-center justify-center font-bold text-xs shrink-0">
            POS
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm text-nx-ink truncate leading-tight">
              {businessInfo?.name || 'NEXOL POS'}
            </div>
            {showBranchSubtitle && (
              <div className="hidden sm:block text-xs text-nx-ink-2 truncate leading-tight">
                {activeBranch?.name}
              </div>
            )}
          </div>
        </div>

        {/* Estado único de la Caja y Menú de Acciones */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isShiftOpen ? (
            <span
              data-testid="pos-shift-badge"
              title={openedAt ? `Caja web · Abierta el ${formatShiftOpenedDateTime(openedAt)}` : 'Caja web'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 whitespace-nowrap"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Caja web</span>
            </span>
          ) : requireOpenShiftToSell === false ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-nx-ink-3" />
              <span>Sin caja</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Sin turno</span>
            </span>
          )}

          {/* Menú de Acciones Desplegable */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsMenuOpen((prev) => !prev)}
              className="p-2 text-nx-ink-2 hover:text-nx-ink bg-nx-surface-2 hover:bg-nx-border rounded-xl transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              title="Menú de caja y acciones"
              aria-label="Menú de acciones"
              aria-expanded={isMenuOpen}
            >
              <DotsThreeVertical size={20} weight="bold" />
            </button>

            {isMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-60 max-w-[calc(100vw-24px)] bg-nx-surface rounded-2xl shadow-xl border border-nx-border-strong py-2 z-50 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-4 py-2.5 border-b border-nx-border">
                    <p className="text-xs font-bold text-nx-ink truncate">
                      {user?.name || 'Usuario'}
                    </p>
                    <p className="text-xs text-nx-ink-2 truncate">
                      {user?.role === 'CAJERO'
                        ? 'Cajero'
                        : user?.role === 'ENCARGADO'
                        ? 'Encargado'
                        : user?.role || 'Personal'}
                    </p>
                  </div>

                  <div className="py-1">
                    {/* Abrir o Cerrar caja (Regla #2: con pos:EDIT siempre se puede abrir y cerrar el turno propio) */}
                    {canOpenCloseOwnShift &&
                      (!isShiftOpen ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMenuOpen(false);
                            setIsOpenShiftModalOpen(true);
                          }}
                          className="w-full px-4 py-3 text-left text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 flex items-center gap-2.5 min-h-[48px] cursor-pointer"
                        >
                          <CashRegister size={18} className="shrink-0" />
                          <span>Abrir turno de caja</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMenuOpen(false);
                            openCurrentShiftCloseModal();
                          }}
                          className="w-full px-4 py-3 text-left text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50/40 dark:bg-amber-950/40 hover:bg-amber-50 dark:hover:bg-amber-950/60 flex items-center gap-2.5 min-h-[48px] cursor-pointer"
                        >
                          <CashRegister size={18} className="shrink-0 text-amber-700 dark:text-amber-300" />
                          <span>Cerrar turno de caja</span>
                        </button>
                      ))}

                    {/* Movimientos de caja */}
                    {canEditCashMovements && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          setIsCashMovementsModalOpen(true);
                        }}
                        className="w-full px-4 py-3 text-left text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 flex items-center gap-2.5 min-h-[48px] cursor-pointer"
                      >
                        <ArrowsDownUp size={18} className="shrink-0" />
                        <span>Movimientos de caja</span>
                      </button>
                    )}

                    {/* Ventas de hoy */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setIsRecentSalesModalOpen(true);
                      }}
                      className="w-full px-4 py-3 text-left text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 flex items-center gap-2.5 min-h-[48px] cursor-pointer"
                    >
                      <ClockCounterClockwise size={18} className="shrink-0" />
                      <span>Ventas de hoy</span>
                    </button>

                    {/* Proformas */}
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        navigate('/pos/quotes');
                      }}
                      className="w-full px-4 py-3 text-left text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 flex items-center gap-2.5 min-h-[48px] cursor-pointer"
                    >
                      <FileText size={18} className="shrink-0" />
                      <span>Proformas</span>
                    </button>

                    {/* Volver al Resumen (supervisores con acceso a reportes) */}
                    {canReturnToDashboard && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          navigate('/pos/dashboard');
                        }}
                        className="w-full px-4 py-3 text-left text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 flex items-center gap-2.5 min-h-[48px] cursor-pointer"
                      >
                        <ArrowLeft size={18} className="shrink-0" />
                        <span>Ir al resumen</span>
                      </button>
                    )}

                    {/* Alternar Pantalla Completa (solo en escritorio para supervisor) */}
                    {isSupervisor && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMenuOpen(false);
                          toggleFullscreen();
                        }}
                        className="hidden lg:flex w-full px-4 py-3 text-left text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 items-center gap-2.5 min-h-[48px] cursor-pointer"
                      >
                        {isFullscreen ? (
                          <>
                            <ArrowsIn size={18} className="shrink-0" />
                            <span>Salir de pantalla completa</span>
                          </>
                        ) : (
                          <>
                            <ArrowsOut size={18} className="shrink-0" />
                            <span>Pantalla completa</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="border-t border-nx-border-strong mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        handleLogout();
                      }}
                      className="w-full px-4 py-3 text-left text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 flex items-center gap-2.5 min-h-[48px] cursor-pointer"
                    >
                      <SignOut size={18} className="shrink-0" />
                      <span>Salir</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* 405b: Barra discreta de Caja web con fecha/hora de apertura + avisos de turno */}
      {isShiftOpen && openedAt && (() => {
        const openedDateTime = formatShiftOpenedDateTime(openedAt);
        const isStale = isShiftStaleOver18Hours(openedAt);
        return (
          <div className="shrink-0">
            <div
              data-testid="pos-web-shift-strip"
              className={`border-b px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                isStale
                  ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-200'
                  : 'bg-nx-surface-2/70 border-nx-border text-nx-ink-2'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                <span className="font-semibold text-nx-ink">Caja web</span>
                <span>·</span>
                <span data-testid="pos-shift-opened-label">Abierta el {openedDateTime}</span>
                {hasOwnOpenDesktopRegister && (
                  <span className="text-nx-ink-2">· Tu caja de computadora sigue aparte</span>
                )}
              </div>
              {isStale && (
                <div
                  data-testid="pos-shift-stale-warning"
                  className="flex flex-wrap items-center gap-2"
                >
                  <span className="font-medium text-amber-900 dark:text-amber-200">
                    Lleva más de 18 horas abierta. Conviene cerrarla.
                  </span>
                  {canOpenCloseOwnShift && (
                    <button
                      type="button"
                      data-testid="pos-stale-close-btn"
                      onClick={openCurrentShiftCloseModal}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Cerrar caja
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 405b: Aviso si al abrir ya tenía una caja web abierta */}
      {alreadyOpenNotice && (
        <div
          role="status"
          data-testid="shift-already-open-banner"
          className="bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-800/60 px-3 sm:px-5 py-2 flex items-center justify-between gap-2 text-xs text-blue-900 dark:text-blue-200 shrink-0"
        >
          <span className="font-medium break-words">{alreadyOpenNotice}</span>
          <button
            type="button"
            onClick={() => setAlreadyOpenNotice(null)}
            className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-950/60 transition-colors shrink-0 cursor-pointer"
          >
            Entendido
          </button>
        </div>
      )}

      {/* 405b: Aviso si la caja se cerró desde otro navegador (cuando la política permite permanecer en pantalla) */}
      {!isShiftOpen && closedElsewhereNotice && (
        <div
          role="alert"
          data-testid="shift-closed-elsewhere-banner"
          className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-300 dark:border-amber-800/60 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <WarningCircle size={16} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
            <span className="font-semibold break-words">{closedElsewhereNotice}</span>
          </div>
          {canOpenCloseOwnShift && (
            <button
              type="button"
              onClick={() => setIsOpenShiftModalOpen(true)}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Abrir caja
            </button>
          )}
        </div>
      )}

      {/* 405b: Otras cajas web abiertas del mismo usuario */}
      {otherOpenWebRegisters.length > 0 && (
        <div
          role="status"
          data-testid="other-open-web-registers-banner"
          className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 px-3 sm:px-5 py-2 space-y-1.5 text-xs text-amber-950 dark:text-amber-200 shrink-0"
        >
          {otherOpenWebRegisters.map((reg) => (
            <div
              key={reg.id}
              data-testid={`other-open-web-register-${reg.id}`}
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <WarningCircle size={16} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
                <span className="font-medium break-words">
                  Tenés otra caja sin cerrar del {formatShiftOpenedShortDate(reg.openedAt)}
                </span>
              </div>
              {canOpenCloseOwnShift && (
                <button
                  type="button"
                  data-testid={`close-other-web-register-${reg.id}`}
                  onClick={() => void handleOpenOtherRegisterClose(reg)}
                  className="min-h-[34px] px-3 py-1 rounded-lg border border-amber-400 dark:border-amber-700 bg-nx-surface hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-950 dark:text-amber-100 text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Cerrar caja
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 2. BUSCADOR Y CATEGORÍAS FIJOS (Nunca se cortan ni saltan al hacer scroll) */}
      <div className="bg-nx-bg border-b border-nx-border px-3 sm:px-5 pt-2.5 pb-2 shrink-0 z-20">
        <div className="max-w-5xl w-full mx-auto space-y-2.5">
          {/* Selector de canal (Mostrador / A domicilio) */}
          {deliveryChannelEnabled && !lockChannel && (
            <div className="flex items-center justify-between gap-2 bg-nx-surface border border-nx-border rounded-2xl px-3 py-1.5 shadow-2xs">
              <span className="text-xs font-bold text-nx-ink-2">Canal de venta</span>
              <div className="inline-flex rounded-xl bg-nx-surface-2 p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setChannel('MOSTRADOR')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all min-h-[36px] flex items-center gap-1.5 cursor-pointer ${
                    effectiveChannel === 'MOSTRADOR'
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  <Storefront size={15} weight={effectiveChannel === 'MOSTRADOR' ? 'fill' : 'regular'} />
                  <span>Mostrador</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('DOMICILIO', defaultDeliveryFee)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all min-h-[36px] flex items-center gap-1.5 cursor-pointer ${
                    effectiveChannel === 'DOMICILIO'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  <Motorcycle size={15} weight={effectiveChannel === 'DOMICILIO' ? 'fill' : 'regular'} />
                  <span>A domicilio</span>
                </button>
              </div>
            </div>
          )}

          {/* Buscador de productos + escaneo con cámara */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3 pointer-events-none">
                <MagnifyingGlass size={18} />
              </span>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Buscar producto o código de barras..."
                className="w-full pl-10 pr-11 py-2.5 bg-nx-surface border border-nx-border-strong rounded-2xl text-xs sm:text-sm text-nx-ink focus:outline-hidden focus:border-nx-ink transition-colors shadow-2xs min-h-[44px]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1 top-1/2 -translate-y-1/2 text-nx-ink-2 hover:text-nx-ink rounded-xl flex items-center justify-center min-h-[44px] min-w-[44px] cursor-pointer"
                >
                  <X size={18} />
                </button>
              )}
            </div>
            <BarcodeScanButton
              mode="single"
              title="Escanear producto"
              testId="pos-cobrar-scan-btn"
              onDetected={handlePosCameraDetected}
              onManualEntry={() => searchInputRef.current?.focus()}
              className="min-h-[44px] px-3.5 rounded-2xl bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong text-xs sm:text-sm font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-2xs transition-colors"
            />
          </div>

          {/* Categorías: chips horizontales hasta 6 categorías, botón con buscador arriba de 6 */}
          <CategorySelector
            categories={selectorCategories}
            selectedCategoryId={selectedCategoryId}
            onSelectCategory={setSelectedCategoryId}
            totalProductsCount={products.length}
            allValue="ALL"
            compactVariant="chips"
            recentStorageKey={recentCategoriesKey}
          />

          {sourceQuote && (
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-extrabold text-indigo-950 dark:text-indigo-200">
                    <FileText size={15} className="text-indigo-700 dark:text-indigo-300 shrink-0" weight="bold" />
                    Desde proforma {sourceQuote.quoteNumber}
                  </span>
                  {sourceQuote.vehicleInfo && (
                    <span className="text-indigo-900 dark:text-indigo-200 font-medium">
                      · {sourceQuote.vehicleInfo}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {sourceQuote.hasPriceChanges && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-semibold">
                      {sourceQuote.priceProtectionApplied
                        ? 'Precio cotizado protegido'
                        : 'Precios actualizados al catálogo'}
                    </span>
                  )}
                  {sourceQuote.hasInsufficientStock && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 font-semibold">
                      Stock insuficiente en {sourceQuote.insufficientStockNotes.join(', ')}
                    </span>
                  )}
                  {sourceQuote.batchItemNotes.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-nx-border-strong text-nx-ink font-semibold">
                      Lotes FEFO: {sourceQuote.batchItemNotes.join(', ')}
                    </span>
                  )}
                  {sourceQuote.missingProductNotes.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 font-semibold">
                      Omitidos por no disponibles: {sourceQuote.missingProductNotes.join(', ')}
                    </span>
                  )}
                </div>
                {isQuoteOfflineBlocked && (
                  <div className="flex items-center gap-1.5 text-amber-950 dark:text-amber-200 font-bold pt-0.5">
                    <WifiSlash size={15} className="text-amber-700 dark:text-amber-300 shrink-0" weight="bold" />
                    <span>Esta proforma solo se puede convertir en venta con conexión a internet</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={discardSourceQuote}
                className="self-start sm:self-center px-3 py-1.5 rounded-xl border border-indigo-300 dark:border-indigo-800/60 bg-nx-surface hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 font-bold shrink-0 cursor-pointer"
              >
                Descartar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 3. CATÁLOGO CON SCROLL INDEPENDIENTE */}
      <section aria-label="Catálogo de productos" className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div className="max-w-5xl w-full mx-auto p-3 sm:p-5 pb-6">
          {isLoadingProducts ? (
            <div
              className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3"
              aria-label="Cargando productos"
            >
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-nx-surface rounded-2xl border border-nx-border p-3 space-y-3 animate-pulse h-36 flex flex-col justify-between"
                >
                  <div className="flex items-center gap-1.5">
                    <div className="h-5 w-16 bg-nx-border-strong rounded-md" />
                    <div className="h-5 w-14 bg-nx-surface-2 rounded-md" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-full bg-nx-border-strong rounded" />
                    <div className="h-3.5 w-3/4 bg-nx-surface-2 rounded" />
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-nx-border">
                    <div className="h-4 w-20 bg-nx-border-strong rounded" />
                    <div className="w-11 h-11 bg-nx-border-strong rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-nx-surface rounded-2xl border border-nx-border p-6 sm:p-8 text-center space-y-3">
              <Tag size={32} className="mx-auto text-nx-ink-3" />
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-nx-ink">
                  {searchQuery.trim() && selectedCategoryId !== 'ALL'
                    ? 'No encontramos productos con esos filtros'
                    : searchQuery.trim()
                      ? 'No encontramos productos con ese nombre'
                      : 'No hay productos en esta categoría'}
                </h4>
                <p className="text-xs text-nx-ink-2">
                  {searchQuery.trim() && selectedCategoryId !== 'ALL'
                    ? `Sin coincidencias para "${searchQuery.trim()}" en la categoría seleccionada`
                    : searchQuery.trim()
                      ? `Sin coincidencias para "${searchQuery.trim()}"`
                      : 'Probá eligiendo otra categoría del catálogo'}
                </p>
              </div>
              {searchQuery.trim() && selectedCategoryId !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategoryId('ALL');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-bold rounded-xl min-h-[44px] cursor-pointer transition-colors"
                >
                  <X size={14} weight="bold" />
                  <span>Limpiar filtros</span>
                </button>
              ) : searchQuery.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-bold rounded-xl min-h-[44px] cursor-pointer transition-colors"
                >
                  <X size={14} weight="bold" />
                  <span>Limpiar búsqueda</span>
                </button>
              ) : selectedCategoryId !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('ALL')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-bold rounded-xl min-h-[44px] cursor-pointer transition-colors"
                >
                  <span>Limpiar filtros</span>
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  quantityInCart={cartQuantities[product.id] || 0}
                  useListPrice={Boolean((businessData as any)?.useListPrice ?? (user as any)?.business?.useListPrice)}
                  onAdd={() => {
                    if (product.isVariantParent) {
                      setVariantModalProduct(product);
                    } else if (
                      Array.isArray(product.presentations) &&
                      product.presentations.filter((pr) => pr.isActive !== false).length > 0
                    ) {
                      setPresentationModalProduct(product);
                    } else {
                      tryAddItemWithStockCheck(product, null, 1);
                    }
                  }}
                  onDecrement={() => removeItem(product.id)}
                  onOpenVariantSelector={(p) => setVariantModalProduct(p)}
                  onOpenPresentationSelector={(p) => setPresentationModalProduct(p)}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. BARRA INFERIOR FIJA DEL CARRITO */}
      <div className="shrink-0 bg-nx-surface/95 backdrop-blur-md border-t border-nx-border-strong px-3 sm:px-6 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] z-20 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 min-h-[48px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <div className="w-11 h-11 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center">
                <ShoppingCart size={20} weight="bold" />
              </div>
              {totalItemCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 min-w-[20px] text-center text-xs font-black bg-emerald-600 text-white rounded-full tabular-nums shadow-2xs">
                  {totalItemCount}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-xs text-nx-ink-2 font-medium leading-tight">Total a cobrar</p>
                {effectiveChannel === 'DOMICILIO' && (
                  <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60 text-xs font-bold leading-none">
                    Envío: {formatCurrency(effectiveDeliveryFee)}
                  </span>
                )}
              </div>
              <p className="text-base sm:text-lg font-black text-nx-ink leading-tight tabular-nums truncate">
                {formatCurrency(total)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsCartDrawerOpen(true)}
            disabled={cartItems.length === 0}
            className="px-4 sm:px-6 py-2.5 bg-nx-btn-primary-bg hover:opacity-90 disabled:bg-nx-surface-2 disabled:text-nx-ink-3 disabled:cursor-not-allowed text-nx-btn-primary-ink text-xs sm:text-sm font-bold rounded-xl transition-all shadow-sm flex items-center gap-1.5 min-h-[44px] shrink-0 whitespace-nowrap cursor-pointer tabular-nums"
          >
            <span>Ver carrito</span>
            <span>({totalItemCount})</span>
          </button>
        </div>
      </div>

      {/* 4. MODALES DEL FLUJO */}
      {/* Drawer del Carrito */}
      <CartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        products={products}
        isOnline={isOnline}
        deliveryChannelEnabled={deliveryChannelEnabled}
        defaultDeliveryFee={defaultDeliveryFee}
        lockChannel={lockChannel}
        discountsEnabled={perms.canApplyDiscounts(discountsEnabled)}
        priceOverrideEnabled={priceOverrideEnabled}
        onProceedToPayment={async () => {
          if (!canEditPos) {
            setSaleErrorMessage('No tenés permiso para registrar cobros en el punto de venta.');
            return;
          }
          setSaleErrorMessage(null);

          // 405b: Verificar la caja actual en el servidor antes de abrir el modal de cobro
          if (requireOpenShiftToSell) {
            const fresh = await refetchShift();
            if (!fresh.data?.isOpen) {
              setIsCartDrawerOpen(false);
              setClosedElsewhereNotice(
                'Tu caja se cerró desde otro lugar. Abrí una nueva para seguir vendiendo.',
              );
              return;
            }
          }

          const timeoutPromise = new Promise<'TIMEOUT'>((resolve) => {
            setTimeout(() => resolve('TIMEOUT'), 5000);
          });

          let previewOutcome: any = null;
          try {
            previewOutcome = await Promise.race([
              usePosCartStore.getState().flushPreview(),
              timeoutPromise,
            ]);
          } catch {
            previewOutcome = null;
          }

          if (!previewOutcome || previewOutcome === 'TIMEOUT') {
            usePosCartStore.getState().clearPreview();
            setPreviewFallbackNotice('No se pudieron aplicar las promociones. Se cobra el precio normal.');
            setUsePromotionsInSale(false);
          } else {
            setPreviewFallbackNotice(null);
            setUsePromotionsInSale(true);
          }

          setIsCartDrawerOpen(false);
          setIsPaymentModalOpen(true);
        }}
        onSaveAsQuote={() => {
          setIsCartDrawerOpen(false);
          setIsSaveAsQuoteOpen(true);
        }}
      />

      <SaveAsQuoteModal
        isOpen={isSaveAsQuoteOpen}
        onClose={() => setIsSaveAsQuoteOpen(false)}
        cartItems={cartItems}
        discountAmount={discountAmount}
        estimatedTotal={getCalculationSummary().total}
        currency={(businessData as any)?.currency || 'NIO'}
        isTaller={isTallerBusiness}
        userRole={user?.role}
        onClearCart={clearCart}
        onOpenPrint={(quote) => setPrintingQuote(quote)}
        onGoToQuotes={() => navigate('/pos/quotes')}
      />

      <QuotePrintModal
        isOpen={Boolean(printingQuote)}
        quoteId={printingQuote?.id || null}
        initialQuote={printingQuote}
        onClose={() => setPrintingQuote(null)}
      />

      {/* Modal de Cobro Completo */}
      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setSaleErrorMessage(null);
          setPreviewFallbackNotice(null);
        }}
        fallbackNotice={previewFallbackNotice}
        total={total}
        subtotal={subtotal}
        discountAmount={discountAmount}
        calcSummary={getCalculationSummary()}
        onSubmitSale={handleFinalSubmitSale}
        isSubmitting={isSubmittingSale}
        errorMessage={saleErrorMessage}
        onReloadProducts={() => {
          queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
          setSaleErrorMessage(null);
        }}
        userRole={user?.role}
        carteraActive={carteraActive}
        posVertical={resolvedPosVertical}
        deliveryChannelEnabled={deliveryChannelEnabled}
        deliveryRequireDriver={deliveryRequireDriver}
        channel={effectiveChannel}
        lockChannel={lockChannel}
        initialCustomer={quoteInitialCustomer}
        sourceQuoteNumber={sourceQuote?.quoteNumber || null}
        isQuoteOfflineBlocked={isQuoteOfflineBlocked}
      />

      {/* Modal de Apertura de Caja */}
      <OpenShiftModal
        isOpen={isOpenShiftModalOpen}
        onClose={() => setIsOpenShiftModalOpen(false)}
        onSuccess={handleOpenShiftSuccess}
        onAlreadyOpen={() => {
          void refetchShift();
        }}
        onOpenShift={handleOpenShiftWithIdempotency}
        isOpening={isOpeningShift}
      />

      {/* Modal de Cierre de Caja (sirve tanto para la caja actual como para otra caja web sin cerrar) */}
      {/* La clave solo avanza al abrir el modal para un cierre nuevo; así un refetchShift() o limpiar otherRegisterToClose tras cerrar NO desmonta la pantalla "Cierre de caja completado". */}
      <CloseShiftModal
        key={`close-shift-${closeShiftModalSessionKey}`}
        isOpen={isCloseShiftModalOpen}
        onClose={() => {
          setIsCloseShiftModalOpen(false);
          setOtherRegisterToClose(null);
        }}
        onSuccess={() => {
          setOtherRegisterToClose(null);
          void refetchShift();
        }}
        currentShift={
          otherRegisterToClose
            ? {
                shiftId: otherRegisterToClose.id,
                cashierName: cashierName || user?.name || 'Cajero',
                openedAt: otherRegisterToClose.openedAt,
                openingCash: otherRegisterToClose.openingCash,
                expectedCash: otherRegisterToClose.expectedCash ?? otherRegisterToClose.openingCash,
                movementsIn: otherRegisterToClose.movementsIn ?? null,
                movementsOut: otherRegisterToClose.movementsOut ?? null,
                creditPaymentsIn: otherRegisterToClose.creditPaymentsIn ?? null,
                otherMovementsIn: otherRegisterToClose.otherMovementsIn ?? null,
                tipsSummary: otherRegisterToClose.tipsSummary ?? null,
              }
            : {
                shiftId: shiftId || statusData?.shiftId || 'ACTIVO',
                cashierName: cashierName || user?.name || 'Cajero',
                openedAt: openedAt || new Date().toISOString(),
                openingCash: Number(statusData?.shift?.openingCash ?? statusData?.shift?.initialAmount ?? 0),
                expectedCash: Number(statusData?.shift?.expectedCash ?? statusData?.shift?.openingCash ?? 0),
                movementsIn: statusData?.shift?.movementsIn ?? null,
                movementsOut: statusData?.shift?.movementsOut ?? null,
                creditPaymentsIn: statusData?.shift?.creditPaymentsIn ?? null,
                otherMovementsIn: statusData?.shift?.otherMovementsIn ?? null,
                tipsSummary: statusData?.shift?.tipsSummary ?? null,
              }
        }
        policies={{
          blindCashClose,
          cashCloseDiscrepancyPolicy,
          cashCloseTolerance,
          cashCloseMaxRecounts,
          multiCurrencyEnabled,
        }}
        isSupervisor={isSupervisor}
        businessInfo={businessInfo}
        onCloseShift={handleCloseShiftWithIdempotency}
        onRefreshShift={handleRefreshShiftForCloseModal}
        isClosing={isClosingShift || isClosingById}
      />

      {/* Modal de Movimientos de Caja */}
      <CashMovementsModal
        isOpen={isCashMovementsModalOpen}
        onClose={() => setIsCashMovementsModalOpen(false)}
        onSuccess={() => {
          setIsCashMovementsModalOpen(false);
          refetchShift();
        }}
        onSubmitMovement={handleAddMovementWithIdempotency}
        isSubmitting={isAddingMovement}
      />

      {/* Modal de Ventas Recientes */}
      <RecentSalesModal
        isOpen={isRecentSalesModalOpen}
        onClose={() => setIsRecentSalesModalOpen(false)}
        businessInfo={businessInfo}
        cashierName={cashierName || user?.name || 'Cajero'}
      />

      {/* Modal de Falla de Red */}
      <NetworkErrorModal
        isOpen={isNetworkErrorModalOpen}
        onClose={() => setIsNetworkErrorModalOpen(false)}
        onRetryCobro={() => {
          setIsNetworkErrorModalOpen(false);
          setIsPaymentModalOpen(true);
        }}
        onDiscardAndClean={() => {
          setIsNetworkErrorModalOpen(false);
        }}
        businessInfo={businessInfo}
        cashierName={cashierName || user?.name || 'Cajero'}
      />

      {/* Modal de Autorización de Encargado para Descuento */}
      <ManagerApprovalModal
        isOpen={Boolean(pendingDiscountApprovalSubmission)}
        onClose={() => setPendingDiscountApprovalSubmission(null)}
        actionTitle="Autorizar descuento de encargado"
        actionDescription={
          discountApprovalMessage ||
          `El descuento supera el límite permitido para cajero (${cashierMaxDiscountPercent}%). Ingresá las credenciales del encargado para autorizar.`
        }
        actionCode="APLICAR_DESCUENTO"
        entityType="Sale"
        onApproved={(token) => {
          const pending = pendingDiscountApprovalSubmission;
          setPendingDiscountApprovalSubmission(null);
          if (pending) {
            void handleFinalSubmitSale({
              ...pending,
              discountApprovalToken: token,
            });
          }
        }}
      />

      {/* Modal de selección de variantes de atributos (Talla, Color, etc.) */}
      {variantModalProduct && (
        <VariantSelectorModal
          isOpen={Boolean(variantModalProduct)}
          onClose={() => setVariantModalProduct(null)}
          product={variantModalProduct}
          onSelectVariant={(variant) => {
            const ok = tryAddItemWithStockCheck(variant, undefined, 1);
            if (ok) {
              recordAddedToScannerBanner(variant, null);
            }
            setVariantModalProduct(null);
          }}
        />
      )}

      {/* Modal de selección de formas de venta */}
      {presentationModalProduct && (
        <PresentationSelectorModal
          isOpen={Boolean(presentationModalProduct)}
          onClose={() => {
            setPresentationModalProduct(null);
            setPendingPresentationQty(1);
          }}
          product={presentationModalProduct}
          useListPrice={Boolean((businessData as any)?.useListPrice ?? (user as any)?.business?.useListPrice)}
          onSelectSuelto={(p) => {
            const ok = tryAddItemWithStockCheck(p, null, pendingPresentationQty);
            if (ok) {
              recordAddedToScannerBanner(p, null);
            }
            setPresentationModalProduct(null);
            setPendingPresentationQty(1);
          }}
          onSelectPresentation={(p, pres) => {
            const ok = tryAddItemWithStockCheck(p, pres, pendingPresentationQty);
            if (ok) {
              recordAddedToScannerBanner(p, pres);
            }
            setPresentationModalProduct(null);
            setPendingPresentationQty(1);
          }}
        />
      )}

      {/* Modal de cantidad para venta por peso o medida fraccionaria al escanear */}
      {weightModalProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Cantidad para ${weightModalProduct.name}`}
          className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseFloat(weightQtyInput.replace(',', '.'));
              if (!Number.isFinite(parsed) || parsed <= 0) {
                toast.error('Ingresá una cantidad mayor que 0.');
                return;
              }
              const ok = tryAddItemWithStockCheck(weightModalProduct, null, parsed);
              if (ok) {
                recordAddedToScannerBanner(weightModalProduct, null);
                setWeightModalProduct(null);
              }
            }}
            className="w-full max-w-sm rounded-2xl bg-nx-surface border border-nx-border-strong p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-nx-ink">{weightModalProduct.name}</h3>
              <p className="text-xs text-nx-ink-2">
                Ingresá la cantidad en {getBaseUnitDisplayName(weightModalProduct).toLowerCase()} para agregar al carrito.
              </p>
            </div>
            <div>
              <label htmlFor="pos-weight-qty" className="block text-xs font-semibold text-nx-ink mb-1">
                Cantidad ({weightModalProduct.unit || 'unidad'})
              </label>
              <input
                id="pos-weight-qty"
                type="number"
                step="any"
                min="0.001"
                autoFocus
                value={weightQtyInput}
                onChange={(e) => setWeightQtyInput(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-sm font-mono text-nx-ink focus:outline-none focus:border-purple-600"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setWeightModalProduct(null)}
                className="min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface-2 text-xs font-semibold text-nx-ink cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-bold cursor-pointer"
              >
                Agregar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
