import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  WarningCircle,
  CheckCircle,
  CircleNotch,
  Package,
  ArrowsClockwise,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  getPosProductBatches,
  regularizePosProductBatches,
  type PosBatchStockBalance,
  type PosProductBatchItem,
  type RegularizeBatchMode,
  type RegularizeBatchResponse,
} from 'api-client';
import { useAuthStore } from '../../../store/auth.store';
import { formatQuantity } from '../../../utils/formatters';
import { formatCalendarDate, getManaguaTodayYmd } from '../../../utils/batchExpiry';
import { extractApiErrorMessage } from '../../../utils/productCost';

interface RegularizeBatchesModalProps {
  isOpen: boolean;
  productId: string | null;
  productName: string;
  unit?: string;
  onClose: () => void;
  onSuccess: (res: RegularizeBatchResponse) => void;
}

export const RegularizeBatchesModal: React.FC<RegularizeBatchesModalProps> = ({
  isOpen,
  productId,
  productName,
  unit = 'UND',
  onClose,
  onSuccess,
}) => {
  const user = useAuthStore((s) => s.user);
  const roleUpper = String(user?.role || '').toUpperCase();
  const canRegularize =
    roleUpper === 'SUPERADMIN' ||
    roleUpper === 'ENCARGADO' ||
    Boolean(user?.isOrgOwner);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stockBalance, setStockBalance] = useState<PosBatchStockBalance | null>(null);
  const [batches, setBatches] = useState<PosProductBatchItem[]>([]);

  const [mode, setMode] = useState<RegularizeBatchMode>('CREATE_BATCH');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const suggestedBatchCode = `REG-${getManaguaTodayYmd().replace(/-/g, '')}`;

  const loadData = useCallback(async () => {
    if (!productId) return;
    setIsLoading(true);
    setLoadError(null);
    setSubmitError(null);
    try {
      const res = await getPosProductBatches(productId);
      const list = Array.isArray(res?.batches) ? res.batches : [];
      const balance = res?.stockBalance ?? null;
      setBatches(list);
      setStockBalance(balance);

      if (balance && balance.difference > 0) {
        setMode('CREATE_BATCH');
      } else if (balance && balance.difference < 0) {
        setMode('MATCH_BATCHES');
      }
      setBatchNumber(`REG-${getManaguaTodayYmd().replace(/-/g, '')}`);
      setExpiryDate('');
      setSelectedBatchId(list[0]?.id || '');
      setReason('');
    } catch (err: any) {
      setLoadError(
        extractApiErrorMessage(err, 'No se pudo cargar el balance de lotes del producto.'),
      );
    } finally {
      setIsLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    if (isOpen && productId) {
      loadData();
    }
  }, [isOpen, productId, loadData]);

  if (!isOpen || !productId || !canRegularize) return null;

  const diff = stockBalance?.difference ?? 0;
  const isPositive = diff > 0;
  const isNegative = diff < 0;
  const isBalanced = stockBalance !== null && diff === 0;

  // Resultado proyectado usando únicamente los números del API (sin sumar ni restar en cliente)
  const projectedProductStock =
    mode === 'MATCH_BATCHES'
      ? (stockBalance?.batchesSum ?? 0)
      : (stockBalance?.productStock ?? 0);
  const projectedBatchesSum = projectedProductStock;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!stockBalance || isBalanced) return;

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setSubmitError('El motivo es obligatorio.');
      return;
    }

    if ((mode === 'ASSIGN_TO_BATCH' || mode === 'REDUCE_BATCH') && !selectedBatchId) {
      setSubmitError('Seleccioná un lote para continuar.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await regularizePosProductBatches(productId, {
        mode,
        ...(mode === 'CREATE_BATCH'
          ? {
              batchNumber: batchNumber.trim() || undefined,
              expiryDate: expiryDate ? expiryDate : null,
            }
          : {}),
        ...(mode === 'ASSIGN_TO_BATCH' || mode === 'REDUCE_BATCH'
          ? { batchId: selectedBatchId }
          : {}),
        reason: trimmedReason,
      });
      toast.success('Lotes regularizados');
      onSuccess(res);
      onClose();
    } catch (err: any) {
      setSubmitError(
        extractApiErrorMessage(err, 'No se pudieron regularizar los lotes.'),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="regularize-batches-title"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        className="bg-nx-surface w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl border border-nx-border overflow-hidden flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-nx-border flex items-center justify-between bg-nx-surface-2/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0">
              <Package size={18} weight="duotone" />
            </div>
            <div className="min-w-0">
              <h3
                id="regularize-batches-title"
                className="text-sm font-bold text-nx-ink truncate"
              >
                Regularizar lotes
              </h3>
              <p className="text-xs text-nx-ink-2 truncate">{productName}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="w-10 h-10 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-xl cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {isLoading ? (
            <div className="py-10 text-center text-xs text-nx-ink-2 flex items-center justify-center gap-2">
              <ArrowsClockwise size={16} className="animate-spin text-purple-600 dark:text-purple-300" />
              <span>Consultando balance de lotes...</span>
            </div>
          ) : loadError ? (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <WarningCircle size={18} className="shrink-0 text-red-600 dark:text-red-300 mt-0.5" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={loadData}
                className="font-semibold underline shrink-0 cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          ) : !stockBalance ? null : isBalanced ? (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
              <CheckCircle size={18} weight="fill" className="text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">El stock ya coincide con los lotes</p>
                <p className="text-emerald-800 dark:text-emerald-200">
                  Stock del producto: <strong>{formatQuantity(stockBalance.productStock, unit)}</strong> · Suma de lotes:{' '}
                  <strong>{formatQuantity(stockBalance.batchesSum, unit)}</strong>.
                </p>
              </div>
            </div>
          ) : (
            <form id="regularize-batches-form" onSubmit={handleSubmit} className="space-y-4">
              {/* Estado actual (números del API) */}
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-1.5 text-amber-950 dark:text-amber-200">
                <p className="font-semibold">
                  El stock del producto ({stockBalance.productStock}) no coincide con sus lotes ({stockBalance.batchesSum}). Diferencia: {stockBalance.difference}.
                </p>
                <p className="text-amber-800 dark:text-amber-200">
                  {isPositive
                    ? 'Hay existencia en el producto que todavía no está asignada a ningún lote.'
                    : 'La suma de los lotes supera la existencia registrada en el producto.'}
                </p>
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 flex items-start gap-2">
                  <WarningCircle size={16} className="shrink-0 text-red-600 dark:text-red-300 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Opciones según signo de la diferencia */}
              <div className="space-y-2">
                <p className="font-semibold text-nx-ink">Elegí cómo regularizar</p>

                {isPositive && (
                  <>
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        mode === 'CREATE_BATCH'
                          ? 'border-purple-600 bg-purple-50/40 dark:bg-purple-950/40'
                          : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2'
                      }`}
                    >
                      <input
                        type="radio"
                        name="regularizeMode"
                        checked={mode === 'CREATE_BATCH'}
                        onChange={() => {
                          setMode('CREATE_BATCH');
                          setSubmitError(null);
                        }}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div>
                        <span className="font-semibold text-nx-ink block">
                          Crear lote con la diferencia
                        </span>
                        <span className="text-nx-ink-2 block mt-0.5">
                          Crea un lote nuevo por {formatQuantity(stockBalance.difference, unit)} para respaldar el stock actual del producto.
                        </span>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors ${
                        batches.length === 0
                          ? 'border-nx-border-strong bg-nx-surface-2 opacity-50 cursor-not-allowed'
                          : mode === 'ASSIGN_TO_BATCH'
                          ? 'border-purple-600 bg-purple-50/40 dark:bg-purple-950/40 cursor-pointer'
                          : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 cursor-pointer'
                      }`}
                    >
                      <input
                        type="radio"
                        name="regularizeMode"
                        disabled={batches.length === 0}
                        checked={mode === 'ASSIGN_TO_BATCH'}
                        onChange={() => {
                          setMode('ASSIGN_TO_BATCH');
                          if (!selectedBatchId && batches[0]) setSelectedBatchId(batches[0].id);
                          setSubmitError(null);
                        }}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div>
                        <span className="font-semibold text-nx-ink block">
                          Sumar a un lote existente
                        </span>
                        <span className="text-nx-ink-2 block mt-0.5">
                          Suma {formatQuantity(stockBalance.difference, unit)} a un lote ya registrado de este producto.
                        </span>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        mode === 'MATCH_BATCHES'
                          ? 'border-purple-600 bg-purple-50/40 dark:bg-purple-950/40'
                          : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2'
                      }`}
                    >
                      <input
                        type="radio"
                        name="regularizeMode"
                        checked={mode === 'MATCH_BATCHES'}
                        onChange={() => {
                          setMode('MATCH_BATCHES');
                          setSubmitError(null);
                        }}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div>
                        <span className="font-semibold text-nx-ink block">
                          Igualar el stock del producto a sus lotes
                        </span>
                        <span className="text-nx-ink-2 block mt-0.5">
                          Ajusta el stock del producto a {formatQuantity(stockBalance.batchesSum, unit)} para que coincida con los lotes actuales.
                        </span>
                      </div>
                    </label>
                  </>
                )}

                {isNegative && (
                  <>
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                        mode === 'MATCH_BATCHES'
                          ? 'border-purple-600 bg-purple-50/40 dark:bg-purple-950/40'
                          : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2'
                      }`}
                    >
                      <input
                        type="radio"
                        name="regularizeMode"
                        checked={mode === 'MATCH_BATCHES'}
                        onChange={() => {
                          setMode('MATCH_BATCHES');
                          setSubmitError(null);
                        }}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div>
                        <span className="font-semibold text-nx-ink block">
                          Igualar el stock del producto a sus lotes
                        </span>
                        <span className="text-nx-ink-2 block mt-0.5">
                          Ajusta el stock del producto a {formatQuantity(stockBalance.batchesSum, unit)}.
                        </span>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors ${
                        batches.length === 0
                          ? 'border-nx-border-strong bg-nx-surface-2 opacity-50 cursor-not-allowed'
                          : mode === 'REDUCE_BATCH'
                          ? 'border-purple-600 bg-purple-50/40 dark:bg-purple-950/40 cursor-pointer'
                          : 'border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 cursor-pointer'
                      }`}
                    >
                      <input
                        type="radio"
                        name="regularizeMode"
                        disabled={batches.length === 0}
                        checked={mode === 'REDUCE_BATCH'}
                        onChange={() => {
                          setMode('REDUCE_BATCH');
                          if (!selectedBatchId && batches[0]) setSelectedBatchId(batches[0].id);
                          setSubmitError(null);
                        }}
                        className="mt-0.5 text-purple-700 dark:text-purple-300 focus:ring-purple-600"
                      />
                      <div>
                        <span className="font-semibold text-nx-ink block">
                          Bajar la diferencia de un lote
                        </span>
                        <span className="text-nx-ink-2 block mt-0.5">
                          Descuenta la diferencia de un lote existente sin cambiar el stock del producto.
                        </span>
                      </div>
                    </label>
                  </>
                )}
              </div>

              {/* Campos específicos por modo */}
              {mode === 'CREATE_BATCH' && isPositive && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border-strong">
                  <div>
                    <label className="block font-semibold text-nx-ink mb-1">
                      Número de lote sugerido
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={batchNumber}
                      onChange={(e) => setBatchNumber(e.target.value)}
                      placeholder={suggestedBatchCode}
                      className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-nx-ink mb-1">
                      Fecha de vencimiento (opcional)
                    </label>
                    <input
                      type="date"
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                    />
                  </div>
                </div>
              )}

              {(mode === 'ASSIGN_TO_BATCH' || mode === 'REDUCE_BATCH') && (
                <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border-strong">
                  <label className="block font-semibold text-nx-ink mb-1">
                    Elegir lote <span className="text-red-600 dark:text-red-300">*</span>
                  </label>
                  <select
                    value={selectedBatchId}
                    onChange={(e) => {
                      setSelectedBatchId(e.target.value);
                      setSubmitError(null);
                    }}
                    required
                    className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600 cursor-pointer"
                  >
                    <option value="">Seleccioná un lote...</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batchNumber} · {formatQuantity(b.quantity, unit)} ·{' '}
                        {b.expiryDateYmd || b.expiryDate
                          ? `Vence ${formatCalendarDate(b.expiryDateYmd ?? b.expiryDate)}`
                          : 'Sin fecha'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Motivo obligatorio */}
              <div>
                <label className="block font-semibold text-nx-ink mb-1">
                  Motivo <span className="text-red-600 dark:text-red-300">*</span>
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  required
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="Ej. Conteo físico confirmó stock sin lote asignado"
                  className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600 resize-none"
                />
              </div>

              {/* Resumen antes de confirmar */}
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-1.5">
                <p className="font-semibold text-emerald-950 dark:text-emerald-200">Cómo va a quedar al confirmar</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-nx-surface border border-emerald-200/80 dark:border-emerald-800/60">
                    <span className="text-nx-ink-2 block">Stock del producto</span>
                    <span className="font-mono font-bold text-nx-ink">
                      {formatQuantity(projectedProductStock, unit)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-nx-surface border border-emerald-200/80 dark:border-emerald-800/60">
                    <span className="text-nx-ink-2 block">Suma de lotes</span>
                    <span className="font-mono font-bold text-nx-ink">
                      {formatQuantity(projectedBatchesSum, unit)}
                    </span>
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-nx-border bg-nx-surface-2/70 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
          >
            {isBalanced ? 'Cerrar' : 'Cancelar'}
          </button>
          {stockBalance && !isBalanced && (
            <button
              type="submit"
              form="regularize-batches-form"
              disabled={isSubmitting || !reason.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting && <CircleNotch size={14} className="animate-spin" />}
              <span>Confirmar regularización</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
