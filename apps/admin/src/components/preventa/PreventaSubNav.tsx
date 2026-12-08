import React, { createContext, useContext } from 'react';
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

export const PreventaLayoutContext = createContext(false);

interface PreventaSubNavProps {
  subtitle: string;
  isReadOnly?: boolean;
  /** Uso interno de PreventaAdminLayout para renderizar la barra persistente una sola vez */
  forceRender?: boolean;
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
  forceRender = false,
}) => {
  const location = useLocation();
  const isInsidePersistentLayout = useContext(PreventaLayoutContext);

  if (isInsidePersistentLayout && !forceRender) {
    return null;
  }

  return (
    <div className="space-y-3.5">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-nx-ink leading-tight">
          Preventa
        </h1>
        <p className="text-[13px] text-nx-ink-2 mt-0.5">{subtitle}</p>
      </div>

      {/* Pestañas en una sola fila limpia con scroll horizontal suave en pantallas angostas */}
      <div className="overflow-x-auto pb-0.5 -mx-1 px-1">
        <nav
          aria-label="Secciones de preventa"
          className="inline-flex items-center gap-1 bg-nx-surface-2 p-1 rounded-xl border border-nx-border min-w-max"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname.startsWith(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-nx-surface text-nx-ink shadow-2xs border border-nx-border'
                    : 'text-nx-ink-2 hover:text-nx-ink'
                }`}
              >
                <Icon size={15} weight={active ? 'bold' : 'regular'} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {isReadOnly && (
        <div
          role="status"
          className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 flex items-start gap-2.5 text-xs"
        >
          <WarningCircle size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
          <p className="font-medium leading-relaxed">
            El módulo de preventa está vencido. Podés ver tu información, pero no hacer cambios.
          </p>
        </div>
      )}
    </div>
  );
};
