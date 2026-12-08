import React, { useState } from 'react';
import {
  X,
  CreditCard,
  Clock,
  WarningCircle,
  Coins,
  ArrowCounterClockwise,
  CheckCircle,
  Phone,
  IdentificationBadge,
} from '@phosphor-icons/react';
import { usePayableDetail, useVoidPayablePayment } from '../../hooks/useFinances';
import { formatCurrency } from '../../utils/formatters';
import { formatManaguaDate, formatManaguaDateTime } from '../../utils/dateManagua';

interface PayableDetailModalProps {
  payableId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onRegisterPayment: () => void;
  currency?: string;
}

export const PayableDetailModal: React.FC<PayableDetailModalProps> = ({
  payableId,
  isOpen,
  onClose,
  onRegisterPayment,
  currency = 'NIO',
}) => {
  const { data: payable, isLoading } = usePayableDetail(payableId, isOpen);
  const voidPaymentMutation = useVoidPayablePayment();

  const [voidingPaymentId, setVoidingPaymentId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState<string>('');
  const [voidError, setVoidError] = useState<string | null>(null);

  if (!isOpen || !payableId) return null;

  const handleVoidPayment = async (paymentId: string) => {
    if (!voidReason.trim()) {
      setVoidError('Debes indicar un motivo de anulación');
      return;
    }

    setVoidError(null);
    await voidPaymentMutation.mutateAsync({
      payableId,
      paymentId,
      dto: { reason: voidReason.trim() },
    });

    setVoidingPaymentId(null);
    setVoidReason('');
  };

  const getStatusBadge = () => {
    if (!payable) return null;
    if (payable.status === 'PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
          <CheckCircle size={13} weight="fill" />
          <span>Pagada</span>
        </span>
      );
    }
    if (payable.isOverdue) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
          <WarningCircle size={13} weight="fill" />
          <span>Vencida</span>
        </span>
      );
    }
    if (payable.status === 'PARTIALLY_PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
          <Clock size={13} weight="fill" />
          <span>Abonada parcialmente</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
        <Clock size={13} weight="fill" />
        <span>Pendiente</span>
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-nx-surface rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-scale-in">
        {/* Header */}
        <div className="px-6 py-4.5 border-b border-nx-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center">
              <CreditCard size={20} weight="duotone" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-sm text-nx-ink">
                  {payable?.invoiceNumber
                    ? `Factura ${payable.invoiceNumber}`
                    : `Cuenta por Pagar #${payableId.slice(-6)}`}
                </h3>
                {getStatusBadge()}
              </div>
              <p className="text-xs text-nx-ink-2">{payable?.supplier?.name}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading || !payable ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {/* Tarjetas de montos y fechas */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-nx-surface-2 rounded-xl border border-nx-border">
                  <span className="text-xs text-nx-ink-3 font-medium block">Total Original</span>
                  <span className="text-sm font-bold text-nx-ink block mt-0.5">
                    {formatCurrency(payable.originalAmount, currency)}
                  </span>
                </div>
                <div className="p-3 bg-nx-surface-2 rounded-xl border border-nx-border">
                  <span className="text-xs text-nx-ink-3 font-medium block">Total Abonado</span>
                  <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300 block mt-0.5">
                    {formatCurrency(payable.paidAmount, currency)}
                  </span>
                </div>
                <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/40 rounded-xl border border-emerald-100 dark:border-emerald-800/60">
                  <span className="text-xs text-emerald-800 dark:text-emerald-200 font-semibold block">
                    Saldo Pendiente
                  </span>
                  <span className="text-sm font-bold text-emerald-800 dark:text-emerald-200 block mt-0.5">
                    {formatCurrency(payable.balance, currency)}
                  </span>
                </div>
                <div className="p-3 bg-nx-surface-2 rounded-xl border border-nx-border">
                  <span className="text-xs text-nx-ink-3 font-medium block">Vencimiento</span>
                  <span
                    className={`text-xs font-bold block mt-0.5 ${
                      payable.isOverdue ? 'text-rose-600 dark:text-rose-300' : 'text-nx-ink'
                    }`}
                  >
                    {formatManaguaDate(payable.dueDate)}
                  </span>
                  <span className="text-xs text-nx-ink-3">
                    {payable.isOverdue
                      ? `${Math.abs(payable.daysToDue)} días vencida`
                      : `${payable.daysToDue} días restantes`}
                  </span>
                </div>
              </div>

              {/* Información de Proveedor y Compra */}
              <div className="p-4 rounded-xl bg-nx-surface-2/80 border border-nx-border text-xs space-y-2">
                <div className="font-semibold text-nx-ink flex items-center justify-between">
                  <span>Detalles del Proveedor</span>
                  <span className="text-nx-ink-3 font-normal">
                    Emisión: {formatManaguaDate(payable.purchaseDate)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-4 pt-1 text-nx-ink-2">
                  <div>
                    <span className="text-nx-ink-3 mr-1.5">Nombre:</span>
                    <span className="font-medium text-nx-ink">{payable.supplier.name}</span>
                  </div>
                  {payable.supplier.phone && (
                    <div className="flex items-center gap-1">
                      <Phone size={13} className="text-nx-ink-3" />
                      <span>{payable.supplier.phone}</span>
                    </div>
                  )}
                  {payable.supplier.taxId && (
                    <div className="flex items-center gap-1">
                      <IdentificationBadge size={13} className="text-nx-ink-3" />
                      <span>RUC: {payable.supplier.taxId}</span>
                    </div>
                  )}
                </div>
                {payable.notes && (
                  <p className="text-xs text-nx-ink-2 pt-1 italic">Notas: {payable.notes}</p>
                )}
              </div>

              {/* Items comprados si existen */}
              {payable.purchase?.items && payable.purchase.items.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                    Productos de la compra ({payable.purchase.items.length})
                  </h4>
                  <div className="border border-nx-border rounded-xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-nx-surface-2 text-nx-ink-3 border-b border-nx-border text-xs uppercase">
                        <tr>
                          <th className="px-3 py-2">Producto</th>
                          <th className="px-3 py-2 text-right">Cant.</th>
                          <th className="px-3 py-2 text-right">Costo Unit.</th>
                          <th className="px-3 py-2 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50 text-nx-ink-2">
                        {payable.purchase.items.map((item) => (
                          <tr key={item.id} className="hover:bg-nx-surface-2/50">
                            <td className="px-3 py-2 font-medium text-nx-ink">
                              {item.productName}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{item.quantity}</td>
                            <td className="px-3 py-2 text-right font-mono">
                              {formatCurrency(item.cost, currency)}
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-nx-ink font-mono">
                              {formatCurrency(item.subtotal, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Historial de Abonos */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                    Historial de Abonos ({payable.payments.length})
                  </h4>
                  {payable.balance > 0 && payable.status !== 'PAID' && (
                    <button
                      onClick={onRegisterPayment}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 transition-colors cursor-pointer"
                    >
                      <Coins size={14} weight="bold" />
                      <span>Registrar abono</span>
                    </button>
                  )}
                </div>

                {payable.payments.length === 0 ? (
                  <p className="text-xs text-nx-ink-3 italic py-4 text-center bg-nx-surface-2 rounded-xl">
                    No se han registrado abonos todavía para esta cuenta.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {payable.payments.map((p) => {
                      const isVoidingThis = voidingPaymentId === p.id;

                      return (
                        <div
                          key={p.id}
                          className={`p-3.5 rounded-xl border transition-all ${
                            p.isVoided
                              ? 'bg-rose-50/30 dark:bg-rose-950/40 border-rose-200/60 dark:border-rose-800/60 opacity-70'
                              : 'bg-nx-surface border-nx-border shadow-2xs'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm text-nx-ink font-mono">
                                  {formatCurrency(p.amount, currency)}
                                </span>
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-nx-surface-2 text-nx-ink-2">
                                  {p.paymentMethod}
                                </span>
                                {p.isVoided && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200">
                                    Anulado
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-nx-ink-3 mt-0.5">
                                {formatManaguaDateTime(p.paidAt)} • Registrado por:{' '}
                                <span className="text-nx-ink-2 font-medium">
                                  {p.paidBy?.name || 'Usuario'}
                                </span>
                              </p>
                              {p.notes && (
                                <p className="text-xs text-nx-ink-2 mt-1 italic">
                                  Ref: {p.notes}
                                </p>
                              )}
                              {p.isVoided && p.voidReason && (
                                <p className="text-xs text-rose-700 dark:text-rose-300 mt-1">
                                  Motivo anulación: {p.voidReason}
                                </p>
                              )}
                            </div>

                            {!p.isVoided && (
                              <div>
                                {isVoidingThis ? (
                                  <button
                                    onClick={() => setVoidingPaymentId(null)}
                                    className="text-xs text-nx-ink-2 hover:text-nx-ink"
                                  >
                                    Cancelar
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => {
                                      setVoidingPaymentId(p.id);
                                      setVoidReason('');
                                      setVoidError(null);
                                    }}
                                    className="p-1.5 text-nx-ink-3 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg transition-colors cursor-pointer text-xs flex items-center gap-1"
                                    title="Anular abono"
                                  >
                                    <ArrowCounterClockwise size={14} />
                                    <span>Anular</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Subformulario de confirmación de anulación */}
                          {isVoidingThis && (
                            <div className="mt-3 pt-3 border-t border-nx-border space-y-2">
                              <label className="block text-xs font-semibold text-nx-ink-2">
                                Motivo de anulación *
                              </label>
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={voidReason}
                                  onChange={(e) => {
                                    setVoidReason(e.target.value);
                                    setVoidError(null);
                                  }}
                                  placeholder="Ej: Monto ingresado por error"
                                  className="flex-1 h-9 px-3 rounded-lg border border-nx-border-strong text-xs bg-nx-surface focus:outline-none focus:border-rose-500"
                                />
                                <button
                                  type="button"
                                  disabled={voidPaymentMutation.isPending}
                                  onClick={() => handleVoidPayment(p.id)}
                                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg transition-colors disabled:opacity-50"
                                >
                                  {voidPaymentMutation.isPending ? 'Anulando...' : 'Confirmar'}
                                </button>
                              </div>
                              {voidError && (
                                <p className="text-xs text-rose-600 dark:text-rose-300 font-medium">{voidError}</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-nx-border flex items-center justify-between shrink-0 bg-nx-surface-2/50">
          <span className="text-xs text-nx-ink-3">
            {payable ? `ID: ${payable.id}` : ''}
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 rounded-xl transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
