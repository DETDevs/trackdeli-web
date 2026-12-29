import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Storefront,
  SignOut,
  CircleNotch,
  WifiSlash,
  CloudArrowUp,
  CaretRight,
  WarningCircle,
  X,
  PencilSimple,
  Prohibit,
  WhatsappLogo,
  ShareNetwork,
  FilePdf,
  Clock,
  Receipt,
  ArrowsClockwise,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  cancelPreventaOrder,
  createPreventaOrder,
  getPreventaOrderById,
  getPreventaOrders,
  type PreventaOrder,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { getSavedDraftForCustomer } from '../../store/preventaOrderDraft.store';
import {
  formatOfflinePendingSummary,
  readQueuedOrders,
  readQueuedVisits,
  removeQueuedOrder,
  syncQueuedNoOrderVisits,
  syncQueuedPreorders,
  updateQueuedOrder,
  type QueuedNoOrderVisit,
  type QueuedPreorder,
} from '../../store/preventaOfflineQueue.store';
import {
  addDaysToYmd,
  extractPreventaApiError,
  formatCordobas,
  formatHumanDateYmd,
  formatNotDeliveredReason,
  formatPaymentCondition,
  formatPreorderStatus,
  formatVisitTime,
  getManaguaTodayYmd,
  getPreorderStatusTone,
} from '../../utils/preventaFormatters';
import {
  buildPreorderWhatsAppUrl,
  ensurePreorderShareLink,
  sharePreorderPdfFile,
} from '../../utils/preorderReceiptHtml';
import { SellerMobileBottomNav } from '../../components/preventa/SellerMobileBottomNav';
import { SellerMySummaryCard } from '../../components/preventa/SellerMySummaryCard';
import { PreorderStockConflictModal } from '../../components/preventa/PreorderStockConflictModal';
import { PreorderPdfPreviewModal } from '../../components/preventa/PreorderPdfPreviewModal';

type DateRangeFilter = 'TODAY' | 'WEEK' | 'ALL';
type StatusFilter =
  | 'ALL'
  | 'RAISED'
  | 'PREPARING'
  | 'READY'
  | 'DELIVERED'
  | 'PARTIALLY_DELIVERED'
  | 'NOT_DELIVERED'
  | 'CANCELLED'
  | 'PENDING_SYNC';

const STATUS_CHIPS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'ALL', label: 'Todos' },
  { id: 'RAISED', label: 'Levantado' },
  { id: 'PREPARING', label: 'En preparación' },
  { id: 'READY', label: 'Listo' },
  { id: 'DELIVERED', label: 'Entregado' },
  { id: 'PARTIALLY_DELIVERED', label: 'Entregado parcial' },
  { id: 'NOT_DELIVERED', label: 'No entregado' },
  { id: 'CANCELLED', label: 'Cancelado' },
  { id: 'PENDING_SYNC', label: 'Pendiente de enviar' },
];

function fmtQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
}

function formatShortageDateTime(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('es-NI', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Managua',
  }).format(dt);
}

