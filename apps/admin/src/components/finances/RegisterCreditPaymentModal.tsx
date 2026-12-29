import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  X,
  Coins,
  WarningCircle,
  CircleNotch,
  CashRegister,
} from '@phosphor-icons/react';
import { getCashRegisterStatus, registerCreditPayment } from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { getStoredWebDeviceHeaders } from '../../hooks/usePosWebDevice';
import { formatCurrency } from '../../utils/formatters';
import { formatManaguaDate } from '../../utils/dateManagua';
import { CreditPaymentReceiptModal } from './CreditPaymentReceiptModal';
import { type CreditAbonoPrintData } from '../../utils/receiptPdf';

interface InstallmentInfo {
  id?: string;
  installmentNumber: number;
  amount: number;
  paidAmount?: number;
  dueDate: string;
  status: string;
}

export interface CreditAccountForPayment {
  id: string;
  invoiceNumber?: string;
  sale?: { invoiceNumber?: string };
  customer: {
    id?: string;
    name: string;
    phone?: string | null;
  };
  balance: number;
  originalAmount?: number;
  installments?: InstallmentInfo[];
}

interface RegisterCreditPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  account: CreditAccountForPayment | null;
  onSuccess: (payment: any, updatedAccount: any) => void;
  currency?: string;
}

