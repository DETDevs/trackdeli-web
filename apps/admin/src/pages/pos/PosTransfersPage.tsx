import React, { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowsLeftRight,
  Plus,
  ArrowsClockwise,
  Eye,
  WarningCircle,
  CaretLeft,
  CaretRight,
  ArrowRight,
  CalendarBlank,
  Package,
} from '@phosphor-icons/react';
import {
  getPosTransfers,
  getPosTransferPendingCount,
  type StockTransferStatus,
  type TransferDirection,
  type StockTransfersListResponse,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { useUserPermissions } from '../../utils/userPermissions';
import { formatManaguaDateTime } from '../../utils/dateManagua';
import { extractApiErrorMessage } from '../../utils/productCost';
import { CreateTransferModal } from '../../components/transfers/CreateTransferModal';
import { TransferDetailModal } from '../../components/transfers/TransferDetailModal';
import { getTransferStatusMeta } from '../../components/transfers/transferHelpers';

const DIRECTION_TABS: Array<{ id: TransferDirection; label: string }> = [
  { id: 'incoming', label: 'Recibidos' },
  { id: 'outgoing', label: 'Enviados' },
  { id: 'all', label: 'Todos' },
];

export const PosTransfersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);
  const perms = useUserPermissions();
  const userRole = String(user?.role || '').toUpperCase();

  const activeBranch = branches?.find((b) => b.id === user?.businessId);
  const hasOrganization = Boolean(
    user?.organizationId || activeBranch?.organizationId,
  );
  const isLegacyManager =
    userRole === 'ENCARGADO' ||
    userRole === 'SUPERADMIN' ||
    Boolean(user?.isOrgOwner || activeBranch?.isOwner);
  const isAuthorized = perms.canView('inventory', isLegacyManager);

  const [direction, setDirection] = useState<TransferDirection>('incoming');
  const [statusFilter, setStatusFilter] = useState<StockTransferStatus | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedTransferId, setSelectedTransferId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [direction, statusFilter, fromDate, toDate, user?.businessId]);

  const canQuery = Boolean(isAuthorized && hasOrganization);

  const {
    data: listData,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery<StockTransfersListResponse>({
    queryKey: [
      'pos',
      'transfers',
      'list',
      user?.businessId,
      direction,
      statusFilter,
      fromDate,
      toDate,
      page,
    ],
    queryFn: () =>
      getPosTransfers({
        direction,
        status: statusFilter || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        page,
        limit,
      }),
    enabled: canQuery,
    staleTime: 10000,
  });

  const { data: pendingData } = useQuery({
    queryKey: ['pos', 'transfers', 'pending-count', user?.businessId],
    queryFn: () => getPosTransferPendingCount(),
    enabled: canQuery,
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });

  if (userRole === 'CAJERO') {
    return <Navigate to="/pos/cobrar" replace />;
  }
  if (userRole === 'VENDEDOR') {
    return <Navigate to="/pos/quotes" replace />;
  }
  if (!isAuthorized || !hasOrganization) {
    return <Navigate to="/pos/dashboard" replace />;
  }

  const transfers = listData?.data || [];
  const pagination = listData?.pagination || {
    page: 1,
    limit,
    total: 0,
    totalPages: 0,
  };
  const pendingCount = pendingData?.pendingCount ?? 0;

  const invalidateTransfers = () => {
    queryClient.invalidateQueries({ queryKey: ['pos', 'transfers'] });
  };

  return (
    <div className="space-y-4">
      {/* Encabezado */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-800/60 flex items-center justify-center text-purple-700 dark:text-purple-300 shrink-0">
            <ArrowsLeftRight size={20} weight="bold" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-nx-ink truncate">
              Traslados entre sucursales
            </h1>
            <p className="text-xs text-nx-ink-2">
              Enviá inventario a otras sucursales del grupo y confirmá recepciones en tránsito.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              refetch();
              queryClient.invalidateQueries({
                queryKey: ['pos', 'transfers', 'pending-count', user?.businessId],
              });
            }}
            disabled={isFetching}
            className="min-h-[40px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise size={15} className={isFetching ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="min-h-[40px] px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus size={15} weight="bold" />
            <span>Nuevo traslado</span>
          </button>
        </div>
      </div>

      {/* Pestañas y filtros */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {DIRECTION_TABS.map((tab) => {
              const active = direction === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDirection(tab.id)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                      : 'bg-nx-surface-2 text-nx-ink-2 hover:bg-nx-border'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === 'incoming' && pendingCount > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        active
                          ? 'bg-amber-400 text-gray-950'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as StockTransferStatus | '')
              }
              aria-label="Filtrar por estado"
              className="h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface-2 text-xs text-nx-ink focus:outline-none focus:bg-nx-surface focus:border-purple-600"
            >
              <option value="">Todos los estados</option>
              <option value="IN_TRANSIT">En tránsito</option>
              <option value="RECEIVED">Recibido</option>
              <option value="RECEIVED_WITH_DIFF">Recibido con diferencia</option>
              <option value="CANCELLED">Anulado</option>
            </select>

            <div className="flex items-center gap-1.5 bg-nx-surface-2 border border-nx-border-strong rounded-xl px-2.5 h-10 text-xs text-nx-ink-2">
              <CalendarBlank size={15} className="text-nx-ink-3 shrink-0" />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="Fecha desde"
                className="bg-transparent text-xs text-nx-ink focus:outline-none"
              />
              <span className="text-nx-ink-3">—</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="Fecha hasta"
                className="bg-transparent text-xs text-nx-ink focus:outline-none"
              />
            </div>

            {(statusFilter || fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('');
                  setFromDate('');
                  setToDate('');
                }}
                className="h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
          <WarningCircle size={18} className="shrink-0 text-red-600 dark:text-red-300" />
          <span>
            {extractApiErrorMessage(error, 'No se pudieron cargar los traslados.')}
          </span>
        </div>
      )}

      {/* Tabla de traslados */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs text-nx-ink-2">
            Cargando traslados...
          </div>
        ) : transfers.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Package size={32} className="text-nx-ink-3 mx-auto" />
            <p className="text-sm font-bold text-nx-ink">
              No hay traslados en esta vista
            </p>
            <p className="text-xs text-nx-ink-2">
              {direction === 'incoming'
                ? 'Cuando otra sucursal del grupo te envíe mercancía aparecerá aquí.'
                : 'Usá el botón Nuevo traslado para enviar stock a otra sucursal.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-nx-ink-2">
              <thead className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                <tr>
                  <th className="py-3 px-4">Número</th>
                  <th className="py-3 px-4">Fecha</th>
                  <th className="py-3 px-4">Origen → destino</th>
                  <th className="py-3 px-4 text-right">Ítems</th>
                  <th className="py-3 px-4 text-center">Estado</th>
                  <th className="py-3 px-4">Enviado por</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nx-border">
                {transfers.map((tr) => {
                  const meta = getTransferStatusMeta(tr.status);
                  const canQuickReceive =
                    tr.status === 'IN_TRANSIT' &&
                    tr.toBusinessId === user?.businessId;
                  return (
                    <tr
                      key={tr.id}
                      onClick={() => setSelectedTransferId(tr.id)}
                      className="hover:bg-nx-surface-2/70 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap font-mono font-bold text-nx-ink">
                        {tr.transferNumber}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-nx-ink-2">
                        {formatManaguaDateTime(tr.sentAt || tr.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap text-nx-ink font-medium">
                          <span>{tr.fromBusinessName || 'Origen'}</span>
                          <ArrowRight size={13} className="text-nx-ink-3 shrink-0" />
                          <span>{tr.toBusinessName || 'Destino'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-nx-ink whitespace-nowrap">
                        {tr.itemsCount}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-nx-ink-2">
                        {tr.sentByName || '—'}
                      </td>
                      <td
                        className="py-3 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedTransferId(tr.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                            canQuickReceive
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'bg-nx-surface-2 hover:bg-nx-border text-nx-ink'
                          }`}
                        >
                          <Eye size={14} weight="bold" />
                          <span>{canQuickReceive ? 'Recibir / Ver' : 'Ver detalle'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Paginación */}
        {pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-nx-border bg-nx-surface-2/50 flex items-center justify-between gap-2 text-xs text-nx-ink-2">
            <span>
              Página {pagination.page} de {pagination.totalPages} · {pagination.total} traslados
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-[36px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 font-semibold text-nx-ink-2 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <CaretLeft size={14} weight="bold" />
                <span>Anterior</span>
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="min-h-[36px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 font-semibold text-nx-ink-2 inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <span>Siguiente</span>
                <CaretRight size={14} weight="bold" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modales */}
      <CreateTransferModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => {
          setIsCreateOpen(false);
          setDirection('outgoing');
          setStatusFilter('');
          invalidateTransfers();
        }}
      />

      <TransferDetailModal
        isOpen={Boolean(selectedTransferId)}
        transferId={selectedTransferId}
        onClose={() => setSelectedTransferId(null)}
        onUpdated={() => {
          invalidateTransfers();
        }}
      />
    </div>
  );
};
