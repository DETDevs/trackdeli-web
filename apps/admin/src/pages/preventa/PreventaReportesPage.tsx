import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CaretDown,
  CaretUp,
  ChartBar,
  CheckCircle,
  CircleNotch,
  Cube,
  DownloadSimple,
  Info,
  MapPinLine,
  Package,
  Printer,
  Users,
  X,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  downloadPreventaReportXlsx,
  getMyBusiness,
  getPreventaReportByCustomerRoute,
  getPreventaReportBySeller,
  getPreventaReportShortages,
  getPreventaReportTopProducts,
  getPreventaReportVisits,
  getPreventaRoutes,
  getPreventaSellers,
  type PreventaReportEndpointKey,
  type PreventaVisitsNotVisitedCustomer,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { useMyProducts } from '../../hooks/useMyProducts';
import { PreventaSubNav } from '../../components/preventa/PreventaSubNav';
import { PeriodSelector } from '../../components/reports/PeriodSelector';
import { ReportPrintModal } from '../../components/reports/ReportPrintModal';
import type { PeriodType } from '../../types/reports';
import type { ReportBusinessHeader, ReportDocument } from '../../types/report';
import {
  extractPreventaApiError,
  formatCordobas,
  formatHumanDateYmd,
  formatPreorderStatus,
  getPreorderStatusTone,
  NO_ORDER_REASON_OPTIONS,
} from '../../utils/preventaFormatters';
import {
  buildCustomerRouteReportDocument,
  buildSellersReportDocument,
  buildShortagesReportDocument,
  buildTopProductsReportDocument,
  buildVisitsReportDocument,
  resolveManaguaPeriodRange,
} from '../../utils/preventaReportDocuments';

type SubTabId = 'sellers' | 'visits' | 'customers' | 'products';

const SUBTABS: Array<{ id: SubTabId; label: string; icon: React.ElementType }> = [
  { id: 'sellers', label: 'Vendedores', icon: Users },
  { id: 'visits', label: 'Visitas', icon: MapPinLine },
  { id: 'customers', label: 'Clientes y rutas', icon: ChartBar },
  { id: 'products', label: 'Productos', icon: Cube },
];

