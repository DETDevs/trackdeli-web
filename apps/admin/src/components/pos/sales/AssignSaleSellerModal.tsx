import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { X, UserCheck, WarningCircle, CircleNotch } from '@phosphor-icons/react';
import {
  updatePosSaleSeller,
  parseApiError,
  type UpdatePosSaleSellerResponse,
} from 'api-client';
import type { SellerSelectOption } from '../../../utils/sellerOptions';

export interface AssignSaleSellerTarget {
  id: string;
  invoiceNumber: string;
  sellerId?: string | null;
  sellerName?: string | null;
}

interface AssignSaleSellerModalProps {
  isOpen: boolean;
  sale: AssignSaleSellerTarget | null;
  sellerOptions: SellerSelectOption[];
  onClose: () => void;
  onSuccess?: (result: UpdatePosSaleSellerResponse) => void;
}

export const AssignSaleSellerModal: React.FC<AssignSaleSellerModalProps> = ({
  isOpen,
  sale,
  sellerOptions,
  onClose,
  onSuccess,
}) => {
  const queryClient = useQueryClient();
  const [selectedSellerId, setSelectedSellerId] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && sale) {
      setSelectedSellerId(sale.sellerId || '');
      setReason('');
      setApiError(null);
    }
  }, [isOpen, sale?.id, sale?.sellerId]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!sale) throw new Error('Venta no seleccionada');
      return updatePosSaleSeller(sale.id, {
        sellerId: selectedSellerId.trim() ? selectedSellerId.trim() : null,
        reason: reason.trim() ? reason.trim() : undefined,
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['backoffice', 'sales'] });
      queryClient.invalidateQueries({ queryKey: ['backoffice', 'sale-detail'] });
      queryClient.invalidateQueries({ queryKey: ['pos', 'sale'] });
      queryClient.invalidateQueries({ queryKey: ['pos-reports'] });
      queryClient.invalidateQueries({ queryKey: ['backoffice', 'dashboard'] });

      toast.success(
        res.sellerId
          ? `Vendedor asignado: ${res.sellerName || 'actualizado'}`
          : 'Vendedor quitado de la venta',
      );
      onSuccess?.(res);
      onClose();
    },
    onError: (err: any) => {
      const msg = parseApiError(err, 'No se pudo actualizar el vendedor de la venta.');
      setApiError(msg);
      toast.error(msg);
    },
  });

  if (!isOpen || !sale) return null;

  const currentSellerId = sale.sellerId || '';
  const hasChanged = selectedSellerId !== currentSellerId;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasChanged || mutation.isPending) return;
    setApiError(null);
    mutation.mutate();
  };

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto">
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-xs"
        onClick={() => !mutation.isPending && onClose()}
      />

      <div className="flex min-h-full items-center justify-center p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="assign-seller-modal-title"
          className="relative w-full max-w-md bg-nx-surface rounded-2xl border border-nx-border shadow-2xl overflow-hidden text-left"
        >
          {/* Cabecera */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-nx-border bg-nx-surface-2/60">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-nx-accent-soft border border-nx-accent-border text-nx-accent-ink flex items-center justify-center shrink-0">
                <UserCheck size={17} weight="bold" />
              </div>
              <div className="min-w-0">
                <h3
                  id="assign-seller-modal-title"
                  className="text-sm font-bold text-nx-ink truncate"
                >
                  Asignar vendedor
                </h3>
                <p className="text-xs text-nx-ink-2">
                  Comprobante #{sale.invoiceNumber}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={mutation.isPending}
              aria-label="Cerrar"
              className="p-1.5 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border text-xs">
              <span className="text-nx-ink-2">Vendedor actual: </span>
              <span className="font-semibold text-nx-ink">
                {sale.sellerName || 'Sin vendedor'}
              </span>
            </div>

            {apiError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 text-xs flex items-start gap-2"
              >
                <WarningCircle
                  size={16}
                  weight="fill"
                  className="text-red-600 dark:text-red-400 shrink-0 mt-0.5"
                />
                <p className="leading-relaxed">{apiError}</p>
              </div>
            )}

            <div>
              <label
                htmlFor="assign-seller-select"
                className="block text-xs font-semibold text-nx-ink mb-1.5"
              >
                Vendedor
              </label>
              <select
                id="assign-seller-select"
                value={selectedSellerId}
                onChange={(e) => {
                  setSelectedSellerId(e.target.value);
                  setApiError(null);
                }}
                disabled={mutation.isPending}
                className="w-full h-10 px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
              >
                <option value="">Sin vendedor (quitar vendedor)</option>
                {sellerOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name} · {opt.roleLabel}
                  </option>
                ))}
              </select>
              <p className="text-xs text-nx-ink-2 mt-1">
                Solo se cambia el vendedor asignado; no altera montos, caja ni inventario.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="assign-seller-reason"
                  className="block text-xs font-semibold text-nx-ink"
                >
                  Motivo (opcional)
                </label>
                <span className="text-xs text-nx-ink-3">{reason.length} / 300</span>
              </div>
              <textarea
                id="assign-seller-reason"
                rows={2}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={mutation.isPending}
                placeholder="Ej. Corrección de vendedor que atendió al cliente"
                className="w-full p-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-nx-border">
              <button
                type="button"
                onClick={onClose}
                disabled={mutation.isPending}
                className="h-10 px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink-2 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!hasChanged || mutation.isPending}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              >
                {mutation.isPending && (
                  <CircleNotch size={14} className="animate-spin" />
                )}
                <span>
                  {mutation.isPending
                    ? 'Guardando...'
                    : selectedSellerId
                      ? 'Guardar vendedor'
                      : 'Quitar vendedor'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
