import {
  createPreventaNoOrderVisit,
  createPreventaOrder,
  type MyRouteResponse,
  type PreorderInsufficientStockItem,
  type PreventaNoOrderReason,
  type PreventaOrder,
  type PreventaPaymentCondition,
} from 'api-client';

export interface QueuedNoOrderVisit {
  clientRequestId: string;
  customerId: string;
  customerName: string;
  visitDate: string;
  noOrderReason: PreventaNoOrderReason;
  noOrderNotes: string | null;
  latitude: number | null;
  longitude: number | null;
  queuedAt: string;
}

export interface QueuedPreorderItem {
  productId: string;
  presentationId: string | null;
  productName: string;
  unitName: string;
  unitsPerPresentation: number;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface QueuedPreorder {
  clientRequestId: string;
  customerId: string;
  customerName: string;
  customerPhone?: string | null;
  customerAddress?: string | null;
  deliveryDate: string;
  paymentCondition: PreventaPaymentCondition;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
  items: QueuedPreorderItem[];
  total: number;
  queuedAt: string;
  syncStatus: 'PENDING' | 'NEEDS_REVIEW';
  stockConflictItems?: PreorderInsufficientStockItem[];
  lastErrorCode?: string | null;
  lastErrorMessage?: string | null;
}

const QUEUE_PREFIX = 'trackdeli_preventa_offline_visits_v1';
const ORDER_QUEUE_PREFIX = 'trackdeli_preventa_offline_orders_v1';
const ROUTE_CACHE_PREFIX = 'trackdeli_preventa_route_cache_v1';

const activeSyncLocks = new Map<string, Promise<SyncVisitsResult>>();
const activeOrderSyncLocks = new Map<string, Promise<SyncOrdersResult>>();

export interface SyncVisitsResult {
  synced: number;
  failed: number;
  remaining: QueuedNoOrderVisit[];
}

export interface SyncOrdersResult {
  syncedOrders: PreventaOrder[];
  conflictOrders: QueuedPreorder[];
  remaining: QueuedPreorder[];
}

function getQueueKey(businessId: string, userId: string): string {
  return `${QUEUE_PREFIX}:${businessId}:${userId}`;
}

function getOrderQueueKey(businessId: string, userId: string): string {
  return `${ORDER_QUEUE_PREFIX}:${businessId}:${userId}`;
}

function getRouteCacheKey(businessId: string, userId: string, date: string): string {
  return `${ROUTE_CACHE_PREFIX}:${businessId}:${userId}:${date}`;
}

export function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function isNetworkLikeError(err: any): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  if (!err) return false;
  if (!err.response) return true;
  const code = String(err.code || '');
  return code === 'ERR_NETWORK' || code === 'ECONNABORTED';
}

