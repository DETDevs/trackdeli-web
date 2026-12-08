import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Package,
  Coins,
  Tag,
  TrendUp,
  WarningCircle,
  MagnifyingGlass,
  FileXls,
  Printer,
  ArrowsClockwise,
  ArrowsDownUp,
  CaretUp,
  CaretDown,
  CaretLeft,
  CaretRight,
  X,
  Info,
} from '@phosphor-icons/react';
import { getPosCategories, type PosCategory } from 'api-client';
import { toast } from 'react-hot-toast';
import {
  useInventoryValueReport,
  downloadInventoryValueExcel,
} from '../../hooks/useBackofficeReports';
import type { InventoryValueReport } from '../../types/reports';
import { formatCurrency, formatQuantity } from '../../utils/formatters';
import { TooltipInfo } from '../finances/TooltipInfo';

type WarningFilterKey = 'all' | 'withoutCost' | 'negativeStock' | 'costAbovePrice';
type DetailSortKey =
  | 'saleValue_desc'
  | 'saleValue_asc'
  | 'costValue_desc'
  | 'costValue_asc'
  | 'name_asc';

interface DisplayDetailRow {
  id: string;
  name: string;
  code: string | null;
  categoryName: string;
  stock: number;
  unit: string;
  cost: number | null;
  hasCost: boolean;
  salePrice: number;
  costValue: number | null;
  saleValue: number;
  costAbovePrice: boolean;
  isNegativeStock: boolean;
}

export interface InventoryValuePrintPayload {
  report: InventoryValueReport;
  categoryLabel: string | null;
  search: string;
}

interface InventoryValueReportTabProps {
  onPrint: (payload: InventoryValuePrintPayload) => void;
  isPreparingPrint?: boolean;
}

function formatUnitsNumber(n: number | null | undefined): string {
  const num = Number(n) || 0;
  return num % 1 !== 0
    ? num.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 3 })
    : num.toLocaleString('es-NI');
}

