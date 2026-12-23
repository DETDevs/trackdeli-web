import type {
  PackagingLevelItem,
  PackagingProposal,
  PosProductItem,
  PosProductPresentation,
  SuggestedPackagingData,
} from 'api-client';

/**
 * Nivel editable de presentación en una línea de compra (390e, paridad con desktop 390d).
 * El arreglo tiene 0, 1 o 2 elementos (máximo 3 niveles contando la unidad base):
 * - [] -> unidad base (factor 1)
 * - [Caja(100)] -> 1 Caja = 100 unidades base
 * - [Caja(4), Blíster(10)] -> 1 Caja = 4 Blísteres × 10 unidades base = 40 unidades base
 */
export interface EditablePackagingLevel {
  name: string;
  containsNext: number;
  containsNextText: string;
  presentationId?: string | null;
  sellEnabled?: boolean;
  price?: number | null;
  barcode?: string | null;
  confirmFactorChange?: boolean;
}

export const MAX_PACKAGING_PARENT_LEVELS = 2; // 2 contenedores + 1 unidad base = 3 niveles

const CONFIRMED_PACKAGING_SOURCES = new Set([
  'SUPPLIER_CODE',
  'SUPPLIER_HISTORY',
  'PRODUCT_PRESENTATION',
]);

/**
 * 401c — Regla de auto-aplicación de empaque:
 * Solo se aplica automáticamente lo ya confirmado (código del proveedor, historial del proveedor
 * con ese producto, o presentación de compra guardada en el producto).
 * Si el API (401a) envía `autoApply` explícito, se respeta; si aún no lo envía, se decide por `source`.
 * Toda inferencia de texto o IA (`TEXT_ONLY`, `TEXT_AND_COST`, `COST_RATIO`) queda como sugerencia
 * con factor 1 hasta que el usuario toque "Aplicar".
 */
export function shouldAutoApplyPackagingProposal(
  proposal?: PackagingProposal | null,
): boolean {
  if (!proposal) return false;
  if (Number(proposal.conversionFactor || 1) <= 1) return false;
  if (typeof proposal.autoApply === 'boolean') {
    return proposal.autoApply;
  }
  return CONFIRMED_PACKAGING_SOURCES.has(String(proposal.source || '').toUpperCase());
}

/**
 * 401a/401c — Extrae la sugerencia pendiente de empaque (`suggestedPackaging`) cuando
 * `autoApply === false`. Si `suggestedPackaging` es `null` (o factor <= 1), devuelve `null`
 * para no mostrar aviso.
 * Compatible con API viejo sin `autoApply`/`suggestedPackaging`: si el API viejo envió una
 * propuesta inferida con factor > 1, la convierte en sugerencia sin auto-aplicar.
 */
export function getPendingSuggestedPackaging(
  proposal?: PackagingProposal | null,
): SuggestedPackagingData | null {
  if (!proposal) return null;
  if (typeof proposal.autoApply === 'boolean') {
    if (proposal.autoApply) return null;
    const sp = proposal.suggestedPackaging;
    if (!sp || Number(sp.conversionFactor || 1) <= 1) return null;
    return sp;
  }
  if (proposal.suggestedPackaging !== undefined) {
    const sp = proposal.suggestedPackaging;
    if (!sp || Number(sp.conversionFactor || 1) <= 1) return null;
    return sp;
  }
  if (shouldAutoApplyPackagingProposal(proposal)) return null;
  const fallbackFactor = roundFactor(Number(proposal.conversionFactor || 1));
  if (fallbackFactor <= 1) return null;
  return {
    packagingName: String(proposal.packagingName || 'Caja').trim() || 'Caja',
    conversionFactor: fallbackFactor,
    levels: Array.isArray(proposal.levels) ? proposal.levels : [],
    estimatedBaseUnitCost: proposal.estimatedBaseUnitCost ?? null,
  };
}

/**
 * Convierte `SuggestedPackagingData` en niveles editables para aplicar al tocar "Aplicar".
 */
