import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Package,
  MicrosoftExcelLogo,
  MagnifyingGlass,
  WarningCircle,
  ArrowsClockwise,
  CurrencyDollar,
  ShoppingBag,
  TrendUp,
  Coins,
  Tag,
  Users,
  Buildings,
} from '@phosphor-icons/react';
import {
  getPosCategories,
  getPosProductsSoldReport,
  exportPosProductsSoldReport,
  parseApiError,
  type PosProductsSoldReportParams,
  type PosProductsSoldReportResponse,
} from 'api-client';
import type { PeriodType } from '../../types/reports';
import type { SellerSelectOption } from '../../utils/sellerOptions';
import { useAuthStore } from '../../store/auth.store';
import { formatCurrency, formatQuantity } from '../../utils/formatters';
import { formatManaguaDate, getManaguaTodayYMD } from '../../utils/dateManagua';

interface ProductsSoldReportTabProps {
  period: PeriodType;
  from?: string;
  to?: string;
  sellerOptions: SellerSelectOption[];
  isAllowedRole: boolean;
}

function resolveProductsSoldDateParams(
  period: PeriodType,
  customFrom?: string,
  customTo?: string,
): Pick<PosProductsSoldReportParams, 'from' | 'to' | 'period'> {
  const today = getManaguaTodayYMD();
  if (period === 'custom' && customFrom && customTo) {
    return { from: customFrom, to: customTo };
  }
  if (period === 'today') {
    return { from: today, to: today };
  }
  if (period === 'month') {
    const [y, m] = today.split('-');
    return { from: `${y}-${m}-01`, to: today };
  }
  if (period === 'week') {
    return { period: 'week' };
  }
  return { from: today, to: today };
}

async function extractBlobErrorMessage(err: any, fallback: string): Promise<string> {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed?.message) {
        return Array.isArray(parsed.message) ? parsed.message.join(', ') : String(parsed.message);
      }
    } catch {
      // ignore parse failure
    }
  }
  return parseApiError(err, fallback);
}