export const InventoryValueReportTab: React.FC<InventoryValueReportTabProps> = ({
  onPrint,
  isPreparingPrint = false,
}) => {
  const detailSectionRef = useRef<HTMLDivElement | null>(null);

  // Filtros que se envían al API
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Filtro de aviso y orden de la tabla de detalle
  const [warningFilter, setWarningFilter] = useState<WarningFilterKey>('all');
  const [sortBy, setSortBy] = useState<DetailSortKey>('saleValue_desc');
  const [page, setPage] = useState<number>(1);
  const pageSize = 25;

  const [isDownloadingExcel, setIsDownloadingExcel] = useState<boolean>(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Categorías del negocio para el filtro
  const { data: categories = [] } = useQuery<PosCategory[]>({
    queryKey: ['pos', 'categories', 'inventory-value-filter'],
    queryFn: () => getPosCategories().catch(() => []),
    staleTime: 60000,
  });

  const apiParams = useMemo(
    () => ({
      categoryId: selectedCategoryId || undefined,
      search: debouncedSearch || undefined,
    }),
    [selectedCategoryId, debouncedSearch]
  );

  const {
    data: report,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useInventoryValueReport(apiParams, true);

  // Si cambia la categoría o la búsqueda, volvemos a la página 1
  useEffect(() => {
    setPage(1);
  }, [selectedCategoryId, warningFilter, sortBy]);

  const currency = report?.currency || 'NIO';
  const hasWholesale = Boolean(
    report &&
      (Number(report.totals.productsWithWholesaleCount || 0) > 0 ||
        Number(report.totals.wholesaleValue || 0) > 0)
  );

  const selectedCategoryLabel = useMemo(() => {
    if (!selectedCategoryId) return null;
    if (selectedCategoryId === 'UNCATEGORIZED') return 'Sin categoría';
    const fromList = categories.find((c) => c.id === selectedCategoryId);
    if (fromList) return fromList.name;
    const fromReport = report?.byCategory.find((c) => c.categoryId === selectedCategoryId);
    return fromReport?.categoryName || null;
  }, [selectedCategoryId, categories, report]);

  // Filas de detalle según el filtro de aviso activo
  const detailRows = useMemo<DisplayDetailRow[]>(() => {
    if (!report) return [];

    if (warningFilter === 'negativeStock') {
      return report.warnings.negativeStock.items.map((item) => ({
        id: item.id,
        name: item.name,
        code: item.code,
        categoryName: item.categoryName,
        stock: item.stock,
        unit: item.unit,
        cost: item.cost,
        hasCost: item.cost !== null && item.cost > 0,
        salePrice: item.salePrice,
        costValue: null,
        saleValue: item.saleValue,
        costAbovePrice: false,
        isNegativeStock: true,
      }));
    }

    const baseRows: DisplayDetailRow[] = report.products.map((p) => ({
      id: p.id,
      name: p.name,
      code: p.code,
      categoryName: p.categoryName,
      stock: p.stock,
      unit: p.unit,
      cost: p.cost,
      hasCost: p.hasCost,
      salePrice: p.salePrice,
      costValue: p.costValue,
      saleValue: p.saleValue,
      costAbovePrice: p.costAbovePrice,
      isNegativeStock: false,
    }));

    if (warningFilter === 'withoutCost') {
      return baseRows.filter((r) => !r.hasCost);
    }
    if (warningFilter === 'costAbovePrice') {
      return baseRows.filter((r) => r.costAbovePrice);
    }
    return baseRows;
  }, [report, warningFilter]);

  // Ordenamiento de la tabla de detalle (ordenable por valor)
  const sortedRows = useMemo(() => {
    const list = [...detailRows];
    list.sort((a, b) => {
      switch (sortBy) {
        case 'saleValue_asc':
          return a.saleValue - b.saleValue || a.name.localeCompare(b.name, 'es');
        case 'costValue_desc': {
          const av = a.costValue ?? -Infinity;
          const bv = b.costValue ?? -Infinity;
          return bv - av || a.name.localeCompare(b.name, 'es');
        }
        case 'costValue_asc': {
          const av = a.costValue ?? Infinity;
          const bv = b.costValue ?? Infinity;
          return av - bv || a.name.localeCompare(b.name, 'es');
        }
        case 'name_asc':
          return a.name.localeCompare(b.name, 'es');
        case 'saleValue_desc':
        default:
          return b.saleValue - a.saleValue || a.name.localeCompare(b.name, 'es');
      }
    });
    return list;
  }, [detailRows, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, currentPage]);

  const handleToggleWarningFilter = (key: WarningFilterKey) => {
    setWarningFilter((prev) => (prev === key ? 'all' : key));
    setTimeout(() => {
      detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleToggleSortColumn = (col: 'costValue' | 'saleValue') => {
    if (col === 'saleValue') {
      setSortBy((prev) => (prev === 'saleValue_desc' ? 'saleValue_asc' : 'saleValue_desc'));
    } else {
      setSortBy((prev) => (prev === 'costValue_desc' ? 'costValue_asc' : 'costValue_desc'));
    }
  };

  const handleDownloadExcel = async () => {
    if (isDownloadingExcel) return;
    setIsDownloadingExcel(true);
    try {
      const filename = await downloadInventoryValueExcel(apiParams);
      toast.success(`Excel descargado: ${filename}`);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'No se pudo descargar el archivo Excel.';
      toast.error(msg);
    } finally {
      setIsDownloadingExcel(false);
    }
  };

  const handleTriggerPrint = () => {
    if (!report) return;
    onPrint({
      report,
      categoryLabel: selectedCategoryLabel,
      search: debouncedSearch,
    });
  };

  const hasAnyWarning = Boolean(
    report &&
      (report.warnings.withoutCost.count > 0 ||
        report.warnings.negativeStock.count > 0 ||
        report.warnings.costAbovePrice.count > 0)
  );

  const warningFilterLabel: Record<Exclude<WarningFilterKey, 'all'>, string> = {
    withoutCost: 'Productos sin costo',
    negativeStock: 'Productos con existencia negativa',
    costAbovePrice: 'Productos con costo mayor que el precio',
  };

  // Opciones de categoría combinando catálogo y "Sin categoría" si existe en el reporte
  const hasUncategorizedInReport = Boolean(
    report?.byCategory.some((c) => c.categoryId === null)
  );

  if (isError) {
    const errMsg =
      (error as any)?.response?.data?.message ||
      (error as any)?.message ||
      'No se pudo cargar el reporte de valor del inventario.';
    return (
      <div className="bg-nx-surface rounded-2xl border border-red-200 dark:border-red-800/60 p-8 text-center space-y-3 shadow-2xs">
        <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 flex items-center justify-center mx-auto">
          <WarningCircle size={26} weight="fill" />
        </div>
        <h3 className="text-base font-bold text-nx-ink">
          No se pudo cargar el valor del inventario
        </h3>
        <p className="text-xs text-red-600 dark:text-red-300 max-w-md mx-auto">{errMsg}</p>
        <div className="pt-1">
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            <ArrowsClockwise size={15} weight="bold" />
            <span>Reintentar</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barra superior: ayuda de una línea + acciones Excel e Imprimir / PDF */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Info size={18} className="text-purple-600 dark:text-purple-300 shrink-0 mt-0.5" weight="duotone" />
          <p className="text-xs sm:text-sm text-nx-ink-2 leading-relaxed">
            Es el valor de lo que tenés en bodega hoy. Se calcula con la existencia y el costo o
            precio de cada producto.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 transition-colors cursor-pointer disabled:opacity-50"
            title="Actualizar datos del inventario"
          >
            <ArrowsClockwise size={15} className={isFetching ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={handleTriggerPrint}
            disabled={isLoading || !report || isPreparingPrint}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer disabled:opacity-50"
          >
            <Printer size={16} weight="bold" />
            <span>{isPreparingPrint ? 'Preparando...' : 'Imprimir / PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={isLoading || !report || isDownloadingExcel}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <FileXls size={16} weight="bold" />
            <span>{isDownloadingExcel ? 'Descargando...' : 'Descargar Excel'}</span>
          </button>
        </div>
      </div>

      {/* 4 tarjetas principales */}
      {isLoading || !report ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-nx-surface rounded-2xl border border-nx-border p-5 space-y-2.5"
            >
              <div className="h-3.5 bg-nx-border-strong rounded w-1/2" />
              <div className="h-7 bg-nx-border-strong rounded w-3/4" />
              <div className="h-3 bg-nx-surface-2 rounded w-2/3" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {/* Tarjeta 1: Valor a costo */}
          <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-nx-ink-2">Valor a costo</span>
              <span className="w-8 h-8 rounded-lg bg-nx-surface-2 text-nx-ink-2 flex items-center justify-center shrink-0">
                <Coins size={18} weight="duotone" />
              </span>
            </div>
            <p
              data-testid="kpi-cost-value"
              className="text-xl sm:text-2xl font-bold text-nx-ink tracking-tight font-mono"
            >
              {formatCurrency(report.totals.costValue, currency)}
            </p>
            <p className="text-xs text-nx-ink-2">
              {report.totals.costedProductCount}{' '}
              {report.totals.costedProductCount === 1 ? 'producto' : 'productos'} con costo
              {report.totals.withoutCostCount > 0
                ? ` · ${report.totals.withoutCostCount} sin costo`
                : ''}
            </p>
          </div>

          {/* Tarjeta 2: Valor a precio de venta (+ Valor a precio de mayor si aplica) */}
          <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-nx-ink-2">Valor a precio de venta</span>
              <span className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                <Tag size={18} weight="duotone" />
              </span>
            </div>
            <p
              data-testid="kpi-sale-value"
              className="text-xl sm:text-2xl font-bold text-nx-ink tracking-tight font-mono"
            >
              {formatCurrency(report.totals.saleValue, currency)}
            </p>
            {hasWholesale ? (
              <p data-testid="kpi-wholesale-line" className="text-xs font-medium text-purple-700 dark:text-purple-300">
                Valor a precio de mayor:{' '}
                <span className="font-mono font-semibold">
                  {formatCurrency(report.totals.wholesaleValue, currency)}
                </span>
              </p>
            ) : (
              <p className="text-xs text-nx-ink-2">Precio de venta vigente en catálogo</p>
            )}
          </div>

          {/* Tarjeta 3: Ganancia posible (con margen %) */}
          <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-nx-ink-2">Ganancia posible</span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <TrendUp size={18} weight="duotone" />
              </span>
            </div>
            <p
              data-testid="kpi-potential-profit"
              className={`text-xl sm:text-2xl font-bold tracking-tight font-mono ${
                report.totals.potentialProfit >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'
              }`}
            >
              {formatCurrency(report.totals.potentialProfit, currency)}
            </p>
            <p className="text-xs text-nx-ink-2">
              Margen:{' '}
              <span data-testid="kpi-margin-pct" className="font-mono font-semibold text-nx-ink">
                {Number(report.totals.marginPct || 0).toFixed(2)}%
              </span>{' '}
              <span className="text-nx-ink-2">(productos con costo)</span>
            </p>
          </div>

          {/* Tarjeta 4: Productos y unidades */}
          <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs p-5 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-semibold text-nx-ink-2">Productos y unidades</span>
                <TooltipInfo
                  text="Solo se cuentan los productos activos que tienen existencia en bodega. Los que tienen existencia 0, los inactivos y los servicios no se suman, por eso este número puede ser menor que el total del Catálogo."
                  align="right"
                  iconSize={15}
                />
              </div>
              <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                <Package size={18} weight="duotone" />
              </span>
            </div>
            <p
              data-testid="kpi-products-count"
              className="text-xl sm:text-2xl font-bold text-nx-ink tracking-tight"
            >
              {report.totals.productCount}{' '}
              <span className="text-sm font-semibold text-nx-ink-2">
                {report.totals.productCount === 1 ? 'producto' : 'productos'}
              </span>
            </p>
            <p data-testid="kpi-units-count" className="text-xs text-nx-ink-2 font-medium">
              <span className="font-mono font-semibold text-nx-ink">
                {formatUnitsNumber(report.totals.totalUnits)}
              </span>{' '}
              unidades en bodega
            </p>
          </div>
        </div>
      )}

      {/* Avisos (visibles solo si existen; al tocar filtran la tabla de detalle) */}
      {report && hasAnyWarning && (
        <div
          data-testid="inventory-warnings-section"
          className="bg-nx-surface rounded-2xl border border-amber-200/90 dark:border-amber-800/60 shadow-2xs p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-amber-950 dark:text-amber-200 uppercase tracking-wider">
              Avisos del inventario
            </h3>
            <span className="text-xs text-nx-ink-2">Tocá un aviso para filtrar el detalle</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {report.warnings.withoutCost.count > 0 && (
              <button
                type="button"
                data-testid="warning-without-cost"
                onClick={() => handleToggleWarningFilter('withoutCost')}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                  warningFilter === 'withoutCost'
                    ? 'bg-amber-100/80 dark:bg-amber-950/60 border-amber-500 ring-1 ring-amber-500'
                    : 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                }`}
              >
                <WarningCircle size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-amber-950 dark:text-amber-200 leading-snug">
                    {report.warnings.withoutCost.count}{' '}
                    {report.warnings.withoutCost.count === 1 ? 'producto' : 'productos'} sin costo
                    (no se suman al valor a costo)
                  </p>
                  <span className="inline-block text-xs font-semibold text-amber-800 dark:text-amber-200 underline underline-offset-2">
                    {warningFilter === 'withoutCost' ? 'Mostrando en tabla' : 'Ver productos'}
                  </span>
                </div>
              </button>
            )}

            {report.warnings.negativeStock.count > 0 && (
              <button
                type="button"
                data-testid="warning-negative-stock"
                onClick={() => handleToggleWarningFilter('negativeStock')}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                  warningFilter === 'negativeStock'
                    ? 'bg-red-100/80 dark:bg-red-950/60 border-red-500 ring-1 ring-red-500'
                    : 'bg-red-50/70 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 hover:bg-red-50 dark:hover:bg-red-950/60'
                }`}
              >
                <WarningCircle size={18} weight="fill" className="text-red-600 dark:text-red-300 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-red-950 dark:text-red-200 leading-snug">
                    {report.warnings.negativeStock.count}{' '}
                    {report.warnings.negativeStock.count === 1 ? 'producto' : 'productos'} con
                    existencia negativa
                  </p>
                  <span className="inline-block text-xs font-semibold text-red-800 dark:text-red-200 underline underline-offset-2">
                    {warningFilter === 'negativeStock' ? 'Mostrando en tabla' : 'Ver productos'}
                  </span>
                </div>
              </button>
            )}

            {report.warnings.costAbovePrice.count > 0 && (
              <button
                type="button"
                data-testid="warning-cost-above-price"
                onClick={() => handleToggleWarningFilter('costAbovePrice')}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                  warningFilter === 'costAbovePrice'
                    ? 'bg-amber-100/80 dark:bg-amber-950/60 border-amber-500 ring-1 ring-amber-500'
                    : 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                }`}
              >
                <WarningCircle size={18} weight="fill" className="text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-amber-950 dark:text-amber-200 leading-snug">
                    {report.warnings.costAbovePrice.count}{' '}
                    {report.warnings.costAbovePrice.count === 1 ? 'producto' : 'productos'} con
                    costo mayor que el precio
                  </p>
                  <span className="inline-block text-xs font-semibold text-amber-800 dark:text-amber-200 underline underline-offset-2">
                    {warningFilter === 'costAbovePrice' ? 'Mostrando en tabla' : 'Ver productos'}
                  </span>
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Por categoría */}
      <div
        data-testid="inventory-by-category-section"
        className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-nx-border flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-nx-ink">Por categoría</h2>
            <p className="text-xs text-nx-ink-2 mt-0.5">
              Totales agrupados por categoría del catálogo
            </p>
          </div>
          {report && (
            <span className="text-xs font-medium text-nx-ink-2">
              {report.byCategory.length}{' '}
              {report.byCategory.length === 1 ? 'categoría' : 'categorías'}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-nx-surface-2/80 border-b border-nx-border text-xs font-semibold text-nx-ink-2">
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4 text-right">Productos</th>
                <th className="py-3 px-4 text-right">Unidades</th>
                <th className="py-3 px-4 text-right">Valor a costo</th>
                <th className="py-3 px-4 text-right">Valor a precio</th>
                {hasWholesale && <th className="py-3 px-4 text-right">Valor a mayor</th>}
                <th className="py-3 px-4 text-right">Ganancia posible</th>
                <th className="py-3 px-4 text-right">Margen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nx-border text-xs">
              {isLoading || !report ? (
                <tr>
                  <td colSpan={hasWholesale ? 8 : 7} className="py-8 text-center text-nx-ink-3">
                    Cargando totales por categoría...
                  </td>
                </tr>
              ) : report.byCategory.length === 0 ? (
                <tr>
                  <td colSpan={hasWholesale ? 8 : 7} className="py-8 text-center text-nx-ink-2">
                    No hay productos con existencia para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                <>
                  {report.byCategory.map((cat) => {
                    const key = cat.categoryId ?? 'UNCATEGORIZED';
                    return (
                      <tr key={key} className="hover:bg-nx-surface-2/70 transition-colors">
                        <td className="py-3 px-4 font-semibold text-nx-ink">
                          <span>{cat.categoryName}</span>
                          {cat.withoutCostCount > 0 && (
                            <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                              {cat.withoutCostCount} sin costo
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-nx-ink-2">
                          {cat.productCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-nx-ink-2">
                          {formatUnitsNumber(cat.totalUnits)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-medium text-nx-ink">
                          {formatCurrency(cat.costValue, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-nx-ink">
                          {formatCurrency(cat.saleValue, currency)}
                        </td>
                        {hasWholesale && (
                          <td className="py-3 px-4 text-right font-mono text-nx-ink-2">
                            {formatCurrency(cat.wholesaleValue, currency)}
                          </td>
                        )}
                        <td
                          className={`py-3 px-4 text-right font-mono font-medium ${
                            cat.potentialProfit >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-300'
                          }`}
                        >
                          {formatCurrency(cat.potentialProfit, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-nx-ink-2">
                          {Number(cat.marginPct || 0).toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}

                  {/* Fila de totales del API */}
                  <tr className="bg-nx-surface-2 font-bold text-nx-ink border-t border-nx-border-strong">
                    <td className="py-3 px-4">Total</td>
                    <td className="py-3 px-4 text-right font-mono">
                      {report.totals.productCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      {formatUnitsNumber(report.totals.totalUnits)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      {formatCurrency(report.totals.costValue, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      {formatCurrency(report.totals.saleValue, currency)}
                    </td>
                    {hasWholesale && (
                      <td className="py-3 px-4 text-right font-mono">
                        {formatCurrency(report.totals.wholesaleValue, currency)}
                      </td>
                    )}
                    <td className="py-3 px-4 text-right font-mono text-emerald-700 dark:text-emerald-300">
                      {formatCurrency(report.totals.potentialProfit, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      {Number(report.totals.marginPct || 0).toFixed(1)}%
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detalle de productos */}
      <div
        ref={detailSectionRef}
        data-testid="inventory-detail-section"
        className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-nx-border space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-nx-ink">Detalle</h2>
              <p className="text-xs text-nx-ink-2 mt-0.5">
                {sortedRows.length}{' '}
                {sortedRows.length === 1 ? 'producto mostrado' : 'productos mostrados'}
              </p>
            </div>

            {warningFilter !== 'all' && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-xs font-semibold text-amber-950 dark:text-amber-200">
                <span>Filtro: {warningFilterLabel[warningFilter]}</span>
                <button
                  type="button"
                  onClick={() => setWarningFilter('all')}
                  className="inline-flex items-center gap-1 text-amber-900 dark:text-amber-200 hover:text-nx-ink underline underline-offset-2 cursor-pointer"
                >
                  <X size={13} weight="bold" />
                  <span>Quitar</span>
                </button>
              </div>
            )}
          </div>

          {/* Controles: buscador, categoría y orden */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="relative md:col-span-5">
              <MagnifyingGlass
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3"
              />
              <input
                type="text"
                data-testid="inventory-search-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por producto, código o SKU..."
                className="w-full h-11 pl-9 pr-8 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 focus:bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-purple-600"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-nx-ink-3 hover:text-nx-ink cursor-pointer"
                >
                  <X size={14} weight="bold" />
                </button>
              )}
            </div>

            <div className="md:col-span-4">
              <select
                data-testid="inventory-category-select"
                aria-label="Filtrar por categoría"
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-purple-600 cursor-pointer"
              >
                <option value="">Todas las categorías</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
                {(hasUncategorizedInReport || selectedCategoryId === 'UNCATEGORIZED') && (
                  <option value="UNCATEGORIZED">Sin categoría</option>
                )}
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                data-testid="inventory-sort-select"
                aria-label="Ordenar detalle"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DetailSortKey)}
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-purple-600 cursor-pointer"
              >
                <option value="saleValue_desc">Valor a precio (mayor a menor)</option>
                <option value="saleValue_asc">Valor a precio (menor a mayor)</option>
                <option value="costValue_desc">Valor a costo (mayor a menor)</option>
                <option value="costValue_asc">Valor a costo (menor a mayor)</option>
                <option value="name_asc">Producto (A–Z)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-nx-surface-2/80 border-b border-nx-border text-xs font-semibold text-nx-ink-2">
                <th className="py-3 px-4">Producto</th>
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4 text-right">Existencia</th>
                <th className="py-3 px-4 text-right">Costo</th>
                <th className="py-3 px-4 text-right">Precio</th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSortColumn('costValue')}
                    className="inline-flex items-center gap-1 hover:text-nx-ink cursor-pointer"
                  >
                    <span>Valor a costo</span>
                    {sortBy === 'costValue_desc' ? (
                      <CaretDown size={12} weight="bold" className="text-nx-ink" />
                    ) : sortBy === 'costValue_asc' ? (
                      <CaretUp size={12} weight="bold" className="text-nx-ink" />
                    ) : (
                      <ArrowsDownUp size={12} className="text-nx-ink-3" />
                    )}
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleToggleSortColumn('saleValue')}
                    className="inline-flex items-center gap-1 hover:text-nx-ink cursor-pointer"
                  >
                    <span>Valor a precio</span>
                    {sortBy === 'saleValue_desc' ? (
                      <CaretDown size={12} weight="bold" className="text-nx-ink" />
                    ) : sortBy === 'saleValue_asc' ? (
                      <CaretUp size={12} weight="bold" className="text-nx-ink" />
                    ) : (
                      <ArrowsDownUp size={12} className="text-nx-ink-3" />
                    )}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nx-border text-xs">
              {isLoading || !report ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-nx-ink-3">
                    Cargando detalle de productos...
                  </td>
                </tr>
              ) : paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-nx-ink-2">
                    No se encontraron productos para los filtros aplicados.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => (
                  <tr
                    key={`${row.id}-${row.isNegativeStock ? 'neg' : 'pos'}`}
                    className="hover:bg-nx-surface-2/70 transition-colors"
                  >
                    <td className="py-3 px-4 min-w-[200px]">
                      <div className="font-semibold text-nx-ink">{row.name}</div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <span className="text-xs text-nx-ink-2">{row.categoryName}</span>
                        {!row.hasCost && !row.isNegativeStock && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                            Sin costo
                          </span>
                        )}
                        {row.isNegativeStock && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                            Existencia negativa
                          </span>
                        )}
                        {row.costAbovePrice && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800/60">
                            Costo mayor que precio
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-nx-ink-2 whitespace-nowrap">
                      {row.code || '—'}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono whitespace-nowrap ${
                        row.isNegativeStock ? 'font-bold text-red-600 dark:text-red-300' : 'text-nx-ink'
                      }`}
                    >
                      {formatQuantity(row.stock, row.unit)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono whitespace-nowrap">
                      {row.cost !== null ? (
                        <span className="text-nx-ink">{formatCurrency(row.cost, currency)}</span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-300 font-sans font-medium">Sin costo</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-nx-ink whitespace-nowrap">
                      {formatCurrency(row.salePrice, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-nx-ink whitespace-nowrap">
                      {row.costValue !== null ? formatCurrency(row.costValue, currency) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-nx-ink whitespace-nowrap">
                      {formatCurrency(row.saleValue, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        {sortedRows.length > pageSize && (
          <div className="px-5 py-3 border-t border-nx-border flex items-center justify-between gap-3 text-xs text-nx-ink-2">
            <span>
              Mostrando {(currentPage - 1) * pageSize + 1}–
              {Math.min(currentPage * pageSize, sortedRows.length)} de {sortedRows.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 disabled:opacity-40 cursor-pointer"
              >
                <CaretLeft size={14} weight="bold" />
                <span>Anterior</span>
              </button>
              <span className="px-2 font-mono font-semibold text-nx-ink">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 disabled:opacity-40 cursor-pointer"
              >
                <span>Siguiente</span>
                <CaretRight size={14} weight="bold" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
