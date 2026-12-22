import type {
  AiInvoiceScanLineCheck,
  AiInvoiceScanSuspectHint,
  AiInvoiceScanSuspectLine,
} from 'api-client';

/**
 * 392c — Réplica exacta de la regla del API 392a (`invoice-line-check.util.ts`)
 * para recalcular en vivo al editar cantidad, costo o empaque en la revisión de factura:
 * - LINE_TOTAL_MISMATCH: |quantity × costInReadMode − lineTotal| > máx(0.10, 0.5 % de |lineTotal|)
 * - COST_OUTLIER: costo base sin IVA > 3× o < 1/3 del último costo base registrado
 * - UNKNOWN: sin importe impreso (y sin outlier)
 * - OK: línea coherente
 */

export const LINE_TOTAL_MIN_TOLERANCE = 0.1;
export const LINE_TOTAL_REL_TOLERANCE = 0.005; // 0.5 %
export const COST_OUTLIER_MAX_RATIO = 3;
export const COST_OUTLIER_MIN_RATIO = 1 / 3;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function formatMoneyEs(n: number): string {
  return n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function calcLineTotalTolerance(expectedLineTotal: number): number {
  return Math.max(
    LINE_TOTAL_MIN_TOLERANCE,
    Math.abs(expectedLineTotal) * LINE_TOTAL_REL_TOLERANCE,
  );
}

export interface LiveInvoiceLineCheckInput {
  quantity: number;
  /** Costo de la línea en el MISMO modo de IVA en que fue leída la factura */
  costInReadTaxMode: number | null;
  /** Costo sin IVA de la línea para comparar contra lastBaseUnitCost */
  costWithoutTax: number | null;
  /** Importe impreso en la factura (`lineTotal`), null si la factura no trae importe por línea */
  printedLineTotal: number | null;
  conversionFactor?: number | null;
  lastBaseUnitCost?: number | null;
  currencySymbol?: string;
}

export function checkInvoiceLineLive(
  input: LiveInvoiceLineCheckInput,
): AiInvoiceScanLineCheck {
  const currencySymbol = input.currencySymbol || 'C$';
  const qty = Number(input.quantity);
  const rawCost =
    input.costInReadTaxMode != null && Number.isFinite(Number(input.costInReadTaxMode))
      ? Number(input.costInReadTaxMode)
      : null;

  const computed =
    rawCost != null && Number.isFinite(qty) && qty > 0
      ? round2(qty * rawCost)
      : null;
  const expected =
    input.printedLineTotal != null && Number.isFinite(Number(input.printedLineTotal))
      ? round2(Number(input.printedLineTotal))
      : null;
  const lastBaseUnitCost =
    input.lastBaseUnitCost != null &&
    Number.isFinite(Number(input.lastBaseUnitCost)) &&
    Number(input.lastBaseUnitCost) > 0
      ? round4(Number(input.lastBaseUnitCost))
      : null;

  // 1. Importe impreso vs quantity × costo en el modo de IVA leído
  if (expected != null && computed != null) {
    const tol = calcLineTotalTolerance(expected);
    if (Math.abs(computed - expected) > tol) {
      return {
        status: 'LINE_TOTAL_MISMATCH',
        expected,
        computed,
        lastBaseUnitCost,
        message: `El total de esta línea no coincide con la factura: dice ${currencySymbol}${formatMoneyEs(expected)}, calculado ${currencySymbol}${formatMoneyEs(computed)}.`,
      };
    }
  }

  // 2. Costo base contra el último costo base conocido (> 3× o < 1/3)
  if (lastBaseUnitCost != null && rawCost != null && rawCost > 0) {
    const factor =
      input.conversionFactor != null &&
      Number.isFinite(Number(input.conversionFactor)) &&
      Number(input.conversionFactor) > 0
        ? Number(input.conversionFactor)
        : 1;
    const costForBase =
      input.costWithoutTax != null &&
      Number.isFinite(Number(input.costWithoutTax)) &&
      Number(input.costWithoutTax) > 0
        ? Number(input.costWithoutTax)
        : rawCost;
    const baseCost = round4(costForBase / factor);
    const ratio = baseCost / lastBaseUnitCost;

    if (ratio > COST_OUTLIER_MAX_RATIO) {
      return {
        status: 'COST_OUTLIER',
        expected,
        computed,
        lastBaseUnitCost,
        message: `El costo base (${currencySymbol}${formatMoneyEs(baseCost)}) es ${ratio.toFixed(1)}× mayor al último costo registrado (${currencySymbol}${formatMoneyEs(lastBaseUnitCost)}). Revisá este precio.`,
      };
    }
    if (ratio < COST_OUTLIER_MIN_RATIO) {
      return {
        status: 'COST_OUTLIER',
        expected,
        computed,
        lastBaseUnitCost,
        message: `El costo base (${currencySymbol}${formatMoneyEs(baseCost)}) es menos de un tercio del último costo registrado (${currencySymbol}${formatMoneyEs(lastBaseUnitCost)}). Revisá este precio.`,
      };
    }
  }

  // 3. Sin importe impreso (y sin outlier) -> UNKNOWN
  if (expected == null || computed == null) {
    return {
      status: 'UNKNOWN',
      expected,
      computed,
      lastBaseUnitCost,
      message: null,
    };
  }

  // 4. Coherente
  return {
    status: 'OK',
    expected,
    computed,
    lastBaseUnitCost,
    message: null,
  };
}

export function buildLiveSuspectLines(
  lines: Array<{
    lineNumber: number;
    description: string;
    quantity: number;
    conversionFactor?: number | null;
    lineCheck: AiInvoiceScanLineCheck | null;
  }>,
): {
  suspectLines: AiInvoiceScanSuspectLine[];
  suspectHint?: AiInvoiceScanSuspectHint;
} {
  const suspects: AiInvoiceScanSuspectLine[] = [];

  for (const line of lines) {
    const lc = line.lineCheck;
    if (!lc) continue;
    if (lc.status === 'LINE_TOTAL_MISMATCH') {
      const contribution =
        lc.computed != null && lc.expected != null
          ? round2(lc.computed - lc.expected)
          : 0;
      suspects.push({
        lineNumber: line.lineNumber,
        description: line.description,
        status: 'LINE_TOTAL_MISMATCH',
        contribution,
      });
    } else if (lc.status === 'COST_OUTLIER') {
      const factor =
        line.conversionFactor != null && Number(line.conversionFactor) > 0
          ? Number(line.conversionFactor)
          : 1;
      const expectedFromHist =
        lc.lastBaseUnitCost != null
          ? round2(line.quantity * lc.lastBaseUnitCost * factor)
          : null;
      const contribution =
        lc.computed != null && expectedFromHist != null
          ? round2(lc.computed - expectedFromHist)
          : lc.computed ?? 0;
      suspects.push({
        lineNumber: line.lineNumber,
        description: line.description,
        status: 'COST_OUTLIER',
        contribution,
      });
    }
  }

  suspects.sort(
    (a, b) =>
      Math.abs(b.contribution) - Math.abs(a.contribution) ||
      (a.status === 'LINE_TOTAL_MISMATCH' ? 0 : 1) -
        (b.status === 'LINE_TOTAL_MISMATCH' ? 0 : 1) ||
      a.lineNumber - b.lineNumber,
  );

  if (suspects.length === 0) {
    return {
      suspectLines: [],
      suspectHint: 'MISSING_LINE_OR_DISCOUNT',
    };
  }

  return { suspectLines: suspects };
}
