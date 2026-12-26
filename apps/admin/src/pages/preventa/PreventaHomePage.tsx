import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MapPinLine,
  SignOut,
  CircleNotch,
  WarningCircle,
  Storefront,
  MagnifyingGlass,
  Plus,
  WifiSlash,
  CloudArrowUp,
  CaretRight,
  CheckCircle,
  Clock,
  X,
  ShoppingCartSimple,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  createPreventaOrder,
  getPreventaSettings,
  getMyPreventaRoute,
  getPreventaCustomers,
  getPreventaOrders,
  type MyRouteCustomer,
  type MyRouteResponse,
  type PreventaOrder,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import {
  extractPreventaApiError,
  formatCordobas,
  formatHumanDateYmd,
  formatNoOrderReason,
  formatVisitTime,
  getManaguaTodayYmd,
} from '../../utils/preventaFormatters';
import {
  enqueueOfflineVisit,
  formatOfflinePendingSummary,
  readQueuedOrders,
  readQueuedVisits,
  readRouteCache,
  removeQueuedOrder,
  saveRouteCache,
  syncQueuedNoOrderVisits,
  syncQueuedPreorders,
  updateQueuedOrder,
  type QueuedNoOrderVisit,
  type QueuedPreorder,
} from '../../store/preventaOfflineQueue.store';
import {
  getSavedDraftForCustomer,
  usePreventaOrderDraftStore,
} from '../../store/preventaOrderDraft.store';
import { syncPreventaCatalogCache } from '../../store/preventaCatalogCache.store';
import {
  SellerCustomerDetailSheet,
  fromPreventaCustomer,
  type SellerCustomerViewModel,
} from '../../components/preventa/SellerCustomerDetailSheet';
import { SellerNewCustomerSheet } from '../../components/preventa/SellerNewCustomerSheet';
import { SellerOrderCustomerPickerModal } from '../../components/preventa/SellerOrderCustomerPickerModal';
import { SellerMobileBottomNav } from '../../components/preventa/SellerMobileBottomNav';
import { PreorderStockConflictModal } from '../../components/preventa/PreorderStockConflictModal';

type RouteTab = 'ALL' | 'PENDING' | 'VISITED';

