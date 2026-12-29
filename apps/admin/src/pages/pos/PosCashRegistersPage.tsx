import React, { useState, useMemo } from 'react';
import {
  CashRegister,
  ArrowsClockwise,
  ArrowRight,
  WarningCircle,
  CaretLeft,
  CaretRight,
  Desktop,
  ShieldCheck,
  Funnel,
  Clock,
  User,
  Printer,
} from '@phosphor-icons/react';
import {
  useBackofficeCashRegisters,
  useBackofficeDashboard,
  usePosOpenCashRegisters,
  type BackofficeCashRegisterItem,
  type PosOpenCashRegisterItem,
} from '../../hooks/useBackoffice';
import { useBackofficeDateFilter } from '../../hooks/useBackofficeDateFilter';
import { PosDateFilterPills } from '../../components/pos/PosDateFilterPills';
import { CashRegisterDetailModal } from '../../components/pos/CashRegisterDetailModal';
import { RemoteCloseCashRegisterModal } from '../../components/pos/RemoteCloseCashRegisterModal';
import { ModuleNotEnabledAlert } from '../../components/pos/ModuleNotEnabledAlert';
import { WebAccessDisabledView } from '../../components/pos/WebAccessDisabledView';
import { useAuthStore } from '../../store/auth.store';
import { useUserPermissions } from '../../utils/userPermissions';
import { formatCurrency } from '../../utils/formatters';
import { formatDateTime } from '../../utils/formatDate';

