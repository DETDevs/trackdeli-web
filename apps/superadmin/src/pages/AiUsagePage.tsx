import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowsClockwise,
  ArrowUp,
  CaretDown,
  CaretUp,
  CheckCircle,
  Clock,
  CurrencyDollar,
  MagnifyingGlass,
  Sparkle,
  Warning,
  WarningCircle,
  X,
  XCircle,
} from '@phosphor-icons/react';
import { TopBar } from '../components/layout/TopBar';
import {
  useAiInvoiceRecentScans,
  useAiInvoiceUsage,
  type AiInvoiceUsageBusinessRow,
} from '../hooks/useAiInvoiceUsage';
import { useBusinesses } from '../hooks/useBusinesses';

const ERROR_CODE_LABELS: Record<string, string> = {
  INVOICE_AI_RATE_LIMITED: 'Google limitó las solicitudes',
  INVOICE_AI_TIMEOUT: 'La lectura tardó demasiado',
  INVOICE_AI_UNAVAILABLE: 'El servicio de lectura no respondió',
  INVOICE_AI_MODEL_UNAVAILABLE: 'Modelo no disponible',
  INVOICE_AI_TOO_LONG: 'Factura demasiado larga',
};

function formatErrorCode(code?: string | null): string {
  if (!code) return 'Error sin código';
  return ERROR_CODE_LABELS[code] || code;
}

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

function formatManaguaDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('es-NI', {
      timeZone: 'America/Managua',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleString('es-NI');
  }
}

const formatInt = (n?: number | null): string => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  return new Intl.NumberFormat('es-NI', { maximumFractionDigits: 0 }).format(Number(n));
};

const formatUsd2 = (n?: number | null): string => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  return `US$ ${Number(n).toFixed(2)}`;
};

const formatEventUsd = (n?: number | null): string => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  const val = Number(n);
  if (val > 0 && val < 0.01) return `US$ ${val.toFixed(4)}`;
  return `US$ ${val.toFixed(2)}`;
};

const formatDurationSec = (ms?: number | null): string => {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return '—';
  return `${(Number(ms) / 1000).toFixed(1)} s`;
};

const formatThresholdUsd = (n: number): string =>
  Number.isInteger(n) ? String(n) : n.toFixed(2);

