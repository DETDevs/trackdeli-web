import React, { useState } from 'react';
import {
  X,
  Wallet,
  Clock,
  WarningCircle,
  Coins,
  CheckCircle,
  Phone,
  Receipt,
  User,
  CalendarBlank,
} from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useCreditAccountDetail } from '../../hooks/useFinances';
import { formatCurrency } from '../../utils/formatters';
import { formatManaguaDate, formatManaguaDateTime } from '../../utils/dateManagua';
import { RegisterCreditPaymentModal } from './RegisterCreditPaymentModal';

interface CreditAccountDetailModalProps {
  accountId: string | null;
  isOpen: boolean;
  onClose: () => void;
  currency?: string;
}

export const CreditAccountDetailModal: React.FC<CreditAccountDetailModalProps> = ({
  accountId,
  isOpen,
  onClose,
  currency = 'NIO',
}) => {
  const queryClient = useQueryClient();
  const { data: account, isLoading } = useCreditAccountDetail(accountId, isOpen);
  const [isRegisterPaymentOpen, setIsRegisterPaymentOpen] = useState(false);

  if (!isOpen || !accountId) return null;

  const handlePaymentSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ['pos', 'credit-accounts', accountId] });
    queryClient.invalidateQueries({ queryKey: ['pos', 'reports', 'credit-summary'] });
    queryClient.invalidateQueries({ queryKey: ['customers'] });
  };


  const getAccountStatusBadge = () => {
    if (!account) return null;
    if (account.status === 'PAID' || account.balance <= 0.005) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
          <CheckCircle size={13} weight="fill" />
          <span>Saldada</span>
        </span>
      );
    }
    if (account.status === 'OVERDUE' || new Date(account.dueDate) < new Date()) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
          <WarningCircle size={13} weight="fill" />
          <span>Vencida</span>
        </span>
      );
    }
    if (account.status === 'PARTIALLY_PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
          <Clock size={13} weight="fill" />
          <span>Abono parcial</span>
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

  const getInstallmentStatusBadge = (status: string, dueDate: string) => {
    const isOverdue = status === 'OVERDUE' || (new Date(dueDate) < new Date() && status !== 'PAID');
    if (status === 'PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
          <CheckCircle size={11} weight="fill" />
          <span>Pagada</span>
        </span>
      );
    }
    if (isOverdue) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
          <WarningCircle size={11} weight="fill" />
          <span>Vencida</span>
        </span>
      );
    }
    if (status === 'PARTIALLY_PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
          <Clock size={11} weight="fill" />
          <span>Parcial</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
        <Clock size={11} weight="regular" />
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
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
              <Wallet size={20} weight="duotone" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-nx-ink">
                  Cuenta por Cobrar {account?.sale?.invoiceNumber ? `• Factura ${account.sale.invoiceNumber}` : ''}
                </h3>
                {getAccountStatusBadge()}
              </div>
              <p className="text-xs text-nx-ink-3">
                {account ? `Cliente: ${account.customer.name}` : 'Cargando detalles...'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-8 h-8 border-2 border-nx-ink border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !account ? (
            <div className="text-center py-12 text-sm text-nx-ink-2">
              No se pudo cargar la información de la cuenta.
            </div>
          ) : (
            <>
              {/* Información del Cliente */}
              <div className="p-3.5 rounded-xl bg-nx-surface-2/80 border border-nx-border flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <User size={15} className="text-nx-ink-3" />
                  <span className="font-bold text-nx-ink">{account.customer.name}</span>
                  {account.customer.ruc && (
                    <span className="text-xs text-nx-ink-2">RUC: {account.customer.ruc}</span>
                  )}
                </div>
                {account.customer.phone && (
                  <div className="flex items-center gap-1.5 text-nx-ink-2">
                    <Phone size={14} className="text-nx-ink-3" />
                    <span>{account.customer.phone}</span>
                  </div>
                )}
                {account.frequency && (
                  <div className="flex items-center gap-1 text-purple-700 dark:text-purple-300 font-semibold bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded-md border border-purple-100 dark:border-purple-800/60 text-xs">
                    <CalendarBlank size={13} />
                    <span>Frecuencia: {account.frequency}</span>
                  </div>
                )}
              </div>

              {/* Desglose Financiero del Crédito */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-nx-ink-3 uppercase tracking-wider flex items-center gap-1.5">
                  <Coins size={14} weight="bold" />
                  <span>Desglose de la Operación de Crédito</span>
                </h4>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {/* Total Productos */}
                  <div className="p-3 rounded-xl bg-nx-surface-2/70 border border-nx-border space-y-0.5">
                    <span className="text-xs font-bold text-nx-ink-3 uppercase tracking-wider block">
                      Total Productos
                    </span>
                    <span className="text-sm font-bold text-nx-ink font-mono">
                      {formatCurrency(account.desglose.totalProductos, currency)}
                    </span>
                    <p className="text-xs text-nx-ink-3">Venta base de mercancía</p>
                  </div>

                  {/* Prima recibida */}
                  <div className="p-3 rounded-xl bg-nx-surface-2/70 border border-nx-border space-y-0.5">
                    <span className="text-xs font-bold text-nx-ink-3 uppercase tracking-wider block">
                      Prima (Enganche)
                    </span>
                    <span className="text-sm font-bold text-nx-ink-2 font-mono">
                      {formatCurrency(account.desglose.prima, currency)}
                    </span>
                    <p className="text-xs text-nx-ink-3">
                      {account.desglose.prima > 0 ? 'Abonada en la venta' : 'Sin prima inicial'}
                    </p>
                  </div>

                  {/* Monto fiado */}
                  <div className="p-3 rounded-xl bg-nx-surface-2/70 border border-nx-border space-y-0.5">
                    <span className="text-xs font-bold text-nx-ink-3 uppercase tracking-wider block">
                      Monto Fiado
                    </span>
                    <span className="text-sm font-bold text-blue-700 dark:text-blue-300 font-mono">
                      {formatCurrency(account.desglose.fiado, currency)}
                    </span>
                    <p className="text-xs text-nx-ink-3">Total fiado sin intereses</p>
                  </div>

                  {/* Interés aplicado */}
                  <div className="p-3 rounded-xl bg-nx-surface-2/70 border border-nx-border space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-nx-ink-3 uppercase tracking-wider block">
                        Interés
                      </span>
                      {account.desglose.interestRate > 0 && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200">
                          {account.desglose.interestType === 'FLAT' ? 'Flat' : 'Mensual'} {account.desglose.interestRate}%
                        </span>
                      )}
                    </div>
                    <span className="text-sm font-bold text-purple-700 dark:text-purple-300 font-mono">
                      {account.desglose.interestAmount > 0
                        ? `+${formatCurrency(account.desglose.interestAmount, currency)}`
                        : formatCurrency(0, currency)}
                    </span>
                    <p className="text-xs text-nx-ink-3">
                      {account.desglose.interestAmount > 0 ? 'Interés agregado' : 'Sin interés aplicado'}
                    </p>
                  </div>

                  {/* Total a pagar */}
                  <div className="p-3 rounded-xl bg-nx-surface-2/70 border border-nx-border space-y-0.5">
                    <span className="text-xs font-bold text-nx-ink-3 uppercase tracking-wider block">
                      Total a Pagar
                    </span>
                    <span className="text-sm font-bold text-nx-ink font-mono">
                      {formatCurrency(account.desglose.totalAPagar, currency)}
                    </span>
                    <p className="text-xs text-nx-ink-3">Capital + Interés</p>
                  </div>

                  {/* Saldo pendiente */}
                  <div className={`p-3 rounded-xl border space-y-0.5 ${
                    account.balance <= 0.005
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'
                      : 'bg-rose-50/60 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60'
                  }`}>
                    <span className="text-xs font-bold text-nx-ink-2 uppercase tracking-wider block">
                      Saldo Pendiente
                    </span>
                    <span className={`text-sm font-bold font-mono ${
                      account.balance <= 0.005 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                    }`}>
                      {formatCurrency(account.balance, currency)}
                    </span>
                    <p className="text-xs text-nx-ink-2">
                      {account.balance <= 0.005 ? 'Completamente pagada' : 'Por cobrar'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Plan de Pagos / Tabla de Cuotas */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-nx-ink-3 uppercase tracking-wider flex items-center gap-1.5">
                    <CalendarBlank size={14} weight="bold" />
                    <span>Plan de Pagos ({account.installments.length} {account.installments.length === 1 ? 'cuota' : 'cuotas'})</span>
                  </h4>
                  {account.installments.length === 1 && (
                    <span className="text-xs text-nx-ink-3 italic">Pago único</span>
                  )}
                </div>

                <div className="border border-nx-border rounded-xl overflow-x-auto shadow-2xs">
                  <table className="w-full text-left text-xs min-w-[500px]">
                    <thead className="bg-nx-surface-2/80 text-nx-ink-2 border-b border-nx-border text-xs uppercase tracking-wider font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">Cuota</th>
                        <th className="py-2.5 px-3">Vencimiento</th>
                        <th className="py-2.5 px-3 text-right">Monto</th>
                        <th className="py-2.5 px-3 text-right">Abonado</th>
                        <th className="py-2.5 px-3 text-right">Saldo</th>
                        <th className="py-2.5 px-3 text-center">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nx-border">
                      {account.installments.map((inst) => {
                        const instBalance = Math.max(0, Math.round((inst.amount - inst.paidAmount) * 100) / 100);
                        return (
                          <tr key={inst.id} className="hover:bg-nx-surface-2/50 transition-colors">
                            <td className="py-2.5 px-3 font-semibold text-nx-ink">
                              #{inst.installmentNumber}
                              {account.installments.length > 1 && (
                                <span className="text-nx-ink-3 font-normal text-xs ml-1">
                                  de {account.installments.length}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-nx-ink-2 font-medium whitespace-nowrap">
                              {formatManaguaDate(inst.dueDate)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-medium text-nx-ink whitespace-nowrap">
                              {formatCurrency(inst.amount, currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-300 font-medium whitespace-nowrap">
                              {formatCurrency(inst.paidAmount, currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-nx-ink whitespace-nowrap">
                              {formatCurrency(instBalance, currency)}
                            </td>
                            <td className="py-2.5 px-3 text-center whitespace-nowrap">
                              {getInstallmentStatusBadge(inst.status, inst.dueDate)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Historial de Abonos Recibidos */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-nx-ink-3 uppercase tracking-wider flex items-center gap-1.5">
                  <Receipt size={14} weight="bold" />
                  <span>Historial de Abonos Recibidos ({account.payments?.length || 0})</span>
                </h4>

                {(!account.payments || account.payments.length === 0) ? (
                  <div className="p-4 rounded-xl bg-nx-surface-2 border border-nx-border text-center text-xs text-nx-ink-3 italic">
                    No se han registrado abonos para esta cuenta.
                  </div>
                ) : (
                  <div className="border border-nx-border rounded-xl overflow-x-auto shadow-2xs">
                    <table className="w-full text-left text-xs min-w-[500px]">
                      <thead className="bg-nx-surface-2/80 text-nx-ink-2 border-b border-nx-border text-xs uppercase tracking-wider font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Fecha y Hora</th>
                          <th className="py-2.5 px-3 text-right">Monto</th>
                          <th className="py-2.5 px-3 text-right">Capital</th>
                          <th className="py-2.5 px-3 text-right">Interés</th>
                          <th className="py-2.5 px-3">Método</th>
                          <th className="py-2.5 px-3">Recibido por</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nx-border">
                        {account.payments.map((payment) => (
                          <tr key={payment.id} className="hover:bg-nx-surface-2/50 transition-colors">
                            <td className="py-2.5 px-3 text-nx-ink-2 whitespace-nowrap">
                              {formatManaguaDateTime(payment.receivedAt)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                              {formatCurrency(payment.amount, currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-nx-ink-2 whitespace-nowrap">
                              {formatCurrency(payment.principalPortion ?? payment.amount, currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-purple-700 dark:text-purple-300 whitespace-nowrap">
                              {payment.interestPortion > 0
                                ? `+${formatCurrency(payment.interestPortion, currency)}`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-nx-ink-2 whitespace-nowrap">
                              <span className="px-1.5 py-0.5 rounded bg-nx-surface-2 text-xs font-semibold text-nx-ink-2">
                                {payment.paymentMethod}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-nx-ink-2 truncate max-w-[120px]">
                              {payment.receivedByUser?.name || 'Cajero'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-nx-surface-2 border-t border-nx-border flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div>
            {account && account.balance > 0.005 ? (
              <button
                type="button"
                onClick={() => setIsRegisterPaymentOpen(true)}
                className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
              >
                <Coins size={16} weight="bold" />
                <span>Registrar abono</span>
              </button>
            ) : (
              <span className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1">
                <CheckCircle size={14} weight="fill" />
                <span>Cuenta liquidada</span>
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="h-11 px-5 text-xs font-semibold text-nx-ink-2 bg-nx-surface border border-nx-border-strong hover:bg-nx-surface-2 rounded-xl transition-colors cursor-pointer shadow-2xs flex items-center justify-center"
          >
            Cerrar
          </button>
        </div>
      </div>

      {/* Modal de Registro de Abono */}
      {account && (
        <RegisterCreditPaymentModal
          isOpen={isRegisterPaymentOpen}
          onClose={() => setIsRegisterPaymentOpen(false)}
          account={{
            id: account.id,
            invoiceNumber: account.sale?.invoiceNumber || undefined,
            sale: account.sale?.invoiceNumber ? { invoiceNumber: account.sale.invoiceNumber } : undefined,
            customer: account.customer,
            balance: account.balance,
            originalAmount: account.originalAmount,
            installments: account.installments,
          }}
          onSuccess={handlePaymentSuccess}
          currency={currency}
        />
      )}
    </div>
  );
};
