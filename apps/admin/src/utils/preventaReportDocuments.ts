import type {
  PreventaByCustomerRouteReportResponse,
  PreventaBySellerReportResponse,
  PreventaShortagesReportResponse,
  PreventaTopProductsReportResponse,
  PreventaVisitsReportResponse,
} from 'api-client';
import type { PeriodType } from '../types/reports';
import type { ReportBusinessHeader, ReportDocument } from '../types/report';
import { addDaysToYmd, formatCordobas, getManaguaTodayYmd } from './preventaFormatters';
import { formatManaguaDate, formatManaguaDateTime } from './dateManagua';

export function resolveManaguaPeriodRange(
  period: PeriodType,
  customFrom?: string,
  customTo?: string,
): { from: string; to: string; label: string } {
  const today = getManaguaTodayYmd();
  if (period === 'today') {
    return { from: today, to: today, label: 'Hoy' };
  }
  if (period === 'week') {
    const [y, m, d] = today.split('-').map(Number);
    const utcDt = new Date(Date.UTC(y, m - 1, d));
    const dow = utcDt.getUTCDay(); // 0=Dom, 1=Lun, ...
    const diffToMonday = dow === 0 ? 6 : dow - 1;
    const from = addDaysToYmd(today, -diffToMonday);
    return { from, to: today, label: 'Esta semana' };
  }
  if (period === 'month') {
    const [y, m] = today.split('-');
    return { from: `${y}-${m}-01`, to: today, label: 'Este mes' };
  }
  const f = customFrom || today;
  const t = customTo || today;
  return { from: f, to: t, label: 'Personalizado' };
}

function fmtQty(n: number | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(Math.round(num * 1000) / 1000);
}

interface ReportPdfContext {
  business: ReportBusinessHeader;
  from: string;
  to: string;
  periodLabel: string;
  filtersText: string;
  printedBy: string;
}

function buildBaseMeta(
  ctx: ReportPdfContext,
  reportKey: string,
  reportSlug: string,
  title: string,
  rowCount: number,
) {
  return {
    reportKey,
    reportSlug,
    title,
    variant: 'default' as const,
    business: ctx.business,
    period: {
      label: ctx.periodLabel,
      fromFormatted: formatManaguaDate(ctx.from),
      toFormatted: formatManaguaDate(ctx.to),
      fromSlug: ctx.from,
      toSlug: ctx.to,
    },
    filtersText: ctx.filtersText,
    printedBy: ctx.printedBy,
    printedAt: formatManaguaDateTime(new Date()),
    rowCount,
    footerText: `${ctx.business.businessName} · Reportes de preventa`,
  };
}

export function buildSellersReportDocument(
  data: PreventaBySellerReportResponse,
  ctx: ReportPdfContext,
): ReportDocument {
  const rows = data.sellers.map((s) => ({
    cells: {
      seller: s.sellerName,
      raisedOrders: String(s.ordersRaised),
      raisedAmount: formatCordobas(s.raisedAmount),
      deliveredOrders: String(s.ordersDelivered),
      deliveredNet: formatCordobas(s.deliveredNetAmount),
      voidedReturned: formatCordobas(s.voidedOrReturnedAmount),
      effectiveness: `${s.effectivenessPct.toFixed(1)}%`,
    },
  }));

  const detailRows = data.sellers.flatMap((s) =>
    (s.orders || []).map((o) => {
      const flag =
        o.saleAdjustmentFlag === 'VOIDED'
          ? 'Venta anulada'
          : o.saleAdjustmentFlag === 'RETURNED' || o.saleAdjustmentFlag === 'PARTIALLY_RETURNED'
          ? 'Con devolución'
          : '—';
      return {
        cells: {
          orderNumber: o.orderNumber,
          date: o.date,
          seller: s.sellerName,
          customer: o.customerName,
          status: o.statusLabel,
          raised: formatCordobas(o.raisedAmount),
          delivered: formatCordobas(o.deliveredNetAmount),
          note: flag,
        },
      };
    }),
  );

  return {
    ...buildBaseMeta(
      ctx,
      'preventa_sellers',
      'Preventa_Vendedores',
      'Preventa — Reporte de vendedores',
      rows.length,
    ),
    sections: [
      {
        type: 'keyValue',
        title: 'Resumen general',
        notice: 'Usá el monto entregado para calcular comisiones.',
        rows: [
          { label: 'Pedidos levantados', value: String(data.totals.ordersRaised) },
          { label: 'Monto levantado', value: formatCordobas(data.totals.raisedAmount) },
          {
            label: 'Pedidos entregados',
            value: `${data.totals.ordersDelivered} (${data.totals.ordersDeliveredComplete} completos, ${data.totals.ordersDeliveredPartial} parciales)`,
          },
          {
            label: 'Monto entregado neto',
            value: formatCordobas(data.totals.deliveredNetAmount),
            isTotal: true,
            tone: 'positive',
          },
          {
            label: 'Anulado o devuelto',
            value: formatCordobas(data.totals.voidedOrReturnedAmount),
            tone: data.totals.voidedOrReturnedAmount > 0 ? 'negative' : 'default',
          },
          {
            label: 'Efectividad global',
            value: `${data.totals.effectivenessPct.toFixed(1)}%`,
          },
        ],
      },
      {
        type: 'table',
        title: 'Totales por vendedor',
        columns: [
          { key: 'seller', label: 'Vendedor' },
          { key: 'raisedOrders', label: 'Pedidos', align: 'right', mono: true },
          { key: 'raisedAmount', label: 'Levantado', align: 'right', mono: true },
          { key: 'deliveredOrders', label: 'Entregados', align: 'right', mono: true },
          { key: 'deliveredNet', label: 'Entregado neto', align: 'right', mono: true },
          { key: 'voidedReturned', label: 'Anulado/Dev.', align: 'right', mono: true },
          { key: 'effectiveness', label: 'Efectividad', align: 'right', mono: true },
        ],
        rows,
        emptyMessage: 'No hay pedidos en este período.',
      },
      ...(detailRows.length > 0
        ? [
            {
              type: 'table' as const,
              title: 'Detalle de pedidos',
              columns: [
                { key: 'orderNumber', label: 'Pedido', mono: true },
                { key: 'date', label: 'Fecha', mono: true },
                { key: 'seller', label: 'Vendedor' },
                { key: 'customer', label: 'Cliente' },
                { key: 'status', label: 'Estado' },
                { key: 'raised', label: 'Levantado', align: 'right' as const, mono: true },
                { key: 'delivered', label: 'Entregado', align: 'right' as const, mono: true },
                { key: 'note', label: 'Observación' },
              ],
              rows: detailRows,
            },
          ]
        : []),
    ],
  };
}

