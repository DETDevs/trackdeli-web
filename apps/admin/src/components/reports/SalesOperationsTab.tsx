import React, { useState } from 'react';
import {
  TrendUp,
  TrendDown,
  Receipt,
  Money,
  WarningCircle,
  Clock,
  CalendarBlank,
  Tag,
  Users,
  CreditCard,
  Bank,
  Coins,
  CheckCircle,
  DownloadSimple,
  Printer,
} from '@phosphor-icons/react';
import {
  ReportsSummary,
  SalesByTimeReport,
  SalesByCategoryReport,
  SalesByCashierReport,
  PeriodType,
  ReportQueryParams,
} from '../../types/reports';
import { formatCurrency } from '../../utils/formatters';
import { formatManaguaDate } from '../../utils/dateManagua';
import { TooltipInfo } from '../finances/TooltipInfo';
import { downloadReportCsv } from '../../hooks/useBackofficeReports';
import { toast } from 'react-hot-toast';

interface SalesOperationsTabProps {
  reportsData?: ReportsSummary | null;
  timeData?: SalesByTimeReport | null;
  categoryData?: SalesByCategoryReport | null;
  cashierData?: SalesByCashierReport | null;
  period: PeriodType;
  queryParams?: ReportQueryParams;
  isLoading: boolean;
  onPrint?: () => void;
  isPreparingPrint?: boolean;
}

