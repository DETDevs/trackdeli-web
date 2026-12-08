import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  WarningCircle,
  Clock,
  Users,
  MagnifyingGlass,
  Coins,
  Eye,
  CheckCircle,
  Truck,
  Printer,
} from '@phosphor-icons/react';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { getMyBusiness, apiClient } from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { ReportPrintModal } from '../reports/ReportPrintModal';
import { ReportDocument } from '../../types/report';
import { buildPayablesReportDocument } from '../../utils/financesTabsPrintBuilders';
import toast from 'react-hot-toast';
import { PayableItem } from '../../types/finances';
import { usePayablesSummary, usePayables } from '../../hooks/useFinances';
import { RegisterPayablePaymentModal } from './RegisterPayablePaymentModal';
import { PayableDetailModal } from './PayableDetailModal';
import { CreatePurchaseModal } from '../purchases/CreatePurchaseModal';
import { formatCurrency } from '../../utils/formatters';
import { formatManaguaDate } from '../../utils/dateManagua';

interface PayablesTabProps {
  currency?: string;
  initialOnlyOverdue?: boolean;
  filterTrigger?: number;
}

export const PayablesTab: React.FC<PayablesTabProps> = ({
  currency = 'NIO',
  initialOnlyOverdue = false,
  filterTrigger,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(
    initialOnlyOverdue ? 'OVERDUE' : 'ALL',
  );
  const [page, setPage] = useState<number>(1);
  const pageSize = 20;

  useEffect(() => {
    if (!filterTrigger) return;
    setStatusFilter(initialOnlyOverdue ? 'OVERDUE' : 'ALL');
    setPage(1);
  }, [initialOnlyOverdue, filterTrigger]);

  // Modales
  const [selectedPayableForPayment, setSelectedPayableForPayment] = useState<PayableItem | null>(null);
  const [selectedPayableIdForDetail, setSelectedPayableIdForDetail] = useState<string | null>(null);
  const [isCreatePurchaseOpen, setIsCreatePurchaseOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPreparingReport, setIsPreparingReport] = useState(false);
  const [reportDocument, setReportDocument] = useState<ReportDocument | null>(null);

  const user = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);
  const activeBranch = branches?.find((b) => b.id === user?.businessId);

  const { data: businessData } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    staleTime: 5 * 60 * 1000,
  });


  // Queries
  const { data: summary, isLoading: isLoadingSummary } = usePayablesSummary();
  const { data: payablesData, isLoading: isLoadingPayables } = usePayables({
    search: search.trim() || undefined,
    status: statusFilter === 'OVERDUE' ? undefined : statusFilter,
    onlyOverdue: statusFilter === 'OVERDUE' ? true : undefined,
    page,
    pageSize,
  });

  const items = payablesData?.items || [];
  const totalItems = payablesData?.total || 0;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;

  const renderStatusBadge = (item: PayableItem) => {
    if (item.status === 'PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
          <CheckCircle size={12} weight="fill" />
          <span>Pagada</span>
        </span>
      );
    }
    if (item.isOverdue) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
          <WarningCircle size={12} weight="fill" />
          <span>Vencida</span>
        </span>
      );
    }
    if (item.status === 'PARTIALLY_PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
          <Clock size={12} weight="fill" />
          <span>Parcial</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong">
        <Clock size={12} weight="fill" />
        <span>Pendiente</span>
      </span>
    );
  };

  const handlePrint = async () => {
    setIsPrintModalOpen(true);
    setIsPreparingReport(true);
    setReportDocument(null);

    try {
      const res = await apiClient.get<any>('/pos/payables', {
        params: {
          search: search.trim() || undefined,
          status: (statusFilter === 'ALL' || statusFilter === 'OVERDUE') ? undefined : statusFilter,
          onlyOverdue: statusFilter === 'OVERDUE' ? true : undefined,
          page: 1,
          pageSize: 100,
        },
      });
      const allItems = res.data?.items || items;
      const doc = buildPayablesReportDocument({
        summary,
        items: allItems,
        statusFilter,
        search,
        business: businessData,
        branchName: activeBranch?.name,
        user,
        currency,
      });
      setReportDocument(doc);
    } catch (err) {
      console.error('[PayablesTab] Error generando reporte:', err);
    } finally {
      setIsPreparingReport(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header bar de Compras */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-nx-surface rounded-2xl border border-nx-border shadow-2xs">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-nx-ink">
            Cuentas por Pagar y Compras
          </h3>
          <p className="text-xs text-nx-ink-2 mt-0.5">
            Registro de compras a proveedores y control de comprobantes por pagar
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            disabled={isLoadingSummary || isLoadingPayables}
            className="h-11 px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
            title="Imprimir reporte en hoja carta o guardar PDF"
          >
            <Printer size={16} weight="bold" />
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCreatePurchaseOpen(true)}
            className="h-11 px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-2xs cursor-pointer"
          >
            <Truck size={16} weight="bold" />
            <span>Registrar compra a proveedor</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total por Pagar */}
        <div className="p-4 rounded-2xl bg-nx-surface border border-nx-border shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-nx-ink-2">Total por pagar</span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center">
              <CreditCard size={15} weight="duotone" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-bold text-nx-ink font-mono whitespace-nowrap tabular-nums">
            {isLoadingSummary ? '—' : formatCurrency(summary?.totalPayable || 0, currency)}
          </div>
          <p className="text-xs text-nx-ink-2">Deuda activa con proveedores</p>
        </div>

        {/* Total Vencido */}
        <div className="p-4 rounded-2xl bg-nx-surface border border-nx-border shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">Cartera vencida</span>
            <div className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <WarningCircle size={15} weight="duotone" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-bold text-rose-700 dark:text-rose-300 font-mono whitespace-nowrap tabular-nums">
            {isLoadingSummary ? '—' : formatCurrency(summary?.totalOverdue || 0, currency)}
          </div>
          <p className="text-xs text-nx-ink-2">Requiere pago inmediato</p>
        </div>

        {/* Vence en 7 días */}
        <div className="p-4 rounded-2xl bg-nx-surface border border-nx-border shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Vence en 7 días</span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Clock size={15} weight="duotone" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-bold text-amber-700 dark:text-amber-300 font-mono whitespace-nowrap tabular-nums">
            {isLoadingSummary ? '—' : formatCurrency(summary?.dueNext7Days || 0, currency)}
          </div>
          <p className="text-xs text-nx-ink-2">Compromisos de la semana</p>
        </div>

        {/* Proveedores con deuda */}
        <div className="p-4 rounded-2xl bg-nx-surface border border-nx-border shadow-2xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-nx-ink-2">Proveedores</span>
            <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <Users size={15} weight="duotone" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-bold text-nx-ink font-mono tabular-nums">
            {isLoadingSummary ? '—' : summary?.suppliersWithDebt || 0}
          </div>
          <p className="text-xs text-nx-ink-2">Proveedores con saldo pendiente</p>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Pills de estado */}
        <div className="inline-flex flex-wrap items-center bg-nx-surface-2 p-1 rounded-xl gap-1 max-w-full">
          {[
            { id: 'ALL', label: 'Todas' },
            { id: 'PENDING', label: 'Pendientes' },
            { id: 'PARTIALLY_PAID', label: 'Parciales' },
            { id: 'OVERDUE', label: 'Vencidas' },
            { id: 'PAID', label: 'Pagadas' },
          ].map((pill) => (
            <button
              key={pill.id}
              onClick={() => {
                setStatusFilter(pill.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 min-h-[40px] text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                statusFilter === pill.id
                  ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                  : 'text-nx-ink-2 hover:text-nx-ink hover:bg-nx-border'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Búsqueda */}
        <div className="relative min-w-[240px]">
          <MagnifyingGlass
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar proveedor o factura..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-nx-border-strong text-xs bg-nx-surface focus:outline-none focus:border-nx-ink"
          />
        </div>
      </div>

      {/* Lista / Tabla de Cuentas por Pagar */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
        {isLoadingPayables ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-2 border-nx-ink border-t-transparent rounded-full animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-nx-surface-2 text-nx-ink-3 flex items-center justify-center mx-auto">
              <CreditCard size={24} />
            </div>
            <h4 className="text-sm font-bold text-nx-ink">No hay cuentas por pagar</h4>
            <p className="text-xs text-nx-ink-3 max-w-sm mx-auto">
              {search || statusFilter !== 'ALL'
                ? 'No se encontraron resultados con los filtros actuales.'
                : 'No tienes facturas de compras a crédito pendientes con proveedores.'}
            </p>
          </div>
        ) : (
          <>
            {/* Vista Desktop (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-nx-surface-2/75 text-nx-ink-3 uppercase text-xs tracking-wider border-b border-nx-border">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Proveedor</th>
                    <th className="px-4 py-3 font-semibold">Factura</th>
                    <th className="px-4 py-3 font-semibold">Emisión</th>
                    <th className="px-4 py-3 font-semibold">Vencimiento</th>
                    <th className="px-4 py-3 font-semibold text-right">Total</th>
                    <th className="px-4 py-3 font-semibold text-right">Abonado</th>
                    <th className="px-4 py-3 font-semibold text-right">Saldo</th>
                    <th className="px-4 py-3 font-semibold text-center">Estado</th>
                    <th className="px-4 py-3 font-semibold text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border text-nx-ink-2">
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedPayableIdForDetail(item.id)}
                      className="hover:bg-nx-surface-2/70 transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-nx-ink">{item.supplier.name}</div>
                        {item.supplier.phone && (
                          <div className="text-xs text-nx-ink-3">{item.supplier.phone}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-nx-ink">
                        {item.invoiceNumber || `Compra #${item.purchaseId.slice(-6)}`}
                      </td>
                      <td className="px-4 py-3.5 text-nx-ink-2 whitespace-nowrap">
                        {formatManaguaDate(item.purchaseDate)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div
                          className={`font-medium ${
                            item.isOverdue ? 'text-rose-600 dark:text-rose-300 font-semibold' : 'text-nx-ink-2'
                          }`}
                        >
                          {formatManaguaDate(item.dueDate)}
                        </div>
                        <div className="text-xs text-nx-ink-3">
                          {item.status === 'PAID'
                            ? 'Liquidada'
                            : item.isOverdue
                            ? `${Math.abs(item.daysToDue)}d vencida`
                            : `${item.daysToDue}d restantes`}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-nx-ink-2">
                        {formatCurrency(item.originalAmount, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-emerald-700 dark:text-emerald-300">
                        {formatCurrency(item.paidAmount, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-nx-ink text-sm">
                        {formatCurrency(item.balance, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-center">{renderStatusBadge(item)}</td>
                      <td className="px-4 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {item.balance > 0 && item.status !== 'PAID' && (
                            <button
                              onClick={() => setSelectedPayableForPayment(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 rounded-lg transition-colors cursor-pointer"
                              title="Registrar abono"
                            >
                              <Coins size={13} weight="bold" />
                              <span>Abonar</span>
                            </button>
                          )}
                          <button
                            onClick={() => setSelectedPayableIdForDetail(item.id)}
                            className="p-1.5 text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 rounded-lg transition-colors cursor-pointer"
                            title="Ver detalles"
                          >
                            <Eye size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Vista Móvil (tarjetas compactas para pantallas angostas) */}
            <div className="block md:hidden divide-y divide-nx-border">
              {items.map((item) => {
                const percentPaid =
                  item.originalAmount > 0
                    ? Math.min(100, Math.round((item.paidAmount / item.originalAmount) * 100))
                    : 0;

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedPayableIdForDetail(item.id)}
                    className="p-4 space-y-2.5 active:bg-nx-surface-2/70 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="font-bold text-xs text-nx-ink leading-snug break-words">
                          {item.supplier.name}
                        </h4>
                        <p className="text-xs text-nx-ink-2">
                          {item.invoiceNumber || `Compra #${item.purchaseId.slice(-6)}`} •{' '}
                          {formatManaguaDate(item.purchaseDate)}
                        </p>
                      </div>
                      <div className="shrink-0">{renderStatusBadge(item)}</div>
                    </div>

                    {/* Barra de progreso de pago */}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-nx-ink-2">
                          Vence: <strong className={item.isOverdue ? 'text-rose-700 dark:text-rose-300' : 'text-nx-ink'}>{formatManaguaDate(item.dueDate)}</strong>
                        </span>
                        <span className="font-bold text-nx-ink font-mono text-xs whitespace-nowrap tabular-nums">
                          {formatCurrency(item.balance, currency)}
                        </span>
                      </div>
                      <div className="w-full bg-nx-surface-2 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-emerald-600 h-full rounded-full transition-all"
                          style={{ width: `${percentPaid}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-nx-ink-2 tabular-nums">
                        <span className="whitespace-nowrap">Abonado: {formatCurrency(item.paidAmount, currency)} ({percentPaid}%)</span>
                        <span className="whitespace-nowrap">Total: {formatCurrency(item.originalAmount, currency)}</span>
                      </div>
                    </div>

                    {/* Botones de acción móvil */}
                    <div
                      className="pt-1 flex items-center justify-end gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => setSelectedPayableIdForDetail(item.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-nx-ink-2 hover:bg-nx-surface-2 rounded-lg transition-colors"
                      >
                        Ver detalle
                      </button>
                      {item.balance > 0 && item.status !== 'PAID' && (
                        <button
                          onClick={() => setSelectedPayableForPayment(item)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-nx-btn-primary-ink bg-nx-btn-primary-bg hover:opacity-90 rounded-lg transition-colors cursor-pointer"
                        >
                          <Coins size={13} weight="bold" />
                          <span>Abonar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Paginación */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-nx-border flex items-center justify-between text-xs text-nx-ink-2 bg-nx-surface-2/50">
            <span>
              Total: <strong>{totalItems}</strong> cuentas
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-nx-border-strong bg-nx-surface font-medium disabled:opacity-40"
              >
                Anterior
              </button>
              <span className="px-2 font-semibold text-nx-ink">
                {page} / {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-nx-border-strong bg-nx-surface font-medium disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modales */}
      <RegisterPayablePaymentModal
        payable={selectedPayableForPayment}
        isOpen={Boolean(selectedPayableForPayment)}
        onClose={() => setSelectedPayableForPayment(null)}
        currency={currency}
      />

      <PayableDetailModal
        payableId={selectedPayableIdForDetail}
        isOpen={Boolean(selectedPayableIdForDetail)}
        onClose={() => setSelectedPayableIdForDetail(null)}
        onRegisterPayment={() => {
          if (selectedPayableIdForDetail) {
            const found = items.find((i) => i.id === selectedPayableIdForDetail);
            if (found) {
              setSelectedPayableForPayment(found);
            }
          }
        }}
        currency={currency}
      />

      {/* Modal de Registro de Compra */}
      <CreatePurchaseModal
        isOpen={isCreatePurchaseOpen}
        onClose={() => setIsCreatePurchaseOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['pos', 'payables'] });
          queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
          queryClient.invalidateQueries({ queryKey: ['pos', 'inventory'] });
          queryClient.invalidateQueries({ queryKey: ['backoffice'] });
          toast.success('Compra a proveedor registrada exitosamente');
        }}
        currency={currency}
      />

      {/* Modal de Impresión */}
      <ReportPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        document={reportDocument}
        isPreparing={isPreparingReport}
      />
    </div>
  );
};