function getManaguaYmdFromIso(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Managua',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export const PreventaHomePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const discardDraft = usePreventaOrderDraftStore((s) => s.discardDraft);

  const businessId = user?.businessId || '';
  const userId = user?.id || '';

  const [selectedDate, setSelectedDate] = useState<string>(() => getManaguaTodayYmd());
  const [activeTab, setActiveTab] = useState<RouteTab>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [queuedVisits, setQueuedVisits] = useState<QueuedNoOrderVisit[]>(() =>
    readQueuedVisits(businessId, userId),
  );
  const [queuedOrders, setQueuedOrders] = useState<QueuedPreorder[]>(() =>
    readQueuedOrders(businessId, userId),
  );
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);

  const [selectedCustomer, setSelectedCustomer] = useState<SellerCustomerViewModel | null>(null);
  const [isNewCustomerOpen, setIsNewCustomerOpen] = useState(false);
  const [isOrderPickerOpen, setIsOrderPickerOpen] = useState(false);
  const [draftVersion, setDraftVersion] = useState(0);

  // Revisión de pedido local en conflicto INSUFFICIENT_STOCK al reconectar
  const [reviewingQueuedOrder, setReviewingQueuedOrder] = useState<QueuedPreorder | null>(null);
  const [isResendingQueued, setIsResendingQueued] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  useEffect(() => {
    setQueuedVisits(readQueuedVisits(businessId, userId));
    setQueuedOrders(readQueuedOrders(businessId, userId));
  }, [businessId, userId]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Configuración de Preventa (valida que PREVENTA siga activo, sin usePosWebDevice)
  const {
    data: settings,
    isLoading: isLoadingSettings,
    error: settingsError,
  } = useQuery({
    queryKey: ['preventa', 'home-check', businessId],
    queryFn: () => getPreventaSettings(),
    retry: false,
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });

  // Mi ruta del día seleccionado (con respaldo de caché local si se cae la red)
  const {
    data: myRouteData,
    isLoading: isLoadingRoute,
    refetch: refetchMyRoute,
  } = useQuery<MyRouteResponse>({
    queryKey: ['preventa', 'my-route', businessId, userId, selectedDate],
    queryFn: async () => {
      try {
        const res = await getMyPreventaRoute({ date: selectedDate });
        saveRouteCache(businessId, userId, selectedDate, res);
        return res;
      } catch (err) {
        const cached = readRouteCache(businessId, userId, selectedDate);
        if (cached) return cached;
        throw err;
      }
    },
    enabled: Boolean(businessId && userId),
    retry: false,
    staleTime: 10000,
    placeholderData: () => readRouteCache(businessId, userId, selectedDate) ?? undefined,
  });

  // Pedidos recientes del vendedor (para mostrar "Con pedido · PV-0001 · C$1,250" en la ruta)
  const { data: recentOrdersData, refetch: refetchRecentOrders } = useQuery({
    queryKey: ['preventa', 'orders', 'route-overlay', businessId, selectedDate],
    queryFn: () =>
      getPreventaOrders({
        limit: 50,
      }),
    enabled: Boolean(businessId && userId && isOnline),
    retry: false,
    staleTime: 10000,
  });

  // 439a: Precarga silenciosa del catálogo completo (RETAIL) para mantener copia offline al día
  useEffect(() => {
    if (!businessId || !userId || !isOnline) return;
    syncPreventaCatalogCache({
      businessId,
      userId,
      priceTier: 'RETAIL',
    }).catch(() => {});
  }, [businessId, userId, isOnline]);

  // Búsqueda "Buscar otro cliente tuyo"
  const { data: searchCustomersData, isFetching: isSearchingCustomers } = useQuery({
    queryKey: ['preventa', 'seller-search', businessId, debouncedSearch],
    queryFn: () => getPreventaCustomers({ search: debouncedSearch, limit: 20 }),
    enabled: debouncedSearch.length > 0 && isOnline,
    staleTime: 15000,
  });

  const flushOfflineQueue = useCallback(async () => {
    if (!businessId || !userId) return;
    const pendingVisitsNow = readQueuedVisits(businessId, userId);
    const pendingOrdersNow = readQueuedOrders(businessId, userId);
    const hasPendingOrders = pendingOrdersNow.some((o) => o.syncStatus === 'PENDING');

    if (pendingVisitsNow.length === 0 && !hasPendingOrders) {
      setQueuedVisits(pendingVisitsNow);
      setQueuedOrders(pendingOrdersNow);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setQueuedVisits(pendingVisitsNow);
      setQueuedOrders(pendingOrdersNow);
      return;
    }

    setIsSyncingQueue(true);
    try {
      const [visitsResult, ordersResult] = await Promise.all([
        syncQueuedNoOrderVisits(businessId, userId),
        syncQueuedPreorders(businessId, userId),
      ]);
      setQueuedVisits(visitsResult.remaining);
      setQueuedOrders(ordersResult.remaining);

      if (visitsResult.synced > 0) {
        toast.success(
          visitsResult.synced === 1
            ? 'Se envió 1 visita pendiente'
            : `Se enviaron ${visitsResult.synced} visitas pendientes`,
        );
      }
      if (ordersResult.syncedOrders.length > 0) {
        const nums = ordersResult.syncedOrders.map((o) => o.orderNumber).join(', ');
        toast.success(
          ordersResult.syncedOrders.length === 1
            ? `Pedido ${nums} enviado`
            : `Pedidos enviados: ${nums}`,
        );
      }
      if (visitsResult.synced > 0 || ordersResult.syncedOrders.length > 0) {
        queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
        queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
        refetchMyRoute();
        refetchRecentOrders();
      }
      if (ordersResult.conflictOrders.length > 0) {
        const firstConflict = ordersResult.conflictOrders[0];
        if (firstConflict.stockConflictItems && firstConflict.stockConflictItems.length > 0) {
          setResendError(null);
          setReviewingQueuedOrder(firstConflict);
        } else if (firstConflict.lastErrorMessage) {
          toast.error(firstConflict.lastErrorMessage);
        }
      }
    } finally {
      setIsSyncingQueue(false);
    }
  }, [businessId, userId, queryClient, refetchMyRoute, refetchRecentOrders]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (typeof navigator === 'undefined' || navigator.onLine) {
      flushOfflineQueue();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushOfflineQueue]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const errCode = (settingsError as any)?.response?.data?.code;
  const errMessage = (settingsError as any)?.response?.data?.message;
  const isInactive = errCode === 'PREVENTA_INACTIVE';

  const businessName = (user as any)?.business?.name || 'Tu negocio';

  // Mapas de visitas y pedidos locales pendientes
  const queuedByCustomerId = useMemo(() => {
    const map = new Map<string, QueuedNoOrderVisit>();
    for (const q of queuedVisits) {
      if (q.visitDate === selectedDate) {
        map.set(q.customerId, q);
      }
    }
    return map;
  }, [queuedVisits, selectedDate]);

  const queuedOrderByCustomerId = useMemo(() => {
    const map = new Map<string, QueuedPreorder>();
    for (const qo of queuedOrders) {
      if (!map.has(qo.customerId)) {
        map.set(qo.customerId, qo);
      }
    }
    return map;
  }, [queuedOrders]);

  // Mapas de pedidos del servidor (por id y por cliente para la fecha seleccionada)
  const { orderById, orderByCustomerForDate } = useMemo(() => {
    const byId = new Map<string, PreventaOrder>();
    const byCustomer = new Map<string, PreventaOrder>();
    const list = recentOrdersData?.items || [];
    for (const o of list) {
      byId.set(o.id, o);
      if (o.status !== 'CANCELLED') {
        const createdYmd = getManaguaYmdFromIso(o.createdAt);
        if (
          (createdYmd === selectedDate || selectedDate === getManaguaTodayYmd()) &&
          !byCustomer.has(o.customerId)
        ) {
          byCustomer.set(o.customerId, o);
        }
      }
    }
    return { orderById: byId, orderByCustomerForDate: byCustomer };
  }, [recentOrdersData, selectedDate]);

  const getCustomerOrderForRoute = useCallback(
    (c: MyRouteCustomer): PreventaOrder | null => {
      if (c.visit?.preorderId) {
        const direct = orderById.get(c.visit.preorderId);
        if (direct && direct.status !== 'CANCELLED') return direct;
      }
      if (c.visit?.outcome === 'WITH_ORDER') {
        return orderByCustomerForDate.get(c.id) || null;
      }
      const fromToday = orderByCustomerForDate.get(c.id);
      if (fromToday && getManaguaYmdFromIso(fromToday.createdAt) === selectedDate) {
        return fromToday;
      }
      return null;
    },
    [orderById, orderByCustomerForDate, selectedDate],
  );

  // Lista aplanada de clientes de ruta para el día seleccionado (en orden)
  const routeCustomers = useMemo(() => {
    if (!myRouteData?.routes) return [];
    const list: Array<MyRouteCustomer & { routeName: string; displayIndex: number }> = [];
    let counter = 0;
    for (const route of myRouteData.routes) {
      for (const c of route.customers) {
        counter += 1;
        list.push({
          ...c,
          routeName: route.name,
          displayIndex: counter,
        });
      }
    }
    return list;
  }, [myRouteData]);

  const routeNamesLabel = useMemo(() => {
    if (!myRouteData?.routes || myRouteData.routes.length === 0) return null;
    return myRouteData.routes.map((r) => r.name).join(' · ');
  }, [myRouteData]);

  const progress = useMemo(() => {
    const total = routeCustomers.length;
    let visited = 0;
    for (const c of routeCustomers) {
      const hasServerVisit = Boolean(c.visit || (c.status && c.status !== 'PENDING'));
      const hasOrder = Boolean(getCustomerOrderForRoute(c));
      const hasQueuedVisit = queuedByCustomerId.has(c.id);
      const hasQueuedOrder = queuedOrderByCustomerId.has(c.id);
      if (hasServerVisit || hasOrder || hasQueuedVisit || hasQueuedOrder) {
        visited += 1;
      }
    }
    return {
      total,
      visited,
      pending: Math.max(0, total - visited),
    };
  }, [routeCustomers, queuedByCustomerId, queuedOrderByCustomerId, getCustomerOrderForRoute]);

  const filteredRouteCustomers = useMemo(() => {
    return routeCustomers.filter((c) => {
      const isVisited = Boolean(
        c.visit ||
          (c.status && c.status !== 'PENDING') ||
          getCustomerOrderForRoute(c) ||
          queuedByCustomerId.has(c.id) ||
          queuedOrderByCustomerId.has(c.id),
      );
      if (activeTab === 'PENDING') return !isVisited;
      if (activeTab === 'VISITED') return isVisited;
      return true;
    });
  }, [
    routeCustomers,
    activeTab,
    queuedByCustomerId,
    queuedOrderByCustomerId,
    getCustomerOrderForRoute,
  ]);

  const handleVisitQueuedOffline = (item: QueuedNoOrderVisit) => {
    const next = enqueueOfflineVisit(businessId, userId, item);
    setQueuedVisits(next);
  };

  const handleVisitRecorded = () => {
    queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
    refetchMyRoute();
  };

  const handleCustomerUpdated = (updated: SellerCustomerViewModel) => {
    setSelectedCustomer(updated);
    queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
    queryClient.invalidateQueries({ queryKey: ['preventa', 'seller-search'] });
    refetchMyRoute();
  };

  const handleResendQueuedOrder = async () => {
    if (!reviewingQueuedOrder) return;
    setResendError(null);
    setIsResendingQueued(true);
    try {
      const created = await createPreventaOrder({
        clientRequestId: reviewingQueuedOrder.clientRequestId,
        customerId: reviewingQueuedOrder.customerId,
        deliveryDate: reviewingQueuedOrder.deliveryDate,
        paymentCondition: reviewingQueuedOrder.paymentCondition,
        notes: reviewingQueuedOrder.notes,
        latitude: reviewingQueuedOrder.latitude,
        longitude: reviewingQueuedOrder.longitude,
        items: reviewingQueuedOrder.items.map((it) => ({
          productId: it.productId,
          presentationId: it.presentationId,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
        })),
      });
      const next = removeQueuedOrder(
        businessId,
        userId,
        reviewingQueuedOrder.clientRequestId,
      );
      setQueuedOrders(next);
      setReviewingQueuedOrder(null);
      toast.success(`Pedido ${created.orderNumber} enviado`);
      queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
      refetchMyRoute();
      refetchRecentOrders();
    } catch (err: any) {
      const data = err?.response?.data || {};
      if (data.code === 'INSUFFICIENT_STOCK' && Array.isArray(data.items)) {
        const updated = {
          ...reviewingQueuedOrder,
          stockConflictItems: data.items,
          lastErrorCode: data.code,
          lastErrorMessage: data.message,
        };
        setReviewingQueuedOrder(updated);
        setQueuedOrders(
          updateQueuedOrder(
            businessId,
            userId,
            reviewingQueuedOrder.clientRequestId,
            () => updated,
          ),
        );
      } else {
        const msg = extractPreventaApiError(err, 'No se pudo enviar el pedido.');
        setResendError(msg);
        if (data.code === 'INVALID_PRODUCT' || data.code === 'INVALID_PRESENTATION') {
          const updated = {
            ...reviewingQueuedOrder,
            syncStatus: 'NEEDS_REVIEW' as const,
            stockConflictItems: undefined,
            lastErrorCode: data.code,
            lastErrorMessage: msg,
          };
          setQueuedOrders(
            updateQueuedOrder(
              businessId,
              userId,
              reviewingQueuedOrder.clientRequestId,
              () => updated,
            ),
          );
          setReviewingQueuedOrder(null);
          toast.error(msg);
        }
      }
    } finally {
      setIsResendingQueued(false);
    }
  };

  const selectedUnfinishedDraft = useMemo(() => {
    void draftVersion;
    if (!selectedCustomer) return null;
    return getSavedDraftForCustomer(businessId, userId, selectedCustomer.id);
  }, [selectedCustomer, businessId, userId, draftVersion]);

  const selectedCustomerTodayOrder = useMemo(() => {
    if (!selectedCustomer) return null;
    const matchInRoute = routeCustomers.find((c) => c.id === selectedCustomer.id);
    if (matchInRoute) return getCustomerOrderForRoute(matchInRoute);
    return orderByCustomerForDate.get(selectedCustomer.id) || null;
  }, [selectedCustomer, routeCustomers, getCustomerOrderForRoute, orderByCustomerForDate]);

  if (isLoadingSettings && !myRouteData) {
    return (
      <div className="min-h-[100dvh] bg-nx-bg flex flex-col items-center justify-center p-6 text-nx-ink-2">
        <CircleNotch size={24} className="animate-spin text-nx-ink-2 mb-3" />
        <p className="text-xs font-medium">Preparando tu espacio de preventa…</p>
      </div>
    );
  }

  if (isInactive) {
    return (
      <div className="min-h-[100dvh] bg-nx-bg flex items-center justify-center p-5">
        <div className="w-full max-w-sm bg-nx-surface rounded-2xl border border-nx-border-strong p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
            <WarningCircle size={26} weight="fill" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-semibold text-nx-ink">
              Módulo de preventa inactivo
            </h1>
            <p className="text-[13px] text-nx-ink-2 leading-relaxed">
              {typeof errMessage === 'string' && errMessage.trim()
                ? errMessage
                : 'El módulo de preventa no está activo en este negocio. Hablá con tu encargado.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <SignOut size={16} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    );
  }

  const pendingOrdersCount = queuedOrders.filter((o) => o.syncStatus === 'PENDING').length;
  const needsReviewOrders = queuedOrders.filter((o) => o.syncStatus === 'NEEDS_REVIEW');
  const pendingVisitsCount = queuedVisits.length;
  const offlineBannerText = formatOfflinePendingSummary(
    pendingOrdersCount,
    pendingVisitsCount,
    isOnline,
  );
  const allowSellerCreateCustomers = settings?.allowSellerCreateCustomers !== false;

  return (
    <div className="min-h-[100dvh] bg-nx-bg flex flex-col pb-24">
      {/* Encabezado compacto móvil + banner sin conexión siempre visible */}
      <div className="sticky top-0 z-30 shrink-0">
        <header className="bg-nx-surface border-b border-nx-border-strong px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center shrink-0">
              <Storefront size={18} weight="bold" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-nx-ink truncate leading-tight">
                {businessName}
              </p>
              <p className="text-xs text-nx-ink-2 truncate leading-tight mt-0.5">
                Preventa · {user?.name || 'Vendedor'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <SignOut size={15} />
            <span>Salir</span>
          </button>
        </header>

        {/* Banner combinado de sin conexión / pedidos y visitas pendientes */}
        {offlineBannerText && (
          <div
            role="status"
            className={`px-3.5 py-2.5 border-b text-xs font-medium flex items-center justify-between gap-2.5 ${
              !isOnline
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
                : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/60 text-blue-900 dark:text-blue-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {!isOnline ? (
                <WifiSlash size={16} weight="bold" className="text-amber-700 dark:text-amber-300 shrink-0" />
              ) : (
                <CloudArrowUp size={16} weight="bold" className="text-blue-700 dark:text-blue-300 shrink-0" />
              )}
              <span className="leading-snug">
                {isSyncingQueue ? 'Enviando pendientes…' : offlineBannerText}
              </span>
            </div>

            {isOnline && (pendingOrdersCount > 0 || pendingVisitsCount > 0) && !isSyncingQueue && (
              <button
                type="button"
                onClick={flushOfflineQueue}
                className="min-h-[36px] px-2.5 rounded-lg bg-blue-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Enviar
              </button>
            )}
          </div>
        )}

        {/* Alerta de pedidos pendientes que volvieron con conflicto de stock */}
        {needsReviewOrders.length > 0 && (
          <div className="px-3.5 py-2.5 border-b bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-xs font-medium text-red-900 dark:text-red-200 flex items-center justify-between gap-2.5">
            <span className="flex items-center gap-2 min-w-0">
              <WarningCircle size={16} weight="fill" className="text-red-600 dark:text-red-300 shrink-0" />
              <span className="truncate">
                {needsReviewOrders.length === 1
                  ? `Revisá el pedido de ${needsReviewOrders[0].customerName}`
                  : `Tenés ${needsReviewOrders.length} pedidos por revisar`}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                const target = needsReviewOrders[0];
                if (target.stockConflictItems && target.stockConflictItems.length > 0) {
                  setResendError(null);
                  setReviewingQueuedOrder(target);
                } else {
                  navigate(
                    `/preventa/pedido/nuevo?customerId=${encodeURIComponent(target.customerId)}&queuedId=${encodeURIComponent(target.clientRequestId)}`,
                  );
                }
              }}
              className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Revisar
            </button>
          </div>
        )}
      </div>

      {/* Cuerpo principal optimizado para 360 px */}
      <main className="flex-1 px-3.5 py-3.5 flex flex-col gap-3.5 max-w-md w-full mx-auto">
        {/* Cabecera de fecha, ruta y progreso */}
        <section className="bg-nx-surface rounded-2xl border border-nx-border p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-nx-ink leading-tight">
                Mi ruta de hoy
              </h1>
              <p className="text-xs text-nx-ink-2 mt-0.5 truncate">
                {formatHumanDateYmd(selectedDate)}
              </p>
            </div>

            <label className="inline-flex items-center shrink-0">
              <span className="sr-only">Cambiar fecha de ruta</span>
              <input
                type="date"
                aria-label="Fecha de ruta"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface-2 text-xs font-semibold text-nx-ink focus:outline-none focus:border-nx-ink"
              />
            </label>
          </div>

          {routeNamesLabel && (
            <div className="pt-2.5 border-t border-nx-border space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-nx-ink truncate">
                  {routeNamesLabel}
                </span>
                <span className="text-xs font-semibold text-nx-ink-2 shrink-0">
                  {progress.visited} de {progress.total} visitados
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-nx-surface-2 overflow-hidden">
                <div
                  className="h-full bg-nx-btn-primary-bg rounded-full transition-all duration-300"
                  style={{
                    width:
                      progress.total > 0
                        ? `${Math.round((progress.visited / progress.total) * 100)}%`
                        : '0%',
                  }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Acción principal fija y visible: Nuevo pedido + buscador + Cliente nuevo */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setIsOrderPickerOpen(true)}
            className="w-full min-h-[48px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            <ShoppingCartSimple size={18} weight="bold" />
            <span>Nuevo pedido</span>
          </button>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <MagnifyingGlass
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3 pointer-events-none"
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar otro cliente tuyo"
                className="w-full min-h-[44px] pl-9 pr-9 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedSearch('');
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-nx-ink-3 hover:text-nx-ink cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {allowSellerCreateCustomers && (
              <button
                type="button"
                onClick={() => setIsNewCustomerOpen(true)}
                className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus size={15} weight="bold" />
                <span>Cliente nuevo</span>
              </button>
            )}
          </div>
        </div>

        {/* Resultados de búsqueda fuera de ruta */}
        {debouncedSearch.length > 0 ? (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <p className="text-xs font-semibold text-nx-ink-2">
                Resultados para &ldquo;{debouncedSearch}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                className="text-xs font-medium text-nx-ink-2 underline cursor-pointer"
              >
                Ver mi ruta
              </button>
            </div>

            {!isOnline ? (
              <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-5 text-center text-xs text-nx-ink-2">
                Sin conexión no se puede buscar fuera de la ruta de hoy.
              </div>
            ) : isSearchingCustomers ? (
              <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-6 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
                <CircleNotch size={16} className="animate-spin" />
                <span>Buscando clientes…</span>
              </div>
            ) : (searchCustomersData?.items || []).length === 0 ? (
              <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-6 text-center text-xs text-nx-ink-2">
                No encontramos clientes tuyos con ese dato.
              </div>
            ) : (
              <div className="space-y-2.5">
                {(searchCustomersData?.items || []).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCustomer(fromPreventaCustomer(c))}
                    className="w-full text-left bg-nx-surface rounded-2xl border border-nx-border p-3.5 space-y-1.5 hover:border-nx-border-strong transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-nx-ink truncate">{c.name}</p>
                        {c.contactName && (
                          <p className="text-xs text-nx-ink-2 truncate">{c.contactName}</p>
                        )}
                      </div>
                      <CaretRight size={16} className="text-nx-ink-3 shrink-0 mt-0.5" />
                    </div>
                    {(c.address || c.reference) && (
                      <p className="text-xs text-nx-ink-2 truncate">{c.address || c.reference}</p>
                    )}
                    {c.creditSummary && (
                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <span className="text-xs font-medium text-nx-ink-2">
                          Saldo: {formatCordobas(c.creditSummary.balance)}
                        </span>
                        {c.creditSummary.overdueCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                            <WarningCircle size={12} weight="fill" />
                            <span>
                              {c.creditSummary.overdueCount} vencida
                              {c.creditSummary.overdueCount === 1 ? '' : 's'}
                            </span>
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Pestañas Todos / Pendientes / Visitados */}
            {routeCustomers.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5 bg-nx-surface-2 p-1 rounded-xl border border-nx-border">
                {(
                  [
                    { id: 'ALL', label: 'Todos', count: progress.total },
                    { id: 'PENDING', label: 'Pendientes', count: progress.pending },
                    { id: 'VISITED', label: 'Visitados', count: progress.visited },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-nx-surface text-nx-ink shadow-2xs border border-nx-border'
                        : 'text-nx-ink-2 hover:text-nx-ink'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>
            )}

            {/* Lista de clientes de la ruta del día */}
            {isLoadingRoute && !myRouteData ? (
              <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
                <CircleNotch size={18} className="animate-spin" />
                <span>Cargando tu ruta…</span>
              </div>
            ) : routeCustomers.length === 0 ? (
              <section className="bg-nx-surface rounded-2xl border border-nx-border p-6 text-center space-y-3.5">
                <div className="w-12 h-12 rounded-2xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center mx-auto">
                  <MapPinLine size={24} />
                </div>
                <p className="text-sm font-medium text-nx-ink leading-relaxed">
                  Hoy no tenés ruta asignada. Tocá <strong>Nuevo pedido</strong> para buscar un
                  cliente tuyo.
                </p>
                <button
                  type="button"
                  onClick={() => setIsOrderPickerOpen(true)}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ShoppingCartSimple size={16} weight="bold" />
                  <span>Nuevo pedido</span>
                </button>
              </section>
            ) : filteredRouteCustomers.length === 0 ? (
              <section className="bg-nx-surface rounded-2xl border border-nx-border p-6 text-center text-xs text-nx-ink-2">
                {activeTab === 'PENDING'
                  ? 'Ya visitaste todos los clientes de esta ruta.'
                  : 'Todavía no registraste visitas en esta ruta.'}
              </section>
            ) : (
              <div className="space-y-2.5">
                {filteredRouteCustomers.map((c) => {
                  const queuedVisit = queuedByCustomerId.get(c.id) || null;
                  const queuedOrder = queuedOrderByCustomerId.get(c.id) || null;
                  const todayOrder = getCustomerOrderForRoute(c);
                  const hasServerVisit = Boolean(c.visit || (c.status && c.status !== 'PENDING'));
                  const isVisited = Boolean(
                    hasServerVisit || todayOrder || queuedVisit || queuedOrder,
                  );

                  let statusText = 'Pendiente';
                  let statusTone = 'bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong';
                  let statusIcon: 'clock' | 'check' | 'warn' | null = null;

                  if (queuedOrder) {
                    if (queuedOrder.syncStatus === 'NEEDS_REVIEW') {
                      statusText = 'Pedido por revisar';
                      statusTone = 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60';
                      statusIcon = 'warn';
                    } else {
                      statusText = `Con pedido · pendiente de enviar`;
                      statusTone = 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/60';
                      statusIcon = 'clock';
                    }
                  } else if (todayOrder) {
                    statusText = `Con pedido · ${todayOrder.orderNumber} · ${formatCordobas(todayOrder.total)}`;
                    statusTone = 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60';
                    statusIcon = 'check';
                  } else if (c.visit && c.visit.outcome === 'WITH_ORDER') {
                    statusText = 'Con pedido';
                    statusTone = 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60';
                    statusIcon = 'check';
                  } else if (!hasServerVisit && queuedVisit) {
                    statusText = 'Sin pedido · pendiente de enviar';
                    statusTone = 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/60';
                    statusIcon = 'clock';
                  } else if (c.visit && c.visit.outcome === 'NO_ORDER') {
                    const timeStr = formatVisitTime(c.visit.visitedAt);
                    statusText = `Sin pedido · ${formatNoOrderReason(c.visit.noOrderReason)}${
                      timeStr ? ` · ${timeStr}` : ''
                    }`;
                    statusTone = 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60';
                    statusIcon = 'check';
                  }

                  const hasOverdue = (c.creditSummary?.overdueCount ?? 0) > 0;

                  return (
                    <div
                      key={c.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedCustomer(c)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedCustomer(c);
                        }
                      }}
                      className="w-full text-left bg-nx-surface rounded-2xl border border-nx-border p-3.5 space-y-2 hover:border-nx-border-strong active:bg-nx-surface-2 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span
                            className={`w-7 h-7 rounded-lg text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                              isVisited
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                : 'bg-nx-surface-2 text-nx-ink'
                            }`}
                          >
                            {c.displayIndex}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-nx-ink leading-snug">
                              {c.name}
                            </p>
                            {c.contactName && (
                              <p className="text-xs text-nx-ink-2 mt-0.5 truncate">
                                {c.contactName}
                              </p>
                            )}
                            {(c.address || c.reference) && (
                              <p className="text-xs text-nx-ink-2 mt-0.5 line-clamp-2">
                                {c.address || c.reference}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/preventa/pedido/nuevo?customerId=${encodeURIComponent(c.id)}`);
                          }}
                          className="min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <ShoppingCartSimple size={15} weight="bold" />
                          <span>Pedido</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-nx-border">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${statusTone}`}
                        >
                          {statusIcon === 'clock' && <Clock size={12} weight="bold" />}
                          {statusIcon === 'check' && <CheckCircle size={12} weight="fill" />}
                          {statusIcon === 'warn' && <WarningCircle size={12} weight="fill" />}
                          <span>{statusText}</span>
                        </span>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {c.creditSummary && (
                            <>
                              <span className="text-xs font-semibold text-nx-ink">
                                Saldo: {formatCordobas(c.creditSummary.balance)}
                              </span>
                              {hasOverdue && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                                  <WarningCircle size={12} weight="fill" />
                                  <span>
                                    {c.creditSummary.overdueCount} vencida
                                    {c.creditSummary.overdueCount === 1 ? '' : 's'}
                                  </span>
                                </span>
                              )}
                            </>
                          )}
                          <CaretRight size={15} className="text-nx-ink-3 shrink-0" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Navegación inferior del vendedor */}
      <SellerMobileBottomNav
        pendingOrdersCount={pendingOrdersCount}
        needsReviewCount={needsReviewOrders.length}
      />

      {/* Ficha del cliente */}
      <SellerCustomerDetailSheet
        customer={selectedCustomer}
        queuedVisit={
          selectedCustomer ? queuedByCustomerId.get(selectedCustomer.id) || null : null
        }
        queuedOrder={
          selectedCustomer ? queuedOrderByCustomerId.get(selectedCustomer.id) || null : null
        }
        todayOrder={selectedCustomerTodayOrder}
        unfinishedDraft={selectedUnfinishedDraft}
        visitDate={selectedDate}
        requireGpsOnVisit={Boolean(settings?.requireGpsOnVisit)}
        onClose={() => setSelectedCustomer(null)}
        onStartOrder={(c) => {
          setSelectedCustomer(null);
          navigate(`/preventa/pedido/nuevo?customerId=${encodeURIComponent(c.id)}`);
        }}
        onDiscardDraft={(custId) => {
          discardDraft(businessId, userId, custId);
          setDraftVersion((v) => v + 1);
          toast('Borrador descartado');
        }}
        onReviewQueuedOrder={(qo) => {
          setSelectedCustomer(null);
          setResendError(null);
          setReviewingQueuedOrder(qo);
        }}
        onVisitRecorded={handleVisitRecorded}
        onVisitQueuedOffline={handleVisitQueuedOffline}
        onCustomerUpdated={handleCustomerUpdated}
      />

      {/* Buscador de clientes al tocar "Nuevo pedido" */}
      <SellerOrderCustomerPickerModal
        isOpen={isOrderPickerOpen}
        businessId={businessId}
        isOnline={isOnline}
        todayCustomers={routeCustomers}
        allowCreateCustomer={allowSellerCreateCustomers}
        onClose={() => setIsOrderPickerOpen(false)}
        onSelectCustomer={(custId) => {
          setIsOrderPickerOpen(false);
          navigate(`/preventa/pedido/nuevo?customerId=${encodeURIComponent(custId)}`);
        }}
        onCreateCustomer={() => {
          setIsOrderPickerOpen(false);
          setIsNewCustomerOpen(true);
        }}
      />

      {/* Hoja Cliente nuevo */}
      <SellerNewCustomerSheet
        isOpen={isNewCustomerOpen}
        onClose={() => setIsNewCustomerOpen(false)}
        onCreated={() => {
          queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
          queryClient.invalidateQueries({ queryKey: ['preventa', 'seller-search'] });
          queryClient.invalidateQueries({ queryKey: ['preventa', 'seller-all-customers'] });
        }}
        onStartOrder={(created) => {
          setIsNewCustomerOpen(false);
          navigate(`/preventa/pedido/nuevo?customerId=${encodeURIComponent(created.id)}`);
        }}
      />

      {/* Conflicto INSUFFICIENT_STOCK al sincronizar pedido offline */}
      <PreorderStockConflictModal
        isOpen={Boolean(reviewingQueuedOrder)}
        customerName={reviewingQueuedOrder?.customerName}
        conflictItems={reviewingQueuedOrder?.stockConflictItems || []}
        currentLines={reviewingQueuedOrder?.items || []}
        isSubmitting={isResendingQueued}
        errorMessage={resendError}
        onAdjustLine={(productId, presentationId, nextQty) => {
          if (!reviewingQueuedOrder) return;
          const nextItems = reviewingQueuedOrder.items.map((it) =>
            it.productId === productId && (it.presentationId ?? null) === presentationId
              ? {
                  ...it,
                  quantity: nextQty,
                  lineTotal: Math.round(nextQty * it.unitPrice * 100) / 100,
                }
              : it,
          );
          const nextTotal =
            Math.round(nextItems.reduce((a, b) => a + b.lineTotal, 0) * 100) / 100;
          const updated: QueuedPreorder = {
            ...reviewingQueuedOrder,
            items: nextItems,
            total: nextTotal,
          };
          setReviewingQueuedOrder(updated);
          setQueuedOrders(
            updateQueuedOrder(
              businessId,
              userId,
              reviewingQueuedOrder.clientRequestId,
              () => updated,
            ),
          );
        }}
        onRemoveLine={(productId, presentationId) => {
          if (!reviewingQueuedOrder) return;
          const nextItems = reviewingQueuedOrder.items.filter(
            (it) => !(it.productId === productId && (it.presentationId ?? null) === presentationId),
          );
          const nextTotal =
            Math.round(nextItems.reduce((a, b) => a + b.lineTotal, 0) * 100) / 100;
          const updated: QueuedPreorder = {
            ...reviewingQueuedOrder,
            items: nextItems,
            total: nextTotal,
          };
          setReviewingQueuedOrder(updated);
          setQueuedOrders(
            updateQueuedOrder(
              businessId,
              userId,
              reviewingQueuedOrder.clientRequestId,
              () => updated,
            ),
          );
        }}
        onResend={handleResendQueuedOrder}
        onClose={() => setReviewingQueuedOrder(null)}
      />
    </div>
  );
};
