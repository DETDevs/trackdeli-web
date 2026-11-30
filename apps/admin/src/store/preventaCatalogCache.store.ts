import {
  getPreventaAllCatalog,
  getPreventaCatalogStock,
  type PreventaCatalogProduct,
  type PreventaCustomer,
} from 'api-client';

const CATALOG_CACHE_PREFIX = 'trackdeli_preventa_catalog_cache_v1';
const CUSTOMER_CACHE_PREFIX = 'trackdeli_preventa_customer_cache_v1';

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

export function readCatalogCache(
  businessId: string,
  userId: string,
  priceTier: string,
): CachedPreventaCatalog | null {
  if (!businessId || !userId || typeof window === 'undefined') return null;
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
  try {
    localStorage.setItem(getCatalogKey(businessId, userId, priceTier), JSON.stringify(data));
  } catch {
    // Ignorar errores de cuota
  }
}

/**
 * Sincroniza el catálogo completo (con soporte incremental via updatedSince cuando
 * se solicita, o refresco completo para asegurar existencias/reservas al día).
 */
export async function syncPreventaCatalogCache(params: {
  businessId: string;
  userId: string;
  customerId?: string;
  priceTier: string;
  incremental?: boolean;
}): Promise<CachedPreventaCatalog> {
  const { businessId, userId, customerId, priceTier, incremental = false } = params;
  const existing = readCatalogCache(businessId, userId, priceTier);
  const updatedSince = incremental && existing?.serverNow ? existing.serverNow : undefined;

  const res = await getPreventaAllCatalog({
    customerId,
    updatedSince,
  });

  let mergedItems: PreventaCatalogProduct[];
  if (updatedSince && existing) {
    const byId = new Map(existing.items.map((p) => [p.id, p]));
    for (const prod of res.items) {
      byId.set(prod.id, prod);
    }
    mergedItems = Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  } else {
    mergedItems = res.items;
  }

  const next: CachedPreventaCatalog = {
    serverNow: res.serverNow || new Date().toISOString(),
    savedAt: new Date().toISOString(),
    priceTier: res.priceTier || priceTier,
    items: mergedItems,
  };
  saveCatalogCache(businessId, userId, next.priceTier, next);
  return next;
}

/**
 * Refresco ligero de existencias (GET /pos/preventa/catalog/stock) sobre la copia
 * local del catálogo para no volver a bajar todos los productos cada vez.
 */
export async function refreshPreventaCatalogStock(params: {
  businessId: string;
  userId: string;
  priceTier: string;
}): Promise<CachedPreventaCatalog | null> {
  const { businessId, userId, priceTier } = params;
  const existing = readCatalogCache(businessId, userId, priceTier);
  if (!existing || existing.items.length === 0) return null;

  const stockRes = await getPreventaCatalogStock();
  const stockById = new Map<string, number | null>(
    stockRes.items.map((item) => [item.id, item.available]),
  );

  const updatedItems = existing.items.map((prod) =>
    stockById.has(prod.id) ? { ...prod, available: stockById.get(prod.id) ?? null } : prod,
  );

  const next: CachedPreventaCatalog = {
    ...existing,
    serverNow: stockRes.serverNow || existing.serverNow,
    savedAt: new Date().toISOString(),
    items: updatedItems,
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