export function buildEditableLevelsFromSuggestedPackaging(
  suggested?: SuggestedPackagingData | null,
): EditablePackagingLevel[] {
  if (!suggested) return [];
  const factor = roundFactor(Number(suggested.conversionFactor || 1));
  if (Array.isArray(suggested.levels) && suggested.levels.length > 0) {
    return suggested.levels.slice(0, MAX_PACKAGING_PARENT_LEVELS).map((lv, idx) => {
      const c = roundFactor(Number(lv.containsNext) || 1);
      const hasExistingPres = Boolean(lv.presentationId);
      const defaultSellEnabled = hasExistingPres
        ? lv.sellEnabled !== undefined
          ? Boolean(lv.sellEnabled)
          : true
        : idx === 0;
      return {
        name: String(lv.name || '').trim() || (idx === 0 ? 'Caja' : 'Blíster'),
        containsNext: c,
        containsNextText: String(c),
        presentationId: lv.presentationId ?? null,
        sellEnabled: defaultSellEnabled,
        price: lv.currentPrice ?? null,
      };
    });
  }
  if (factor > 1) {
    return [
      {
        name: String(suggested.packagingName || 'Caja').trim() || 'Caja',
        containsNext: factor,
        containsNextText: String(factor),
        presentationId: null,
        sellEnabled: true,
      },
    ];
  }
  return [];
}

/**
 * 401c — Texto explicativo debajo del total de línea (solo cuando conversionFactor > 1):
 * Ej.: "12 cajas × 40 = 480 unidades"
 */
export function formatLineBaseUnitsBreakdown(params: {
  quantity: number;
  packagingName?: string | null;
  conversionFactor: number;
  baseUnitLabel: string;
}): string | null {
  const factor = roundFactor(Number(params.conversionFactor || 1));
  if (factor <= 1) return null;
  const qty = roundQty3(Number(params.quantity || 0));
  const totalBase = computeBaseUnitsTotal(qty, factor);
  const packLabel = String(params.packagingName || 'empaque').trim() || 'empaque';
  const packPlural = pluralizeUnitLabel(packLabel, qty).toLowerCase();
  const basePlural = pluralizeUnitLabel(params.baseUnitLabel, totalBase).toLowerCase();
  return `${qty} ${packPlural} × ${factor} = ${totalBase} ${basePlural}`;
}

export function roundFactor(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.round(n * 10000) / 10000;
}

export function roundCost4(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 10000) / 10000;
}

export function roundQty3(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 1000) / 1000;
}

/**
 * Calcula el factor total hacia la unidad base multiplicando `containsNext` de cada nivel.
 * Si no hay niveles válidos devuelve 1.
 */
export function computePackagingFactor(
  levels: Array<Pick<EditablePackagingLevel, 'containsNext'>> | null | undefined,
): number {
  if (!Array.isArray(levels) || levels.length === 0) return 1;
  let total = 1;
  for (const lv of levels.slice(0, MAX_PACKAGING_PARENT_LEVELS)) {
    const c = Number(lv.containsNext);
    if (!Number.isFinite(c) || c <= 0) return 1;
    total *= c;
  }
  return roundFactor(total);
}

/**
 * Calcula el `factorToBase` de cada nivel (de afuera hacia adentro).
 * Ej.: [Caja(4), Blíster(10)] -> [40, 10].
 */
export function computeLevelFactorsToBase(
  levels: Array<Pick<EditablePackagingLevel, 'containsNext'>>,
): number[] {
  const slice = levels.slice(0, MAX_PACKAGING_PARENT_LEVELS);
  const out = new Array<number>(slice.length).fill(1);
  let acc = 1;
  for (let i = slice.length - 1; i >= 0; i--) {
    const c = Number(slice[i].containsNext);
    acc *= Number.isFinite(c) && c > 0 ? c : 1;
    out[i] = roundFactor(acc);
  }
  return out;
}

/**
 * Calcula las unidades base totales que ingresarán al inventario (`quantity × factor`).
 */
export function computeBaseUnitsTotal(quantity: number, conversionFactor: number): number {
  const q = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  const f = Number.isFinite(conversionFactor) && conversionFactor > 0 ? conversionFactor : 1;
  return roundQty3(q * f);
}

/**
 * Calcula el costo por unidad base (`unitCost / conversionFactor`) sin redondeo intermedio;
 * el redondeo se aplica únicamente al mostrar en pantalla o al persistir.
 */
export function computeBaseUnitCost(unitCost: number, conversionFactor: number): number {
  const c = Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : 0;
  const f = Number.isFinite(conversionFactor) && conversionFactor > 0 ? conversionFactor : 1;
  return c / f;
}

/**
 * Resuelve la etiqueta legible de la unidad base de un producto (ej. "pastilla", "tableta", "unidad").
 */
export function resolveBaseUnitLabel(
  product?: Partial<PosProductItem> | null,
  proposalBaseUnitLabel?: string | null,
): string {
  const fromProposal = String(proposalBaseUnitLabel || '').trim();
  if (fromProposal) return fromProposal;
  const baseName = String(product?.baseUnitName || '').trim();
  if (baseName) return baseName;
  const unit = String(product?.unit || '').trim().toUpperCase();
  if (unit === 'LB') return 'libra';
  if (unit === 'KG') return 'kilo';
  if (unit === 'LT') return 'litro';
  if (unit === 'GAL') return 'galón';
  if (unit === 'MT') return 'metro';
  if (unit === 'ML') return 'mililitro';
  return 'unidad';
}

