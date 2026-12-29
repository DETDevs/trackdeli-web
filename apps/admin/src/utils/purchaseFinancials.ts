/**
 * Utilidades de cálculo financiero de compras (#452c) alineadas al contrato #452a del API.
 * - `subtotal` es SIEMPRE sin IVA y antes del descuento general.
 * - `discountAmount` (descuento general) es SIEMPRE sin IVA.
 * - `taxRate` se normaliza a decimal 0-1 (ej. 0.15 para 15 %).
 * - El reparto del descuento general e IVA usa el método de mayor resto (Largest Remainder) sin perder centavos.
 */

export const PURCHASE_HEADER_RECONCILIATION_TOLERANCE = 1.0;

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function round4(n: number): number {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

/**
 * Normaliza una tasa de IVA a formato decimal 0-1 (ej. 15 -> 0.15, 0.15 -> 0.15).
 */
export function normalizeTaxRateDecimal(raw?: number | null): number | null {
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  const n = Number(raw);
  if (n <= 0) return null;
  if (n > 1) return round4(n / 100);
  return round4(n);
}

/**
 * Tolerancia de conciliación de líneas contra subtotal (idéntica a #452a):
 * max(0.50, totalQty * 0.005), acotada al 0.5 % del subtotal (mínimo 0.50).
 */
export function computeLinesSubtotalTolerance(
  totalQtySum: number,
  targetSubtotal: number,
): number {
  const byQty = Math.max(0.5, Math.max(0, totalQtySum) * 0.005);
  const byPct = Math.max(0.5, Math.abs(targetSubtotal) * 0.005);
  return round2(Math.min(byQty, byPct));
}

/**
 * Reparte `totalAmount` en centavos proporcionalmente a `weights` mediante el método de mayor resto.
 */
export function distributeAmountLargestRemainder(
  totalAmount: number,
  weights: number[],
): number[] {
  const count = weights.length;
  if (count === 0) return [];
  const totalCents = Math.round(round2(totalAmount) * 100);
  if (totalCents === 0) return new Array<number>(count).fill(0);

  const safeWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const weightSum = safeWeights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) return new Array<number>(count).fill(0);

  const sign = totalCents < 0 ? -1 : 1;
  const absTotalCents = Math.abs(totalCents);

  const floors = new Array<number>(count).fill(0);
  const remainders: Array<{ idx: number; rem: number }> = [];
  let sumFloor = 0;

  for (let i = 0; i < count; i++) {
    const exact = (absTotalCents * safeWeights[i]) / weightSum;
    const fl = Math.floor(exact);
    floors[i] = fl;
    sumFloor += fl;
    remainders.push({ idx: i, rem: exact - fl });
  }

  let leftover = absTotalCents - sumFloor;
  remainders.sort((a, b) => b.rem - a.rem || a.idx - b.idx);
  for (let i = 0; i < leftover && i < remainders.length; i++) {
    floors[remainders[i].idx] += 1;
  }

  return floors.map((c) => round2((sign * c) / 100));
}

export interface PurchaseFinancialCheckTarget {
  taxAmount?: number | null;
  discountAmount?: number | null;
  costIncludesTax?: boolean | null;
}

/**
 * Determina si una compra guardada tiene desglose financiero (#452a).
 * Las compras viejas (sin IVA, sin descuento y con costIncludesTax === null/undefined) se tratan como legadas.
 */
export function hasPurchaseFinancialBreakdown(
  purchase?: PurchaseFinancialCheckTarget | null,
): boolean {
  if (!purchase) return false;
  return (
    (purchase.taxAmount != null && Number(purchase.taxAmount) > 0) ||
    (purchase.discountAmount != null && Number(purchase.discountAmount) > 0) ||
    (purchase.costIncludesTax !== null && purchase.costIncludesTax !== undefined)
  );
}

export interface FinancialLineInput {
  quantity: number;
  unitCost: number;
  conversionFactor?: number | null;
  taxExempt?: boolean | null;
  explicitTaxAmount?: number | null;
}