export const RegisterCreditPaymentModal: React.FC<RegisterCreditPaymentModalProps> = ({
  isOpen,
  onClose,
  account,
  onSuccess,
  currency = 'NIO',
}) => {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();

  const [amountStr, setAmountStr] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('EFECTIVO');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // #463c: Estado de caja abierta para abonos en efectivo
  // 'loading' = consultando; 'open' = caja abierta; 'closed' = sin caja (incluye 403); 'unknown' = error no-403 (decide el API)
  const [shiftCheckState, setShiftCheckState] = useState<'loading' | 'open' | 'closed' | 'unknown'>('loading');
  const [addToCurrentShift, setAddToCurrentShift] = useState<boolean>(false);

  // Recibo de abono post-éxito
  const [receiptData, setReceiptData] = useState<CreditAbonoPrintData | null>(null);

  // Clave de idempotencia única por payload de abono (se conserva en reintentos idénticos y rota si cambian los datos)
  const idempotencyKeyRef = useRef<string>('');
  const idempotencySigRef = useRef<string>('');

  const checkCurrentShift = useCallback(
    async (signal?: { cancelled: boolean }) => {
      setShiftCheckState('loading');
      try {
        const res = await getCashRegisterStatus(undefined, getStoredWebDeviceHeaders(user?.businessId));
        if (signal?.cancelled) return;
        if (res?.isOpen) {
          setShiftCheckState('open');
          setAddToCurrentShift(true);
        } else {
          setShiftCheckState('closed');
          setAddToCurrentShift(false);
        }
      } catch (err: any) {
        if (signal?.cancelled) return;
        const status = err?.response?.status;
        if (status === 403) {
          // 403 cuenta como sin caja abierta
          setShiftCheckState('closed');
          setAddToCurrentShift(false);
        } else {
          // Si no se pudo consultar por otro motivo, queda marcada y decide el API (409)
          setShiftCheckState('unknown');
          setAddToCurrentShift(true);
        }
      }
    },
    [user?.businessId],
  );

  useEffect(() => {
    if (!isOpen || !account) {
      idempotencyKeyRef.current = '';
      idempotencySigRef.current = '';
      setAmountStr('');
      setPaymentMethod('EFECTIVO');
      setNotes('');
      setErrorMsg(null);
      setShiftCheckState('loading');
      setAddToCurrentShift(false);
      return;
    }

    const signal = { cancelled: false };
    void checkCurrentShift(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [isOpen, account?.id, checkCurrentShift]);

  const now = new Date();
  const accBalance = Number(account?.balance || 0);

  // Cálculos de cuotas pendientes y vencidas
  const processedInstallments = useMemo(
    () =>
      (account?.installments || []).map((inst) => {
        const amount = Number(inst.amount || 0);
        const paid = Number(inst.paidAmount || 0);
        const pending = Math.max(0, Number((amount - paid).toFixed(2)));
        const isPaid = inst.status === 'PAID' || pending <= 0.005;
        const isOverdue = inst.status === 'OVERDUE' || (new Date(inst.dueDate) < now && !isPaid);

        return {
          ...inst,
          amount,
          paid,
          pending,
          isPaid,
          isOverdue,
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [account?.installments, account?.id],
  );

  // Vencido a hoy: suma de cuotas vencidas
  const todayOverdue = processedInstallments
    .filter((inst) => !inst.isPaid && inst.isOverdue)
    .reduce((sum, inst) => sum + inst.pending, 0);

  // Próxima cuota: pendiente de la primera cuota no saldada
  const nextInstallment = processedInstallments.find((inst) => !inst.isPaid && inst.pending > 0);
  const nextInstallmentAmount = nextInstallment ? nextInstallment.pending : 0;

  const numericAmount = parseFloat(amountStr) || 0;
  const isAmountValid = numericAmount > 0 && numericAmount <= accBalance + 0.01;
  const isCashMethod = paymentMethod === 'EFECTIVO';
  const isCheckingShiftForCash = isCashMethod && shiftCheckState === 'loading';

  // Vista previa FIFO de cuotas cubiertas
  const paymentPreview = useMemo(() => {
    if (!account || numericAmount <= 0 || numericAmount > accBalance + 0.01) return null;
    let remaining = numericAmount;
    const coveredParts: string[] = [];

    const sorted = [...processedInstallments]
      .filter((inst) => !inst.isPaid && inst.pending > 0)
      .sort((a, b) => a.installmentNumber - b.installmentNumber);

    for (const inst of sorted) {
      if (remaining <= 0) break;
      if (remaining >= inst.pending) {
        coveredParts.push(`Cuota ${inst.installmentNumber} completa`);
        remaining -= inst.pending;
      } else {
        const newPaid = inst.paid + remaining;
        coveredParts.push(
          `Cuota ${inst.installmentNumber} parcial (${formatCurrency(newPaid, currency)} de ${formatCurrency(inst.amount, currency)})`
        );
        remaining = 0;
      }
    }
    return coveredParts.join(', ');
  }, [account, numericAmount, processedInstallments, accBalance, currency]);

  if (!isOpen || !account) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isCheckingShiftForCash) return;

    if (!isAmountValid) {
      if (numericAmount <= 0) {
        setErrorMsg('El monto a abonar debe ser mayor a 0');
      } else {
        setErrorMsg(`El monto (${formatCurrency(numericAmount, currency)}) no puede superar el saldo pendiente (${formatCurrency(accBalance, currency)})`);
      }
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    const roundedAmount = Math.round(numericAmount * 100) / 100;
    const trimmedNotes = notes.trim() || undefined;
    const effectiveAddToShift = isCashMethod ? addToCurrentShift : undefined;
    const payloadSig = JSON.stringify({
      accountId: account.id,
      amount: roundedAmount,
      paymentMethod,
      notes: trimmedNotes ?? null,
      addToCurrentShift: effectiveAddToShift ?? null,
    });

    if (!idempotencyKeyRef.current || idempotencySigRef.current !== payloadSig) {
      idempotencyKeyRef.current = window.crypto?.randomUUID
        ? window.crypto.randomUUID()
        : `abono-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      idempotencySigRef.current = payloadSig;
    }
    const idempotencyKey = idempotencyKeyRef.current;

    try {
      const response = await registerCreditPayment(
        account.id,
        {
          amount: roundedAmount,
          paymentMethod,
          notes: trimmedNotes,
          ...(isCashMethod ? { addToCurrentShift } : {}),
        },
        undefined,
        {
          'Idempotency-Key': idempotencyKey,
        }
      );

      const updatedAccount = response.account;
      const payment = response.payment;

      setIsSubmitting(false);
      idempotencyKeyRef.current = '';
      idempotencySigRef.current = '';

      if (effectiveAddToShift) {
        queryClient.invalidateQueries({ queryKey: ['pos', 'cash-register', 'status'] });
        queryClient.invalidateQueries({ queryKey: ['pos', 'cash-registers', 'open-list'] });
        queryClient.invalidateQueries({ queryKey: ['backoffice'] });
      }

      onSuccess(payment, updatedAccount);

      // Preparar recibo
      const invoiceNumber = account.sale?.invoiceNumber || account.invoiceNumber;
      setReceiptData({
        paymentNumber: payment?.id?.slice(-6) || `AB-${Date.now().toString().slice(-6)}`,
        invoiceNumber,
        receivedAt: payment?.receivedAt || new Date().toISOString(),
        customerName: account.customer.name,
        customerPhone: account.customer.phone || undefined,
        amount: numericAmount,
        paymentMethod,
        notes: trimmedNotes,
        previousBalance: accBalance,
        newBalance: updatedAccount?.balance !== undefined ? updatedAccount.balance : Math.max(0, accBalance - numericAmount),
        cashierName: user?.name || undefined,
        installmentsSummary: paymentPreview || undefined,
      });
    } catch (err: any) {
      setIsSubmitting(false);
      const errData = err?.response?.data;
      const errCode = errData?.code || errData?.message?.code;
      const status = err?.response?.status;

      if (
        status === 409 &&
        (errCode === 'NO_OPEN_SHIFT' || errCode === 'NO_OPEN_CASH_REGISTER')
      ) {
        // Si estábamos en estado 'open' o 'unknown', intentar refrescar el estado real de caja;
        // si sigue sin responder, mantener habilitada la casilla para que pueda desmarcarla manualmente.
        try {
          const refreshed = await getCashRegisterStatus(
            undefined,
            getStoredWebDeviceHeaders(user?.businessId),
          );
          if (!refreshed?.isOpen) {
            setShiftCheckState('closed');
            setAddToCurrentShift(false);
            setErrorMsg(
              'No tenés una caja abierta para ingresar este abono en efectivo. La casilla quedó desmarcada: tocá "Confirmar abono" para registrarlo sin caja, o abrí tu turno primero.',
            );
            return;
          }
        } catch (refreshErr: any) {
          if (refreshErr?.response?.status === 403) {
            setShiftCheckState('closed');
            setAddToCurrentShift(false);
            setErrorMsg(
              'No tenés una caja abierta para ingresar este abono en efectivo. La casilla quedó desmarcada: tocá "Confirmar abono" para registrarlo sin caja, o abrí tu turno primero.',
            );
            return;
          }
          setShiftCheckState('unknown');
        }
        setErrorMsg(
          'No tenés una caja abierta para ingresar este abono en efectivo. Desmarcá "El efectivo entra a mi caja" para registrarlo sin caja, o abrí tu turno primero.',
        );
        return;
      }

      const msg = errData?.message?.message || errData?.message || 'Error al registrar el abono';
      setErrorMsg(typeof msg === 'string' ? msg : 'Error al registrar el abono');
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 select-none animate-in fade-in duration-200">
        <div className="bg-nx-surface rounded-t-3xl sm:rounded-3xl border border-nx-border-strong w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-nx-border flex items-center justify-between bg-emerald-50/60 dark:bg-emerald-950/40">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
                <Coins size={22} weight="bold" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-nx-ink">
                  Registrar abono a crédito
                </h3>
                <p className="text-xs text-emerald-800 dark:text-emerald-200">
                  Cliente: <span className="font-semibold">{account.customer.name}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-11 h-11 rounded-xl hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-nx-ink-2 hover:text-nx-ink flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={20} weight="bold" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
            {errorMsg && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                <WarningCircle size={18} weight="fill" className="text-rose-600 dark:text-rose-300 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Resumen del crédito */}
            <div className="p-3.5 rounded-2xl bg-nx-surface-2 border border-nx-border space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-nx-ink-2">Saldo pendiente</span>
                <span className="text-lg font-bold text-nx-ink font-mono">
                  {formatCurrency(accBalance, currency)}
                </span>
              </div>

              {todayOverdue > 0 && (
                <div className="flex items-center justify-between text-rose-700 dark:text-rose-300 font-semibold text-xs pt-1 border-t border-nx-border-strong">
                  <span>Monto vencido a hoy:</span>
                  <span className="font-mono font-bold">{formatCurrency(todayOverdue, currency)}</span>
                </div>
              )}

              {nextInstallment && (
                <div className="flex items-center justify-between text-xs text-nx-ink-2 pt-1 border-t border-nx-border-strong">
                  <span>
                    Próxima cuota (#{nextInstallment.installmentNumber} · {formatManaguaDate(nextInstallment.dueDate)}):
                  </span>
                  <span className="font-mono font-bold text-nx-ink">
                    {formatCurrency(nextInstallment.pending, currency)}
                  </span>
                </div>
              )}
            </div>

            {/* Botones de sugerencia rápida */}
            <div className="space-y-1">
              <span className="text-xs font-bold text-nx-ink-2 uppercase tracking-wider block">
                Monto sugerido
              </span>
              <div className="flex flex-wrap gap-2">
                {nextInstallmentAmount > 0 && nextInstallmentAmount !== accBalance && (
                  <button
                    type="button"
                    onClick={() => setAmountStr(nextInstallmentAmount.toFixed(2))}
                    className="h-11 px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 font-semibold text-xs text-nx-ink transition-colors cursor-pointer shadow-2xs flex items-center gap-1.5"
                  >
                    <span>Próxima cuota</span>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                      ({formatCurrency(nextInstallmentAmount, currency)})
                    </span>
                  </button>
                )}

                {todayOverdue > 0 && todayOverdue !== accBalance && todayOverdue !== nextInstallmentAmount && (
                  <button
                    type="button"
                    onClick={() => setAmountStr(todayOverdue.toFixed(2))}
                    className="h-11 px-3.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/60 font-semibold text-xs text-rose-800 dark:text-rose-200 transition-colors cursor-pointer shadow-2xs flex items-center gap-1.5"
                  >
                    <span>Vencido</span>
                    <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                      ({formatCurrency(todayOverdue, currency)})
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setAmountStr(accBalance.toFixed(2))}
                  className="h-11 px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 font-semibold text-xs text-nx-ink transition-colors cursor-pointer shadow-2xs flex items-center gap-1.5"
                >
                  <span>Saldar todo</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                    ({formatCurrency(accBalance, currency)})
                  </span>
                </button>
              </div>
            </div>

            {/* Input de Monto */}
            <div className="space-y-1.5">
              <label className="font-bold text-xs text-nx-ink block">
                Monto a abonar <span className="text-rose-600 dark:text-rose-300">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-nx-ink-3">
                  C$
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={accBalance}
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="0.00"
                  className="w-full h-11 pl-9 pr-3 rounded-xl border border-nx-border-strong font-mono font-bold text-base text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink shadow-2xs"
                />
              </div>
            </div>

            {/* Vista previa FIFO */}
            {paymentPreview && (
              <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 rounded-xl text-xs text-emerald-900 dark:text-emerald-200 space-y-0.5">
                <span className="font-bold text-xs text-emerald-800 dark:text-emerald-200 block">
                  Aplicación estimada del abono (FIFO):
                </span>
                <p className="text-emerald-950 dark:text-emerald-200 font-medium">{paymentPreview}</p>
              </div>
            )}

            {/* Método de pago */}
            <div className="space-y-1.5">
              <label className="font-bold text-xs text-nx-ink block">
                Método de pago <span className="text-rose-600 dark:text-rose-300">*</span>
              </label>
              <select
                data-testid="credit-payment-method-select"
                value={paymentMethod}
                onChange={(e) => {
                  setPaymentMethod(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
              >
                <option value="EFECTIVO">Efectivo</option>
                <option value="TARJETA">Tarjeta</option>
                <option value="TRANSFERENCIA">Transferencia bancaria</option>
              </select>
            </div>

            {/* #463c: Casilla de ingreso a caja (solo cuando el método es Efectivo) */}
            {isCashMethod && (
              <div
                data-testid="credit-payment-shift-box"
                className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border space-y-2"
              >
                {shiftCheckState === 'loading' ? (
                  <div
                    data-testid="credit-payment-shift-loading"
                    className="flex items-center gap-2 text-xs text-nx-ink-2"
                  >
                    <CircleNotch size={16} className="animate-spin text-emerald-600 dark:text-emerald-300 shrink-0" />
                    <span>Verificando si tenés una caja abierta…</span>
                  </div>
                ) : (
                  <>
                    <label
                      className={`flex items-start gap-2.5 text-xs ${
                        shiftCheckState === 'closed' ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        data-testid="credit-payment-add-to-shift-checkbox"
                        checked={addToCurrentShift}
                        disabled={shiftCheckState === 'closed' || isSubmitting}
                        onChange={(e) => {
                          setAddToCurrentShift(e.target.checked);
                          setErrorMsg(null);
                        }}
                        className="mt-0.5 w-4 h-4 rounded border-nx-border-strong accent-emerald-600 shrink-0 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <span className="space-y-0.5">
                        <span className="font-semibold text-nx-ink flex items-center gap-1.5">
                          <CashRegister size={15} className="text-emerald-700 dark:text-emerald-300 shrink-0" />
                          <span>El efectivo entra a mi caja</span>
                        </span>
                        <span className="block text-xs text-nx-ink-2 leading-relaxed">
                          Se suma a tu turno actual automáticamente; no hace falta anotar la entrada a mano.
                        </span>
                      </span>
                    </label>

                    {shiftCheckState === 'closed' && (
                      <div
                        data-testid="credit-payment-no-shift-notice"
                        className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 leading-relaxed"
                      >
                        No tenés una caja abierta en este momento. Podés registrar el abono igual sin ingresarlo a caja, o abrir tu turno primero.
                      </div>
                    )}

                    {shiftCheckState === 'unknown' && (
                      <div
                        data-testid="credit-payment-unknown-shift-notice"
                        className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200 leading-relaxed"
                      >
                        No se pudo comprobar tu caja ahora. Si no tenés turno abierto, podés desmarcar esta casilla para registrar el abono sin ingresarlo a caja.
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Referencia o notas */}
            <div className="space-y-1.5">
              <label className="font-bold text-xs text-nx-ink block">
                Referencia o notas (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="N° de transferencia, recibo manual, etc."
                className="w-full h-11 px-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink"
              />
            </div>

            {/* Actions */}
            <div className="pt-2 flex flex-col-reverse sm:flex-row items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="w-full sm:w-auto h-11 px-5 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 font-semibold text-xs transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-testid="credit-payment-submit-btn"
                disabled={isSubmitting || !isAmountValid || isCheckingShiftForCash}
                className="w-full sm:w-auto h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-2xs cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Coins size={16} weight="bold" />
                    <span>{isCheckingShiftForCash ? 'Verificando caja…' : 'Confirmar abono'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Recibo del abono post-éxito */}
      <CreditPaymentReceiptModal
        isOpen={Boolean(receiptData)}
        onClose={() => {
          setReceiptData(null);
          onClose();
        }}
        abonoData={receiptData}
        currency={currency}
      />
    </>
  );
};