export const SalesOperationsTab: React.FC<SalesOperationsTabProps> = ({
  reportsData,
  timeData,
  categoryData,
  cashierData,
  period,
  queryParams,
  isLoading,
  onPrint,
  isPreparingPrint = false,
}) => {
  const [isExporting, setIsExporting] = useState(false);

  const handleDownloadCsv = async () => {
    if (!queryParams) return;
    try {
      setIsExporting(true);
      await downloadReportCsv(
        '/pos/reports/sales-summary',
        queryParams,
        `reporte_ventas_${period}.csv`
      );
      toast.success('Reporte descargado correctamente');
    } catch {
      toast.error('Error al descargar el archivo CSV');
    } finally {
      setIsExporting(false);
    }
  };

  const comparisonLabel =
    period === 'today'
      ? 'ayer'
      : period === 'week'
      ? 'semana anterior'
      : period === 'month'
      ? 'mes anterior'
      : 'período anterior';

  const renderComparisonBadge = (changePercent: number | null | undefined) => {
    if (changePercent === null || changePercent === undefined) return null;
    const isPositive = changePercent > 0;
    const isZero = changePercent === 0;

    return (
      <span
        className={`inline-flex items-center text-xs font-bold px-1.5 py-0.5 rounded-full ${
          isZero
            ? 'text-nx-ink-2 bg-nx-surface-2'
            : isPositive
            ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/60'
            : 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200/60 dark:border-red-800/60'
        }`}
      >
        {isPositive && <TrendUp size={11} className="mr-0.5" weight="bold" />}
        {!isPositive && !isZero && <TrendDown size={11} className="mr-0.5" weight="bold" />}
        {isPositive ? `+${changePercent}%` : `${changePercent}%`} vs {comparisonLabel}
      </span>
    );
  };

  // Valores de Ventas Cobradas vs Ventas Netas vs Desglose Impositivo
  const totalCollected = reportsData?.summary?.totalRevenue ?? reportsData?.totalSales ?? 0;
  const netRevenue = reportsData?.summary?.netRevenue ?? reportsData?.totalSales ?? 0;
  const totalTax = reportsData?.totalTax ?? reportsData?.summary?.totalTax ?? 0;
  const totalDiscount = reportsData?.summary?.totalDiscount ?? 0;
  const taxableSales = reportsData?.taxableSales ?? reportsData?.summary?.taxableSales ?? 0;
  const exemptSales = reportsData?.exemptSales ?? reportsData?.summary?.exemptSales ?? 0;

  // Métodos de pago
  const cashAmount = reportsData?.totalCash ?? reportsData?.summary?.byPaymentMethod?.['EFECTIVO'] ?? 0;
  const cardAmount = reportsData?.totalCard ?? reportsData?.summary?.byPaymentMethod?.['TARJETA'] ?? 0;
  const transferAmount =
    reportsData?.totalTransfer ?? reportsData?.summary?.byPaymentMethod?.['TRANSFERENCIA'] ?? 0;
  const totalPaymentMethods = cashAmount + cardAmount + transferAmount;

  const cashPct = totalPaymentMethods > 0 ? (cashAmount / totalPaymentMethods) * 100 : 0;
  const cardPct = totalPaymentMethods > 0 ? (cardAmount / totalPaymentMethods) * 100 : 0;
  const transferPct = totalPaymentMethods > 0 ? (transferAmount / totalPaymentMethods) * 100 : 0;

  // Cálculos de máximos para barras visuales
  const maxHourRevenue = Math.max(...(timeData?.byHour?.map((h) => h.revenue) || [1]), 1);
  const maxDowRevenue = Math.max(...(timeData?.byDayOfWeek?.map((d) => d.revenue) || [1]), 1);

  if (isLoading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs" />
          ))}
        </div>
        <div className="h-64 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-72 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs" />
          <div className="h-72 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs" />
        </div>
      </div>
    );
  }

  const hasNoSales = (reportsData?.salesCount || 0) === 0 && totalCollected === 0;

  if (hasNoSales) {
    return (
      <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs p-12 max-w-lg mx-auto text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-nx-surface-2 border border-nx-border text-nx-ink-3 flex items-center justify-center mx-auto">
          <Receipt size={24} weight="duotone" />
        </div>
        <h3 className="text-base font-bold text-nx-ink">Sin ventas en este período</h3>
        <p className="text-xs text-nx-ink-2 max-w-sm mx-auto leading-relaxed">
          No se registraron ventas ni transacciones durante el período seleccionado. Prueba
          cambiando el rango de fechas con el selector superior.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {queryParams && (
        <div className="flex items-center justify-end gap-2">
          {onPrint && (
            <button
              type="button"
              disabled={isPreparingPrint || isLoading}
              onClick={onPrint}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
              title="Imprimir reporte en PDF carta"
            >
              <Printer size={15} weight="bold" />
              <span>{isPreparingPrint ? 'Preparando...' : 'Imprimir'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={isExporting}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 text-xs font-semibold transition-colors shadow-2xs disabled:opacity-50 cursor-pointer"
          >
            <DownloadSimple size={15} weight="bold" />
            <span>{isExporting ? 'Descargando...' : 'Descargar CSV'}</span>
          </button>
        </div>
      )}

      {/* KPI Cards Principales: Cobrado vs Neto + Tickets + Ticket Promedio */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Ventas Cobradas (con impuesto) */}
        <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between text-nx-ink-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-nx-ink-2">Ventas cobradas (con impuesto)</span>
              <TooltipInfo
                text="Total facturado y cobrado a clientes incluyendo impuestos, neto de devoluciones en el período. Si el negocio vende a crédito, incluye el monto total de la venta."
                align="left"
              />
            </div>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
              <Coins size={16} weight="duotone" />
            </div>
          </div>
          <div className="text-2xl font-bold text-nx-ink tracking-tight whitespace-nowrap tabular-nums">
            {formatCurrency(totalCollected)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 text-xs text-nx-ink-2">
            <span>Total cobrado en caja</span>
            {renderComparisonBadge(reportsData?.comparison?.totalSales?.changePercent)}
          </div>
        </div>

        {/* Ventas Netas (sin impuesto, con descuentos y devoluciones) */}
        <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-nx-ink-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-semibold text-nx-ink-2">Ventas netas (sin impuesto)</span>
              <TooltipInfo
                text="Ingreso neto del negocio sin impuestos, deduciendo descuentos y devoluciones del período."
                align="left"
              />
            </div>
            <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <Receipt size={16} weight="duotone" />
            </div>
          </div>
          <div className="text-2xl font-bold text-blue-900 dark:text-blue-200 tracking-tight whitespace-nowrap tabular-nums">
            {formatCurrency(netRevenue)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 text-xs text-nx-ink-2">
            <span title="Deduce impuestos, devoluciones y descuentos" className="tabular-nums">
              {totalDiscount > 0 ? `Desc: -${formatCurrency(totalDiscount)}` : 'Ventas netas reales'}
            </span>
            {totalTax > 0 && <span className="text-nx-ink-2 whitespace-nowrap tabular-nums">Imp: {formatCurrency(totalTax)}</span>}
          </div>
        </div>

        {/* Transacciones / Tickets */}
        <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-nx-ink-2">
            <span className="text-xs font-semibold text-nx-ink-2">Número de ventas</span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
              <Receipt size={16} weight="duotone" />
            </div>
          </div>
          <div className="text-2xl font-bold text-nx-ink tracking-tight tabular-nums">
            {reportsData?.salesCount || 0}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 text-xs text-nx-ink-2">
            <span>Tickets completados</span>
            {renderComparisonBadge(reportsData?.comparison?.salesCount?.changePercent)}
          </div>
        </div>

        {/* Ticket Promedio */}
        <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-nx-ink-2">
            <span className="text-xs font-semibold text-nx-ink-2">Ticket promedio</span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Money size={16} weight="duotone" />
            </div>
          </div>
          <div className="text-2xl font-bold text-nx-ink tracking-tight whitespace-nowrap tabular-nums">
            {formatCurrency(reportsData?.averageTicket || 0)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 text-xs text-nx-ink-2">
            <span>Por ticket concretado</span>
            {renderComparisonBadge(reportsData?.comparison?.averageTicket?.changePercent)}
          </div>
        </div>
      </div>

      {/* Desglose Impositivo del Período (Gravado / Exento / IVA) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {/* Ventas Gravadas */}
        <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between text-nx-ink-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-nx-ink-2">Ventas gravadas</span>
              <TooltipInfo
                text="Ventas netas de productos que causan IVA (15%), deduciendo descuentos y devoluciones del período. Las ventas de comprobantes anteriores (LEGACY) con impuesto se incluyen en este total sin duplicar."
                align="left"
              />
            </div>
            <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/60 shrink-0 whitespace-nowrap">
              15% IVA
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-nx-ink tracking-tight whitespace-nowrap tabular-nums">
            {formatCurrency(taxableSales)}
          </div>
          <p className="text-xs text-nx-ink-2">
            Base imponible gravada
          </p>
        </div>

        {/* Ventas Exentas */}
        <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between text-nx-ink-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-nx-ink-2">Ventas exentas</span>
              <TooltipInfo
                text="Ventas netas de productos exentos de IVA (medicamentos y productos exentos por ley), deduciendo descuentos y devoluciones del período."
                align="left"
              />
            </div>
            <span className="px-2 py-0.5 rounded text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60 shrink-0 whitespace-nowrap">
              Exento
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-nx-ink tracking-tight whitespace-nowrap tabular-nums">
            {formatCurrency(exemptSales)}
          </div>
          <p className="text-xs text-nx-ink-2">
            Medicamentos y productos exentos
          </p>
        </div>

        {/* IVA Recaudado */}
        <div className="p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between text-nx-ink-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-nx-ink-2">IVA recaudado</span>
              <TooltipInfo
                text="Total de IVA (15%) cobrado a clientes en comprobantes del período, neto del impuesto de devoluciones registradas."
                align="left"
              />
            </div>
            <div className="w-6 h-6 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center font-bold text-xs shrink-0">
              %
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-purple-900 dark:text-purple-200 tracking-tight whitespace-nowrap tabular-nums">
            {formatCurrency(totalTax)}
          </div>
          <p className="text-xs text-nx-ink-2">
            Impuesto del período
          </p>
        </div>
      </div>

      {/* Métodos de Pago: Efectivo, Tarjeta, Transferencia */}
      <div className="p-4 sm:p-5 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
            Distribución por Método de Pago
          </h3>
          <div className="flex items-center gap-1.5 text-xs text-nx-ink-2 whitespace-nowrap tabular-nums">
            <span>Total recaudado: {formatCurrency(totalPaymentMethods)}</span>
            <TooltipInfo
              text="Total efectivamente ingresado en caja por medios de pago. Puede diferir de 'Ventas cobradas' si se realizaron ventas al crédito (cuentas por cobrar) cuyo pago aún no entra a caja."
              align="right"
            />
          </div>
        </div>

        {/* Barra segmentada */}
        <div className="w-full h-3 bg-nx-surface-2 rounded-full overflow-hidden flex">
          <div
            style={{ width: `${cashPct}%` }}
            className="h-full bg-emerald-500 transition-all duration-300"
            title={`Efectivo: ${cashPct.toFixed(1)}%`}
          />
          <div
            style={{ width: `${cardPct}%` }}
            className="h-full bg-blue-500 transition-all duration-300"
            title={`Tarjeta: ${cardPct.toFixed(1)}%`}
          />
          <div
            style={{ width: `${transferPct}%` }}
            className="h-full bg-purple-500 transition-all duration-300"
            title={`Transferencia: ${transferPct.toFixed(1)}%`}
          />
        </div>

        {/* Desglose en tarjetas */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="p-3 bg-emerald-50/50 dark:bg-emerald-950/40 rounded-xl border border-emerald-100 dark:border-emerald-800/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 flex items-center justify-center shrink-0">
                <Coins size={16} weight="bold" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-emerald-900 dark:text-emerald-200 block">Efectivo</span>
                <span className="text-xs text-emerald-700 dark:text-emerald-300 tabular-nums">{cashPct.toFixed(1)}% del total</span>
              </div>
            </div>
            <span className="font-bold text-xs text-emerald-950 dark:text-emerald-200 whitespace-nowrap tabular-nums shrink-0">{formatCurrency(cashAmount)}</span>
          </div>

          <div className="p-3 bg-blue-50/50 dark:bg-blue-950/40 rounded-xl border border-blue-100 dark:border-blue-800/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 flex items-center justify-center shrink-0">
                <CreditCard size={16} weight="bold" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-blue-900 dark:text-blue-200 block">Tarjeta</span>
                <span className="text-xs text-blue-700 dark:text-blue-300 tabular-nums">{cardPct.toFixed(1)}% del total</span>
              </div>
            </div>
            <span className="font-bold text-xs text-blue-950 dark:text-blue-200 whitespace-nowrap tabular-nums shrink-0">{formatCurrency(cardAmount)}</span>
          </div>

          <div className="p-3 bg-purple-50/50 dark:bg-purple-950/40 rounded-xl border border-purple-100 dark:border-purple-800/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 flex items-center justify-center shrink-0">
                <Bank size={16} weight="bold" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-medium text-purple-900 dark:text-purple-200 block">Transferencia</span>
                <span className="text-xs text-purple-700 dark:text-purple-300 tabular-nums">{transferPct.toFixed(1)}% del total</span>
              </div>
            </div>
            <span className="font-bold text-xs text-purple-950 dark:text-purple-200 whitespace-nowrap tabular-nums shrink-0">{formatCurrency(transferAmount)}</span>
          </div>
        </div>
      </div>

      {/* Ventas por Día (si hay datos de desglose diario) */}
      {reportsData?.summary?.byDay && reportsData.summary.byDay.length > 0 && (
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarBlank size={16} className="text-nx-ink-2" weight="bold" />
              <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                Ventas por Día
              </h3>
            </div>
            <span className="text-xs text-nx-ink-2 whitespace-nowrap">
              {reportsData.summary.byDay.length}{' '}
              {reportsData.summary.byDay.length === 1 ? 'día con actividad' : 'días con actividad'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[500px] flex items-end gap-2 pt-4 pb-2 h-44">
              {(() => {
                const maxDayRev = Math.max(...reportsData.summary!.byDay.map((d) => d.revenue), 1);
                return reportsData.summary!.byDay.map((d) => {
                  const pct = Math.max(8, Math.round((d.revenue / maxDayRev) * 100));
                  return (
                    <div key={d.date} className="flex-1 flex flex-col items-center gap-1.5 group">
                      <div className="text-xs font-semibold text-nx-ink-2 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap tabular-nums">
                        {formatCurrency(d.revenue)}
                      </div>
                      <div className="w-full flex-1 flex items-end">
                        <div
                          style={{ height: `${pct}%` }}
                          className="w-full rounded-t-lg bg-nx-btn-primary-bg group-hover:bg-blue-600 transition-colors"
                          title={`${d.date}: ${formatCurrency(d.revenue)} (${d.count} comprobantes)`}
                        />
                      </div>
                      <span className="text-xs text-nx-ink-2 font-medium truncate max-w-full">
                        {formatManaguaDate(d.date).slice(0, 5)}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Gráficos de Ventas por Hora y por Día de la Semana */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Ventas por Hora (00 a 23) */}
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 sm:p-5 shadow-2xs space-y-3 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-nx-border">
            <div className="flex items-center gap-2">
              <Clock size={16} className="text-nx-ink-2" weight="bold" />
              <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                Ventas por Hora (Hora Managua)
              </h3>
            </div>
            {timeData?.peakHour && timeData.peakHour.count > 0 && (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-200/60 dark:border-emerald-800/60 whitespace-nowrap">
                Pico: {String(timeData.peakHour.hour).padStart(2, '0')}:00 hrs
              </span>
            )}
          </div>

          {!timeData?.byHour || timeData.byHour.every((h) => h.count === 0) ? (
            <div className="p-8 text-center text-xs text-nx-ink-2">
              No hay datos de horario para este período.
            </div>
          ) : (
            <div className="overflow-x-auto pt-2 flex-1">
              <div className="min-w-[480px] flex items-end gap-1.5 h-36">
                {timeData.byHour.map((h) => {
                  const pct = Math.max(4, Math.round((h.revenue / maxHourRevenue) * 100));
                  const isPeak = timeData.peakHour?.hour === h.hour && h.count > 0;
                  return (
                    <div key={h.hour} className="flex-1 flex flex-col items-center gap-1 group">
                      <div className="w-full flex-1 flex items-end">
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-t-md transition-all ${
                            isPeak
                              ? 'bg-emerald-500'
                              : h.count > 0
                              ? 'bg-blue-600/80 group-hover:bg-blue-600'
                              : 'bg-nx-surface-2'
                          }`}
                          title={`${String(h.hour).padStart(2, '0')}:00 - ${formatCurrency(h.revenue)} (${h.count} tickets)`}
                        />
                      </div>
                      <span className="text-xs text-nx-ink-2 font-mono">
                        {h.hour % 3 === 0 ? `${h.hour}h` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Ventas por Día de la Semana */}
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 sm:p-5 shadow-2xs space-y-3 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-nx-border">
            <div className="flex items-center gap-2">
              <CalendarBlank size={16} className="text-nx-ink-2" weight="bold" />
              <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                Ventas por Día de la Semana
              </h3>
            </div>
            {timeData?.peakDay && timeData.peakDay.count > 0 && (
              <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-0.5 rounded-full border border-blue-200/60 dark:border-blue-800/60 whitespace-nowrap">
                Pico: {timeData.peakDay.dayName}
              </span>
            )}
          </div>

          {!timeData?.byDayOfWeek || timeData.byDayOfWeek.every((d) => d.count === 0) ? (
            <div className="p-8 text-center text-xs text-nx-ink-3">
              No hay ventas por día registradas en este período.
            </div>
          ) : (
            <div className="space-y-2 pt-2 flex-1">
              {timeData.byDayOfWeek.map((d) => {
                const pct = Math.round((d.revenue / maxDowRevenue) * 100);
                const isPeak = timeData.peakDay?.dayOfWeek === d.dayOfWeek && d.count > 0;
                return (
                  <div key={d.dayOfWeek} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className={`font-semibold ${isPeak ? 'text-blue-900 dark:text-blue-200' : 'text-nx-ink-2'}`}>
                        {d.dayName}
                      </span>
                      <div className="text-right space-x-2 ml-auto whitespace-nowrap tabular-nums">
                        <span className="text-nx-ink-2 text-xs">{d.count} tickets</span>
                        <span className="font-bold text-nx-ink">{formatCurrency(d.revenue)}</span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full bg-nx-surface-2 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.max(2, pct)}%` }}
                        className={`h-full rounded-full transition-all ${
                          isPeak ? 'bg-blue-600' : 'bg-nx-ink-3'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Ventas por Categoría & Ventas por Cajero */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Ventas por Categoría */}
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 sm:p-5 shadow-2xs space-y-3 flex flex-col">
          <div className="flex items-center justify-between pb-2 border-b border-nx-border">
            <div className="flex items-center gap-2">
              <Tag size={16} className="text-nx-ink-2" weight="bold" />
              <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                Ventas por Categoría
              </h3>
            </div>
            <span className="text-xs text-nx-ink-2">Participación en ingresos</span>
          </div>

          {!categoryData?.categories || categoryData.categories.length === 0 ? (
            <div className="p-8 text-center text-xs text-nx-ink-2">
              No hay ventas categorizadas en este período.
            </div>
          ) : (
            <div className="space-y-3 pt-2 max-h-80 overflow-y-auto flex-1">
              {categoryData.categories.map((c) => (
                <div key={c.categoryId || c.categoryName} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs">
                    <span className="font-semibold text-nx-ink min-w-0 leading-snug break-words">
                      {c.categoryName}
                    </span>
                    <div className="ml-auto text-right space-x-2 shrink-0 whitespace-nowrap tabular-nums">
                      <span className="text-nx-ink-2 text-xs">{c.quantity} un.</span>
                      <span className="font-bold text-nx-ink">{formatCurrency(c.revenue)}</span>
                      <span className="text-blue-700 dark:text-blue-300 font-bold text-xs bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded">
                        {c.percentage}%
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-nx-surface-2 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, Math.max(2, c.percentage))}%` }}
                      className="h-full bg-blue-600 rounded-full transition-all"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Ventas por Cajero */}
        <div className="bg-nx-surface rounded-2xl border border-nx-border p-4 sm:p-5 shadow-2xs space-y-3 flex flex-col">
          <div className="flex items-center justify-between pb-2 border-b border-nx-border">
            <div className="flex items-center gap-2">
              <Users size={16} className="text-nx-ink-2" weight="bold" />
              <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                Ventas por Cajero
              </h3>
            </div>
            <span className="text-xs text-nx-ink-2">Desempeño individual</span>
          </div>

          {!cashierData?.cashiers || cashierData.cashiers.length === 0 ? (
            <div className="p-8 text-center text-xs text-nx-ink-2">
              No hay ventas por cajero registradas en este período.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-80 overflow-y-auto pt-1 flex-1">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-nx-border text-nx-ink-2 text-xs">
                    <th className="py-2 px-2 font-semibold whitespace-nowrap">Cajero</th>
                    <th className="py-2 px-2 font-semibold text-center whitespace-nowrap">Tickets</th>
                    <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Total Cobrado</th>
                    <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Promedio</th>
                    <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {cashierData.cashiers.map((c) => (
                    <tr key={c.cashierId} className="hover:bg-nx-surface-2/70 transition-colors">
                      <td className="py-2.5 px-2 font-semibold text-nx-ink whitespace-nowrap">{c.cashierName}</td>
                      <td className="py-2.5 px-2 text-center text-nx-ink-2 tabular-nums whitespace-nowrap">{c.salesCount}</td>
                      <td className="py-2.5 px-2 text-right font-bold text-nx-ink whitespace-nowrap tabular-nums">
                        <span className="whitespace-nowrap tabular-nums">{formatCurrency(c.totalSales)}</span>
                      </td>
                      <td className="py-2.5 px-2 text-right text-nx-ink-2 whitespace-nowrap tabular-nums">
                        <span className="whitespace-nowrap tabular-nums">{formatCurrency(c.averageTicket)}</span>
                      </td>
                      <td className="py-2.5 px-2 text-right font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap tabular-nums">
                        <span className="whitespace-nowrap tabular-nums">{c.percentage}%</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Dos columnas inferiores: Top Productos & Alertas de Stock Bajo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Productos Más Vendidos */}
        <div className="bg-nx-surface rounded-2xl border border-nx-border overflow-hidden shadow-2xs flex flex-col">
          <div className="p-4 border-b border-nx-border flex items-center justify-between">
            <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
              Productos Más Vendidos
            </h3>
            <span className="text-xs text-nx-ink-2">Por ventas</span>
          </div>

          {!reportsData?.topProducts || reportsData.topProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-nx-ink-2">
              No hay productos vendidos en este período.
            </div>
          ) : (
            <div className="divide-y divide-nx-border flex-1">
              {reportsData.topProducts.map((p, idx) => (
                <div key={p.productId || p.productName} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-lg font-bold flex items-center justify-center text-xs shrink-0 ${
                        idx === 0
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                          : idx === 1
                          ? 'bg-nx-border-strong text-nx-ink'
                          : idx === 2
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                          : 'bg-nx-surface-2 text-nx-ink-2'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-nx-ink leading-snug break-words">{p.productName}</div>
                      <div className="text-xs text-nx-ink-2">{p.quantity} unidades vendidas</div>
                    </div>
                  </div>
                  <div className="text-right font-bold text-nx-ink whitespace-nowrap tabular-nums shrink-0">
                    {formatCurrency(p.revenue)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Alertas de Stock Bajo */}
        <div className="bg-nx-surface rounded-2xl border border-nx-border overflow-hidden shadow-2xs flex flex-col">
          <div className="p-4 border-b border-nx-border flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <WarningCircle size={16} className="text-amber-500" weight="fill" />
              <h3 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
                Alertas de Stock Bajo
              </h3>
            </div>
            <span className="text-xs text-nx-ink-2">Reposición sugerida</span>
          </div>

          {!reportsData?.lowStockProducts || reportsData.lowStockProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-emerald-700 dark:text-emerald-300 font-semibold flex items-center justify-center gap-2">
              <CheckCircle size={18} weight="bold" />
              <span>Todo el inventario se encuentra en niveles óptimos.</span>
            </div>
          ) : (
            <div className="divide-y divide-nx-border flex-1 max-h-80 overflow-y-auto">
              {reportsData.lowStockProducts.map((prod) => (
                <div key={prod.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-nx-ink leading-snug break-words">{prod.name}</div>
                    <div className="text-xs text-nx-ink-2">
                      Mínimo requerido: {prod.minStock || 0} {prod.unit || 'und'}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${
                        prod.stock <= 0
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60'
                      }`}
                    >
                      {prod.stock <= 0 ? 'Agotado (0)' : `Quedan: ${prod.stock}`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
