import type { PosProductPresentation } from 'api-client';

export const BASE_UNIT_PRESETS = [
  'Tableta',
  'Cápsula',
  'Unidad',
  'Sobre',
  'Mililitro',
] as const;

const IRREGULAR_PLURALS: Record<string, string> = {
  blister: 'blísters',
  blíster: 'blísters',
  unidad: 'unidades',
  tableta: 'tabletas',
  capsula: 'cápsulas',
  cápsula: 'cápsulas',
  sobre: 'sobres',
  mililitro: 'mililitros',
  caja: 'cajas',
  frasco: 'frascos',
  ampolla: 'ampollas',
  paquete: 'paquetes',
  saco: 'sacos',
  bolsa: 'bolsas',
  rollo: 'rollos',
  docena: 'docenas',
  par: 'pares',
  libra: 'libras',
  kilo: 'kilos',
  litro: 'litros',
  galón: 'galones',
  galon: 'galones',
  metro: 'metros',
  pie: 'pies',
  porción: 'porciones',
  porcion: 'porciones',
  botella: 'botellas',
  juego: 'juegos',
  cubeta: 'cubetas',
  cajilla: 'cajillas',
  quintal: 'quintales',
  arroba: 'arrobas',
  fardo: 'fardos',
};

/**
 * Pluraliza en español una unidad o el nombre corto de una forma de venta.
 */
export function pluralizeUnitName(name: string, count: number): string {
  const clean = (name || 'unidad').trim();
  if (!clean) return count === 1 ? 'unidad' : 'unidades';
  const lower = clean.toLowerCase();
  if (Math.abs(count) === 1) return lower;
  if (IRREGULAR_PLURALS[lower]) return IRREGULAR_PLURALS[lower];
  if (lower.endsWith('s') || lower.endsWith('x')) return lower;
  if (/[aeiouáéíóú]$/.test(lower)) return `${lower}s`;
  if (lower.endsWith('z')) return `${lower.slice(0, -1)}ces`;
  return `${lower}es`;
}

/**
 * Extrae el sustantivo corto de una forma de venta (ej. "Blíster x10" -> "blísters", "Caja x100" -> "cajas").
 */
export function pluralizePresentationName(presName: string, count: number): string {
  const clean = (presName || '').trim();
  if (!clean) return count === 1 ? 'forma' : 'formas';
  // Si el nombre tiene sufijo "x10", "x 100", "de 24", etc., tomamos la primera palabra para equivalencias limpias
  const match = clean.match(/^([^\s]+)\s+(?:x\s*\d+|de\s+\d+|\(\d+.*\))/i);
  if (match) {
    return pluralizeUnitName(match[1], count);
  }
  const firstWord = clean.split(/\s+/)[0];
  if (clean.split(/\s+/).length === 1) {
    return pluralizeUnitName(firstWord, count);
  }
  return count === 1 ? clean.toLowerCase() : `${pluralizeUnitName(firstWord, count)} ${clean.slice(firstWord.length).trim()}`;
}

export function getBaseUnitDisplayName(product?: {
  baseUnitName?: string | null;
  unit?: string;
} | null): string {
  const explicit = product?.baseUnitName?.trim();
  if (explicit) return explicit;
  const u = (product?.unit || 'UND').trim().toUpperCase();
  switch (u) {
    case 'LB':
      return 'Libra';
    case 'KG':
      return 'Kilo';
    case 'LT':
      return 'Litro';
    case 'GAL':
      return 'Galón';
    case 'MT':
      return 'Metro';
    case 'ROLLO':
      return 'Rollo';
    case 'DOC':
      return 'Docena';
    case 'PAR':
      return 'Par';
    case 'CAJA':
      return 'Caja';
    case 'UND':
    default:
      return 'Unidad';
  }
}

/**
 * Usa `availableUnits` del API (306a) cuando viene disponible; si no, calcula floor(stock / factor).
 */
