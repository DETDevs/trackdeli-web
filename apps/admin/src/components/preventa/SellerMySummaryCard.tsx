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
      className="bg-white rounded-2xl border border-gray-200 p-3.5 space-y-3 shadow-2xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-gray-900 text-white flex items-center justify-center shrink-0">
            <ChartBar size={16} weight="bold" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900 leading-tight">Mi resumen</h2>
            <p className="text-xs text-gray-500">
              {range.from === range.to ? range.from : `${range.from} al ${range.to}`}
            </p>
          </div>
        </div>
      </div>

      {/* Selector Hoy / Esta semana / Este mes */}
      <div className="grid grid-cols-3 gap-1 bg-gray-100 p-1 rounded-xl border border-gray-200/80">
        {SUMMARY_PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              period === p.id
                ? 'bg-gray-900 text-white shadow-2xs'
                : 'text-gray-700 hover:text-gray-900'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {!isOnline ? (
        <p className="text-xs text-gray-500 py-1">
          Conectate a internet para ver tu resumen actualizado.
        </p>
      ) : isLoading ? (
        <div className="py-4 flex items-center justify-center gap-2 text-xs text-gray-500">
          <CircleNotch size={16} className="animate-spin" />
          <span>Cargando resumen…</span>
        </div>
      ) : isError || !data ? (
        <p className="text-xs text-gray-500 py-1">
          No se pudo cargar tu resumen en este momento.
        </p>
      ) : (
        <div className="space-y-3">
          {/* Pedidos levantados y entregado */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-gray-50 border border-gray-200/70 p-2.5">
              <p className="text-xs text-gray-500">Levantado ({data.ordersRaised})</p>
              <p className="text-sm font-bold text-gray-900 font-mono mt-0.5">
                {formatCordobas(data.raisedAmount)}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 p-2.5">
              <p className="text-xs text-emerald-700">Entregado</p>
              <p className="text-sm font-bold text-emerald-900 font-mono mt-0.5">
                {formatCordobas(data.deliveredNetAmount)}
              </p>
            </div>
          </div>

          {/* Efectividad */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-600 font-medium">Efectividad</span>
              <span className="font-bold text-gray-900 font-mono">
                {effectivenessPct.toFixed(1)}%
              </span>
            </div>
            <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(0, effectivenessPct))}%` }}
              />
            </div>
          </div>

          {/* Visitas */}
          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-gray-100 text-center">
            <div className="rounded-xl bg-emerald-50/50 py-2 px-1.5">
              <p className="text-xs text-emerald-700 font-medium">Con pedido</p>
              <p className="text-sm font-bold text-emerald-900 font-mono mt-0.5">
                {data.visits.visitedWithOrder}
              </p>
            </div>
            <div className="rounded-xl bg-gray-50 py-2 px-1.5">
              <p className="text-xs text-gray-600 font-medium">Sin pedido</p>
              <p className="text-sm font-bold text-gray-900 font-mono mt-0.5">
                {data.visits.visitedNoOrder}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/70 py-2 px-1.5">
              <p className="text-xs text-amber-800 font-medium">No visitados</p>
              <p className="text-sm font-bold text-amber-900 font-mono mt-0.5">
                {data.visits.notVisited}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
