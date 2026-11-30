import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Users,
  MapPinLine,
  Package,
  Truck,
  ChartBar,
  UserCircleGear,
  Gear,
  WarningCircle,
} from '@phosphor-icons/react';

interface PreventaSubNavProps {
  subtitle: string;
  isReadOnly?: boolean;
}

const NAV_ITEMS = [
  { to: '/preventa/clientes', label: 'Clientes', icon: Users },
  { to: '/preventa/rutas', label: 'Rutas', icon: MapPinLine },
  { to: '/preventa/bodega', label: 'Bodega', icon: Package },
  { to: '/preventa/entregas', label: 'Entregas', icon: Truck },
  { to: '/preventa/reportes', label: 'Reportes', icon: ChartBar },
  { to: '/preventa/vendedores', label: 'Vendedores', icon: UserCircleGear },
  { to: '/preventa/configuracion', label: 'Configuración', icon: Gear },
];

export const PreventaSubNav: React.FC<PreventaSubNavProps> = ({
  subtitle,
  isReadOnly = false,
}) => {
  const location = useLocation();

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-gray-900 leading-tight">
            Preventa
          </h1>
          <p className="text-[13px] text-gray-500 mt-0.5">{subtitle}</p>
        </div>

        <nav
          aria-label="Secciones de preventa"
          className="inline-flex flex-wrap items-center gap-1 bg-gray-100 p-1 rounded-xl border border-gray-200/80 self-start lg:self-auto"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname.startsWith(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-white text-gray-900 shadow-2xs border border-gray-200/80'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {isReadOnly && (
        <div
          role="status"
          className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5 text-xs"
        >
          <WarningCircle size={18} weight="fill" className="text-amber-600 shrink-0 mt-0.5" />
          <p className="font-medium leading-relaxed">
            El módulo de preventa está vencido. Podés ver tu información, pero no hacer cambios.
          </p>
        </div>
      )}
    </div>
  );
};