const normalizeRefSearch = (raw: string): string =>
  raw.trim().replace(/^#+/, '').trim().toLowerCase();

const REF_PATTERN = /^[0-9a-f-]{6,36}$/i;

const shortScanRef = (id?: string | null): string =>
  id ? String(id).trim().slice(0, 8).toLowerCase() : '—';

interface ErrorBreakdownState {
  title: string;
  errorsByCode: Record<string, number>;
  totalErrors: number;
}

export const AiUsagePage: React.FC = () => {
  const [month, setMonth] = useState<string>(() => getCurrentManaguaMonth());
  const [businessId, setBusinessId] = useState<string>('');
  const [costSortDir, setCostSortDir] = useState<'desc' | 'asc'>('desc');
  const [errorBreakdown, setErrorBreakdown] = useState<ErrorBreakdownState | null>(null);

  // Filtros de "Últimos eventos"
  const [recentStatus, setRecentStatus] = useState<'ALL' | 'ERROR'>('ALL');
  const [recentBusinessId, setRecentBusinessId] = useState<string>('');
  const [recentRefInput, setRecentRefInput] = useState<string>('');
  const [appliedRefQuery, setAppliedRefQuery] = useState<string>('');
  const [refSearchError, setRefSearchError] = useState<string | null>(null);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  const { data: businessesList } = useBusinesses();
  const {
    data: usageData,
    isLoading: isUsageLoading,
    isFetching: isUsageFetching,
    isError: isUsageError,
    error: usageError,
    refetch: refetchUsage,
  } = useAiInvoiceUsage({
    month,
    businessId: businessId || undefined,
  });

  const {
    data: recentData,
    isLoading: isRecentLoading,
    isFetching: isRecentFetching,
    isError: isRecentError,
    error: recentError,
    refetch: refetchRecent,
  } = useAiInvoiceRecentScans({
    businessId: recentBusinessId || undefined,
    status: recentStatus === 'ERROR' ? 'ERROR' : undefined,
    limit: 50,
    id: appliedRefQuery || undefined,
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

  const totals = usageData?.totals;
  const alerts = usageData?.alerts;
  const rawRows: AiInvoiceUsageBusinessRow[] = usageData?.businesses || [];

  const sortedRows = useMemo(() => {
    const copy = [...rawRows];
    copy.sort((a, b) => {
      const ca =
        a.estimatedCostUsd === null || a.estimatedCostUsd === undefined
          ? -1
          : Number(a.estimatedCostUsd);
      const cb =
        b.estimatedCostUsd === null || b.estimatedCostUsd === undefined
          ? -1
          : Number(b.estimatedCostUsd);
      if (ca !== cb) {
        return costSortDir === 'desc' ? cb - ca : ca - cb;
      }
      return a.businessName.localeCompare(b.businessName);
    });
    return copy;
  }, [rawRows, costSortDir]);

  const monthlyCost = totals?.estimatedCostUsd ?? null;
  const monthlyThreshold = alerts?.monthlyThresholdUsd ?? null;
  const isMonthlyOverThreshold =
    monthlyCost !== null &&
    monthlyThreshold !== null &&
    Number(monthlyCost) > Number(monthlyThreshold);

  const totalScansCount = Number(totals?.totalScans ?? 0);
  const totalOkCount = Number(totals?.okScans ?? 0);
  const totalErrorCount = Number(totals?.errorScans ?? 0);
  const totalTokensCount =
    totals?.totalTokens ??
    Number(totals?.inputTokens || 0) + Number(totals?.outputTokens || 0);
  const hasAnyScans = totalScansCount > 0 && sortedRows.length > 0;

  const recentItems = recentData?.items || [];

  // Respaldo en cliente con startsWith si el API aún no soporta el parámetro `id` (382k)
  const visibleRecentItems = useMemo(() => {
    if (!appliedRefQuery) return recentItems;
    return recentItems.filter((ev) =>
      String(ev.id || '').toLowerCase().startsWith(appliedRefQuery),
    );
  }, [recentItems, appliedRefQuery]);

  const handleApplyRefSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeRefSearch(recentRefInput);
    if (!clean) {
      setAppliedRefQuery('');
      setRefSearchError(null);
      return;
    }
    if (!REF_PATTERN.test(clean)) {
      setRefSearchError(
        'Ingresá al menos 6 caracteres de la referencia (hexadecimal o UUID, con o sin #).',
      );
      return;
    }
    setRefSearchError(null);
    setAppliedRefQuery(clean);
  };

  const handleClearRefSearch = () => {
    setRecentRefInput('');
    setAppliedRefQuery('');
    setRefSearchError(null);
  };

  const toggleExpandEvent = (id: string) => {
    setExpandedEventId((prev) => (prev === id ? null : id));
  };

  const openMonthlyErrors = () => {
    setErrorBreakdown({
      title: `Errores del mes (${usageData?.month || month})`,
      errorsByCode: totals?.errorsByCode || {},
      totalErrors: totalErrorCount,
    });
  };

  const openBusinessErrors = (row: AiInvoiceUsageBusinessRow) => {
    setErrorBreakdown({
      title: `Errores de ${row.businessName}`,
      errorsByCode: row.errorsByCode || {},
      totalErrors: Number(row.errorScans || 0),
    });
  };

  const handleRefreshAll = () => {
    refetchUsage();
    refetchRecent();
  };

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <TopBar
        title="Uso de IA"
        subtitle="Costos estimados, lecturas y errores de facturas con IA por negocio"
        actions={
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={isUsageFetching || isRecentFetching}
            className="min-h-[38px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise
              size={15}
              className={isUsageFetching || isRecentFetching ? 'animate-spin' : ''}
            />
            <span>Actualizar</span>
          </button>
        }
      />

      <main className="p-4 lg:p-8 space-y-5 max-w-7xl w-full mx-auto overflow-x-hidden">
        {/* Filtros del resumen mensual */}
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
            Zona horaria:{' '}
            <span className="font-mono">{usageData?.timezone || 'America/Managua'}</span>
          </div>
        </div>

        {/* Error de carga del resumen */}
        {isUsageError && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-800 dark:text-red-200">
            <div className="flex items-start gap-2.5 min-w-0">
              <WarningCircle size={18} weight="fill" className="shrink-0 mt-0.5" />
              <span className="break-words">
                {(usageError as any)?.response?.data?.message ||
                  'No se pudo cargar el resumen mensual de uso de IA.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => refetchUsage()}
              className="min-h-[36px] px-3.5 rounded-lg border border-red-300 dark:border-red-700 bg-nx-surface hover:bg-red-100 dark:hover:bg-red-900/40 text-xs font-semibold text-red-900 dark:text-red-100 shrink-0 cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* Tarjetas de resumen arriba (4) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. Costo estimado del mes */}
          <div
            data-testid="ai-monthly-cost-card"
            className={`rounded-xl border p-4 space-y-1.5 ${
              isMonthlyOverThreshold
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                : 'bg-nx-surface border-nx-border'
            }`}
          >
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span className="font-medium">Costo estimado del mes</span>
              <CurrencyDollar
                size={18}
                weight="duotone"
                className={
                  isMonthlyOverThreshold
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-amber-600 dark:text-amber-400'
                }
              />
            </div>
            <p className="text-xl font-bold font-mono text-nx-ink">
              {isUsageLoading ? '—' : formatUsd2(monthlyCost)}
            </p>
            {isMonthlyOverThreshold && monthlyThreshold !== null && (
              <p
                data-testid="ai-monthly-threshold-alert"
                className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1"
              >
                <Warning size={14} weight="fill" className="shrink-0" />
                <span>
                  Pasó el umbral de US$ {formatThresholdUsd(monthlyThreshold)} del mes
                </span>
              </p>
            )}
            <p className="text-xs text-nx-ink-3">
              Estimado. El gasto real está en Google Cloud, Facturación.
            </p>
          </div>

          {/* 2. Lecturas correctas */}
          <div className="bg-nx-surface border border-nx-border rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span className="font-medium">Lecturas correctas</span>
              <CheckCircle
                size={18}
                weight="duotone"
                className="text-emerald-600 dark:text-emerald-400"
              />
            </div>
            <p className="text-xl font-bold font-mono text-nx-ink">
              {isUsageLoading ? '—' : formatInt(totalOkCount)}
            </p>
            <p className="text-xs text-nx-ink-3">
              {isUsageLoading
                ? 'Cargando...'
                : `Total: ${formatInt(totalScansCount)} · Tokens: ${formatInt(totalTokensCount)}`}
            </p>
          </div>

          {/* 3. Lecturas con error (clicable para desglose) */}
          <button
            type="button"
            data-testid="ai-monthly-errors-card"
            onClick={openMonthlyErrors}
            className="text-left bg-nx-surface border border-nx-border hover:border-nx-border-strong rounded-xl p-4 space-y-1.5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span className="font-medium">Lecturas con error</span>
              <XCircle
                size={18}
                weight="duotone"
                className="text-red-600 dark:text-red-400"
              />
            </div>
            <p
              className={`text-xl font-bold font-mono ${
                totalErrorCount > 0
                  ? 'text-red-700 dark:text-red-300'
                  : 'text-nx-ink'
              }`}
            >
              {isUsageLoading ? '—' : formatInt(totalErrorCount)}
            </p>
            <p className="text-xs text-blue-700 dark:text-blue-300 font-medium">
              {totalErrorCount > 0 ? 'Ver desglose por tipo' : 'Sin errores registrados'}
            </p>
          </button>

          {/* 4. Tiempo promedio */}
          <div className="bg-nx-surface border border-nx-border rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-nx-ink-2">
              <span className="font-medium">Tiempo promedio</span>
              <Clock
                size={18}
                weight="duotone"
                className="text-blue-600 dark:text-blue-400"
              />
            </div>
            <p className="text-xl font-bold font-mono text-nx-ink">
              {isUsageLoading ? '—' : formatDurationSec(totals?.avgDurationMs)}
            </p>
            <p className="text-xs text-nx-ink-3">
              Páginas procesadas: {isUsageLoading ? '—' : formatInt(totals?.totalPages ?? 0)}
            </p>
          </div>
        </div>

        {/* Tabla por negocio */}
        <div className="bg-nx-surface border border-nx-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-nx-border flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-nx-ink">Uso por negocio</h3>
              <span className="text-xs text-nx-ink-3 font-mono">
                {usageData?.month || month}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCostSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
              className="md:hidden min-h-[34px] px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Costo</span>
              {costSortDir === 'desc' ? (
                <ArrowDown size={13} weight="bold" />
              ) : (
                <ArrowUp size={13} weight="bold" />
              )}
            </button>
          </div>

          {isUsageLoading ? (
            <div className="p-8 text-center text-xs text-nx-ink-2">
              Cargando uso de lecturas con IA...
            </div>
          ) : !hasAnyScans && sortedRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Sparkle size={28} className="mx-auto text-nx-ink-3" />
              <p className="text-sm font-semibold text-nx-ink">
                Todavía no hay lecturas este mes
              </p>
              <p className="text-xs text-nx-ink-2">
                Cuando algún negocio lea una factura con IA, su uso aparecerá acá.
              </p>
            </div>
          ) : (
            <>
              {!hasAnyScans && (
                <div className="px-4 py-3 bg-nx-surface-2/60 border-b border-nx-border text-xs text-nx-ink-2">
                  Todavía no hay lecturas este mes
                </div>
              )}

              {/* Vista móvil en tarjetas (sin scroll horizontal) */}
              <div className="md:hidden divide-y divide-nx-border">
                {sortedRows.map((row) => {
                  const rowTokens =
                    row.totalTokens ??
                    Number(row.inputTokens || 0) + Number(row.outputTokens || 0);
                  const rowErrors = Number(row.errorScans || 0);
                  return (
                    <div
                      key={row.businessId}
                      data-testid={`ai-business-card-${row.businessId}`}
                      className="p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <Link
                            to={`/businesses/${row.businessId}`}
                            className="font-semibold text-nx-ink hover:underline break-words block"
                          >
                            {row.businessName}
                          </Link>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${
                                row.aiInvoiceScanEnabled
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60'
                                  : 'bg-nx-surface-2 text-nx-ink-2 border-nx-border-strong'
                              }`}
                            >
                              {row.aiInvoiceScanEnabled ? 'Activado' : 'Apagado'}
                            </span>
                            {row.overThreshold && (
                              <span className="px-2 py-0.5 rounded-full text-xs font-semibold border bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800/60">
                                Revisar
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-xs text-nx-ink-3 block">Costo est.</span>
                          <span
                            className={`text-sm font-bold font-mono ${
                              row.overThreshold
                                ? 'text-red-700 dark:text-red-300'
                                : 'text-nx-ink'
                            }`}
                          >
                            {formatUsd2(row.estimatedCostUsd)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-nx-ink-2">
                        <span>
                          Lecturas OK:{' '}
                          <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                            {formatInt(row.okScans)}
                          </strong>
                        </span>
                        <span>
                          Con error:{' '}
                          {rowErrors > 0 ? (
                            <button
                              type="button"
                              onClick={() => openBusinessErrors(row)}
                              className="font-mono font-bold text-red-700 dark:text-red-300 underline cursor-pointer"
                            >
                              {formatInt(rowErrors)}
                            </button>
                          ) : (
                            <strong className="font-mono text-nx-ink">0</strong>
                          )}
                        </span>
                        <span>
                          Tiempo prom.:{' '}
                          <strong className="font-mono text-nx-ink">
                            {formatDurationSec(row.avgDurationMs)}
                          </strong>
                        </span>
                        <span>
                          Límite diario:{' '}
                          <strong className="font-mono text-nx-ink">
                            {formatInt(row.aiInvoiceScanDailyLimit)}
                          </strong>
                        </span>
                        <span>
                          Páginas:{' '}
                          <strong className="font-mono text-nx-ink">
                            {formatInt(row.totalPages)}
                          </strong>
                        </span>
                        <span>
                          Tokens:{' '}
                          <strong className="font-mono text-nx-ink">
                            {formatInt(rowTokens)}
                          </strong>
                        </span>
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
                      <th className="py-3 px-3 font-semibold text-right">Con error</th>
                      <th className="py-3 px-3 font-semibold text-right">Tiempo promedio</th>
                      <th className="py-3 px-3 font-semibold text-right">Tokens</th>
                      <th className="py-3 px-4 font-semibold text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setCostSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
                          }
                          className="inline-flex items-center gap-1 font-semibold text-nx-ink hover:underline cursor-pointer"
                        >
                          <span>Costo estimado (US$)</span>
                          {costSortDir === 'desc' ? (
                            <ArrowDown size={13} weight="bold" />
                          ) : (
                            <ArrowUp size={13} weight="bold" />
                          )}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nx-border">
                    {sortedRows.map((row) => {
                      const rowTokens =
                        row.totalTokens ??
                        Number(row.inputTokens || 0) + Number(row.outputTokens || 0);
                      const rowErrors = Number(row.errorScans || 0);
                      return (
                        <tr
                          key={row.businessId}
                          data-testid={`ai-business-row-${row.businessId}`}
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
                          <td className="py-3 px-3 text-right font-mono">
                            {rowErrors > 0 ? (
                              <button
                                type="button"
                                data-testid={`ai-business-errors-btn-${row.businessId}`}
                                onClick={() => openBusinessErrors(row)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 font-bold underline cursor-pointer"
                              >
                                {formatInt(rowErrors)}
                              </button>
                            ) : (
                              <span className="text-nx-ink-2">0</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-nx-ink">
                            {formatDurationSec(row.avgDurationMs)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-nx-ink">
                            {formatInt(rowTokens)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono">
                            <div className="inline-flex items-center justify-end gap-2">
                              <span
                                className={
                                  row.overThreshold
                                    ? 'font-bold text-red-700 dark:text-red-300'
                                    : 'font-semibold text-nx-ink'
                                }
                              >
                                {formatUsd2(row.estimatedCostUsd)}
                              </span>
                              {row.overThreshold && (
                                <span
                                  data-testid={`ai-business-over-badge-${row.businessId}`}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800/60 font-sans"
                                >
                                  Revisar
                                </span>
                              )}
                            </div>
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

        {/* Sección "Últimos eventos" (últimos 50) */}
        <div
          data-testid="ai-recent-events-section"
          className="bg-nx-surface border border-nx-border rounded-xl overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-nx-border flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-nx-ink">Últimos eventos</h3>
              <p className="text-xs text-nx-ink-2">
                Últimas 50 lecturas registradas (hora de Managua).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Buscador por referencia (#, prefijo >= 6 o UUID completo) */}
              <form
                onSubmit={handleApplyRefSearch}
                className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto"
              >
                <div className="relative flex-1 sm:flex-initial sm:w-52">
                  <MagnifyingGlass
                    size={14}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-nx-ink-3"
                  />
                  <input
                    id="ai-recent-ref-input"
                    type="text"
                    value={recentRefInput}
                    onChange={(e) => {
                      setRecentRefInput(e.target.value);
                      if (refSearchError) setRefSearchError(null);
                    }}
                    placeholder="Buscar por ref (ej. #a1b2c3d4)"
                    aria-label="Buscar por ref"
                    className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink placeholder:font-sans placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="ai-recent-ref-submit"
                  className="min-h-[36px] px-3 rounded-lg bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold cursor-pointer shrink-0"
                >
                  Buscar
                </button>
                {(recentRefInput || appliedRefQuery) && (
                  <button
                    type="button"
                    data-testid="ai-recent-ref-clear"
                    onClick={handleClearRefSearch}
                    className="min-h-[36px] px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer shrink-0"
                  >
                    Limpiar
                  </button>
                )}
              </form>

              {/* Filtro Todos / Solo errores */}
              <div
                role="group"
                aria-label="Filtrar eventos por resultado"
                className="inline-flex rounded-lg border border-nx-border-strong bg-nx-surface-2 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setRecentStatus('ALL')}
                  className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    recentStatus === 'ALL'
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setRecentStatus('ERROR')}
                  className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    recentStatus === 'ERROR'
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  Solo errores
                </button>
              </div>

              {/* Filtro por negocio */}
              <select
                aria-label="Filtrar últimos eventos por negocio"
                id="ai-recent-business"
                value={recentBusinessId}
                onChange={(e) => setRecentBusinessId(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink cursor-pointer max-w-full sm:max-w-[220px]"
              >
                <option value="">Todos los negocios</option>
                {businessOptions.map((b: any) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-testid="ai-recent-refresh-btn"
                onClick={() => refetchRecent()}
                disabled={isRecentFetching}
                className="min-h-[36px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ArrowsClockwise
                  size={14}
                  className={isRecentFetching ? 'animate-spin' : ''}
                />
                <span>Actualizar</span>
              </button>
            </div>
          </div>

          {refSearchError && (
            <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
              {refSearchError}
            </div>
          )}

          {isRecentError ? (
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200">
              <div className="flex items-start gap-2 min-w-0">
                <WarningCircle size={18} weight="fill" className="shrink-0 mt-0.5" />
                <span className="break-words">
                  {(recentError as any)?.response?.data?.message ||
                    'No se pudieron cargar los últimos eventos.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => refetchRecent()}
                className="min-h-[36px] px-3.5 rounded-lg border border-red-300 dark:border-red-700 bg-nx-surface hover:bg-red-100 dark:hover:bg-red-900/40 text-xs font-semibold text-red-900 dark:text-red-100 shrink-0 cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          ) : isRecentLoading ? (
            <div className="p-8 text-center text-xs text-nx-ink-2">
              Cargando últimos eventos...
            </div>
          ) : visibleRecentItems.length === 0 ? (
            <div
              data-testid="ai-recent-empty"
              className="p-8 text-center text-xs text-nx-ink-2"
            >
              {appliedRefQuery
                ? 'No se encontró esa referencia'
                : recentStatus === 'ERROR'
                  ? 'No hubo errores'
                  : 'Todavía no hay lecturas este mes'}
            </div>
          ) : (
            <>
              {/* Vista móvil de últimos eventos (tarjetas desplegables sin scroll horizontal) */}
              <div className="md:hidden divide-y divide-nx-border">
                {visibleRecentItems.map((ev) => {
                  const isOk = String(ev.status).toUpperCase() === 'OK';
                  const causeText = !isOk ? formatErrorCode(ev.errorCode) : null;
                  const isExpanded = expandedEventId === ev.id;
                  return (
                    <div
                      key={ev.id}
                      data-testid={`ai-recent-card-${ev.id}`}
                      onClick={() => toggleExpandEvent(ev.id)}
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleExpandEvent(ev.id);
                        }
                      }}
                      className="p-4 space-y-2 text-xs hover:bg-nx-surface-2/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              data-testid={`ai-recent-card-ref-${ev.id}`}
                              className="px-1.5 py-0.5 rounded bg-nx-surface-2 border border-nx-border font-mono text-xs font-semibold text-nx-ink-2"
                            >
                              {shortScanRef(ev.id)}
                            </span>
                            <Link
                              to={`/businesses/${ev.businessId}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-semibold text-nx-ink hover:underline break-words"
                            >
                              {ev.businessName}
                            </Link>
                          </div>
                          <span className="text-nx-ink-3 font-mono block mt-0.5">
                            {formatManaguaDateTime(ev.createdAt)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${
                              isOk
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60'
                                : 'bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800/60'
                            }`}
                          >
                            {isOk ? 'Correcta' : 'Error'}
                          </span>
                          {isExpanded ? (
                            <CaretUp size={14} className="text-nx-ink-3" />
                          ) : (
                            <CaretDown size={14} className="text-nx-ink-3" />
                          )}
                        </div>
                      </div>

                      {!isOk && (
                        <div className="space-y-0.5">
                          <p className="font-medium text-red-800 dark:text-red-200 break-words">
                            {causeText}
                          </p>
                          {ev.providerMessage && !isExpanded && (
                            <p
                              title={ev.providerMessage}
                              className="text-nx-ink-3 truncate"
                            >
                              {ev.providerMessage}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 text-nx-ink-2 pt-1 border-t border-nx-border/60">
                        <span>
                          Tiempo:{' '}
                          <strong className="font-mono text-nx-ink">
                            {formatDurationSec(ev.durationMs)}
                          </strong>
                        </span>
                        <span>
                          Costo:{' '}
                          <strong className="font-mono text-nx-ink">
                            {formatEventUsd(ev.estimatedCostUsd)}
                          </strong>
                        </span>
                      </div>

                      {isExpanded && (
                        <div
                          data-testid={`ai-recent-detail-mobile-${ev.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-2 p-3 rounded-xl bg-nx-surface-2/80 border border-nx-border space-y-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="text-nx-ink-3 block">Referencia (UUID)</span>
                            <span className="font-mono text-nx-ink break-all">{ev.id}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="min-w-0">
                              <span className="text-nx-ink-3 block">Modelo</span>
                              <span className="font-mono text-nx-ink break-words">
                                {ev.model || '—'}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <span className="text-nx-ink-3 block">Intentos</span>
                              <span className="font-mono text-nx-ink">
                                {ev.attempts !== null && ev.attempts !== undefined
                                  ? formatInt(ev.attempts)
                                  : '—'}
                              </span>
                            </div>
                            <div className="min-w-0 col-span-2">
                              <span className="text-nx-ink-3 block">Estado del proveedor</span>
                              <span className="font-mono text-nx-ink">
                                {ev.providerStatus !== null && ev.providerStatus !== undefined
                                  ? String(ev.providerStatus)
                                  : '—'}
                              </span>
                            </div>
                          </div>
                          {ev.providerMessage && (
                            <div className="min-w-0 pt-1 border-t border-nx-border/60">
                              <span className="text-nx-ink-3 block">
                                Mensaje del proveedor
                              </span>
                              <p className="text-nx-ink break-words whitespace-pre-wrap mt-0.5">
                                {ev.providerMessage}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Vista escritorio de últimos eventos */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-nx-border bg-nx-surface-2/60 text-nx-ink-2">
                      <th className="py-3 px-4 font-semibold">Ref</th>
                      <th className="py-3 px-3 font-semibold">Fecha y hora</th>
                      <th className="py-3 px-3 font-semibold">Negocio</th>
                      <th className="py-3 px-3 font-semibold">Resultado</th>
                      <th className="py-3 px-3 font-semibold text-right">Tiempo</th>
                      <th className="py-3 px-4 font-semibold text-right">Costo estimado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nx-border">
                    {visibleRecentItems.map((ev) => {
                      const isOk = String(ev.status).toUpperCase() === 'OK';
                      const causeText = !isOk ? formatErrorCode(ev.errorCode) : null;
                      const isExpanded = expandedEventId === ev.id;
                      return (
                        <React.Fragment key={ev.id}>
                          <tr
                            data-testid={`ai-recent-row-${ev.id}`}
                            onClick={() => toggleExpandEvent(ev.id)}
                            aria-expanded={isExpanded}
                            className="hover:bg-nx-surface-2/40 transition-colors align-top cursor-pointer"
                          >
                            <td className="py-3 px-4 font-mono text-nx-ink-2 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                {isExpanded ? (
                                  <CaretUp size={13} className="text-nx-ink-3 shrink-0" />
                                ) : (
                                  <CaretDown size={13} className="text-nx-ink-3 shrink-0" />
                                )}
                                <span
                                  data-testid={`ai-recent-ref-${ev.id}`}
                                  className="font-semibold text-nx-ink"
                                >
                                  {shortScanRef(ev.id)}
                                </span>
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono text-nx-ink-2 whitespace-nowrap">
                              {formatManaguaDateTime(ev.createdAt)}
                            </td>
                            <td className="py-3 px-3 font-semibold text-nx-ink">
                              <Link
                                to={`/businesses/${ev.businessId}`}
                                onClick={(e) => e.stopPropagation()}
                                className="hover:underline"
                              >
                                {ev.businessName}
                              </Link>
                            </td>
                            <td className="py-3 px-3 max-w-md">
                              {isOk ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60">
                                  Correcta
                                </span>
                              ) : (
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800/60">
                                      Error
                                    </span>
                                    <span className="font-medium text-red-800 dark:text-red-200 break-words">
                                      {causeText}
                                    </span>
                                  </div>
                                  {ev.providerMessage && !isExpanded && (
                                    <p
                                      title={ev.providerMessage}
                                      className="text-xs text-nx-ink-3 truncate max-w-md"
                                    >
                                      {ev.providerMessage}
                                    </p>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-nx-ink whitespace-nowrap">
                              {formatDurationSec(ev.durationMs)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-nx-ink whitespace-nowrap">
                              {formatEventUsd(ev.estimatedCostUsd)}
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr
                              data-testid={`ai-recent-detail-${ev.id}`}
                              className="bg-nx-surface-2/50"
                            >
                              <td colSpan={6} className="px-4 py-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                                  <div className="min-w-0">
                                    <span className="text-nx-ink-3 block">
                                      Referencia (UUID completo)
                                    </span>
                                    <span className="font-mono text-nx-ink break-all">
                                      {ev.id}
                                    </span>
                                  </div>
                                  <div className="min-w-0">
                                    <span className="text-nx-ink-3 block">Modelo</span>
                                    <span className="font-mono text-nx-ink break-words">
                                      {ev.model || '—'}
                                    </span>
                                  </div>
                                  <div className="min-w-0">
                                    <span className="text-nx-ink-3 block">Intentos</span>
                                    <span className="font-mono text-nx-ink">
                                      {ev.attempts !== null && ev.attempts !== undefined
                                        ? formatInt(ev.attempts)
                                        : '—'}
                                    </span>
                                  </div>
                                  <div className="min-w-0">
                                    <span className="text-nx-ink-3 block">
                                      Estado del proveedor
                                    </span>
                                    <span className="font-mono text-nx-ink">
                                      {ev.providerStatus !== null &&
                                      ev.providerStatus !== undefined
                                        ? String(ev.providerStatus)
                                        : '—'}
                                    </span>
                                  </div>
                                  {ev.providerMessage && (
                                    <div className="min-w-0 sm:col-span-2 lg:col-span-4 pt-2 border-t border-nx-border/70">
                                      <span className="text-nx-ink-3 block">
                                        Mensaje del proveedor
                                      </span>
                                      <p className="text-nx-ink break-words whitespace-pre-wrap mt-0.5">
                                        {ev.providerMessage}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Modal de desglose de errores por tipo */}
      {errorBreakdown && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-error-breakdown-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-nx-surface rounded-t-2xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-nx-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3
                  id="ai-error-breakdown-title"
                  className="text-sm font-bold text-nx-ink truncate"
                >
                  {errorBreakdown.title}
                </h3>
                <p className="text-xs text-nx-ink-2 mt-0.5">
                  Total de lecturas con error: {formatInt(errorBreakdown.totalErrors)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar desglose de errores"
                onClick={() => setErrorBreakdown(null)}
                className="w-9 h-9 rounded-lg hover:bg-nx-surface-2 text-nx-ink-2 hover:text-nx-ink flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <div className="p-5 space-y-2.5 text-xs">
              {Object.keys(errorBreakdown.errorsByCode).length === 0 ? (
                <p className="text-center text-nx-ink-2 py-4">No hubo errores</p>
              ) : (
                <div className="divide-y divide-nx-border rounded-xl border border-nx-border overflow-hidden">
                  {Object.entries(errorBreakdown.errorsByCode)
                    .sort((a, b) => Number(b[1]) - Number(a[1]))
                    .map(([code, count]) => {
                      const translated = ERROR_CODE_LABELS[code];
                      return (
                        <div
                          key={code}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-nx-surface"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-nx-ink break-words">
                              {translated || code}
                            </p>
                            {translated && (
                              <p className="text-xs font-mono text-nx-ink-3 break-all">
                                {code}
                              </p>
                            )}
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 font-mono font-bold shrink-0">
                            {formatInt(count)}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-nx-surface-2 border-t border-nx-border flex justify-end">
              <button
                type="button"
                onClick={() => setErrorBreakdown(null)}
                className="min-h-[38px] px-4 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