export interface ComputedFinancialLine {
  lineBasisAmount: number;
  lineExTaxBasis: number;
  generalDiscountShare: number;
  lineNetExTax: number;
  lineTaxAmount: number;
  /** Costo unitario neto que entra al inventario (en unidad de compra) */
  finalUnitCost: number;
  /** Costo unitario base neto (dividido por conversionFactor) para "Crear producto" */
  finalBaseUnitCost: number;
  /** Subtotal neto que entra al inventario en esta línea */
  finalInventorySubtotal: number;
}

export interface PurchaseFinancialSummaryInput {
  lines: FinancialLineInput[];
  /** Subtotal de cabecera sin IVA antes del descuento general (null = derivar de líneas) */
  subtotal?: number | null;
  /** Descuento general al pie sin IVA */
  discountAmount?: number | null;
  /** Porcentaje de descuento general (0-100) */
  discountPct?: number | null;
  /** IVA total de la factura */
  taxAmount?: number | null;
  /** Tasa de IVA (decimal 0-1 o 0-100) */
  taxRate?: number | null;
  /** Total impreso de la factura (null = usar el calculado) */
  invoiceTotal?: number | null;
  /** true = costos de inventario con IVA; false = costos de inventario sin IVA */
  costIncludesTax: boolean;
  /** true en factura leída / compra manual (unitCost previo a descuento general); false en corrección de compra ya guardada */
  applyGeneralDiscountToItems: boolean;
}

export interface PurchaseFinancialSummaryResult {
  subtotal: number;
  discountAmount: number;
  discountPct: number | null;
  netSubtotal: number;
  taxAmount: number;
  taxRate: number | null;
  calculatedInvoiceTotal: number;
  invoiceTotal: number;
  inventoryCostTotal: number;
  linesSumRaw: number;
  linesExTaxSum: number;
  headerDiff: number;
  linesDiff: number;
  linesTolerance: number;
  hasHeaderMismatch: boolean;
  hasLinesMismatch: boolean;
  hasAnyMismatch: boolean;
  discountOrderSuspect: boolean;
  allTaxExemptWithTax: boolean;
  lines: ComputedFinancialLine[];
}

/**
 * Espeja la lógica de `computePurchaseFinancials` (#452a) en el cliente para
 * vista previa exacta, detección de descuadres y precarga de "Crear producto".
 */