export const PreventaMisPedidosPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const businessId = user?.businessId || '';
  const userId = user?.id || '';
  const businessName = (user as any)?.business?.name || 'Tu negocio';

  const [rangeFilter, setRangeFilter] = useState<DateRangeFilter>('TODAY');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [queuedOrders, setQueuedOrders] = useState<QueuedPreorder[]>(() =>
    readQueuedOrders(businessId, userId),
  );
  const [queuedVisits, setQueuedVisits] = useState<QueuedNoOrderVisit[]>(() =>
    readQueuedVisits(businessId, userId),
  );
  const [isSyncing, setIsSyncing] = useState(false);

  // Detalle de pedido servidor
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [isCancelPromptOpen, setIsCancelPromptOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [previewOrder, setPreviewOrder] = useState<PreventaOrder | null>(null);
  const [repeatDraftConfirm, setRepeatDraftConfirm] = useState<{
    order: PreventaOrder;
    draftItemsCount: number;
  } | null>(null);

  // Revisión de pedido local en conflicto (INSUFFICIENT_STOCK)
  const [reviewingQueued, setReviewingQueued] = useState<QueuedPreorder | null>(null);
  const [isResendingQueued, setIsResendingQueued] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  useEffect(() => {
    setQueuedOrders(readQueuedOrders(businessId, userId));
    setQueuedVisits(readQueuedVisits(businessId, userId));
  }, [businessId, userId]);

  const dateBounds = useMemo(() => {
    const today = getManaguaTodayYmd();
    if (rangeFilter === 'TODAY') {
      return {
        from: `${today}T00:00:00-06:00`,
        to: `${today}T23:59:59-06:00`,
      };
    }
    if (rangeFilter === 'WEEK') {
      const startWeek = addDaysToYmd(today, -6);
      return {
        from: `${startWeek}T00:00:00-06:00`,
        to: `${today}T23:59:59-06:00`,
      };
    }
    return { from: undefined, to: undefined };
  }, [rangeFilter]);

  const {
    data: ordersData,
    isLoading: isLoadingOrders,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: ['preventa', 'orders', businessId, rangeFilter, statusFilter],
    queryFn: () =>
      getPreventaOrders({
        status:
          statusFilter !== 'ALL' && statusFilter !== 'PENDING_SYNC'
            ? statusFilter
            : undefined,
        from: dateBounds.from,
        to: dateBounds.to,
        limit: 50,
      }),
    enabled: Boolean(businessId && statusFilter !== 'PENDING_SYNC' && isOnline),
    staleTime: 10000,
    retry: false,
  });

  const {
    data: fetchedOrderDetail,
    isLoading: isLoadingDetail,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['preventa', 'order', selectedOrderId],
    queryFn: () => getPreventaOrderById(selectedOrderId!),
    enabled: Boolean(selectedOrderId && isOnline),
    staleTime: 0,
    retry: false,
  });

  const orderDetail =
    fetchedOrderDetail ??
    (selectedOrderId
      ? ordersData?.items?.find((o) => o.id === selectedOrderId)
      : undefined);

  const flushQueues = useCallback(async () => {
    if (!businessId || !userId) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const currentOrders = readQueuedOrders(businessId, userId);
    const currentVisits = readQueuedVisits(businessId, userId);
    const hasPendingOrders = currentOrders.some((o) => o.syncStatus === 'PENDING');
    if (!hasPendingOrders && currentVisits.length === 0) return;

    setIsSyncing(true);
    try {
      const [visitsRes, ordersRes] = await Promise.all([
        syncQueuedNoOrderVisits(businessId, userId),
        syncQueuedPreorders(businessId, userId),
      ]);
      setQueuedVisits(visitsRes.remaining);
      setQueuedOrders(ordersRes.remaining);

      if (ordersRes.syncedOrders.length > 0) {
        const nums = ordersRes.syncedOrders.map((o) => o.orderNumber).join(', ');
        toast.success(
          ordersRes.syncedOrders.length === 1
            ? `Pedido ${nums} enviado`
            : `Pedidos enviados: ${nums}`,
        );
        queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
        queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
        refetchOrders();
      }
      if (ordersRes.conflictOrders.length > 0) {
        const firstConflict = ordersRes.conflictOrders[0];
        if (firstConflict.stockConflictItems && firstConflict.stockConflictItems.length > 0) {
          setReviewingQueued(firstConflict);
        } else if (firstConflict.lastErrorMessage) {
          toast.error(firstConflict.lastErrorMessage);
        }
      }
    } finally {
      setIsSyncing(false);
    }
  }, [businessId, userId, queryClient, refetchOrders]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      flushQueues();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if (typeof navigator === 'undefined' || navigator.onLine) {
      flushQueues();
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushQueues]);

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      cancelPreventaOrder(id, reason),
    onSuccess: (cancelled) => {
      toast.success(`Pedido ${cancelled.orderNumber} cancelado`);
      setIsCancelPromptOpen(false);
      setCancelReason('');
      queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'order', cancelled.id] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
      refetchOrders();
      refetchDetail();
    },
    onError: (err: any) => {
      const code = err?.response?.data?.code;
      const msg = extractPreventaApiError(err, 'No se pudo cancelar el pedido.');
      toast.error(msg);
      if (code === 'PREORDER_LOCKED') {
        setIsCancelPromptOpen(false);
        queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
        refetchOrders();
        refetchDetail();
      }
    },
  });

  const handleConfirmCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderDetail) return;
    const ok = window.confirm(
      `¿Confirmás cancelar el pedido ${orderDetail.orderNumber}? Se liberarán las existencias reservadas.`,
    );
    if (!ok) return;
    cancelMutation.mutate({
      id: orderDetail.id,
      reason: cancelReason.trim() || undefined,
    });
  };

  // Reenvío de un pedido local tras ajustar conflicto de stock (mismo clientRequestId)
  const handleResendQueuedOrder = async () => {
    if (!reviewingQueued) return;
    setResendError(null);
    setIsResendingQueued(true);
    try {
      const created = await createPreventaOrder({
        clientRequestId: reviewingQueued.clientRequestId,
        customerId: reviewingQueued.customerId,
        deliveryDate: reviewingQueued.deliveryDate,
        paymentCondition: reviewingQueued.paymentCondition,
        notes: reviewingQueued.notes,
        latitude: reviewingQueued.latitude,
        longitude: reviewingQueued.longitude,
        items: reviewingQueued.items.map((it) => ({
          productId: it.productId,
          presentationId: it.presentationId,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
        })),
      });
      const nextQueue = removeQueuedOrder(
        businessId,
        userId,
        reviewingQueued.clientRequestId,
      );
      setQueuedOrders(nextQueue);
      setReviewingQueued(null);
      toast.success(`Pedido ${created.orderNumber} enviado`);
      queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
      refetchOrders();
    } catch (err: any) {
      const data = err?.response?.data || {};
      if (data.code === 'INSUFFICIENT_STOCK' && Array.isArray(data.items)) {
        const updated = {
          ...reviewingQueued,
          stockConflictItems: data.items,
          lastErrorCode: data.code,
          lastErrorMessage: data.message,
        };
        setReviewingQueued(updated);
        setQueuedOrders(
          updateQueuedOrder(businessId, userId, reviewingQueued.clientRequestId, () => updated),
        );
      } else {
        const msg = extractPreventaApiError(err, 'No se pudo enviar el pedido.');
        setResendError(msg);
        if (data.code === 'INVALID_PRODUCT' || data.code === 'INVALID_PRESENTATION') {
          const updated = {
            ...reviewingQueued,
            syncStatus: 'NEEDS_REVIEW' as const,
            stockConflictItems: undefined,
            lastErrorCode: data.code,
            lastErrorMessage: msg,
          };
          setQueuedOrders(
            updateQueuedOrder(businessId, userId, reviewingQueued.clientRequestId, () => updated),
          );
          setReviewingQueued(null);
          toast.error(msg);
        }
      }
    } finally {
      setIsResendingQueued(false);
    }
  };

  const handleShareWhatsApp = async (order: PreventaOrder) => {
    let url: string | null = null;
    try {
      const link = await ensurePreorderShareLink(order, { name: businessName });
      url = link.url;
    } catch {
      // Fallback sin enlace
    }
    window.open(buildPreorderWhatsAppUrl(order, businessName, url), '_blank', 'noopener,noreferrer');
  };

  const handleSharePdf = async (order: PreventaOrder) => {
    try {
      const res = await sharePreorderPdfFile(order, { name: businessName });
      if (res.downloaded) toast.success('PDF descargado');
    } catch {
      toast.error('No se pudo generar el PDF.');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const pendingOrdersCount = queuedOrders.filter((o) => o.syncStatus === 'PENDING').length;
  const needsReviewCount = queuedOrders.filter((o) => o.syncStatus === 'NEEDS_REVIEW').length;
  const offlineBannerText = formatOfflinePendingSummary(
    pendingOrdersCount,
    queuedVisits.length,
    isOnline,
  );

  const visibleQueuedOrders =
    statusFilter === 'ALL' || statusFilter === 'PENDING_SYNC' ? queuedOrders : [];
  const serverOrders = statusFilter === 'PENDING_SYNC' ? [] : ordersData?.items || [];

  return (
    <div className="min-h-[100dvh] bg-nx-bg flex flex-col pb-24">
      {/* Encabezado fijo + banner sin conexión */}
      <div className="sticky top-0 z-30 shrink-0">
        <header className="bg-nx-surface border-b border-nx-border-strong px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center shrink-0">
              <Storefront size={18} weight="bold" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-nx-ink truncate leading-tight">
                Mis pedidos
              </p>
              <p className="text-xs text-nx-ink-2 truncate leading-tight mt-0.5">
                {businessName} · {user?.name || 'Vendedor'}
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
                {isSyncing ? 'Enviando pedidos pendientes…' : offlineBannerText}
              </span>
            </div>
            {isOnline && !isSyncing && pendingOrdersCount > 0 && (
              <button
                type="button"
                onClick={flushQueues}
                className="min-h-[36px] px-2.5 rounded-lg bg-blue-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Enviar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Cuerpo */}
      <main className="flex-1 px-3.5 py-3.5 flex flex-col gap-3 max-w-md w-full mx-auto">
        {/* Tarjeta Mi resumen (Hoy / Esta semana / Este mes) */}
        <SellerMySummaryCard
          businessId={businessId}
          userId={userId}
          isOnline={isOnline}
        />

        {/* Filtros de período: Hoy / Esta semana / Todos */}
        <div className="grid grid-cols-3 gap-1.5 bg-nx-surface-2 p-1 rounded-xl border border-nx-border">
          {(
            [
              { id: 'TODAY', label: 'Hoy' },
              { id: 'WEEK', label: 'Esta semana' },
              { id: 'ALL', label: 'Todos' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRangeFilter(r.id)}
              className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                rangeFilter === r.id
                  ? 'bg-nx-surface text-nx-ink shadow-2xs border border-nx-border'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Chips por estado */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {STATUS_CHIPS.map((chip) => {
            const active = statusFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                    : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Pedidos locales (Pendiente de enviar / Revisar) */}
        {visibleQueuedOrders.length > 0 && (
          <div className="space-y-2.5">
            {visibleQueuedOrders.map((qo) => {
              const needsReview = qo.syncStatus === 'NEEDS_REVIEW';
              return (
                <div
                  key={qo.clientRequestId}
                  className={`bg-nx-surface rounded-2xl border p-3.5 space-y-2.5 ${
                    needsReview ? 'border-red-300 dark:border-red-800/60 bg-red-50/30 dark:bg-red-950/40' : 'border-amber-200 dark:border-amber-800/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-nx-ink">
                          {qo.customerName}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${getPreorderStatusTone(
                            needsReview ? 'NEEDS_REVIEW' : 'PENDING_SYNC',
                          )}`}
                        >
                          {needsReview ? (
                            <WarningCircle size={12} weight="fill" />
                          ) : (
                            <Clock size={12} weight="bold" />
                          )}
                          <span>{needsReview ? 'Revisar' : 'Pendiente de enviar'}</span>
                        </span>
                      </div>
                      <p className="text-xs text-nx-ink-2 mt-0.5">
                        Entrega: {formatHumanDateYmd(qo.deliveryDate)} · {qo.items.length}{' '}
                        {qo.items.length === 1 ? 'producto' : 'productos'}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-nx-ink shrink-0">
                      {formatCordobas(qo.total)}
                    </span>
                  </div>

                  {needsReview && qo.lastErrorMessage && (
                    <p className="text-xs font-medium text-red-700 dark:text-red-300">{qo.lastErrorMessage}</p>
                  )}

                  {needsReview && (
                    <div className="flex items-center gap-2 pt-1">
                      {qo.stockConflictItems && qo.stockConflictItems.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setResendError(null);
                            setReviewingQueued(qo);
                          }}
                          className="flex-1 min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
                        >
                          Revisar y ajustar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/preventa/pedido/nuevo?customerId=${encodeURIComponent(qo.customerId)}&queuedId=${encodeURIComponent(qo.clientRequestId)}`,
                            )
                          }
                          className="flex-1 min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
                        >
                          Editar pedido
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const ok = window.confirm('¿Descartar este pedido pendiente?');
                          if (!ok) return;
                          setQueuedOrders(
                            removeQueuedOrder(businessId, userId, qo.clientRequestId),
                          );
                        }}
                        className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pedidos del servidor */}
        {isLoadingOrders && statusFilter !== 'PENDING_SYNC' ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-8 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
            <CircleNotch size={18} className="animate-spin" />
            <span>Cargando tus pedidos…</span>
          </div>
        ) : serverOrders.length === 0 && visibleQueuedOrders.length === 0 ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-8 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center mx-auto">
              <Receipt size={22} />
            </div>
            <p className="text-sm font-semibold text-nx-ink">No hay pedidos en este filtro</p>
            <p className="text-xs text-nx-ink-2">
              Los pedidos que levantés desde tu ruta van a aparecer aquí.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {serverOrders.map((order) => {
              const hasAdjustments = Boolean(
                order.hasAdjustments ||
                  order.items.some((it) => Number(it.preparedQty) < Number(it.orderedQty)),
              );
              const showDeliveredTotal =
                (order.status === 'DELIVERED' || order.status === 'PARTIALLY_DELIVERED') &&
                order.deliveredTotal !== null;
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => {
                    setIsCancelPromptOpen(false);
                    setCancelReason('');
                    setRepeatDraftConfirm(null);
                    setSelectedOrderId(order.id);
                  }}
                  className="w-full text-left bg-nx-surface rounded-2xl border border-nx-border p-3.5 space-y-2 hover:border-nx-border-strong active:bg-nx-surface-2 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-nx-ink">{order.orderNumber}</span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${getPreorderStatusTone(
                            order.status,
                          )}`}
                        >
                          {formatPreorderStatus(order.status)}
                        </span>
                        {hasAdjustments && (
                          <span
                            data-testid={`seller-order-adjusted-${order.id}`}
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60"
                          >
                            Ajustado por bodega
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-nx-ink-2 truncate mt-0.5">
                        {order.customer?.name || 'Cliente'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <div className="text-right">
                        <span className="block text-sm font-bold text-nx-ink">
                          {formatCordobas(showDeliveredTotal ? order.deliveredTotal : order.total)}
                        </span>
                        {showDeliveredTotal && order.deliveredTotal !== order.total && (
                          <span className="block text-xs text-nx-ink-2">
                            Pedido: {formatCordobas(order.total)}
                          </span>
                        )}
                      </div>
                      <CaretRight size={16} className="text-nx-ink-3" />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-nx-ink-2 pt-1 border-t border-nx-border">
                    <span>Entrega: {formatHumanDateYmd(order.deliveryDate)}</span>
                    <span>{formatPaymentCondition(order.paymentCondition)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Navegación inferior del vendedor */}
      <SellerMobileBottomNav
        pendingOrdersCount={pendingOrdersCount}
        needsReviewCount={needsReviewCount}
      />

      {/* Hoja de detalle de pedido */}
      {selectedOrderId && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Detalle del pedido"
        >
          <div className="bg-nx-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3.5 border-b border-nx-border flex items-start justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-nx-ink">
                    {orderDetail?.orderNumber || 'Pedido'}
                  </h2>
                  {orderDetail && (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${getPreorderStatusTone(
                        orderDetail.status,
                      )}`}
                    >
                      {formatPreorderStatus(orderDetail.status)}
                    </span>
                  )}
                  {orderDetail &&
                    (orderDetail.hasAdjustments ||
                      orderDetail.items.some(
                        (it) => Number(it.preparedQty) < Number(it.orderedQty),
                      )) && (
                      <span
                        data-testid="seller-detail-adjusted-badge"
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60"
                      >
                        Ajustado por bodega
                      </span>
                    )}
                </div>
                {orderDetail?.customer?.name && (
                  <p className="text-xs text-nx-ink-2 truncate mt-0.5">
                    {orderDetail.customer.name}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                aria-label="Cerrar detalle"
                className="min-h-[44px] min-w-[44px] -mr-2 -my-1.5 flex items-center justify-center rounded-xl text-nx-ink-2 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {!orderDetail ? (
                <div className="p-8 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
                  {isLoadingDetail ? (
                    <>
                      <CircleNotch size={18} className="animate-spin" />
                      <span>Cargando detalle…</span>
                    </>
                  ) : (
                    <span>Sin conexión para cargar el detalle de este pedido.</span>
                  )}
                </div>
              ) : (
                <>
                  {/* Resumen */}
                  <div className="bg-nx-surface-2 rounded-2xl border border-nx-border p-3.5 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-nx-ink-2">Total del pedido</span>
                      <span className="text-sm font-bold text-nx-ink">
                        {formatCordobas(orderDetail.total)}
                      </span>
                    </div>
                    {(orderDetail.status === 'DELIVERED' ||
                      orderDetail.status === 'PARTIALLY_DELIVERED') &&
                      orderDetail.deliveredTotal !== null && (
                        <div className="flex justify-between">
                          <span className="text-emerald-700 dark:text-emerald-300 font-semibold">Total entregado</span>
                          <span className="text-sm font-bold text-emerald-800 dark:text-emerald-200">
                            {formatCordobas(orderDetail.deliveredTotal)}
                          </span>
                        </div>
                      )}
                    <div className="flex justify-between">
                      <span className="text-nx-ink-2">Fecha de entrega</span>
                      <span className="font-semibold text-nx-ink">
                        {formatHumanDateYmd(orderDetail.deliveryDate)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-nx-ink-2">Condición</span>
                      <span className="font-semibold text-nx-ink">
                        {formatPaymentCondition(orderDetail.paymentCondition)}
                      </span>
                    </div>
                    {orderDetail.notes && (
                      <div className="pt-1.5 border-t border-nx-border text-nx-ink-2">
                        <span className="font-semibold">Notas: </span>
                        {orderDetail.notes}
                      </div>
                    )}
                    {orderDetail.cancelReason && (
                      <div className="pt-1.5 border-t border-nx-border text-red-700 dark:text-red-300">
                        <span className="font-semibold">Motivo de cancelación: </span>
                        {orderDetail.cancelReason}
                      </div>
                    )}
                    {orderDetail.notDeliveredReason && (
                      <div className="pt-1.5 border-t border-nx-border text-red-700 dark:text-red-300">
                        <span className="font-semibold">No entregado: </span>
                        {formatNotDeliveredReason(orderDetail.notDeliveredReason)}
                      </div>
                    )}
                  </div>

                  {/* Ajustes de bodega */}
                  {(orderDetail.hasAdjustments ||
                    orderDetail.items.some(
                      (it) => Number(it.preparedQty) < Number(it.orderedQty),
                    )) && (
                    <div
                      data-testid="seller-detail-adjustments"
                      className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-3.5 space-y-1.5 text-xs text-amber-900 dark:text-amber-200"
                    >
                      <p className="font-bold flex items-center gap-1.5">
                        <WarningCircle
                          size={16}
                          weight="fill"
                          className="text-amber-600 dark:text-amber-300 shrink-0"
                        />
                        <span>Ajustado por bodega</span>
                      </p>
                      {(orderDetail.shortageByName || orderDetail.shortageAt) && (
                        <p className="text-xs text-amber-800 dark:text-amber-200">
                          {orderDetail.shortageByName
                            ? `Por ${orderDetail.shortageByName}`
                            : 'Registrado por bodega'}
                          {orderDetail.shortageAt
                            ? ` · ${formatShortageDateTime(orderDetail.shortageAt)}`
                            : ''}
                        </p>
                      )}
                      <ul className="space-y-1 pt-0.5">
                        {orderDetail.items
                          .filter(
                            (it) =>
                              Number(it.preparedQty) < Number(it.orderedQty) ||
                              Boolean(it.shortageReason) ||
                              Boolean(it.shortageAt),
                          )
                          .map((it) => {
                            const isZero = Number(it.preparedQty) <= 0;
                            const isPartial =
                              !isZero && Number(it.preparedQty) < Number(it.orderedQty);
                            return (
                              <li key={it.id} className="font-medium leading-snug">
                                <span className="font-semibold">{it.productName}:</span>{' '}
                                {isZero
                                  ? `no sale (pediste ${fmtQty(it.orderedQty)})`
                                  : isPartial
                                    ? `pediste ${fmtQty(it.orderedQty)}, salen ${fmtQty(it.preparedQty)}`
                                    : `cantidad restaurada a ${fmtQty(it.preparedQty)}`}
                                {it.shortageReason ? ` · ${it.shortageReason}` : ''}
                                {it.shortageByName || it.shortageAt ? (
                                  <span className="block text-amber-800/90 dark:text-amber-300/90 font-normal">
                                    {it.shortageByName ? `Por ${it.shortageByName}` : ''}
                                    {it.shortageByName && it.shortageAt ? ' · ' : ''}
                                    {formatShortageDateTime(it.shortageAt)}
                                  </span>
                                ) : null}
                              </li>
                            );
                          })}
                      </ul>
                    </div>
                  )}

                  {/* Líneas */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-nx-ink-2">
                      Productos ({orderDetail.items.length})
                    </h3>
                    <div className="bg-nx-surface rounded-2xl border border-nx-border-strong divide-y divide-nx-border">
                      {orderDetail.items.map((it) => {
                        const prepQty = Number(it.preparedQty);
                        const bonusQty = Number(it.bonusQty || 0);
                        const totalOut = Math.round((prepQty + bonusQty) * 1000) / 1000;
                        const delBonusQty = Number(it.deliveredBonusQty ?? 0);
                        const isZero = totalOut <= 0;
                        const hasShortage = !isZero && totalOut < Number(it.orderedQty);
                        const isOverDispatched = totalOut > Number(it.orderedQty) + 0.0001;
                        return (
                          <div
                            key={it.id}
                            className={`p-3 flex items-start justify-between gap-2 text-xs ${
                              isZero ? 'bg-nx-surface-2/60' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p
                                  className={`font-semibold ${
                                    isZero ? 'line-through text-nx-ink-2' : 'text-nx-ink'
                                  }`}
                                >
                                  {it.productName}
                                </p>
                                {isZero && (
                                  <span className="px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 font-semibold">
                                    No sale
                                  </span>
                                )}
                                {bonusQty > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold">
                                    Regalía: {fmtQty(bonusQty)} (C$ 0.00)
                                  </span>
                                )}
                              </div>
                              <p className="text-nx-ink-2 mt-0.5">
                                Pedido: {fmtQty(it.orderedQty)} · Despachado: {fmtQty(totalOut)} {it.unitName} · {formatCordobas(it.unitPrice)}
                              </p>
                              {hasShortage && (
                                <p className="text-amber-700 dark:text-amber-300 font-medium mt-0.5">
                                  {isZero
                                    ? `No sale (pediste ${fmtQty(it.orderedQty)})`
                                    : `Pediste ${fmtQty(it.orderedQty)}, salen ${fmtQty(prepQty)}`}
                                  {it.shortageReason ? ` · ${it.shortageReason}` : ''}
                                </p>
                              )}
                              {isOverDispatched && (
                                <p className="text-emerald-700 dark:text-emerald-300 font-medium mt-0.5">
                                  {bonusQty > 0
                                    ? `${fmtQty(prepQty)} cobradas + ${fmtQty(bonusQty)} regalía a C$ 0.00`
                                    : `${fmtQty(prepQty)} cobradas`}
                                  {it.shortageReason ? ` · ${it.shortageReason}` : ''}
                                </p>
                              )}
                              {it.deliveredQty !== null && (
                                <p className="text-emerald-700 dark:text-emerald-300 font-medium mt-0.5">
                                  Entregado: {fmtQty(Math.round((Number(it.deliveredQty) + delBonusQty) * 1000) / 1000)} {it.unitName}
                                  {delBonusQty > 0 ? ` (${fmtQty(delBonusQty)} regalía)` : ''}
                                </p>
                              )}
                            </div>
                            <span className="font-bold text-nx-ink shrink-0">
                              {formatCordobas(isZero ? 0 : it.lineTotal)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Historial de eventos */}
                  {orderDetail.events && orderDetail.events.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-nx-ink-2">Historial</h3>
                      <div className="bg-nx-surface-2 rounded-2xl border border-nx-border p-3 space-y-2.5">
                        {orderDetail.events.map((ev) => (
                          <div key={ev.id} className="text-xs space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-nx-ink">
                                {formatPreorderStatus(ev.toStatus)}
                              </span>
                              <span className="text-nx-ink-2">
                                {formatVisitTime(ev.createdAt)}
                              </span>
                            </div>
                            <p className="text-nx-ink-2">
                              {ev.note || 'Actualización'} · {ev.actorName}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Compartir (si no está cancelado) */}
                  {orderDetail.status !== 'CANCELLED' && (
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleShareWhatsApp(orderDetail)}
                        className="min-h-[44px] px-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex flex-col items-center justify-center gap-0.5 py-2 cursor-pointer"
                      >
                        <WhatsappLogo size={17} weight="fill" />
                        <span>WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSharePdf(orderDetail)}
                        className="min-h-[44px] px-2 rounded-xl border border-nx-border-strong bg-nx-surface text-nx-ink text-xs font-semibold inline-flex flex-col items-center justify-center gap-0.5 py-2 cursor-pointer"
                      >
                        <ShareNetwork size={17} weight="bold" />
                        <span>Compartir PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewOrder(orderDetail)}
                        className="min-h-[44px] px-2 rounded-xl border border-nx-border-strong bg-nx-surface text-nx-ink text-xs font-semibold inline-flex flex-col items-center justify-center gap-0.5 py-2 cursor-pointer"
                      >
                        <FilePdf size={17} />
                        <span>Ver PDF</span>
                      </button>
                    </div>
                  )}

                  {/* Repetir pedido (disponible en cualquier estado, requiere conexión) */}
                  {!isCancelPromptOpen && (
                    <div className="space-y-2 pt-1">
                      {repeatDraftConfirm && (
                        <div
                          role="alertdialog"
                          data-testid="repeat-draft-confirm"
                          className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 space-y-2.5 text-xs text-amber-950 dark:text-amber-200"
                        >
                          <p className="font-semibold leading-snug">
                            Tenés un pedido sin terminar para{' '}
                            {repeatDraftConfirm.order.customer?.name || 'este cliente'} (
                            {repeatDraftConfirm.draftItemsCount}{' '}
                            {repeatDraftConfirm.draftItemsCount === 1
                              ? 'producto'
                              : 'productos'}
                            ). ¿Querés reemplazarlo con los productos de{' '}
                            {repeatDraftConfirm.order.orderNumber}?
                          </p>
                          <p className="text-amber-800 dark:text-amber-300">
                            Si salís sin editar ni confirmar, tu borrador actual se conserva.
                          </p>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setRepeatDraftConfirm(null)}
                              className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-nx-ink text-xs font-semibold cursor-pointer"
                            >
                              Conservar borrador
                            </button>
                            <button
                              type="button"
                              data-testid="confirm-replace-draft-btn"
                              onClick={() => {
                                const ord = repeatDraftConfirm.order;
                                setRepeatDraftConfirm(null);
                                setSelectedOrderId(null);
                                navigate(
                                  `/preventa/pedido/nuevo?customerId=${encodeURIComponent(ord.customerId)}&repeatOrderId=${encodeURIComponent(ord.id)}&replaceDraft=1`,
                                );
                              }}
                              className="min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
                            >
                              Reemplazar borrador
                            </button>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        data-testid="repeat-order-btn"
                        disabled={!isOnline}
                        onClick={() => {
                          if (!isOnline) return;
                          const existingDraft = getSavedDraftForCustomer(
                            businessId,
                            userId,
                            orderDetail.customerId,
                          );
                          if (
                            existingDraft &&
                            existingDraft.items.length > 0 &&
                            !existingDraft.editingOrderId
                          ) {
                            setRepeatDraftConfirm({
                              order: orderDetail,
                              draftItemsCount: existingDraft.items.length,
                            });
                            return;
                          }
                          setSelectedOrderId(null);
                          navigate(
                            `/preventa/pedido/nuevo?customerId=${encodeURIComponent(orderDetail.customerId)}&repeatOrderId=${encodeURIComponent(orderDetail.id)}`,
                          );
                        }}
                        className="w-full min-h-[48px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 disabled:opacity-45 disabled:cursor-not-allowed text-nx-ink text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ArrowsClockwise size={16} weight="bold" />
                        <span>Repetir pedido</span>
                      </button>

                      {!isOnline && (
                        <p
                          data-testid="repeat-order-offline-hint"
                          className="text-xs text-amber-800 dark:text-amber-300 flex items-center gap-1.5"
                        >
                          <WifiSlash size={14} weight="bold" className="shrink-0" />
                          <span>Necesitás conexión a internet para repetir un pedido.</span>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Editar / Cancelar SOLO si está "Levantado" (RAISED) */}
                  {orderDetail.status === 'RAISED' && !isCancelPromptOpen && (() => {
                    const lockedByWarehouse = Boolean(
                      orderDetail.hasAdjustments ||
                        orderDetail.items.some(
                          (it) => Number(it.preparedQty) < Number(it.orderedQty),
                        ),
                    );
                    return (
                      <div className="space-y-2 pt-1">
                        {lockedByWarehouse && (
                          <div
                            data-testid="seller-edit-locked-notice"
                            className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
                          >
                            <WarningCircle
                              size={16}
                              weight="fill"
                              className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5"
                            />
                            <span>
                              Este pedido ya fue ajustado por bodega y no se puede editar. Si
                              necesitás otro ajuste, pedilo al encargado.
                            </span>
                          </div>
                        )}

                        <div
                          className={
                            lockedByWarehouse ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'
                          }
                        >
                          {!lockedByWarehouse && (
                            <button
                              type="button"
                              data-testid="seller-edit-order-btn"
                              disabled={!isOnline}
                              onClick={() => {
                                setSelectedOrderId(null);
                                navigate(`/preventa/pedido/nuevo?editOrderId=${orderDetail.id}`);
                              }}
                              className="min-h-[48px] px-3 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <PencilSimple size={16} weight="bold" />
                              <span>Editar</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setIsCancelPromptOpen(true)}
                            className="min-h-[48px] px-3 rounded-xl border border-red-200 dark:border-red-800/60 bg-nx-surface hover:bg-red-50 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Prohibit size={16} weight="bold" />
                            <span>Cancelar pedido</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {orderDetail.status === 'RAISED' && isCancelPromptOpen && (
                    <form
                      onSubmit={handleConfirmCancel}
                      className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 space-y-3"
                    >
                      <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                        ¿Por qué cancelás {orderDetail.orderNumber}?
                      </p>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Ej.: El cliente pidió anularlo…"
                        className="w-full px-3 py-2 rounded-xl border border-red-200 dark:border-red-800/60 bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-red-600 resize-none"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setIsCancelPromptOpen(false)}
                          className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink-2 cursor-pointer"
                        >
                          Volver
                        </button>
                        <button
                          type="submit"
                          disabled={cancelMutation.isPending}
                          className="min-h-[44px] px-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {cancelMutation.isPending && (
                            <CircleNotch size={14} className="animate-spin" />
                          )}
                          <span>Confirmar cancelación</span>
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Conflicto INSUFFICIENT_STOCK para pedidos locales al volver la señal */}
      <PreorderStockConflictModal
        isOpen={Boolean(reviewingQueued)}
        customerName={reviewingQueued?.customerName}
        conflictItems={reviewingQueued?.stockConflictItems || []}
        currentLines={reviewingQueued?.items || []}
        isSubmitting={isResendingQueued}
        errorMessage={resendError}
        onAdjustLine={(productId, presentationId, nextQty) => {
          if (!reviewingQueued) return;
          const nextItems = reviewingQueued.items.map((it) =>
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
            ...reviewingQueued,
            items: nextItems,
            total: nextTotal,
          };
          setReviewingQueued(updated);
          setQueuedOrders(
            updateQueuedOrder(businessId, userId, reviewingQueued.clientRequestId, () => updated),
          );
        }}
        onRemoveLine={(productId, presentationId) => {
          if (!reviewingQueued) return;
          const nextItems = reviewingQueued.items.filter(
            (it) => !(it.productId === productId && (it.presentationId ?? null) === presentationId),
          );
          const nextTotal =
            Math.round(nextItems.reduce((a, b) => a + b.lineTotal, 0) * 100) / 100;
          const updated: QueuedPreorder = {
            ...reviewingQueued,
            items: nextItems,
            total: nextTotal,
          };
          setReviewingQueued(updated);
          setQueuedOrders(
            updateQueuedOrder(businessId, userId, reviewingQueued.clientRequestId, () => updated),
          );
        }}
        onResend={handleResendQueuedOrder}
        onClose={() => setReviewingQueued(null)}
      />

      <PreorderPdfPreviewModal
        isOpen={Boolean(previewOrder)}
        order={previewOrder}
        business={{ name: businessName }}
        onClose={() => setPreviewOrder(null)}
      />
    </div>
  );
};
