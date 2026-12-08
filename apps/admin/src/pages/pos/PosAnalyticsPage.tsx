import React, { useState, useMemo } from 'react';
import {
  TrendUp,
  Tag,
  ArrowsClockwise,
  Package,
  Trophy,
  ChartPie,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  useBackofficeTopProducts,
  useBackofficeSalesByCategory,
  useBackofficeDashboard,
} from '../../hooks/useBackoffice';
import { useBackofficeDateFilter } from '../../hooks/useBackofficeDateFilter';
import { PosDateFilterPills } from '../../components/pos/PosDateFilterPills';
import { ModuleNotEnabledAlert } from '../../components/pos/ModuleNotEnabledAlert';
import { WebAccessDisabledView } from '../../components/pos/WebAccessDisabledView';
import { formatCurrency } from '../../utils/formatters';

export const PosAnalyticsPage: React.FC = () => {
  const { preset, setPreset, from, to, customFrom, customTo, setCustomRange } =
    useBackofficeDateFilter('month');

  const [activeTab, setActiveTab] = useState<'products' | 'categories'>('products');
  const [productSortBy, setProductSortBy] = useState<'revenue' | 'quantity'>('revenue');

  const { data: dashboardData } = useBackofficeDashboard();
  const currency = dashboardData?.currency || 'NIO';

  const dateParams = useMemo(() => ({ from, to, limit: 20 }), [from, to]);

  const {
    data: topProducts = [],
    isLoading: isLoadingProducts,
    isError: isErrorProducts,
    error: errorProducts,
    refetch: refetchProducts,
  } = useBackofficeTopProducts(dateParams);

  const {
    data: categoryData,
    isLoading: isLoadingCategories,
    isError: isErrorCategories,
    error: errorCategories,
    refetch: refetchCategories,
  } = useBackofficeSalesByCategory(dateParams);

  const sortedProducts = useMemo(() => {
    return [...topProducts].sort((a, b) => {
      if (productSortBy === 'revenue') {
        return b.revenue - a.revenue;
      }
      return b.quantity - a.quantity;
    });
  }, [topProducts, productSortBy]);

  const maxProductVal = useMemo(() => {
    if (sortedProducts.length === 0) return 1;
    return productSortBy === 'revenue' ? sortedProducts[0].revenue : sortedProducts[0].quantity;
  }, [sortedProducts, productSortBy]);

  const handleRefresh = () => {
    refetchProducts();
    refetchCategories();
  };

  const isWebAccessDisabled =
    (errorProducts as any)?.response?.data?.code === 'WEB_ACCESS_DISABLED' ||
    (errorProducts as any)?.response?.status === 403 ||
    (errorCategories as any)?.response?.data?.code === 'WEB_ACCESS_DISABLED' ||
    (errorCategories as any)?.response?.status === 403;

  if (isWebAccessDisabled) {
    return <WebAccessDisabledView />;
  }

  const isModuleNotEnabled =
    (errorProducts as any)?.response?.data?.code === 'MODULE_NOT_ENABLED' ||
    (errorCategories as any)?.response?.data?.code === 'MODULE_NOT_ENABLED';

  if (isModuleNotEnabled) {
    return <ModuleNotEnabledAlert message="El módulo de Punto de Venta no está habilitado para este negocio." />;
  }

  return (
    <div className="space-y-4 pb-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-nx-surface p-4 sm:p-5 rounded-2xl border border-nx-border shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center justify-center font-bold text-base shadow-2xs">
            <TrendUp size={22} weight="duotone" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-nx-ink tracking-tight">
              Más Vendidos y Por Categoría
            </h2>
            <p className="text-xs text-nx-ink-2 mt-0.5">
              Ranking de productos con mayor rotación e ingresos por línea
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          className="self-start sm:self-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink-2 transition-colors shadow-2xs"
        >
          <ArrowsClockwise
            size={13}
            className={isLoadingProducts || isLoadingCategories ? 'animate-spin' : ''}
          />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Selector de Rango de Fechas & Tabs */}
      <div className="bg-nx-surface p-4 rounded-2xl border border-nx-border shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <PosDateFilterPills
            preset={preset}
            setPreset={setPreset}
            from={from}
            to={to}
            customFrom={customFrom}
            customTo={customTo}
            setCustomRange={setCustomRange}
          />

          {/* Selector de Pestaña */}
          <div className="flex items-center gap-1 bg-nx-surface-2 p-1 rounded-xl self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'products'
                  ? 'bg-nx-surface text-nx-ink shadow-2xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              <Trophy size={14} />
              <span>Productos Top</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('categories')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'categories'
                  ? 'bg-nx-surface text-nx-ink shadow-2xs'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              <ChartPie size={14} />
              <span>Por Categoría</span>
            </button>
          </div>
        </div>
      </div>

      {/* Contenido: Pestaña 1 - Productos Top */}
      {activeTab === 'products' && (
        <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
          {/* Barra de ordenamiento */}
          <div className="px-5 py-3 border-b border-nx-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-nx-surface-2/50">
            <span className="text-xs font-semibold text-nx-ink-2">
              Ranking de Productos ({sortedProducts.length})
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-nx-ink-2">Ordenar por:</span>
              <div className="flex items-center gap-1 bg-nx-surface p-0.5 rounded-lg border border-nx-border-strong shadow-2xs">
                <button
                  type="button"
                  onClick={() => setProductSortBy('revenue')}
                  className={`px-3 py-1.5 min-h-[38px] rounded text-xs font-medium transition-colors ${
                    productSortBy === 'revenue'
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  Ingresos ({currency === 'USD' ? '$' : 'C$'})
                </button>
                <button
                  type="button"
                  onClick={() => setProductSortBy('quantity')}
                  className={`px-3 py-1.5 min-h-[38px] rounded text-xs font-medium transition-colors ${
                    productSortBy === 'quantity'
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  Cantidad
                </button>
              </div>
            </div>
          </div>

          {isLoadingProducts ? (
            <div className="p-12 text-center space-y-2">
              <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-nx-ink-2">Calculando ranking de productos...</p>
            </div>
          ) : isErrorProducts ? (
            <div className="p-8 text-center text-red-700 dark:text-red-300">
              <WarningCircle size={24} className="mx-auto mb-1 text-red-500" />
              <p className="text-xs font-medium">Error al cargar productos más vendidos</p>
            </div>
          ) : sortedProducts.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Package size={32} className="mx-auto text-nx-ink-3" />
              <p className="font-semibold text-xs text-nx-ink">No hay ventas registradas</p>
              <p className="text-xs text-nx-ink-2">
                No se registraron ventas en el rango de fechas seleccionado.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-nx-border">
              {sortedProducts.map((p, index) => {
                const currentVal = productSortBy === 'revenue' ? p.revenue : p.quantity;
                const progressPct = maxProductVal > 0 ? Math.round((currentVal / maxProductVal) * 100) : 0;

                return (
                  <div key={p.productId || p.productName} className="p-4 hover:bg-nx-surface-2/50 transition-colors space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {/* Badge de posición */}
                        <div
                          className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${
                            index === 0
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60'
                              : index === 1
                              ? 'bg-nx-border-strong text-nx-ink'
                              : index === 2
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                              : 'bg-nx-surface-2 text-nx-ink-2'
                          }`}
                        >
                          {index + 1}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-xs text-nx-ink leading-snug break-words">
                            {p.productName}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-nx-ink-2 mt-0.5">
                            <span>{p.category}</span>
                            {p.barcode && <span>· Cod: {p.barcode}</span>}
                            <span>· {p.timesSold} {p.timesSold === 1 ? 'ticket' : 'tickets'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Montos y Cantidad */}
                      <div className="text-right shrink-0">
                        <span className="font-bold text-xs text-nx-ink block whitespace-nowrap tabular-nums">
                          {formatCurrency(p.revenue, currency)}
                        </span>
                        <span className="text-xs text-nx-ink-2 whitespace-nowrap tabular-nums">
                          {p.quantity.toLocaleString('es-NI')} unid.
                        </span>
                      </div>
                    </div>

                    {/* Barra de progreso */}
                    <div className="w-full h-1.5 bg-nx-surface-2 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${progressPct}%` }}
                        className={`h-full rounded-full transition-all duration-300 ${
                          index === 0
                            ? 'bg-amber-500'
                            : index === 1
                            ? 'bg-purple-600'
                            : index === 2
                            ? 'bg-blue-600'
                            : 'bg-nx-ink-3'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Contenido: Pestaña 2 - Por Categoría */}
      {activeTab === 'categories' && (
        <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-nx-border flex items-center justify-between bg-nx-surface-2/50">
            <div>
              <span className="text-xs font-semibold text-nx-ink-2">Ventas por Categoría</span>
              <p className="text-xs text-nx-ink-3">Participación en las ventas totales</p>
            </div>
            {categoryData && (
              <span className="font-bold text-xs text-nx-ink">
                Total: {formatCurrency(categoryData.totalRevenue, currency)}
              </span>
            )}
          </div>

          {isLoadingCategories ? (
            <div className="p-12 text-center space-y-2">
              <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-nx-ink-3">Analizando categorías...</p>
            </div>
          ) : isErrorCategories ? (
            <div className="p-8 text-center text-red-700 dark:text-red-300">
              <WarningCircle size={24} className="mx-auto mb-1 text-red-500" />
              <p className="text-xs font-medium">Error al cargar categorías</p>
            </div>
          ) : !categoryData || categoryData.categories.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Tag size={32} className="mx-auto text-nx-ink-3" />
              <p className="font-semibold text-xs text-nx-ink">Sin datos de categorías</p>
              <p className="text-xs text-nx-ink-3">No hubo ventas registradas en este período.</p>
            </div>
          ) : (
            <div className="divide-y divide-nx-border">
              {categoryData.categories.map((cat) => (
                <div key={cat.categoryId || cat.categoryName} className="p-4 hover:bg-nx-surface-2/50 transition-colors space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                      <span className="font-semibold text-xs text-nx-ink">
                        {cat.categoryName}
                      </span>
                      <span className="text-xs text-nx-ink-3">
                        ({cat.quantity.toLocaleString('es-NI')} unid.)
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-bold text-xs text-nx-ink">
                        {formatCurrency(cat.revenue, currency)}
                      </span>
                      <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded-md min-w-[50px] text-right">
                        {cat.percentage}%
                      </span>
                    </div>
                  </div>

                  {/* Barra porcentual */}
                  <div className="w-full h-2 bg-nx-surface-2 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, Math.max(1, cat.percentage))}%` }}
                      className="h-full bg-blue-600 rounded-full transition-all duration-300"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
