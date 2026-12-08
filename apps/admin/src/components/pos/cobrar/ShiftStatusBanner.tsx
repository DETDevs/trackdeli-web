import React from 'react';
import { CheckCircle, WarningCircle, Plus } from '@phosphor-icons/react';
import { formatManaguaTime } from '../../../utils/dateManagua';

interface ShiftStatusBannerProps {
  isOpen: boolean;
  cashierName?: string | null;
  openedAt?: string | null;
  onOpenShiftClick: () => void;
  isLoading?: boolean;
}

export const ShiftStatusBanner: React.FC<ShiftStatusBannerProps> = ({
  isOpen,
  cashierName,
  openedAt,
  onOpenShiftClick,
  isLoading,
}) => {
  if (isLoading) {
    return (
      <div className="bg-nx-surface-2 animate-pulse rounded-xl h-10 w-full mb-3" />
    );
  }

  if (isOpen) {
    return (
      <div className="flex items-center justify-between px-3.5 py-2 bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 rounded-xl text-xs mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
          <div className="truncate text-emerald-950 dark:text-emerald-200 font-medium">
            <span className="font-bold">Caja abierta</span>
            {cashierName && <span className="text-emerald-700 dark:text-emerald-300"> · {cashierName}</span>}
            {openedAt && (
              <span className="text-emerald-600/80 dark:text-emerald-300 text-xs ml-1">
                ({formatManaguaTime(openedAt)})
              </span>
            )}
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200 uppercase tracking-wider shrink-0 bg-emerald-100/70 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md">
          <CheckCircle size={12} weight="bold" />
          Turno activo
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl text-xs mb-3 gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <WarningCircle size={18} className="text-amber-600 dark:text-amber-300 shrink-0" weight="fill" />
        <div className="min-w-0">
          <div className="font-bold text-amber-950 dark:text-amber-200">Caja cerrada</div>
          <div className="text-xs text-amber-700 dark:text-amber-300 truncate">
            Debes abrir turno para registrar ventas
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenShiftClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink font-semibold text-xs rounded-lg transition-colors cursor-pointer shrink-0 shadow-2xs"
      >
        <Plus size={13} weight="bold" />
        <span>Abrir turno</span>
      </button>
    </div>
  );
};
