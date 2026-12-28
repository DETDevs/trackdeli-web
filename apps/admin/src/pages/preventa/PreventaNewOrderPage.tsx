import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  MagnifyingGlass,
  WarningCircle,
  CircleNotch,
  Plus,
  Minus,
  Trash,
  X,
  WifiSlash,
  ShoppingCartSimple,
  Stack,
  Check,
  ClockCounterClockwise,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  createPreventaOrder,
  getPreventaCustomerById,
  getPreventaOrderById,
  getPreventaSettings,
  updatePreventaOrder,
  type PreorderInsufficientStockItem,
  type PreventaCatalogPresentation,
  type PreventaCatalogProduct,
  type PreventaCustomer,
  type PreventaOrder,
  type PreventaPaymentCondition,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import {
  getSavedDraftForCustomer,
  makeDraftLineKey,
  usePreventaOrderDraftStore,
  type PreventaDraftItem,
  type PreventaOrderDraft,
} from '../../store/preventaOrderDraft.store';
import {
  readCatalogCache,
  readPreventaCustomerCache,
  savePreventaCustomerCache,
  syncPreventaCatalogCache,
  type CachedPreventaCatalog,
} from '../../store/preventaCatalogCache.store';
import {
  enqueueOfflineOrder,
  formatOfflinePendingSummary,
  isNetworkLikeError,
  readQueuedOrders,
  readQueuedVisits,
  readRouteCache,
  removeQueuedOrder,
  type QueuedPreorder,
} from '../../store/preventaOfflineQueue.store';
import {
  addDaysToYmd,
  extractPreventaApiError,
  formatCordobas,
  formatVisitTime,
  getManaguaTodayYmd,
} from '../../utils/preventaFormatters';
import { PreorderSuccessView } from '../../components/preventa/PreorderSuccessView';
import { PreorderStockConflictModal } from '../../components/preventa/PreorderStockConflictModal';

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function fmtQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(round3(n));
}

