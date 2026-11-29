import React, { useMemo } from 'react';
import {
  WarningCircle,
  X,
  Trash,
  Check,
  PaperPlaneTilt,
  CircleNotch,
} from '@phosphor-icons/react';
import type { PreorderInsufficientStockItem } from 'api-client';

export interface StockConflictLine {
  productId: string;
  presentationId: string | null;
  productName: string;
  unitName: string;
  quantity: number;
  available: number;
}

interface PreorderStockConflictModalProps {
  isOpen: boolean;
  customerName?: string;
  conflictItems: PreorderInsufficientStockItem[];
  currentLines: Array<{
    key?: string;
    productId: string;
    presentationId: string | null;
    productName: string;
    unitName: string;
    quantity: number;
  }>;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onAdjustLine: (productId: string, presentationId: string | null, nextQty: number) => void;
  onRemoveLine: (productId: string, presentationId: string | null) => void;
  onResend: () => void;
  onClose: () => void;
}

function fmtQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
}

export const PreorderStockConflictModal: React.FC<PreorderStockConflictModalProps> = ({
  isOpen,
  customerName,
  conflictItems,
  currentLines,
  isSubmitting,
  errorMessage,
  onAdjustLine,
  onRemoveLine,
  onResend,
  onClose,
}) => {
  const rows = useMemo(() => {
    return conflictItems.map((ci) => {
      const match = currentLines.find((l) => l.productId === ci.productId);
      return {
        productId: ci.productId,
        presentationId: match?.presentationId ?? null,
        name: ci.name || match?.productName || 'Producto',
        unitName: match?.unitName || '',
        requested: ci.requested,
        available: ci.available,
        currentQty: match ? match.quantity : 0,
        removed: !match,
      };
    });
  }, [conflictItems, currentLines]);

  if (!isOpen) return null;

  const hasRemainingItems = currentLines.length > 0;
  const unresolvedCount = rows.filter(
    (r) => !r.removed && r.currentQty > r.available,
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Algunos productos ya no alcanzan"
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3.5 border-b border-gray-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
              <WarningCircle size={20} weight="fill" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-gray-900 leading-snug">
                Algunos productos ya no alcanzan
              </h2>
              {customerName && (
                <p className="text-xs text-gray-500 truncate mt-0.5">{customerName}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[44px] min-w-[44px] -mr-2 -my-1.5 flex items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 cursor-pointer shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMessage}
            </div>
          )}

          <p className="text-xs text-gray-600 leading-relaxed">
            Otro vendedor reservó existencias mientras armabas el pedido. Ajustá las cantidades o
            quitá lo que ya no haya y enviá de nuevo.
          </p>

          <div className="space-y-2.5">
            {rows.map((row) => {
              const isAdjusted = !row.removed && row.currentQty <= row.available;
              return (
                <div
                  key={`${row.productId}::${row.presentationId || 'BASE'}`}
                  className={`p-3.5 rounded-2xl border space-y-2.5 ${
                    row.removed
                      ? 'bg-gray-50 border-gray-200 opacity-70'
                      : isAdjusted
                        ? 'bg-emerald-50/60 border-emerald-200'
                        : 'bg-white border-amber-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900">{row.name}</p>
                      {row.unitName && (
                        <p className="text-xs text-gray-500 mt-0.5">{row.unitName}</p>
                      )}
                    </div>
                    {row.removed ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-200 text-gray-700 shrink-0">
                        Quitado
                      </span>
                    ) : isAdjusted ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 shrink-0">
                        <Check size={12} weight="bold" />
                        <span>Ajustado a {fmtQty(row.currentQty)}</span>
                      </span>
                    ) : null}
                  </div>

                  <p className="text-xs font-semibold text-amber-900">
                    Pediste {fmtQty(row.requested)}, hay {fmtQty(row.available)}
                  </p>

                  {!row.removed && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={row.available <= 0 || isAdjusted}
                        onClick={() =>
                          onAdjustLine(row.productId, row.presentationId, row.available)
                        }
                        className="min-h-[44px] px-3 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                      >
                        Ajustar a lo que hay
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveLine(row.productId, row.presentationId)}
                        className="min-h-[44px] px-3 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash size={14} />
                        <span>Quitar</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-t border-gray-100 bg-white space-y-2 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {!hasRemainingItems && (
            <p className="text-xs text-red-600 text-center">
              Quitaste todos los productos del pedido.
            </p>
          )}
          <button
            type="button"
            disabled={isSubmitting || !hasRemainingItems || unresolvedCount > 0}
            onClick={onResend}
            className="w-full min-h-[48px] px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <CircleNotch size={16} className="animate-spin" />
            ) : (
              <PaperPlaneTilt size={16} weight="bold" />
            )}
            <span>Enviar de nuevo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
