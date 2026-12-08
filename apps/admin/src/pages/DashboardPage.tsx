import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Package, Motorcycle, CheckCircle, Users, ArrowRight, WarningCircle, WhatsappLogo } from '@phosphor-icons/react';
import { getOrders, getUsers, getMyBusiness } from 'api-client';
import { isToday } from 'date-fns';
import { StatCard } from '../components/StatCard';
import { formatRelativeCompact } from '../utils/formatDate';
import { OrderCardMobile } from '../components/OrderCardMobile';
import LiveMap from '../components/LiveMap';
import { useMapStore } from '../store/map.store';
import { useSocketStore } from '../store/socket.store';
import { useEffect, useState, useRef, useMemo } from 'react';
import { useAuthStore } from '../store/auth.store';
import { useMyProducts } from '../hooks/useMyProducts';

const CompactStatusBadge = ({ status }: { status: string }) => {
  switch (status) {
    case 'COTIZANDO':
      return (
        <div className="flex items-center gap-1.5 text-violet-700 dark:text-violet-300 font-medium text-xs">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-500 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-600"></span>
          </span>
          Cotizando
        </div>
      );
    case 'ACEPTADO':
    case 'EN_CAMINO_AL_NEGOCIO':
    case 'EN_EL_NEGOCIO':
    case 'EN_CAMINO':
    case 'CERCA_DEL_DESTINO':
      return (
        <div className="flex items-center gap-1.5 text-[#0284C7] font-medium text-xs">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#0284C7] opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#0284C7]"></span>
          </span>
          {status === 'EN_CAMINO_AL_NEGOCIO' || status === 'ACEPTADO' ? 'Hacia negocio' : 
           status === 'EN_EL_NEGOCIO' ? 'En el negocio' : 'En camino'}
        </div>
      );
    case 'ENTREGADO':
      return (
        <div className="flex items-center gap-1.5 text-[#16A34A] font-medium text-xs">
          <span className="w-2 h-2 rounded-full bg-[#16A34A]"></span>
          Entregado
        </div>
      );
    case 'CANCELADO':
      return (
        <div className="flex items-center gap-1.5 text-[#6B7280] font-medium text-xs">
          <span className="w-2 h-2 rounded-full bg-[#6B7280]"></span>
          Cancelado
        </div>
      );
    case 'INCIDENCIA':
      return (
        <div className="flex items-center gap-1.5 text-[#DC2626] font-medium text-xs">
          <span className="w-2 h-2 rounded-full bg-[#DC2626]"></span>
          Incidencia
        </div>
      );
    default:
      return (
        <div className="flex items-center gap-1.5 text-[#D97706] font-medium text-xs">
          <span className="w-2 h-2 rounded-full bg-[#F59E0B]"></span>
          Pendiente
        </div>
      );
  }
};

