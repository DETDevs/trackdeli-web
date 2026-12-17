import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowsClockwise,
  CheckCircle,
  CurrencyDollar,
  FileText,
  Info,
  Sparkle,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react';
import { TopBar } from '../components/layout/TopBar';
import { useAiInvoiceUsage } from '../hooks/useAiInvoiceUsage';
import { useBusinesses } from '../hooks/useBusinesses';

function getCurrentManaguaMonth(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Managua',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    if (y && m) return `${y}-${m}`;
  } catch {
    // fallback local
  }
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const formatInt = (n?: number | null): string =>
  new Intl.NumberFormat('es-NI', { maximumFractionDigits: 0 }).format(Number(n || 0));

const formatUsd = (n?: number | null): string => {
  const val = Number(n || 0);
  if (val > 0 && val < 0.01) {
    return `US$ ${val.toFixed(4)}`;
  }
  return `US$ ${val.toFixed(2)}`;
};

export const AiUsagePage: React.FC = () => {
  const [month, setMonth] = useState<string>(() => getCurrentManaguaMonth());
  const [businessId, setBusinessId] = useState<string>('');

  const { data: businessesList } = useBusinesses();
  const { data, isLoading, isFetching, isError, error, refetch } = useAiInvoiceUsage({
    month,
    businessId: businessId || undefined,
  });

  const businessOptions = useMemo(() => {
    const raw = Array.isArray(businessesList)
      ? businessesList
      : Array.isArray((businessesList as any)?.data)
        ? (businessesList as any).data
        : [];
    return [...raw].sort((a: any, b: any) =>
      String(a.name || '').localeCompare(String(b.name || '')),
    );
  }, [businessesList]);

  const totals = data?.totals || {
    totalScans: 0,
    okScans: 0,
    errorScans: 0,
    totalPages: 0,
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
  };
  const rows = data?.businesses || [];
  const totalTokens = Number(totals.inputTokens || 0) + Number(totals.outputTokens || 0);
  const hasAnyScans = Number(totals.totalScans || 0) > 0 && rows.length > 0;

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <TopBar
        title="Uso de IA"
        subtitle="Lecturas de facturas con IA, tokens consumidos y costo estimado por negocio"
        actions={
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="min-h-[38px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise size={15} className={isFetching ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
        }
      />

      <main className="p-4 lg:p-8 space-y-5 max-w-7xl w-full mx-auto">
        {/* Filtros */}
        <div className="bg-nx-surface border border-nx-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="space-y-1 min-w-0 sm:w-52">
            <label
              htmlFor="ai-usage-month"
              className="block text-xs font-semibold text-nx-ink-2"
            >
              Mes
            </label>
            <input
              id="ai-usage-month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            />
          </div>

          <div className="space-y-1 min-w-0 flex-1 sm:max-w-sm">
            <label
              htmlFor="ai-usage-business"
              className="block text-xs font-semibold text-nx-ink-2"
            >
              Negocio (opcional)
            </label>
            <select
              id="ai-usage-business"
              value={businessId}
              onChange={(e) => setBusinessId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink cursor-pointer"
            >
              <option value="">Todos los negocios</option>
              {businessOptions.map((b: any) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs text-nx-ink-3 sm:ml-auto">
            Zona horaria: <span className="font-mono">{data?.timezone || 'America/Managua'}</span>
          </div>
        </div>

        {/* Aviso de costo estimado */}
        <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/60 flex items-start gap-2.5 text-xs text-blue-950 dark:text-blue-200">
          <Info size={18} weight="fill" className="text-blue-600 dark:text-blue-300 shrink-0 mt-0.5" />
          <span>
            El costo mostrado en US$ es una <strong>estimación</strong> calculada a partir de
            los tokens de entrada y salida reportados por el proveedor de IA.
          </span>
        </div>

        {/* Error */}
        {isError && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-200">
            <WarningCircle size={18} weight="fill" className="shrink-0 mt-0.5" />
            <span>
              {(error as any)?.response?.data?.message ||
                'No se pudo cargar el uso mensual de IA.'}
            </span>
          </div>
        )}

        {/* Tarjetas de totales del mes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-nx-surface border border-nx-border rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span>Lecturas correctas</span>
              <CheckCircle size={17} weight="duotone" className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-xl font-bold font-mono text-nx-ink">
              {isLoading ? '—' : formatInt(totals.okScans)}
            </p>
            <p className="text-xs text-nx-ink-3">
              Total intentos: {formatInt(totals.totalScans)}
            </p>
          </div>

          <div className="bg-nx-surface border border-nx-border rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span>Lecturas con error</span>
              <XCircle size={17} weight="duotone" className="text-red-600 dark:text-red-400" />
            </div>
            <p className="text-xl font-bold font-mono text-nx-ink">
              {isLoading ? '—' : formatInt(totals.errorScans)}
            </p>
            <p className="text-xs text-nx-ink-3">Fallos y rechazos</p>
          </div>

          <div className="bg-nx-surface border border-nx-border rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span>Páginas</span>
              <FileText size={17} weight="duotone" className="text-blue-600 dark:text-blue-400" />
            </div>
            <p className="text-xl font-bold font-mono text-nx-ink">
              {isLoading ? '—' : formatInt(totals.totalPages)}
            </p>
            <p className="text-xs text-nx-ink-3">Fotos y páginas PDF</p>
          </div>

          <div className="bg-nx-surface border border-nx-border rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span>Tokens</span>
              <Sparkle size={17} weight="duotone" className="text-purple-600 dark:text-purple-400" />
            </div>
            <p className="text-xl font-bold font-mono text-nx-ink">
              {isLoading ? '—' : formatInt(totalTokens)}
            </p>
            <p className="text-xs text-nx-ink-3 font-mono">
              In {formatInt(totals.inputTokens)} · Out {formatInt(totals.outputTokens)}
            </p>
          </div>

          <div className="bg-nx-surface border border-nx-border rounded-xl p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span>Costo estimado</span>
              <CurrencyDollar size={17} weight="duotone" className="text-amber-600 dark:text-amber-400" />
            </div>
            <p className="text-xl font-bold font-mono text-nx-ink">
              {isLoading ? '—' : formatUsd(totals.estimatedCostUsd)}
            </p>
            <p className="text-xs text-nx-ink-3">Estimación mensual en US$</p>
          </div>
        </div>

        {/* Tabla por negocio */}
        <div className="bg-nx-surface border border-nx-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-nx-border flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-nx-ink">Uso por negocio</h3>
            <span className="text-xs text-nx-ink-3 font-mono">{data?.month || month}</span>
          </div>

          {isLoading ? (
            <div className="p-8 text-center text-xs text-nx-ink-2">
              Cargando uso de lecturas con IA...
            </div>
          ) : !hasAnyScans && rows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Sparkle size={28} className="mx-auto text-nx-ink-3" />
              <p className="text-sm font-semibold text-nx-ink">
                Todavía no hay lecturas este mes.
              </p>
              <p className="text-xs text-nx-ink-2">
                Cuando algún negocio escanee una factura con IA, su uso aparecerá acá.
              </p>
            </div>
          ) : (
            <>
              {!hasAnyScans && (
                <div className="px-4 py-3 bg-nx-surface-2/60 border-b border-nx-border text-xs text-nx-ink-2">
                  Todavía no hay lecturas este mes.
                </div>
              )}

              {/* Vista móvil */}
              <div className="md:hidden divide-y divide-nx-border">
                {rows.map((row) => {
                  const rowTokens = Number(row.inputTokens || 0) + Number(row.outputTokens || 0);
                  return (
                    <div key={row.businessId} className="p-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/businesses/${row.businessId}`}
                          className="font-semibold text-nx-ink hover:underline break-words"
                        >
                          {row.businessName}
                        </Link>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${
                            row.aiInvoiceScanEnabled
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60'
                              : 'bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong'
                          }`}
                        >
                          {row.aiInvoiceScanEnabled ? 'Activado' : 'Apagado'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-nx-ink-2">
                        <span>Límite diario: <strong className="font-mono text-nx-ink">{formatInt(row.aiInvoiceScanDailyLimit)}</strong></span>
                        <span>Páginas: <strong className="font-mono text-nx-ink">{formatInt(row.totalPages)}</strong></span>
                        <span>Lecturas OK: <strong className="font-mono text-emerald-700 dark:text-emerald-300">{formatInt(row.okScans)}</strong></span>
                        <span>Errores: <strong className="font-mono text-red-700 dark:text-red-300">{formatInt(row.errorScans)}</strong></span>
                        <span>Tokens: <strong className="font-mono text-nx-ink">{formatInt(rowTokens)}</strong></span>
                        <span>Costo est.: <strong className="font-mono text-nx-ink">{formatUsd(row.estimatedCostUsd)}</strong></span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Vista escritorio */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-nx-border bg-nx-surface-2/60 text-nx-ink-2">
                      <th className="py-3 px-4 font-semibold">Negocio</th>
                      <th className="py-3 px-3 font-semibold">Interruptor</th>
                      <th className="py-3 px-3 font-semibold text-right">Límite diario</th>
                      <th className="py-3 px-3 font-semibold text-right">Lecturas OK</th>
                      <th className="py-3 px-3 font-semibold text-right">Errores</th>
                      <th className="py-3 px-3 font-semibold text-right">Páginas</th>
                      <th className="py-3 px-3 font-semibold text-right">Tokens</th>
                      <th className="py-3 px-4 font-semibold text-right">Costo estimado US$</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nx-border">
                    {rows.map((row) => {
                      const rowTokens =
                        Number(row.inputTokens || 0) + Number(row.outputTokens || 0);
                      return (
                        <tr
                          key={row.businessId}
                          className="hover:bg-nx-surface-2/40 transition-colors"
                        >
                          <td className="py-3 px-4 font-semibold text-nx-ink">
                            <Link
                              to={`/businesses/${row.businessId}`}
                              className="hover:underline"
                            >
                              {row.businessName}
                            </Link>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                row.aiInvoiceScanEnabled
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60'
                                  : 'bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong'
                              }`}
                            >
                              {row.aiInvoiceScanEnabled ? 'Activado' : 'Apagado'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-nx-ink">
                            {formatInt(row.aiInvoiceScanDailyLimit)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            {formatInt(row.okScans)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-red-700 dark:text-red-300">
                            {formatInt(row.errorScans)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-nx-ink">
                            {formatInt(row.totalPages)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-nx-ink">
                            {formatInt(rowTokens)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-nx-ink">
                            {formatUsd(row.estimatedCostUsd)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