export const ProductsSoldReportTab: React.FC<ProductsSoldReportTabProps> = ({
  period,
  from,
  to,
  sellerOptions,
  isAllowedRole,
}) => {
  const user = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);
  const hasMultipleBranches = Boolean(branches && branches.length > 1);

  const [categoryId, setCategoryId] = useState<string>('');
  const [sellerId, setSellerId] = useState<string>('');
  const [branchId, setBranchId] = useState<string>('');
  const [sortBy, setSortBy] = useState<'revenue' | 'quantity' | 'name'>('revenue');
  const [groupBy, setGroupBy] = useState<'product' | 'category'>('product');
  const [search, setSearch] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const { data: categories = [] } = useQuery({
    queryKey: ['pos', 'categories', user?.businessId],
    queryFn: () => getPosCategories(),
    enabled: isAllowedRole,
    staleTime: 60_000,
  });

  const apiParams = useMemo<PosProductsSoldReportParams>(() => {
    const datePart = resolveProductsSoldDateParams(period, from, to);
    return {
      ...datePart,
      categoryId: categoryId || undefined,
      sellerId: sellerId || undefined,
      branchId: branchId || undefined,
      sortBy,
      groupBy,
    };
  }, [period, from, to, categoryId, sellerId, branchId, sortBy, groupBy]);

  const {
    data: report,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery<PosProductsSoldReportResponse>({
    queryKey: ['pos-reports', 'products-sold', user?.businessId, apiParams],
    queryFn: () => getPosProductsSoldReport(apiParams),
    enabled: isAllowedRole,
    staleTime: 30_000,
    retry: (failureCount, err: any) => {
      const status = err?.response?.status;
      if (status === 400 || status === 403) return false;
      return failureCount < 1;
    },
  });

  const currency = report?.business?.currency || 'NIO';
  const currencySymbol = report?.business?.currencySymbol || 'C$';
  const formatMoney = (val: number | null | undefined) => {
    if (val === null || val === undefined) return '—';
    if (currency === 'NIO' || currencySymbol === 'C$') {
      return formatCurrency(val, 'NIO');
    }
    return `${currencySymbol}${Number(val).toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const filteredItems = useMemo(() => {
    const list = report?.items || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        (it.code || '').toLowerCase().includes(q) ||
        (it.categoryName || '').toLowerCase().includes(q),
    );
  }, [report?.items, search]);

  const filteredCategories = useMemo(() => {
    const list = report?.categories || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((cat) => (cat.categoryName || '').toLowerCase().includes(q));
  }, [report?.categories, search]);

  const handleExportXlsx = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const { blob, filename } = await exportPosProductsSoldReport(apiParams, 'xlsx');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Excel descargado');
    } catch (err: any) {
      const msg = await extractBlobErrorMessage(
        err,
        'No se pudo exportar el reporte en Excel.',
      );
      toast.error(msg);
    } finally {
      setIsExporting(false);
    }
  };

  if (!isAllowedRole) return null;

  const totals = report?.totals;
  const isCategoryView = groupBy === 'category';

  return (
    <div className="space-y-5">
      {/* Barra de filtros y exportación */}
      <div className="bg-nx-surface p-4 rounded-2xl border border-nx-border shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-nx-accent-soft border border-nx-accent-border text-nx-accent-ink flex items-center justify-center shrink-0">
              <Package size={18} weight="duotone" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-nx-ink leading-tight">
                Productos vendidos
              </h2>
              <p className="text-xs text-nx-ink-2 mt-0.5">
                {report?.period
                  ? `Del ${formatManaguaDate(report.period.from)} al ${formatManaguaDate(report.period.to)}`
                  : 'Detalle de cantidades, presentaciones, ingresos y margen por producto'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Agrupar por */}
            <div className="inline-flex items-center bg-nx-surface-2 p-1 rounded-xl border border-nx-border">
              <button
                type="button"
                onClick={() => setGroupBy('product')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  groupBy === 'product'
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                    : 'text-nx-ink-2 hover:text-nx-ink'
                }`}
              >
                Por producto
              </button>
              <button
                type="button"
                onClick={() => setGroupBy('category')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  groupBy === 'category'
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                    : 'text-nx-ink-2 hover:text-nx-ink'
                }`}
              >
                Por categoría
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportXlsx}
              disabled={isExporting || isLoading || isError}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <MicrosoftExcelLogo size={16} weight="bold" />
              <span>{isExporting ? 'Exportando...' : 'Exportar Excel'}</span>
            </button>
          </div>
        </div>

        {/* Filtros secundarios */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-nx-border">
          {/* Buscador */}
          <div className="relative">
            <MagnifyingGlass
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isCategoryView ? 'Buscar categoría...' : 'Buscar producto o código...'
              }
              aria-label="Buscar en reporte de productos vendidos"
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            />
          </div>

          {/* Categoría */}
          <div className="relative flex items-center">
            <Tag
              size={14}
              className="absolute left-2.5 text-nx-ink-3 pointer-events-none"
            />
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="Filtrar por categoría"
              className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            >
              <option value="">Todas las categorías</option>
              <option value="none">Sin categoría</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {/* Vendedor */}
          <div className="relative flex items-center">
            <Users
              size={14}
              className="absolute left-2.5 text-nx-ink-3 pointer-events-none"
            />
            <select
              value={sellerId}
              onChange={(e) => setSellerId(e.target.value)}
              aria-label="Filtrar por vendedor"
              className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            >
              <option value="">Todos los vendedores</option>
              <option value="none">Sin vendedor</option>
              {sellerOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.roleLabel})
                </option>
              ))}
            </select>
          </div>

          {/* Ordenar por */}
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'revenue' | 'quantity' | 'name')
            }
            aria-label="Ordenar productos vendidos"
            className="w-full h-9 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
          >
            <option value="revenue">Ordenar: mayor venta</option>
            <option value="quantity">Ordenar: mayor cantidad</option>
            <option value="name">Ordenar: nombre (A–Z)</option>
          </select>

          {/* Sucursal (solo si pertenece a un grupo con múltiples sucursales) */}
          {hasMultipleBranches ? (
            <div className="relative flex items-center">
              <Buildings
                size={14}
                className="absolute left-2.5 text-nx-ink-3 pointer-events-none"
              />
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                aria-label="Filtrar por sucursal"
                className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
              >
                <option value="">Sucursal actual</option>
                {branches!.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="hidden lg:flex items-center justify-end">
              <button
                type="button"
                onClick={() => refetch()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink-2 transition-colors cursor-pointer"
              >
                <ArrowsClockwise
                  size={14}
                  className={isFetching ? 'animate-spin' : ''}
                />
                <span>Actualizar</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Estado de carga */}
      {isLoading ? (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs"
              />
            ))}
          </div>
          <div className="h-80 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs" />
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="bg-nx-surface rounded-2xl border border-red-200 dark:border-red-800/60 p-8 shadow-2xs text-center space-y-3"
        >
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 flex items-center justify-center mx-auto">
            <WarningCircle size={26} weight="fill" />
          </div>
          <h3 className="text-sm font-bold text-nx-ink">
            No se pudo cargar el reporte de productos vendidos
          </h3>
          <p className="text-xs text-red-600 dark:text-red-300 max-w-md mx-auto">
            {parseApiError(
              error,
              'Ocurrió un error al consultar los productos vendidos.',
            )}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              <ArrowsClockwise size={14} weight="bold" />
              <span>Reintentar</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Tarjetas de totales del API */}
          {totals && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* Total vendido */}
              <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-nx-ink-2">
                    Total vendido
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                    <CurrencyDollar size={16} weight="bold" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-nx-ink tracking-tight">
                  {formatMoney(totals.revenue)}
                </div>
                <div className="text-xs text-nx-ink-3">
                  {totals.salesCount}{' '}
                  {totals.salesCount === 1 ? 'venta' : 'ventas'}
                  {totals.discounts > 0
                    ? ` · Desc. ${formatMoney(totals.discounts)}`
                    : ''}
                </div>
              </div>

              {/* Unidades vendidas */}
              <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-nx-ink-2">
                    Unidades vendidas
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                    <ShoppingBag size={16} weight="bold" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-nx-ink tracking-tight">
                  {Number(totals.unitsSold).toLocaleString('es-NI', {
                    maximumFractionDigits: 3,
                  })}
                </div>
                <div className="text-xs text-nx-ink-3">
                  {totals.distinctProducts}{' '}
                  {totals.distinctProducts === 1
                    ? 'producto distinto'
                    : 'productos distintos'}
                </div>
              </div>

              {/* Costo */}
              <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-nx-ink-2">
                    Costo
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                    <Coins size={16} weight="bold" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-nx-ink tracking-tight">
                  {totals.hasCostData && totals.cost !== null
                    ? formatMoney(totals.cost)
                    : '—'}
                </div>
                <div className="text-xs text-nx-ink-3">
                  {totals.hasCostData
                    ? `Sobre ${formatMoney(totals.coveredRevenue)} con costo`
                    : 'Sin costos registrados'}
                </div>
              </div>

              {/* Ganancia y margen */}
              <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-nx-ink-2">
                    Ganancia
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center">
                    <TrendUp size={16} weight="bold" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-nx-ink tracking-tight">
                  {totals.hasCostData && totals.profit !== null
                    ? formatMoney(totals.profit)
                    : '—'}
                </div>
                <div className="text-xs text-nx-ink-3">
                  {totals.hasCostData && totals.marginPercent !== null
                    ? `Margen ${totals.marginPercent.toFixed(1)}%`
                    : 'Sin datos de margen'}
                </div>
              </div>
            </div>
          )}

          {/* Tabla por categoría */}
          {isCategoryView ? (
            <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
              <div className="px-4 py-3.5 border-b border-nx-border flex items-center justify-between">
                <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                  Resumen por categoría
                </h3>
                <span className="text-xs text-nx-ink-3 font-medium">
                  {filteredCategories.length}{' '}
                  {filteredCategories.length === 1 ? 'categoría' : 'categorías'}
                </span>
              </div>

              {filteredCategories.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <Package size={28} className="mx-auto text-nx-ink-3" />
                  <p className="text-sm font-semibold text-nx-ink">
                    Sin ventas de productos en este período
                  </p>
                  <p className="text-xs text-nx-ink-2">
                    Probá cambiar el rango de fechas o los filtros seleccionados.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-nx-surface-2/80 border-b border-nx-border text-nx-ink-2 font-semibold">
                        <th className="py-3 px-4">Categoría</th>
                        <th className="py-3 px-3 text-right">Productos</th>
                        <th className="py-3 px-3 text-right">Unidades</th>
                        <th className="py-3 px-3 text-right">Ventas</th>
                        <th className="py-3 px-3 text-right">Total vendido</th>
                        <th className="py-3 px-3 text-right">Costo</th>
                        <th className="py-3 px-3 text-right">Ganancia</th>
                        <th className="py-3 px-4 text-right">Margen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nx-border">
                      {filteredCategories.map((cat) => (
                        <tr
                          key={cat.categoryId || '__none__'}
                          className="hover:bg-nx-surface-2/60 transition-colors"
                        >
                          <td className="py-3 px-4 font-semibold text-nx-ink">
                            {cat.categoryName || 'Sin categoría'}
                          </td>
                          <td className="py-3 px-3 text-right text-nx-ink-2">
                            {cat.distinctProducts}
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-nx-ink">
                            {Number(cat.unitsSold).toLocaleString('es-NI', {
                              maximumFractionDigits: 3,
                            })}
                          </td>
                          <td className="py-3 px-3 text-right text-nx-ink-2">
                            {cat.salesCount}
                          </td>
                          <td className="py-3 px-3 text-right font-semibold text-nx-ink">
                            {formatMoney(cat.revenue)}
                          </td>
                          <td className="py-3 px-3 text-right text-nx-ink-2">
                            {cat.hasCost && cat.cost !== null
                              ? formatMoney(cat.cost)
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-emerald-700 dark:text-emerald-300">
                            {cat.hasCost && cat.profit !== null
                              ? formatMoney(cat.profit)
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-right text-nx-ink-2">
                            {cat.hasCost && cat.marginPercent !== null
                              ? `${cat.marginPercent.toFixed(1)}%`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            /* Tabla por producto */
            <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
              <div className="px-4 py-3.5 border-b border-nx-border flex items-center justify-between">
                <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                  Detalle por producto
                </h3>
                <span className="text-xs text-nx-ink-3 font-medium">
                  {filteredItems.length}{' '}
                  {filteredItems.length === 1 ? 'producto' : 'productos'}
                </span>
              </div>

              {filteredItems.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <Package size={28} className="mx-auto text-nx-ink-3" />
                  <p className="text-sm font-semibold text-nx-ink">
                    Sin productos vendidos en este período
                  </p>
                  <p className="text-xs text-nx-ink-2">
                    Probá cambiar el rango de fechas o los filtros seleccionados.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-nx-surface-2/80 border-b border-nx-border text-nx-ink-2 font-semibold">
                        <th className="py-3 px-4">Producto</th>
                        <th className="py-3 px-3">Categoría</th>
                        <th className="py-3 px-3 text-right">Cantidad</th>
                        <th className="py-3 px-3 text-right">Precio prom.</th>
                        <th className="py-3 px-3 text-right">Total vendido</th>
                        <th className="py-3 px-3 text-right">Costo</th>
                        <th className="py-3 px-3 text-right">Ganancia</th>
                        <th className="py-3 px-3 text-right">Margen</th>
                        <th className="py-3 px-4 text-right">Ventas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nx-border">
                      {filteredItems.map((item, idx) => (
                        <tr
                          key={`${item.productId || item.name}-${idx}`}
                          className="hover:bg-nx-surface-2/60 transition-colors"
                        >
                          <td className="py-3 px-4 min-w-[200px]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-nx-ink">
                                {item.name}
                              </span>
                              {item.isDeleted && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                                  Eliminado
                                </span>
                              )}
                            </div>
                            {item.code && (
                              <div className="text-xs text-nx-ink-3 font-mono mt-0.5">
                                {item.code}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-nx-ink-2 whitespace-nowrap">
                            {item.categoryName || 'Sin categoría'}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="font-semibold text-nx-ink">
                              {formatQuantity(item.quantity, item.unit)}
                            </div>
                            {Array.isArray(item.presentations) &&
                              item.presentations.length > 0 && (
                                <div className="mt-0.5 space-y-0.5">
                                  {item.presentations.map((pres, pIdx) => (
                                    <div
                                      key={`${pres.name}-${pIdx}`}
                                      className="text-xs text-nx-ink-3"
                                    >
                                      {pres.name}: {pres.quantity} ={' '}
                                      {pres.baseQuantity} {item.unit || 'UND'}
                                    </div>
                                  ))}
                                </div>
                              )}
                          </td>
                          <td className="py-3 px-3 text-right text-nx-ink-2 whitespace-nowrap">
                            {formatMoney(item.avgUnitPrice)}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="font-semibold text-nx-ink">
                              {formatMoney(item.revenue)}
                            </div>
                            {item.discounts > 0 && (
                              <div className="text-xs text-nx-ink-3">
                                Desc. {formatMoney(item.discounts)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right text-nx-ink-2 whitespace-nowrap">
                            {item.hasCost && item.cost !== null
                              ? formatMoney(item.cost)
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                            {item.hasCost && item.profit !== null
                              ? formatMoney(item.profit)
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-right text-nx-ink-2 whitespace-nowrap">
                            {item.hasCost && item.marginPercent !== null
                              ? `${item.marginPercent.toFixed(1)}%`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-right text-nx-ink-2">
                            {item.salesCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
