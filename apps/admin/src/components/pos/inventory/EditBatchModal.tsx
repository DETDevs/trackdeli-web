import React, { useState, useEffect } from 'react';
import { X, WarningCircle, FloppyDisk, Clock, Tag } from '@phosphor-icons/react';
import { updatePosBatch } from 'api-client';
import { extractApiErrorMessage } from '../../../utils/productCost';
import { formatQuantity } from '../../../utils/formatters';
import { extractDateYmd } from '../../../utils/batchExpiry';

export interface BatchToEdit {
  id: string;
  batchNumber: string;
  expiryDate: string | null;
  expiryDateYmd?: string | null;
  quantity?: number;
  productName?: string;
  unit?: string;
}

interface EditBatchModalProps {
  isOpen: boolean;
  batch: BatchToEdit | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const EditBatchModal: React.FC<EditBatchModalProps> = ({
  isOpen,
  batch,
  onClose,
  onSuccess,
}) => {
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && batch) {
      setBatchNumber(batch.batchNumber || '');
      const ymd = batch.expiryDateYmd || extractDateYmd(batch.expiryDate);
      setExpiryDate(ymd || '');
      setErrorMsg(null);
    }
  }, [isOpen, batch]);

  if (!isOpen || !batch) return null;

  const isWithoutDate = !(batch.expiryDateYmd || batch.expiryDate);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = batchNumber.trim();
    if (!trimmed) {
      setErrorMsg('El número de lote no puede quedar vacío.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await updatePosBatch(batch.id, {
        batchNumber: trimmed,
        expiryDate: expiryDate ? expiryDate : null,
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMsg(
        extractApiErrorMessage(err, 'No se pudo actualizar el lote. Revisá los datos e intentá de nuevo.'),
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
      aria-labelledby="edit-batch-title"
    >
      <div className="bg-nx-surface w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl border border-nx-border overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-nx-border flex items-center justify-between bg-nx-surface-2/70 shrink-0">
          <div className="min-w-0 pr-2">
            <h3 id="edit-batch-title" className="text-sm font-bold text-nx-ink flex items-center gap-1.5">
              <Tag size={16} className="text-purple-700 dark:text-purple-300 shrink-0" />
              <span className="truncate">
                {isWithoutDate ? 'Completar datos del lote' : 'Editar lote y vencimiento'}
              </span>
            </h3>
            {batch.productName && (
              <p className="text-xs text-nx-ink-2 mt-0.5 truncate">{batch.productName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-11 h-11 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-xl transition-colors shrink-0"
            aria-label="Cerrar edición de lote"
          >
            <X size={20} weight="bold" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl flex items-start gap-2 text-red-800 dark:text-red-200 text-xs">
              <WarningCircle size={18} className="shrink-0 text-red-600 dark:text-red-300 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isWithoutDate && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-start gap-2.5 text-amber-900 dark:text-amber-200 text-xs">
              <Clock size={18} className="shrink-0 text-amber-700 dark:text-amber-300 mt-0.5" />
              <div>
                <p className="font-semibold">Lote sin fecha de vencimiento</p>
                <p className="text-amber-800 dark:text-amber-200 mt-0.5 leading-relaxed">
                  Si asignás la fecha, el sistema mostrará alertas y priorizará la salida FEFO al vender.
                </p>
              </div>
            </div>
          )}

          {batch.quantity !== undefined && (
            <div className="px-3.5 py-2.5 bg-nx-surface-2 rounded-xl border border-nx-border flex items-center justify-between text-xs">
              <span className="text-nx-ink-2 font-medium">Existencia en este lote</span>
              <span className="font-mono font-bold text-nx-ink">
                {formatQuantity(batch.quantity, batch.unit || 'UND')}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-nx-ink mb-1.5">
              Número de lote <span className="text-red-600 dark:text-red-300">*</span>
            </label>
            <input
              type="text"
              maxLength={100}
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="Ej. LOT-2026-001"
              className="w-full h-11 px-3 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs font-mono text-nx-ink focus:bg-nx-surface focus:outline-none focus:border-purple-600 transition-colors"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-nx-ink">
                Fecha de vencimiento
              </label>
              {expiryDate && (
                <button
                  type="button"
                  onClick={() => setExpiryDate('')}
                  className="text-xs font-medium text-red-700 dark:text-red-300 hover:text-red-800 dark:hover:text-red-200 underline px-1 py-0.5"
                >
                  Quitar fecha
                </button>
              )}
            </div>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full h-11 px-3 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs font-mono text-nx-ink focus:bg-nx-surface focus:outline-none focus:border-purple-600 transition-colors"
            />
            <p className="text-xs text-nx-ink-2 mt-1.5">
              Dejá vacío si este lote no tiene fecha de caducidad conocida.
            </p>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-nx-border">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-[44px] px-4 text-xs font-semibold text-nx-ink-2 hover:text-nx-ink bg-nx-surface-2 hover:bg-nx-border rounded-xl transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !batchNumber.trim()}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-5 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-xl transition-colors shadow-xs disabled:opacity-50"
            >
              <FloppyDisk size={16} weight="bold" />
              <span>{isSubmitting ? 'Guardando...' : 'Guardar cambios'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

