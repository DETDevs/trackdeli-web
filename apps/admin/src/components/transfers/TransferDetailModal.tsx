import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  X,
  ArrowsLeftRight,
  CheckCircle,
  Prohibit,
  WarningCircle,
  CircleNotch,
  ArrowRight,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  getPosTransferById,
  receivePosTransfer,
  cancelPosTransfer,
  type StockTransfer,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { formatManaguaDateTime } from '../../utils/dateManagua';
import { formatQuantity } from '../../utils/formatters';
import { extractApiErrorMessage } from '../../utils/productCost';
import { getTransferStatusMeta } from './transferHelpers';

interface TransferDetailModalProps {
  isOpen: boolean;
  transferId: string | null;
  onClose: () => void;
  onUpdated: () => void;
}

interface ReceiveLineDraft {
  qtyInput: string;
  diffReason: string;
}

export const TransferDetailModal: React.FC<TransferDetailModalProps> = ({
  isOpen,
  transferId,
  onClose,
  onUpdated,
}) => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const [mode, setMode] = useState<'view' | 'receive' | 'cancel'>('view');
  const [receiveDrafts, setReceiveDrafts] = useState<Record<string, ReceiveLineDraft>>({});
  const [receiveNotes, setReceiveNotes] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    data: transfer,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery<StockTransfer>({
    queryKey: ['pos', 'transfers', 'detail', transferId],
    queryFn: () => getPosTransferById(transferId!),
    enabled: isOpen && Boolean(transferId),
    staleTime: 5000,
  });

  useEffect(() => {
    if (!isOpen) {
      setMode('view');
      setActionError(null);
      setReceiveNotes('');
      setCancelReason('');
      setReceiveDrafts({});
    }
  }, [isOpen, transferId]);

  useEffect(() => {
    if (transfer?.items && mode === 'receive') {
      const next: Record<string, ReceiveLineDraft> = {};
      for (const it of transfer.items) {
        next[it.id] = {
          qtyInput: String(it.qtySent),
          diffReason: '',
        };
      }
      setReceiveDrafts(next);
      setReceiveNotes('');
      setActionError(null);
    }
  }, [transfer?.id, mode]);

  const isInTransit = transfer?.status === 'IN_TRANSIT';
  const isDestination = Boolean(
    transfer && user?.businessId && transfer.toBusinessId === user.businessId,
  );
  const isOrigin = Boolean(
    transfer && user?.businessId && transfer.fromBusinessId === user.businessId,
  );
  const canReceive = Boolean(isInTransit && isDestination);
  const canCancel = Boolean(isInTransit && isOrigin);

  const receiveValidation = useMemo(() => {
    if (mode !== 'receive' || !transfer?.items?.length) {
      return { valid: false, lineErrors: {} as Record<string, string> };
    }
    const lineErrors: Record<string, string> = {};
    let valid = true;

    for (const it of transfer.items) {
      const draft = receiveDrafts[it.id];
      const raw = (draft?.qtyInput ?? '').trim().replace(',', '.');
      const qty = raw === '' ? NaN : Number(raw);

      if (!Number.isFinite(qty) || qty < 0) {
        lineErrors[it.id] = 'Indicá una cantidad válida (0 o mayor).';
        valid = false;
      } else if (qty > it.qtySent) {
        lineErrors[it.id] = `No puede ser mayor a lo enviado (${it.qtySent}).`;
        valid = false;
      } else if (qty < it.qtySent && !(draft?.diffReason || '').trim()) {
        lineErrors[it.id] = 'Indicá el motivo de la diferencia.';
        valid = false;
      }
    }

    return { valid, lineErrors };
  }, [mode, transfer?.items, receiveDrafts]);

  if (!isOpen || !transferId) return null;

  const statusMeta = getTransferStatusMeta(transfer?.status);
  const items = transfer?.items || [];

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transfer || !receiveValidation.valid) return;

    setIsSubmitting(true);
    setActionError(null);
    try {
      await receivePosTransfer(transfer.id, {
        ...(receiveNotes.trim() ? { receiveNotes: receiveNotes.trim() } : {}),
        items: items.map((it) => {
          const draft = receiveDrafts[it.id];
          const qtyReceived = Number((draft?.qtyInput ?? '0').replace(',', '.'));
          const diffReason = (draft?.diffReason || '').trim();
          return {
            itemId: it.id,
            qtyReceived,
            ...(qtyReceived < it.qtySent && diffReason ? { diffReason } : {}),
          };
        }),
      });
      toast.success('Traslado recibido');
      setMode('view');
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['pos', 'transfers'] });
      onUpdated();
    } catch (err: any) {
      setActionError(extractApiErrorMessage(err, 'No se pudo confirmar la recepción.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transfer || !cancelReason.trim()) return;

    setIsSubmitting(true);
    setActionError(null);
    try {
      await cancelPosTransfer(transfer.id, {
        cancelReason: cancelReason.trim(),
      });
      toast.success('Traslado anulado');
      setMode('view');
      setCancelReason('');
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['pos', 'transfers'] });
      onUpdated();
    } catch (err: any) {
      setActionError(extractApiErrorMessage(err, 'No se pudo anular el traslado.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-nx-surface rounded-2xl shadow-2xl border border-nx-border-strong overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-nx-border flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-800/60 flex items-center justify-center text-purple-700 dark:text-purple-300 shrink-0">
              <ArrowsLeftRight size={19} weight="bold" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-nx-ink font-mono">
                  {transfer?.transferNumber || 'Detalle del traslado'}
                </h2>
                {transfer && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusMeta.badgeClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                    {statusMeta.label}
                  </span>
                )}
              </div>
              {transfer && (
                <p className="text-xs text-nx-ink-2 flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <span className="font-medium text-nx-ink">
                    {transfer.fromBusinessName || 'Sucursal origen'}
                  </span>
                  <ArrowRight size={12} weight="bold" className="text-nx-ink-3" />
                  <span className="font-medium text-nx-ink">
                    {transfer.toBusinessName || 'Sucursal destino'}
                  </span>
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-xl text-nx-ink-2 hover:bg-nx-surface-2 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {isLoading ? (
            <div className="py-12 text-center text-nx-ink-2 flex items-center justify-center gap-2">
              <CircleNotch size={18} className="animate-spin text-purple-600 dark:text-purple-300" />
              <span>Cargando detalle del traslado...</span>
            </div>
          ) : loadError || !transfer ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 flex items-start gap-2">
              <WarningCircle size={18} className="shrink-0 mt-0.5 text-red-600 dark:text-red-300" />
              <span>
                {extractApiErrorMessage(loadError, 'No se pudo cargar el detalle del traslado.')}
              </span>
            </div>
          ) : (
            <>
              {actionError && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 flex items-start gap-2">
                  <WarningCircle size={18} weight="fill" className="text-red-600 dark:text-red-300 shrink-0 mt-0.5" />
                  <span className="font-medium">{actionError}</span>
                </div>
              )}

              {/* Cabecera */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border">
                  <span className="text-nx-ink-2 block">Enviado por</span>
                  <span className="font-semibold text-nx-ink block mt-0.5">
                    {transfer.sentByName || '—'}
                  </span>
                  <span className="text-nx-ink-2 block">
                    {formatManaguaDateTime(transfer.sentAt)}
                  </span>
                </div>

                {transfer.receivedAt && (
                  <div className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60">
                    <span className="text-emerald-800 dark:text-emerald-200 block">Recibido por</span>
                    <span className="font-semibold text-nx-ink block mt-0.5">
                      {transfer.receivedByName || '—'}
                    </span>
                    <span className="text-nx-ink-2 block">
                      {formatManaguaDateTime(transfer.receivedAt)}
                    </span>
                  </div>
                )}

                {transfer.cancelledAt && (
                  <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong">
                    <span className="text-nx-ink-2 block">Anulado por</span>
                    <span className="font-semibold text-nx-ink block mt-0.5">
                      {transfer.cancelledByName || '—'}
                    </span>
                    <span className="text-nx-ink-2 block">
                      {formatManaguaDateTime(transfer.cancelledAt)}
                    </span>
                  </div>
                )}
              </div>

              {(transfer.notes || transfer.receiveNotes || transfer.cancelReason) && (
                <div className="space-y-2">
                  {transfer.notes && (
                    <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-nx-ink">
                      <span className="font-semibold text-nx-ink">Notas de envío: </span>
                      {transfer.notes}
                    </div>
                  )}
                  {transfer.receiveNotes && (
                    <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200">
                      <span className="font-semibold">Notas de recepción: </span>
                      {transfer.receiveNotes}
                    </div>
                  )}
                  {transfer.cancelReason && (
                    <div className="p-3 rounded-xl bg-red-50/70 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200">
                      <span className="font-semibold">Motivo de anulación: </span>
                      {transfer.cancelReason}
                    </div>
                  )}
                </div>
              )}

              {/* Modo ANULAR */}
              {mode === 'cancel' && canCancel && (
                <form
                  id="cancel-transfer-form"
                  onSubmit={handleConfirmCancel}
                  className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 space-y-3"
                >
                  <div className="flex items-start gap-2 text-red-950 dark:text-red-200">
                    <WarningCircle size={18} weight="fill" className="text-red-600 dark:text-red-300 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Anular traslado {transfer.transferNumber}</p>
                      <p className="text-xs text-red-900 dark:text-red-200 mt-0.5">
                        El stock vuelve a esta sucursal. Esta acción no se puede deshacer.
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-red-950 dark:text-red-200 mb-1">
                      Motivo de anulación <span className="text-red-600 dark:text-red-300">*</span>
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      required
                      value={cancelReason}
                      onChange={(e) => {
                        setCancelReason(e.target.value);
                        setActionError(null);
                      }}
                      placeholder="Ej. Error en la sucursal destino o pedido cancelado..."
                      className="w-full px-3 py-2 rounded-xl border border-red-300 dark:border-red-800/60 bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-red-600 resize-none"
                    />
                  </div>
                </form>
              )}

              {/* Líneas (vista normal o recepción editable) */}
              {mode === 'receive' && canReceive ? (
                <form
                  id="receive-transfer-form"
                  onSubmit={handleConfirmReceive}
                  className="space-y-3"
                >
                  <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60 text-purple-950 dark:text-purple-200">
                    Confirmá la cantidad recibida por línea. Si recibiste menos de lo enviado, debés indicar el motivo de la diferencia.
                  </div>

                  <div className="space-y-2.5">
                    {items.map((it) => {
                      const draft = receiveDrafts[it.id] || {
                        qtyInput: String(it.qtySent),
                        diffReason: '',
                      };
                      const parsedQty = Number(draft.qtyInput.replace(',', '.'));
                      const isLess =
                        draft.qtyInput.trim() !== '' &&
                        Number.isFinite(parsedQty) &&
                        parsedQty >= 0 &&
                        parsedQty < it.qtySent;
                      const lineErr = receiveValidation.lineErrors[it.id];

                      return (
                        <div
                          key={it.id}
                          className="p-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-semibold text-nx-ink">
                                {it.productNameSnapshot}
                              </p>
                              <p className="text-xs text-nx-ink-2">
                                Enviado:{' '}
                                <strong className="font-mono text-nx-ink">
                                  {formatQuantity(it.qtySent, it.unitSnapshot)}
                                </strong>
                              </p>
                            </div>
                            <div className="w-36">
                              <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                                Cantidad recibida
                              </label>
                              <input
                                type="number"
                                min="0"
                                max={it.qtySent}
                                step="any"
                                required
                                value={draft.qtyInput}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setReceiveDrafts((prev) => ({
                                    ...prev,
                                    [it.id]: {
                                      ...(prev[it.id] || { diffReason: '' }),
                                      qtyInput: val,
                                    },
                                  }));
                                  setActionError(null);
                                }}
                                aria-label={`Cantidad recibida de ${it.productNameSnapshot}`}
                                className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                              />
                            </div>
                          </div>

                          {isLess && (
                            <div>
                              <label className="block text-xs font-semibold text-amber-950 dark:text-amber-200 mb-1">
                                Motivo de diferencia <span className="text-red-600 dark:text-red-300">*</span>
                              </label>
                              <input
                                type="text"
                                maxLength={500}
                                required
                                value={draft.diffReason}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setReceiveDrafts((prev) => ({
                                    ...prev,
                                    [it.id]: {
                                      ...(prev[it.id] || { qtyInput: String(it.qtySent) }),
                                      diffReason: val,
                                    },
                                  }));
                                  setActionError(null);
                                }}
                                placeholder="Ej. Llegaron 2 unidades dañadas en transporte"
                                className="w-full h-10 px-3 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50/30 dark:bg-amber-950/40 text-xs text-nx-ink focus:outline-none focus:border-purple-600 focus:bg-nx-surface"
                              />
                            </div>
                          )}

                          {lineErr && (
                            <p className="text-xs text-red-700 dark:text-red-300 font-medium">{lineErr}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-nx-ink mb-1">
                      Notas de recepción <span className="font-normal text-nx-ink-2">(opcional)</span>
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={receiveNotes}
                      onChange={(e) => setReceiveNotes(e.target.value)}
                      placeholder="Observaciones al recibir la mercancía..."
                      className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600 resize-none"
                    />
                  </div>
                </form>
              ) : (
                <div className="rounded-xl border border-nx-border-strong overflow-x-auto">
                  <table className="w-full text-left text-xs text-nx-ink-2">
                    <thead className="bg-nx-surface-2 border-b border-nx-border-strong font-semibold text-nx-ink-2">
                      <tr>
                        <th className="py-2.5 px-3">Producto</th>
                        <th className="py-2.5 px-3 text-right">Enviado</th>
                        <th className="py-2.5 px-3 text-right">Recibido</th>
                        <th className="py-2.5 px-3 text-right">Diferencia</th>
                        <th className="py-2.5 px-3">Motivo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nx-border">
                      {items.map((it) => (
                        <tr key={it.id} className="hover:bg-nx-surface-2/70">
                          <td className="py-2.5 px-3 font-semibold text-nx-ink">
                            {it.productNameSnapshot}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                            {formatQuantity(it.qtySent, it.unitSnapshot)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                            {it.qtyReceived !== null
                              ? formatQuantity(it.qtyReceived, it.unitSnapshot)
                              : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono whitespace-nowrap ${
                              it.qtyDiff && it.qtyDiff > 0
                                ? 'font-bold text-orange-800 dark:text-orange-200'
                                : 'text-nx-ink-2'
                            }`}
                          >
                            {it.qtyDiff !== null
                              ? formatQuantity(it.qtyDiff, it.unitSnapshot)
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-nx-ink-2">
                            {it.diffReason || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-nx-border bg-nx-surface-2/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            {mode === 'view' && canCancel && (
              <button
                type="button"
                onClick={() => {
                  setMode('cancel');
                  setActionError(null);
                }}
                className="min-h-[40px] px-3.5 rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-800 dark:text-red-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Prohibit size={15} weight="bold" />
                <span>Anular traslado</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {mode === 'receive' ? (
              <>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setMode('view');
                    setActionError(null);
                  }}
                  className="min-h-[40px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  form="receive-transfer-form"
                  disabled={isSubmitting || !receiveValidation.valid}
                  className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting && <CircleNotch size={14} className="animate-spin" />}
                  <span>{isSubmitting ? 'Confirmando...' : 'Confirmar recepción'}</span>
                </button>
              </>
            ) : mode === 'cancel' ? (
              <>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setMode('view');
                    setActionError(null);
                  }}
                  className="min-h-[40px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  form="cancel-transfer-form"
                  disabled={isSubmitting || !cancelReason.trim()}
                  className="min-h-[40px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting && <CircleNotch size={14} className="animate-spin" />}
                  <span>{isSubmitting ? 'Anulando...' : 'Confirmar anulación'}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
                >
                  Cerrar
                </button>
                {canReceive && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('receive');
                      setActionError(null);
                    }}
                    className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle size={15} weight="bold" />
                    <span>Recibir traslado</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
