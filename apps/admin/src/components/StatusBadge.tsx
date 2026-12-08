import type { OrderStatus } from 'api-client';

const statusConfig: Record<OrderStatus | string, { label: string; className: string; dot: string; pulse: boolean }> = {
  PENDIENTE:            { label: 'Pendiente',           className: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300',     dot: 'bg-amber-400',   pulse: true  },
  OFERTADO:             { label: 'Ofertado',            className: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60', dot: 'bg-amber-500', pulse: true },
  COTIZANDO:            { label: 'Cotizando',           className: 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300', dot: 'bg-violet-500',  pulse: true  },
  ACEPTADO:             { label: 'Aceptado',            className: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300',         dot: 'bg-blue-400',    pulse: true  },
  EN_CAMINO_AL_NEGOCIO: { label: 'Hacia el negocio',    className: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300',         dot: 'bg-blue-400',    pulse: true  },
  EN_EL_NEGOCIO:        { label: 'En el negocio',       className: 'bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300', dot: 'bg-purple-400',  pulse: true  },
  EN_CAMINO:            { label: 'En camino',           className: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300', dot: 'bg-indigo-400',  pulse: true  },
  CERCA_DEL_DESTINO:    { label: 'Cerca',               className: 'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300', dot: 'bg-orange-400',  pulse: true  },
  VERIFICANDO_ENTREGA:  { label: 'Verificando',         className: 'bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300', dot: 'bg-orange-400',  pulse: false },
  ENTREGADO:            { label: 'Entregado',           className: 'bg-nx-accent-soft text-nx-accent-ink',                                     dot: 'bg-nx-accent',   pulse: false },
  CANCELADO:            { label: 'Cancelado',           className: 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300',             dot: 'bg-red-400',     pulse: false },
  INCIDENCIA:           { label: 'Incidencia',          className: 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300',             dot: 'bg-red-400',     pulse: false },
  CERRADO:              { label: 'Cerrado',             className: 'bg-nx-surface-2 text-nx-ink-2',                                           dot: 'bg-nx-ink-3',    pulse: false },
};

interface StatusBadgeProps {
  status: OrderStatus | string;
}

export const StatusBadge = ({ status }: StatusBadgeProps) => {
  const config = statusConfig[status as OrderStatus] ?? {
    label: status,
    className: 'bg-nx-surface-2 text-nx-ink-2',
    dot: 'bg-nx-ink-3',
    pulse: false,
  };

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${config.className}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot} ${config.pulse ? 'animate-pulse' : ''}`} />
      {config.label}
    </span>
  );
};
