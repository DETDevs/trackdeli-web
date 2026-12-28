import {
  getPreventaAllCatalog,
  type PreventaCatalogProduct,
  type PreventaCustomer,
} from 'api-client';

const LEGACY_CATALOG_CACHE_PREFIX = 'trackdeli_preventa_catalog_cache_v1';
const CATALOG_CACHE_PREFIX = 'trackdeli_preventa_catalog_cache_v2';
const CUSTOMER_CACHE_PREFIX = 'trackdeli_preventa_customer_cache_v1';
const ROUTE_CACHE_PREFIX = 'trackdeli_preventa_route_cache_v1';

export interface CachedPreventaCatalog {
  serverNow: string;
  savedAt: string;
  priceTier: 'RETAIL' | 'WHOLESALE' | string;
  items: PreventaCatalogProduct[];
}

function getCatalogKey(businessId: string, userId: string, priceTier: string): string {
  return `${CATALOG_CACHE_PREFIX}:${businessId}:${userId}:${priceTier.toUpperCase()}`;
}

function getCustomerKey(businessId: string, userId: string, customerId: string): string {
  return `${CUSTOMER_CACHE_PREFIX}:${businessId}:${userId}:${customerId}`;
}

/**
 * 439a: Invalida y limpia copias viejas del catálogo (v1) en localStorage.
 * NUNCA toca borradores (trackdeli_preventa_order_drafts_v1) ni colas offline pendientes
 * (trackdeli_preventa_offline_orders_v1 / trackdeli_preventa_offline_visits_v1).
 */
export function purgeLegacyPreventaCatalogCacheV1(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`${LEGACY_CATALOG_CACHE_PREFIX}:`)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignorar errores de acceso a localStorage
  }
}

/**
 * 439a: Al cerrar sesión, borra solo copias de lectura (catálogo v1/v2, clientes y rutas).
 * NUNCA borra borradores sin terminar ni pedidos/visitas hechos sin conexión pendientes de enviar.
 */
export function clearPreventaSessionCaches(): void {
  if (typeof window === 'undefined') return;
  try {
    const prefixes = [
      `${LEGACY_CATALOG_CACHE_PREFIX}:`,
      `${CATALOG_CACHE_PREFIX}:`,
      `${CUSTOMER_CACHE_PREFIX}:`,
      `${ROUTE_CACHE_PREFIX}:`,
    ];
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && prefixes.some((p) => k.startsWith(p))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignorar errores de acceso a localStorage
  }
}

export function readCatalogCache(
  businessId: string,
  userId: string,
  priceTier: string,
): CachedPreventaCatalog | null {
  if (!businessId || !userId || typeof window === 'undefined') return null;
  purgeLegacyPreventaCatalogCacheV1();
  try {
    const raw = localStorage.getItem(getCatalogKey(businessId, userId, priceTier));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return parsed as CachedPreventaCatalog;
  } catch {
    return null;
  }
}

export function saveCatalogCache(
  businessId: string,
  userId: string,
  priceTier: string,
  data: CachedPreventaCatalog,
): void {
  if (!businessId || !userId || typeof window === 'undefined') return;
  purgeLegacyPreventaCatalogCacheV1();
  try {
    localStorage.setItem(getCatalogKey(businessId, userId, priceTier), JSON.stringify(data));
  } catch {
    // Ignorar errores de cuota
  }
}

/**
 * 439a: Descarga siempre el catálogo completo vigente del negocio/sucursal actual
 * (GET /pos/preventa/catalog/all sin updatedSince) y reemplaza la copia v2 por completo,
 * eliminando productos desactivados/borrados y reflejando altas, precios y existencias reales.
 */
export async function syncPreventaCatalogCache(params: {
  businessId: string;
  userId: string;
  customerId?: string;
  priceTier: string;
}): Promise<CachedPreventaCatalog> {
  const { businessId, userId, customerId, priceTier } = params;

  const res = await getPreventaAllCatalog({
    customerId,
  });

  const next: CachedPreventaCatalog = {
    serverNow: res.serverNow || new Date().toISOString(),
    savedAt: new Date().toISOString(),
    priceTier: res.priceTier || priceTier,
    items: Array.isArray(res.items) ? res.items : [],
  };
  saveCatalogCache(businessId, userId, next.priceTier, next);
  return next;
}

export function savePreventaCustomerCache(
  businessId: string,
  userId: string,
  customer: PreventaCustomer,
): void {
  if (!businessId || !userId || !customer?.id || typeof window === 'undefined') return;
  try {
    localStorage.setItem(getCustomerKey(businessId, userId, customer.id), JSON.stringify(customer));
  } catch {
    // Ignorar errores de cuota
  }
}

export function readPreventaCustomerCache(
  businessId: string,
  userId: string,
  customerId: string,
): PreventaCustomer | null {
  if (!businessId || !userId || !customerId || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getCustomerKey(businessId, userId, customerId));
    if (!raw) return null;
    return JSON.parse(raw) as PreventaCustomer;
  } catch {
    return null;
  }
}