export const PreventaNewOrderPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const businessId = user?.businessId || '';
  const userId = user?.id || '';
  const customerIdParam = searchParams.get('customerId') || '';
  const editOrderId = searchParams.get('editOrderId') || '';
  const queuedIdParam = searchParams.get('queuedId') || '';
  const repeatOrderId = searchParams.get('repeatOrderId') || '';
  const replaceDraftParam = searchParams.get('replaceDraft') === '1';

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  // Store propio del borrador (independiente de usePosCartStore)
  const activeDraft = usePreventaOrderDraftStore((s) => s.activeDraft);
  const startFreshDraft = usePreventaOrderDraftStore((s) => s.startFreshDraft);
  const loadSavedDraft = usePreventaOrderDraftStore((s) => s.loadSavedDraft);
  const discardDraft = usePreventaOrderDraftStore((s) => s.discardDraft);
  const clearActiveDraft = usePreventaOrderDraftStore((s) => s.clearActiveDraft);
  const addOrIncrementItem = usePreventaOrderDraftStore((s) => s.addOrIncrementItem);
  const setItemQuantity = usePreventaOrderDraftStore((s) => s.setItemQuantity);
  const setItemUnitPrice = usePreventaOrderDraftStore((s) => s.setItemUnitPrice);
  const removeItem = usePreventaOrderDraftStore((s) => s.removeItem);
  const reconcileActiveDraftItems = usePreventaOrderDraftStore((s) => s.reconcileActiveDraftItems);
  const setDeliveryDate = usePreventaOrderDraftStore((s) => s.setDeliveryDate);
  const setPaymentCondition = usePreventaOrderDraftStore((s) => s.setPaymentCondition);
  const setNotes = usePreventaOrderDraftStore((s) => s.setNotes);

  // Estados de UI
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectorProduct, setSelectorProduct] = useState<PreventaCatalogProduct | null>(null);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [editingQtyKey, setEditingQtyKey] = useState<string | null>(null);
  const [editingQtyText, setEditingQtyText] = useState('');
  const [stockAlert, setStockAlert] = useState<string | null>(null);

  // Borrador pendiente encontrado al entrar
  const [pendingSavedDraft, setPendingSavedDraft] = useState<PreventaOrderDraft | null>(null);
  const initializedKeyRef = useRef<string>('');

  // Estado de envío, conflictos y éxito
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ code?: string; message: string } | null>(null);
  const [invalidLineKeys, setInvalidLineKeys] = useState<string[]>([]);
  const [draftReconcileNotice, setDraftReconcileNotice] = useState<{
    removedNames: string[];
    priceChanges: Array<{ name: string; from: number; to: number }>;
  } | null>(null);
  const [repeatBlockReason, setRepeatBlockReason] = useState<{
    title: string;
    message: string;
    details?: string[];
  } | null>(null);
  const [repeatPendingDraftConfirm, setRepeatPendingDraftConfirm] = useState<{
    draftItemsCount: number;
  } | null>(null);
  const [repeatReplaceApproved, setRepeatReplaceApproved] = useState<boolean>(
    replaceDraftParam,
  );
  const [repeatSummaryNotice, setRepeatSummaryNotice] = useState<{
    sourceOrderNumber: string;
    sourceIsActive: boolean;
    unavailableNames: string[];
    outOfStockNames: string[];
    reducedLines: Array<{ name: string; requested: number; available: number }>;
    priceChanges: Array<{ name: string; from: number; to: number }>;
  } | null>(null);
  const lastReconciledVersionRef = useRef<number>(0);
  const skipAutoReconcileRef = useRef<boolean>(false);
  const [stockConflicts, setStockConflicts] = useState<PreorderInsufficientStockItem[] | null>(
    null,
  );
  const [confirmedOrder, setConfirmedOrder] = useState<PreventaOrder | null>(null);

  // Catálogo (online o copia offline)
  const [catalogState, setCatalogState] = useState<{
    items: PreventaCatalogProduct[];
    isLoading: boolean;
    isRefreshing: boolean;
    fromCache: boolean;
    cachedAt: string | null;
    error: string | null;
    syncVersion: number;
  }>({
    items: [],
    isLoading: true,
    isRefreshing: false,
    fromCache: false,
    cachedAt: null,
    error: null,
    syncVersion: 0,
  });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // 1. Configuración de preventa (con fallback offline en memoria/default)
  const { data: settings } = useQuery({
    queryKey: ['preventa', 'home-check', businessId],
    queryFn: () => getPreventaSettings(),
    enabled: Boolean(businessId),
    retry: false,
    staleTime: 30000,
  });

  // 2. Si estamos editando un pedido "Levantado", cargarlo primero
  const {
    data: editingOrder,
    isLoading: isLoadingEditOrder,
    refetch: refetchEditOrder,
  } = useQuery({
    queryKey: ['preventa', 'order', editOrderId],
    queryFn: () => getPreventaOrderById(editOrderId),
    enabled: Boolean(editOrderId),
    retry: false,
    staleTime: 0,
  });

  // 2a. Si estamos repitiendo un pedido, cargarlo desde el servidor (requiere conexión al abrir)
  const {
    data: repeatingOrder,
    isLoading: isLoadingRepeatOrder,
    isError: isRepeatOrderError,
  } = useQuery({
    queryKey: ['preventa', 'order', repeatOrderId],
    queryFn: () => getPreventaOrderById(repeatOrderId),
    enabled: Boolean(repeatOrderId && isOnline),
    retry: false,
    staleTime: 0,
  });

  // 2b. Si estamos corrigiendo un pedido guardado sin conexión que volvió para revisar
  const editingQueuedOrder: QueuedPreorder | null = useMemo(() => {
    if (!queuedIdParam || !businessId || !userId) return null;
    return (
      readQueuedOrders(businessId, userId).find((o) => o.clientRequestId === queuedIdParam) || null
    );
  }, [queuedIdParam, businessId, userId]);

  const resolvedCustomerId =
    editingOrder?.customerId ||
    repeatingOrder?.customerId ||
    editingQueuedOrder?.customerId ||
    customerIdParam;

  // 3. Cliente (online con respaldo offline del caché)
  const { data: customer, isLoading: isLoadingCustomer } = useQuery<PreventaCustomer | null>({
    queryKey: ['preventa', 'customer-detail', businessId, resolvedCustomerId],
    queryFn: async () => {
      if (!resolvedCustomerId) return null;
      try {
        const fresh = await getPreventaCustomerById(resolvedCustomerId);
        savePreventaCustomerCache(businessId, userId, fresh);
        return fresh;
      } catch (err) {
        const cached = readPreventaCustomerCache(businessId, userId, resolvedCustomerId);
        if (cached) return cached;
        // Intentar reconstruir desde caché de ruta de hoy si existe
        const routeCached = readRouteCache(businessId, userId, getManaguaTodayYmd());
        const fromRoute = routeCached?.routes
          ?.flatMap((r) => r.customers)
          ?.find((c) => c.id === resolvedCustomerId);
        if (fromRoute) {
          return {
            id: fromRoute.id,
            businessId,
            name: fromRoute.name,
            contactName: fromRoute.contactName,
            phone: fromRoute.phone,
            whatsapp: fromRoute.whatsapp,
            ruc: null,
            email: null,
            address: fromRoute.address,
            lastAddressText: fromRoute.address,
            municipality: fromRoute.municipality,
            department: fromRoute.department,
            reference: fromRoute.reference,
            deliveryReference: fromRoute.reference,
            latitude: fromRoute.latitude,
            longitude: fromRoute.longitude,
            notes: null,
            routeId: null,
            route: null,
            visitOrder: fromRoute.visitOrder,
            assignedSellerId: userId,
            effectiveSellerId: userId,
            effectiveSellerName: user?.name || null,
            priceTier: fromRoute.priceTier,
            paymentCondition: fromRoute.paymentCondition,
            creditLimit: fromRoute.creditSummary?.creditLimit ?? null,
            creditTermDays: null,
            isPendingReview: fromRoute.isPendingReview,
            createdById: null,
            isActive: true,
            creditSummary: fromRoute.creditSummary,
            createdAt: '',
            updatedAt: '',
          };
        }
        throw err;
      }
    },
    enabled: Boolean(businessId && resolvedCustomerId),
    retry: false,
    staleTime: 15000,
    placeholderData: () =>
      resolvedCustomerId
        ? readPreventaCustomerCache(businessId, userId, resolvedCustomerId) ?? undefined
        : undefined,
  });

  const todayYmd = getManaguaTodayYmd();
  const suggestedDeliveryDate = addDaysToYmd(
    todayYmd,
    settings?.defaultDeliveryDaysOffset ?? 2,
  );

  // 4. Inicializar borrador (o detectar borrador sin terminar para este cliente)
  useEffect(() => {
    if (!businessId || !userId || !customer) return;
    // El modo "Repetir pedido" se inicializa tras recibir el catálogo fresco del servidor
    if (repeatOrderId) return;
    const initKey = editOrderId
      ? `edit:${editOrderId}:${editingOrder?.updatedAt || ''}`
      : queuedIdParam
        ? `queued:${queuedIdParam}`
        : `new:${customer.id}`;
    if (initializedKeyRef.current === initKey) return;

    if (editOrderId) {
      if (!editingOrder) return;
      initializedKeyRef.current = initKey;
      lastReconciledVersionRef.current = 0;
      setInvalidLineKeys([]);
      setDraftReconcileNotice(null);
      setPendingSavedDraft(null);
      startFreshDraft({
        businessId,
        userId,
        customerId: customer.id,
        customerName: customer.name,
        deliveryDate: editingOrder.deliveryDate || suggestedDeliveryDate,
        paymentCondition:
          editingOrder.paymentCondition === 'CREDITO' ? 'CREDITO' : 'CONTADO',
        editingOrderId: editingOrder.id,
        editingOrderNumber: editingOrder.orderNumber,
        notes: editingOrder.notes || '',
        items: editingOrder.items.map((it) => ({
          key: makeDraftLineKey(it.productId, it.presentationId),
          existingItemId: it.id,
          productId: it.productId,
          presentationId: it.presentationId,
          productName: it.productName,
          unitName: it.unitName,
          unitsPerPresentation: it.unitsPerPresentation,
          quantity: it.orderedQty,
          unitPrice: it.unitPrice,
          catalogUnitPrice: it.unitPrice,
          priceTierApplied: it.priceTierApplied,
          trackStock: it.reservedBaseQty > 0,
          availableBase: null,
        })),
        persistNow: false,
      });
      return;
    }

    if (queuedIdParam && editingQueuedOrder) {
      initializedKeyRef.current = initKey;
      lastReconciledVersionRef.current = 0;
      setInvalidLineKeys([]);
      setDraftReconcileNotice(null);
      setPendingSavedDraft(null);
      const validDeliveryDate =
        editingQueuedOrder.deliveryDate && editingQueuedOrder.deliveryDate >= todayYmd
          ? editingQueuedOrder.deliveryDate
          : suggestedDeliveryDate;
      startFreshDraft({
        businessId,
        userId,
        customerId: customer.id,
        customerName: customer.name,
        deliveryDate: validDeliveryDate,
        paymentCondition:
          editingQueuedOrder.paymentCondition === 'CREDITO' ? 'CREDITO' : 'CONTADO',
        queuedOrderId: editingQueuedOrder.clientRequestId,
        clientRequestId: editingQueuedOrder.clientRequestId,
        notes: editingQueuedOrder.notes || '',
        items: editingQueuedOrder.items.map((it) => ({
          key: makeDraftLineKey(it.productId, it.presentationId),
          productId: it.productId,
          presentationId: it.presentationId,
          productName: it.productName,
          unitName: it.unitName,
          unitsPerPresentation: it.unitsPerPresentation,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          catalogUnitPrice: it.unitPrice,
          priceTierApplied: customer.priceTier || 'RETAIL',
          trackStock: true,
          availableBase: null,
        })),
        persistNow: false,
      });
      if (editingQueuedOrder.lastErrorMessage) {
        setSubmitError({
          code: editingQueuedOrder.lastErrorCode || undefined,
          message: editingQueuedOrder.lastErrorMessage,
        });
      }
      setIsReviewOpen(true);
      return;
    }

    initializedKeyRef.current = initKey;
    lastReconciledVersionRef.current = 0;
    setInvalidLineKeys([]);
    setDraftReconcileNotice(null);
    const saved = getSavedDraftForCustomer(businessId, userId, customer.id);
    if (saved && saved.items.length > 0 && !saved.editingOrderId) {
      // Cargar en memoria para vista inmediata pero preguntar si seguir o descartar
      loadSavedDraft(businessId, userId, customer.id);
      setPendingSavedDraft(saved);
    } else {
      setPendingSavedDraft(null);
      startFreshDraft({
        businessId,
        userId,
        customerId: customer.id,
        customerName: customer.name,
        deliveryDate: suggestedDeliveryDate,
        paymentCondition: 'CONTADO',
      });
    }
  }, [
    businessId,
    userId,
    customer,
    editOrderId,
    editingOrder,
    queuedIdParam,
    editingQueuedOrder,
    todayYmd,
    suggestedDeliveryDate,
    startFreshDraft,
    loadSavedDraft,
    repeatOrderId,
  ]);

  // Precio efectivo del cliente (RETAIL o WHOLESALE)
  const priceTier =
    (customer?.priceTier || 'RETAIL').toUpperCase() === 'WHOLESALE'
      ? 'WHOLESALE'
      : 'RETAIL';

  // 4b. Inicializar "Repetir pedido" usando precios y existencias actuales del catálogo
  useEffect(() => {
    if (!repeatOrderId || !businessId || !userId) return;
    const targetInitKey = `repeat:${repeatOrderId}`;
    if (initializedKeyRef.current === targetInitKey) return;

    // Requiere conexión para abrirse (si ya se abrió y luego se cae la señal, sigue como pedido nuevo normal)
    if (!isOnline || isRepeatOrderError) {
      setRepeatBlockReason({
        title: 'Necesitás conexión a internet',
        message: 'Para repetir un pedido con precios y existencias actuales necesitás conexión.',
      });
      return;
    }

    if (!repeatingOrder || !customer) return;

    // Si hay un borrador previo y se entró sin confirmar reemplazo, preguntar primero sin borrar nada
    if (!repeatReplaceApproved) {
      const existingDraft = getSavedDraftForCustomer(businessId, userId, customer.id);
      if (existingDraft && existingDraft.items.length > 0 && !existingDraft.editingOrderId) {
        setRepeatPendingDraftConfirm({ draftItemsCount: existingDraft.items.length });
        return;
      }
    } else {
      setRepeatPendingDraftConfirm(null);
    }

    if (catalogState.isLoading || catalogState.isRefreshing) return;

    if (catalogState.fromCache || catalogState.error) {
      setRepeatBlockReason({
        title: 'No se pudo cargar el catálogo vigente',
        message:
          catalogState.error ||
          'Necesitás conexión para repetir un pedido con precios y existencias actuales.',
      });
      return;
    }

    // Esperar a que llegue el catálogo fresco del servidor
    if (catalogState.syncVersion === 0) return;

    const byId = new Map(catalogState.items.map((p) => [p.id, p]));
    const usedBaseByProduct = new Map<string, number>();
    const preparedItems: PreventaDraftItem[] = [];
    const unavailableNames: string[] = [];
    const outOfStockNames: string[] = [];
    const reducedLines: Array<{ name: string; requested: number; available: number }> = [];
    const priceChanges: Array<{ name: string; from: number; to: number }> = [];

    for (const srcItem of repeatingOrder.items || []) {
      const prod = byId.get(srcItem.productId);
      const displayLabel = srcItem.presentationId
        ? `${srcItem.productName} (${srcItem.unitName})`
        : srcItem.productName;

      if (!prod) {
        unavailableNames.push(displayLabel);
        continue;
      }

      let freshPrice = round2(prod.effectivePrice);
      let freshFactor = 1;
      let freshUnitName = prod.unit || 'UND';

      if (srcItem.presentationId) {
        const pres = prod.presentations?.find((pr) => pr.id === srcItem.presentationId);
        if (!pres) {
          unavailableNames.push(displayLabel);
          continue;
        }
        freshPrice = round2(pres.effectivePrice);
        freshFactor = pres.unitsPerPresentation || pres.factor || 1;
        freshUnitName = pres.name;
      }

      const requestedQty = round3(Number(srcItem.orderedQty || 0));
      if (requestedQty <= 0) continue;

      let finalQty = requestedQty;
      const freshAvailableBase =
        prod.trackStock && prod.available !== null ? round3(prod.available) : null;

      if (freshAvailableBase !== null) {
        const alreadyUsedBase = usedBaseByProduct.get(prod.id) || 0;
        const remainingBase = Math.max(0, round3(freshAvailableBase - alreadyUsedBase));
        const maxAllowedInUnit = srcItem.presentationId
          ? Math.floor(remainingBase / freshFactor)
          : remainingBase;

        if (maxAllowedInUnit <= 0) {
          outOfStockNames.push(
            srcItem.presentationId ? `${prod.name} (${freshUnitName})` : prod.name,
          );
          continue;
        }
        if (requestedQty > maxAllowedInUnit + 1e-6) {
          finalQty = round3(maxAllowedInUnit);
          reducedLines.push({
            name: srcItem.presentationId ? `${prod.name} (${freshUnitName})` : prod.name,
            requested: requestedQty,
            available: finalQty,
          });
        }
        usedBaseByProduct.set(
          prod.id,
          round3(alreadyUsedBase + finalQty * freshFactor),
        );
      }

      const oldPrice = round2(Number(srcItem.unitPrice || 0));
      if (oldPrice !== freshPrice) {
        priceChanges.push({
          name: srcItem.presentationId ? `${prod.name} (${freshUnitName})` : prod.name,
          from: oldPrice,
          to: freshPrice,
        });
      }

      preparedItems.push({
        key: makeDraftLineKey(prod.id, srcItem.presentationId),
        productId: prod.id,
        presentationId: srcItem.presentationId,
        productName: prod.name,
        unitName: freshUnitName,
        unitsPerPresentation: freshFactor,
        quantity: finalQty,
        unitPrice: freshPrice,
        catalogUnitPrice: freshPrice,
        priceTierApplied: prod.priceTierApplied || priceTier,
        trackStock: prod.trackStock,
        availableBase: freshAvailableBase,
      });
    }

    // Ajuste #4: si ningún producto está disponible, avisar y no abrir un pedido vacío
    if (preparedItems.length === 0) {
      const details: string[] = [];
      if (unavailableNames.length > 0) {
        details.push(`No disponibles: ${unavailableNames.join(', ')}.`);
      }
      if (outOfStockNames.length > 0) {
        details.push(`Sin existencias: ${outOfStockNames.join(', ')}.`);
      }
      setRepeatBlockReason({
        title: `No se pudo repetir ${repeatingOrder.orderNumber}`,
        message: 'Ninguno de los productos de este pedido está disponible ahora.',
        details,
      });
      return;
    }

    initializedKeyRef.current = targetInitKey;
    lastReconciledVersionRef.current = catalogState.syncVersion;
    setRepeatBlockReason(null);
    setPendingSavedDraft(null);
    setInvalidLineKeys([]);
    setDraftReconcileNotice(null);

    const customerSupportsCredit = Boolean(
      customer.paymentCondition === 'CREDITO' && customer.creditSummary !== null,
    );
    const nextPaymentCond: PreventaPaymentCondition =
      repeatingOrder.paymentCondition === 'CREDITO' && customerSupportsCredit
        ? 'CREDITO'
        : 'CONTADO';

    // Ajuste #2: persistNow: false — no sobrescribe un borrador previo hasta que edite o confirme
    startFreshDraft({
      businessId,
      userId,
      customerId: customer.id,
      customerName: customer.name,
      deliveryDate: suggestedDeliveryDate,
      paymentCondition: nextPaymentCond,
      notes: '',
      items: preparedItems,
      persistNow: false,
    });

    const sourceIsActive = ['RAISED', 'PREPARING', 'READY'].includes(repeatingOrder.status);
    if (
      sourceIsActive ||
      unavailableNames.length > 0 ||
      outOfStockNames.length > 0 ||
      reducedLines.length > 0 ||
      priceChanges.length > 0
    ) {
      setRepeatSummaryNotice({
        sourceOrderNumber: repeatingOrder.orderNumber,
        sourceIsActive,
        unavailableNames,
        outOfStockNames,
        reducedLines,
        priceChanges,
      });
    }
    setIsReviewOpen(true);
  }, [
    repeatOrderId,
    businessId,
    userId,
    isOnline,
    isRepeatOrderError,
    repeatingOrder,
    customer,
    repeatReplaceApproved,
    catalogState.isLoading,
    catalogState.isRefreshing,
    catalogState.syncVersion,
    catalogState.fromCache,
    catalogState.error,
    catalogState.items,
    priceTier,
    suggestedDeliveryDate,
    startFreshDraft,
  ]);

  // 5. Cargar catálogo online o desde copia guardada

  useEffect(() => {
    if (!businessId || !userId || !customer) return;
    let cancelled = false;

    const loadCatalog = async () => {
      const cached: CachedPreventaCatalog | null = readCatalogCache(
        businessId,
        userId,
        priceTier,
      );

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!cancelled) {
          setCatalogState((prev) => ({
            items: cached?.items || [],
            isLoading: false,
            isRefreshing: false,
            fromCache: true,
            cachedAt: cached?.savedAt || cached?.serverNow || null,
            error: cached ? null : 'No tenés una copia local del catálogo todavía.',
            syncVersion: prev.syncVersion,
          }));
        }
        return;
      }

      if (cached && cached.items.length > 0) {
        setCatalogState((prev) => ({
          ...prev,
          items: cached.items,
          isLoading: false,
          isRefreshing: true,
          fromCache: false,
          cachedAt: cached.savedAt || cached.serverNow,
          error: null,
        }));
      } else {
        setCatalogState((prev) => ({
          ...prev,
          isLoading: true,
          isRefreshing: false,
          fromCache: false,
          error: null,
        }));
      }

      try {
        // Siempre pedir la lista completa al API y reemplazar la copia local (sin arrastrar inactivos)
        const synced = await syncPreventaCatalogCache({
          businessId,
          userId,
          customerId: customer.id,
          priceTier,
        });
        if (!cancelled) {
          setCatalogState((prev) => ({
            items: synced.items,
            isLoading: false,
            isRefreshing: false,
            fromCache: false,
            cachedAt: synced.savedAt,
            error: null,
            syncVersion: prev.syncVersion + 1,
          }));
        }
      } catch (err: any) {
        if (!cancelled) {
          if (cached) {
            setCatalogState((prev) => ({
              items: cached.items,
              isLoading: false,
              isRefreshing: false,
              fromCache: true,
              cachedAt: cached.savedAt || cached.serverNow,
              error: null,
              syncVersion: prev.syncVersion,
            }));
          } else {
            setCatalogState((prev) => ({
              items: [],
              isLoading: false,
              isRefreshing: false,
              fromCache: false,
              cachedAt: null,
              error: extractPreventaApiError(err, 'No se pudo cargar el catálogo.'),
              syncVersion: prev.syncVersion,
            }));
          }
        }
      }
    };

    loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [businessId, userId, customer, priceTier, isOnline]);

  // Reserva original si estamos editando un pedido RAISED (para calcular límite máximo real)
  const originalReservedByProduct = useMemo(() => {
    const map = new Map<string, number>();
    if (!editingOrder) return map;
    for (const it of editingOrder.items) {
      map.set(
        it.productId,
        round3((map.get(it.productId) || 0) + Number(it.reservedBaseQty || 0)),
      );
    }
    return map;
  }, [editingOrder]);

  const catalogById = useMemo(
    () => new Map(catalogState.items.map((p) => [p.id, p])),
    [catalogState.items],
  );

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of catalogState.items) {
      if (p.categoryId && p.categoryName) {
        map.set(p.categoryId, p.categoryName);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [catalogState.items]);

  // Si la categoría seleccionada ya no existe en el catálogo actualizado, volver a "Todas"
  useEffect(() => {
    if (
      selectedCategory !== 'ALL' &&
      catalogState.syncVersion > 0 &&
      !categories.some((c) => c.id === selectedCategory)
    ) {
      setSelectedCategory('ALL');
    }
  }, [categories, selectedCategory, catalogState.syncVersion]);

  const filteredProducts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return catalogState.items.filter((p) => {
      if (selectedCategory !== 'ALL' && p.categoryId !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.sku && p.sku.toLowerCase().includes(q))
      );
    });
  }, [catalogState.items, searchText, selectedCategory]);

  const draftItems = activeDraft?.items || [];

  const draftTotal = useMemo(
    () =>
      round2(
        draftItems.reduce((acc, it) => acc + round2(it.quantity * it.unitPrice), 0),
      ),
    [draftItems],
  );

  const draftProductCount = draftItems.length;
  const draftUnitsCount = useMemo(
    () => round3(draftItems.reduce((acc, it) => acc + it.quantity, 0)),
    [draftItems],
  );

  const getProductMaxBase = (prod: PreventaCatalogProduct | undefined): number | null => {
    if (!prod || !prod.trackStock || prod.available === null) return null;
    const ownReserved = originalReservedByProduct.get(prod.id) || 0;
    return round3(prod.available + ownReserved);
  };

  const getDraftBaseUsedForProduct = (productId: string, excludeKey?: string): number => {
    let sum = 0;
    for (const it of draftItems) {
      if (it.productId === productId && it.key !== excludeKey) {
        sum += it.quantity * it.unitsPerPresentation;
      }
    }
    return round3(sum);
  };

  const showOnlyAvailableMessage = (maxInUnit: number) => {
    const cleanMax = Math.max(0, maxInUnit);
    const msg =
      cleanMax <= 0
        ? 'No hay existencias disponibles.'
        : `Solo hay ${fmtQty(cleanMax)} disponibles.`;
    setStockAlert(msg);
    toast.error(msg);
  };

  const tryAddProductLine = (
    prod: PreventaCatalogProduct,
    presentation: PreventaCatalogPresentation | null,
  ) => {
    setStockAlert(null);
    const factor = presentation ? presentation.unitsPerPresentation || presentation.factor || 1 : 1;
    const maxBase = getProductMaxBase(prod);

    if (maxBase !== null) {
      const currentUsedBase = getDraftBaseUsedForProduct(prod.id);
      const neededBase = round3(currentUsedBase + factor);
      if (neededBase > maxBase + 1e-6) {
        const remainingForThisUnit = presentation
          ? Math.floor(maxBase / factor)
          : maxBase;
        showOnlyAvailableMessage(remainingForThisUnit);
        return false;
      }
    }

    const unitPrice = presentation ? presentation.effectivePrice : prod.effectivePrice;
    const unitName = presentation ? presentation.name : prod.unit || 'UND';

    addOrIncrementItem({
      productId: prod.id,
      presentationId: presentation ? presentation.id : null,
      productName: prod.name,
      unitName,
      unitsPerPresentation: factor,
      quantity: 1,
      unitPrice,
      catalogUnitPrice: unitPrice,
      priceTierApplied: prod.priceTierApplied || priceTier,
      trackStock: prod.trackStock,
      availableBase: maxBase,
    });
    return true;
  };

  const trySetLineQuantity = (lineKey: string, nextQty: number) => {
    setStockAlert(null);
    const line = draftItems.find((it) => it.key === lineKey);
    if (!line) return;
    if (nextQty <= 0) {
      removeItem(lineKey);
      return;
    }

    const prod = catalogById.get(line.productId);
    const maxBase =
      prod !== undefined
        ? getProductMaxBase(prod)
        : line.trackStock
          ? line.availableBase
          : null;

    if (maxBase !== null) {
      const otherBase = getDraftBaseUsedForProduct(line.productId, lineKey);
      const freeForLineBase = Math.max(0, round3(maxBase - otherBase));
      const requestedBase = round3(nextQty * line.unitsPerPresentation);
      if (requestedBase > freeForLineBase + 1e-6) {
        const maxAllowedInUnit =
          line.presentationId !== null
            ? Math.floor(freeForLineBase / line.unitsPerPresentation)
            : freeForLineBase;
        showOnlyAvailableMessage(maxAllowedInUnit);
        return;
      }
    }

    setItemQuantity(lineKey, nextQty);
  };

  const handleProductTap = (prod: PreventaCatalogProduct) => {
    setStockAlert(null);
    if (prod.presentations && prod.presentations.length > 0) {
      setSelectorProduct(prod);
      return;
    }
    const ok = tryAddProductLine(prod, null);
    if (ok) {
      toast.success(`Agregado: ${prod.name}`, { duration: 1200 });
    }
  };

  const canUseCredit = Boolean(
    customer &&
      customer.paymentCondition === 'CREDITO' &&
      customer.creditSummary !== null,
  );
  const allowSellerPriceEdit = Boolean(settings?.allowSellerPriceEdit);

  // Reconciliar borrador o pedido en curso contra el catálogo actualizado del servidor
  useEffect(() => {
    if (catalogState.syncVersion === 0 || catalogState.fromCache) return;
    if (!activeDraft || pendingSavedDraft) return;
    if (skipAutoReconcileRef.current) {
      skipAutoReconcileRef.current = false;
      lastReconciledVersionRef.current = catalogState.syncVersion;
      return;
    }
    if (lastReconciledVersionRef.current === catalogState.syncVersion) return;
    lastReconciledVersionRef.current = catalogState.syncVersion;

    if (activeDraft.items.length === 0) return;

    const byId = new Map(catalogState.items.map((p) => [p.id, p]));
    const preserveOrderPrices = Boolean(editOrderId);
    const nextItems: PreventaDraftItem[] = [];
    const removedNames: string[] = [];
    const priceChanges: Array<{ name: string; from: number; to: number }> = [];
    let changed = false;

    for (const line of activeDraft.items) {
      const prod = byId.get(line.productId);
      if (!prod) {
        removedNames.push(line.productName);
        changed = true;
        continue;
      }

      let freshPrice = round2(prod.effectivePrice);
      let freshFactor = 1;
      let freshUnitName = prod.unit || 'UND';

      if (line.presentationId) {
        const pres = prod.presentations?.find((pr) => pr.id === line.presentationId);
        if (!pres) {
          removedNames.push(`${line.productName} (${line.unitName})`);
          changed = true;
          continue;
        }
        freshPrice = round2(pres.effectivePrice);
        freshFactor = pres.unitsPerPresentation || pres.factor || 1;
        freshUnitName = pres.name;
      }

      const ownReserved = originalReservedByProduct.get(prod.id) || 0;
      const freshMaxBase =
        prod.trackStock && prod.available !== null ? round3(prod.available + ownReserved) : null;

      let nextUnitPrice = line.unitPrice;
      let nextCatalogUnitPrice = line.catalogUnitPrice;

      if (!preserveOrderPrices) {
        const sellerCustomizedPrice =
          allowSellerPriceEdit && round2(line.unitPrice) !== round2(line.catalogUnitPrice);
        if (!sellerCustomizedPrice && round2(line.unitPrice) !== freshPrice) {
          priceChanges.push({
            name: line.presentationId ? `${prod.name} (${freshUnitName})` : prod.name,
            from: round2(line.unitPrice),
            to: freshPrice,
          });
          nextUnitPrice = freshPrice;
          nextCatalogUnitPrice = freshPrice;
          changed = true;
        } else if (round2(line.catalogUnitPrice) !== freshPrice) {
          nextCatalogUnitPrice = freshPrice;
          changed = true;
        }
      }

      if (
        line.productName !== prod.name ||
        line.unitName !== freshUnitName ||
        line.unitsPerPresentation !== freshFactor ||
        line.trackStock !== prod.trackStock ||
        line.availableBase !== freshMaxBase
      ) {
        changed = true;
      }

      nextItems.push({
        ...line,
        productName: prod.name,
        unitName: freshUnitName,
        unitsPerPresentation: freshFactor,
        unitPrice: nextUnitPrice,
        catalogUnitPrice: nextCatalogUnitPrice,
        priceTierApplied: prod.priceTierApplied || priceTier,
        trackStock: prod.trackStock,
        availableBase: freshMaxBase,
      });
    }

    if (changed) {
      reconcileActiveDraftItems(nextItems, !editOrderId && !queuedIdParam);
    }

    if (removedNames.length > 0 || priceChanges.length > 0) {
      setDraftReconcileNotice({ removedNames, priceChanges });
      setInvalidLineKeys([]);
      if (
        removedNames.length > 0 &&
        (submitError?.code === 'INVALID_PRODUCT' || submitError?.code === 'INVALID_PRESENTATION')
      ) {
        setSubmitError(null);
      }
    }
  }, [
    catalogState.syncVersion,
    catalogState.fromCache,
    catalogState.items,
    activeDraft,
    pendingSavedDraft,
    editOrderId,
    queuedIdParam,
    allowSellerPriceEdit,
    originalReservedByProduct,
    priceTier,
    reconcileActiveDraftItems,
    submitError?.code,
  ]);

  const handleRemoveLine = (lineKey: string) => {
    removeItem(lineKey);
    setInvalidLineKeys((prev) => {
      const next = prev.filter((k) => k !== lineKey);
      if (
        next.length === 0 &&
        (submitError?.code === 'INVALID_PRODUCT' || submitError?.code === 'INVALID_PRESENTATION')
      ) {
        setSubmitError(null);
      }
      return next;
    });
  };

  // Confirmar pedido (online o cola offline)
  const submitOrder = async (overridePaymentCondition?: PreventaPaymentCondition) => {
    if (!activeDraft || !customer) return;
    setSubmitError(null);
    setStockAlert(null);

    if (activeDraft.items.length === 0) {
      setSubmitError({ message: 'Agregá al menos un producto al pedido.' });
      return;
    }

    const delivery = activeDraft.deliveryDate || suggestedDeliveryDate;
    if (delivery < todayYmd) {
      setSubmitError({ message: 'La fecha de entrega no puede estar en el pasado.' });
      return;
    }

    const paymentCond: PreventaPaymentCondition =
      overridePaymentCondition ||
      (canUseCredit && activeDraft.paymentCondition === 'CREDITO' ? 'CREDITO' : 'CONTADO');

    // Si estamos editando un pedido ya levantado
    if (activeDraft.editingOrderId) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSubmitError({ message: 'Necesitás conexión para editar un pedido ya enviado.' });
        return;
      }
      setIsSubmitting(true);
      try {
        const updated = await updatePreventaOrder(activeDraft.editingOrderId, {
          deliveryDate: delivery,
          paymentCondition: paymentCond,
          notes: activeDraft.notes.trim() || null,
          ...(editingOrder?.updatedAt ? { expectedUpdatedAt: editingOrder.updatedAt } : {}),
          items: activeDraft.items.map((it) => ({
            ...(it.existingItemId ? { id: it.existingItemId } : {}),
            productId: it.productId,
            presentationId: it.presentationId,
            quantity: it.quantity,
            ...(allowSellerPriceEdit ? { unitPrice: it.unitPrice } : {}),
          })),
        });
        clearActiveDraft();
        setInvalidLineKeys([]);
        queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
        queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
        setIsReviewOpen(false);
        setStockConflicts(null);
        setConfirmedOrder(updated);
      } catch (err: any) {
        await handleOrderSubmitError(err);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Pedido nuevo
    const payload = {
      clientRequestId: activeDraft.clientRequestId,
      customerId: customer.id,
      deliveryDate: delivery,
      paymentCondition: paymentCond,
      notes: activeDraft.notes.trim() || null,
      items: activeDraft.items.map((it) => ({
        productId: it.productId,
        presentationId: it.presentationId,
        quantity: it.quantity,
        ...(allowSellerPriceEdit ? { unitPrice: it.unitPrice } : {}),
      })),
    };

    const queueLocally = () => {
      enqueueOfflineOrder(businessId, userId, {
        clientRequestId: activeDraft.clientRequestId,
        customerId: customer.id,
        customerName: customer.name,
        customerPhone: customer.phone || customer.whatsapp,
        customerAddress: customer.address,
        deliveryDate: delivery,
        paymentCondition: paymentCond,
        notes: activeDraft.notes.trim() || null,
        latitude: null,
        longitude: null,
        items: activeDraft.items.map((it) => ({
          productId: it.productId,
          presentationId: it.presentationId,
          productName: it.productName,
          unitName: it.unitName,
          unitsPerPresentation: it.unitsPerPresentation,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          lineTotal: round2(it.quantity * it.unitPrice),
        })),
        total: draftTotal,
        queuedAt: new Date().toISOString(),
        syncStatus: 'PENDING',
        lastErrorCode: null,
        lastErrorMessage: null,
        stockConflictItems: undefined,
      });
      if (queuedIdParam) {
        clearActiveDraft();
      } else {
        discardDraft(businessId, userId, customer.id);
      }
      toast('Sin señal. El pedido quedó pendiente de enviar.');
      navigate(queuedIdParam ? '/preventa/mis-pedidos' : '/preventa/inicio', { replace: true });
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      queueLocally();
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createPreventaOrder(payload);
      if (queuedIdParam) {
        removeQueuedOrder(businessId, userId, queuedIdParam);
        clearActiveDraft();
      } else {
        discardDraft(businessId, userId, customer.id);
      }
      setInvalidLineKeys([]);
      queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
      setIsReviewOpen(false);
      setStockConflicts(null);
      setConfirmedOrder(created);
    } catch (err: any) {
      if (isNetworkLikeError(err)) {
        queueLocally();
      } else {
        await handleOrderSubmitError(err);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOrderSubmitError = async (err: any) => {
    const data = err?.response?.data || {};
    const code = String(data.code || '');
    const msg = extractPreventaApiError(err, 'No se pudo confirmar el pedido.');

    if (code === 'INSUFFICIENT_STOCK' && Array.isArray(data.items) && data.items.length > 0) {
      setStockConflicts(data.items);
      return;
    }
    if (code === 'PREORDER_LOCKED') {
      toast.error(msg);
      queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
      if (editOrderId) {
        queryClient.invalidateQueries({ queryKey: ['preventa', 'order', editOrderId] });
      }
      navigate('/preventa/mis-pedidos', { replace: true });
      return;
    }
    if (code === 'PREORDER_CONCURRENT_MODIFICATION' && editOrderId) {
      setSubmitError({ code, message: msg });
      toast.error(msg);
      queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
      await refetchEditOrder();
      return;
    }
    if (code === 'INVALID_PRODUCT' || code === 'INVALID_PRESENTATION') {
      let freshItems = catalogState.items;
      if (customer && businessId && userId) {
        try {
          const synced = await syncPreventaCatalogCache({
            businessId,
            userId,
            customerId: customer.id,
            priceTier,
          });
          freshItems = synced.items;
          skipAutoReconcileRef.current = true;
          setCatalogState((prev) => ({
            items: synced.items,
            isLoading: false,
            isRefreshing: false,
            fromCache: false,
            cachedAt: synced.savedAt,
            error: null,
            syncVersion: prev.syncVersion + 1,
          }));
        } catch {
          // Si falla la recarga, comparar con el catálogo cargado en pantalla
        }
      }

      const freshById = new Map(freshItems.map((p) => [p.id, p]));
      const apiInvalidIds = new Set<string>(
        [
          ...(Array.isArray(data.invalidProductIds) ? data.invalidProductIds : []),
          ...(typeof data.productId === 'string' ? [data.productId] : []),
        ].filter(Boolean),
      );
      const currentItems = usePreventaOrderDraftStore.getState().activeDraft?.items || [];
      const badKeys: string[] = [];
      const badNames: string[] = [];

      for (const line of currentItems) {
        const prod = freshById.get(line.productId);
        const missingProduct = !prod || apiInvalidIds.has(line.productId);
        const missingPresentation =
          !missingProduct &&
          line.presentationId !== null &&
          !prod.presentations?.some((pr) => pr.id === line.presentationId);

        if (missingProduct || missingPresentation) {
          badKeys.push(line.key);
          badNames.push(
            missingPresentation ? `${line.productName} (${line.unitName})` : line.productName,
          );
        }
      }

      setInvalidLineKeys(badKeys);
      const detailedMessage =
        badNames.length === 1
          ? `“${badNames[0]}” ya no está disponible. Quitalo del pedido para confirmar.`
          : badNames.length > 1
            ? `Estos productos ya no están disponibles: ${badNames.join(', ')}. Quitalos del pedido para confirmar.`
            : msg;

      setSubmitError({ code, message: detailedMessage });
      return;
    }
    setSubmitError({ code, message: msg });
  };

  // Pantalla de éxito tras confirmar o editar
  if (confirmedOrder) {
    return (
      <PreorderSuccessView
        order={confirmedOrder}
        business={{ name: (user as any)?.business?.name || 'Tu negocio' }}
        customerRuc={customer?.ruc}
        wasEdited={Boolean(editOrderId)}
        onBackToRoute={() =>
          navigate(
            editOrderId || queuedIdParam || repeatOrderId
              ? '/preventa/mis-pedidos'
              : '/preventa/inicio',
            {
              replace: true,
            },
          )
        }
      />
    );
  }

  // Si intentaron abrir ?editOrderId= de un pedido ya ajustado por bodega o fuera de RAISED
  if (
    editOrderId &&
    editingOrder &&
    (editingOrder.status !== 'RAISED' ||
      editingOrder.hasAdjustments ||
      editingOrder.items.some((it) => Number(it.preparedQty) < Number(it.orderedQty)))
  ) {
    const lockedByWarehouse =
      editingOrder.status === 'RAISED' &&
      (editingOrder.hasAdjustments ||
        editingOrder.items.some((it) => Number(it.preparedQty) < Number(it.orderedQty)));
    return (
      <div className="min-h-[100dvh] bg-nx-bg flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-nx-surface rounded-2xl border border-nx-border-strong p-5 text-center space-y-3">
          <WarningCircle size={28} weight="fill" className="text-amber-600 dark:text-amber-300 mx-auto" />
          <h1 className="text-base font-semibold text-nx-ink">
            No podés editar {editingOrder.orderNumber}
          </h1>
          <p className="text-xs text-nx-ink-2 leading-relaxed">
            {lockedByWarehouse
              ? 'Este pedido ya fue ajustado por bodega y no se puede editar. Si necesitás otro ajuste, pedilo al encargado.'
              : 'Este pedido ya cambió de estado y no se puede modificar.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/preventa/mis-pedidos', { replace: true })}
            className="w-full min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
          >
            Volver a Mis pedidos
          </button>
        </div>
      </div>
    );
  }

  // Bloqueo al repetir pedido (sin conexión o ningún producto disponible)
  if (repeatOrderId && repeatBlockReason) {
    return (
      <div className="min-h-[100dvh] bg-nx-bg flex items-center justify-center p-5">
        <div
          data-testid="repeat-order-blocked"
          className="w-full max-w-md bg-nx-surface rounded-2xl border border-nx-border-strong p-5 space-y-3.5"
        >
          <div className="flex items-start gap-2.5">
            <WarningCircle
              size={22}
              weight="fill"
              className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
            />
            <div className="space-y-1 min-w-0">
              <h1 className="text-sm font-semibold text-nx-ink">{repeatBlockReason.title}</h1>
              <p className="text-xs text-nx-ink-2 leading-relaxed">{repeatBlockReason.message}</p>
            </div>
          </div>
          {repeatBlockReason.details && repeatBlockReason.details.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200 space-y-1">
              {repeatBlockReason.details.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => navigate('/preventa/mis-pedidos', { replace: true })}
            className="w-full min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
          >
            Volver a Mis pedidos
          </button>
        </div>
      </div>
    );
  }

  // Confirmación de borrador al entrar directo a ?repeatOrderId=
  if (repeatOrderId && repeatPendingDraftConfirm && repeatingOrder) {
    return (
      <div className="min-h-[100dvh] bg-nx-bg flex items-center justify-center p-5">
        <div
          role="alertdialog"
          data-testid="repeat-url-draft-confirm"
          className="w-full max-w-md bg-nx-surface rounded-2xl border border-nx-border-strong p-5 space-y-3.5"
        >
          <h1 className="text-sm font-semibold text-nx-ink">
            Tenés un pedido sin terminar para {customer?.name || 'este cliente'}
          </h1>
          <p className="text-xs text-nx-ink-2 leading-relaxed">
            Tenés {repeatPendingDraftConfirm.draftItemsCount}{' '}
            {repeatPendingDraftConfirm.draftItemsCount === 1 ? 'producto' : 'productos'} en tu
            borrador. ¿Querés reemplazarlo con los productos de {repeatingOrder.orderNumber}? Si
            salís sin editar ni confirmar, tu borrador actual se conserva.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => navigate('/preventa/mis-pedidos', { replace: true })}
              className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-nx-ink text-xs font-semibold cursor-pointer"
            >
              Conservar borrador
            </button>
            <button
              type="button"
              onClick={() => setRepeatReplaceApproved(true)}
              className="min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
            >
              Reemplazar borrador
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!resolvedCustomerId && !editOrderId && !repeatOrderId) {
    return (
      <div className="min-h-[100dvh] bg-nx-bg flex flex-col items-center justify-center p-5 text-center space-y-3">
        <p className="text-sm font-semibold text-nx-ink">Elegí un cliente desde tu ruta</p>
        <button
          type="button"
          onClick={() => navigate('/preventa/inicio', { replace: true })}
          className="min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
        >
          Volver a mi ruta
        </button>
      </div>
    );
  }

  if (
    (isLoadingCustomer && !customer) ||
    (editOrderId && isLoadingEditOrder) ||
    (repeatOrderId && (isLoadingRepeatOrder || catalogState.syncVersion === 0))
  ) {
    return (
      <div className="min-h-[100dvh] bg-nx-bg flex flex-col items-center justify-center p-6 text-nx-ink-2">
        <CircleNotch size={24} className="animate-spin text-nx-ink-2 mb-3" />
        <p className="text-xs font-medium">
          {repeatOrderId
            ? 'Cargando precios y existencias actuales…'
            : 'Preparando el pedido…'}
        </p>
      </div>
    );
  }

  const pendingOrdersCount = readQueuedOrders(businessId, userId).filter(
    (o) => o.syncStatus === 'PENDING',
  ).length;
  const pendingVisitsCount = readQueuedVisits(businessId, userId).length;
  const offlineSummaryText = formatOfflinePendingSummary(
    pendingOrdersCount,
    pendingVisitsCount,
    isOnline,
  );

  const hasOverdue = (customer?.creditSummary?.overdueCount ?? 0) > 0;
  const cachedTimeStr = catalogState.cachedAt ? formatVisitTime(catalogState.cachedAt) : '';

  return (
    <div className="min-h-[100dvh] bg-nx-bg flex flex-col pb-24">
      {/* Encabezado fijo con cliente, tipo de precio y crédito */}
      <div className="sticky top-0 z-30 bg-nx-surface border-b border-nx-border-strong shadow-2xs">
        <div className="px-3.5 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 space-y-2 max-w-md mx-auto">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (repeatOrderId) {
                  clearActiveDraft();
                }
                navigate(
                  editOrderId || queuedIdParam || repeatOrderId
                    ? '/preventa/mis-pedidos'
                    : '/preventa/inicio',
                );
              }}
              aria-label="Volver"
              className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer shrink-0"
            >
              <ArrowLeft size={20} weight="bold" />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="text-sm font-semibold text-nx-ink truncate leading-tight">
                  {customer?.name || 'Cliente'}
                </h1>
                {activeDraft?.editingOrderNumber && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60">
                    Editando {activeDraft.editingOrderNumber}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap mt-0.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink">
                  {priceTier === 'WHOLESALE' ? 'Precio mayor' : 'Precio detalle'}
                </span>
                {customer?.creditSummary && (
                  <span className="text-xs text-nx-ink-2">
                    Saldo {formatCordobas(customer.creditSummary.balance)}
                    {customer.creditSummary.available !== null
                      ? ` · Disp. ${formatCordobas(customer.creditSummary.available)}`
                      : ''}
                  </span>
                )}
              </div>
            </div>
          </div>

          {hasOverdue && (
            <div className="px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center gap-1.5">
              <WarningCircle size={15} weight="fill" className="shrink-0" />
              <span>
                {customer?.creditSummary?.overdueCount} comprobante
                {customer?.creditSummary?.overdueCount === 1 ? '' : 's'} vencido
                {customer?.creditSummary?.overdueCount === 1 ? '' : 's'} (
                {formatCordobas(customer?.creditSummary?.overdueAmount)})
              </span>
            </div>
          )}
        </div>

        {/* Banner de sin conexión */}
        {offlineSummaryText && !isOnline && (
          <div
            role="status"
            className="px-3.5 py-2 bg-amber-50 dark:bg-amber-950/40 border-t border-amber-200 dark:border-amber-800/60 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center gap-2"
          >
            <WifiSlash size={15} weight="bold" className="text-amber-700 dark:text-amber-300 shrink-0" />
            <span>{offlineSummaryText}</span>
          </div>
        )}

        {/* Aviso mientras se actualiza la lista completa desde el servidor */}
        {catalogState.isRefreshing && isOnline && !catalogState.fromCache && (
          <div
            role="status"
            data-testid="catalog-refreshing-banner"
            className="px-3.5 py-2 bg-blue-50 dark:bg-blue-950/40 border-t border-blue-200 dark:border-blue-800/60 text-xs font-medium text-blue-900 dark:text-blue-200 flex items-center gap-2"
          >
            <CircleNotch size={14} className="animate-spin shrink-0" />
            <span>Actualizando productos…</span>
          </div>
        )}

        {/* Aviso de copia guardada sin señal */}
        {(catalogState.fromCache || !isOnline) && (
          <div
            role="status"
            data-testid="catalog-offline-banner"
            className="px-3.5 py-2 bg-blue-50 dark:bg-blue-950/40 border-t border-blue-200 dark:border-blue-800/60 text-xs font-medium text-blue-900 dark:text-blue-200"
          >
            Sin conexión. Los precios y existencias pueden haber cambiado.
            {cachedTimeStr
              ? ` Última copia: ${cachedTimeStr}${cachedTimeStr.endsWith('.') ? '' : '.'}`
              : ''}
          </div>
        )}
      </div>

      {/* Contenido principal */}
      <main className="flex-1 px-3.5 py-3 space-y-3 max-w-md w-full mx-auto">
        {/* Aviso de borrador sin terminar */}
        {pendingSavedDraft && !editOrderId && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-2.5">
            <div className="flex items-start gap-2">
              <ClockCounterClockwise
                size={18}
                weight="bold"
                className="text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                  Tenés un pedido sin terminar para este cliente
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-200 mt-0.5">
                  {pendingSavedDraft.items.length}{' '}
                  {pendingSavedDraft.items.length === 1 ? 'producto' : 'productos'} guardados
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingSavedDraft(null);
                  setIsReviewOpen(true);
                }}
                className="min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
              >
                Seguir
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!customer) return;
                  discardDraft(businessId, userId, customer.id);
                  startFreshDraft({
                    businessId,
                    userId,
                    customerId: customer.id,
                    customerName: customer.name,
                    deliveryDate: suggestedDeliveryDate,
                    paymentCondition: 'CONTADO',
                  });
                  setPendingSavedDraft(null);
                  toast('Borrador descartado');
                }}
                className="min-h-[44px] px-3 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-nx-surface text-amber-900 dark:text-amber-200 text-xs font-semibold cursor-pointer"
              >
                Descartar
              </button>
            </div>
          </div>
        )}

        {/* Aviso agrupado al repetir pedido (Ajuste #5) */}
        {repeatSummaryNotice && (
          <div
            role="status"
            data-testid="repeat-summary-notice"
            className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <p className="font-semibold">
                  Repitiendo {repeatSummaryNotice.sourceOrderNumber} con precios y existencias
                  actuales
                </p>
                {repeatSummaryNotice.sourceIsActive && (
                  <p className="font-medium">
                    El pedido original ({repeatSummaryNotice.sourceOrderNumber}) sigue activo y no
                    se cancela.
                  </p>
                )}
                {repeatSummaryNotice.unavailableNames.length > 0 && (
                  <p>
                    No disponibles (no se agregaron):{' '}
                    <span className="font-semibold">
                      {repeatSummaryNotice.unavailableNames.join(', ')}
                    </span>
                    .
                  </p>
                )}
                {repeatSummaryNotice.outOfStockNames.length > 0 && (
                  <p>
                    Sin existencias (no se agregaron):{' '}
                    <span className="font-semibold">
                      {repeatSummaryNotice.outOfStockNames.join(', ')}
                    </span>
                    .
                  </p>
                )}
                {repeatSummaryNotice.reducedLines.length > 0 && (
                  <p>
                    Cantidad ajustada por existencias:{' '}
                    {repeatSummaryNotice.reducedLines
                      .map(
                        (r) =>
                          `${r.name} (pediste ${fmtQty(r.requested)}, alcanzan ${fmtQty(r.available)})`,
                      )
                      .join(', ')}
                    .
                  </p>
                )}
                {repeatSummaryNotice.priceChanges.length > 0 && (
                  <p>
                    Precios actualizados:{' '}
                    {repeatSummaryNotice.priceChanges
                      .map(
                        (ch) =>
                          `${ch.name} (${formatCordobas(ch.from)} → ${formatCordobas(ch.to)})`,
                      )
                      .join(', ')}
                    .
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setRepeatSummaryNotice(null)}
                aria-label="Cerrar aviso de repetición"
                className="min-h-[36px] min-w-[36px] -mr-1.5 -mt-1.5 flex items-center justify-center rounded-lg text-amber-800 dark:text-amber-200 cursor-pointer shrink-0"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Aviso de cambios aplicados al borrador al actualizar el catálogo */}
        {draftReconcileNotice && !pendingSavedDraft && (
          <div
            role="status"
            data-testid="draft-reconcile-notice"
            className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <p className="font-semibold">Actualizamos tu pedido con el catálogo vigente</p>
                {draftReconcileNotice.removedNames.length > 0 && (
                  <p>
                    Se quitaron porque ya no están disponibles:{' '}
                    <span className="font-semibold">
                      {draftReconcileNotice.removedNames.join(', ')}
                    </span>
                    .
                  </p>
                )}
                {draftReconcileNotice.priceChanges.length > 0 && (
                  <p>
                    Se actualizó el precio de:{' '}
                    {draftReconcileNotice.priceChanges
                      .map(
                        (ch) =>
                          `${ch.name} (${formatCordobas(ch.from)} → ${formatCordobas(ch.to)})`,
                      )
                      .join(', ')}
                    .
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDraftReconcileNotice(null)}
                aria-label="Cerrar aviso de cambios"
                className="min-h-[36px] min-w-[36px] -mr-1.5 -mt-1.5 flex items-center justify-center rounded-lg text-amber-800 dark:text-amber-200 cursor-pointer shrink-0"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Alerta inline de stock insuficiente al agregar */}
        {stockAlert && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-1.5">
              <WarningCircle size={16} weight="fill" className="shrink-0" />
              <span>{stockAlert}</span>
            </span>
            <button
              type="button"
              onClick={() => setStockAlert(null)}
              aria-label="Cerrar alerta"
              className="p-1 text-red-700 dark:text-red-300 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Buscador del catálogo */}
        <div className="relative">
          <MagnifyingGlass
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3 pointer-events-none"
          />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Buscar producto por nombre o código…"
            className="w-full min-h-[44px] pl-9 pr-9 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => setSearchText('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-nx-ink-3 cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Chips de categorías */}
        {categories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-0.5 px-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                selectedCategory === 'ALL'
                  ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                  : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong'
              }`}
            >
              Todas
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                  selectedCategory === cat.id
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                    : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}

        {/* Lista densa de una columna */}
        {catalogState.isLoading ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-8 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
            <CircleNotch size={18} className="animate-spin" />
            <span>Cargando catálogo…</span>
          </div>
        ) : catalogState.error ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-6 text-center space-y-2">
            <p className="text-xs text-red-600 dark:text-red-300">{catalogState.error}</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-6 text-center text-xs text-nx-ink-2">
            No encontramos productos con esa búsqueda.
          </div>
        ) : (
          <div className="bg-nx-surface rounded-2xl border border-nx-border divide-y divide-nx-border overflow-hidden">
            {filteredProducts.map((prod) => {
              const maxBase = getProductMaxBase(prod);
              const outOfStock = maxBase !== null && maxBase <= 0;
              const qtyInDraft = draftItems
                .filter((it) => it.productId === prod.id)
                .reduce((acc, it) => acc + it.quantity, 0);
              const hasPresentations = prod.presentations && prod.presentations.length > 0;

              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleProductTap(prod)}
                  className={`w-full text-left px-3.5 py-3 min-h-[60px] flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    outOfStock ? 'opacity-60 bg-nx-surface-2/70' : 'hover:bg-nx-surface-2 active:bg-nx-surface-2'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold text-nx-ink leading-snug">
                        {prod.name}
                      </span>
                      {qtyInDraft > 0 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-nx-btn-primary-bg text-nx-btn-primary-ink">
                          ×{fmtQty(qtyInDraft)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-xs text-nx-ink-2">
                      <span
                        className={
                          outOfStock ? 'text-red-600 dark:text-red-300 font-semibold' : 'text-nx-ink-2 font-medium'
                        }
                      >
                        {maxBase === null
                          ? 'Disponible'
                          : outOfStock
                            ? 'Agotado'
                            : `Disponible: ${fmtQty(maxBase)} ${prod.unit}`}
                      </span>

                      {hasPresentations && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-nx-surface-2 text-nx-ink-2 font-medium">
                          <Stack size={12} />
                          <span>
                            {prod.presentations.map((pr) => pr.name).join(' · ')}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-nx-ink">
                      {formatCordobas(prod.effectivePrice)}
                    </p>
                    <p className="text-xs text-nx-ink-2">{prod.unit}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Barra inferior fija */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-nx-surface border-t border-nx-border-strong px-3.5 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] shadow-lg">
        <div className="max-w-md mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-nx-ink-2">
              {draftProductCount} {draftProductCount === 1 ? 'producto' : 'productos'} (
              {fmtQty(draftUnitsCount)} u)
            </p>
            <p className="text-base font-bold text-nx-ink leading-tight">
              {formatCordobas(draftTotal)}
            </p>
          </div>

          <button
            type="button"
            disabled={draftProductCount === 0}
            onClick={() => {
              setSubmitError(null);
              setIsReviewOpen(true);
            }}
            className="min-h-[48px] px-5 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-40 text-nx-btn-primary-ink text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            <ShoppingCartSimple size={18} weight="bold" />
            <span>Ver pedido</span>
          </button>
        </div>
      </div>

      {/* Hoja selector de formas de venta */}
      {selectorProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Formas de venta de ${selectorProduct.name}`}
        >
          <div className="bg-nx-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[85dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3.5 border-b border-nx-border flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-nx-ink truncate">
                  {selectorProduct.name}
                </h2>
                <p className="text-xs text-nx-ink-2 mt-0.5">Elegí la forma de venta</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectorProduct(null)}
                aria-label="Cerrar selector"
                className="min-h-[44px] min-w-[44px] -mr-2 -my-1.5 flex items-center justify-center rounded-xl text-nx-ink-2 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 space-y-2.5 overflow-y-auto pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {(() => {
                const maxBase = getProductMaxBase(selectorProduct);
                const usedBase = getDraftBaseUsedForProduct(selectorProduct.id);
                const freeBase =
                  maxBase !== null ? Math.max(0, round3(maxBase - usedBase)) : null;

                return (
                  <>
                    {/* Unidad base (suelto) */}
                    <button
                      type="button"
                      onClick={() => {
                        const ok = tryAddProductLine(selectorProduct, null);
                        if (ok) {
                          toast.success(`Agregado: ${selectorProduct.name}`, { duration: 1200 });
                          setSelectorProduct(null);
                        }
                      }}
                      className="w-full min-h-[56px] p-3.5 rounded-2xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-nx-ink">
                          {selectorProduct.unit || 'Unidad'} (suelto)
                        </p>
                        <p className="text-xs text-nx-ink-2 mt-0.5">
                          {freeBase !== null
                            ? `Disponible: ${fmtQty(freeBase)} ${selectorProduct.unit}`
                            : 'Disponible'}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-nx-ink shrink-0">
                        {formatCordobas(selectorProduct.effectivePrice)}
                      </span>
                    </button>

                    {/* Formas de venta (presentaciones) */}
                    {selectorProduct.presentations.map((pr) => {
                      const factor = pr.unitsPerPresentation || pr.factor || 1;
                      const availPres =
                        freeBase !== null ? Math.floor(freeBase / factor) : null;
                      return (
                        <button
                          key={pr.id}
                          type="button"
                          onClick={() => {
                            const ok = tryAddProductLine(selectorProduct, pr);
                            if (ok) {
                              toast.success(`Agregado: ${pr.name} de ${selectorProduct.name}`, {
                                duration: 1200,
                              });
                              setSelectorProduct(null);
                            }
                          }}
                          className="w-full min-h-[56px] p-3.5 rounded-2xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-nx-ink">{pr.name}</p>
                            <p className="text-xs text-nx-ink-2 mt-0.5">
                              {fmtQty(factor)} {selectorProduct.unit}
                              {availPres !== null
                                ? ` · Disponible: ${fmtQty(availPres)}`
                                : ''}
                            </p>
                          </div>
                          <span className="text-sm font-bold text-nx-ink shrink-0">
                            {formatCordobas(pr.effectivePrice)}
                          </span>
                        </button>
                      );
                    })}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Hoja inferior "Revisar pedido" */}
      {isReviewOpen && activeDraft && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Revisar pedido"
        >
          <div className="bg-nx-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3.5 border-b border-nx-border flex items-center justify-between gap-2 shrink-0">
              <div>
                <h2 className="text-base font-semibold text-nx-ink">Revisar pedido</h2>
                <p className="text-xs text-nx-ink-2 mt-0.5">{customer?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsReviewOpen(false)}
                aria-label="Cerrar revisión"
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-nx-ink-2 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {repeatSummaryNotice && (
                <div
                  role="status"
                  data-testid="review-repeat-summary-notice"
                  className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <p className="font-semibold">
                        Repitiendo {repeatSummaryNotice.sourceOrderNumber} con precios y existencias
                        actuales
                      </p>
                      {repeatSummaryNotice.sourceIsActive && (
                        <p className="font-medium">
                          El pedido original ({repeatSummaryNotice.sourceOrderNumber}) sigue activo
                          y no se cancela.
                        </p>
                      )}
                      {repeatSummaryNotice.unavailableNames.length > 0 && (
                        <p>
                          No disponibles (no se agregaron):{' '}
                          <span className="font-semibold">
                            {repeatSummaryNotice.unavailableNames.join(', ')}
                          </span>
                          .
                        </p>
                      )}
                      {repeatSummaryNotice.outOfStockNames.length > 0 && (
                        <p>
                          Sin existencias (no se agregaron):{' '}
                          <span className="font-semibold">
                            {repeatSummaryNotice.outOfStockNames.join(', ')}
                          </span>
                          .
                        </p>
                      )}
                      {repeatSummaryNotice.reducedLines.length > 0 && (
                        <p>
                          Cantidad ajustada por existencias:{' '}
                          {repeatSummaryNotice.reducedLines
                            .map(
                              (r) =>
                                `${r.name} (pediste ${fmtQty(r.requested)}, alcanzan ${fmtQty(r.available)})`,
                            )
                            .join(', ')}
                          .
                        </p>
                      )}
                      {repeatSummaryNotice.priceChanges.length > 0 && (
                        <p>
                          Precios actualizados:{' '}
                          {repeatSummaryNotice.priceChanges
                            .map(
                              (ch) =>
                                `${ch.name} (${formatCordobas(ch.from)} → ${formatCordobas(ch.to)})`,
                            )
                            .join(', ')}
                          .
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setRepeatSummaryNotice(null)}
                      aria-label="Cerrar aviso de repetición"
                      className="min-h-[36px] min-w-[36px] -mr-1.5 -mt-1.5 flex items-center justify-center rounded-lg text-amber-800 dark:text-amber-200 cursor-pointer shrink-0"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              )}

              {draftReconcileNotice && (
                <div
                  role="status"
                  data-testid="review-reconcile-notice"
                  className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <p className="font-semibold">Actualizamos tu pedido con el catálogo vigente</p>
                      {draftReconcileNotice.removedNames.length > 0 && (
                        <p>
                          Se quitaron porque ya no están disponibles:{' '}
                          <span className="font-semibold">
                            {draftReconcileNotice.removedNames.join(', ')}
                          </span>
                          .
                        </p>
                      )}
                      {draftReconcileNotice.priceChanges.length > 0 && (
                        <p>
                          Se actualizó el precio de:{' '}
                          {draftReconcileNotice.priceChanges
                            .map(
                              (ch) =>
                                `${ch.name} (${formatCordobas(ch.from)} → ${formatCordobas(ch.to)})`,
                            )
                            .join(', ')}
                          .
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setDraftReconcileNotice(null)}
                      aria-label="Cerrar aviso"
                      className="min-h-[36px] min-w-[36px] -mr-1.5 -mt-1.5 flex items-center justify-center rounded-lg text-amber-800 dark:text-amber-200 cursor-pointer shrink-0"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              )}

              {stockAlert && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs font-semibold text-red-700 dark:text-red-300 flex items-start gap-2">
                  <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
                  <span>{stockAlert}</span>
                </div>
              )}

              {submitError && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5 text-red-600 dark:text-red-300" />
                    <span className="font-medium leading-snug">{submitError.message}</span>
                  </div>
                  {(submitError.code === 'CREDIT_BLOCKED' ||
                    submitError.code === 'CREDIT_NOT_ALLOWED') && (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentCondition('CONTADO');
                        setSubmitError(null);
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
                    >
                      Cambiar a Contado
                    </button>
                  )}
                </div>
              )}

              {/* Líneas del pedido */}
              {draftItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-nx-ink-2 bg-nx-surface-2 rounded-2xl">
                  No tenés productos en este pedido.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {draftItems.map((line) => {
                    const lineTotal = round2(line.quantity * line.unitPrice);
                    const isEditingThisQty = editingQtyKey === line.key;
                    const isInvalidLine = invalidLineKeys.includes(line.key);

                    return (
                      <div
                        key={line.key}
                        data-testid={isInvalidLine ? `invalid-line-${line.productId}` : undefined}
                        className={`p-3 rounded-2xl border space-y-2.5 ${
                          isInvalidLine
                            ? 'border-red-400 dark:border-red-700 bg-red-50/70 dark:bg-red-950/40'
                            : 'border-nx-border-strong bg-nx-surface'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-semibold text-nx-ink leading-snug">
                                {line.productName}
                              </p>
                              {isInvalidLine && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 dark:bg-red-900/60 text-red-800 dark:text-red-200">
                                  No disponible
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-nx-ink-2 mt-0.5">
                              {line.unitName} · {formatCordobas(line.unitPrice)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveLine(line.key)}
                            aria-label={`Quitar ${line.productName}`}
                            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 cursor-pointer shrink-0"
                          >
                            <Trash size={17} />
                          </button>
                        </div>

                        {isInvalidLine && (
                          <button
                            type="button"
                            data-testid={`remove-invalid-line-${line.productId}`}
                            onClick={() => handleRemoveLine(line.key)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Quitar del pedido
                          </button>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => trySetLineQuantity(line.key, line.quantity - 1)}
                              aria-label={`Restar ${line.productName}`}
                              className="min-h-[44px] min-w-[44px] rounded-xl border border-nx-border-strong bg-nx-surface-2 hover:bg-nx-surface-2 text-nx-ink inline-flex items-center justify-center cursor-pointer"
                            >
                              <Minus size={16} weight="bold" />
                            </button>

                            {isEditingThisQty ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={0}
                                  step="any"
                                  value={editingQtyText}
                                  onChange={(e) => setEditingQtyText(e.target.value)}
                                  onBlur={() => {
                                    const parsed = Number(editingQtyText);
                                    if (Number.isFinite(parsed)) {
                                      trySetLineQuantity(line.key, parsed);
                                    }
                                    setEditingQtyKey(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      const parsed = Number(editingQtyText);
                                      if (Number.isFinite(parsed)) {
                                        trySetLineQuantity(line.key, parsed);
                                      }
                                      setEditingQtyKey(null);
                                    }
                                  }}
                                  autoFocus
                                  className="w-16 min-h-[44px] px-2 rounded-xl border border-nx-ink text-center text-sm font-bold text-nx-ink"
                                />
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingQtyKey(line.key);
                                  setEditingQtyText(String(line.quantity));
                                }}
                                aria-label={`Escribir cantidad de ${line.productName}`}
                                className="min-h-[44px] min-w-[52px] px-2 rounded-xl border border-nx-border-strong bg-nx-surface text-sm font-bold text-nx-ink cursor-pointer"
                              >
                                {fmtQty(line.quantity)}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => trySetLineQuantity(line.key, line.quantity + 1)}
                              aria-label={`Sumar ${line.productName}`}
                              className="min-h-[44px] min-w-[44px] rounded-xl border border-nx-border-strong bg-nx-surface-2 hover:bg-nx-surface-2 text-nx-ink inline-flex items-center justify-center cursor-pointer"
                            >
                              <Plus size={16} weight="bold" />
                            </button>
                          </div>

                          <span className="text-sm font-bold text-nx-ink">
                            {formatCordobas(lineTotal)}
                          </span>
                        </div>

                        {/* Control de precio SOLO si allowSellerPriceEdit está activo */}
                        {allowSellerPriceEdit && (
                          <div className="pt-2 border-t border-nx-border flex items-center justify-between gap-2">
                            <label
                              htmlFor={`price-${line.key}`}
                              className="text-xs font-medium text-nx-ink-2"
                            >
                              Precio unitario (C$)
                            </label>
                            <input
                              id={`price-${line.key}`}
                              type="number"
                              inputMode="decimal"
                              min={0}
                              step="0.01"
                              value={line.unitPrice}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val) && val >= 0) {
                                  setItemUnitPrice(line.key, val);
                                }
                              }}
                              className="w-28 min-h-[44px] px-2.5 rounded-xl border border-nx-border-strong text-right text-xs font-semibold text-nx-ink focus:outline-none focus:border-nx-ink"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Fecha de entrega */}
              <div>
                <label
                  htmlFor="preorder-delivery-date"
                  className="block text-xs font-semibold text-nx-ink-2 mb-1"
                >
                  Fecha de entrega
                </label>
                <input
                  id="preorder-delivery-date"
                  type="date"
                  min={todayYmd}
                  value={activeDraft.deliveryDate || suggestedDeliveryDate}
                  onChange={(e) => {
                    if (e.target.value) setDeliveryDate(e.target.value);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-sm font-medium text-nx-ink focus:outline-none focus:border-nx-ink"
                />
              </div>

              {/* Condición de pago (Crédito solo si el cliente tiene crédito y Finanzas activa) */}
              <div>
                <span className="block text-xs font-semibold text-nx-ink-2 mb-1.5">
                  Condición de pago
                </span>
                {canUseCredit ? (
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'CONTADO', label: 'Contado' },
                        { id: 'CREDITO', label: 'Crédito' },
                      ] as const
                    ).map((opt) => {
                      const active = activeDraft.paymentCondition === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPaymentCondition(opt.id)}
                          className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                            active
                              ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                              : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong'
                          }`}
                        >
                          {active && <Check size={14} weight="bold" />}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2 flex items-center text-xs font-semibold text-nx-ink">
                    Contado
                  </div>
                )}
              </div>

              {/* Notas */}
              <div>
                <label
                  htmlFor="preorder-notes"
                  className="block text-xs font-semibold text-nx-ink-2 mb-1"
                >
                  Notas (opcional)
                </label>
                <textarea
                  id="preorder-notes"
                  rows={2}
                  maxLength={1000}
                  value={activeDraft.notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Indicaciones de entrega o empaque…"
                  className="w-full px-3 py-2.5 rounded-xl border border-nx-border-strong text-sm text-nx-ink focus:outline-none focus:border-nx-ink resize-none"
                />
              </div>
            </div>

            {/* Pie de revisión: total + confirmar */}
            <div className="p-4 border-t border-nx-border bg-nx-surface space-y-3 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-nx-ink-2">Total</span>
                <span className="text-lg font-bold text-nx-ink">
                  {formatCordobas(draftTotal)}
                </span>
              </div>

              <button
                type="button"
                disabled={isSubmitting || draftItems.length === 0}
                onClick={() => submitOrder()}
                className="w-full min-h-[48px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-45 text-nx-btn-primary-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting && <CircleNotch size={16} className="animate-spin" />}
                <span>
                  {activeDraft.editingOrderId ? 'Guardar cambios' : 'Confirmar pedido'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pantalla de conflicto INSUFFICIENT_STOCK */}
      <PreorderStockConflictModal
        isOpen={Boolean(stockConflicts)}
        customerName={customer?.name}
        conflictItems={stockConflicts || []}
        currentLines={draftItems}
        isSubmitting={isSubmitting}
        errorMessage={submitError?.message}
        onAdjustLine={(productId, presentationId, nextQty) => {
          const key = makeDraftLineKey(productId, presentationId);
          setItemQuantity(key, nextQty);
        }}
        onRemoveLine={(productId, presentationId) => {
          const key = makeDraftLineKey(productId, presentationId);
          removeItem(key);
        }}
        onResend={() => {
          setSubmitError(null);
          submitOrder();
        }}
        onClose={() => setStockConflicts(null)}
      />
    </div>
  );
};
