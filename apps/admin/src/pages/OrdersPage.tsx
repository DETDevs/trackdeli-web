import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getOrders, type OrderStatus } from 'api-client';
import { Package, Plus, MagnifyingGlass, CaretLeft, CaretRight, WhatsappLogo } from '@phosphor-icons/react';
import { StatusBadge } from '../components/StatusBadge';
import { OrderCardMobile } from '../components/OrderCardMobile';
import { formatRelative } from '../utils/formatDate';
import { useWhatsAppTracking, TRACKABLE_STATUSES } from '../hooks/useWhatsAppTracking';

const ALL_STATUSES: OrderStatus[] = [
  'PENDIENTE', 'COTIZANDO', 'ACEPTADO', 'EN_CAMINO_AL_NEGOCIO', 'EN_EL_NEGOCIO', 'TOMADO', 'EN_CAMINO', 'CERCA_DEL_DESTINO',
  'VERIFICANDO_ENTREGA', 'ENTREGADO', 'CANCELADO', 'INCIDENCIA', 'CERRADO',
];

export const OrdersPage = () => {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const { sendTrackingLink } = useWhatsAppTracking();

  const { data: orders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['orders'],
    queryFn: () => getOrders(),
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });

  const filtered = useMemo(() => {
    return orders
      .filter(o => {
        const matchesSearch = o.customerName.toLowerCase().includes(search.toLowerCase());
        const matchesStatus = !statusFilter || o.status === statusFilter;
        return matchesSearch && matchesStatus;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [orders, search, statusFilter]);

  const totalPages = Math.ceil(filtered.length / itemsPerPage);
  const paginatedOrders = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 max-w-full sm:max-w-md">
          <div className="relative flex-1">
            <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3" />
            <input
              type="text"
              placeholder="Buscar cliente..."
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 bg-nx-surface border border-nx-border-strong rounded-lg text-sm focus:border-nx-ink outline-none transition-colors"
            />
          </div>
          <select
            value={statusFilter}
            onChange={e => {
              setStatusFilter(e.target.value as OrderStatus | '');
              setCurrentPage(1);
            }}
            className="bg-nx-surface border border-nx-border-strong rounded-lg px-3 py-2 text-sm focus:border-nx-ink outline-none text-nx-ink-2 transition-colors"
          >
            <option value="">Todos los estados</option>
            {ALL_STATUSES.map(s => (
              <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
            ))}
          </select>
        </div>

        <button
          onClick={() => navigate('/orders/new')}
          className="bg-nx-btn-primary-bg text-nx-btn-primary-ink hover:opacity-90 rounded-lg px-4 py-2.5 text-sm font-medium flex items-center justify-center gap-2 transition-colors shadow-xs shrink-0 cursor-pointer"
        >
          <Plus size={16} />
          Nuevo pedido
        </button>
      </div>

      {isError && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-800/60 rounded-xl p-4 text-sm text-red-700 dark:text-red-300 flex items-center justify-between">
          No se pudo cargar la información.
          <button onClick={() => refetch()} className="underline text-red-700 dark:text-red-300 font-medium">Reintentar</button>
        </div>
      )}

      <div className="hidden md:block bg-nx-surface border border-nx-border rounded-xl shadow-sm overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-nx-border bg-nx-surface-2/50">
              <th className="px-5 py-3 text-xs font-medium text-nx-ink-3 uppercase tracking-wider">Cliente</th>
              <th className="px-5 py-3 text-xs font-medium text-nx-ink-3 uppercase tracking-wider">Dirección</th>
              <th className="px-5 py-3 text-xs font-medium text-nx-ink-3 uppercase tracking-wider">Tarifa / Distancia</th>
              <th className="px-5 py-3 text-xs font-medium text-nx-ink-3 uppercase tracking-wider">Repartidor</th>
              <th className="px-5 py-3 text-xs font-medium text-nx-ink-3 uppercase tracking-wider">Estado</th>
              <th className="px-5 py-3 text-xs font-medium text-nx-ink-3 uppercase tracking-wider">Fecha</th>
              <th className="px-5 py-3 text-xs font-medium text-nx-ink-3 uppercase tracking-wider text-right">WhatsApp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}>
                  {Array.from({ length: 7 }).map((_, j) => (
                    <td key={j} className="px-5 py-3">
                      <div className="h-4 bg-nx-surface-2 rounded animate-pulse" style={{ width: `${60 + j * 5}%` }} />
                    </td>
                  ))}
                </tr>
              ))
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Package size={32} className="text-nx-ink-3" weight="regular" />
                    <p className="mt-3 text-sm font-medium text-nx-ink">No hay pedidos aún</p>
                    <p className="mt-1 text-sm text-nx-ink-3">Crea el primer pedido para tu negocio</p>
                    <button
                      onClick={() => navigate('/orders/new')}
                      className="mt-4 bg-nx-btn-primary-bg text-nx-btn-primary-ink hover:opacity-90 rounded-lg px-4 py-2 text-sm font-medium transition-colors"
                    >
                      + Crear pedido
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedOrders.map(order => (
                <tr
                  key={order.id}
                  onClick={() => navigate(`/orders/${order.id}`)}
                  className="hover:bg-nx-surface-2 cursor-pointer transition-colors"
                >
                  <td className="px-5 py-3">
                    <div className="text-sm font-medium text-nx-ink">{order.customerName}</div>
                    <div className="text-xs text-nx-ink-3">{order.customerPhone}</div>
                  </td>
                  <td className="px-5 py-3 text-sm text-nx-ink-2 max-w-xs break-words">
                    {order.destinationAddress}
                  </td>
                  <td className="px-5 py-3 text-sm">
                    <div className="font-semibold text-nx-ink font-mono whitespace-nowrap tabular-nums">
                      {order.deliveryPaymentStatus === 'GRATIS'
                        ? 'Gratis'
                        : `C$ ${Number(order.deliveryFee).toFixed(2)}`}
                    </div>
                    {order.distanceKm && order.distanceKm > 0 ? (
                      <div className="text-xs text-nx-ink-2">
                        {order.distanceKm} km
                      </div>
                    ) : null}
                  </td>
                  <td className="px-5 py-3 text-sm">
                    {order.deliveryUser?.name ? (
                      <span className="text-nx-ink-2">{order.deliveryUser.name}</span>
                    ) : (
                      <span className="text-nx-ink-3">Sin asignar</span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={order.status} />
                  </td>
                  <td className="px-5 py-3 text-xs text-nx-ink-3 whitespace-nowrap">
                    {formatRelative(order.createdAt)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {order.trackingToken && TRACKABLE_STATUSES.includes(order.status) ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          sendTrackingLink(order);
                        }}
                        className="p-1.5 text-[#25D366] hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center"
                        title="Enviar tracking al cliente"
                      >
                        <WhatsappLogo size={18} weight="fill" />
                      </button>
                    ) : (
                      <span className="inline-block w-6" />
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-nx-border flex items-center justify-between bg-nx-surface">
            <div className="text-sm text-nx-ink-2">
              Mostrando {((currentPage - 1) * itemsPerPage) + 1} a {Math.min(currentPage * itemsPerPage, filtered.length)} de {filtered.length} pedidos
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded border border-nx-border-strong text-nx-ink-2 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-nx-surface-2 transition-colors"
              >
                <CaretLeft size={16} />
              </button>
              <span className="text-sm font-medium text-nx-ink-2 px-2">
                Página {currentPage} de {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded border border-nx-border-strong text-nx-ink-2 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-nx-surface-2 transition-colors"
              >
                <CaretRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="md:hidden space-y-2.5">
        {isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="bg-nx-surface p-4 rounded-xl border border-nx-border animate-pulse h-28" />
          ))
        ) : filtered.length === 0 ? (
          <div className="bg-nx-surface rounded-xl border border-nx-border p-8 text-center">
            <Package size={32} className="text-nx-ink-3 mx-auto" weight="regular" />
            <p className="mt-3 text-sm font-medium text-nx-ink">No se encontraron pedidos</p>
            <p className="mt-1 text-xs text-nx-ink-3">Intenta con otros filtros o crea un nuevo pedido</p>
          </div>
        ) : (
          <>
            {paginatedOrders.map(order => (
              <OrderCardMobile key={order.id} order={order} />
            ))}

            {totalPages > 1 && (
              <div className="pt-2 flex items-center justify-between text-xs text-nx-ink-2">
                <span>Página {currentPage} de {totalPages}</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-3 py-1.5 rounded-lg border border-nx-border-strong bg-nx-surface disabled:opacity-40"
                  >
                    Anterior
                  </button>
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-3 py-1.5 rounded-lg border border-nx-border-strong bg-nx-surface disabled:opacity-40"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
