import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { X, WarningCircle, Trash, ArrowRight } from '@phosphor-icons/react';
import { type PosPurchase, voidPosPurchase } from 'api-client';
import { formatCurrency, formatQuantity } from '../../utils/formatters';
import { extractApiErrorMessage, generateIdempotencyKey } from '../../utils/productCost';

export interface VoidPurchaseModalProps {
  isOpen: boolean;
  purchase: PosPurchase | null;
  currency?: string;
  onClose: () => void;
  onSuccess: (voidedPurchase: PosPurchase) => void;
}

export const VoidPurchaseModal: React.FC<VoidPurchaseModalProps> = ({
  isOpen,
  purchase,
  currency = 'NIO',
  onClose,
  onSuccess,
}) => {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{
    message: string;
    actionPath?: '/finances' | '/pos/inventory';
    actionHint?: string;
    actionLabel?: string;
  } | null>(null);

  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef('');

  useEffect(() => {
    if (isOpen && purchase) {
      setReason('');
      setErrorInfo(null);
      submittingRef.current = false;
      setIsSubmitting(false);
      idempotencyKeyRef.current = generateIdempotencyKey('void-pur');
    } else if (!isOpen) {
      idempotencyKeyRef.current = '';
      submittingRef.current = false;
    }
  }, [isOpen, purchase?.id]);

  if (!isOpen || !purchase) return null;

  const items = purchase.items || [];

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const cleanReason = reason.trim();
    if (!cleanReason) {
      setErrorInfo({ message: 'El motivo de la anulación es obligatorio.' });
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateIdempotencyKey('void-pur');
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrorInfo(null);

    try {
      const voided = await voidPosPurchase(
        purchase.id,
        { reason: cleanReason },
        { 'Idempotency-Key': idempotencyKeyRef.current },
      );

      idempotencyKeyRef.current = '';
      onSuccess(voided);
      onClose();
    } catch (err: any) {
      const code = err?.response?.data?.code || err?.response?.data?.message?.code || '';
      const msg = extractApiErrorMessage(err, 'No se pudo anular la compra.');

      if (code === 'PURCHASE_HAS_ACTIVE_PAYMENTS') {
        setErrorInfo({
          message: msg,
          actionHint: 'Anulá primero los abonos activos en Finanzas → Cuentas por pagar.',
          actionPath: '/finances',
          actionLabel: 'Ir a Finanzas',
        });
      } else if (
        code === 'PURCHASE_VOID_INSUFFICIENT_STOCK' ||
        msg.toLowerCase().includes('unidades vendidas') ||
        msg.toLowerCase().includes('stock')
      ) {
        setErrorInfo({
          message: msg,
          actionHint: 'Para corregir el inventario disponible, hacé un ajuste desde Catálogo.',
          actionPath: '/pos/inventory',
          actionLabel: 'Ir a Catálogo',
        });
      } else {
        setErrorInfo({ message: msg });
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-nx-border flex items-center justify-between gap-2 bg-nx-surface shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 flex items-center justify-center shrink-0">
              <Trash size={22} weight="duotone" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-nx-ink truncate">
                Anular compra
              </h3>
              <p className="text-xs text-nx-ink-2 truncate">
                {purchase.invoiceNumber
                  ? `Comprobante ${purchase.invoiceNumber}`
                  : `Compra #${purchase.id.slice(0, 8)}`}{' '}
                · {formatCurrency(Number(purchase.total), currency)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Cerrar modal"
            className="w-11 h-11 rounded-xl hover:bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink transition-colors shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X size={20} weight="bold" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleConfirmVoid} className="flex flex-col flex-1 min-h-0">
          <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs text-nx-ink-2 flex-1">
            {errorInfo && (
              <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl space-y-2 text-xs text-red-900 dark:text-red-200">
                <div className="flex items-start gap-2">
                  <WarningCircle size={18} weight="fill" className="text-red-600 dark:text-red-300 shrink-0 mt-0.5" />
                  <span className="font-medium break-words">{errorInfo.message}</span>
                </div>
                {errorInfo.actionHint && (
                  <p className="text-red-800 dark:text-red-200 break-words">{errorInfo.actionHint}</p>
                )}
                {errorInfo.actionPath && errorInfo.actionLabel && (
                  <Link
                    to={errorInfo.actionPath}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg bg-nx-surface border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 font-semibold hover:bg-red-100 dark:hover:bg-red-950/60 transition-colors"
                  >
                    <span>{errorInfo.actionLabel}</span>
                    <ArrowRight size={14} weight="bold" />
                  </Link>
                )}
              </div>
            )}

            {/* Resumen de lo que se va a descontar */}
            <div className="p-3.5 bg-red-50/70 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/60 rounded-2xl text-red-950 dark:text-red-200 space-y-2">
              <p className="font-bold text-xs">
                Se va a descontar del inventario al confirmar:
              </p>
              <ul className="space-y-1 text-xs">
                {items.map((it) => {
                  const lot = it.lotNumber || it.batchNumber;
                  return (
                    <li
                      key={it.id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-nx-surface/80 px-2.5 py-1.5 rounded-lg border border-red-100 dark:border-red-800/60"
                    >
                      <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-nx-ink break-words">
                          {it.product?.name || `Producto (${it.productId.slice(0, 8)})`}
                        </span>
                        {lot && (
                          <span className="px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-800/60 font-mono text-xs">
                            Lote: {lot}
                          </span>
                        )}
                      </div>
                      <span className="font-mono font-bold text-red-700 dark:text-red-300 shrink-0">
                        -{formatQuantity(it.quantity, it.product?.unit || 'UND')}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {purchase.payableAccount && (
                <p className="text-xs text-red-800 dark:text-red-200">
                  La cuenta por pagar asociada se cancelará si no tiene abonos activos.
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-nx-ink block">
                Motivo de la anulación <span className="text-red-600 dark:text-red-300">*</span>
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ej. Comprobante ingresado por error, mercadería devuelta al proveedor..."
                className="w-full px-3 py-2 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink focus:outline-none focus:border-nx-ink resize-none"
                autoFocus
              />
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={isSubmitting || !reason.trim()}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <Trash size={15} weight="bold" />
              <span>{isSubmitting ? 'Anulando compra...' : 'Confirmar anulación'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