export function computePurchaseFinancialSummary(
  input: PurchaseFinancialSummaryInput,
): PurchaseFinancialSummaryResult {
  const safeLines = input.lines || [];
  const normalizedTaxRate = normalizeTaxRateDecimal(input.taxRate);
  const taxAmount = round2(Math.max(0, Number(input.taxAmount ?? 0) || 0));
  const costIncludesTax = Boolean(input.costIncludesTax);
  const applyGeneralDiscount = Boolean(input.applyGeneralDiscountToItems);

  let totalQtySum = 0;
  let linesSumRaw = 0;
  const lineBasisAmounts = safeLines.map((l) => {
    const qty = Math.max(0, Number(l.quantity) || 0);
    const uc = Math.max(0, Number(l.unitCost) || 0);
    totalQtySum += qty;
    const basis = round2(qty * uc);
    linesSumRaw += basis;
    return basis;
  });
  linesSumRaw = round2(linesSumRaw);

  let effectiveRateForConversion = normalizedTaxRate;
  if (effectiveRateForConversion == null && taxAmount > 0) {
    const approxBase =
      input.subtotal != null && Number(input.subtotal) > 0
        ? Math.max(0.01, Number(input.subtotal) - (Number(input.discountAmount ?? 0) || 0))
        : input.invoiceTotal != null && Number(input.invoiceTotal) > taxAmount
          ? Number(input.invoiceTotal) - taxAmount
          : null;
    if (approxBase != null && approxBase > 0) {
      effectiveRateForConversion = round4(taxAmount / approxBase);
    }
  }

  const lineExTaxBasis = safeLines.map((l, i) => {
    const basis = lineBasisAmounts[i];
    if (!costIncludesTax || taxAmount === 0 || l.taxExempt) return basis;
    if (l.explicitTaxAmount != null && Number.isFinite(Number(l.explicitTaxAmount))) {
      return round2(Math.max(0, basis - Number(l.explicitTaxAmount)));
    }
    if (effectiveRateForConversion != null && effectiveRateForConversion > 0) {
      return round2(basis / (1 + effectiveRateForConversion));
    }
    return basis;
  });
  const linesExTaxSum = round2(lineExTaxBasis.reduce((acc, n) => acc + n, 0));

  const rawDiscountAmount =
    input.discountAmount != null && Number.isFinite(Number(input.discountAmount))
      ? round2(Math.max(0, Number(input.discountAmount)))
      : null;
  const rawDiscountPct =
    input.discountPct != null && Number.isFinite(Number(input.discountPct))
      ? round4(Math.max(0, Number(input.discountPct)))
      : null;

  let subtotal: number;
  if (input.subtotal != null && Number.isFinite(Number(input.subtotal))) {
    subtotal = round2(Math.max(0, Number(input.subtotal)));
  } else if (applyGeneralDiscount) {
    subtotal = linesExTaxSum;
  } else {
    const baseNet = costIncludesTax ? round2(Math.max(0, linesSumRaw - taxAmount)) : linesSumRaw;
    if (rawDiscountAmount != null) {
      subtotal = round2(baseNet + rawDiscountAmount);
    } else if (rawDiscountPct != null && rawDiscountPct > 0 && rawDiscountPct < 100) {
      subtotal = round2(baseNet / (1 - rawDiscountPct / 100));
    } else {
      subtotal = baseNet;
    }
  }

  let discountAmount = 0;
  let discountPct: number | null = null;
  if (rawDiscountAmount != null) {
    discountAmount = rawDiscountAmount;
    if (rawDiscountPct != null && rawDiscountPct > 0) {
      discountPct = rawDiscountPct;
    } else if (discountAmount > 0 && subtotal > 0) {
      discountPct = round4((discountAmount / subtotal) * 100);
    }
  } else if (rawDiscountPct != null && rawDiscountPct > 0) {
    discountPct = Math.min(100, rawDiscountPct);
    discountAmount = round2(subtotal * (discountPct / 100));
  }

  const netSubtotal = round2(Math.max(0, subtotal - discountAmount));
  const calculatedInvoiceTotal = round2(netSubtotal + taxAmount);
  const invoiceTotal =
    input.invoiceTotal != null && Number.isFinite(Number(input.invoiceTotal))
      ? round2(Math.max(0, Number(input.invoiceTotal)))
      : calculatedInvoiceTotal;

  // Sospecha de orden descuento después de IVA
  let discountOrderSuspect = false;
  if (discountAmount > 0 && taxAmount > 0) {
    if (discountPct != null && discountPct > 0) {
      const expectedBefore = round2(subtotal * (discountPct / 100));
      const wrongAfter = round2((subtotal + taxAmount) * (discountPct / 100));
      if (
        Math.abs(discountAmount - expectedBefore) > PURCHASE_HEADER_RECONCILIATION_TOLERANCE &&
        Math.abs(discountAmount - wrongAfter) <= PURCHASE_HEADER_RECONCILIATION_TOLERANCE
      ) {
        discountOrderSuspect = true;
      }
    }
    if (normalizedTaxRate != null && normalizedTaxRate > 0) {
      const maxTaxAfterDiscount = round2(netSubtotal * normalizedTaxRate);
      if (taxAmount > maxTaxAfterDiscount + PURCHASE_HEADER_RECONCILIATION_TOLERANCE) {
        discountOrderSuspect = true;
      }
    }
  }

  const headerDiff = round2(invoiceTotal - calculatedInvoiceTotal);
  const hasHeaderMismatch = Math.abs(headerDiff) > PURCHASE_HEADER_RECONCILIATION_TOLERANCE;

  const targetSubtotalForCheck = applyGeneralDiscount ? subtotal : netSubtotal;
  const linesSumForCheck = applyGeneralDiscount
    ? costIncludesTax
      ? linesExTaxSum
      : linesSumRaw
    : costIncludesTax
      ? round2(linesSumRaw - taxAmount)
      : linesSumRaw;
  const linesTolerance = computeLinesSubtotalTolerance(totalQtySum, targetSubtotalForCheck);
  const linesDiff = round2(linesSumForCheck - targetSubtotalForCheck);
  const hasLinesMismatch = Math.abs(linesDiff) > linesTolerance;

  const taxableWeights = safeLines.map((l) => (l.taxExempt ? 0 : 1));
  const allTaxExemptWithTax =
    taxAmount > 0 && safeLines.length > 0 && taxableWeights.every((w) => w === 0);

  const generalDiscountShares =
    applyGeneralDiscount && discountAmount > 0
      ? distributeAmountLargestRemainder(discountAmount, lineExTaxBasis)
      : new Array<number>(safeLines.length).fill(0);

  const lineNetExTaxList = safeLines.map((_, i) =>
    round2(Math.max(0, lineExTaxBasis[i] - generalDiscountShares[i])),
  );

  let perLineTax: number[];
  if (taxAmount === 0) {
    perLineTax = new Array<number>(safeLines.length).fill(0);
  } else {
    const weights = lineNetExTaxList.map((amt, i) => (safeLines[i].taxExempt ? 0 : amt));
    perLineTax = distributeAmountLargestRemainder(taxAmount, weights);
  }

  let inventoryCostTotal = 0;
  const computedLines: ComputedFinancialLine[] = safeLines.map((l, i) => {
    const qty = Math.max(0, Number(l.quantity) || 0);
    const factor =
      l.conversionFactor != null && Number(l.conversionFactor) > 0
        ? Number(l.conversionFactor)
        : 1;
    const share = generalDiscountShares[i] ?? 0;
    const lineTax = perLineTax[i] ?? 0;
    const netExTax = lineNetExTaxList[i] ?? 0;

    let finalUnitCost: number;
    let finalInventorySubtotal: number;
    if (applyGeneralDiscount && discountAmount > 0) {
      finalInventorySubtotal = costIncludesTax ? round2(netExTax + lineTax) : netExTax;
      finalUnitCost = qty > 0 ? round4(finalInventorySubtotal / qty) : 0;
    } else {
      finalUnitCost = round4(Math.max(0, Number(l.unitCost) || 0));
      finalInventorySubtotal = lineBasisAmounts[i];
    }

    inventoryCostTotal += finalInventorySubtotal;
    const finalBaseUnitCost = factor > 1 ? round4(finalUnitCost / factor) : finalUnitCost;

    return {
      lineBasisAmount: lineBasisAmounts[i],
      lineExTaxBasis: lineExTaxBasis[i],
      generalDiscountShare: share,
      lineNetExTax: netExTax,
      lineTaxAmount: lineTax,
      finalUnitCost,
      finalBaseUnitCost,
      finalInventorySubtotal,
    };
  });

  inventoryCostTotal = round2(inventoryCostTotal);

  return {
    subtotal,
    discountAmount,
    discountPct,
    netSubtotal,
    taxAmount,
    taxRate: normalizedTaxRate ?? effectiveRateForConversion,
    calculatedInvoiceTotal,
    invoiceTotal,
    inventoryCostTotal,
    linesSumRaw,
    linesExTaxSum,
    headerDiff,
    linesDiff,
    linesTolerance,
    hasHeaderMismatch,
    hasLinesMismatch,
    hasAnyMismatch: hasHeaderMismatch || hasLinesMismatch,
    discountOrderSuspect,
    allTaxExemptWithTax,
    lines: computedLines,
  };
}