export function readQueuedVisits(businessId: string, userId: string): QueuedNoOrderVisit[] {
  if (!businessId || !userId) return [];
  try {
    const raw = localStorage.getItem(getQueueKey(businessId, userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueuedVisits(
  businessId: string,
  userId: string,
  items: QueuedNoOrderVisit[],
): void {
  if (!businessId || !userId) return;
  try {
    localStorage.setItem(getQueueKey(businessId, userId), JSON.stringify(items));
  } catch {
    // Ignorar errores de cuota del almacenamiento local
  }
}

export function enqueueOfflineVisit(
  businessId: string,
  userId: string,
  item: QueuedNoOrderVisit,
): QueuedNoOrderVisit[] {
  const current = readQueuedVisits(businessId, userId);
  if (current.some((v) => v.clientRequestId === item.clientRequestId)) {
    return current;
  }
  const next = [...current, item];
  writeQueuedVisits(businessId, userId, next);
  return next;
}

export function removeQueuedVisit(
  businessId: string,
  userId: string,
  clientRequestId: string,
): QueuedNoOrderVisit[] {
  const current = readQueuedVisits(businessId, userId);
  const next = current.filter((v) => v.clientRequestId !== clientRequestId);
  writeQueuedVisits(businessId, userId, next);
  return next;
}

export function saveRouteCache(
  businessId: string,
  userId: string,
  date: string,
  data: MyRouteResponse,
): void {
  if (!businessId || !userId || !date) return;
  try {
    localStorage.setItem(getRouteCacheKey(businessId, userId, date), JSON.stringify(data));
  } catch {
    // Ignorar errores de cuota
  }
}

export function readRouteCache(
  businessId: string,
  userId: string,
  date: string,
): MyRouteResponse | null {
  if (!businessId || !userId || !date) return null;
  try {
    const raw = localStorage.getItem(getRouteCacheKey(businessId, userId, date));
    if (!raw) return null;
    return JSON.parse(raw) as MyRouteResponse;
  } catch {
    return null;
  }
}

export async function syncQueuedNoOrderVisits(
  businessId: string,
  userId: string,
): Promise<SyncVisitsResult> {
  const lockKey = getQueueKey(businessId, userId);
  const existingLock = activeSyncLocks.get(lockKey);
  if (existingLock) {
    return existingLock;
  }

  const run = (async (): Promise<SyncVisitsResult> => {
    const queue = readQueuedVisits(businessId, userId);
    if (queue.length === 0) {
      return { synced: 0, failed: 0, remaining: [] };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { synced: 0, failed: 0, remaining: queue };
    }

    let synced = 0;
    let failed = 0;
    const remaining: QueuedNoOrderVisit[] = [];

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        await createPreventaNoOrderVisit({
          customerId: item.customerId,
          noOrderReason: item.noOrderReason,
          noOrderNotes: item.noOrderNotes,
          latitude: item.latitude,
          longitude: item.longitude,
          visitDate: item.visitDate,
          clientRequestId: item.clientRequestId,
        });
        synced += 1;
      } catch (err: any) {
        if (isNetworkLikeError(err) || (err?.response?.status ?? 0) >= 500) {
          // Conservar este y los siguientes para reintentar al volver la señal
          remaining.push(...queue.slice(i));
          break;
        }
        // Error 4xx definitivo: sacar de la cola para evitar bucle infinito
        failed += 1;
      }
    }

    writeQueuedVisits(businessId, userId, remaining);
    return { synced, failed, remaining };
  })();

  activeSyncLocks.set(lockKey, run);
  try {
    return await run;
  } finally {
    activeSyncLocks.delete(lockKey);
  }
}

// ─── Cola local de pedidos sin conexión (separada por negocio y usuario) ───

export function readQueuedOrders(businessId: string, userId: string): QueuedPreorder[] {
  if (!businessId || !userId || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getOrderQueueKey(businessId, userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueuedOrders(
  businessId: string,
  userId: string,
  items: QueuedPreorder[],
): void {
  if (!businessId || !userId || typeof window === 'undefined') return;
  try {
    localStorage.setItem(getOrderQueueKey(businessId, userId), JSON.stringify(items));
  } catch {
    // Ignorar errores de cuota
  }
}

export function enqueueOfflineOrder(
  businessId: string,
  userId: string,
  item: QueuedPreorder,
): QueuedPreorder[] {
  const current = readQueuedOrders(businessId, userId);
  const idx = current.findIndex((o) => o.clientRequestId === item.clientRequestId);
  const next =
    idx >= 0 ? current.map((o, i) => (i === idx ? item : o)) : [item, ...current];
  writeQueuedOrders(businessId, userId, next);
  return next;
}

export function updateQueuedOrder(
  businessId: string,
  userId: string,
  clientRequestId: string,
  updater: (prev: QueuedPreorder) => QueuedPreorder,
): QueuedPreorder[] {
  const current = readQueuedOrders(businessId, userId);
  const next = current.map((o) =>
    o.clientRequestId === clientRequestId ? updater(o) : o,
  );
  writeQueuedOrders(businessId, userId, next);
  return next;
}

export function removeQueuedOrder(
  businessId: string,
  userId: string,
  clientRequestId: string,
): QueuedPreorder[] {
  const current = readQueuedOrders(businessId, userId);
  const next = current.filter((o) => o.clientRequestId !== clientRequestId);
  writeQueuedOrders(businessId, userId, next);
  return next;
}

export async function syncQueuedPreorders(
  businessId: string,
  userId: string,
): Promise<SyncOrdersResult> {
  const lockKey = getOrderQueueKey(businessId, userId);
  const existingLock = activeOrderSyncLocks.get(lockKey);
  if (existingLock) {
    return existingLock;
  }

  const run = (async (): Promise<SyncOrdersResult> => {
    const queue = readQueuedOrders(businessId, userId);
    if (queue.length === 0) {
      return { syncedOrders: [], conflictOrders: [], remaining: [] };
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { syncedOrders: [], conflictOrders: [], remaining: queue };
    }

    const syncedOrders: PreventaOrder[] = [];
    const conflictOrders: QueuedPreorder[] = [];
    const remaining: QueuedPreorder[] = [];

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      if (item.syncStatus === 'NEEDS_REVIEW') {
        remaining.push(item);
        continue;
      }

      try {
        const created = await createPreventaOrder({
          clientRequestId: item.clientRequestId,
          customerId: item.customerId,
          deliveryDate: item.deliveryDate,
          paymentCondition: item.paymentCondition,
          notes: item.notes,
          latitude: item.latitude,
          longitude: item.longitude,
          items: item.items.map((line) => ({
            productId: line.productId,
            presentationId: line.presentationId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
          })),
        });
        syncedOrders.push(created);
      } catch (err: any) {
        if (isNetworkLikeError(err) || (err?.response?.status ?? 0) >= 500) {
          remaining.push(...queue.slice(i));
          break;
        }
        const data = err?.response?.data || {};
        const code = String(data.code || '');
        const message =
          typeof data.message === 'string' && data.message.trim()
            ? data.message
            : 'Revisá este pedido antes de enviarlo de nuevo.';

        const flagged: QueuedPreorder = {
          ...item,
          syncStatus: 'NEEDS_REVIEW',
          lastErrorCode: code || 'ORDER_ERROR',
          lastErrorMessage: message,
          stockConflictItems:
            code === 'INSUFFICIENT_STOCK' && Array.isArray(data.items)
              ? data.items
              : undefined,
        };
        conflictOrders.push(flagged);
        remaining.push(flagged);
      }
    }

    writeQueuedOrders(businessId, userId, remaining);
    return { syncedOrders, conflictOrders, remaining };
  })();

  activeOrderSyncLocks.set(lockKey, run);
  try {
    return await run;
  } finally {
    activeOrderSyncLocks.delete(lockKey);
  }
}

export function formatOfflinePendingSummary(
  pendingOrdersCount: number,
  pendingVisitsCount: number,
  isOnline: boolean,
): string | null {
  const parts: string[] = [];
  if (pendingOrdersCount > 0) {
    parts.push(
      `${pendingOrdersCount} ${pendingOrdersCount === 1 ? 'pedido' : 'pedidos'}`,
    );
  }
  if (pendingVisitsCount > 0) {
    parts.push(
      `${pendingVisitsCount} ${pendingVisitsCount === 1 ? 'visita' : 'visitas'}`,
    );
  }

  if (!isOnline) {
    if (parts.length === 0) {
      return 'Sin conexión. Los pedidos y visitas se guardan y se envían al volver la señal.';
    }
    const suffix =
      pendingOrdersCount + pendingVisitsCount === 1
        ? 'pendiente de enviar.'
        : 'pendientes de enviar.';
    return `Sin conexión. ${parts.join(' y ')} ${suffix}`;
  }

  if (parts.length === 0) return null;
  const suffix =
    pendingOrdersCount + pendingVisitsCount === 1
      ? 'pendiente de enviar.'
      : 'pendientes de enviar.';
  return `${parts.join(' y ')} ${suffix}`;
}
