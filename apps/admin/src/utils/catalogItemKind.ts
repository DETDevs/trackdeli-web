import type { PosProductItem, ServiceKind } from 'api-client';

export type CatalogItemKind = 'PRODUCT' | 'SERVICE' | 'COMBO';

/**
 * Resuelve el tipo visible de un ítem del catálogo según el contrato 380a:
 * - Producto (incluye recetas de restaurante type='PRODUCT' + isRecipe): 'PRODUCT'
 * - Servicio: type='SERVICE' y serviceKind='SERVICE' (o sin serviceKind y sin componentes)
 * - Combo: type='SERVICE' y serviceKind='COMBO' (respaldo si falta serviceKind: SERVICE con componentes)
 */
export function resolveCatalogItemKind(
  product?: Pick<
    PosProductItem,
    'type' | 'isService' | 'serviceKind' | 'components'
  > | null,
): CatalogItemKind {
  if (!product) return 'PRODUCT';
  const isServiceType = Boolean(product.isService || product.type === 'SERVICE');
  if (!isServiceType) return 'PRODUCT';

  if (product.serviceKind === 'COMBO') return 'COMBO';
  if (product.serviceKind === 'SERVICE') return 'SERVICE';

  return Array.isArray(product.components) && product.components.length > 0
    ? 'COMBO'
    : 'SERVICE';
}

export function resolveServiceKind(
  product?: Pick<
    PosProductItem,
    'type' | 'isService' | 'serviceKind' | 'components'
  > | null,
): ServiceKind {
  return resolveCatalogItemKind(product) === 'COMBO' ? 'COMBO' : 'SERVICE';
}

export function getServiceComponentsCount(
  product?: Pick<PosProductItem, 'components'> | null,
): number {
  return Array.isArray(product?.components) ? product.components.length : 0;
}
