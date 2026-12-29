import { jsPDF } from 'jspdf';
import type { CashRegisterTipsSummary } from 'api-client';
import { formatCurrency } from './formatters';
import { formatManaguaDateTime } from './dateManagua';
import { escapeHtml } from './receiptHtml';
import { downloadBlob, type ReceiptBusinessInfo } from './receiptPdf';

export interface CashCloseBusinessContext extends ReceiptBusinessInfo {
  branchName?: string | null;
}

export interface CashClosePaymentMethodRow {
  key: string;
  label: string;
  count: number;
  amount: number;
  currency?: 'NIO' | 'USD';
}

export interface CashCloseMovementRow {
  id?: string;
  time: string;
  type: 'IN' | 'OUT';
  source?: string | null;
  reason: string;
  amount: number;
  currency: string;
}

export interface CashCloseCreditPaymentSummary {
  count: number;
  total: number;
}

export interface CashCloseDocumentData {
  registerId: string;
  businessName: string;
  branchName?: string | null;
  businessAddress?: string | null;
  businessPhone?: string | null;
  businessTaxId?: string | null;
  stationName: string;
  cashierName: string;
  openedAt: string;
  closedAt: string;
  durationFormatted: string;
  currency: string;

  isBlindClose: boolean;
  isReprint: boolean;
  detailFetchFailed: boolean;

  openingCash: number | null;
  closingCash: number;
  expectedCash: number | null;
  difference: number | null;

  hasUsd: boolean;
  expectedCashUsd: number | null;
  closingCashUsd: number | null;
  differenceUsd: number | null;

  // Ventas (solo en modo no ciego)
  activeSalesCount: number;
  paymentMethods: CashClosePaymentMethodRow[];
  totalSales: number | null;
  salesCash: number | null;
  creditPayments?: CashCloseCreditPaymentSummary | null;

  returnsCount: number;
  returnsAmount: number;
  voidsCount: number;
  voidsAmount: number;

  // Movimientos de efectivo (solo en modo no ciego)
  movements: CashCloseMovementRow[];
  movementsIn: number | null;
  movementsOut: number | null;
  creditPaymentsIn: number | null;
  creditPaymentsInUsd: number | null;
  otherMovementsIn: number | null;
  otherMovementsInUsd: number | null;

  // Propinas (solo en modo no ciego)
  tipsSummary?: CashRegisterTipsSummary | null;

  // Diferencia y observaciones (nunca impresos en cierre a ciegas)
  discrepancyReason?: string | null;
  discrepancyNote?: string | null;
  discrepancyAuthorizerName?: string | null;
  notes?: string | null;
}

const DISCREPANCY_REASON_LABELS: Record<string, string> = {
  FALTANTE_CONTEO: 'Faltante en conteo',
  SOBRANTE_CAMBIO: 'Sobrante por cambio no reclamado',
  ERROR_DE_COBRO: 'Error de cobro',
  VUELTO_INCORRECTO: 'Vuelto incorrecto',
  GASTO_NO_REGISTRADO: 'Gasto no registrado',
  RETIRO_NO_REGISTRADO: 'Retiro no registrado',
  OTRO: 'Otro motivo',
};