export function buildVisitsReportDocument(
  data: PreventaVisitsReportResponse,
  ctx: ReportPdfContext,
): ReportDocument {
  const rows = data.sellers.flatMap((s) =>
    s.days.map((d) => ({
      cells: {
        date: d.date,
        seller: s.sellerName,
        scheduled: String(d.scheduled),
        withOrder: String(d.visitedWithOrder),
        noOrder: String(d.visitedNoOrder),
        notVisited: String(d.notVisited),
      },
    })),
  );

  return {
    ...buildBaseMeta(
      ctx,
      'preventa_visits',
      'Preventa_Visitas',
      'Preventa — Reporte de visitas',
      rows.length,
    ),
    sections: [
      {
        type: 'keyValue',
        title: 'Resumen de visitas',
        rows: [
          { label: 'Programados', value: String(data.totals.scheduled) },
          { label: 'Visitados con pedido', value: String(data.totals.visitedWithOrder), tone: 'positive' },
          { label: 'Visitados sin pedido', value: String(data.totals.visitedNoOrder) },
          {
            label: 'No visitados',
            value: String(data.totals.notVisited),
            tone: data.totals.notVisited > 0 ? 'warning' : 'default',
          },
          {
            label: 'Cumplimiento',
            value: `${data.totals.compliancePct.toFixed(1)}%`,
            isTotal: true,
          },
        ],
      },
      {
        type: 'table',
        title: 'Detalle por vendedor y día',
        columns: [
          { key: 'date', label: 'Fecha', mono: true },
          { key: 'seller', label: 'Vendedor' },
          { key: 'scheduled', label: 'Programados', align: 'right', mono: true },
          { key: 'withOrder', label: 'Con pedido', align: 'right', mono: true },
          { key: 'noOrder', label: 'Sin pedido', align: 'right', mono: true },
          { key: 'notVisited', label: 'No visitados', align: 'right', mono: true },
        ],
        rows,
        emptyMessage: 'No hay visitas registradas en este período.',
      },
    ],
  };
}

export function buildCustomerRouteReportDocument(
  data: PreventaByCustomerRouteReportResponse,
  ctx: ReportPdfContext,
): ReportDocument {
  const rows = data.routes.flatMap((r) =>
    r.customers.map((c) => ({
      cells: {
        route: r.routeName,
        customer: c.customerName,
        orders: String(c.ordersCount),
        delivered: formatCordobas(c.deliveredNetAmount),
        lastOrder: c.lastOrderDate || '—',
        lastVisit: c.lastVisitDate || '—',
        ...(data.hasCartera
          ? { balance: formatCordobas(c.currentBalance ?? 0) }
          : {}),
      },
    })),
  );

  return {
    ...buildBaseMeta(
      ctx,
      'preventa_customers_routes',
      'Preventa_Clientes_Rutas',
      'Preventa — Clientes y rutas',
      rows.length,
    ),
    sections: [
      {
        type: 'keyValue',
        title: 'Totales',
        rows: [
          { label: 'Rutas', value: String(data.totals.routesCount) },
          { label: 'Clientes', value: String(data.totals.customersCount) },
          { label: 'Pedidos en el período', value: String(data.totals.ordersCount) },
          {
            label: 'Monto entregado neto',
            value: formatCordobas(data.totals.deliveredNetAmount),
            isTotal: true,
          },
          ...(data.hasCartera
            ? [
                {
                  label: 'Saldo total en cartera',
                  value: formatCordobas(data.totals.currentBalance ?? 0),
                },
              ]
            : []),
        ],
      },
      {
        type: 'table',
        title: 'Detalle por ruta y cliente',
        columns: [
          { key: 'route', label: 'Ruta' },
          { key: 'customer', label: 'Cliente' },
          { key: 'orders', label: 'Pedidos', align: 'right', mono: true },
          { key: 'delivered', label: 'Entregado', align: 'right', mono: true },
          { key: 'lastOrder', label: 'Último pedido', mono: true },
          { key: 'lastVisit', label: 'Última visita', mono: true },
          ...(data.hasCartera
            ? [{ key: 'balance', label: 'Saldo', align: 'right' as const, mono: true }]
            : []),
        ],
        rows,
        emptyMessage: 'No hay clientes para este filtro.',
      },
    ],
  };
}

