export const StatusBadge = ({ status }: { status: string }) => {
  const statusConfig: Record<string, { bg: string, text: string, dot: string }> = {
    PENDIENTE:            { bg: 'bg-amber-50 dark:bg-amber-950/50',   text: 'text-amber-700 dark:text-amber-300',   dot: 'bg-amber-400'  },
    TOMADO:               { bg: 'bg-blue-50 dark:bg-blue-950/50',     text: 'text-blue-700 dark:text-blue-300',     dot: 'bg-blue-400'   },
    EN_CAMINO:            { bg: 'bg-indigo-50 dark:bg-indigo-950/50', text: 'text-indigo-700 dark:text-indigo-300', dot: 'bg-indigo-400' },
    CERCA_DEL_DESTINO:    { bg: 'bg-purple-50 dark:bg-purple-950/50', text: 'text-purple-700 dark:text-purple-300', dot: 'bg-purple-400' },
    VERIFICANDO_ENTREGA:  { bg: 'bg-orange-50 dark:bg-orange-950/50', text: 'text-orange-700 dark:text-orange-300', dot: 'bg-orange-400' },
    ENTREGADO:            { bg: 'bg-green-50 dark:bg-green-950/50',   text: 'text-green-700 dark:text-green-300',   dot: 'bg-green-400'  },
    CANCELADO:            { bg: 'bg-red-50 dark:bg-red-950/50',       text: 'text-red-700 dark:text-red-300',       dot: 'bg-red-400'    },
    INCIDENCIA:           { bg: 'bg-red-50 dark:bg-red-950/50',       text: 'text-red-700 dark:text-red-300',       dot: 'bg-red-400'    },
    CERRADO:              { bg: 'bg-nx-surface-2',                    text: 'text-nx-ink-2',                        dot: 'bg-nx-ink-3'   },
  };

  const config = statusConfig[status] || statusConfig.CERRADO;

  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot} animate-pulse`}></span>
      {status.replace(/_/g, ' ')}
    </span>
  );
};