export function pluralizeUnitLabel(label: string, qty: number): string {
  const clean = String(label || 'unidad').trim();
  if (!clean) return Math.abs(qty) === 1 ? 'unidad' : 'unidades';
  if (Math.abs(qty) === 1) return clean;
  const lower = clean.toLowerCase();
  if (lower.endsWith('s') || lower.endsWith('x') || lower.endsWith('z')) {
    if (lower.endsWith('z')) return `${clean.slice(0, -1)}ces`;
    return clean;
  }
  if (lower === 'galón') return 'galones';
  if (/[aeiouáéíóú]$/.test(lower)) return `${clean}s`;
  return `${clean}es`;
}

/**
 * Convierte `PackagingProposal` del API en niveles editables.
 */
export function buildEditableLevelsFromProposal(
  proposal?: PackagingProposal | null,
): EditablePackagingLevel[] {
  if (!proposal || !Array.isArray(proposal.levels) || proposal.levels.length === 0) {
    if (proposal && Number(proposal.conversionFactor) > 1 && proposal.packagingName) {
      const f = roundFactor(Number(proposal.conversionFactor));
      return [
        {
          name: proposal.packagingName.trim(),
          containsNext: f,
          containsNextText: String(f),
          presentationId: proposal.presentationId ?? null,
          sellEnabled: true,
        },
      ];
    }
    return [];
  }

  return proposal.levels.slice(0, MAX_PACKAGING_PARENT_LEVELS).map((lv, idx) => {
    const c = roundFactor(Number(lv.containsNext) || 1);
    const hasExistingPres = Boolean(lv.presentationId);
    // Para niveles nuevos (sin presentationId aún), el nivel externo (idx === 0) se ofrece vendible
    // y el intermedio (idx > 0, ej. Blíster dentro de Caja) arranca como "Solo compra" (sellEnabled: false).
    const defaultSellEnabled = hasExistingPres
      ? lv.sellEnabled !== undefined
        ? Boolean(lv.sellEnabled)
        : undefined
      : idx === 0;
    return {
      name: String(lv.name || '').trim() || 'Caja',
      containsNext: c,
      containsNextText: String(c),
      presentationId: lv.presentationId ?? null,
      sellEnabled: defaultSellEnabled,
      // No congelar suggestedPrice calculado con un costo previo; solo conservar currentPrice de presentaciones existentes.
      price: hasExistingPres ? (lv.currentPrice ?? lv.price ?? null) : null,
    };
  });
}

/**
 * Convierte una `PosProductPresentation` existente (posiblemente con `childPresentationId` y `unitsPerParent`)
 * en 1 o 2 niveles editables.
 */
export function buildEditableLevelsFromPresentation(
  pres: PosProductPresentation,
  allPresentations: PosProductPresentation[] = [],
): EditablePackagingLevel[] {
  const factor = roundFactor(Number(pres.factor) || 1);
  if (factor <= 1) return [];

  if (pres.childPresentationId && Number(pres.unitsPerParent) > 0) {
    const child = allPresentations.find((p) => p.id === pres.childPresentationId);
    if (child && Number(child.factor) > 0) {
      const topContains = roundFactor(Number(pres.unitsPerParent));
      const childContains = roundFactor(Number(child.factor));
      return [
        {
          name: pres.name,
          containsNext: topContains,
          containsNextText: String(topContains),
          presentationId: pres.id,
          sellEnabled: pres.sellEnabled !== false,
          price: pres.price ?? null,
          barcode: pres.barcode ?? null,
        },
        {
          name: child.name,
          containsNext: childContains,
          containsNextText: String(childContains),
          presentationId: child.id,
          sellEnabled: child.sellEnabled !== false,
          price: child.price ?? null,
          barcode: child.barcode ?? null,
        },
      ];
    }
  }

  return [
    {
      name: pres.name,
      containsNext: factor,
      containsNextText: String(factor),
      presentationId: pres.id,
      sellEnabled: pres.sellEnabled !== false,
      price: pres.price ?? null,
      barcode: pres.barcode ?? null,
    },
  ];
}

/**
 * Convierte `packagingLevels` guardados en un `PosPurchaseItem`
 * en niveles editables para modo corrección (381).
 */