function fmtQty(n: number | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(Math.round(num * 1000) / 1000);
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const PreventaReportesPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { isPreventaReadOnly } = useMyProducts(user?.role !== 'SUPERADMIN');

  const [period, setPeriod] = useState<PeriodType>('week');
  const [customFrom, setCustomFrom] = useState<string | undefined>(undefined);
  const [customTo, setCustomTo] = useState<string | undefined>(undefined);
  const [sellerId, setSellerId] = useState<string>('');
  const [routeId, setRouteId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<SubTabId>('sellers');

  const [expandedSellerId, setExpandedSellerId] = useState<string | null>(null);
  const [expandedShortageProductId, setExpandedShortageProductId] = useState<string | null>(null);

  // Modal de "No visitados"
  const [notVisitedModal, setNotVisitedModal] = useState<{
    title: string;
    subtitle: string;
    customers: Array<PreventaVisitsNotVisitedCustomer & { date?: string }>;
  } | null>(null);

  // Descarga Excel y modal de impresión PDF (ReportPrintModal sin modificar)
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<ReportDocument | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  const range = useMemo(
    () => resolveManaguaPeriodRange(period, customFrom, customTo),
    [period, customFrom, customTo],
  );

  const { data: business } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    staleTime: 60000,
    retry: false,
  });

  const { data: sellersListData } = useQuery({
    queryKey: ['preventa', 'sellers'],
    queryFn: () => getPreventaSellers(),
    staleTime: 30000,
  });

  const { data: routesListData } = useQuery({
    queryKey: ['preventa', 'routes'],
    queryFn: () => getPreventaRoutes(),
    staleTime: 30000,
  });

  const baseParams = useMemo(
    () => ({
      from: range.from,
      to: range.to,
      sellerId: sellerId || undefined,
      routeId: routeId || undefined,
    }),
    [range.from, range.to, sellerId, routeId],
  );

  // 1. Reporte Vendedores (detail=true para expandir sin latencia extra)
  const sellersReportQuery = useQuery({
    queryKey: ['preventa', 'reports', 'by-seller', baseParams],
    queryFn: () => getPreventaReportBySeller({ ...baseParams, detail: true }),
    enabled: activeTab === 'sellers',
    staleTime: 15000,
  });

  // 2. Reporte Visitas
  const visitsReportQuery = useQuery({
    queryKey: ['preventa', 'reports', 'visits', baseParams],
    queryFn: () => getPreventaReportVisits(baseParams),
    enabled: activeTab === 'visits',
    staleTime: 15000,
  });

  // 3. Reporte Clientes y rutas
  const customersReportQuery = useQuery({
    queryKey: ['preventa', 'reports', 'by-customer-route', baseParams],
    queryFn: () => getPreventaReportByCustomerRoute(baseParams),
    enabled: activeTab === 'customers',
    staleTime: 15000,
  });

  // 4. Reportes de Productos (más pedidos + faltantes)
  const topProductsQuery = useQuery({
    queryKey: ['preventa', 'reports', 'top-products', baseParams],
    queryFn: () => getPreventaReportTopProducts({ ...baseParams, limit: 100 }),
    enabled: activeTab === 'products',
    staleTime: 15000,
  });

  const shortagesQuery = useQuery({
    queryKey: ['preventa', 'reports', 'shortages', baseParams],
    queryFn: () => getPreventaReportShortages({ ...baseParams, detail: true }),
    enabled: activeTab === 'products',
    staleTime: 15000,
  });

  const sellersOptions = sellersListData?.sellers || [];
  const routesOptions = routesListData?.routes || [];

  const activeFiltersText = useMemo(() => {
    const sellerLabel = sellerId
      ? sellersOptions.find((s) => s.id === sellerId)?.name || 'Vendedor filtrado'
      : 'Todos los vendedores';
    const routeLabel = routeId
      ? routesOptions.find((r) => r.id === routeId)?.name || 'Ruta filtrada'
      : 'Todas las rutas';
    return `Vendedor: ${sellerLabel} · Ruta: ${routeLabel}`;
  }, [sellerId, routeId, sellersOptions, routesOptions]);

  const pdfBusinessHeader: ReportBusinessHeader = useMemo(
    () => ({
      businessName: business?.name || (user as any)?.business?.name || 'Tu negocio',
      taxId: (business as any)?.ruc || (business as any)?.taxId || null,
      address: (business as any)?.address || null,
      phone: (business as any)?.phone || null,
      showBusinessName: true,
    }),
    [business, user],
  );

  const pdfCtx = useMemo(
    () => ({
      business: pdfBusinessHeader,
      from: range.from,
      to: range.to,
      periodLabel: range.label,
      filtersText: activeFiltersText,
      printedBy: user?.name || 'Encargado',
    }),
    [pdfBusinessHeader, range, activeFiltersText, user?.name],
  );

  const handleRefresh = () => {
    if (activeTab === 'sellers') sellersReportQuery.refetch();
    else if (activeTab === 'visits') visitsReportQuery.refetch();
    else if (activeTab === 'customers') customersReportQuery.refetch();
    else {
      topProductsQuery.refetch();
      shortagesQuery.refetch();
    }
  };

  const isRefreshing =
    sellersReportQuery.isFetching ||
    visitsReportQuery.isFetching ||
    customersReportQuery.isFetching ||
    topProductsQuery.isFetching ||
    shortagesQuery.isFetching;

  const handleDownloadExcel = async (endpoint: PreventaReportEndpointKey) => {
    setDownloadingKey(endpoint);
    try {
      const { blob, filename } = await downloadPreventaReportXlsx(endpoint, {
        ...baseParams,
        detail: endpoint === 'by-seller' || endpoint === 'shortages' ? true : undefined,
      });
      triggerBlobDownload(blob, filename);
      toast.success(`Excel descargado: ${filename}`);
    } catch (err: any) {
      toast.error(extractPreventaApiError(err, 'No se pudo descargar el archivo Excel.'));
    } finally {
      setDownloadingKey(null);
    }
  };

  const openPrintDocument = (doc: ReportDocument) => {
    setPrintDoc(doc);
    setIsPrintModalOpen(true);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <PreventaSubNav
        subtitle="Consultá ventas por vendedor, cumplimiento de visitas, cartera por ruta, productos y faltantes."
        isReadOnly={isPreventaReadOnly}
      />

      {/* Barra superior: PeriodSelector + filtros por vendedor y ruta */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <PeriodSelector
            period={period}
            from={customFrom}
            to={customTo}
            onChange={(nextPeriod, f, t) => {
              setPeriod(nextPeriod);
              if (nextPeriod === 'custom') {
                setCustomFrom(f);
                setCustomTo(t);
              }
            }}
            onRefresh={handleRefresh}
            isRefreshing={isRefreshing}
          />

          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label
                htmlFor="reportes-seller-filter"
                className="block text-xs font-semibold text-gray-700"
              >
                Vendedor
              </label>
              <select
                id="reportes-seller-filter"
                value={sellerId}
                onChange={(e) => {
                  setSellerId(e.target.value);
                  setExpandedSellerId(null);
                }}
                className="px-3 py-2 min-h-[40px] rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-900 focus:outline-none focus:border-gray-900 min-w-[180px]"
              >
                <option value="">Todos los vendedores</option>
                {sellersOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reportes-route-filter"
                className="block text-xs font-semibold text-gray-700"
              >
                Ruta
              </label>
              <select
                id="reportes-route-filter"
                value={routeId}
                onChange={(e) => setRouteId(e.target.value)}
                className="px-3 py-2 min-h-[40px] rounded-xl border border-gray-200 bg-white text-xs font-medium text-gray-900 focus:outline-none focus:border-gray-900 min-w-[180px]"
              >
                <option value="">Todas las rutas</option>
                {routesOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Subpestañas */}
        <div
          role="tablist"
          aria-label="Reportes de preventa"
          className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-gray-100"
        >
          {SUBTABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-gray-900 text-white shadow-xs'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200/80 hover:text-gray-900'
                }`}
              >
                <Icon size={15} weight={active ? 'bold' : 'regular'} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── SUBPESTAÑA 1: VENDEDORES ─── */}
      {activeTab === 'sellers' && (
        <div className="space-y-5">
          {/* Cabecera con texto de ayuda y acciones Excel / PDF */}
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-gray-900">Rendimiento por vendedor</h2>
              <p className="text-xs text-gray-600 flex items-center gap-1.5">
                <Info size={15} className="text-blue-600 shrink-0" weight="fill" />
                <span>Usá el monto entregado para calcular comisiones.</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingKey === 'by-seller' || sellersReportQuery.isLoading}
                onClick={() => handleDownloadExcel('by-seller')}
                className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-45 text-gray-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {downloadingKey === 'by-seller' ? (
                  <CircleNotch size={15} className="animate-spin" />
                ) : (
                  <DownloadSimple size={15} weight="bold" />
                )}
                <span>Descargar Excel</span>
              </button>
              <button
                type="button"
                disabled={!sellersReportQuery.data}
                onClick={() => {
                  if (sellersReportQuery.data) {
                    openPrintDocument(buildSellersReportDocument(sellersReportQuery.data, pdfCtx));
                  }
                }}
                className="px-3.5 py-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={15} weight="bold" />
                <span>Imprimir / PDF</span>
              </button>
            </div>
          </div>

          {sellersReportQuery.isLoading ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 flex items-center justify-center gap-2 text-xs text-gray-500">
              <CircleNotch size={18} className="animate-spin" />
              <span>Cargando reporte de vendedores…</span>
            </div>
          ) : !sellersReportQuery.data || sellersReportQuery.data.sellers.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-2">
              <Users size={30} className="text-gray-300 mx-auto" />
              <p className="text-sm font-semibold text-gray-800">
                No hay pedidos en este período. Probá con otro rango de fechas.
              </p>
            </div>
          ) : (
            <>
              {/* Tarjetas globales */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-1">
                  <p className="text-xs font-medium text-gray-500">Monto levantado</p>
                  <p className="text-xl font-bold text-gray-900 font-mono">
                    {formatCordobas(sellersReportQuery.data.totals.raisedAmount)}
                  </p>
                  <p className="text-xs text-gray-500">
                    {sellersReportQuery.data.totals.ordersRaised} pedidos levantados
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-1">
                  <p className="text-xs font-medium text-gray-500">Monto entregado neto</p>
                  <p className="text-xl font-bold text-emerald-700 font-mono">
                    {formatCordobas(sellersReportQuery.data.totals.deliveredNetAmount)}
                  </p>
                  <p className="text-xs text-gray-500">
                    {sellersReportQuery.data.totals.ordersDelivered} entregados (
                    {sellersReportQuery.data.totals.ordersDeliveredPartial} parciales)
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-1">
                  <p className="text-xs font-medium text-gray-500">Efectividad global</p>
                  <p className="text-xl font-bold text-gray-900 font-mono">
                    {sellersReportQuery.data.totals.effectivenessPct.toFixed(1)}%
                  </p>
                  <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden mt-1">
                    <div
                      className="h-full bg-gray-900 rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, sellersReportQuery.data.totals.effectivenessPct))}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-1">
                  <p className="text-xs font-medium text-gray-500">Anulado o devuelto</p>
                  <p className="text-xl font-bold text-red-700 font-mono">
                    {formatCordobas(sellersReportQuery.data.totals.voidedOrReturnedAmount)}
                  </p>
                  <p className="text-xs text-gray-500">
                    {sellersReportQuery.data.totals.voidedSalesCount} anuladas ·{' '}
                    {sellersReportQuery.data.totals.returnedSalesCount} con devolución
                  </p>
                </div>
              </div>

              {/* Tarjetas por vendedor (con barra de efectividad) */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {sellersReportQuery.data.sellers.map((s) => {
                  const pct = Math.min(100, Math.max(0, s.effectivenessPct));
                  const isExpanded = expandedSellerId === s.sellerId;
                  return (
                    <button
                      key={s.sellerId}
                      type="button"
                      onClick={() =>
                        setExpandedSellerId((prev) => (prev === s.sellerId ? null : s.sellerId))
                      }
                      className={`text-left bg-white rounded-2xl border p-4 space-y-3 transition-colors cursor-pointer ${
                        isExpanded
                          ? 'border-gray-900 ring-1 ring-gray-900'
                          : 'border-gray-200 hover:border-gray-400'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-gray-900">{s.sellerName}</p>
                          <p className="text-xs text-gray-500">
                            {s.ordersRaised} pedidos · {s.customersServed} clientes
                          </p>
                        </div>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-800 font-mono">
                          {s.effectivenessPct.toFixed(1)}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-gray-50 p-2.5">
                          <p className="text-gray-500">Levantado</p>
                          <p className="font-bold text-gray-900 font-mono mt-0.5">
                            {formatCordobas(s.raisedAmount)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-emerald-50/70 p-2.5">
                          <p className="text-emerald-700">Entregado</p>
                          <p className="font-bold text-emerald-900 font-mono mt-0.5">
                            {formatCordobas(s.deliveredNetAmount)}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-gray-500">
                          <span>Efectividad</span>
                          <span className="font-semibold text-gray-800">
                            {s.effectivenessPct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Tabla expandible por vendedor (patrón SellerReportTab) */}
              <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold">
                        <th className="py-3 px-4">Vendedor</th>
                        <th className="py-3 px-3 text-right">Pedidos</th>
                        <th className="py-3 px-3 text-right">Levantado</th>
                        <th className="py-3 px-3 text-right">Entregados</th>
                        <th className="py-3 px-3 text-right">Entregado neto</th>
                        <th className="py-3 px-3 text-right">Anulado / dev.</th>
                        <th className="py-3 px-3 text-right">Efectividad</th>
                        <th className="py-3 px-4 text-right">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {sellersReportQuery.data.sellers.map((s) => {
                        const isExpanded = expandedSellerId === s.sellerId;
                        const orders = s.orders || [];
                        return (
                          <React.Fragment key={s.sellerId}>
                            <tr
                              onClick={() =>
                                setExpandedSellerId((prev) =>
                                  prev === s.sellerId ? null : s.sellerId,
                                )
                              }
                              className={`hover:bg-gray-50 transition-colors cursor-pointer ${
                                isExpanded ? 'bg-gray-50/90' : ''
                              }`}
                            >
                              <td className="py-3 px-4">
                                <p className="font-bold text-gray-900">{s.sellerName}</p>
                                <p className="text-xs text-gray-500">
                                  {s.customersServed} clientes atendidos
                                </p>
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-gray-800">
                                {s.ordersRaised}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-gray-800">
                                {formatCordobas(s.raisedAmount)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-gray-800">
                                {s.ordersDelivered}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                                {formatCordobas(s.deliveredNetAmount)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-red-700">
                                {s.voidedOrReturnedAmount > 0
                                  ? formatCordobas(s.voidedOrReturnedAmount)
                                  : '—'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-semibold text-gray-900">
                                {s.effectivenessPct.toFixed(1)}%
                              </td>
                              <td className="py-3 px-4 text-right">
                                <span className="inline-flex items-center gap-1 font-semibold text-gray-700">
                                  <span>{isExpanded ? 'Ocultar' : 'Ver pedidos'}</span>
                                  {isExpanded ? <CaretUp size={14} /> : <CaretDown size={14} />}
                                </span>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr>
                                <td colSpan={8} className="bg-gray-50/70 px-4 py-3 border-t border-gray-200">
                                  {orders.length === 0 ? (
                                    <p className="text-xs text-gray-500 py-2">
                                      Este vendedor no levantó pedidos en este período.
                                    </p>
                                  ) : (
                                    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                                      <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                          <tr className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold">
                                            <th className="py-2 px-3">Pedido</th>
                                            <th className="py-2 px-3">Fecha</th>
                                            <th className="py-2 px-3">Cliente</th>
                                            <th className="py-2 px-3">Estado</th>
                                            <th className="py-2 px-3 text-right">Levantado</th>
                                            <th className="py-2 px-3 text-right">Entregado neto</th>
                                            <th className="py-2 px-3">Comprobante / ajuste</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                          {orders.map((o) => (
                                            <tr key={o.orderId}>
                                              <td className="py-2.5 px-3 font-mono font-bold text-gray-900">
                                                {o.orderNumber}
                                              </td>
                                              <td className="py-2.5 px-3 font-mono text-gray-600">
                                                {o.date}
                                              </td>
                                              <td className="py-2.5 px-3">
                                                <p className="font-semibold text-gray-900">
                                                  {o.customerName}
                                                </p>
                                                {o.routeName && (
                                                  <p className="text-xs text-gray-500">
                                                    {o.routeName}
                                                  </p>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3">
                                                <span
                                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${getPreorderStatusTone(
                                                    o.status,
                                                  )}`}
                                                >
                                                  {formatPreorderStatus(o.status)}
                                                </span>
                                              </td>
                                              <td className="py-2.5 px-3 text-right font-mono text-gray-700">
                                                {formatCordobas(o.raisedAmount)}
                                              </td>
                                              <td className="py-2.5 px-3 text-right font-mono font-bold text-gray-900">
                                                {formatCordobas(o.deliveredNetAmount)}
                                              </td>
                                              <td className="py-2.5 px-3">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  {o.invoiceNumber && (
                                                    <span className="font-mono text-gray-700">
                                                      {o.invoiceNumber}
                                                    </span>
                                                  )}
                                                  {o.saleAdjustmentFlag === 'VOIDED' && (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                                                      Venta anulada
                                                    </span>
                                                  )}
                                                  {(o.saleAdjustmentFlag === 'RETURNED' ||
                                                    o.saleAdjustmentFlag ===
                                                      'PARTIALLY_RETURNED') && (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                                      Con devolución
                                                    </span>
                                                  )}
                                                  {!o.invoiceNumber && !o.saleAdjustmentFlag && (
                                                    <span className="text-gray-400">—</span>
                                                  )}
                                                </div>
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── SUBPESTAÑA 2: VISITAS ─── */}
      {activeTab === 'visits' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Cumplimiento de visitas</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Programados, visitados con pedido, sin pedido (con motivos) y clientes no visitados.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingKey === 'visits' || visitsReportQuery.isLoading}
                onClick={() => handleDownloadExcel('visits')}
                className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-45 text-gray-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {downloadingKey === 'visits' ? (
                  <CircleNotch size={15} className="animate-spin" />
                ) : (
                  <DownloadSimple size={15} weight="bold" />
                )}
                <span>Descargar Excel</span>
              </button>
              <button
                type="button"
                disabled={!visitsReportQuery.data}
                onClick={() => {
                  if (visitsReportQuery.data) {
                    openPrintDocument(buildVisitsReportDocument(visitsReportQuery.data, pdfCtx));
                  }
                }}
                className="px-3.5 py-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={15} weight="bold" />
                <span>Imprimir / PDF</span>
              </button>
            </div>
          </div>

          {visitsReportQuery.isLoading ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 flex items-center justify-center gap-2 text-xs text-gray-500">
              <CircleNotch size={18} className="animate-spin" />
              <span>Cargando reporte de visitas…</span>
            </div>
          ) : !visitsReportQuery.data ||
            (visitsReportQuery.data.sellers.length === 0 &&
              visitsReportQuery.data.totals.scheduled === 0) ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-2">
              <MapPinLine size={30} className="text-gray-300 mx-auto" />
              <p className="text-sm font-semibold text-gray-800">
                No hay pedidos en este período. Probá con otro rango de fechas.
              </p>
            </div>
          ) : (
            <>
              {/* Tarjetas de resumen de visitas */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <p className="text-xs text-gray-500 font-medium">Programados</p>
                  <p className="text-xl font-bold text-gray-900 mt-1">
                    {visitsReportQuery.data.totals.scheduled}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <p className="text-xs text-emerald-700 font-medium">Con pedido</p>
                  <p className="text-xl font-bold text-emerald-700 mt-1">
                    {visitsReportQuery.data.totals.visitedWithOrder}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <p className="text-xs text-gray-600 font-medium">Sin pedido</p>
                  <p className="text-xl font-bold text-gray-900 mt-1">
                    {visitsReportQuery.data.totals.visitedNoOrder}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <p className="text-xs text-amber-700 font-medium">No visitados</p>
                  <p className="text-xl font-bold text-amber-700 mt-1">
                    {visitsReportQuery.data.totals.notVisited}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4 col-span-2 lg:col-span-1">
                  <p className="text-xs text-gray-500 font-medium">Cumplimiento</p>
                  <p className="text-xl font-bold text-gray-900 mt-1 font-mono">
                    {visitsReportQuery.data.totals.compliancePct.toFixed(1)}%
                  </p>
                </div>
              </div>

              {/* Desglose global de motivos "Sin pedido" */}
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-2">
                <p className="text-xs font-semibold text-gray-700">Motivos de visitas sin pedido</p>
                <div className="flex flex-wrap gap-2">
                  {NO_ORDER_REASON_OPTIONS.map((opt) => {
                    const count = visitsReportQuery.data.totals.noOrderByReason?.[opt.value] || 0;
                    return (
                      <span
                        key={opt.value}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-800"
                      >
                        <span className="font-medium">{opt.label}:</span>
                        <span className="font-bold font-mono">{count}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Por vendedor y día */}
              <div className="space-y-4">
                {visitsReportQuery.data.sellers.map((s) => {
                  const allSellerNotVisited = s.days.flatMap((d) =>
                    d.notVisitedCustomers.map((c) => ({ ...c, date: d.date })),
                  );
                  return (
                    <div
                      key={s.sellerId}
                      className="bg-white rounded-2xl border border-gray-200 overflow-hidden"
                    >
                      <div className="px-4 py-3.5 bg-gray-50/80 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-gray-900">{s.sellerName}</h3>
                          <p className="text-xs text-gray-600">
                            Programados: <strong>{s.totals.scheduled}</strong> · Con pedido:{' '}
                            <strong className="text-emerald-700">{s.totals.visitedWithOrder}</strong>{' '}
                            · Sin pedido: <strong>{s.totals.visitedNoOrder}</strong> · Cumplimiento:{' '}
                            <strong className="font-mono">{s.totals.compliancePct.toFixed(1)}%</strong>
                          </p>
                        </div>

                        {s.totals.notVisited > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setNotVisitedModal({
                                title: `No visitados — ${s.sellerName}`,
                                subtitle: `${range.from} al ${range.to}`,
                                customers: allSellerNotVisited,
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold cursor-pointer"
                          >
                            No visitados ({s.totals.notVisited})
                          </button>
                        )}
                      </div>

                      {s.days.length === 0 ? (
                        <p className="p-4 text-xs text-gray-500">
                          Sin programación ni visitas registradas en este rango.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-gray-200 text-gray-600 font-semibold">
                                <th className="py-2.5 px-4">Día</th>
                                <th className="py-2.5 px-3 text-right">Programados</th>
                                <th className="py-2.5 px-3 text-right">Con pedido</th>
                                <th className="py-2.5 px-3 text-right">Sin pedido</th>
                                <th className="py-2.5 px-3">Motivos</th>
                                <th className="py-2.5 px-4 text-right">No visitados</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {s.days.map((d) => {
                                const reasonChips = NO_ORDER_REASON_OPTIONS.filter(
                                  (opt) => (d.noOrderByReason?.[opt.value] || 0) > 0,
                                );
                                return (
                                  <tr key={d.date}>
                                    <td className="py-2.5 px-4 font-semibold text-gray-900">
                                      {formatHumanDateYmd(d.date)}{' '}
                                      <span className="font-mono font-normal text-gray-500">
                                        ({d.date})
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono text-gray-800">
                                      {d.scheduled}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700">
                                      {d.visitedWithOrder}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono text-gray-800">
                                      {d.visitedNoOrder}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      {reasonChips.length === 0 ? (
                                        <span className="text-gray-400">—</span>
                                      ) : (
                                        <div className="flex flex-wrap gap-1">
                                          {reasonChips.map((opt) => (
                                            <span
                                              key={opt.value}
                                              className="inline-flex items-center px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-xs font-medium"
                                            >
                                              {opt.label}: {d.noOrderByReason[opt.value]}
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-4 text-right">
                                      {d.notVisited > 0 ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setNotVisitedModal({
                                              title: `No visitados — ${s.sellerName}`,
                                              subtitle: `${formatHumanDateYmd(d.date)} (${d.date})`,
                                              customers: d.notVisitedCustomers.map((c) => ({
                                                ...c,
                                                date: d.date,
                                              })),
                                            })
                                          }
                                          className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-semibold font-mono cursor-pointer"
                                        >
                                          No visitados ({d.notVisited})
                                        </button>
                                      ) : (
                                        <span className="font-mono text-gray-400">0</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── SUBPESTAÑA 3: CLIENTES Y RUTAS ─── */}
      {activeTab === 'customers' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Clientes y rutas</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Pedidos, último pedido, última visita y saldo actual por ruta y cliente.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingKey === 'by-customer-route' || customersReportQuery.isLoading}
                onClick={() => handleDownloadExcel('by-customer-route')}
                className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-45 text-gray-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {downloadingKey === 'by-customer-route' ? (
                  <CircleNotch size={15} className="animate-spin" />
                ) : (
                  <DownloadSimple size={15} weight="bold" />
                )}
                <span>Descargar Excel</span>
              </button>
              <button
                type="button"
                disabled={!customersReportQuery.data}
                onClick={() => {
                  if (customersReportQuery.data) {
                    openPrintDocument(
                      buildCustomerRouteReportDocument(customersReportQuery.data, pdfCtx),
                    );
                  }
                }}
                className="px-3.5 py-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={15} weight="bold" />
                <span>Imprimir / PDF</span>
              </button>
            </div>
          </div>

          {customersReportQuery.isLoading ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 flex items-center justify-center gap-2 text-xs text-gray-500">
              <CircleNotch size={18} className="animate-spin" />
              <span>Cargando reporte de clientes y rutas…</span>
            </div>
          ) : !customersReportQuery.data || customersReportQuery.data.routes.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center space-y-2">
              <ChartBar size={30} className="text-gray-300 mx-auto" />
              <p className="text-sm font-semibold text-gray-800">
                No hay pedidos en este período. Probá con otro rango de fechas.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <p className="text-xs text-gray-500 font-medium">Rutas</p>
                  <p className="text-xl font-bold text-gray-900 mt-1">
                    {customersReportQuery.data.totals.routesCount}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <p className="text-xs text-gray-500 font-medium">Clientes</p>
                  <p className="text-xl font-bold text-gray-900 mt-1">
                    {customersReportQuery.data.totals.customersCount}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-4">
                  <p className="text-xs text-gray-500 font-medium">Entregado neto</p>
                  <p className="text-xl font-bold text-emerald-700 font-mono mt-1">
                    {formatCordobas(customersReportQuery.data.totals.deliveredNetAmount)}
                  </p>
                </div>
                {customersReportQuery.data.hasCartera && (
                  <div className="bg-white rounded-2xl border border-gray-200 p-4">
                    <p className="text-xs text-gray-500 font-medium">Saldo en cartera</p>
                    <p className="text-xl font-bold text-gray-900 font-mono mt-1">
                      {formatCordobas(customersReportQuery.data.totals.currentBalance ?? 0)}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                {customersReportQuery.data.routes.map((rt) => (
                  <div
                    key={rt.routeId || '__NO_ROUTE__'}
                    className="bg-white rounded-2xl border border-gray-200 overflow-hidden"
                  >
                    <div className="px-4 py-3.5 bg-gray-50/80 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-gray-900">{rt.routeName}</h3>
                        <p className="text-xs text-gray-500">
                          {rt.sellerName ? `Vendedor: ${rt.sellerName} · ` : ''}
                          {rt.customersCount} clientes · {rt.ordersCount} pedidos
                        </p>
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <div>
                          <span className="text-gray-500">Entregado: </span>
                          <strong className="font-mono text-emerald-700">
                            {formatCordobas(rt.deliveredNetAmount)}
                          </strong>
                        </div>
                        {customersReportQuery.data.hasCartera && (
                          <div>
                            <span className="text-gray-500">Saldo: </span>
                            <strong className="font-mono text-gray-900">
                              {formatCordobas(rt.currentBalance ?? 0)}
                            </strong>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-gray-200 text-gray-600 font-semibold">
                            <th className="py-2.5 px-4">Cliente</th>
                            <th className="py-2.5 px-3 text-right">Pedidos</th>
                            <th className="py-2.5 px-3 text-right">Levantado</th>
                            <th className="py-2.5 px-3 text-right">Entregado</th>
                            <th className="py-2.5 px-3">Último pedido</th>
                            <th className="py-2.5 px-3">Última visita</th>
                            {customersReportQuery.data.hasCartera && (
                              <th className="py-2.5 px-4 text-right">Saldo</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {rt.customers.map((c) => (
                            <tr key={c.customerId}>
                              <td className="py-2.5 px-4">
                                <p className="font-semibold text-gray-900">{c.customerName}</p>
                                {c.phone && <p className="text-xs text-gray-500">{c.phone}</p>}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-gray-800">
                                {c.ordersCount}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-gray-700">
                                {formatCordobas(c.raisedAmount)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-gray-900">
                                {formatCordobas(c.deliveredNetAmount)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-gray-600">
                                {c.lastOrderDate || '—'}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-gray-600">
                                {c.lastVisitDate || '—'}
                              </td>
                              {customersReportQuery.data.hasCartera && (
                                <td className="py-2.5 px-4 text-right font-mono font-semibold text-gray-900">
                                  {formatCordobas(c.currentBalance ?? 0)}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── SUBPESTAÑA 4: PRODUCTOS Y FALTANTES ─── */}
      {activeTab === 'products' && (
        <div className="space-y-6">
          {/* Sección 1: Productos más pedidos */}
          <div className="space-y-3">
            <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-gray-900">Productos más pedidos</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Cantidad pedida, cantidad entregada y monto entregado por producto.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingKey === 'top-products' || topProductsQuery.isLoading}
                  onClick={() => handleDownloadExcel('top-products')}
                  className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-45 text-gray-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {downloadingKey === 'top-products' ? (
                    <CircleNotch size={15} className="animate-spin" />
                  ) : (
                    <DownloadSimple size={15} weight="bold" />
                  )}
                  <span>Descargar Excel</span>
                </button>
                <button
                  type="button"
                  disabled={!topProductsQuery.data}
                  onClick={() => {
                    if (topProductsQuery.data) {
                      openPrintDocument(
                        buildTopProductsReportDocument(topProductsQuery.data, pdfCtx),
                      );
                    }
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={15} weight="bold" />
                  <span>Imprimir / PDF</span>
                </button>
              </div>
            </div>

            {topProductsQuery.isLoading ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-10 flex items-center justify-center gap-2 text-xs text-gray-500">
                <CircleNotch size={18} className="animate-spin" />
                <span>Cargando productos más pedidos…</span>
              </div>
            ) : !topProductsQuery.data || topProductsQuery.data.products.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center space-y-2">
                <Package size={28} className="text-gray-300 mx-auto" />
                <p className="text-sm font-semibold text-gray-800">
                  No hay pedidos en este período. Probá con otro rango de fechas.
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold">
                        <th className="py-3 px-4">Producto</th>
                        <th className="py-3 px-3">Pedido</th>
                        <th className="py-3 px-3">Entregado</th>
                        <th className="py-3 px-3 text-right">Monto entregado</th>
                        <th className="py-3 px-4 text-right">Clientes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {topProductsQuery.data.products.map((p) => (
                        <tr key={p.productId}>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-gray-900">{p.productName}</p>
                            {(p.sku || p.barcode) && (
                              <p className="text-xs text-gray-500 font-mono">
                                {p.sku || p.barcode}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-gray-800">
                            <p className="font-semibold">
                              {p.orderedEquivalent || `${fmtQty(p.orderedBaseQty)} ${p.baseUnit}`}
                            </p>
                            <p className="text-xs text-gray-500 font-mono">
                              {fmtQty(p.orderedBaseQty)} {p.baseUnit}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-gray-800">
                            <p className="font-semibold">
                              {p.deliveredEquivalent ||
                                `${fmtQty(p.deliveredBaseQty)} ${p.baseUnit}`}
                            </p>
                            <p className="text-xs text-gray-500 font-mono">
                              {fmtQty(p.deliveredBaseQty)} {p.baseUnit}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-gray-900">
                            {formatCordobas(p.deliveredAmount)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-gray-700">
                            {p.customersCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Sección 2: Faltantes (faltante de bodega y rechazo en entrega) */}
          <div className="space-y-3">
            <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-gray-900">Faltantes</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Faltante de bodega y rechazo en la entrega por producto.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingKey === 'shortages' || shortagesQuery.isLoading}
                  onClick={() => handleDownloadExcel('shortages')}
                  className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-45 text-gray-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {downloadingKey === 'shortages' ? (
                    <CircleNotch size={15} className="animate-spin" />
                  ) : (
                    <DownloadSimple size={15} weight="bold" />
                  )}
                  <span>Descargar Excel (faltantes)</span>
                </button>
                <button
                  type="button"
                  disabled={!shortagesQuery.data}
                  onClick={() => {
                    if (shortagesQuery.data) {
                      openPrintDocument(buildShortagesReportDocument(shortagesQuery.data, pdfCtx));
                    }
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={15} weight="bold" />
                  <span>Imprimir / PDF (faltantes)</span>
                </button>
              </div>
            </div>

            {shortagesQuery.isLoading ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-10 flex items-center justify-center gap-2 text-xs text-gray-500">
                <CircleNotch size={18} className="animate-spin" />
                <span>Cargando faltantes…</span>
              </div>
            ) : !shortagesQuery.data || shortagesQuery.data.products.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center space-y-2">
                <CheckCircle size={28} className="text-emerald-400 mx-auto" />
                <p className="text-sm font-semibold text-gray-800">
                  No hubo faltantes ni rechazos en este período.
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold">
                        <th className="py-3 px-4">Producto</th>
                        <th className="py-3 px-3 text-right">Pedido</th>
                        <th className="py-3 px-3 text-right">Preparado</th>
                        <th className="py-3 px-3 text-right">Faltante bodega</th>
                        <th className="py-3 px-3 text-right">Rechazo entrega</th>
                        <th className="py-3 px-4 text-right">Pedidos afectados</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {shortagesQuery.data.products.map((p) => {
                        const isExpanded = expandedShortageProductId === p.productId;
                        const detailOrders = p.orders || [];
                        return (
                          <React.Fragment key={p.productId}>
                            <tr
                              onClick={() =>
                                setExpandedShortageProductId((prev) =>
                                  prev === p.productId ? null : p.productId,
                                )
                              }
                              className="hover:bg-gray-50 cursor-pointer"
                            >
                              <td className="py-3 px-4">
                                <p className="font-semibold text-gray-900">{p.productName}</p>
                                <p className="text-xs text-gray-500">Unidad: {p.baseUnit}</p>
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-gray-700">
                                {fmtQty(p.orderedBaseQty)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-gray-700">
                                {fmtQty(p.preparedBaseQty)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-amber-700">
                                {p.warehouseShortageBaseQty > 0
                                  ? `${fmtQty(p.warehouseShortageBaseQty)} ${p.baseUnit}`
                                  : '0'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-red-700">
                                {p.deliveryRejectionBaseQty > 0
                                  ? `${fmtQty(p.deliveryRejectionBaseQty)} ${p.baseUnit}`
                                  : '0'}
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-gray-800">
                                <span className="inline-flex items-center gap-1 font-semibold">
                                  <span>{p.affectedOrdersCount}</span>
                                  {isExpanded ? <CaretUp size={13} /> : <CaretDown size={13} />}
                                </span>
                              </td>
                            </tr>

                            {isExpanded && detailOrders.length > 0 && (
                              <tr>
                                <td colSpan={6} className="bg-gray-50/80 px-4 py-3">
                                  <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                                    <table className="w-full text-left border-collapse text-xs">
                                      <thead>
                                        <tr className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold">
                                          <th className="py-2 px-3">Pedido</th>
                                          <th className="py-2 px-3">Cliente</th>
                                          <th className="py-2 px-3">Vendedor</th>
                                          <th className="py-2 px-3 text-right">Faltante bodega</th>
                                          <th className="py-2 px-3 text-right">Rechazo entrega</th>
                                          <th className="py-2 px-3">Motivo</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-gray-100">
                                        {detailOrders.map((od) => (
                                          <tr key={`${od.orderId}-${p.productId}`}>
                                            <td className="py-2 px-3 font-mono font-bold text-gray-900">
                                              {od.orderNumber}
                                            </td>
                                            <td className="py-2 px-3 text-gray-800">
                                              {od.customerName}
                                            </td>
                                            <td className="py-2 px-3 text-gray-700">
                                              {od.sellerName}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono text-amber-700 font-semibold">
                                              {fmtQty(od.warehouseShortageBaseQty)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono text-red-700 font-semibold">
                                              {fmtQty(od.deliveryRejectionBaseQty)}
                                            </td>
                                            <td className="py-2 px-3 text-gray-700">
                                              {od.reason || '—'}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Lista de clientes "No visitados" */}
      {notVisitedModal && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Clientes no visitados"
        >
          <div className="bg-white w-full max-w-lg max-h-[85vh] rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">{notVisitedModal.title}</h2>
                <p className="text-xs text-gray-500 mt-0.5">{notVisitedModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setNotVisitedModal(null)}
                aria-label="Cerrar lista de no visitados"
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 divide-y divide-gray-100">
              {notVisitedModal.customers.length === 0 ? (
                <p className="text-xs text-gray-500 text-center py-6">
                  Todos los clientes programados fueron visitados.
                </p>
              ) : (
                notVisitedModal.customers.map((c, idx) => (
                  <div
                    key={`${c.customerId}-${c.date || idx}`}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-gray-900">{c.customerName}</p>
                      <p className="text-gray-500">Ruta: {c.routeName}</p>
                    </div>
                    {c.date && (
                      <span className="font-mono text-gray-500 shrink-0">{c.date}</span>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="px-5 py-3 border-t border-gray-100 bg-gray-50/70 flex justify-end">
              <button
                type="button"
                onClick={() => setNotVisitedModal(null)}
                className="px-4 py-2 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de impresión PDF reutilizado sin modificaciones */}
      <ReportPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => {
          setIsPrintModalOpen(false);
          setPrintDoc(null);
        }}
        document={printDoc}
      />
    </div>
  );
};