export function buildTopProductsReportDocument(
  data: PreventaTopProductsReportResponse,
  ctx: ReportPdfContext,
): ReportDocument {
  const rows = data.products.map((p) => ({
    cells: {
      product: p.productName,
      ordered: p.orderedEquivalent || `${fmtQty(p.orderedBaseQty)} ${p.baseUnit}`,
      delivered: p.deliveredEquivalent || `${fmtQty(p.deliveredBaseQty)} ${p.baseUnit}`,
      amount: formatCordobas(p.deliveredAmount),
      customers: String(p.customersCount),
    },
  }));

  return {
    ...buildBaseMeta(
      ctx,
      'preventa_top_products',
      'Preventa_Productos',
      'Preventa — Productos más pedidos',
      rows.length,
    ),
    sections: [
      {
        type: 'keyValue',
        title: 'Resumen',
        rows: [
          { label: 'Productos distintos', value: String(data.totals.productsCount) },
          { label: 'Total pedido (unidades base)', value: fmtQty(data.totals.orderedBaseQty) },
          { label: 'Total entregado (unidades base)', value: fmtQty(data.totals.deliveredBaseQty) },
          {
            label: 'Monto entregado',
            value: formatCordobas(data.totals.deliveredAmount),
            isTotal: true,
          },
        ],
      },
      {
        type: 'table',
        title: 'Productos más pedidos',
        columns: [
          { key: 'product', label: 'Producto' },
          { key: 'ordered', label: 'Pedido' },
          { key: 'delivered', label: 'Entregado' },
          { key: 'amount', label: 'Monto entregado', align: 'right', mono: true },
          { key: 'customers', label: 'Clientes', align: 'right', mono: true },
        ],
        rows,
        emptyMessage: 'No hay pedidos en este período.',
      },
    ],
  };
}

export function buildShortagesReportDocument(
  data: PreventaShortagesReportResponse,
  ctx: ReportPdfContext,
): ReportDocument {
  const rows = data.products.map((p) => ({
    cells: {
      product: p.productName,
      ordered: `${fmtQty(p.orderedBaseQty)} ${p.baseUnit}`,
      prepared: `${fmtQty(p.preparedBaseQty)} ${p.baseUnit}`,
      warehouseShortage: `${fmtQty(p.warehouseShortageBaseQty)} ${p.baseUnit}`,
      deliveryRejection: `${fmtQty(p.deliveryRejectionBaseQty)} ${p.baseUnit}`,
      affected: String(p.affectedOrdersCount),
    },
  }));

  return {
    ...buildBaseMeta(
      ctx,
      'preventa_shortages',
      'Preventa_Faltantes',
      'Preventa — Faltantes y rechazos en entrega',
      rows.length,
    ),
    sections: [
      {
        type: 'keyValue',
        title: 'Resumen de faltantes',
        rows: [
          { label: 'Productos afectados', value: String(data.totals.productsCount) },
          { label: 'Pedidos afectados', value: String(data.totals.affectedOrdersCount) },
          {
            label: 'Faltante de bodega (base)',
            value: fmtQty(data.totals.warehouseShortageBaseQty),
            tone: data.totals.warehouseShortageBaseQty > 0 ? 'warning' : 'default',
          },
          {
            label: 'Rechazo en la entrega (base)',
            value: fmtQty(data.totals.deliveryRejectionBaseQty),
            tone: data.totals.deliveryRejectionBaseQty > 0 ? 'negative' : 'default',
          },
        ],
      },
      {
        type: 'table',
        title: 'Faltantes por producto',
        columns: [
          { key: 'product', label: 'Producto' },
          { key: 'ordered', label: 'Pedido', align: 'right', mono: true },
          { key: 'prepared', label: 'Preparado', align: 'right', mono: true },
          { key: 'warehouseShortage', label: 'Faltante bodega', align: 'right', mono: true },
          { key: 'deliveryRejection', label: 'Rechazo entrega', align: 'right', mono: true },
          { key: 'affected', label: 'Pedidos', align: 'right', mono: true },
        ],
        rows,
        emptyMessage: 'No se registraron faltantes ni rechazos en este período.',
      },
    ],
  };
}