export function buildEditableLevelsFromStoredItem(params: {
  packagingLevels?: PackagingLevelItem[] | null;
  presentationName?: string | null;
  conversionFactor?: number | null;
  presentationId?: string | null;
}): EditablePackagingLevel[] {
  if (Array.isArray(params.packagingLevels) && params.packagingLevels.length > 0) {
    return params.packagingLevels.slice(0, MAX_PACKAGING_PARENT_LEVELS).map((lv) => {
      const c = roundFactor(Number(lv.containsNext) || 1);
      return {
        name: String(lv.name || '').trim() || 'Caja',
        containsNext: c,
        containsNextText: String(c),
        presentationId: lv.presentationId ?? null,
        sellEnabled: lv.sellEnabled,
        price: lv.price ?? null,
        barcode: lv.barcode ?? null,
      };
    });
  }

  const factor = roundFactor(Number(params.conversionFactor) || 1);
  if (factor > 1) {
    return [
      {
        name: String(params.presentationName || 'Caja').trim() || 'Caja',
        containsNext: factor,
        containsNextText: String(factor),
        presentationId: params.presentationId ?? null,
      },
    ];
  }

  return [];
}

/**
 * Serializa niveles editables al contrato C del API (`packagingLevels[]`).
 * Devuelve `undefined` si no hay niveles (unidad base).
 */
export function serializePackagingLevelsForApi(
  levels: EditablePackagingLevel[],
): PackagingLevelItem[] | undefined {
  const valid = levels
    .slice(0, MAX_PACKAGING_PARENT_LEVELS)
    .filter((lv) => lv.name.trim() && Number(lv.containsNext) > 0);
  if (valid.length === 0) return undefined;
  return valid.map((lv) => ({
    name: lv.name.trim(),
    containsNext: roundFactor(Number(lv.containsNext)),
    ...(lv.presentationId ? { presentationId: lv.presentationId } : {}),
    ...(lv.sellEnabled !== undefined ? { sellEnabled: lv.sellEnabled } : {}),
    ...(lv.price !== null && lv.price !== undefined && Number.isFinite(Number(lv.price))
      ? { price: Number(lv.price) }
      : {}),
    ...(lv.barcode ? { barcode: lv.barcode } : {}),
    ...(lv.confirmFactorChange ? { confirmFactorChange: true } : {}),
  }));
}

/**
 * Texto corto para el botón de Unidad (ej. "Caja × 40" o "Unidad").
 */
export function formatCompactUnitButtonLabel(params: {
  levels: EditablePackagingLevel[];
  presentationName?: string | null;
  conversionFactor: number;
  baseUnitLabel: string;
}): string {
  const f = roundFactor(params.conversionFactor);
  if (f <= 1 && params.levels.length === 0) {
    const base = params.baseUnitLabel.trim();
    return base ? base.charAt(0).toUpperCase() + base.slice(1) : 'Unidad';
  }
  const topName =
    params.levels[0]?.name?.trim() || params.presentationName?.trim() || 'Caja';
  return `${topName} × ${f}`;
}

/**
 * Texto legible para el botón de cantidad sugerida del aviso rojo/amarillo:
 * ej. "Cambiar a 1 caja de 100".
 */
export function formatSuggestedQuantityButtonLabel(params: {
  suggestedQuantity: number;
  packagingName?: string | null;
  conversionFactor?: number | null;
  baseUnitLabel?: string | null;
}): string {
  const qty = roundQty3(params.suggestedQuantity);
  const f = roundFactor(Number(params.conversionFactor) || 1);
  const pkgName = String(params.packagingName || 'caja').trim().toLowerCase();
  const unitName = qty === 1 ? pkgName : pluralizeUnitLabel(pkgName, qty);
  if (f > 1) {
    return `Cambiar a ${qty} ${unitName} de ${f}`;
  }
  const base = pluralizeUnitLabel(params.baseUnitLabel || 'unidad', qty).toLowerCase();
  return `Cambiar a ${qty} ${base}`;
}

/**
 * Compara dos arreglos de niveles para detectar cambios en modo corrección (381).
 */
export function packagingLevelsEqual(
  a?: EditablePackagingLevel[] | null,
  b?: EditablePackagingLevel[] | null,
): boolean {
  const la = a || [];
  const lb = b || [];
  if (la.length !== lb.length) return false;
  for (let i = 0; i < la.length; i++) {
    if (la[i].name.trim().toLowerCase() !== lb[i].name.trim().toLowerCase()) return false;
    if (roundFactor(la[i].containsNext) !== roundFactor(lb[i].containsNext)) return false;
  }
  return true;
}
