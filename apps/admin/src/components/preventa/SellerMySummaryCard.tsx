import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChartBar, CircleNotch } from '@phosphor-icons/react';
import { getPreventaMySummary } from 'api-client';
import { formatCordobas } from '../../utils/preventaFormatters';
import { resolveManaguaPeriodRange } from '../../utils/preventaReportDocuments';

type SummaryPeriod = 'today' | 'week' | 'month';

const SUMMARY_PERIODS: Array<{ id: SummaryPeriod; label: string }> = [
  { id: 'today', label: 'Hoy' },
  { id: 'week', label: 'Esta semana' },
  { id: 'month', label: 'Este mes' },
];

interface SellerMySummaryCardProps {
  businessId: string;
  userId: string;
  isOnline: boolean;
}

export const SellerMySummaryCard: React.FC<SellerMySummaryCardProps> = ({
  businessId,
  userId,
  isOnline,
}) => {
  const [period, setPeriod] = useState<SummaryPeriod>('today');

  const range = useMemo(() => resolveManaguaPeriodRange(period), [period]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['preventa', 'my-summary', businessId, userId, range.from, range.to],
    queryFn: () => getPreventaMySummary({ from: range.from, to: range.to }),
    enabled: Boolean(businessId && userId && isOnline),
    staleTime: 15000,
    retry: false,
  });

  const effectivenessPct = data?.effectivenessPct ?? 0;

  return (
    <section
      aria-label="Mi resumen"
      className="bg-nx-surface rounded-2xl border border-nx-border-strong p-3.5 space-y-3 shadow-2xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center shrink-0">
            <ChartBar size={16} weight="bold" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-nx-ink leading-tight">Mi resumen</h2>
            <p className="text-xs text-nx-ink-2">
              {range.from === range.to ? range.from : `${range.from} al ${range.to}`}
            </p>
          </div>
        </div>
      </div>

      {/* Selector Hoy / Esta semana / Este mes */}
      <div className="grid grid-cols-3 gap-1 bg-nx-surface-2 p-1 rounded-xl border border-nx-border">
        {SUMMARY_PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              period === p.id
                ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                : 'text-nx-ink-2 hover:text-nx-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {!isOnline ? (
        <p className="text-xs text-nx-ink-2 py-1">
          Conectate a internet para ver tu resumen actualizado.
        </p>
      ) : isLoading ? (
        <div className="py-4 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
          <CircleNotch size={16} className="animate-spin" />
          <span>Cargando resumen…</span>
        </div>
      ) : isError || !data ? (
        <p className="text-xs text-nx-ink-2 py-1">
          No se pudo cargar tu resumen en este momento.
        </p>
      ) : (
        <div className="space-y-3">
          {/* Pedidos levantados y entregado */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-nx-surface-2 border border-nx-border p-2.5">
              <p className="text-xs text-nx-ink-2">Levantado ({data.ordersRaised})</p>
              <p className="text-sm font-bold text-nx-ink font-mono mt-0.5">
                {formatCordobas(data.raisedAmount)}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 p-2.5">
              <p className="text-xs text-emerald-700 dark:text-emerald-300">Entregado</p>
              <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200 font-mono mt-0.5">
                {formatCordobas(data.deliveredNetAmount)}
              </p>
            </div>
          </div>

          {/* Efectividad */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-nx-ink-2 font-medium">Efectividad</span>
              <span className="font-bold text-nx-ink font-mono">
                {effectivenessPct.toFixed(1)}%
              </span>
            </div>
            <div className="w-full h-2 bg-nx-surface-2 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(0, effectivenessPct))}%` }}
              />
            </div>
          </div>

          {/* Visitas */}
          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-nx-border text-center">
            <div className="rounded-xl bg-emerald-50/50 dark:bg-emerald-950/40 py-2 px-1.5">
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">Con pedido</p>
              <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200 font-mono mt-0.5">
                {data.visits.visitedWithOrder}
              </p>
            </div>
            <div className="rounded-xl bg-nx-surface-2 py-2 px-1.5">
              <p className="text-xs text-nx-ink-2 font-medium">Sin pedido</p>
              <p className="text-sm font-bold text-nx-ink font-mono mt-0.5">
                {data.visits.visitedNoOrder}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/40 py-2 px-1.5">
              <p className="text-xs text-amber-800 dark:text-amber-200 font-medium">No visitados</p>
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200 font-mono mt-0.5">
                {data.visits.notVisited}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
