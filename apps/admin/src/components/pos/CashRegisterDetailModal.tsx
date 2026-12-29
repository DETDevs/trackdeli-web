import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  X,
  CashRegister,
  ArrowDownLeft,
  ArrowUpRight,
  WarningCircle,
  Desktop,
  ShieldCheck,
  Storefront,
  Motorcycle,
  DeviceMobile,
  Printer,
  FilePdf,
  CircleNotch,
} from '@phosphor-icons/react';
import { getMyBusiness } from 'api-client';
import { useBackofficeCashRegisterDetail } from '../../hooks/useBackoffice';
import { useAuthStore } from '../../store/auth.store';
import { formatCurrency } from '../../utils/formatters';
import { formatDateTime } from '../../utils/formatDate';
import { formatDiscrepancyReason, getVisibleChannels } from '../../utils/visibleChannels';
import {
  buildCashCloseDocumentData,
  downloadCashCloseLetterPdf,
  printCashClose80,
} from '../../utils/cashClosePrint';
import { TipsSummaryBlock } from './TipsSummaryBlock';

interface CashRegisterDetailModalProps {
  registerId: string | null;
  onClose: () => void;
  currency?: string;
}

export const CashRegisterDetailModal: React.FC<CashRegisterDetailModalProps> = ({
  registerId,
  onClose,
  currency = 'NIO',
}) => {
  const { data: reg, isLoading, isError, error } = useBackofficeCashRegisterDetail(registerId);
  const authUser = useAuthStore((s) => s.user);
  const authBranches = useAuthStore((s) => s.branches);
  const { data: business } = useQuery<any>({
    queryKey: ['business', 'me'],
    queryFn: () => getMyBusiness(),
    enabled: Boolean(registerId),
    staleTime: 60000,
  });

  const [isPrinting80, setIsPrinting80] = useState(false);
  const [printErrorMsg, setPrintErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setIsPrinting80(false);
    setPrintErrorMsg(null);
  }, [registerId]);

  if (!registerId) return null;

  const isClosed = Boolean(reg && (reg.status === 'CLOSED' || reg.closedAt));
  const isBlindDetail = Boolean(reg && (reg.expectedCash === null || reg.expectedCash === undefined));
  const activeBranchName =
    Array.isArray(authBranches) && authBranches.length > 1
      ? authBranches.find((b) => b.id === authUser?.businessId)?.name || null
      : null;

  const buildReprintDoc = () => {
    if (!reg) return null;
    const isBlind = reg.expectedCash === null || reg.expectedCash === undefined;
    return buildCashCloseDocumentData({
      register: reg,
      businessInfo: {
        name: business?.name || (authUser as any)?.business?.name || 'NEXOL POS',
        branchName: activeBranchName,
        address: business?.address || business?.posAddress || null,
        phone: business?.phone || business?.posPhone || null,
        taxId: business?.taxId || null,
      },
      currency,
      isBlindClose: isBlind,
      isReprint: true,
      detailFetchFailed: false,
    });
  };

  const handlePrintReprint80 = async () => {
    const doc = buildReprintDoc();
    if (!doc || isPrinting80) return;
    setIsPrinting80(true);
    setPrintErrorMsg(null);
    try {
      await printCashClose80(doc);
    } catch {
      setPrintErrorMsg(
        'No se pudo imprimir el comprobante. Podés reintentar o descargar el PDF.',
      );
    } finally {
      setIsPrinting80(false);
    }
  };

  const handleDownloadReprintPdf = () => {
    const doc = buildReprintDoc();
    if (!doc) return;
    setPrintErrorMsg(null);
    try {
      downloadCashCloseLetterPdf(doc);
    } catch {
      setPrintErrorMsg('No se pudo generar el PDF. Intentá de nuevo.');
    }
  };

  const hasAuthorizedDiscrepancy = Boolean(
    reg?.discrepancyAuthorizer || reg?.discrepancyReason
  );

  const channelsVisibility = getVisibleChannels(undefined, reg?.salesByChannel || null);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="flex min-h-full items-end sm:items-center justify-center p-0 sm:p-4 text-center">
        <div className="relative w-full max-w-2xl bg-nx-surface rounded-t-2xl sm:rounded-2xl text-left shadow-2xl overflow-hidden transform transition-all flex flex-col max-h-[92vh] sm:max-h-[88vh]">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-nx-border bg-nx-surface-2/50 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                <CashRegister size={18} weight="duotone" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-sm text-nx-ink">
                    Turno #{reg?.id ? reg.id.slice(0, 8).toUpperCase() : '—'}
                  </h3>
                  {reg?.status === 'OPEN' ? (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                      Abierta
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
                      Cerrada
                    </span>
                  )}
                  {hasAuthorizedDiscrepancy && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                      Descuadre autorizado
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-0.5 text-xs text-nx-ink-2">
                  <span className="inline-flex items-center gap-1 font-medium text-nx-ink-2">
                    <Desktop size={12} className="text-nx-ink-3" />
                    {reg?.deviceName || 'Caja sin nombre'}
                  </span>
                  {reg?.openedAt && (
                    <span>• Apertura: {formatDateTime(reg.openedAt)}</span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
            {isLoading && (
              <div className="py-12 text-center space-y-3">
                <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-nx-ink-3 text-xs">Cargando arqueo y detalle de caja...</p>
              </div>
            )}

            {isError && (
              <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-center">
                <WarningCircle size={20} className="mx-auto mb-1 text-red-500" />
                <p className="font-medium">Error al cargar la caja</p>
                <p className="text-xs text-red-500 mt-0.5">
                  {(error as any)?.response?.data?.message || 'No se pudo obtener el detalle.'}
                </p>
              </div>
            )}

            {reg && (
              <>
                {/* Fechas, Cajeros y Caja */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border space-y-1">
                    <span className="text-xs font-medium text-nx-ink-3 uppercase tracking-wider block">
                      Apertura
                    </span>
                    <p className="font-semibold text-nx-ink text-xs">
                      {reg.openedBy?.name || 'Cajero no asignado'}
                    </p>
                    <p className="text-nx-ink-2 text-xs">
                      {formatDateTime(reg.openedAt)}
                    </p>
                    <p className="text-nx-ink-2 text-xs pt-1">
                      Fondo inicial: <span className="font-semibold font-mono">{formatCurrency(reg.openingCash, currency)}</span>
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border space-y-1">
                    <span className="text-xs font-medium text-nx-ink-3 uppercase tracking-wider block">
                      Cierre
                    </span>
                    <p className="font-semibold text-nx-ink text-xs">
                      {reg.closedAt ? (reg.closedBy?.name || 'Cajero no asignado') : 'Aún en curso'}
                    </p>
                    <p className="text-nx-ink-2 text-xs">
                      {reg.closedAt ? formatDateTime(reg.closedAt) : 'Caja abierta actualmente'}
                    </p>
                    {reg.closingCash !== null && (
                      <p className="text-nx-ink-2 text-xs pt-1">
                        Efectivo contado: <span className="font-semibold font-mono">{formatCurrency(reg.closingCash, currency)}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Arqueo y Cuadre */}
                <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-nx-ink">
                    <span className="uppercase text-xs text-nx-ink-2 tracking-wider">
                      Arqueo de efectivo
                    </span>
                    {!isBlindDetail && reg.difference !== null && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                          reg.difference === 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                            : reg.difference > 0
                            ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200'
                            : 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
                        }`}
                      >
                        {reg.difference === 0
                          ? 'Cuadre exacto'
                          : reg.difference > 0
                          ? `Sobrante: ${formatCurrency(reg.difference, currency)}`
                          : `Faltante: ${formatCurrency(Math.abs(reg.difference), currency)}`}
                      </span>
                    )}
                  </div>

                  {isBlindDetail ? (
                    <div
                      data-testid="detail-blind-notice"
                      className="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200"
                    >
                      Cierre a ciegas: el efectivo esperado, los totales y los movimientos del turno los revisa el encargado.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-xs">
                        <div className="p-2.5 rounded-lg bg-nx-surface border border-nx-border">
                          <span className="text-xs text-nx-ink-3 uppercase block">Efectivo esperado</span>
                          <span
                            data-testid="detail-expected-cash"
                            className="font-bold text-nx-ink text-sm font-mono"
                          >
                            {formatCurrency(reg.expectedCash, currency)}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-nx-surface border border-nx-border">
                          <span className="text-xs text-nx-ink-3 uppercase block">Efectivo contado</span>
                          <span className="font-bold text-nx-ink text-sm font-mono">
                            {reg.closingCash !== null ? formatCurrency(reg.closingCash, currency) : '—'}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-lg bg-nx-surface border border-nx-border col-span-2 sm:col-span-1">
                          <span className="text-xs text-nx-ink-3 uppercase block">Diferencia</span>
                          <span
                            className={`font-bold text-sm font-mono ${
                              reg.difference === null
                                ? 'text-nx-ink-3'
                                : reg.difference < 0
                                ? 'text-red-700 dark:text-red-300'
                                : reg.difference > 0
                                ? 'text-blue-700 dark:text-blue-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {reg.difference !== null ? formatCurrency(reg.difference, currency) : '—'}
                          </span>
                        </div>
                      </div>

                      {((reg.creditPaymentsIn != null && Number(reg.creditPaymentsIn) > 0) ||
                        (reg.otherMovementsIn != null && Number(reg.otherMovementsIn) > 0)) && (
                        <div
                          data-testid="detail-entries-breakdown"
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs"
                        >
                          {reg.creditPaymentsIn != null && Number(reg.creditPaymentsIn) > 0 && (
                            <div className="p-2.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-emerald-900 dark:text-emerald-200">
                                Abonos de clientes
                              </span>
                              <span
                                data-testid="detail-credit-payments-in"
                                className="font-bold text-emerald-800 dark:text-emerald-200 font-mono"
                              >
                                +{formatCurrency(Number(reg.creditPaymentsIn), currency)}
                              </span>
                            </div>
                          )}
                          {reg.otherMovementsIn != null && Number(reg.otherMovementsIn) > 0 && (
                            <div className="p-2.5 rounded-lg bg-nx-surface border border-nx-border flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-nx-ink-2">
                                Otras entradas
                              </span>
                              <span
                                data-testid="detail-other-movements-in"
                                className="font-bold text-nx-ink font-mono"
                              >
                                +{formatCurrency(Number(reg.otherMovementsIn), currency)}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Detalle de Descuadre Autorizado (si existe) */}
                {hasAuthorizedDiscrepancy && (
                  <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200 font-semibold text-xs">
                        <ShieldCheck size={16} weight="bold" className="text-amber-700 dark:text-amber-300" />
                        <span>Descuadre autorizado</span>
                      </div>
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                        {reg.recountAttempts !== undefined ? `${reg.recountAttempts} reconteo${reg.recountAttempts === 1 ? '' : 's'}` : ''}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <span className="text-xs text-amber-700 dark:text-amber-300 uppercase tracking-wider block font-semibold">
                          Motivo
                        </span>
                        <p className="font-medium text-nx-ink mt-0.5">
                          {formatDiscrepancyReason(reg.discrepancyReason)}
                        </p>
                      </div>

                      <div>
                        <span className="text-xs text-amber-700 dark:text-amber-300 uppercase tracking-wider block font-semibold">
                          Autorizado por
                        </span>
                        <p className="font-medium text-nx-ink mt-0.5">
                          {reg.discrepancyAuthorizer?.name || 'Encargado del negocio'}
                          {reg.discrepancyAuthorizer?.role && (
                            <span className="text-nx-ink-2 text-xs ml-1">
                              ({reg.discrepancyAuthorizer.role})
                            </span>
                          )}
                        </p>
                        {reg.discrepancyAuthorizedAt && (
                          <p className="text-xs text-nx-ink-2">
                            {formatDateTime(reg.discrepancyAuthorizedAt)}
                          </p>
                        )}
                      </div>
                    </div>

                    {reg.discrepancyNote && (
                      <div className="pt-1 border-t border-amber-200/60 dark:border-amber-800/60">
                        <span className="text-xs text-amber-700 dark:text-amber-300 uppercase tracking-wider block font-semibold">
                          Nota explicativa
                        </span>
                        <p className="text-nx-ink text-xs mt-0.5 bg-nx-surface/70 p-2 rounded-lg border border-amber-100 dark:border-amber-800/60">
                          {reg.discrepancyNote}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Desglose de Ventas por Método */}
                {!isBlindDetail && (
                <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border space-y-2">
                  <span className="uppercase text-xs text-nx-ink-2 font-semibold tracking-wider block">
                    Ventas del Turno ({reg.salesCount || 0} comprobantes)
                  </span>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-nx-surface border border-nx-border">
                      <span className="text-xs text-nx-ink-3 block">Efectivo</span>
                      <span className="font-semibold text-nx-ink font-mono">
                        {formatCurrency(reg.totalCash, currency)}
                      </span>
                    </div>

                    <div className="p-2 rounded-lg bg-nx-surface border border-nx-border">
                      <span className="text-xs text-nx-ink-3 block">Tarjeta</span>
                      <span className="font-semibold text-nx-ink font-mono">
                        {formatCurrency(reg.totalCard, currency)}
                      </span>
                    </div>

                    <div className="p-2 rounded-lg bg-nx-surface border border-nx-border">
                      <span className="text-xs text-nx-ink-3 block">Transferencia</span>
                      <span className="font-semibold text-nx-ink font-mono">
                        {formatCurrency(reg.totalTransfer, currency)}
                      </span>
                    </div>

                    <div className="p-2 rounded-lg bg-nx-surface border border-nx-border">
                      <span className="text-xs text-nx-ink-3 block">Total Ventas</span>
                      <span className="font-bold text-nx-ink font-mono">
                        {formatCurrency(reg.totalSales, currency)}
                      </span>
                    </div>
                  </div>
                </div>
                )}

                {/* Propinas del turno (aparte de las ventas; oculto para cajero/vendedor en cierre ciego) */}
                {reg.tipsSummary != null && (
                  <TipsSummaryBlock tipsSummary={reg.tipsSummary} currency={currency} />
                )}

                {/* Desglose de Ventas por Canal (oculto si solo MOSTRADOR tiene ventas) */}
                {channelsVisibility.shouldShowChannelsBlock && reg.salesByChannel && (
                  <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border space-y-2">
                    <span className="uppercase text-xs text-nx-ink-2 font-semibold tracking-wider block">
                      Ventas por Canal
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div className="p-2.5 rounded-lg bg-nx-surface border border-nx-border space-y-0.5">
                        <div className="flex items-center gap-1.5 text-nx-ink-2 font-medium">
                          <Storefront size={14} className="text-nx-ink-2" />
                          <span>Mostrador</span>
                        </div>
                        <div className="flex items-baseline justify-between pt-1">
                          <span className="font-bold text-nx-ink font-mono">
                            {formatCurrency(reg.salesByChannel.MOSTRADOR?.total || 0, currency)}
                          </span>
                          <span className="text-xs text-nx-ink-3">
                            {reg.salesByChannel.MOSTRADOR?.count || 0} ventas
                          </span>
                        </div>
                      </div>

                      {channelsVisibility.isDeliveryVisible && (
                        <div className="p-2.5 rounded-lg bg-nx-surface border border-nx-border space-y-0.5">
                          <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300 font-medium">
                            <Motorcycle size={14} />
                            <span>A Domicilio</span>
                          </div>
                          <div className="flex items-baseline justify-between pt-1">
                            <span className="font-bold text-nx-ink font-mono">
                              {formatCurrency(reg.salesByChannel.DOMICILIO?.total || 0, currency)}
                            </span>
                            <span className="text-xs text-nx-ink-3">
                              {reg.salesByChannel.DOMICILIO?.count || 0} ventas
                            </span>
                          </div>
                        </div>
                      )}

                      {channelsVisibility.isPedidosYaVisible && (
                        <div className="p-2.5 rounded-lg bg-nx-surface border border-nx-border space-y-0.5">
                          <div className="flex items-center gap-1.5 text-red-700 dark:text-red-300 font-medium">
                            <DeviceMobile size={14} />
                            <span>PedidosYa</span>
                          </div>
                          <div className="flex items-baseline justify-between pt-1">
                            <span className="font-bold text-nx-ink font-mono">
                              {formatCurrency(reg.salesByChannel.PEDIDOSYA?.total || 0, currency)}
                            </span>
                            <span className="text-xs text-nx-ink-3">
                              {reg.salesByChannel.PEDIDOSYA?.count || 0} ventas
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Movimientos de Caja (Entradas / Salidas de dinero) */}
                {!isBlindDetail && (
                <div className="border border-nx-border rounded-xl overflow-hidden">
                  <div className="bg-nx-surface-2 px-3.5 py-2 border-b border-nx-border font-semibold text-nx-ink-2 text-xs flex justify-between">
                    <span>Movimientos de caja ({reg.movements?.length || 0})</span>
                    <span>Monto</span>
                  </div>

                  {(!reg.movements || reg.movements.length === 0) ? (
                    <div className="p-4 text-center text-nx-ink-3 text-xs">
                      No se registraron entradas ni salidas de efectivo en esta caja.
                    </div>
                  ) : (
                    <div className="divide-y divide-nx-border max-h-48 overflow-y-auto">
                      {reg.movements.map((mov) => {
                        const isIncome = mov.type === 'IN' || mov.type === 'INGRESO';
                        const isCreditPayment = mov.source === 'CREDIT_PAYMENT';
                        return (
                          <div key={mov.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                                  isIncome ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300' : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                }`}
                              >
                                {isIncome ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="font-medium text-nx-ink truncate">
                                    {mov.concept || (isIncome ? 'Entrada' : 'Salida')}
                                  </p>
                                  {isCreditPayment && (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800/60 shrink-0">
                                      Abono de cliente
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-nx-ink-3">{formatDateTime(mov.createdAt)}</p>
                              </div>
                            </div>
                            <span
                              className={`font-semibold font-mono shrink-0 ${
                                isIncome ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'
                              }`}
                            >
                              {isIncome ? '+' : '-'}{formatCurrency(mov.amount, mov.currency || currency)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                )}

                {/* Notas si existen */}
                {reg.notes && (
                  <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border text-xs">
                    <span className="font-semibold text-xs text-nx-ink-2 block">Notas de cierre:</span>
                    <p className="text-nx-ink-2 mt-0.5">{reg.notes}</p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer con reimpresión 80 mm y PDF carta para turnos cerrados */}
          <div className="px-5 py-3 border-t border-nx-border bg-nx-surface-2/50 space-y-2 shrink-0">
            {printErrorMsg && (
              <div
                role="alert"
                data-testid="history-print-error"
                className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200"
              >
                {printErrorMsg}
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2">
              {isClosed ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    data-testid="history-print-close-80-btn"
                    disabled={isPrinting80}
                    onClick={handlePrintReprint80}
                    className="min-h-[44px] px-4 py-2 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                  >
                    {isPrinting80 ? (
                      <CircleNotch size={15} className="animate-spin" />
                    ) : (
                      <Printer size={15} weight="bold" />
                    )}
                    <span>{isPrinting80 ? 'Imprimiendo…' : 'Imprimir en 80 mm'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="history-download-close-pdf-btn"
                    onClick={handleDownloadReprintPdf}
                    className="min-h-[44px] px-4 py-2 border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FilePdf size={15} weight="bold" />
                    <span>Descargar PDF (carta)</span>
                  </button>
                </div>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
