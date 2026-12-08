import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  getOrders,
  getOrderCommissions,
  getMonthlyStatement,
  getMyBusiness,
  type OrderCommission,
} from 'api-client';
import {
  Coins,
  Package,
  DownloadSimple,
  CheckCircle,
  Clock,
  CaretLeft,
  CaretRight,
} from '@phosphor-icons/react';
import { formatRelativeCompact } from '../utils/formatDate';

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

export const CommissionsPage = () => {
  const today = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(today.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(today.getFullYear());

  const { data: business } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
  });

  const { data: statement } = useQuery({
    queryKey: ['monthly-statement', selectedMonth, selectedYear],
    queryFn: () => getMonthlyStatement(selectedMonth, selectedYear),
  });

  const { data: apiCommissions = [], isLoading: loadingCommissions } = useQuery({
    queryKey: ['order-commissions', selectedMonth, selectedYear],
    queryFn: () => getOrderCommissions({ month: selectedMonth, year: selectedYear }),
  });

  const { data: orders = [], isLoading: loadingOrders } = useQuery({
    queryKey: ['orders'],
    queryFn: () => getOrders(),
  });

  const derivedCommissions = useMemo(() => {
    if (apiCommissions.length > 0) {
      return apiCommissions;
    }

    const defaultRate = business?.commissionRate ?? 0.15;
    const altRate = business?.altCommissionRate ?? 0.12;
    const altDist = business?.altCommissionDistanceKm ?? 40;

    return orders
      .filter((o) => {
        if (!o.deliveredAt && o.status !== 'ENTREGADO') return false;
        const d = new Date(o.deliveredAt || o.createdAt);
        return d.getMonth() + 1 === selectedMonth && d.getFullYear() === selectedYear;
      })
      .map((o): OrderCommission => {
        const fee = Number(o.deliveryFee) || 0;
        const dist = Number(o.distanceKm) || 0;
        const rate = dist > altDist ? altRate : defaultRate;
        const amount = Number((fee * rate).toFixed(2));

        return {
          id: `comm-${o.id}`,
          orderId: o.id,
          order: o,
          businessId: o.businessId,
          deliveryFee: fee,
          distanceKm: dist,
          commissionRate: rate,
          commissionAmount: amount,
          status: 'PENDING',
          createdAt: o.deliveredAt || o.createdAt,
        };
      });
  }, [apiCommissions, orders, business, selectedMonth, selectedYear]);

  const totalDeliveries = statement?.totalDeliveries ?? derivedCommissions.length;
  const totalDeliveryFee = statement?.totalDeliveryFee ?? derivedCommissions.reduce((acc, c) => acc + c.deliveryFee, 0);
  const totalCommission = statement?.totalCommission ?? derivedCommissions.reduce((acc, c) => acc + c.commissionAmount, 0);
  const statementStatus = statement?.status ?? 'PENDING';

  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const handleDownloadCsv = () => {
    if (derivedCommissions.length === 0) return;

    const headers = ['Fecha', 'ID Pedido', 'Cliente', 'Negocio Origen', 'Envio (C$)', 'Distancia (km)', 'Tasa (%)', 'Comision (C$)', 'Estado'];
    const rows = derivedCommissions.map((c) => {
      const orderDate = new Date(c.createdAt).toLocaleDateString('es-NI');
      const clientName = c.order?.customerName || 'Cliente';
      const originName = c.order?.originBusinessName || c.order?.originBusinessClient?.name || 'Local';
      const ratePct = `${(c.commissionRate * 100).toFixed(0)}%`;
      return [
        orderDate,
        c.orderId.slice(0, 8),
        `"${clientName}"`,
        `"${originName}"`,
        c.deliveryFee.toFixed(2),
        c.distanceKm.toFixed(1),
        ratePct,
        c.commissionAmount.toFixed(2),
        c.status,
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `comisiones_${MONTH_NAMES[selectedMonth - 1]}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-nx-ink leading-tight">
            Comisiones y Liquidaciones
          </h2>
          <p className="text-xs text-nx-ink-2 mt-1">
            Resumen del cobro de comisiones por envíos completados por tu empresa de repartidores.
          </p>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-auto">
          <div className="flex items-center bg-nx-surface border border-nx-border-strong rounded-xl p-1 shadow-xs">
            <button
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg hover:bg-nx-surface-2 text-nx-ink-2 transition-colors cursor-pointer"
              title="Mes anterior"
            >
              <CaretLeft size={16} />
            </button>
            <span className="text-xs font-semibold text-nx-ink px-3 min-w-[130px] text-center">
              {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
            </span>
            <button
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg hover:bg-nx-surface-2 text-nx-ink-2 transition-colors cursor-pointer"
              title="Mes siguiente"
            >
              <CaretRight size={16} />
            </button>
          </div>

          <button
            onClick={handleDownloadCsv}
            disabled={derivedCommissions.length === 0}
            className="bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-all flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            <DownloadSimple size={15} weight="bold" />
            <span className="hidden sm:inline">Descargar CSV</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-nx-surface border border-nx-border rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-nx-ink-2 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Entregas Completadas</span>
            <Package size={18} className="text-nx-ink-3" />
          </div>
          <p className="text-2xl font-bold text-nx-ink">{totalDeliveries}</p>
          <p className="text-xs text-nx-ink-3 mt-0.5">En el período seleccionado</p>
        </div>

        <div className="bg-nx-surface border border-nx-border rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-nx-ink-2 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Total Envíos Cobrados</span>
            <Coins size={18} className="text-nx-ink-3" />
          </div>
          <p className="text-2xl font-bold text-nx-ink font-mono">
            C$ {totalDeliveryFee.toFixed(2)}
          </p>
          <p className="text-xs text-nx-ink-3 mt-0.5">Suma de tarifas de entrega</p>
        </div>

        <div className="bg-nx-surface border border-nx-accent-border rounded-2xl p-5 shadow-xs bg-nx-accent-soft">
          <div className="flex items-center justify-between text-nx-accent-ink mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Comisión a Pagar</span>
            <Coins size={18} className="text-nx-accent" weight="duotone" />
          </div>
          <p className="text-2xl font-bold text-brand-900 font-mono">
            C$ {totalCommission.toFixed(2)}
          </p>
          <p className="text-xs text-brand-700/80 mt-0.5">
            Tarifa base {(Number(business?.commissionRate || 0.15) * 100).toFixed(0)}%
          </p>
        </div>
      </div>

      <div
        className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs ${
          statementStatus === 'PAID'
            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
            : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {statementStatus === 'PAID' ? (
            <CheckCircle size={18} weight="fill" className="text-emerald-600 dark:text-emerald-300 shrink-0" />
          ) : (
            <Clock size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
          )}
          <div>
            <span className="font-bold uppercase tracking-wider">
              {statementStatus === 'PAID' ? 'Liquidación Pagada' : 'Liquidación Pendiente de Pago'}
            </span>
            <span className="ml-2 font-normal opacity-90">
              {statementStatus === 'PAID'
                ? `El estado de cuenta de ${MONTH_NAMES[selectedMonth - 1]} se encuentra saldado.`
                : `Fecha límite estimada de pago: 5 de ${MONTH_NAMES[selectedMonth % 12]} ${selectedYear}.`}
            </span>
          </div>
        </div>

        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-nx-surface border border-current self-end sm:self-auto whitespace-nowrap">
          {statementStatus === 'PAID' ? 'Saldado' : 'Pendiente'}
        </span>
      </div>

      <div className="bg-nx-surface border border-nx-border rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-nx-border flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-nx-ink">Detalle por Pedido</h3>
            <p className="text-xs text-nx-ink-3 mt-0.5">
              Registro desglosado de entregas y comisiones calculadas
            </p>
          </div>
          <span className="text-xs text-nx-ink-3 font-mono">
            {derivedCommissions.length} pedidos
          </span>
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-nx-border bg-nx-surface-2/50 text-nx-ink-3 uppercase tracking-wider font-semibold">
                <th className="py-3 px-5">Fecha</th>
                <th className="py-3 px-5">Cliente / Negocio</th>
                <th className="py-3 px-5">Monto Envío</th>
                <th className="py-3 px-5">Distancia</th>
                <th className="py-3 px-5">Tasa</th>
                <th className="py-3 px-5 text-right">Comisión</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 text-nx-ink-2">
              {loadingCommissions || loadingOrders ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="p-4">
                      <div className="h-5 bg-nx-surface-2 rounded-lg animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : derivedCommissions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-nx-ink-3">
                    <Coins size={28} className="mx-auto text-nx-ink-3 mb-2" />
                    <p className="font-medium text-nx-ink-2">No hay comisiones en este mes</p>
                    <p className="text-xs text-nx-ink-3 mt-0.5">
                      Los pedidos completados en {MONTH_NAMES[selectedMonth - 1]} se reflejarán automáticamente aquí.
                    </p>
                  </td>
                </tr>
              ) : (
                derivedCommissions.map((comm) => {
                  const clientName = comm.order?.customerName || 'Cliente';
                  const originName = comm.order?.originBusinessName || comm.order?.originBusinessClient?.name;

                  return (
                    <tr key={comm.id} className="hover:bg-nx-surface-2/60 transition-colors">
                      <td className="py-3.5 px-5 whitespace-nowrap text-nx-ink-2">
                        {formatRelativeCompact(comm.createdAt)}
                      </td>
                      <td className="py-3.5 px-5">
                        <p className="font-semibold text-nx-ink">{clientName}</p>
                        {originName && (
                          <p className="text-xs text-nx-ink-3">Origen: {originName}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-5 font-mono font-medium text-nx-ink">
                        C$ {comm.deliveryFee.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-5 text-nx-ink-2">
                        {comm.distanceKm > 0 ? `${comm.distanceKm.toFixed(1)} km` : '—'}
                      </td>
                      <td className="py-3.5 px-5">
                        <span className="px-2 py-0.5 rounded-md bg-nx-surface-2 text-nx-ink-2 font-semibold text-xs">
                          {(comm.commissionRate * 100).toFixed(0)}%
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-bold text-nx-ink">
                        C$ {comm.commissionAmount.toFixed(2)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {derivedCommissions.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-nx-border-strong bg-nx-surface-2/80 font-semibold text-nx-ink">
                  <td colSpan={2} className="py-3.5 px-5 uppercase tracking-wider text-xs">
                    Total del Mes
                  </td>
                  <td className="py-3.5 px-5 font-mono text-xs">
                    C$ {totalDeliveryFee.toFixed(2)}
                  </td>
                  <td colSpan={2} />
                  <td className="py-3.5 px-5 text-right font-mono text-sm text-nx-accent-ink font-bold">
                    C$ {totalCommission.toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="md:hidden divide-y divide-nx-border">
          {loadingCommissions || loadingOrders ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="p-4 animate-pulse space-y-2">
                <div className="h-4 bg-nx-surface-2 rounded w-1/3" />
                <div className="h-4 bg-nx-surface-2 rounded w-2/3" />
              </div>
            ))
          ) : derivedCommissions.length === 0 ? (
            <div className="p-8 text-center text-xs text-nx-ink-3">
              No hay comisiones en este mes.
            </div>
          ) : (
            derivedCommissions.map((comm) => {
              const clientName = comm.order?.customerName || 'Cliente';
              const originName = comm.order?.originBusinessName || comm.order?.originBusinessClient?.name;

              return (
                <div key={comm.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-nx-ink text-sm">{clientName}</p>
                      {originName && (
                        <p className="text-xs text-nx-ink-2">De: {originName}</p>
                      )}
                    </div>
                    <span className="text-xs text-nx-ink-2">
                      {formatRelativeCompact(comm.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1 text-nx-ink-2">
                    <div>
                      <span>Envío: </span>
                      <strong className="font-mono text-nx-ink font-semibold whitespace-nowrap tabular-nums">
                        C$ {comm.deliveryFee.toFixed(2)}
                      </strong>
                      {comm.distanceKm > 0 && (
                        <span className="text-nx-ink-2 text-xs ml-1.5">
                          ({comm.distanceKm.toFixed(1)} km)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-1.5 py-0.5 rounded bg-nx-surface-2 text-xs font-semibold tabular-nums">
                        {(comm.commissionRate * 100).toFixed(0)}%
                      </span>
                      <span className="font-bold text-nx-ink font-mono text-sm whitespace-nowrap tabular-nums">
                        C$ {comm.commissionAmount.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
