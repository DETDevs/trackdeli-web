import React, { useEffect } from 'react';
import { Gift, CurrencyCircleDollar, X, CircleNotch } from '@phosphor-icons/react';
import { formatCordobas } from '../../utils/preventaFormatters';

export interface OverDispatchConfirmItem {
  itemId: string;
  productName: string;
  unitName: string;
  extraQty: number;
  unitPrice: number;
}

interface OverDispatchConfirmModalProps {
  isOpen: boolean;
  items: OverDispatchConfirmItem[];
  totalBefore: number;
  totalIfBonus: number;
  totalIfCharged: number;
  isSubmitting?: boolean;
  onChooseBonus: () => void;
  onChooseCharged: () => void;
  onCancel: () => void;
}

function fmtQty(n: number): string {
  const num = Math.round(Number(n || 0) * 1000) / 1000;
  return Number.isInteger(num) ? String(num) : String(num);
}

export const OverDispatchConfirmModal: React.FC<OverDispatchConfirmModalProps> = ({
  isOpen,
  items,
  totalBefore,
  totalIfBonus,
  totalIfCharged,
  isSubmitting = false,
  onChooseBonus,
  onChooseCharged,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onCancel]);

  if (!isOpen || items.length === 0) return null;

  const totalExtra = Math.round(
    items.reduce((sum, it) => sum + Number(it.extraQty || 0), 0) * 1000,
  ) / 1000;
  const unitsWord = Math.abs(totalExtra - 1) < 0.0001 ? 'unidad' : 'unidades';

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="overdispatch-modal-title"
      data-testid="overdispatch-confirm-modal"
    >
      <div className="w-full sm:max-w-lg bg-nx-surface rounded-t-2xl sm:rounded-2xl border border-nx-border-strong shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 border-b border-nx-border flex items-start justify-between gap-3 bg-amber-50/70 dark:bg-amber-950/40">
          <div className="space-y-1">
            <h3
              id="overdispatch-modal-title"
              className="text-sm font-bold text-nx-ink leading-snug"
            >
              Estás despachando {fmtQty(totalExtra)} {unitsWord} más de lo pedido. ¿Son regalía o se cobran?
            </h3>
            <p className="text-xs text-nx-ink-2">
              Elegí cómo registrar las unidades adicionales antes de guardar.
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-lg text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Lista de productos excedidos con sus unidades de más */}
          <div className="space-y-1.5">
            <p className="font-semibold text-nx-ink-2">
              Productos con unidades de más ({items.length})
            </p>
            <ul
              data-testid="overdispatch-items-list"
              className="rounded-xl border border-nx-border bg-nx-surface-2 divide-y divide-nx-border"
            >
              {items.map((it) => (
                <li
                  key={it.itemId}
                  className="px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <span className="font-medium text-nx-ink break-words">
                    {it.productName}
                  </span>
                  <span className="font-mono font-bold text-amber-800 dark:text-amber-200 shrink-0">
                    +{fmtQty(it.extraQty)} {it.unitName}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Totales antes y después para cada opción */}
          <div
            data-testid="overdispatch-totals-box"
            className="rounded-xl border border-nx-border-strong bg-nx-surface-2 p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-nx-ink-2">Total antes</span>
              <span
                data-testid="overdispatch-total-before"
                className="font-mono font-semibold text-nx-ink"
              >
                {formatCordobas(totalBefore)}
              </span>
            </div>
            <div className="pt-2 border-t border-nx-border flex items-center justify-between">
              <span className="text-nx-ink-2">
                Total después si son <strong className="text-nx-ink">regalía</strong> (C$ 0.00)
              </span>
              <span
                data-testid="overdispatch-total-bonus"
                className="font-mono font-bold text-emerald-700 dark:text-emerald-300"
              >
                {formatCordobas(totalIfBonus)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-nx-ink-2">
                Total después si <strong className="text-nx-ink">se cobran</strong>
              </span>
              <span
                data-testid="overdispatch-total-charged"
                className="font-mono font-bold text-nx-ink"
              >
                {formatCordobas(totalIfCharged)}
              </span>
            </div>
          </div>
        </div>

        {/* Sin opción preseleccionada: ambos botones con el mismo peso visual */}
        <div className="px-5 py-4 border-t border-nx-border bg-nx-surface-2/60 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2">
          <button
            type="button"
            data-testid="overdispatch-cancel-btn"
            disabled={isSubmitting}
            onClick={onCancel}
            className="min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer disabled:opacity-45"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="overdispatch-bonus-btn"
            disabled={isSubmitting}
            onClick={onChooseBonus}
            className="min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:border-emerald-400 dark:hover:border-emerald-700 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
          >
            {isSubmitting ? (
              <CircleNotch size={15} className="animate-spin" />
            ) : (
              <Gift size={15} weight="bold" className="text-emerald-700 dark:text-emerald-300" />
            )}
            <span>Regalía</span>
          </button>
          <button
            type="button"
            data-testid="overdispatch-charged-btn"
            disabled={isSubmitting}
            onClick={onChooseCharged}
            className="min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:border-amber-400 dark:hover:border-amber-700 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
          >
            {isSubmitting ? (
              <CircleNotch size={15} className="animate-spin" />
            ) : (
              <CurrencyCircleDollar size={15} weight="bold" className="text-amber-700 dark:text-amber-300" />
            )}
            <span>Se cobran</span>
          </button>
        </div>
      </div>
    </div>
  );
};
