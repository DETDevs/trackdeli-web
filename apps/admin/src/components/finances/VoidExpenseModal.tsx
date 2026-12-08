import React, { useState } from 'react';
import { X, WarningCircle } from '@phosphor-icons/react';
import { ExpenseItem } from '../../types/finances';
import { useVoidExpense } from '../../hooks/useFinances';
import { formatCurrency } from '../../utils/formatters';

interface VoidExpenseModalProps {
  expense: ExpenseItem | null;
  isOpen: boolean;
  onClose: () => void;
  currency?: string;
}

export const VoidExpenseModal: React.FC<VoidExpenseModalProps> = ({
  expense,
  isOpen,
  onClose,
  currency = 'NIO',
}) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const voidExpenseMutation = useVoidExpense();

  if (!isOpen || !expense) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Debes especificar un motivo de anulación');
      return;
    }

    setError(null);
    await voidExpenseMutation.mutateAsync({
      id: expense.id,
      dto: { reason: reason.trim() },
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-nx-surface rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-scale-in">
        <div className="px-6 py-4.5 border-b border-nx-border flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 flex items-center justify-center">
              <WarningCircle size={18} weight="bold" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-nx-ink">Anular Gasto</h3>
              <p className="text-xs text-nx-ink-2">Esta acción no se puede deshacer</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-nx-ink-2">Gasto:</span>
              <span className="font-bold text-nx-ink">{expense.description}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-nx-ink-2">Categoría:</span>
              <span className="font-medium text-nx-ink-2">{expense.category.name}</span>
            </div>
            <div className="flex justify-between pt-1 border-t border-nx-border font-mono">
              <span className="text-nx-ink-2">Monto:</span>
              <span className="font-bold text-rose-700 dark:text-rose-300 text-sm">
                {formatCurrency(expense.amount, currency)}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-nx-ink-2 mb-1.5">
              Motivo de anulación *
            </label>
            <textarea
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              placeholder="Indica el motivo por el cual se anula este registro..."
              rows={3}
              required
              autoFocus
              className="w-full p-3 rounded-xl border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-rose-600 resize-none"
            />
            {error && <p className="text-xs text-rose-600 dark:text-rose-300 font-medium mt-1">{error}</p>}
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-xl transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={voidExpenseMutation.isPending}
              className="px-4.5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors disabled:opacity-50"
            >
              {voidExpenseMutation.isPending ? 'Anulando...' : 'Confirmar anulación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
