import { useState } from 'react';
import {
  MagnifyingGlass,
  CheckCircle,
  XCircle,
  WarningCircle,
  UserPlus,
  Storefront,
  Package,
  Motorcycle,
  Buildings,
} from '@phosphor-icons/react';
import { TopBar } from '../components/layout/TopBar';
import { Badge } from '../components/ui/Badge';
import { useLogs, SystemLog } from '../hooks/useLogs';
import { formatTimeOnly, getGroupDateHeader } from '../utils/format';

export const LogsPage = () => {
  const { data: logs = [], isLoading } = useLogs();
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const filteredLogs = logs.filter((log) => {
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch =
      log.description.toLowerCase().includes(searchLower) ||
      (log.businessName && log.businessName.toLowerCase().includes(searchLower)) ||
      (log.riderName && log.riderName.toLowerCase().includes(searchLower)) ||
      (log.orderId && log.orderId.toLowerCase().includes(searchLower));

    if (!matchesSearch) return false;

    if (filterType === 'DELIVERED') return log.type === 'ORDER_DELIVERED';
    if (filterType === 'CREATED') return log.type === 'ORDER_CREATED';
    if (filterType === 'CANCELLED') return log.type === 'ORDER_CANCELLED';
    if (filterType === 'INCIDENCIA') return log.type === 'INCIDENCIA';
    if (filterType === 'RIDER') return log.type === 'RIDER_REGISTERED';
    if (filterType === 'BUSINESS') return log.type === 'BUSINESS_CREATED';

    return true;
  });

  const groupedLogs: Record<string, SystemLog[]> = {};
  filteredLogs.forEach((log) => {
    const groupKey = getGroupDateHeader(log.createdAt);
    if (!groupedLogs[groupKey]) {
      groupedLogs[groupKey] = [];
    }
    groupedLogs[groupKey].push(log);
  });

  const getLogIcon = (type: string) => {
    switch (type) {
      case 'ORDER_DELIVERED':
        return <CheckCircle size={16} className="text-nx-accent" weight="fill" />;
      case 'ORDER_CANCELLED':
        return <XCircle size={16} className="text-red-600 dark:text-red-400" weight="fill" />;
      case 'INCIDENCIA':
        return <WarningCircle size={16} className="text-amber-600 dark:text-amber-300" weight="fill" />;
      case 'RIDER_REGISTERED':
        return <UserPlus size={16} className="text-blue-600 dark:text-blue-400" weight="fill" />;
      case 'BUSINESS_CREATED':
        return <Storefront size={16} className="text-purple-600 dark:text-purple-300" weight="fill" />;
      default:
        return <Package size={16} className="text-nx-ink-2" weight="fill" />;
    }
  };

  const getLogBadgeVariant = (type: string) => {
    switch (type) {
      case 'ORDER_DELIVERED':
        return 'success';
      case 'ORDER_CANCELLED':
        return 'danger';
      case 'INCIDENCIA':
        return 'warning';
      case 'RIDER_REGISTERED':
        return 'info';
      case 'BUSINESS_CREATED':
        return 'purple';
      default:
        return 'neutral';
    }
  };

  return (
    <div>
      <TopBar
        title="Logs y Actividad"
        subtitle="Registro cronológico de eventos relevantes del sistema"
      />

      <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-5xl mx-auto">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 md:gap-4">
          <div className="relative w-full md:w-80">
            <MagnifyingGlass
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar en el historial de eventos..."
              className="w-full h-10 pl-9 pr-3.5 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink transition-colors"
            />
          </div>

          <div className="flex items-center gap-1 bg-nx-surface p-1 rounded-xl border border-nx-border shadow-2xs overflow-x-auto max-w-full">
            {[
              { key: 'ALL', label: 'Todos' },
              { key: 'DELIVERED', label: 'Entregas' },
              { key: 'CREATED', label: 'Creados' },
              { key: 'INCIDENCIA', label: 'Incidencias' },
              { key: 'CANCELLED', label: 'Cancelados' },
              { key: 'RIDER', label: 'Repartidores' },
              { key: 'BUSINESS', label: 'Negocios' },
            ].map((f) => (
              <button
                key={f.key}
                onClick={() => setFilterType(f.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                  filterType === f.key
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                    : 'text-nx-ink-2 hover:text-nx-ink'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 text-center text-xs text-nx-ink-3">
            <div className="inline-block animate-spin rounded-full h-5 w-5 border-2 border-nx-accent border-t-transparent mb-2" />
            <p>Cargando actividad...</p>
          </div>
        ) : Object.keys(groupedLogs).length === 0 ? (
          <div className="bg-nx-surface rounded-xl border border-nx-border p-8 sm:p-12 text-center text-sm text-nx-ink-3">
            No se encontraron eventos registrados con los filtros actuales
          </div>
        ) : (
          <div className="space-y-6">
            {Object.entries(groupedLogs).map(([groupTitle, groupItems]) => (
              <div key={groupTitle} className="space-y-2">
                <span className="text-xs font-semibold text-nx-ink-2 uppercase tracking-wider px-1">
                  {groupTitle}
                </span>

                <div className="bg-nx-surface rounded-xl border border-nx-border divide-y divide-nx-border overflow-hidden shadow-xs">
                  {groupItems.map((log) => (
                    <div
                      key={log.id}
                      className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4 hover:bg-nx-surface-2/50 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5 shrink-0">{getLogIcon(log.type)}</div>
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs font-medium text-nx-ink break-words">
                            {log.description}
                          </p>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge
                              variant={getLogBadgeVariant(log.type) as any}
                              size="sm"
                            >
                              {log.type.replace('_', ' ')}
                            </Badge>
                            {log.businessName && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-nx-ink-2 bg-nx-surface-2 px-2 py-0.5 rounded-md border border-nx-border">
                                <Buildings size={12} className="text-nx-ink-3 shrink-0" />
                                <span>{log.businessName}</span>
                              </span>
                            )}
                            {log.riderName && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-nx-ink-2 bg-nx-surface-2 px-2 py-0.5 rounded-md border border-nx-border">
                                <Motorcycle size={12} className="text-nx-ink-3 shrink-0" />
                                <span>{log.riderName}</span>
                              </span>
                            )}
                            {log.orderId && (
                              <span className="text-xs font-mono text-nx-ink-3">
                                #{log.orderId.slice(0, 8)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span className="text-xs text-nx-ink-3 shrink-0 font-medium font-mono self-end sm:self-auto">
                        {formatTimeOnly(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
