import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  MagnifyingGlass,
  PencilSimple,
  CheckCircle,
  CircleNotch,
  Users,
  CaretLeft,
  CaretRight,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  getPreventaCustomers,
  getPreventaRoutes,
  getPreventaSellers,
  type PreventaCustomer,
} from 'api-client';
import { usePosWebAccess } from '../../hooks/usePosWebAccess';
import { useMyProducts } from '../../hooks/useMyProducts';
import { useAuthStore } from '../../store/auth.store';
import { PreventaSubNav } from '../../components/preventa/PreventaSubNav';
import { PreventaCustomerModal } from '../../components/preventa/PreventaCustomerModal';
import {
  extractPreventaApiError,
  formatCordobas,
  formatPaymentCondition,
  formatPriceTier,
} from '../../utils/preventaFormatters';

export const PreventaClientesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { isPreventaReadOnly } = usePosWebAccess();
  const { data: productsData } = useMyProducts(user?.role !== 'SUPERADMIN');

  const hasCarteraCobro =
    user?.role === 'SUPERADMIN' ||
    productsData?.products?.CARTERA_COBRO?.status === 'ACTIVE';

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [routeFilter, setRouteFilter] = useState('');
  const [sellerFilter, setSellerFilter] = useState('');
  const [onlyPendingReview, setOnlyPendingReview] = useState(false);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'approve'>('create');
  const [selectedCustomer, setSelectedCustomer] = useState<PreventaCustomer | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data: routesData } = useQuery({
    queryKey: ['preventa', 'routes', 'all'],
    queryFn: () => getPreventaRoutes({ includeInactive: true }),
    staleTime: 30000,
  });

  const { data: sellersData } = useQuery({
    queryKey: ['preventa', 'sellers'],
    queryFn: () => getPreventaSellers(),
    staleTime: 30000,
  });

  const { data: pendingCountData } = useQuery({
    queryKey: ['preventa', 'customers', 'pending-count'],
    queryFn: () => getPreventaCustomers({ pendingReview: true, limit: 1 }),
    staleTime: 15000,
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: [
      'preventa',
      'customers',
      {
        search: debouncedSearch,
        routeId: routeFilter,
        sellerId: sellerFilter,
        pendingReview: onlyPendingReview,
        page,
      },
    ],
    queryFn: () =>
      getPreventaCustomers({
        search: debouncedSearch || undefined,
        routeId: routeFilter || undefined,
        sellerId: sellerFilter || undefined,
        pendingReview: onlyPendingReview ? true : undefined,
        page,
        limit: 25,
      }),
    staleTime: 15000,
  });

  const routes = routesData?.routes || [];
  const sellers = sellersData?.sellers || [];
  const items = data?.items || [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const pendingReviewCount = pendingCountData?.total ?? 0;

  const handleOpenCreate = () => {
    setSelectedCustomer(null);
    setModalMode('create');
    setModalOpen(true);
  };

  const handleOpenEdit = (c: PreventaCustomer) => {
    setSelectedCustomer(c);
    setModalMode('edit');
    setModalOpen(true);
  };

  const handleOpenApprove = (c: PreventaCustomer) => {
    setSelectedCustomer(c);
    setModalMode('approve');
    setModalOpen(true);
  };

  const handleSaved = () => {
    setModalOpen(false);
    setSelectedCustomer(null);
    queryClient.invalidateQueries({ queryKey: ['preventa', 'customers'] });
    queryClient.invalidateQueries({ queryKey: ['preventa', 'routes'] });
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-10">
      <PreventaSubNav
        subtitle="Clientes asignados a tus rutas de preventa y nuevos clientes registrados en calle"
        isReadOnly={isPreventaReadOnly}
      />

      {/* Barra de filtros y botón principal */}
      <div className="bg-white rounded-xl border border-gray-200/80 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar por negocio, contacto, teléfono o RUC…"
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setOnlyPendingReview((prev) => !prev);
                setPage(1);
              }}
              className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                onlyPendingReview
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              <span>Nuevos por revisar</span>
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-semibold ${
                  pendingReviewCount > 0
                    ? 'bg-amber-600 text-white'
                    : 'bg-gray-100 text-gray-600'
                }`}
              >
                {pendingReviewCount}
              </span>
            </button>

            {!isPreventaReadOnly && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Plus size={15} weight="bold" />
                <span>Nuevo cliente</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-gray-100">
          <div className="flex items-center gap-2">
            <label htmlFor="filter-route" className="text-xs font-medium text-gray-600">
              Ruta
            </label>
            <select
              id="filter-route"
              value={routeFilter}
              onChange={(e) => {
                setRouteFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg border border-gray-200 text-xs text-gray-800 bg-white focus:outline-none focus:border-gray-900"
            >
              <option value="">Todas las rutas</option>
              <option value="NONE">Sin ruta</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {!r.isActive ? ' (inactiva)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="filter-seller" className="text-xs font-medium text-gray-600">
              Vendedor
            </label>
            <select
              id="filter-seller"
              value={sellerFilter}
              onChange={(e) => {
                setSellerFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg border border-gray-200 text-xs text-gray-800 bg-white focus:outline-none focus:border-gray-900"
            >
              <option value="">Todos los vendedores</option>
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {(debouncedSearch || routeFilter || sellerFilter || onlyPendingReview) && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setRouteFilter('');
                setSellerFilter('');
                setOnlyPendingReview(false);
                setPage(1);
              }}
              className="text-xs font-medium text-gray-600 hover:text-gray-900 underline underline-offset-2 cursor-pointer ml-auto"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Tabla / lista de clientes */}
      <div className="bg-white rounded-xl border border-gray-200/80 overflow-hidden">
        {isLoading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-gray-500">
            <CircleNotch size={18} className="animate-spin" />
            <span>Cargando clientes de preventa…</span>
          </div>
        ) : isError ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs text-red-600">
              {extractPreventaApiError(error, 'No se pudo cargar la lista de clientes.')}
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-gray-100 text-gray-600 flex items-center justify-center mx-auto">
              <Users size={22} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-gray-900">
                {onlyPendingReview
                  ? 'No hay clientes nuevos pendientes de revisar'
                  : 'No encontramos clientes con estos filtros'}
              </p>
              <p className="text-[13px] text-gray-500">
                {onlyPendingReview
                  ? 'Cuando un vendedor registre un negocio nuevo en la calle va a aparecer aquí.'
                  : 'Agregá tus clientes de ruta o ajustá la búsqueda para ver resultados.'}
              </p>
            </div>
            {!onlyPendingReview && !isPreventaReadOnly && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                <span>Nuevo cliente</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/60 text-gray-600 font-semibold">
                    <th className="py-3 px-4">Negocio</th>
                    <th className="py-3 px-4">Contacto</th>
                    <th className="py-3 px-4">Teléfono</th>
                    <th className="py-3 px-4">Ruta</th>
                    <th className="py-3 px-4">Vendedor</th>
                    <th className="py-3 px-4">Tipo de precio</th>
                    <th className="py-3 px-4">Condición</th>
                    {hasCarteraCobro && <th className="py-3 px-4 text-right">Saldo</th>}
                    {!isPreventaReadOnly && <th className="py-3 px-4 text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {items.map((c) => {
                    const hasOverdue = (c.creditSummary?.overdueCount ?? 0) > 0;
                    return (
                      <tr key={c.id} className="hover:bg-gray-50/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-gray-900">{c.name}</span>
                            {c.isPendingReview && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                                Por revisar
                              </span>
                            )}
                          </div>
                          {c.address && (
                            <p className="text-xs text-gray-500 mt-0.5 truncate max-w-xs">
                              {c.address}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-gray-700">
                          {c.contactName || <span className="text-gray-400">—</span>}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-gray-600 whitespace-nowrap">
                          {c.phone || c.whatsapp || <span className="text-gray-400">—</span>}
                        </td>
                        <td className="py-3.5 px-4">
                          {c.route ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                              {c.route.name}
                            </span>
                          ) : (
                            <span className="text-gray-400">Sin ruta</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-gray-700">
                          {c.effectiveSellerName || <span className="text-gray-400">—</span>}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {formatPriceTier(c.priceTier)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {formatPaymentCondition(c.paymentCondition)}
                        </td>
                        {hasCarteraCobro && (
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="font-semibold text-gray-900">
                              {formatCordobas(c.creditSummary?.balance ?? 0)}
                            </div>
                            {hasOverdue && (
                              <div className="inline-flex items-center gap-1 text-xs font-medium text-red-600 mt-0.5">
                                <WarningCircle size={12} weight="fill" />
                                <span>
                                  {c.creditSummary?.overdueCount} vencida
                                  {c.creditSummary?.overdueCount === 1 ? '' : 's'}
                                </span>
                              </div>
                            )}
                          </td>
                        )}
                        {!isPreventaReadOnly && (
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {c.isPendingReview && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenApprove(c)}
                                  className="h-8 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <CheckCircle size={14} weight="bold" />
                                  <span>Revisar y aprobar</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(c)}
                                className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <PencilSimple size={13} />
                                <span>Editar</span>
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
                <span>
                  Mostrando página {page} de {totalPages} ({total} clientes)
                </span>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CaretLeft size={14} />
                    <span>Anterior</span>
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Siguiente</span>
                    <CaretRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <PreventaCustomerModal
        isOpen={modalOpen}
        mode={modalMode}
        customer={selectedCustomer}
        routes={routes}
        sellers={sellers}
        hasCarteraCobro={hasCarteraCobro}
        onClose={() => setModalOpen(false)}
        onSaved={handleSaved}
      />
    </div>
  );
};