export function getPresentationAvailableUnits(
  pres: Pick<PosProductPresentation, 'factor' | 'availableUnits'>,
  productStock: number,
): number {
  if (typeof pres.availableUnits === 'number' && Number.isFinite(pres.availableUnits)) {
    return Math.max(0, Math.floor(pres.availableUnits));
  }
  const factor = Number(pres.factor) || 1;
  if (factor <= 0) return 0;
  return Math.max(0, Math.floor((Number(productStock) || 0) / factor));
}

function formatCleanNumber(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Genera la línea de equivalencia debajo del stock:
 * Ej. "250 tabletas = 25 blísters = 2 cajas y 50 tabletas sueltas"
 */
export function formatStockEquivalenceLine(
  stock: number,
  baseUnitName: string,
  presentations: Array<Pick<PosProductPresentation, 'name' | 'factor' | 'isActive'>>,
): string | null {
  const active = (presentations || [])
    .filter((p) => p.isActive !== false && Number(p.factor) > 0)
    .sort((a, b) => Number(a.factor) - Number(b.factor));

  if (active.length === 0) return null;

  const stockVal = Math.max(0, Number(stock) || 0);
  const baseLabel = pluralizeUnitName(baseUnitName, stockVal);
  const parts: string[] = [`${formatCleanNumber(stockVal)} ${baseLabel}`];

  for (const pres of active) {
    const factor = Number(pres.factor);
    const full = Math.floor(stockVal / factor);
    const rem = Math.round((stockVal - full * factor) * 1000) / 1000;
    const presLabel = pluralizePresentationName(pres.name, full);
    if (rem > 0) {
      const remBaseLabel = pluralizeUnitName(baseUnitName, rem);
      const looseWord = rem === 1 ? 'suelta' : 'sueltas';
      parts.push(`${full} ${presLabel} y ${formatCleanNumber(rem)} ${remBaseLabel} ${looseWord}`);
    } else {
      parts.push(`${full} ${presLabel}`);
    }
  }

  return parts.join(' = ');
}

/**
 * Formato compacto de existencia para catálogo, inventario y tarjeta de venta:
 * Ej. "250 tabletas (25 blísters)" usando `availableUnits` del API.
 */
export function formatCatalogStockWithForms(
  stock: number,
  product: {
    baseUnitName?: string | null;
    unit?: string;
    presentations?: PosProductPresentation[];
  },
): string {
  const active = (product.presentations || [])
    .filter((p) => p.isActive !== false && Number(p.factor) > 0)
    .sort((a, b) => Number(a.factor) - Number(b.factor));

  const stockVal = Number(stock) || 0;
  const baseUnit = getBaseUnitDisplayName(product);
  const baseText = `${formatCleanNumber(stockVal)} ${pluralizeUnitName(baseUnit, stockVal)}`;

  if (active.length === 0) return baseText;

  const primary = active[0];
  const avail = getPresentationAvailableUnits(primary, stockVal);
  return `${baseText} (${avail} ${pluralizePresentationName(primary.name, avail)})`;
}

/**
 * Formato de línea en comprobante e historial (306c #8):
 * Ej. "2 × Blíster x10 Acetaminofén 500 mg"
 */
export function formatReceiptPresentationLine(
  quantity: number,
  productName: string,
  presentationName?: string | null,
): string | null {
  const pres = (presentationName || '').trim();
  if (!pres) return null;
  let cleanProduct = (productName || 'Producto').trim();
  // Quitar sufijo " · Blíster x10" o " (Blíster x10)" si ya venía incrustado en productName
  const escapedPres = pres.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  cleanProduct = cleanProduct
    .replace(new RegExp(`\\s*[·\\-]\\s*${escapedPres}$`, 'i'), '')
    .replace(new RegExp(`\\s*\\(${escapedPres}\\)$`, 'i'), '')
    .trim();
  const qtyStr = formatCleanNumber(Number(quantity) || 1);
  return `${qtyStr} × ${pres} ${cleanProduct}`.trim();
}

export interface SuggestedBaseUnit {
  name: string;
  plural: string;
  unitOfMeasure: string;
  allowsDecimals: boolean;
}

export interface SuggestedSaleForm {
  name: string;
  plural: string;
  contains: number | null;
  forBaseUnit: string | null;
}

export interface IndustrySaleUnitsConfig {
  baseUnits: SuggestedBaseUnit[];
  formSuggestions: SuggestedSaleForm[];
}

export type IndustryProfileKey =
  | 'farmacia'
  | 'abarrotes'
  | 'ferreteria'
  | 'repuestos_taller'
  | 'restaurante'
  | 'ropa_calzado'
  | 'salon_belleza'
  | 'tecnologia'
  | 'default';

/**
 * Medidas base y formas de venta sugeridas por rubro (respaldo local idéntico al contrato 313a del API / Desktop).
 */
export const FALLBACK_SALE_UNITS_BY_PROFILE: Record<string, IndustrySaleUnitsConfig> = {
  farmacia: {
    baseUnits: [
      { name: 'Tableta', plural: 'Tabletas', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Cápsula', plural: 'Cápsulas', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Sobre', plural: 'Sobres', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Frasco', plural: 'Frascos', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Unidad', plural: 'Unidades', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Mililitro', plural: 'Mililitros', unitOfMeasure: 'ML', allowsDecimals: true },
    ],
    formSuggestions: [
      { name: 'Blíster', plural: 'Blísters', contains: 10, forBaseUnit: null },
      { name: 'Caja', plural: 'Cajas', contains: 100, forBaseUnit: null },
    ],
  },
  abarrotes: {
    baseUnits: [
      { name: 'Unidad', plural: 'Unidades', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Libra', plural: 'Libras', unitOfMeasure: 'LB', allowsDecimals: true },
      { name: 'Kilo', plural: 'Kilos', unitOfMeasure: 'KG', allowsDecimals: true },
      { name: 'Litro', plural: 'Litros', unitOfMeasure: 'LT', allowsDecimals: true },
    ],
    formSuggestions: [
      { name: 'Quintal', plural: 'Quintales', contains: 100, forBaseUnit: 'Libra' },
      { name: 'Arroba', plural: 'Arrobas', contains: 25, forBaseUnit: 'Libra' },
      { name: 'Docena', plural: 'Docenas', contains: 12, forBaseUnit: 'Unidad' },
      { name: 'Fardo', plural: 'Fardos', contains: null, forBaseUnit: null },
      { name: 'Caja', plural: 'Cajas', contains: null, forBaseUnit: null },
      { name: 'Paquete', plural: 'Paquetes', contains: null, forBaseUnit: null },
    ],
  },
  ferreteria: {
    baseUnits: [
      { name: 'Unidad', plural: 'Unidades', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Libra', plural: 'Libras', unitOfMeasure: 'LB', allowsDecimals: true },
      { name: 'Metro', plural: 'Metros', unitOfMeasure: 'MT', allowsDecimals: true },
      { name: 'Pie', plural: 'Pies', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Galón', plural: 'Galones', unitOfMeasure: 'GAL', allowsDecimals: true },
      { name: 'Litro', plural: 'Litros', unitOfMeasure: 'LT', allowsDecimals: true },
    ],
    formSuggestions: [
      { name: 'Caja', plural: 'Cajas', contains: null, forBaseUnit: null },
      { name: 'Rollo', plural: 'Rollos', contains: null, forBaseUnit: null },
      { name: 'Cubeta', plural: 'Cubetas', contains: null, forBaseUnit: null },
      { name: 'Docena', plural: 'Docenas', contains: 12, forBaseUnit: 'Unidad' },
      { name: 'Quintal', plural: 'Quintales', contains: 100, forBaseUnit: 'Libra' },
    ],
  },
  repuestos_taller: {
    baseUnits: [
      { name: 'Unidad', plural: 'Unidades', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Par', plural: 'Pares', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Juego', plural: 'Juegos', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Litro', plural: 'Litros', unitOfMeasure: 'LT', allowsDecimals: true },
      { name: 'Galón', plural: 'Galones', unitOfMeasure: 'GAL', allowsDecimals: true },
    ],
    formSuggestions: [
      { name: 'Caja', plural: 'Cajas', contains: null, forBaseUnit: null },
      { name: 'Docena', plural: 'Docenas', contains: 12, forBaseUnit: 'Unidad' },
      { name: 'Juego', plural: 'Juegos', contains: null, forBaseUnit: null },
    ],
  },
  restaurante: {
    baseUnits: [
      { name: 'Unidad', plural: 'Unidades', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Porción', plural: 'Porciones', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Botella', plural: 'Botellas', unitOfMeasure: 'UND', allowsDecimals: false },
    ],
    formSuggestions: [
      { name: 'Cajilla', plural: 'Cajillas', contains: 24, forBaseUnit: 'Unidad' },
      { name: 'Caja', plural: 'Cajas', contains: null, forBaseUnit: null },
    ],
  },
  default: {
    baseUnits: [
      { name: 'Unidad', plural: 'Unidades', unitOfMeasure: 'UND', allowsDecimals: false },
      { name: 'Libra', plural: 'Libras', unitOfMeasure: 'LB', allowsDecimals: true },
      { name: 'Kilo', plural: 'Kilos', unitOfMeasure: 'KG', allowsDecimals: true },
      { name: 'Litro', plural: 'Litros', unitOfMeasure: 'LT', allowsDecimals: true },
      { name: 'Metro', plural: 'Metros', unitOfMeasure: 'MT', allowsDecimals: true },
    ],
    formSuggestions: [
      { name: 'Docena', plural: 'Docenas', contains: 12, forBaseUnit: 'Unidad' },
      { name: 'Caja', plural: 'Cajas', contains: null, forBaseUnit: null },
      { name: 'Paquete', plural: 'Paquetes', contains: null, forBaseUnit: null },
    ],
  },
};

function normalizeRubro(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function resolveIndustryProfileKey(params: {
  industryCode?: string | null;
  industryName?: string | null;
  businessType?: string | null;
  posVertical?: string | null;
  salonProfile?: string | null;
  isPharmacy?: boolean;
}): IndustryProfileKey {
  if (params.isPharmacy) return 'farmacia';
  const combined = `${normalizeRubro(params.industryCode)} ${normalizeRubro(params.industryName)} ${normalizeRubro(params.businessType)} ${normalizeRubro(params.salonProfile)}`;
  const vertical = normalizeRubro(params.posVertical);

  if (combined.includes('farmacia') || combined.includes('botica')) return 'farmacia';
  if (
    combined.includes('abarrot') ||
    combined.includes('pulperi') ||
    combined.includes('minimarket') ||
    combined.includes('mini market') ||
    combined.includes('supermercad') ||
    combined.includes('miscel')
  ) {
    return 'abarrotes';
  }
  if (combined.includes('ferreter')) return 'ferreteria';
  if (combined.includes('repuest') || combined.includes('taller') || vertical === 'taller') {
    return 'repuestos_taller';
  }
  if (
    combined.includes('restaur') ||
    combined.includes('cafeter') ||
    combined.includes('comedor') ||
    combined.includes('comida') ||
    vertical === 'restaurante'
  ) {
    return 'restaurante';
  }
  if (
    combined.includes('ropa') ||
    combined.includes('calzado') ||
    combined.includes('zapater') ||
    combined.includes('boutique') ||
    combined.includes('moda')
  ) {
    return 'ropa_calzado';
  }
  if (
    combined.includes('salon') ||
    combined.includes('barber') ||
    combined.includes('belleza') ||
    combined.includes('estetic') ||
    combined.includes('spa') ||
    vertical === 'salon'
  ) {
    return 'salon_belleza';
  }
  if (
    combined.includes('tecnolog') ||
    combined.includes('celular') ||
    combined.includes('electronic') ||
    combined.includes('comput')
  ) {
    return 'tecnologia';
  }
  return 'default';
}

/**
 * Resuelve `saleUnits` priorizando lo que envía el API en `/pos/settings` o `business.saleUnits`.
 * Si todavía no llega o el negocio no trae `saleUnits`, usa el perfil por rubro (igual que Desktop).
 */
export function resolveSaleUnitsConfig(params: {
  settingsSaleUnits?: IndustrySaleUnitsConfig | null;
  businessSaleUnits?: IndustrySaleUnitsConfig | null;
  settingsBusinessId?: string | null;
  currentBusinessId?: string | null;
  industryCode?: string | null;
  industryName?: string | null;
  businessType?: string | null;
  posVertical?: string | null;
  salonProfile?: string | null;
  isPharmacy?: boolean;
}): IndustrySaleUnitsConfig {
  if (params.isPharmacy) {
    if (params.businessSaleUnits?.baseUnits?.some((u) => u.name.toLowerCase() === 'tableta')) {
      return params.businessSaleUnits;
    }
    if (params.settingsSaleUnits?.baseUnits?.some((u) => u.name.toLowerCase() === 'tableta')) {
      return params.settingsSaleUnits;
    }
    return FALLBACK_SALE_UNITS_BY_PROFILE.farmacia;
  }

  const settingsMatchesBiz =
    !params.settingsBusinessId ||
    !params.currentBusinessId ||
    params.settingsBusinessId === params.currentBusinessId;

  if (params.businessSaleUnits?.baseUnits?.length) {
    return params.businessSaleUnits;
  }
  if (settingsMatchesBiz && params.settingsSaleUnits?.baseUnits?.length) {
    return params.settingsSaleUnits;
  }

  const profile = resolveIndustryProfileKey(params);
  return FALLBACK_SALE_UNITS_BY_PROFILE[profile] || FALLBACK_SALE_UNITS_BY_PROFILE.default;
}

export function getMeasureLabels(
  baseUnitName: string,
  baseUnits?: SuggestedBaseUnit[],
  formSuggestions?: SuggestedSaleForm[],
): { display: string; singular: string; plural: string } {
  const clean = (baseUnitName || '').trim() || 'Unidad';
  const lower = clean.toLowerCase();
  const matchedBase = (baseUnits || []).find((u) => u.name.trim().toLowerCase() === lower);
  if (matchedBase) {
    return {
      display: matchedBase.name,
      singular: matchedBase.name.toLowerCase(),
      plural: matchedBase.plural.toLowerCase(),
    };
  }
  const matchedForm = (formSuggestions || []).find((f) => f.name.trim().toLowerCase() === lower);
  if (matchedForm) {
    return {
      display: matchedForm.name,
      singular: matchedForm.name.toLowerCase(),
      plural: matchedForm.plural.toLowerCase(),
    };
  }
  return {
    display: clean,
    singular: lower,
    plural: pluralizeUnitName(lower, 2),
  };
}

export function buildDynamicSaleFormsTitle(applicableSuggestions: SuggestedSaleForm[]): string {
  const names = applicableSuggestions.map((s) => s.name.trim().toLowerCase()).filter(Boolean);
  if (names.includes('quintal')) {
    return '¿También lo vendés por quintal, arroba u otra medida?';
  }
  if (names.includes('blíster') || names.includes('blister')) {
    return '¿También lo vendés por blíster, caja u otra medida?';
  }
  if (names.length >= 2) {
    return `¿También lo vendés por ${names[0]}, ${names[1]} u otra medida?`;
  }
  if (names.length === 1) {
    return `¿También lo vendés por ${names[0]} u otra medida?`;
  }
  return '¿También lo vendés por caja, paquete u otra medida?';
}

export interface IndustryProductPlaceholders {
  productName: string;
  serviceName: string;
  description: string;
  customMeasure: string;
  wholesaleMinQty: string;
}

export function getIndustryProductPlaceholders(params: {
  industryCode?: string | null;
  industryName?: string | null;
  businessType?: string | null;
  posVertical?: string | null;
  salonProfile?: string | null;
  isPharmacy?: boolean;
}): IndustryProductPlaceholders {
  const profile = resolveIndustryProfileKey(params);
  switch (profile) {
    case 'farmacia':
      return {
        productName: 'Ej. Acetaminofén 500 mg, Amoxicilina 500 mg',
        serviceName: 'Ej. Toma de presión, Inyección intramuscular',
        description: 'Indicaciones, concentración o notas visibles en ficha...',
        customMeasure: 'Ej. Ampolla, Parche, Jeringa',
        wholesaleMinQty: 'Ej. 10',
      };
    case 'abarrotes':
      return {
        productName: 'Ej. Arroz Grano de Oro, Coca Cola 500 ml',
        serviceName: 'Ej. Canasta básica, Combo familiar',
        description: 'Presentación, marca o notas breves del producto...',
        customMeasure: 'Ej. Saco, Bolsa, Botella',
        wholesaleMinQty: 'Ej. 6',
      };
    case 'ferreteria':
      return {
        productName: 'Ej. Clavo 2 pulgadas, Tubo PVC 1/2", Pintura blanca',
        serviceName: 'Ej. Corte de madera, Instalación de llave',
        description: 'Calibre, material o especificaciones técnicas...',
        customMeasure: 'Ej. Varilla, Pliego, Rollo',
        wholesaleMinQty: 'Ej. 12',
      };
    case 'repuestos_taller':
      return {
        productName: 'Ej. Filtro de aceite, Aceite 20W-50, Pastillas de freno',
        serviceName: 'Ej. Cambio de aceite, Afinamiento completo',
        description: 'Compatibilidad, modelo o notas técnicas...',
        customMeasure: 'Ej. Kit, Set, Frasco',
        wholesaleMinQty: 'Ej. 6',
      };
    case 'restaurante':
      return {
        productName: 'Ej. Pollo asado, Gaseosa 500 ml, Café americano',
        serviceName: 'Ej. Combo almuerzo, Desayuno típico',
        description: 'Ingredientes, acompañamientos o notas del platillo...',
        customMeasure: 'Ej. Plato, Vaso, Bandeja',
        wholesaleMinQty: 'Ej. 6',
      };
    case 'ropa_calzado':
      return {
        productName: 'Ej. Camisa Polo talla M, Tenis deportivos',
        serviceName: 'Ej. Ruedo de pantalón, Ajuste de prenda',
        description: 'Tela, estilo o notas breves del artículo...',
        customMeasure: 'Ej. Par, Juego, Paquete',
        wholesaleMinQty: 'Ej. 6',
      };
    case 'salon_belleza':
      return {
        productName: 'Ej. Shampoo 500 ml, Crema hidratante',
        serviceName: 'Ej. Corte de cabello, Tinte completo',
        description: 'Detalles del producto o del servicio...',
        customMeasure: 'Ej. Frasco, Tubo, Aplicación',
        wholesaleMinQty: 'Ej. 6',
      };
    case 'tecnologia':
      return {
        productName: 'Ej. Cargador USB-C 20W, Audífonos Bluetooth',
        serviceName: 'Ej. Cambio de pantalla, Mantenimiento preventivo',
        description: 'Modelo, garantía o especificaciones técnicas...',
        customMeasure: 'Ej. Caja, Set, Par',
        wholesaleMinQty: 'Ej. 6',
      };
    default:
      return {
        productName: 'Ej. Coca Cola 500 ml, Cuaderno universitario',
        serviceName: 'Ej. Combo promocional, Servicio a domicilio',
        description: 'Notas breves o detalles visibles en ficha...',
        customMeasure: 'Ej. Saco, Paquete, Frasco',
        wholesaleMinQty: 'Ej. 6',
      };
  }
}
