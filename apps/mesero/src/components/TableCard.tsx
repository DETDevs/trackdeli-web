import React from 'react';
import { Users, Clock, Receipt, PlusCircle } from '@phosphor-icons/react';
import type { TableStatusSummary } from '../types/mesero';

interface TableCardProps {
  table: TableStatusSummary;
  onClick: () => void;
}

export const TableCard: React.FC<TableCardProps> = React.memo(({ table, onClick }) => {
  const isBillRequested = Boolean(
    table.displayStatus === 'BILL_REQUESTED' ||
    table.billStatus === 'REQUESTED' ||
    table.activeOrder?.billStatus === 'REQUESTED'
  );
  const isOccupied = !isBillRequested && table.isOccupied && Boolean(table.activeOrder);

  const handleClick = () => {
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(25);
      } catch {}
    }
    onClick();
  };

  const openedTimeStr = table.activeOrder?.openedAt
    ? new Date(table.activeOrder.openedAt).toLocaleTimeString('es-NI', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : null;

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`w-full text-left p-3.5 sm:p-4 rounded-3xl transition-all active:scale-[0.98] cursor-pointer touch-manipulation flex flex-col justify-between min-h-[135px] shadow-xs relative overflow-hidden ${
        isBillRequested
          ? 'bg-indigo-50/90 dark:bg-indigo-950/40 border-2 border-indigo-400 dark:border-indigo-500/70 hover:border-indigo-500 text-indigo-950 dark:text-indigo-100'
          : isOccupied
          ? 'bg-amber-50/90 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-500/70 hover:border-amber-500 text-amber-950 dark:text-amber-100'
          : 'bg-nx-surface border-2 border-emerald-500/80 dark:border-emerald-500/70 hover:border-emerald-600 text-nx-ink'
      }`}
    >
      {/* Top row: Number and Status pill */}
      <div className="flex items-start justify-between w-full gap-1.5">
        <div className="min-w-0 flex-1">
          <span className="text-xl sm:text-2xl font-black tracking-tight block whitespace-nowrap leading-tight text-nx-ink">
            {String(table.number).toLowerCase().includes('mesa')
              ? table.number
              : `Mesa ${table.number}`}
          </span>
          <div className="flex items-center gap-1 text-xs text-nx-ink-2 font-medium mt-0.5 whitespace-nowrap">
            <Users size={13} weight="bold" className="shrink-0" />
            <span>{table.capacity} comensales</span>
          </div>
        </div>

        <span
          className={`px-2 py-0.5 rounded-full text-xs font-extrabold uppercase tracking-wide shrink-0 whitespace-nowrap ${
            isBillRequested
              ? 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-900 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700/70'
              : isOccupied
              ? 'bg-amber-200/90 dark:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/70'
              : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70'
          }`}
        >
          {isBillRequested ? 'Cuenta pedida' : isOccupied ? 'Ocupada' : 'Libre'}
        </span>
      </div>

      {/* Bottom row: Details depending on status */}
      <div className="pt-2.5 w-full border-t border-black/5 dark:border-white/10 mt-2.5">
        {(isBillRequested || isOccupied) && table.activeOrder ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span
                className={`${
                  isBillRequested ? 'text-indigo-800 dark:text-indigo-200' : 'text-amber-800 dark:text-amber-200'
                } font-medium flex items-center gap-1 whitespace-nowrap`}
              >
                <Receipt size={13} className="shrink-0" />
                {table.activeOrder.itemCount} {table.activeOrder.itemCount === 1 ? 'ítem' : 'ítems'}
              </span>
              {openedTimeStr && (
                <span
                  className={`text-xs ${
                    isBillRequested ? 'text-indigo-700/80 dark:text-indigo-300' : 'text-amber-700/80 dark:text-amber-300'
                  } flex items-center gap-1 font-mono whitespace-nowrap`}
                >
                  <Clock size={11} className="shrink-0" />
                  {openedTimeStr}
                </span>
              )}
            </div>
            <div className="text-right">
              <span
                className={`text-base font-extrabold ${
                  isBillRequested ? 'text-indigo-950 dark:text-indigo-100' : 'text-amber-950 dark:text-amber-100'
                } tracking-tight whitespace-nowrap block`}
              >
                C$ {table.activeOrder.total.toFixed(2)}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 font-semibold text-xs whitespace-nowrap">
            <span>Abrir comanda</span>
            <PlusCircle size={18} weight="duotone" className="shrink-0" />
          </div>
        )}
      </div>
    </button>
  );
});
