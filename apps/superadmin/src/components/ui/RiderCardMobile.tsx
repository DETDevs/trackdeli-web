import React from 'react';
import { RiderItem } from '../../hooks/useRiders';
import { Badge } from './Badge';
import {
  Motorcycle,
  Bicycle,
  Car,
  PersonSimpleWalk,
  Star,
  Phone,
} from '@phosphor-icons/react';

interface RiderCardMobileProps {
  rider: RiderItem;
  onToggle: (e: React.MouseEvent, id: string) => void;
}

export const RiderCardMobile: React.FC<RiderCardMobileProps> = ({ rider, onToggle }) => {
  const getVehicleIcon = (type: string | null) => {
    if (type === 'BICICLETA') return <Bicycle size={15} />;
    if (type === 'CARRO') return <Car size={15} />;
    if (type === 'A_PIE') return <PersonSimpleWalk size={15} />;
    return <Motorcycle size={15} />;
  };

  return (
    <div className="bg-nx-surface border border-nx-border rounded-xl p-4 transition-all shadow-2xs space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {rider.profilePhotoUrl ? (
            <img
              src={rider.profilePhotoUrl}
              alt={rider.name}
              className="w-10 h-10 rounded-full object-cover border border-nx-border shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-nx-surface-2 flex items-center justify-center font-bold text-xs text-nx-ink-2 shrink-0">
              {rider.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h4 className="font-semibold text-sm text-nx-ink truncate">{rider.name}</h4>
            <div className="flex items-center gap-2 text-xs text-nx-ink-2 mt-0.5">
              {rider.phone ? (
                <span className="flex items-center gap-1">
                  <Phone size={11} className="text-nx-ink-3" />
                  <span>{rider.phone}</span>
                </span>
              ) : (
                <span className="truncate">{rider.email}</span>
              )}
            </div>
          </div>
        </div>

        <button
          onClick={(e) => onToggle(e, rider.id)}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            rider.isActive ? 'bg-nx-accent' : 'bg-nx-border-strong'
          }`}
          title={rider.isActive ? 'Desactivar repartidor' : 'Activar repartidor'}
        >
          <span
            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
              rider.isActive ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="flex items-center justify-between flex-wrap gap-2 text-xs text-nx-ink-2 pt-1">
        <div className="flex items-center gap-1.5 bg-nx-surface-2 px-2.5 py-1 rounded-lg border border-nx-border">
          <span className="text-nx-ink-2">{getVehicleIcon(rider.vehicleType)}</span>
          <span className="font-medium text-nx-ink">
            {rider.vehiclePlate || (rider.vehicleType ? rider.vehicleType.toLowerCase() : 'Moto')}
          </span>
          {rider.vehicleColor && (
            <span className="text-nx-ink-3">· {rider.vehicleColor}</span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {rider.averageRating ? (
            <span className="inline-flex items-center gap-1 font-semibold text-nx-ink">
              <Star size={13} weight="fill" className="text-amber-500" />
              {Number(rider.averageRating).toFixed(1)}
            </span>
          ) : (
            <span className="text-nx-ink-3 text-xs">Sin rating</span>
          )}

          <span className="text-nx-ink-3">|</span>

          <span className="font-medium text-nx-ink-2">
            {rider.totalDeliveries} entregas
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between pt-2.5 border-t border-nx-border text-xs">
        <div className="text-nx-ink-3 text-xs">
          Hoy: <strong className="text-nx-ink font-semibold">{rider.deliveriesToday}</strong>
        </div>

        <Badge
          variant={
            !rider.isActive
              ? 'danger'
              : rider.isAvailable
              ? 'success'
              : 'neutral'
          }
          dot
          size="sm"
        >
          {!rider.isActive
            ? 'Inactivo'
            : rider.isAvailable
            ? 'Disponible'
            : 'Desconectado'}
        </Badge>
      </div>
    </div>
  );
};