export function getCashCloseDiscrepancyReasonLabel(reason?: string | null): string {
  if (!reason) return '';
  const key = String(reason).trim().toUpperCase();
  return DISCREPANCY_REASON_LABELS[key] || String(reason).replace(/_/g, ' ');
}

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function formatDuration(openedAt?: string | null, closedAt?: string | null): string {
  if (!openedAt) return '0 min';
  const start = new Date(openedAt).getTime();
  const end = closedAt ? new Date(closedAt).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '0 min';
  const totalMins = Math.floor((end - start) / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days} d ${hours} h ${mins} min`;
  if (hours > 0) return `${hours} h ${mins} min`;
  return `${mins} min`;
}

function formatMovementTimeManagua(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('es-NI', {
      timeZone: 'America/Managua',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return d.toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' });
  }
}

function sanitizePdfText(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u00B7/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatUsdAmount(val?: number | null): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return 'US$ 0.00';
  return `US$ ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function resolveStationLabel(reg: any, fallbackName?: string | null): string {
  const explicit = (reg?.deviceName || fallbackName || '').trim();
  if (explicit) return explicit;
  const src = String(reg?.registerSource || '').toUpperCase();
  if (src === 'WEB') return 'Caja web';
  if (src === 'MOBILE') return 'Caja móvil';
  return 'Caja principal';
}

export interface BuildCashCloseDocumentParams {
  register: any;
  summary?: any;
  businessInfo?: CashCloseBusinessContext | null;
  currency?: string;
  isBlindClose?: boolean;
  isReprint?: boolean;
  detailFetchFailed?: boolean;
  fallbackCashierName?: string | null;
  fallbackStationName?: string | null;
  fallbackOpenedAt?: string | null;
  fallbackOpeningCash?: number | null;
  fallbackClosingCash?: number | null;
}

/**
 * Construye el modelo único para impresión 80 mm y PDF tamaño carta (#453b).
 * - Los montos principales (totalSales, totalCash, totalCard, totalTransfer, expectedCash,
 *   closingCash, difference, movementsIn, movementsOut) provienen directamente del cierre/API.
 * - Conteos por método excluyen ventas anuladas (CANCELLED/VOIDED).
 * - En cierre a ciegas omite esperado, diferencia, motivo/nota, ventas y movimientos.
 */
export function buildCashCloseDocumentData(
  params: BuildCashCloseDocumentParams,
): CashCloseDocumentData {
  const reg = params.register || {};
  const sum = params.summary || {};
  const biz = params.businessInfo || {};
  const currency = params.currency || 'NIO';

  const rawExpected =
    reg.expectedCash !== undefined
      ? toNumOrNull(reg.expectedCash)
      : sum.currentCash !== undefined
        ? toNumOrNull(sum.currentCash)
        : null;

  const isBlindClose = Boolean(params.isBlindClose || rawExpected === null);
  const detailFetchFailed = !isBlindClose && Boolean(params.detailFetchFailed);

  const businessName = (biz.name || 'NEXOL POS').trim() || 'NEXOL POS';
  const rawBranchName = (biz.branchName || '').trim();
  const branchName =
    rawBranchName && rawBranchName.toLowerCase() !== businessName.toLowerCase()
      ? rawBranchName
      : null;

  const cashierName =
    reg.openedBy?.name ||
    reg.cashier?.name ||
    params.fallbackCashierName ||
    'Cajero';

  const openedAt = reg.openedAt || params.fallbackOpenedAt || new Date().toISOString();
  const closedAt = reg.closedAt || new Date().toISOString();
  const openingCash =
    toNumOrNull(reg.openingCash ?? reg.initialAmount) ??
    toNumOrNull(params.fallbackOpeningCash);
  const closingCash =
    toNumOrNull(reg.closingCash ?? reg.actualAmount) ??
    toNumOrNull(params.fallbackClosingCash) ??
    0;

  const expectedCash = isBlindClose ? null : rawExpected;
  const difference = isBlindClose
    ? null
    : (toNumOrNull(reg.difference) ??
      (expectedCash != null ? Math.round((closingCash - expectedCash) * 100) / 100 : null));

  const closingCashUsd = toNumOrNull(reg.closingCashUsd);
  const expectedCashUsd = isBlindClose ? null : toNumOrNull(reg.expectedCashUsd);
  const differenceUsd = isBlindClose
    ? null
    : (toNumOrNull(reg.differenceUsd) ??
      (expectedCashUsd != null && closingCashUsd != null
        ? Math.round((closingCashUsd - expectedCashUsd) * 100) / 100
        : null));
  const hasUsd = Boolean(
    (closingCashUsd != null && closingCashUsd > 0) ||
      (!isBlindClose && expectedCashUsd != null && expectedCashUsd > 0) ||
      (!isBlindClose && differenceUsd != null && Math.abs(differenceUsd) > 0),
  );

  // Totales oficiales del API (sin recalcular)
  const totalSales = isBlindClose ? null : toNumOrNull(sum.totalSales ?? reg.totalSales);
  const salesCash = isBlindClose ? null : toNumOrNull(sum.totalCash ?? reg.totalCash);
  const salesCashUsd = isBlindClose ? null : toNumOrNull(sum.totalCashUsd ?? reg.totalCashUsd);
  const salesCard = isBlindClose ? null : toNumOrNull(sum.totalCard ?? reg.totalCard);
  const salesTransfer = isBlindClose ? null : toNumOrNull(sum.totalTransfer ?? reg.totalTransfer);

  // Conteos por método (excluyendo ventas anuladas), devoluciones y anulaciones a partir de sales[]
  let activeSalesCount = 0;
  let cashCount = 0;
  let cashUsdCount = 0;
  let cardCount = 0;
  let transferCount = 0;
  let creditCount = 0;
  let pedidosYaAppCount = 0;
  let otherCount = 0;

  let creditTotal = 0;
  let pedidosYaAppTotal = 0;
  let otherTotal = 0;

  let returnsCount = 0;
  let returnsAmount = 0;
  let voidsCount = 0;
  let voidsAmount = 0;

  const rawSales: any[] = !isBlindClose && Array.isArray(reg.sales) ? reg.sales : [];

  if (!isBlindClose && rawSales.length > 0) {
    for (const s of rawSales) {
      const status = String(s?.status || '').toUpperCase();
      if (status === 'CANCELLED' || status === 'VOIDED') {
        voidsCount += 1;
        voidsAmount += Number(s?.total || 0);
        continue;
      }

      activeSalesCount += 1;

      if (Array.isArray(s?.returns) && s.returns.length > 0) {
        for (const r of s.returns) {
          returnsCount += 1;
          returnsAmount += Number(r?.refundAmount || 0);
        }
      }

      const seenInSale = new Set<string>();
      if (Array.isArray(s?.payments) && s.payments.length > 0) {
        for (const p of s.payments) {
          const m = String(p?.method || '').toUpperCase();
          const pCurr = String(p?.currency || 'NIO').toUpperCase();
          const amt = Number(p?.amountBase ?? p?.amount ?? 0);
          if (m === 'EFECTIVO' || m === 'CASH') {
            if (pCurr === 'USD') seenInSale.add('CASH_USD');
            else seenInSale.add('CASH');
          } else if (m === 'TARJETA' || m === 'CARD') {
            seenInSale.add('CARD');
          } else if (m === 'TRANSFERENCIA' || m === 'TRANSFER') {
            seenInSale.add('TRANSFER');
          } else if (m === 'CREDITO' || m === 'CREDIT') {
            seenInSale.add('CREDIT');
            creditTotal += amt;
          } else if (m === 'PEDIDOSYA_APP') {
            seenInSale.add('PEDIDOSYA_APP');
            pedidosYaAppTotal += amt;
          } else if (m) {
            seenInSale.add('OTHER');
            otherTotal += amt;
          }
        }
      } else {
        const m = String(s?.paymentMethod || '').toUpperCase();
        const amt = Number(s?.total || 0);
        if (m === 'EFECTIVO' || m === 'CASH') {
          seenInSale.add('CASH');
        } else if (m === 'TARJETA' || m === 'CARD') {
          seenInSale.add('CARD');
        } else if (m === 'TRANSFERENCIA' || m === 'TRANSFER') {
          seenInSale.add('TRANSFER');
        } else if (m === 'CREDITO' || m === 'CREDIT') {
          seenInSale.add('CREDIT');
          creditTotal += amt;
        } else if (m === 'PEDIDOSYA_APP' || s?.pedidosYaPaymentMode === 'APP') {
          seenInSale.add('PEDIDOSYA_APP');
          pedidosYaAppTotal += amt;
        } else if (m) {
          seenInSale.add('OTHER');
          otherTotal += amt;
        }
      }

      if (seenInSale.has('CASH')) cashCount += 1;
      if (seenInSale.has('CASH_USD')) cashUsdCount += 1;
      if (seenInSale.has('CARD')) cardCount += 1;
      if (seenInSale.has('TRANSFER')) transferCount += 1;
      if (seenInSale.has('CREDIT')) creditCount += 1;
      if (seenInSale.has('PEDIDOSYA_APP')) pedidosYaAppCount += 1;
      if (seenInSale.has('OTHER')) otherCount += 1;
    }
  } else if (!isBlindClose) {
    activeSalesCount = Number(reg.salesCount ?? sum.salesCount ?? 0);
  }

  creditTotal = Math.round(creditTotal * 100) / 100;
  pedidosYaAppTotal = Math.round(pedidosYaAppTotal * 100) / 100;
  otherTotal = Math.round(otherTotal * 100) / 100;
  returnsAmount = Math.round(returnsAmount * 100) / 100;
  voidsAmount = Math.round(voidsAmount * 100) / 100;

  const paymentMethods: CashClosePaymentMethodRow[] = [];
  if (!isBlindClose) {
    if ((salesCash != null && salesCash > 0) || cashCount > 0 || (totalSales != null && totalSales > 0)) {
      paymentMethods.push({
        key: 'CASH',
        label: 'Efectivo',
        count: cashCount,
        amount: salesCash ?? 0,
        currency: 'NIO',
      });
    }
    if ((salesCashUsd != null && salesCashUsd > 0) || cashUsdCount > 0) {
      paymentMethods.push({
        key: 'CASH_USD',
        label: 'Efectivo USD',
        count: cashUsdCount,
        amount: salesCashUsd ?? 0,
        currency: 'USD',
      });
    }
    if ((salesCard != null && salesCard > 0) || cardCount > 0) {
      paymentMethods.push({
        key: 'CARD',
        label: 'Tarjeta',
        count: cardCount,
        amount: salesCard ?? 0,
        currency: 'NIO',
      });
    }
    if ((salesTransfer != null && salesTransfer > 0) || transferCount > 0) {
      paymentMethods.push({
        key: 'TRANSFER',
        label: 'Transferencia',
        count: transferCount,
        amount: salesTransfer ?? 0,
        currency: 'NIO',
      });
    }
    if (creditTotal > 0 || creditCount > 0) {
      paymentMethods.push({
        key: 'CREDIT',
        label: 'Crédito',
        count: creditCount,
        amount: creditTotal,
        currency: 'NIO',
      });
    }
    if (pedidosYaAppTotal > 0 || pedidosYaAppCount > 0) {
      paymentMethods.push({
        key: 'PEDIDOSYA_APP',
        label: 'PedidosYa App',
        count: pedidosYaAppCount,
        amount: pedidosYaAppTotal,
        currency: 'NIO',
      });
    }
    if (otherTotal > 0 || otherCount > 0) {
      paymentMethods.push({
        key: 'OTHER',
        label: 'Otro',
        count: otherCount,
        amount: otherTotal,
        currency: 'NIO',
      });
    }
  }

  // Abonos de crédito si alguna versión del API los devuelve en el turno
  let creditPayments: CashCloseCreditPaymentSummary | null = null;
  if (!isBlindClose && Array.isArray(reg.creditPayments) && reg.creditPayments.length > 0) {
    const cpTotal = reg.creditPayments.reduce(
      (acc: number, cp: any) => acc + (Number(cp?.amount || 0) || 0),
      0,
    );
    creditPayments = {
      count: reg.creditPayments.length,
      total: Math.round(cpTotal * 100) / 100,
    };
  }

  // Movimientos de efectivo (solo en modo no ciego; excluye DRAWER_OPEN sin monto)
  const movements: CashCloseMovementRow[] = [];
  if (!isBlindClose && Array.isArray(reg.movements)) {
    for (const m of reg.movements) {
      const rawType = String(m?.rawType || m?.type || '').toUpperCase();
      if (rawType === 'DRAWER_OPEN') continue;
      const isOut = rawType === 'OUT' || rawType === 'SALIDA';
      const isIn = rawType === 'IN' || rawType === 'ENTRADA' || rawType === 'INGRESO';
      if (!isOut && !isIn) continue;
      movements.push({
        id: m.id,
        time: formatMovementTimeManagua(m.createdAt),
        type: isOut ? 'OUT' : 'IN',
        source: m.source ?? null,
        reason: String(m.concept || m.reason || (isOut ? 'Salida de caja' : 'Entrada de caja')).trim(),
        amount: Number(m.amount || 0),
        currency: String(m.currency || currency).toUpperCase(),
      });
    }
  }

  const movementsIn = isBlindClose
    ? null
    : (toNumOrNull(sum.movementsIn ?? reg.movementsIn) ??
      (movements.length > 0
        ? Math.round(
            movements
              .filter((m) => m.type === 'IN' && m.currency !== 'USD')
              .reduce((a, b) => a + b.amount, 0) * 100,
          ) / 100
        : 0));
  const movementsOut = isBlindClose
    ? null
    : (toNumOrNull(sum.movementsOut ?? reg.movementsOut) ??
      (movements.length > 0
        ? Math.round(
            movements
              .filter((m) => m.type === 'OUT' && m.currency !== 'USD')
              .reduce((a, b) => a + b.amount, 0) * 100,
          ) / 100
        : 0));

  // #463c: Separar "Abonos de clientes" de "Otras entradas" sin sumarlos dos veces.
  // En cierre a ciegas siempre vienen en null.
  const rawCreditPaymentsIn = isBlindClose
    ? null
    : toNumOrNull(sum.creditPaymentsIn ?? reg.creditPaymentsIn ?? reg.closingBreakdown?.creditPaymentsIn);
  const rawOtherMovementsIn = isBlindClose
    ? null
    : toNumOrNull(sum.otherMovementsIn ?? reg.otherMovementsIn ?? reg.closingBreakdown?.otherMovementsIn);
  const rawCreditPaymentsInUsd = isBlindClose
    ? null
    : toNumOrNull(sum.creditPaymentsInUsd ?? reg.creditPaymentsInUsd ?? reg.closingBreakdown?.creditPaymentsInUsd);
  const rawOtherMovementsInUsd = isBlindClose
    ? null
    : toNumOrNull(sum.otherMovementsInUsd ?? reg.otherMovementsInUsd ?? reg.closingBreakdown?.otherMovementsInUsd);

  let creditPaymentsIn: number | null = rawCreditPaymentsIn;
  let otherMovementsIn: number | null = rawOtherMovementsIn;
  let creditPaymentsInUsd: number | null = rawCreditPaymentsInUsd;
  let otherMovementsInUsd: number | null = rawOtherMovementsInUsd;

  if (!isBlindClose && creditPaymentsIn === null && otherMovementsIn === null && movements.length > 0) {
    const inNio = movements.filter((m) => m.type === 'IN' && m.currency !== 'USD');
    if (inNio.length > 0) {
      creditPaymentsIn =
        Math.round(
          inNio
            .filter((m) => m.source === 'CREDIT_PAYMENT')
            .reduce((a, b) => a + b.amount, 0) * 100,
        ) / 100;
      otherMovementsIn =
        Math.round(
          inNio
            .filter((m) => m.source !== 'CREDIT_PAYMENT')
            .reduce((a, b) => a + b.amount, 0) * 100,
        ) / 100;
    }
  } else if (!isBlindClose && creditPaymentsIn !== null && otherMovementsIn === null && movementsIn !== null) {
    otherMovementsIn = Math.max(0, Math.round((movementsIn - creditPaymentsIn) * 100) / 100);
  } else if (!isBlindClose && otherMovementsIn !== null && creditPaymentsIn === null && movementsIn !== null) {
    creditPaymentsIn = Math.max(0, Math.round((movementsIn - otherMovementsIn) * 100) / 100);
  }

  if (!isBlindClose && creditPaymentsInUsd === null && otherMovementsInUsd === null && movements.length > 0) {
    const inUsd = movements.filter((m) => m.type === 'IN' && m.currency === 'USD');
    if (inUsd.length > 0) {
      creditPaymentsInUsd =
        Math.round(
          inUsd
            .filter((m) => m.source === 'CREDIT_PAYMENT')
            .reduce((a, b) => a + b.amount, 0) * 100,
        ) / 100;
      otherMovementsInUsd =
        Math.round(
          inUsd
            .filter((m) => m.source !== 'CREDIT_PAYMENT')
            .reduce((a, b) => a + b.amount, 0) * 100,
        ) / 100;
    }
  }

  const tipsSummary: CashRegisterTipsSummary | null = isBlindClose
    ? null
    : (sum.tipsSummary ?? reg.tipsSummary ?? reg.closingBreakdown?.tipsSummary ?? null);

  return {
    registerId: String(reg.id || 'TURNO'),
    businessName,
    branchName,
    businessAddress: biz.address || null,
    businessPhone: biz.phone || null,
    businessTaxId: biz.taxId || null,
    stationName: resolveStationLabel(reg, params.fallbackStationName),
    cashierName,
    openedAt,
    closedAt,
    durationFormatted: formatDuration(openedAt, closedAt),
    currency,

    isBlindClose,
    isReprint: Boolean(params.isReprint),
    detailFetchFailed,

    openingCash,
    closingCash,
    expectedCash,
    difference,

    hasUsd,
    expectedCashUsd,
    closingCashUsd,
    differenceUsd,

    activeSalesCount,
    paymentMethods,
    totalSales,
    salesCash,
    creditPayments,

    returnsCount,
    returnsAmount,
    voidsCount,
    voidsAmount,

    movements,
    movementsIn,
    movementsOut,
    creditPaymentsIn,
    creditPaymentsInUsd,
    otherMovementsIn,
    otherMovementsInUsd,

    tipsSummary,

    // Cierre a ciegas: NUNCA incluir motivo, nota ni autorizador de la diferencia (OK #2)
    discrepancyReason: isBlindClose ? null : (reg.discrepancyReason || null),
    discrepancyNote: isBlindClose ? null : (reg.discrepancyNote || null),
    discrepancyAuthorizerName: isBlindClose
      ? null
      : (reg.discrepancyAuthorizer?.name || null),
    notes: isBlindClose ? null : (reg.notes || null),
  };
}

function formatMethodLabelWithCount(row: CashClosePaymentMethodRow): string {
  return row.count > 0 ? `${row.label} (${row.count})` : row.label;
}

function formatDifferenceText(diff: number | null, currency: string): string {
  if (diff == null) return '—';
  const cents = Math.round(diff * 100);
  if (cents === 0) return `${formatCurrency(0, currency)} (exacto)`;
  if (cents > 0) return `+${formatCurrency(diff, currency)} (sobrante)`;
  return `-${formatCurrency(Math.abs(diff), currency)} (faltante)`;
}

function formatUsdDifferenceText(diff: number | null): string {
  if (diff == null) return '—';
  const cents = Math.round(diff * 100);
  if (cents === 0) return 'US$ 0.00 (exacto)';
  if (cents > 0) return `+${formatUsdAmount(diff)} (sobrante)`;
  return `-${formatUsdAmount(Math.abs(diff))} (faltante)`;
}

/**
 * Genera el HTML limpio de 80 mm para el comprobante de cierre de caja.
 * Usa `@page { size: 80mm auto; margin: 0; }` y envuelve texto largo sin recortes.
 */
export function buildCashCloseHtml80(data: CashCloseDocumentData): string {
  const shortId = data.registerId.slice(0, 8).toUpperCase();
  const fmt = (n: number) => formatCurrency(n, data.currency);
  const isBlind = data.isBlindClose;

  const hasSalesSection =
    !isBlind &&
    (data.paymentMethods.length > 0 ||
      (data.totalSales != null && data.totalSales > 0) ||
      data.returnsCount > 0 ||
      data.voidsCount > 0 ||
      Boolean(data.creditPayments && data.creditPayments.count > 0));

  const salesHtml = hasSalesSection
    ? `
      <div class="divider"></div>
      <div class="sec-title">Resumen de ventas</div>
      ${
        data.activeSalesCount > 0
          ? `<div class="row"><span>Comprobantes emitidos</span><span class="mono bold">${data.activeSalesCount}</span></div>`
          : ''
      }
      ${data.paymentMethods
        .map(
          (pm) => `
          <div class="row">
            <span class="lbl">${escapeHtml(formatMethodLabelWithCount(pm))}</span>
            <span class="val mono">${escapeHtml(pm.currency === 'USD' ? formatUsdAmount(pm.amount) : fmt(pm.amount))}</span>
          </div>`,
        )
        .join('')}
      ${
        data.creditPayments && data.creditPayments.count > 0
          ? `<div class="row"><span class="lbl">Abonos de crédito (${data.creditPayments.count})</span><span class="val mono">${escapeHtml(fmt(data.creditPayments.total))}</span></div>`
          : ''
      }
      ${
        data.totalSales != null
          ? `<div class="row total-row"><span>Total de ventas</span><span class="val mono">${escapeHtml(fmt(data.totalSales))}</span></div>`
          : ''
      }
      ${
        data.returnsCount > 0
          ? `<div class="row"><span class="lbl">Devoluciones (${data.returnsCount})</span><span class="val mono">-${escapeHtml(fmt(data.returnsAmount))}</span></div>`
          : ''
      }
      ${
        data.voidsCount > 0
          ? `<div class="row"><span class="lbl">Anulaciones (${data.voidsCount})</span><span class="val mono">${escapeHtml(fmt(data.voidsAmount))}</span></div>`
          : ''
      }
    `
    : '';

  const hasTips =
    !isBlind &&
    data.tipsSummary &&
    Number(data.tipsSummary.totalBase || 0) > 0;
  const tipsHtml = hasTips
    ? `
      <div class="divider"></div>
      <div class="sec-title">Propinas del turno</div>
      ${data.tipsSummary!.cashNio > 0 ? `<div class="row"><span>Efectivo C$</span><span class="val mono">${escapeHtml(fmt(data.tipsSummary!.cashNio))}</span></div>` : ''}
      ${data.tipsSummary!.cashUsd > 0 ? `<div class="row"><span>Efectivo USD</span><span class="val mono">${escapeHtml(formatUsdAmount(data.tipsSummary!.cashUsd))}</span></div>` : ''}
      ${data.tipsSummary!.card > 0 ? `<div class="row"><span>Tarjeta</span><span class="val mono">${escapeHtml(fmt(data.tipsSummary!.card))}</span></div>` : ''}
      ${data.tipsSummary!.transfer > 0 ? `<div class="row"><span>Transferencia</span><span class="val mono">${escapeHtml(fmt(data.tipsSummary!.transfer))}</span></div>` : ''}
      <div class="row total-row"><span>Total propinas</span><span class="val mono">${escapeHtml(fmt(data.tipsSummary!.totalBase))}</span></div>
    `
    : '';

  const hasEntriesBreakdown =
    !isBlind && (data.creditPaymentsIn != null || data.otherMovementsIn != null);
  const creditInAmt = hasEntriesBreakdown ? Number(data.creditPaymentsIn ?? 0) : 0;
  const otherInAmt = hasEntriesBreakdown ? Number(data.otherMovementsIn ?? 0) : 0;
  const hasMovements =
    !isBlind &&
    (data.movements.length > 0 ||
      (data.movementsIn != null && data.movementsIn > 0) ||
      creditInAmt > 0 ||
      otherInAmt > 0 ||
      (data.movementsOut != null && data.movementsOut > 0));

  const movementsTotalsHtml = hasEntriesBreakdown
    ? `
      ${
        creditInAmt > 0
          ? `<div class="row"><span class="lbl">Abonos de clientes (+)</span><span class="val mono">+${escapeHtml(fmt(creditInAmt))}</span></div>`
          : ''
      }
      ${
        otherInAmt > 0
          ? `<div class="row"><span class="lbl">Otras entradas (+)</span><span class="val mono">+${escapeHtml(fmt(otherInAmt))}</span></div>`
          : ''
      }
      ${
        creditInAmt > 0 && otherInAmt > 0 && data.movementsIn != null && data.movementsIn > 0
          ? `<div class="row bold"><span class="lbl">Total entradas (+)</span><span class="val mono">+${escapeHtml(fmt(data.movementsIn))}</span></div>`
          : ''
      }
    `
    : data.movementsIn != null && data.movementsIn > 0
      ? `<div class="row"><span class="lbl">Total entradas (+)</span><span class="val mono">+${escapeHtml(fmt(data.movementsIn))}</span></div>`
      : '';

  const movementsHtml = hasMovements
    ? `
      <div class="divider"></div>
      <div class="sec-title">Entradas y salidas de efectivo</div>
      ${data.movements
        .map((m) => {
          const sign = m.type === 'IN' ? '+' : '-';
          const amtText =
            m.currency === 'USD'
              ? `${sign}${formatUsdAmount(m.amount)}`
              : `${sign}${fmt(m.amount)}`;
          const typeLabel =
            m.type === 'OUT'
              ? 'Salida'
              : m.source === 'CREDIT_PAYMENT'
                ? 'Abono de cliente'
                : 'Entrada';
          return `
            <div class="mov-item">
              <div class="row">
                <span class="lbl bold">${escapeHtml(typeLabel)} · ${escapeHtml(m.time)}</span>
                <span class="val mono bold">${escapeHtml(amtText)}</span>
              </div>
              <div class="mov-reason">${escapeHtml(m.reason)}</div>
            </div>
          `;
        })
        .join('')}
      ${movementsTotalsHtml}
      ${
        data.movementsOut != null && data.movementsOut > 0
          ? `<div class="row"><span class="lbl">Total salidas (-)</span><span class="val mono">-${escapeHtml(fmt(data.movementsOut))}</span></div>`
          : ''
      }
    `
    : '';

  const arqueoHtml = isBlind
    ? `
      <div class="divider"></div>
      <div class="sec-title">Arqueo de efectivo</div>
      ${
        data.openingCash != null
          ? `<div class="row"><span>Fondo inicial</span><span class="val mono">${escapeHtml(fmt(data.openingCash))}</span></div>`
          : ''
      }
      <div class="row total-row">
        <span>Efectivo contado</span>
        <span class="val mono">${escapeHtml(fmt(data.closingCash))}</span>
      </div>
      ${
        data.hasUsd && data.closingCashUsd != null
          ? `<div class="row"><span>Efectivo contado USD</span><span class="val mono bold">${escapeHtml(formatUsdAmount(data.closingCashUsd))}</span></div>`
          : ''
      }
      <div class="notice-box">Cierre a ciegas: el efectivo esperado y la diferencia quedan pendientes de revisión del encargado.</div>
    `
    : `
      <div class="divider"></div>
      <div class="sec-title">Arqueo de efectivo</div>
      ${
        data.openingCash != null
          ? `<div class="row"><span>Fondo inicial</span><span class="val mono">${escapeHtml(fmt(data.openingCash))}</span></div>`
          : ''
      }
      ${
        data.salesCash != null
          ? `<div class="row"><span>(+) Ventas en efectivo</span><span class="val mono">+${escapeHtml(fmt(data.salesCash))}</span></div>`
          : ''
      }
      ${
        hasEntriesBreakdown
          ? `
            ${
              creditInAmt > 0
                ? `<div class="row"><span>(+) Abonos de clientes</span><span class="val mono">+${escapeHtml(fmt(creditInAmt))}</span></div>`
                : ''
            }
            ${
              otherInAmt > 0
                ? `<div class="row"><span>(+) Otras entradas</span><span class="val mono">+${escapeHtml(fmt(otherInAmt))}</span></div>`
                : ''
            }
          `
          : data.movementsIn != null && data.movementsIn > 0
            ? `<div class="row"><span>(+) Entradas de efectivo</span><span class="val mono">+${escapeHtml(fmt(data.movementsIn))}</span></div>`
            : ''
      }
      ${
        data.movementsOut != null && data.movementsOut > 0
          ? `<div class="row"><span>(-) Salidas de efectivo</span><span class="val mono">-${escapeHtml(fmt(data.movementsOut))}</span></div>`
          : ''
      }
      <div class="divider-thin"></div>
      <div class="row bold">
        <span>Efectivo esperado</span>
        <span class="val mono">${escapeHtml(fmt(data.expectedCash ?? 0))}</span>
      </div>
      <div class="row bold">
        <span>Efectivo contado</span>
        <span class="val mono">${escapeHtml(fmt(data.closingCash))}</span>
      </div>
      <div class="row total-row">
        <span>Diferencia</span>
        <span class="val mono">${escapeHtml(formatDifferenceText(data.difference, data.currency))}</span>
      </div>
      ${
        data.hasUsd
          ? `
            <div class="divider-thin"></div>
            ${
              data.creditPaymentsInUsd != null && data.creditPaymentsInUsd > 0
                ? `<div class="row"><span>(+) Abonos de clientes USD</span><span class="val mono">+${escapeHtml(formatUsdAmount(data.creditPaymentsInUsd))}</span></div>`
                : ''
            }
            ${
              data.otherMovementsInUsd != null && data.otherMovementsInUsd > 0
                ? `<div class="row"><span>(+) Otras entradas USD</span><span class="val mono">+${escapeHtml(formatUsdAmount(data.otherMovementsInUsd))}</span></div>`
                : ''
            }
            <div class="row"><span>Esperado USD</span><span class="val mono">${escapeHtml(formatUsdAmount(data.expectedCashUsd))}</span></div>
            <div class="row"><span>Contado USD</span><span class="val mono">${escapeHtml(formatUsdAmount(data.closingCashUsd))}</span></div>
            <div class="row bold"><span>Diferencia USD</span><span class="val mono">${escapeHtml(formatUsdDifferenceText(data.differenceUsd))}</span></div>
          `
          : ''
      }
    `;

  const discrepancyHtml =
    !isBlind &&
    (data.discrepancyReason || data.discrepancyNote || data.discrepancyAuthorizerName || data.notes)
      ? `
        <div class="divider"></div>
        <div class="sec-title">${
          data.discrepancyReason || data.discrepancyNote
            ? 'Detalle de diferencia'
            : 'Observaciones'
        }</div>
        ${
          data.discrepancyReason
            ? `<div class="note-line"><strong>Motivo:</strong> ${escapeHtml(getCashCloseDiscrepancyReasonLabel(data.discrepancyReason))}</div>`
            : ''
        }
        ${
          data.discrepancyNote
            ? `<div class="note-line"><strong>Detalle:</strong> ${escapeHtml(data.discrepancyNote)}</div>`
            : ''
        }
        ${
          data.discrepancyAuthorizerName
            ? `<div class="note-line"><strong>Autorizado por:</strong> ${escapeHtml(data.discrepancyAuthorizerName)}</div>`
            : ''
        }
        ${
          data.notes
            ? `<div class="note-line"><strong>Observaciones:</strong> ${escapeHtml(data.notes)}</div>`
            : ''
        }
      `
      : '';

  const detailWarningHtml = data.detailFetchFailed
    ? `<div class="notice-box">No se pudo cargar el detalle de movimientos y ventas.</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Comprobante de cierre de caja #${escapeHtml(shortId)}</title>
  <style>
    @page { size: 80mm auto; margin: 0; }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    body {
      width: 72mm;
      max-width: 72mm;
      margin: 0 auto;
      padding: 3mm 1mm 6mm 1mm;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 11px;
      line-height: 1.35;
      color: #0F172A;
      background: #FFFFFF;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .mono { font-family: 'Courier New', Courier, monospace; }
    .biz-name { font-size: 13.5px; font-weight: 800; text-align: center; color: #000000; }
    .biz-meta { font-size: 10px; color: #334155; text-align: center; margin-top: 1px; }
    .doc-title { font-size: 12px; font-weight: 800; text-align: center; margin-top: 4px; color: #000000; }
    .badge-reprint {
      margin: 4px auto 0 auto;
      padding: 2px 6px;
      border: 1px solid #B45309;
      background: #FEF3C7;
      color: #92400E;
      font-size: 10px;
      font-weight: 800;
      text-align: center;
      border-radius: 3px;
      display: inline-block;
    }
    .divider { border-top: 1.5px dashed #334155; margin: 6px 0; }
    .divider-thin { border-top: 1px dashed #94A3B8; margin: 4px 0; }
    .sec-title {
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      color: #000000;
      margin-bottom: 3px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      margin-bottom: 2px;
      font-size: 10.5px;
    }
    .lbl { flex: 1; min-width: 0; overflow-wrap: anywhere; word-break: break-word; }
    .val { flex-shrink: 0; text-align: right; white-space: nowrap; }
    .total-row {
      font-size: 11.5px;
      font-weight: 800;
      color: #000000;
      padding-top: 3px;
      margin-top: 3px;
      border-top: 1px solid #334155;
    }
    .mov-item {
      padding: 3px 0;
      border-bottom: 1px dotted #CBD5E1;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .mov-item:last-of-type { border-bottom: none; }
    .mov-reason {
      font-size: 10px;
      color: #334155;
      margin-top: 1px;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .note-line {
      font-size: 10.5px;
      color: #1E293B;
      margin-bottom: 2px;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    .notice-box {
      margin-top: 6px;
      padding: 5px 6px;
      border: 1px solid #D97706;
      background: #FFFBEB;
      color: #92400E;
      font-size: 10px;
      font-weight: 600;
      border-radius: 3px;
    }
    .signatures {
      margin-top: 14px;
      display: flex;
      justify-content: space-between;
      gap: 10px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sig-col {
      flex: 1;
      text-align: center;
      padding-top: 18px;
    }
    .sig-line {
      border-top: 1px solid #0F172A;
      padding-top: 3px;
      font-size: 10px;
      font-weight: 700;
      color: #0F172A;
    }
    .footer-note {
      margin-top: 10px;
      text-align: center;
      font-size: 9.5px;
      color: #475569;
    }
  </style>
</head>
<body>
  <div class="biz-name">${escapeHtml(data.businessName)}</div>
  ${data.branchName ? `<div class="biz-meta bold">Sucursal: ${escapeHtml(data.branchName)}</div>` : ''}
  ${data.businessAddress ? `<div class="biz-meta">${escapeHtml(data.businessAddress)}</div>` : ''}
  ${data.businessPhone ? `<div class="biz-meta">Tel.: ${escapeHtml(data.businessPhone)}</div>` : ''}
  ${data.businessTaxId ? `<div class="biz-meta">RUC: ${escapeHtml(data.businessTaxId)}</div>` : ''}
  <div class="doc-title">Comprobante de cierre de caja</div>
  <div class="biz-meta">Turno #${escapeHtml(shortId)}</div>
  ${data.isReprint ? '<div class="center"><span class="badge-reprint">REIMPRESIÓN</span></div>' : ''}

  <div class="divider"></div>
  <div class="row"><span class="lbl">Caja / dispositivo</span><span class="val bold">${escapeHtml(data.stationName)}</span></div>
  <div class="row"><span class="lbl">Cajero del turno</span><span class="val bold">${escapeHtml(data.cashierName)}</span></div>
  <div class="row"><span class="lbl">Apertura</span><span class="val">${escapeHtml(formatManaguaDateTime(data.openedAt))}</span></div>
  <div class="row"><span class="lbl">Cierre</span><span class="val">${escapeHtml(formatManaguaDateTime(data.closedAt))}</span></div>
  <div class="row"><span class="lbl">Duración</span><span class="val">${escapeHtml(data.durationFormatted)}</span></div>

  ${detailWarningHtml}
  ${salesHtml}
  ${tipsHtml}
  ${movementsHtml}
  ${arqueoHtml}
  ${discrepancyHtml}

  <div class="signatures">
    <div class="sig-col"><div class="sig-line">Entrega</div></div>
    <div class="sig-col"><div class="sig-line">Recibe</div></div>
  </div>
  <div class="footer-note">Comprobante de cierre de caja · Documento interno</div>
</body>
</html>`;
}

/**
 * Envía el comprobante de cierre de caja de 80 mm a la impresora del navegador vía iframe.
 * Solo se llama por acción explícita del usuario. Si `print()` falla, rechaza para permitir reintentar.
 */
export async function printCashClose80(data: CashCloseDocumentData): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('La impresión no está disponible en este entorno.');
  }
  const html = buildCashCloseHtml80(data);
  const shortId = data.registerId.slice(0, 8).toUpperCase();
  const title = `Comprobante de cierre #${shortId}`;

  await new Promise<void>((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('data-cash-close-print-frame', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    let settled = false;
    let removeTimer: ReturnType<typeof setTimeout> | null = null;
    const removeIframe = () => {
      if (removeTimer) {
        clearTimeout(removeTimer);
        removeTimer = null;
      }
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };
    const resolveOnce = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const rejectOnce = (err: Error) => {
      if (settled) return;
      settled = true;
      removeIframe();
      reject(err);
    };

    iframe.onload = () => {
      try {
        const cw = iframe.contentWindow;
        if (!cw) {
          rejectOnce(new Error('No se pudo inicializar el marco de impresión.'));
          return;
        }
        if (cw.document) {
          cw.document.title = title;
        }
        cw.addEventListener('afterprint', removeIframe, { once: true });
        cw.focus();
        cw.print();
        removeTimer = setTimeout(removeIframe, 60000);
        setTimeout(resolveOnce, 300);
      } catch (err: any) {
        rejectOnce(
          err instanceof Error ? err : new Error('No se pudo imprimir el comprobante.'),
        );
      }
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      rejectOnce(new Error('No se pudo abrir el documento de impresión.'));
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
  });
}

/**
 * Genera el PDF vectorial tamaño carta (215.9 × 279.4 mm) con paginación limpia
 * para el comprobante de cierre de caja (#453b).
 */
export function generateCashCloseLetterPdfBlob(data: CashCloseDocumentData): {
  blob: Blob;
  fileName: string;
  pageCount: number;
} {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 215.9
  const pageHeight = doc.internal.pageSize.getHeight(); // 279.4
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 20;
  let y = 16;

  const fmt = (n: number) => formatCurrency(n, data.currency);
  const shortId = data.registerId.slice(0, 8).toUpperCase();
  const isBlind = data.isBlindClose;

  const addPageIfNeeded = (neededHeight: number) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionHeader = (title: string) => {
    addPageIfNeeded(14);
    y += 3;
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(title), marginX, y);
    y += 1.8;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 4.5;
  };

  const drawKvRow = (
    left: string,
    right: string,
    opts?: { bold?: boolean; highlight?: boolean; color?: [number, number, number] },
  ) => {
    const cleanLeft = sanitizePdfText(left);
    const cleanRight = sanitizePdfText(right);
    const leftLines = doc.splitTextToSize(cleanLeft, contentWidth - 48);
    const rowHeight = Math.max(5.5, leftLines.length * 4.4 + 1.5);
    addPageIfNeeded(rowHeight + 1);

    if (opts?.highlight) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y - 3.8, contentWidth, rowHeight, 'F');
    }

    doc.setFont('Helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    if (opts?.color) {
      doc.setTextColor(opts.color[0], opts.color[1], opts.color[2]);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(leftLines, marginX + 1.5, y);
    doc.text(cleanRight, pageWidth - marginX - 1.5, y, { align: 'right' });

    y += rowHeight;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(marginX, y - 1.5, pageWidth - marginX, y - 1.5);
  };

  const drawNoticeBox = (text: string) => {
    const clean = sanitizePdfText(text);
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(9);
    const lines = doc.splitTextToSize(clean, contentWidth - 8);
    const boxH = lines.length * 4.5 + 5;
    addPageIfNeeded(boxH + 3);
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, y, contentWidth, boxH, 1.5, 1.5, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.text(lines, marginX + 4, y + 4.8);
    y += boxH + 3.5;
  };

  // --- Encabezado ---
  doc.setFont('Helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(data.businessName), marginX, y);

  doc.setFont('Helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Comprobante de cierre de caja', pageWidth - marginX, y, { align: 'right' });
  y += 5;

  doc.setFont('Helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);

  const leftMeta: string[] = [];
  if (data.branchName) leftMeta.push(`Sucursal: ${data.branchName}`);
  if (data.businessAddress) leftMeta.push(data.businessAddress);
  if (data.businessPhone) leftMeta.push(`Tel.: ${data.businessPhone}`);
  if (data.businessTaxId) leftMeta.push(`RUC: ${data.businessTaxId}`);

  const rightMeta: string[] = [`Turno #${shortId}`];
  if (data.isReprint) rightMeta.push('REIMPRESIÓN');

  const metaRows = Math.max(leftMeta.length, rightMeta.length);
  for (let i = 0; i < metaRows; i++) {
    if (leftMeta[i]) {
      doc.setFont('Helvetica', i === 0 && data.branchName ? 'bold' : 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(sanitizePdfText(leftMeta[i]), marginX, y);
    }
    if (rightMeta[i]) {
      const isRep = rightMeta[i] === 'REIMPRESIÓN';
      doc.setFont('Helvetica', isRep ? 'bold' : 'normal');
      doc.setTextColor(isRep ? 146 : 71, isRep ? 64 : 85, isRep ? 14 : 105);
      doc.text(sanitizePdfText(rightMeta[i]), pageWidth - marginX, y, { align: 'right' });
    }
    y += 4.2;
  }

  y += 1.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  // --- Datos del turno ---
  const infoBoxHeight = 20;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, y, contentWidth, infoBoxHeight, 1.5, 1.5, 'FD');

  const colMid = marginX + contentWidth / 2 + 2;
  const drawInfoPair = (x: number, rowY: number, label: string, val: string) => {
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(sanitizePdfText(label), x, rowY);
    doc.setFont('Helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizePdfText(val), x + 31, rowY);
  };

  drawInfoPair(marginX + 3, y + 5.5, 'Caja / equipo:', data.stationName);
  drawInfoPair(colMid, y + 5.5, 'Cajero del turno:', data.cashierName);
  drawInfoPair(marginX + 3, y + 11.2, 'Apertura:', formatManaguaDateTime(data.openedAt));
  drawInfoPair(colMid, y + 11.2, 'Cierre:', formatManaguaDateTime(data.closedAt));
  drawInfoPair(marginX + 3, y + 16.8, 'Duración:', data.durationFormatted);
  y += infoBoxHeight + 4;

  if (data.detailFetchFailed) {
    drawNoticeBox('No se pudo cargar el detalle de movimientos y ventas.');
  }

  // --- Resumen de ventas (oculto en cierre a ciegas) ---
  if (
    !isBlind &&
    (data.paymentMethods.length > 0 ||
      (data.totalSales != null && data.totalSales > 0) ||
      data.returnsCount > 0 ||
      data.voidsCount > 0 ||
      Boolean(data.creditPayments && data.creditPayments.count > 0))
  ) {
    drawSectionHeader(
      data.activeSalesCount > 0
        ? `Resumen de ventas (${data.activeSalesCount} ${data.activeSalesCount === 1 ? 'comprobante' : 'comprobantes'})`
        : 'Resumen de ventas',
    );
    for (const pm of data.paymentMethods) {
      drawKvRow(
        formatMethodLabelWithCount(pm),
        pm.currency === 'USD' ? formatUsdAmount(pm.amount) : fmt(pm.amount),
      );
    }
    if (data.creditPayments && data.creditPayments.count > 0) {
      drawKvRow(
        `Abonos de crédito (${data.creditPayments.count})`,
        fmt(data.creditPayments.total),
      );
    }
    if (data.totalSales != null) {
      drawKvRow('Total de ventas', fmt(data.totalSales), { bold: true, highlight: true });
    }
    if (data.returnsCount > 0) {
      drawKvRow(`Devoluciones (${data.returnsCount})`, `-${fmt(data.returnsAmount)}`, {
        color: [185, 28, 28],
      });
    }
    if (data.voidsCount > 0) {
      drawKvRow(`Anulaciones (${data.voidsCount})`, fmt(data.voidsAmount), {
        color: [100, 116, 139],
      });
    }
  }

  // --- Propinas (oculto en cierre a ciegas) ---
  if (!isBlind && data.tipsSummary && Number(data.tipsSummary.totalBase || 0) > 0) {
    drawSectionHeader('Propinas del turno');
    if (data.tipsSummary.cashNio > 0) drawKvRow('Efectivo C$', fmt(data.tipsSummary.cashNio));
    if (data.tipsSummary.cashUsd > 0) {
      drawKvRow('Efectivo USD', formatUsdAmount(data.tipsSummary.cashUsd));
    }
    if (data.tipsSummary.card > 0) drawKvRow('Tarjeta', fmt(data.tipsSummary.card));
    if (data.tipsSummary.transfer > 0) drawKvRow('Transferencia', fmt(data.tipsSummary.transfer));
    drawKvRow('Total propinas', fmt(data.tipsSummary.totalBase), {
      bold: true,
      highlight: true,
    });
  }

  // --- Arqueo de efectivo ---
  drawSectionHeader('Arqueo de efectivo');
  if (isBlind) {
    if (data.openingCash != null) {
      drawKvRow('Fondo inicial', fmt(data.openingCash));
    }
    drawKvRow('Efectivo contado', fmt(data.closingCash), { bold: true, highlight: true });
    if (data.hasUsd && data.closingCashUsd != null) {
      drawKvRow('Efectivo contado USD', formatUsdAmount(data.closingCashUsd), { bold: true });
    }
    y += 1.5;
    drawNoticeBox(
      'Cierre a ciegas: el efectivo esperado y la diferencia quedan pendientes de revisión del encargado.',
    );
  } else {
    if (data.openingCash != null) {
      drawKvRow('Fondo inicial', fmt(data.openingCash));
    }
    if (data.salesCash != null) {
      drawKvRow('(+) Ventas en efectivo', `+${fmt(data.salesCash)}`);
    }
    const pdfHasEntriesBreakdown =
      data.creditPaymentsIn != null || data.otherMovementsIn != null;
    const pdfCreditInAmt = pdfHasEntriesBreakdown ? Number(data.creditPaymentsIn ?? 0) : 0;
    const pdfOtherInAmt = pdfHasEntriesBreakdown ? Number(data.otherMovementsIn ?? 0) : 0;
    if (pdfHasEntriesBreakdown) {
      if (pdfCreditInAmt > 0) {
        drawKvRow('(+) Abonos de clientes', `+${fmt(pdfCreditInAmt)}`, { color: [5, 122, 85] });
      }
      if (pdfOtherInAmt > 0) {
        drawKvRow('(+) Otras entradas', `+${fmt(pdfOtherInAmt)}`);
      }
    } else if (data.movementsIn != null && data.movementsIn > 0) {
      drawKvRow('(+) Entradas de efectivo', `+${fmt(data.movementsIn)}`);
    }
    if (data.movementsOut != null && data.movementsOut > 0) {
      drawKvRow('(-) Salidas de efectivo', `-${fmt(data.movementsOut)}`, {
        color: [185, 28, 28],
      });
    }
    drawKvRow('(=) Efectivo esperado', fmt(data.expectedCash ?? 0), { bold: true });
    drawKvRow('(=) Efectivo contado', fmt(data.closingCash), { bold: true });
    const diffCents = data.difference != null ? Math.round(data.difference * 100) : 0;
    const diffColor: [number, number, number] | undefined =
      diffCents < 0 ? [185, 28, 28] : diffCents > 0 ? [29, 78, 216] : [5, 122, 85];
    drawKvRow('(=) Diferencia', formatDifferenceText(data.difference, data.currency), {
      bold: true,
      highlight: true,
      color: diffColor,
    });

    if (data.hasUsd) {
      if (data.creditPaymentsInUsd != null && data.creditPaymentsInUsd > 0) {
        drawKvRow('(+) Abonos de clientes USD', `+${formatUsdAmount(data.creditPaymentsInUsd)}`, {
          color: [5, 122, 85],
        });
      }
      if (data.otherMovementsInUsd != null && data.otherMovementsInUsd > 0) {
        drawKvRow('(+) Otras entradas USD', `+${formatUsdAmount(data.otherMovementsInUsd)}`);
      }
      drawKvRow('Esperado USD', formatUsdAmount(data.expectedCashUsd));
      drawKvRow('Contado USD', formatUsdAmount(data.closingCashUsd));
      drawKvRow('Diferencia USD', formatUsdDifferenceText(data.differenceUsd), { bold: true });
    }
  }

  // --- Entradas y salidas de efectivo (con paginación y cabecera repetida por página) ---
  const pdfHasBreakdownTotals =
    !isBlind && (data.creditPaymentsIn != null || data.otherMovementsIn != null);
  const pdfCreditInTotal = pdfHasBreakdownTotals ? Number(data.creditPaymentsIn ?? 0) : 0;
  const pdfOtherInTotal = pdfHasBreakdownTotals ? Number(data.otherMovementsIn ?? 0) : 0;
  if (
    !isBlind &&
    (data.movements.length > 0 ||
      (data.movementsIn != null && data.movementsIn > 0) ||
      pdfCreditInTotal > 0 ||
      pdfOtherInTotal > 0 ||
      (data.movementsOut != null && data.movementsOut > 0))
  ) {
    drawSectionHeader(`Entradas y salidas de efectivo (${data.movements.length})`);

    if (data.movements.length > 0) {
      const colTimeW = 24;
      const colTypeW = 30;
      const colAmtW = 34;
      const colReasonW = contentWidth - colTimeW - colTypeW - colAmtW;

      const drawMovementsTableHeader = () => {
        addPageIfNeeded(12);
        doc.setFillColor(241, 245, 249);
        doc.rect(marginX, y - 3.6, contentWidth, 6, 'F');
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        doc.text('Hora', marginX + 1.5, y);
        doc.text('Tipo', marginX + colTimeW + 1.5, y);
        doc.text('Motivo', marginX + colTimeW + colTypeW + 1.5, y);
        doc.text('Monto', pageWidth - marginX - 1.5, y, { align: 'right' });
        y += 4.5;
      };

      drawMovementsTableHeader();

      for (const m of data.movements) {
        const reasonLines = doc.splitTextToSize(sanitizePdfText(m.reason), colReasonW - 3);
        const rowH = Math.max(5.5, reasonLines.length * 4.2 + 1.6);
        if (y + rowH > bottomLimit) {
          doc.addPage();
          y = 16;
          drawMovementsTableHeader();
        }
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(15, 23, 42);
        doc.text(sanitizePdfText(m.time), marginX + 1.5, y);
        const pdfTypeLabel =
          m.type === 'OUT'
            ? 'Salida'
            : m.source === 'CREDIT_PAYMENT'
              ? 'Abono cliente'
              : 'Entrada';
        doc.text(pdfTypeLabel, marginX + colTimeW + 1.5, y);
        doc.text(reasonLines, marginX + colTimeW + colTypeW + 1.5, y);

        const sign = m.type === 'IN' ? '+' : '-';
        const amtStr =
          m.currency === 'USD'
            ? `${sign}${formatUsdAmount(m.amount)}`
            : `${sign}${fmt(m.amount)}`;
        if (m.type === 'OUT') doc.setTextColor(185, 28, 28);
        else doc.setTextColor(5, 122, 85);
        doc.setFont('Helvetica', 'bold');
        doc.text(sanitizePdfText(amtStr), pageWidth - marginX - 1.5, y, { align: 'right' });

        y += rowH;
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.15);
        doc.line(marginX, y - 1.6, pageWidth - marginX, y - 1.6);
      }
    }

    if (pdfHasBreakdownTotals) {
      if (pdfCreditInTotal > 0) {
        drawKvRow('Abonos de clientes (+)', `+${fmt(pdfCreditInTotal)}`, {
          bold: true,
          color: [5, 122, 85],
        });
      }
      if (pdfOtherInTotal > 0) {
        drawKvRow('Otras entradas (+)', `+${fmt(pdfOtherInTotal)}`, { bold: true });
      }
      if (pdfCreditInTotal > 0 && pdfOtherInTotal > 0 && data.movementsIn != null && data.movementsIn > 0) {
        drawKvRow('Total entradas (+)', `+${fmt(data.movementsIn)}`, { bold: true });
      }
    } else if (data.movementsIn != null && data.movementsIn > 0) {
      drawKvRow('Total entradas (+)', `+${fmt(data.movementsIn)}`, { bold: true });
    }
    if (data.movementsOut != null && data.movementsOut > 0) {
      drawKvRow('Total salidas (-)', `-${fmt(data.movementsOut)}`, {
        bold: true,
        color: [185, 28, 28],
      });
    }
  }

  // --- Detalle de diferencia y observaciones (oculto en cierre a ciegas) ---
  if (
    !isBlind &&
    (data.discrepancyReason || data.discrepancyNote || data.discrepancyAuthorizerName || data.notes)
  ) {
    drawSectionHeader(
      data.discrepancyReason || data.discrepancyNote
        ? 'Detalle de diferencia y observaciones'
        : 'Observaciones',
    );
    if (data.discrepancyReason) {
      drawKvRow('Motivo de la diferencia', getCashCloseDiscrepancyReasonLabel(data.discrepancyReason));
    }
    if (data.discrepancyNote) {
      drawKvRow('Nota explicativa', data.discrepancyNote);
    }
    if (data.discrepancyAuthorizerName) {
      drawKvRow('Autorizado por', data.discrepancyAuthorizerName);
    }
    if (data.notes) {
      drawKvRow('Observaciones', data.notes);
    }
  }

  // --- Líneas de firma en blanco: Entrega y Recibe ---
  addPageIfNeeded(28);
  y += 16;
  const sigWidth = 65;
  const leftSigStart = marginX + 10;
  const rightSigStart = pageWidth - marginX - 10 - sigWidth;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.35);
  doc.line(leftSigStart, y, leftSigStart + sigWidth, y);
  doc.line(rightSigStart, y, rightSigStart + sigWidth, y);

  doc.setFont('Helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Entrega', leftSigStart + sigWidth / 2, y + 4.8, { align: 'center' });
  doc.text('Recibe', rightSigStart + sigWidth / 2, y + 4.8, { align: 'center' });

  // --- Pie de página con numeración en todas las páginas ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const footerY = pageHeight - 9;
    doc.text(
      'Comprobante de cierre de caja - Documento interno.',
      marginX,
      footerY,
    );
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, footerY, {
      align: 'right',
    });
  }

  const closedDate = (data.closedAt || new Date().toISOString()).slice(0, 10);
  const fileName = `cierre-caja-${closedDate}-${shortId.toLowerCase()}.pdf`;
  return {
    blob: doc.output('blob'),
    fileName,
    pageCount: totalPages,
  };
}

/**
 * Descarga directamente el comprobante de cierre de caja en PDF tamaño carta.
 */
export function downloadCashCloseLetterPdf(data: CashCloseDocumentData): {
  fileName: string;
  pageCount: number;
} {
  const { blob, fileName, pageCount } = generateCashCloseLetterPdfBlob(data);
  downloadBlob(blob, fileName);
  return { fileName, pageCount };
}
