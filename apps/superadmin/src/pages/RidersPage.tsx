import { useState } from 'react';
import {
  MagnifyingGlass,
  Motorcycle,
  Star,
  Bicycle,
  Car,
  PersonSimpleWalk,
} from '@phosphor-icons/react';
import { TopBar } from '../components/layout/TopBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { MapboxRidersMap } from '../components/ui/MapboxRidersMap';
import { RiderCardMobile } from '../components/ui/RiderCardMobile';
import {
  useRiders,
  useActiveRiders,
  useToggleRider,
  RiderItem,
} from '../hooks/useRiders';

export const RidersPage = () => {
  const { data: riders = [], isLoading: loadingRiders } = useRiders();
  const { data: activeRiders = [] } = useActiveRiders();
  const toggleMutation = useToggleRider();

  const [tab, setTab] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState<string>('ALL');

  const filteredRiders = riders.filter((r) => {
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch =
      r.name.toLowerCase().includes(searchLower) ||
      r.email.toLowerCase().includes(searchLower) ||
      (r.phone && r.phone.includes(searchLower)) ||
      (r.vehiclePlate && r.vehiclePlate.toLowerCase().includes(searchLower));

    if (!matchesSearch) return false;

    if (vehicleFilter !== 'ALL' && r.vehicleType !== vehicleFilter) {
      return false;
    }

    if (tab === 'ACTIVE') return r.isActive && r.isAvailable;
    if (tab === 'INACTIVE') return !r.isActive;
    return true;
  });

  const handleToggle = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    toggleMutation.mutate(id);
  };

  const getVehicleDisplay = (vehicleType: string | null, plate: string | null, color: string | null) => {
    let icon = <Motorcycle size={16} />;
    let label = 'Moto';

    if (vehicleType === 'BICICLETA') {
      icon = <Bicycle size={16} />;
      label = 'Bicicleta';
    } else if (vehicleType === 'CARRO') {
      icon = <Car size={16} />;
      label = 'Carro';
    } else if (vehicleType === 'A_PIE') {
      icon = <PersonSimpleWalk size={16} />;
      label = 'A pie';
    }

    return (
      <div className="flex items-center gap-2">
        <span className="text-nx-ink-2">{icon}</span>
        <div>
          <p className="text-xs font-medium text-nx-ink">{label}</p>
          <p className="text-xs text-nx-ink-3">
            {plate ? plate : 'Sin placa'} {color ? `· ${color}` : ''}
          </p>
        </div>
      </div>
    );
  };

  const columns: Column<RiderItem>[] = [
    {
      header: 'Repartidor',
      accessor: (row) => (
        <div className="flex items-center gap-3">
          {row.profilePhotoUrl ? (
            <img
              src={row.profilePhotoUrl}
              alt={row.name}
              className="w-8 h-8 rounded-full object-cover border border-nx-border"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-nx-surface-2 flex items-center justify-center font-medium text-xs text-nx-ink-2">
              {row.name.charAt(0)}
            </div>
          )}
          <div>
            <p className="font-medium text-nx-ink leading-tight">{row.name}</p>
            <p className="text-xs text-nx-ink-3">{row.email} {row.phone ? `· ${row.phone}` : ''}</p>
          </div>
        </div>
      ),
    },
    {
      header: 'Vehículo',
      accessor: (row) => getVehicleDisplay(row.vehicleType, row.vehiclePlate, row.vehicleColor),
    },
    {
      header: 'Entregas',
      accessor: (row) => (
        <div>
          <p className="font-medium text-nx-ink">{row.totalDeliveries} total</p>
          <p className="text-xs text-nx-ink-3">+{row.deliveriesToday} hoy</p>
        </div>
      ),
    },
    {
      header: 'Calificación',
      accessor: (row) =>
        row.averageRating ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded-lg border border-amber-200/50 dark:border-amber-800/60">
            <Star size={13} weight="fill" />
            {row.averageRating}
          </span>
        ) : (
          <span className="text-xs text-nx-ink-3">—</span>
        ),
    },
    {
      header: 'Disponibilidad',
      accessor: (row) => (
        <Badge
          variant={row.isAvailable && row.isActive ? 'success' : 'neutral'}
          dot
          size="sm"
        >
          {row.isActive
            ? row.isAvailable
              ? 'Disponible'
              : 'No disponible'
            : 'Desactivado'}
        </Badge>
      ),
    },
    {
      header: 'Cuenta',
      className: 'text-right',
      accessor: (row) => (
        <button
          onClick={(e) => handleToggle(e, row.id)}
          disabled={toggleMutation.isPending}
          className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
            row.isActive
              ? 'text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border'
              : 'text-nx-accent-ink bg-nx-accent-soft hover:bg-nx-accent-soft border border-nx-accent-border'
          }`}
        >
          {row.isActive ? 'Desactivar' : 'Activar'}
        </button>
      ),
    },
  ];

  return (
    <div>
      <TopBar
        title="Gestión de Repartidores"
        subtitle={`Total de ${riders.length} repartidores independientes registrados`}
      />

      <div className="p-4 sm:p-6 lg:p-8 space-y-4 lg:space-y-6 max-w-7xl mx-auto">
        <div className="bg-nx-surface rounded-xl border border-nx-border p-4 sm:p-6 shadow-xs space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-semibold text-nx-ink flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-nx-accent animate-pulse shrink-0" />
                Mapa de Repartidores en Vivo
              </h3>
              <p className="text-xs text-nx-ink-3">
                {activeRiders.length} repartidores transmitiendo ubicación
              </p>
            </div>
            <Badge variant="success" size="sm">
              {activeRiders.length} conectados
            </Badge>
          </div>

          <MapboxRidersMap riders={activeRiders} height="h-[250px] sm:h-[350px] md:h-[400px]" />
        </div>

        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
            <div className="relative w-full sm:w-72">
              <MagnifyingGlass
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3"
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nombre, placa..."
                className="w-full h-10 pl-9 pr-3.5 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink transition-colors"
              />
            </div>

            <select
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              className="h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink-2 focus:outline-none focus:border-nx-ink"
            >
              <option value="ALL">Todos los vehículos</option>
              <option value="MOTO">Motos</option>
              <option value="BICICLETA">Bicicletas</option>
              <option value="CARRO">Carros</option>
              <option value="A_PIE">A pie</option>
            </select>
          </div>

          <div className="flex items-center gap-1 bg-nx-surface p-1 rounded-xl border border-nx-border shadow-2xs self-stretch lg:self-auto overflow-x-auto max-w-full">
            <button
              onClick={() => setTab('ALL')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-medium transition-colors text-center shrink-0 ${
                tab === 'ALL' ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink' : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Todos ({riders.length})
            </button>
            <button
              onClick={() => setTab('ACTIVE')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-medium transition-colors text-center shrink-0 ${
                tab === 'ACTIVE'
                  ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Disponibles ({riders.filter((r) => r.isActive && r.isAvailable).length})
            </button>
            <button
              onClick={() => setTab('INACTIVE')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-medium transition-colors text-center shrink-0 ${
                tab === 'INACTIVE'
                  ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                  : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Inactivos ({riders.filter((r) => !r.isActive).length})
            </button>
          </div>
        </div>

        <div className="hidden md:block">
          <DataTable
            columns={columns}
            data={filteredRiders}
            keyExtractor={(row) => row.id}
            pageSize={10}
            isLoading={loadingRiders}
            emptyMessage="No se encontraron repartidores con los filtros seleccionados"
          />
        </div>

        <div className="md:hidden space-y-2.5">
          {loadingRiders ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-nx-surface p-4 rounded-xl border border-nx-border animate-pulse h-28" />
            ))
          ) : filteredRiders.length === 0 ? (
            <div className="bg-nx-surface rounded-xl border border-nx-border p-8 text-center text-xs text-nx-ink-3">
              No se encontraron repartidores con los filtros seleccionados
            </div>
          ) : (
            filteredRiders.map((rider) => (
              <RiderCardMobile
                key={rider.id}
                rider={rider}
                onToggle={handleToggle}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
