import { useQuery } from '@tanstack/react-query';
import { getOrders } from 'api-client';
import { Motorcycle, Bicycle, Car, PersonSimpleWalk, Star } from '@phosphor-icons/react';
import { formatRelativeCompact } from '../utils/formatDate';

const initials = (name: string) =>
  name.split(' ').slice(0, 2).map(p => p[0]).join('').toUpperCase();

export const StaffPage = () => {
  const { data: orders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['orders'],
    queryFn: () => getOrders(),
  });

  const ridersMap = new Map();
  
  orders.forEach(order => {
    if (order.deliveryUser) {
      const rider = order.deliveryUser as any;
      if (!ridersMap.has(rider.id)) {
        ridersMap.set(rider.id, {
          ...rider,
          totalDeliveries: order.status === 'ENTREGADO' ? 1 : 0,
          lastActive: order.updatedAt || order.createdAt,
        });
      } else {
        const existing = ridersMap.get(rider.id);
        if (order.status === 'ENTREGADO') {
            existing.totalDeliveries += 1;
        }
        if (new Date(order.updatedAt || order.createdAt) > new Date(existing.lastActive)) {
          existing.lastActive = order.updatedAt || order.createdAt;
        }
      }
    }
  });

  const users = Array.from(ridersMap.values()).sort((a, b) => new Date(b.lastActive).getTime() - new Date(a.lastActive).getTime());

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-semibold text-nx-ink">Repartidores</h1>
        <p className="text-sm text-nx-ink-2 mt-1">Repartidores que han trabajado con tu negocio</p>
      </div>

      {isError && (
        <div className="bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-800/60 rounded-xl p-4 text-sm text-red-700 dark:text-red-300 flex items-center justify-between">
          No se pudo cargar la información.
          <button onClick={() => refetch()} className="underline">Reintentar</button>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-40 bg-nx-surface-2 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center bg-nx-surface border border-nx-border rounded-xl shadow-sm">
          <p className="text-sm font-medium text-nx-ink">Aún no hay repartidores</p>
          <p className="mt-1 text-sm text-nx-ink-3">Cuando un repartidor acepte tu pedido, aparecerá aquí.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {users.map(user => (
            <div key={user.id} className="bg-nx-surface border border-nx-border rounded-xl shadow-sm p-5">
              <div className="flex items-start gap-4">
                {user.profilePhotoUrl ? (
                  <img src={user.profilePhotoUrl} className="w-12 h-12 rounded-full object-cover shrink-0 border border-nx-border" alt="Foto perfil" />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 font-medium text-sm shrink-0">
                    {initials(user.name)}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-nx-ink truncate">{user.name}</p>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`w-1.5 h-1.5 rounded-full ${user.isAvailable ? 'bg-green-500' : 'bg-nx-border-strong'}`} />
                      <span className={`text-xs ${user.isAvailable ? 'text-green-700 dark:text-emerald-300' : 'text-nx-ink-3'}`}>
                        {user.isAvailable ? 'Disponible' : 'Ocupado'}
                      </span>
                    </div>
                  </div>
                  
                  {user.vehicleType ? (
                    <p className="text-xs text-nx-ink-2 mt-1 flex items-center gap-1.5">
                      <span className="text-nx-ink-2">
                        {user.vehicleType === 'MOTO' ? (
                          <Motorcycle size={14} />
                        ) : user.vehicleType === 'BICICLETA' ? (
                          <Bicycle size={14} />
                        ) : user.vehicleType === 'CARRO' ? (
                          <Car size={14} />
                        ) : (
                          <PersonSimpleWalk size={14} />
                        )}
                      </span>
                      <span className="truncate">
                        {user.vehicleType.charAt(0).toUpperCase() + user.vehicleType.slice(1).toLowerCase()}
                        {user.vehicleColor ? ' · ' + user.vehicleColor : ''}
                        {user.vehiclePlate ? ' · ' + user.vehiclePlate : ''}
                      </span>
                    </p>
                  ) : (
                    <p className="text-xs text-nx-ink-2 mt-1">Repartidor independiente</p>
                  )}
                  
                  <div className="flex items-center gap-2 mt-2 text-xs text-nx-ink-2">
                    <span>{user.totalDeliveries} entregas</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                      <Star size={13} weight="fill" />
                      <span>4.9</span>
                    </span> 
                  </div>
                  
                  <p className="text-xs text-nx-ink-3 mt-2">
                    Último pedido: {formatRelativeCompact(user.lastActive)}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