export const PosCashRegistersPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const perms = useUserPermissions();
  const isLegacyManager = user?.role === 'ENCARGADO' || user?.role === 'SUPERADMIN';
  const isManagerOrAdmin = perms.canEdit('cash_register', isLegacyManager);

  const { preset, setPreset, from, to, customFrom, customTo, setCustomRange } =
    useBackofficeDateFilter('month');

  const [page, setPage] = useState(1);
  const [selectedRegisterId, setSelectedRegisterId] = useState<string | null>(null);
  const [registerToClose, setRegisterToClose] = useState<PosOpenCashRegisterItem | null>(null);
  const [showOnlyDiscrepancy, setShowOnlyDiscrepancy] = useState(false);

  const { data: dashboardData } = useBackofficeDashboard();
  const currency = dashboardData?.currency || 'NIO';

  // Consulta de cajas abiertas en tiempo real (solo visible para Encargado y Superadmin)
  const {
    data: openRegisters = [],
    isLoading: isLoadingOpenList,
    refetch: refetchOpenList,
  } = usePosOpenCashRegisters(isManagerOrAdmin);

  const {
    data: registersResponse,
    isLoading,
    isError,
    error,
    refetch: refetchRegisters,
  } = useBackofficeCashRegisters({
    from,
    to,
    page,
    limit: 20,
  });

  const registers = registersResponse?.data || [];
  const pagination = registersResponse?.pagination;

  // Filtrado de cajas con descuadre en el cliente si está activo el filtro
  const filteredRegisters = useMemo(() => {
    if (!showOnlyDiscrepancy) return registers;
    return registers.filter((reg) => {
      const hasDifference = reg.difference !== null && reg.difference !== 0;
      const hasDiscrepancyReason = Boolean(reg.discrepancyReason);
      const hasAuthorizer = Boolean(reg.discrepancyAuthorizer);
      return hasDifference || hasDiscrepancyReason || hasAuthorizer;
    });
  }, [registers, showOnlyDiscrepancy]);

  const handleRefreshAll = () => {
    refetchRegisters();
    if (isManagerOrAdmin) {
      refetchOpenList();
    }
  };

  const handleRequestCloseFromRow = (reg: BackofficeCashRegisterItem) => {
    const matchedOpen = openRegisters.find((o) => o.id === reg.id);
    if (matchedOpen) {
      setRegisterToClose(matchedOpen);
      return;
    }
    const inferredSource =
      reg.registerSource === 'WEB' || reg.registerSource === 'MOBILE' || reg.registerSource === 'DESKTOP'
        ? reg.registerSource
        : undefined;
    setRegisterToClose({
      id: reg.id,
      deviceId: reg.deviceId ?? null,
      deviceName: reg.deviceName ?? null,
      registerSource: inferredSource,
      registerType: inferredSource,
      cashierId: reg.openedBy?.id || '',
      cashierName: reg.openedBy?.name || 'Cajero',
      openedAt: reg.openedAt,
      openingCash: reg.openingCash,
      status: reg.status,
    });
  };

  const getRegisterTypeLabel = (source?: string) => {
    if (source === 'WEB') return 'Web';
    if (source === 'MOBILE') return 'Móvil';
    if (source === 'DESKTOP') return 'Computadora';
    return null;
  };

  if (
    (error as any)?.response?.data?.code === 'WEB_ACCESS_DISABLED' ||
    (error as any)?.response?.status === 403
  ) {
    return <WebAccessDisabledView />;
  }

  if ((error as any)?.response?.data?.code === 'MODULE_NOT_ENABLED') {
    return <ModuleNotEnabledAlert message="El módulo de Punto de Venta no está habilitado para este negocio." />;
  }

  return (
    <div className="space-y-4 pb-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-nx-surface p-4 sm:p-5 rounded-2xl border border-nx-border shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center font-bold text-base shadow-2xs">
            <CashRegister size={22} weight="duotone" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-nx-ink tracking-tight">
              Cierres y Arqueos de Caja
            </h2>
            <p className="text-xs text-nx-ink-2 mt-0.5">
              Control de turnos, computadoras, diferencias y autorizaciones de descuadre
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          className="self-start sm:self-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink-2 transition-colors shadow-2xs cursor-pointer"
        >
          <ArrowsClockwise size={13} className={isLoading || isLoadingOpenList ? 'animate-spin' : ''} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Bloque Cajas abiertas ahora (solo ENCARGADO y SUPERADMIN) */}
      {isManagerOrAdmin && (
        <div className="bg-nx-surface p-4 sm:p-5 rounded-2xl border border-nx-border shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                Cajas abiertas ahora ({openRegisters.length})
              </h3>
            </div>
            <span className="text-xs text-nx-ink-2">
              Vista en vivo por computadora
            </span>
          </div>

          {isLoadingOpenList ? (
            <div className="py-4 text-center text-xs text-nx-ink-2">
              Cargando cajas activas...
            </div>
          ) : openRegisters.length === 0 ? (
            <div className="py-3 px-4 rounded-xl bg-nx-surface-2 border border-nx-border text-xs text-nx-ink-2 flex flex-wrap items-center justify-between gap-2">
              <span>No hay ninguna caja abierta en este momento.</span>
              <span className="text-xs text-nx-ink-2">Todos los turnos están cerrados</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {openRegisters.map((op) => {
                const source = (op.registerSource || op.registerType || '').toUpperCase();
                const typeLabel = getRegisterTypeLabel(source);
                const pendingCount = Number(op.pendingOfflineSalesCount ?? 0);
                const hasPending = Boolean(op.hasPendingOfflineSales || pendingCount > 0);
                return (
                  <div
                    key={op.id}
                    className="p-3.5 rounded-xl bg-nx-surface-2/80 border border-nx-border flex flex-col justify-between space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 font-bold text-xs text-nx-ink">
                          <Desktop size={14} className="text-nx-accent shrink-0" />
                          <span className="break-words">{op.deviceName || 'Caja sin nombre'}</span>
                          {typeLabel && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-nx-border-strong/80 text-nx-ink-2">
                              {typeLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-nx-ink-2">
                          <User size={12} className="text-nx-ink-2 shrink-0" />
                          <span>
                            Cajero: <strong className="text-nx-ink font-medium">{op.cashierName || 'Cajero'}</strong>
                          </span>
                        </div>
                        {source === 'DESKTOP' && hasPending && (
                          <p className="text-xs font-semibold text-red-700 dark:text-red-300 pt-0.5">
                            {pendingCount}{' '}
                            {pendingCount === 1
                              ? 'venta sin internet pendiente'
                              : 'ventas sin internet pendientes'}
                          </p>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                        Abierta
                      </span>
                    </div>

                    <div className="pt-2 border-t border-nx-border flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1 text-xs text-nx-ink-2">
                        <Clock size={12} className="shrink-0" />
                        <span>{formatDateTime(op.openedAt)}</span>
                      </div>
                      <div className="text-right ml-auto">
                        <span className="text-xs text-nx-ink-2 uppercase block">Fondo inicial</span>
                        <span className="font-semibold text-nx-ink font-mono whitespace-nowrap tabular-nums">
                          {formatCurrency(op.openingCash, currency)}
                        </span>
                      </div>
                    </div>

                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setRegisterToClose(op)}
                        className="w-full sm:w-auto min-h-[44px] px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-800/60 bg-nx-surface hover:bg-red-50 dark:hover:bg-red-950/60 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors cursor-pointer"
                      >
                        Cerrar caja
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Barra de Filtros: Fechas y Filtro Con Descuadre */}
      <div className="bg-nx-surface p-4 rounded-2xl border border-nx-border shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <PosDateFilterPills
          preset={preset}
          setPreset={(p) => {
            setPreset(p);
            setPage(1);
          }}
          from={from}
          to={to}
          customFrom={customFrom}
          customTo={customTo}
          setCustomRange={(f, t) => {
            setCustomRange(f, t);
            setPage(1);
          }}
        />

        {/* Filtro Con Descuadre */}
        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setShowOnlyDiscrepancy((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
              showOnlyDiscrepancy
                ? 'bg-amber-500 text-white border-amber-600 shadow-2xs'
                : 'bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong shadow-2xs'
            }`}
          >
            <Funnel size={13} weight={showOnlyDiscrepancy ? 'bold' : 'regular'} />
            <span>Con descuadre</span>
          </button>
        </div>
      </div>

      {/* Contenido: Desktop Table + Mobile Cards */}
      {isLoading ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 text-center space-y-3 shadow-2xs">
          <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-nx-ink-3 text-xs">Cargando turnos de caja...</p>
        </div>
      ) : isError ? (
        <div className="bg-nx-surface rounded-2xl border border-red-200 dark:border-red-800/60 p-6 text-center text-red-700 dark:text-red-300 shadow-2xs space-y-1">
          <WarningCircle size={24} className="mx-auto text-red-500 mb-1" />
          <p className="font-semibold text-xs">Error al cargar cierres de caja</p>
          <p className="text-xs text-red-500">
            {(error as any)?.response?.data?.message || 'Intente nuevamente más tarde.'}
          </p>
        </div>
      ) : filteredRegisters.length === 0 ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-12 text-center shadow-2xs space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink-3 mx-auto">
            <CashRegister size={24} />
          </div>
          <h4 className="font-semibold text-sm text-nx-ink">
            {showOnlyDiscrepancy ? 'No hay cajas con descuadre' : 'No hay cajas registradas'}
          </h4>
          <p className="text-xs text-nx-ink-2 max-w-sm mx-auto">
            {showOnlyDiscrepancy
              ? 'Todos los turnos de este período cuadraron exactamente o no tienen discrepancias registradas.'
              : 'No se encontraron aperturas ni cierres de caja en el rango de fechas seleccionado.'}
          </p>
        </div>
      ) : (
        <>
          {/* Vista Escritorio: Tabla */}
          <div className="hidden md:block bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-nx-ink-2">
                <thead className="bg-nx-surface-2/80 border-b border-nx-border text-xs font-semibold text-nx-ink-2 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Turno</th>
                    <th className="px-4 py-3">Caja</th>
                    <th className="px-4 py-3">Cajero</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Apertura</th>
                    <th className="px-4 py-3">Cierre</th>
                    <th className="px-4 py-3 text-right">Fondo</th>
                    <th className="px-4 py-3 text-right">Ventas</th>
                    <th className="px-4 py-3 text-right">Diferencia</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border">
                  {filteredRegisters.map((reg) => {
                    const hasAuthorizedDiscrepancy = Boolean(
                      reg.discrepancyAuthorizer || reg.discrepancyReason
                    );

                    return (
                      <tr
                        key={reg.id}
                        onClick={() => setSelectedRegisterId(reg.id)}
                        className="hover:bg-nx-surface-2/70 transition-colors cursor-pointer group"
                      >
                        <td className="px-4 py-3 font-semibold text-nx-ink font-mono">
                          #{reg.id.slice(0, 8).toUpperCase()}
                        </td>

                        {/* Columna Caja (computadora) */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-medium text-nx-ink">
                            <Desktop size={13} className="text-nx-ink-3 shrink-0" />
                            <span>{reg.deviceName || '—'}</span>
                          </div>
                        </td>

                        {/* Columna Cajero */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-medium text-nx-ink">
                            {reg.closedBy?.name || reg.openedBy?.name || 'Cajero'}
                          </p>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col gap-1 items-start">
                            {reg.status === 'OPEN' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                Abierta
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
                                Cerrada
                              </span>
                            )}

                            {hasAuthorizedDiscrepancy && (
                              <span
                                title="Descuadre verificado y autorizado por un encargado"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60"
                              >
                                <ShieldCheck size={11} className="text-amber-700 dark:text-amber-300" />
                                <span>Descuadre autorizado</span>
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-medium text-nx-ink">{formatDateTime(reg.openedAt)}</p>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          {reg.closedAt ? (
                            <p className="font-medium text-nx-ink">{formatDateTime(reg.closedAt)}</p>
                          ) : (
                            <span className="text-nx-ink-3">En curso...</span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right font-medium text-nx-ink-2 whitespace-nowrap font-mono">
                          {formatCurrency(reg.openingCash, currency)}
                        </td>

                        <td className="px-4 py-3 text-right font-bold text-nx-ink whitespace-nowrap font-mono">
                          {formatCurrency(reg.totalSales, currency)}
                          <span className="text-xs text-nx-ink-2 font-normal block font-sans">
                            {reg.salesCount} ventas
                          </span>
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap font-mono">
                          {reg.difference !== null ? (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md font-semibold text-xs ${
                                reg.difference === 0
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                                  : reg.difference > 0
                                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200'
                                  : 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
                              }`}
                            >
                              {reg.difference > 0 ? '+' : ''}
                              {formatCurrency(reg.difference, currency)}
                            </span>
                          ) : (
                            <span className="text-nx-ink-3 font-sans">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isManagerOrAdmin && reg.status === 'OPEN' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRequestCloseFromRow(reg);
                                }}
                                className="inline-flex items-center px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 border border-red-200 dark:border-red-800/60 transition-colors cursor-pointer"
                              >
                                Cerrar caja
                              </button>
                            )}
                            {reg.status !== 'OPEN' && (
                              <button
                                type="button"
                                data-testid={`reprint-shift-row-${reg.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedRegisterId(reg.id);
                                }}
                                title="Reimprimir comprobante de cierre"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-nx-ink bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong transition-colors cursor-pointer"
                              >
                                <Printer size={13} weight="bold" />
                                <span>Reimprimir</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedRegisterId(reg.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border-strong transition-colors cursor-pointer"
                            >
                              <span>Arqueo</span>
                              <ArrowRight size={11} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Vista Celular: Tarjetas legibles sin desbordes */}
          <div className="md:hidden space-y-2.5">
            {filteredRegisters.map((reg) => {
              const hasAuthorizedDiscrepancy = Boolean(
                reg.discrepancyAuthorizer || reg.discrepancyReason
              );

              return (
                <div
                  key={reg.id}
                  onClick={() => setSelectedRegisterId(reg.id)}
                  className="bg-nx-surface border border-nx-border rounded-2xl p-4 shadow-2xs space-y-2.5 active:bg-nx-surface-2 cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-xs text-nx-ink font-mono">
                          #{reg.id.slice(0, 8).toUpperCase()}
                        </span>
                        {reg.status === 'OPEN' ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                            Abierta
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
                            Cerrada
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-nx-ink-2">
                        <Desktop size={13} className="text-nx-ink-3 shrink-0" />
                        <span className="font-medium">{reg.deviceName || 'Caja sin nombre'}</span>
                      </div>

                      <p className="text-xs text-nx-ink-2">
                        Apertura: {formatDateTime(reg.openedAt)}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-sm font-bold text-nx-ink block font-mono whitespace-nowrap tabular-nums">
                        {formatCurrency(reg.totalSales, currency)}
                      </span>
                      <span className="text-xs text-nx-ink-2 tabular-nums">
                        {reg.salesCount} ventas
                      </span>
                    </div>
                  </div>

                  {hasAuthorizedDiscrepancy && (
                    <div className="pt-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                        <ShieldCheck size={12} className="text-amber-700 dark:text-amber-300" />
                        <span>Descuadre autorizado</span>
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-nx-border text-xs">
                    <div>
                      <span className="text-xs text-nx-ink-2 uppercase block">Cajero</span>
                      <span className="text-nx-ink font-medium">
                        {reg.closedBy?.name || reg.openedBy?.name || 'Cajero'}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-xs text-nx-ink-2 uppercase block">Diferencia</span>
                      {reg.difference !== null ? (
                        <span
                          className={`font-semibold text-xs font-mono whitespace-nowrap tabular-nums ${
                            reg.difference === 0
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : reg.difference > 0
                              ? 'text-blue-700 dark:text-blue-300'
                              : 'text-red-700 dark:text-red-300'
                          }`}
                        >
                          {reg.difference > 0 ? '+' : ''}
                          {formatCurrency(reg.difference, currency)}
                        </span>
                      ) : (
                        <span className="text-nx-ink-2 font-sans">En curso</span>
                      )}
                    </div>
                  </div>
                  {reg.status !== 'OPEN' && (
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRegisterId(reg.id);
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface-2 hover:bg-nx-surface text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Printer size={14} weight="bold" />
                        <span>Reimprimir comprobante</span>
                      </button>
                    </div>
                  )}
                  {isManagerOrAdmin && reg.status === 'OPEN' && (
                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRequestCloseFromRow(reg);
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors cursor-pointer"
                      >
                        Cerrar caja
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Paginación */}
          {pagination && pagination.total > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-nx-surface px-4 py-3.5 rounded-2xl border border-nx-border shadow-2xs text-xs">
              <div className="text-nx-ink-2 text-center sm:text-left">
                Mostrando{' '}
                <span className="font-semibold text-nx-ink font-mono">
                  {Math.min((pagination.page - 1) * pagination.limit + 1, pagination.total)}
                </span>{' '}
                a{' '}
                <span className="font-semibold text-nx-ink font-mono">
                  {Math.min(pagination.page * pagination.limit, pagination.total)}
                </span>{' '}
                de <span className="font-semibold text-nx-ink font-mono">{pagination.total}</span> turnos totales
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-medium shadow-2xs cursor-pointer"
                  title="Página anterior"
                >
                  <CaretLeft size={14} weight="bold" />
                  <span className="hidden sm:inline">Anterior</span>
                </button>

                {/* Números de página */}
                <div className="flex items-center gap-1 px-1">
                  {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
                    .filter((p) => {
                      return (
                        p === 1 ||
                        p === pagination.totalPages ||
                        Math.abs(p - pagination.page) <= 1
                      );
                    })
                    .map((p, idx, arr) => {
                      const prev = arr[idx - 1];
                      const showEllipsis = prev && p - prev > 1;
                      return (
                        <React.Fragment key={p}>
                          {showEllipsis && <span className="text-nx-ink-3 px-1">…</span>}
                          <button
                            type="button"
                            onClick={() => setPage(p)}
                            className={`w-7 h-7 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                              pagination.page === p
                                ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                                : 'text-nx-ink-2 hover:bg-nx-surface-2'
                            }`}
                          >
                            {p}
                          </button>
                        </React.Fragment>
                      );
                    })}
                </div>

                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-medium shadow-2xs cursor-pointer"
                  title="Página siguiente"
                >
                  <span className="hidden sm:inline">Siguiente</span>
                  <CaretRight size={14} weight="bold" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal de Detalle de Caja y Arqueo */}
      <CashRegisterDetailModal
        registerId={selectedRegisterId}
        onClose={() => setSelectedRegisterId(null)}
        currency={currency}
      />

      {/* Modal de Cierre Remoto por Encargado/Superadmin */}
      <RemoteCloseCashRegisterModal
        register={registerToClose}
        isOpen={Boolean(registerToClose)}
        onClose={() => setRegisterToClose(null)}
        onSuccess={handleRefreshAll}
        currency={currency}
      />
    </div>
  );
};
