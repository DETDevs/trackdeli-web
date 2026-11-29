import {
  createPreventaNoOrderVisit,
  type MyRouteResponse,
  type PreventaNoOrderReason,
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

const QUEUE_PREFIX = 'trackdeli_preventa_offline_visits_v1';
const ROUTE_CACHE_PREFIX = 'trackdeli_preventa_route_cache_v1';

const activeSyncLocks = new Map<string, Promise<SyncVisitsResult>>();

export interface SyncVisitsResult {
  synced: number;
  failed: number;
  remaining: QueuedNoOrderVisit[];
}

function getQueueKey(businessId: string, userId: string): string {
  return `${QUEUE_PREFIX}:${businessId}:${userId}`;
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