export const DashboardPage = () => {
  const navigate = useNavigate();
  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(null);

  const { data: orders = [], isLoading: ordersLoading } = useQuery({
    queryKey: ['orders'],
    queryFn: () => getOrders(),
    refetchInterval: 20000,
    refetchIntervalInBackground: false,
  });

  const { data: users = [], isLoading: usersLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => getUsers(),
    refetchInterval: 20000,
    refetchIntervalInBackground: false,
  });

  const { data: business } = useQuery({
    queryKey: ['business'],
    queryFn: () => getMyBusiness(),
  });

  const user = useAuthStore((s) => s.user);
  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const { data: productsData } = useMyProducts(!isSuperAdmin);

  const isDeliveryActive = isSuperAdmin || productsData?.products?.DELIVERY?.status === 'ACTIVE';
  const isPosActive = isSuperAdmin || productsData?.products?.POS?.status === 'ACTIVE';

  useEffect(() => {
    if (!isSuperAdmin && productsData && !isDeliveryActive && isPosActive) {
      navigate('/pos/dashboard', { replace: true });
    }
  }, [productsData, isDeliveryActive, isPosActive, isSuperAdmin, navigate]);

  const pendientes = orders.filter(o => o.status === 'PENDIENTE').length;
  const enCamino = orders.filter(o => ['ACEPTADO', 'EN_CAMINO_AL_NEGOCIO', 'EN_EL_NEGOCIO', 'EN_CAMINO', 'CERCA_DEL_DESTINO', 'VERIFICANDO_ENTREGA'].includes(o.status)).length;
  const entregadosHoy = orders.filter(o => o.deliveredAt && isToday(new Date(o.deliveredAt))).length;
  const repartidoresActivosCount = users.filter(u => u.isActive).length;
  const recientes = [...orders]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);

  const { socket } = useSocketStore();

  const joinedRooms = useRef<Set<string>>(new Set());

  const activeOrderIds = useMemo(() => {
    return orders
      .filter(o => ['ACEPTADO', 'EN_CAMINO_AL_NEGOCIO', 'EN_EL_NEGOCIO', 'EN_CAMINO', 'CERCA_DEL_DESTINO', 'VERIFICANDO_ENTREGA'].includes(o.status))
      .map(o => o.id)
      .sort()
      .join(',');
  }, [orders]);

  useEffect(() => {
    if (!socket) return;

    const syncOrders = () => {
      const newIds = activeOrderIds ? activeOrderIds.split(',') : [];
      const newIdSet = new Set(newIds);

      newIds.forEach(id => {
        if (!joinedRooms.current.has(id)) {
          socket.emit('join_order', { orderId: id });
          joinedRooms.current.add(id);
        }
      });

      joinedRooms.current.forEach(id => {
        if (!newIdSet.has(id)) {
          socket.emit('leave_order', { orderId: id });
          joinedRooms.current.delete(id);
        }
      });
    };

    if (socket.connected) {
      syncOrders();
    }

    const onConnect = () => {
      joinedRooms.current.forEach(id => {
        socket.emit('join_order', { orderId: id });
      });
    };

    socket.on('connect', onConnect);

    return () => {
      socket.off('connect', onConnect);
    };
  }, [socket, activeOrderIds]);

  const [riderFilter, setRiderFilter] = useState<'ALL' | 'TO_BUSINESS' | 'TO_CUSTOMER'>('ALL');

  const { repartidoresActivos } = useMapStore();
  
  const now = Date.now();
  const enrichedRepartidores = useMemo(() => {
    return repartidoresActivos
      .filter(rep => (now - rep.lastUpdated) < 60000)
      .map(rep => {
        const order = orders.find(o => o.id === rep.orderId);
        const orderStatus = order?.status || rep.status;
        const isToBusiness = ['ACEPTADO', 'EN_CAMINO_AL_NEGOCIO', 'EN_EL_NEGOCIO'].includes(orderStatus);
        return {
          ...rep,
          name: order?.deliveryUser?.name || rep.name,
          customerName: order?.customerName || rep.customerName,
          status: orderStatus,
          destinationType: (isToBusiness ? 'to_business' : 'to_customer') as 'to_business' | 'to_customer',
          vehicleType: (order?.deliveryUser as any)?.vehicleType || rep.vehicleType || 'MOTO',
        };
      });
  }, [repartidoresActivos, orders]);

  const toBusinessOrdersCount = useMemo(() => {
    return orders.filter(o => ['ACEPTADO', 'EN_CAMINO_AL_NEGOCIO', 'EN_EL_NEGOCIO'].includes(o.status)).length;
  }, [orders]);

  const toCustomerOrdersCount = useMemo(() => {
    return orders.filter(o => ['EN_CAMINO', 'CERCA_DEL_DESTINO', 'VERIFICANDO_ENTREGA'].includes(o.status)).length;
  }, [orders]);

  const activeOrdersForMap = useMemo(() => {
    return orders
      .filter(o => 
        ['ACEPTADO', 'EN_CAMINO_AL_NEGOCIO', 'EN_EL_NEGOCIO', 'EN_CAMINO', 'CERCA_DEL_DESTINO'].includes(o.status) && 
        o.destinationLat && o.destinationLng
      )
      .map(o => {
        const isToBusiness = ['ACEPTADO', 'EN_CAMINO_AL_NEGOCIO', 'EN_EL_NEGOCIO'].includes(o.status);
        return {
          id: o.id,
          status: o.status,
          customerName: o.customerName,
          destinationType: (isToBusiness ? 'to_business' : 'to_customer') as 'to_business' | 'to_customer',
          destinationLat: isToBusiness ? Number(business?.latitude ?? o.destinationLat) : Number(o.destinationLat),
          destinationLng: isToBusiness ? Number(business?.longitude ?? o.destinationLng) : Number(o.destinationLng),
        };
      });
  }, [orders, business]);

  const filteredRepartidores = useMemo(() => {
    if (riderFilter === 'TO_BUSINESS') {
      return enrichedRepartidores.filter(r => r.destinationType === 'to_business');
    }
    if (riderFilter === 'TO_CUSTOMER') {
      return enrichedRepartidores.filter(r => r.destinationType === 'to_customer');
    }
    return enrichedRepartidores;
  }, [enrichedRepartidores, riderFilter]);

  const filteredOrdersForMap = useMemo(() => {
    return activeOrdersForMap.filter(o => {
      if (riderFilter === 'TO_BUSINESS') return o.destinationType === 'to_business';
      if (riderFilter === 'TO_CUSTOMER') return o.destinationType === 'to_customer';
      return true;
    });
  }, [activeOrdersForMap, riderFilter]);

  return (
    <div className="space-y-6">
      {(business?.isActive === false || business?.membership?.status === 'EXPIRED') && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <WarningCircle size={22} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                Membresía Vencida o Pendiente de Activación
              </h4>
              <p className="text-xs text-amber-800 dark:text-amber-200 mt-0.5">
                Tu negocio no cuenta con una membresía activa en este momento. Las funciones de creación de pedidos y cambios de configuración están deshabilitadas hasta registrar tu pago.
              </p>
            </div>
          </div>
          <a
            href={`https://wa.me/50588068133?text=Hola,%20deseo%20renovar%20la%20membres%C3%ADa%20de%20mi%20negocio%20(${encodeURIComponent(business?.name || 'mi negocio')})%20en%20TrackDeli`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl transition-all shadow-xs shrink-0"
          >
            <WhatsappLogo size={15} weight="fill" />
            <span>Contactar Soporte</span>
          </a>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
        {ordersLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-nx-surface border border-nx-border rounded-xl h-24 animate-pulse" />
          ))
        ) : (
          <>
            <StatCard
              title="Pendientes"
              value={pendientes}
              subtitle="Esperando repartidor"
              icon={<Package size={16} />}
            />
            <StatCard
              title="En camino"
              value={enCamino}
              subtitle="En proceso de entrega"
              icon={<Motorcycle size={16} />}
            />
            <StatCard
              title="Entregados hoy"
              value={entregadosHoy}
              subtitle="Completados este día"
              icon={<CheckCircle size={16} />}
            />
            <StatCard
              title="Repartidores"
              value={usersLoading ? '—' : repartidoresActivosCount}
              subtitle="Activos ahora"
              icon={<Users size={16} />}
            />
          </>
        )}
      </div>

      <div className="bg-nx-surface border border-nx-border rounded-xl overflow-hidden shadow-2xs">
        <div className="px-4 lg:px-5 py-3.5 lg:py-4 border-b border-nx-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-nx-ink">Repartidores y Rutas en Vivo</h3>
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
            </div>
            <p className="text-xs text-nx-ink-3 mt-0.5">
              {enrichedRepartidores.length} repartidor{enrichedRepartidores.length === 1 ? '' : 'es'} transmitiendo GPS · {enCamino} pedido{enCamino === 1 ? '' : 's'} en curso
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-nx-surface-2/90 p-1 rounded-xl border border-nx-border text-xs self-start sm:self-auto">
            <button
              onClick={() => setRiderFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                riderFilter === 'ALL'
                  ? 'bg-nx-surface text-nx-ink shadow-2xs font-semibold'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Todos ({enCamino})
            </button>
            <button
              onClick={() => setRiderFilter('TO_BUSINESS')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                riderFilter === 'TO_BUSINESS'
                  ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border border-sky-200/60 dark:border-sky-800/60 shadow-2xs font-semibold'
                  : 'text-nx-ink-2 hover:text-sky-600'
              }`}
              title="Riders y pedidos en camino al negocio a recoger"
            >
              <span className="w-2 h-2 rounded-full bg-sky-500"></span>
              Hacia negocio ({toBusinessOrdersCount})
            </button>
            <button
              onClick={() => setRiderFilter('TO_CUSTOMER')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all flex items-center gap-1.5 ${
                riderFilter === 'TO_CUSTOMER'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60 shadow-2xs font-semibold'
                  : 'text-nx-ink-2 hover:text-emerald-600'
              }`}
              title="Riders y pedidos en camino al cliente a entregar"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              Hacia cliente ({toCustomerOrdersCount})
            </button>
          </div>
        </div>

        <LiveMap 
          repartidores={filteredRepartidores} 
          activeOrders={filteredOrdersForMap}
          businessLocation={business?.latitude && business?.longitude ? { lat: business.latitude, lng: business.longitude } : undefined}
          businessName={business?.name}
          focusedOrderId={focusedOrderId}
          onMarkerClick={setFocusedOrderId}
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-3 lg:mb-4">
          <div>
            <h2 className="text-sm font-medium text-nx-ink uppercase tracking-wider">Pedidos Recientes</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">{enCamino} en camino · {entregadosHoy} entregados hoy</p>
          </div>
          <button
            onClick={() => navigate('/orders')}
            className="text-xs font-medium text-[#6B7280] hover:text-[#0F0F0F] transition-colors"
          >
            Ver todos →
          </button>
        </div>
        
        <div className="hidden md:block space-y-3">
          {ordersLoading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="bg-nx-surface p-3 rounded-lg border border-nx-border animate-pulse h-20" />
            ))
          ) : recientes.length === 0 ? (
            <div className="bg-nx-surface rounded-lg border border-nx-border px-5 py-10 text-center text-sm text-[#9CA3AF]">
              No hay pedidos aún.
            </div>
          ) : (
            recientes.map(order => (
              <div
                key={order.id}
                onClick={() => setFocusedOrderId(order.id)}
                className={`bg-nx-surface rounded-lg border p-3 cursor-pointer transition-all ${
                  focusedOrderId === order.id 
                    ? 'border-nx-accent ring-1 ring-brand-500/20 shadow-sm' 
                    : 'border-nx-border hover:border-nx-border-strong'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <CompactStatusBadge status={order.status} />
                  <span className="text-xs text-nx-ink-2 font-normal">{formatRelativeCompact(order.createdAt)}</span>
                </div>
                
                <div className="flex items-end justify-between gap-2">
                  <div className="flex-1 min-w-0 pr-2">
                    <p className="text-[13px] font-medium text-nx-ink leading-snug break-words">{order.customerName}</p>
                    <p className="text-xs text-[#6B7280] leading-snug break-words mt-0.5">
                      {order.destinationAddress}
                      {order.distanceKm && order.distanceKm > 0 ? ` · ${order.distanceKm} km` : ''}
                    </p>
                  </div>
                  
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-semibold text-nx-ink font-mono whitespace-nowrap tabular-nums">
                        {order.deliveryPaymentStatus === 'GRATIS'
                          ? 'Gratis'
                          : `C$ ${Number(order.deliveryFee).toFixed(2)}`}
                      </div>
                      <div className="text-xs text-[#6B7280]">
                        {order.deliveryUser?.name ?? <span className="text-nx-ink-2">Sin asignar</span>}
                      </div>
                    </div>
                    <button 
                      onClick={(e) => { e.stopPropagation(); navigate(`/orders/${order.id}`); }}
                      className="flex items-center gap-1.5 text-xs font-medium text-nx-ink hover:bg-nx-surface-2 px-2.5 min-h-[44px] rounded transition-colors border border-transparent hover:border-nx-border-strong"
                    >
                      Ver <ArrowRight size={12} weight="bold" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="md:hidden space-y-2.5">
          {ordersLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-nx-surface p-3.5 rounded-xl border border-nx-border animate-pulse h-24" />
            ))
          ) : recientes.length === 0 ? (
            <div className="bg-nx-surface rounded-xl border border-nx-border px-5 py-8 text-center text-sm text-[#9CA3AF]">
              No hay pedidos aún.
            </div>
          ) : (
            recientes.map(order => (
              <OrderCardMobile
                key={order.id}
                order={order}
                onClick={() => navigate(`/orders/${order.id}`)}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
