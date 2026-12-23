import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Receipt,
  ArrowsClockwise,
  Wrench,
  Car,
  ArrowRight,
  WarningCircle,
  CaretLeft,
  CaretRight,
  Printer,
  ArrowUUpLeft,
  FileText,
  Motorcycle,
  UserCheck,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import {
  apiClient,
  getMyBusiness,
  getPosSettings,
  getPosStaffOptions,
  getPosUsers,
  type PosSettingsData,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { useBackofficeSales, useBackofficeDashboard } from '../../hooks/useBackoffice';
import { useBackofficeDateFilter } from '../../hooks/useBackofficeDateFilter';
import { PosDateFilterPills } from '../../components/pos/PosDateFilterPills';
import { SaleDetailModal } from '../../components/pos/SaleDetailModal';
import {
  AssignSaleSellerModal,
  type AssignSaleSellerTarget,
} from '../../components/pos/sales/AssignSaleSellerModal';
import {
  buildSortedSellerOptions,
  buildSortedSellerOptionsFromStaff,
} from '../../utils/sellerOptions';
import { ModuleNotEnabledAlert } from '../../components/pos/ModuleNotEnabledAlert';
import { WebAccessDisabledView } from '../../components/pos/WebAccessDisabledView';
import { ReportPrintModal } from '../../components/reports/ReportPrintModal';
import { ReportDocument } from '../../types/report';
import { buildPeriodFromYmdRange } from '../../utils/reportHelpers';
import {
  buildClientRouteSheetReportDocument,
  buildSalesHistoryReportDocument,
  buildReturnsHistoryReportDocument,
  formatPaymentMethodDisplay,
} from '../../utils/salesReportBuilder';
import { formatCurrency } from '../../utils/formatters';
import { formatDateTime } from '../../utils/formatDate';
import { formatManaguaDate } from '../../utils/dateManagua';
import { useUserPermissions } from '../../utils/userPermissions';

export const PosSalesPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);
  const activeBranch = branches?.find((b) => b.id === user?.businessId);
  const perms = useUserPermissions();
  const isLegacyManager = user?.role === 'SUPERADMIN' || user?.role === 'ENCARGADO';
  const isAllowedRole = perms.canEdit('pos', isLegacyManager);
  const canFetchPosUsers = perms.canView('users', isLegacyManager);

  const { preset, setPreset, from, to, customFrom, customTo, setCustomRange } =
    useBackofficeDateFilter('today');

  const [activeTab, setActiveTab] = useState<'SALES' | 'RETURNS'>('SALES');
  const [paymentMethod, setPaymentMethod] = useState<string>('ALL');
  const [channelFilter, setChannelFilter] = useState<'ALL' | 'MOSTRADOR' | 'DOMICILIO'>('ALL');
  const [staffFilter, setStaffFilter] = useState<string>('ALL');
  const [sellerFilter, setSellerFilter] = useState<string>('ALL');
  const [excludeVoided, setExcludeVoided] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const [assignSellerSale, setAssignSellerSale] = useState<AssignSaleSellerTarget | null>(null);
  const [openDeliveryBadgeKey, setOpenDeliveryBadgeKey] = useState<string | null>(null);

  // Estados de impresión y Hoja de Ruta
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPreparingReport, setIsPreparingReport] = useState(false);
  const [includeItems, setIncludeItems] = useState(false);
  const [reportPrintMode, setReportPrintMode] = useState<'detailed' | 'routeSheet'>('detailed');
  const [routeSheetTitle, setRouteSheetTitle] = useState('');
  const [routeDeductReturns, setRouteDeductReturns] = useState(true);
  const [routeShowComprobante, setRouteShowComprobante] = useState(false);
  const [routeShowAddress, setRouteShowAddress] = useState(false);
  const [reportDocument, setReportDocument] = useState<ReportDocument | null>(null);

  const cachedSalesRef = useRef<any[]>([]);
  const cachedReturnsRef = useRef<any[]>([]);

  // Personal activo para filtro existente (staffId)
  const { data: staffOptions = [] } = useQuery({
    queryKey: ['pos', 'staff-options'],
    queryFn: () => getPosStaffOptions(),
    enabled: Boolean(user),
    staleTime: 60 * 1000,
  });

  // Usuarios del negocio para selector de vendedores (371c: VENDEDOR primero + PREVENTISTA/CAJERO/ENCARGADO)
  const { data: posUsers = [] } = useQuery({
    queryKey: ['pos', 'users', user?.businessId],
    queryFn: () => getPosUsers(),
    enabled: Boolean(user && canFetchPosUsers),
    staleTime: 60 * 1000,
  });

  const sellerOptions = useMemo(
    () =>
      canFetchPosUsers
        ? buildSortedSellerOptions(posUsers)
        : buildSortedSellerOptionsFromStaff(staffOptions),
    [canFetchPosUsers, posUsers, staffOptions],
  );

  const selectedStaffName =
    staffFilter !== 'ALL'
      ? staffOptions.find((st) => st.id === staffFilter)?.name || null
      : null;

  const buildSuggestedRouteTitle = (staffLabel: string | null) => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yy = String(now.getFullYear()).slice(-2);
    if (staffLabel) {
      const clean = staffLabel.trim().toUpperCase();
      return `${clean.startsWith('RUTA') ? clean : `RUTA ${clean}`} ${dd}/${mm}/${yy}`;
    }
    return `HOJA DE RUTA ${dd}/${mm}/${yy}`;
  };

  // Datos del negocio para comprobantes y reportes
  const { data: businessData } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    staleTime: 5 * 60 * 1000,
  });

  // Configuración POS para saber si el canal a domicilio está activo
  const { data: posSettingsData } = useQuery<PosSettingsData>({
    queryKey: ['pos', 'settings'],
    queryFn: () => getPosSettings(),
    enabled: Boolean(user),
    staleTime: 60 * 1000,
  });

  const deliveryChannelEnabled = Boolean(
    posSettingsData?.channels?.delivery?.enabled ?? (businessData as any)?.deliveryChannelEnabled,
  );

  // 357b: degradar a true si el API todavía no envía el campo
  const distributorFeaturesEnabled =
    posSettingsData?.distributorFeaturesEnabled ??
    businessData?.distributorFeaturesEnabled ??
    user?.business?.distributorFeaturesEnabled ??
    true;

  useEffect(() => {
    if (!distributorFeaturesEnabled && reportPrintMode !== 'detailed') {
      setReportPrintMode('detailed');
    }
  }, [distributorFeaturesEnabled, reportPrintMode]);

  useEffect(() => {
    if (!deliveryChannelEnabled && channelFilter !== 'ALL') {
      setChannelFilter('ALL');
    }
  }, [deliveryChannelEnabled, channelFilter]);

  useEffect(() => {
    if (!openDeliveryBadgeKey) return;
    const handleDocClick = () => setOpenDeliveryBadgeKey(null);
    document.addEventListener('click', handleDocClick);
    return () => document.removeEventListener('click', handleDocClick);
  }, [openDeliveryBadgeKey]);

  // Consultar configuración para saber moneda y perfil de salón
  const { data: dashboardData } = useBackofficeDashboard();
  const currency = dashboardData?.currency || 'NIO';
  const isTallerProfile = dashboardData?.salonProfile === 'TALLER';

  // Consulta de ventas paginada para la vista en pantalla
  const {
    data: salesResponse,
    isLoading,
    isError,
    error,
    refetch,
  } = useBackofficeSales({
    from,
    to,
    paymentMethod: paymentMethod !== 'ALL' ? paymentMethod : undefined,
    channel: deliveryChannelEnabled && channelFilter !== 'ALL' ? channelFilter : undefined,
    staffId: staffFilter !== 'ALL' ? staffFilter : undefined,
    sellerId: sellerFilter !== 'ALL' ? sellerFilter : undefined,
    excludeVoided: excludeVoided ? true : undefined,
    page,
    limit: 20,
  });

  const sales = salesResponse?.data || [];
  const pagination = salesResponse?.pagination;

  // Consulta de devoluciones para la pestaña de devoluciones
  const {
    data: returnsList = [],
    isLoading: isLoadingReturns,
    refetch: refetchReturns,
  } = useQuery<any[]>({
    queryKey: ['pos', 'returns', from, to],
    queryFn: async () => {
      const res = await apiClient.get<any[]>('/pos/returns', {
        params: { from, to },
      });
      return Array.isArray(res.data) ? res.data : [];
    },
    enabled: isAllowedRole,
    staleTime: 30000,
  });

  // Reconstruir el reporte en memoria cuando cambian el modo, título o checkboxes
  useEffect(() => {
    if (isPrintModalOpen && !isPreparingReport && activeTab === 'SALES') {
      const periodInfo = buildPeriodFromYmdRange(
        from,
        to,
        preset === 'today'
          ? 'Hoy'
          : preset === 'week'
            ? 'Esta semana'
            : preset === 'month'
              ? 'Este mes'
              : 'Personalizado'
      );
      const effectiveMode = distributorFeaturesEnabled ? reportPrintMode : 'detailed';
      if (effectiveMode === 'routeSheet') {
        const doc = buildClientRouteSheetReportDocument({
          sales: cachedSalesRef.current,
          period: periodInfo,
          customTitle: routeSheetTitle,
          sellerFilterLabel: selectedStaffName,
          deductReturns: routeDeductReturns,
          showInvoiceNumber: routeShowComprobante,
          showCustomerAddress: routeShowAddress,
          business: businessData,
          branchName: activeBranch?.name,
          user,
        });
        setReportDocument(doc);
      } else {
        const doc = buildSalesHistoryReportDocument({
          sales: cachedSalesRef.current,
          matchingReturns: cachedReturnsRef.current,
          period: periodInfo,
          methodFilter: paymentMethod,
          statusFilter: excludeVoided ? 'COMPLETED' : 'ALL',
          sellerFilterLabel: selectedStaffName,
          includeItems,
          business: businessData,
          branchName: activeBranch?.name,
          user,
        });
        setReportDocument(doc);
      }
    }
  }, [
    isPrintModalOpen,
    isPreparingReport,
    activeTab,
    reportPrintMode,
    distributorFeaturesEnabled,
    includeItems,
    routeSheetTitle,
    routeDeductReturns,
    routeShowComprobante,
    routeShowAddress,
    selectedStaffName,
  ]);

  const handleOpenPrintModal = async (initialMode: 'detailed' | 'routeSheet' = 'detailed') => {
    const resolvedMode =
      activeTab === 'RETURNS' || !distributorFeaturesEnabled ? 'detailed' : initialMode;
    setReportPrintMode(resolvedMode);
    if (resolvedMode === 'routeSheet') {
      setRouteSheetTitle(buildSuggestedRouteTitle(selectedStaffName));
    }
    setIsPrintModalOpen(true);
    setIsPreparingReport(true);
    setReportDocument(null);

    const periodLabel =
      preset === 'today'
        ? 'Hoy'
        : preset === 'week'
        ? 'Esta semana'
        : preset === 'month'
        ? 'Este mes'
        : 'Personalizado';

    const periodInfo = buildPeriodFromYmdRange(from, to, periodLabel);

    try {
      if (activeTab === 'RETURNS') {
        const res = await apiClient.get<any[]>('/pos/returns', {
          params: { from, to },
        });
        const returnsData = Array.isArray(res.data) ? res.data : [];
        cachedReturnsRef.current = returnsData;

        const doc = buildReturnsHistoryReportDocument({
          returns: returnsData,
          period: periodInfo,
          business: businessData,
          branchName: activeBranch?.name,
          user,
        });
        setReportDocument(doc);
      } else {
        // Pedimos todas las filas del filtro activo paginando de 200 en 200
        const allSales: any[] = [];
        const seenIds = new Set<string>();
        const batchLimit = 200;
        const maxPages = 50;

        for (let p = 1; p <= maxPages; p++) {
          const res = await apiClient.get<any[]>('/pos/sales', {
            params: {
              from,
              to,
              paymentMethod: paymentMethod !== 'ALL' ? paymentMethod : undefined,
              channel: deliveryChannelEnabled && channelFilter !== 'ALL' ? channelFilter : undefined,
              staffId: staffFilter !== 'ALL' ? staffFilter : undefined,
              sellerId: sellerFilter !== 'ALL' ? sellerFilter : undefined,
              status: excludeVoided ? 'COMPLETED' : undefined,
              limit: batchLimit,
              page: p,
            },
          });
          const batch = Array.isArray(res.data) ? res.data : [];
          for (const s of batch) {
            if (s && s.id && !seenIds.has(s.id)) {
              seenIds.add(s.id);
              allSales.push(s);
            }
          }
          if (batch.length < batchLimit) break;
        }

        // Consultamos devoluciones del mismo período para el resumen
        let periodReturns: any[] = [];
        try {
          const retRes = await apiClient.get<any[]>('/pos/returns', {
            params: { from, to },
          });
          periodReturns = Array.isArray(retRes.data) ? retRes.data : [];
        } catch {
          periodReturns = [];
        }

        cachedSalesRef.current = allSales;
        cachedReturnsRef.current = periodReturns;

        const doc =
          resolvedMode === 'routeSheet'
            ? buildClientRouteSheetReportDocument({
                sales: allSales,
                period: periodInfo,
                customTitle: buildSuggestedRouteTitle(selectedStaffName),
                sellerFilterLabel: selectedStaffName,
                deductReturns: routeDeductReturns,
                showInvoiceNumber: routeShowComprobante,
                showCustomerAddress: routeShowAddress,
                business: businessData,
                branchName: activeBranch?.name,
                user,
              })
            : buildSalesHistoryReportDocument({
                sales: allSales,
                matchingReturns: periodReturns,
                period: periodInfo,
                methodFilter: paymentMethod,
                statusFilter: excludeVoided ? 'COMPLETED' : 'ALL',
                sellerFilterLabel: selectedStaffName,
                includeItems,
                business: businessData,
                branchName: activeBranch?.name,
                user,
              });
        setReportDocument(doc);
      }
    } catch (err) {
      console.error('[PosSalesPage] Error generando reporte para impresión:', err);
    } finally {
      setIsPreparingReport(false);
    }
  };

  if (
    (error as any)?.response?.data?.code === 'WEB_ACCESS_DISABLED' ||
    (error as any)?.response?.status === 403
  ) {
    return <WebAccessDisabledView />;
  }

  if ((error as any)?.response?.data?.code === 'MODULE_NOT_ENABLED') {
    return <ModuleNotEnabledAlert message="El módulo de Punto de Venta no está habilitado para este negocio." />;
  }

  return (
    <div className="space-y-4 pb-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-nx-surface p-4 sm:p-5 rounded-2xl border border-nx-border shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center font-bold text-base shadow-2xs">
            <Receipt size={22} weight="duotone" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-nx-ink tracking-tight">
                Ventas del Punto de Venta
              </h2>
              {isTallerProfile && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                  <Wrench size={11} />
                  Perfil Taller
                </span>
              )}
            </div>
            <p className="text-xs text-nx-ink-2 mt-0.5">
              Consulta de comprobantes emitidos, devoluciones y detalle de órdenes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {/* Botón Hoja de Ruta */}
          {activeTab === 'SALES' && distributorFeaturesEnabled && (
            <button
              type="button"
              onClick={() => handleOpenPrintModal('routeSheet')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink transition-colors shadow-2xs cursor-pointer"
              title="Imprimir listado compacto de clientes y montos en hoja carta"
            >
              <FileText size={14} weight="bold" />
              <span>Hoja de ruta</span>
            </button>
          )}

          {/* Botón Imprimir */}
          <button
            type="button"
            onClick={() => handleOpenPrintModal('detailed')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink-2 transition-colors shadow-2xs cursor-pointer"
            title="Imprimir reporte en hoja carta o guardar PDF"
          >
            <Printer size={14} weight="bold" />
            <span>Imprimir</span>
          </button>

          {/* Botón Actualizar */}
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'RETURNS') {
                refetchReturns();
              } else {
                refetch();
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-medium text-nx-ink-2 transition-colors shadow-2xs cursor-pointer"
          >
            <ArrowsClockwise
              size={13}
              className={isLoading || isLoadingReturns ? 'animate-spin' : ''}
            />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Selector de Pestañas: Ventas vs Devoluciones (solo encargado/admin) */}
      {isAllowedRole && (
        <div className="flex items-center gap-2 border-b border-nx-border-strong pb-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('SALES');
              setPage(1);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              activeTab === 'SALES'
                ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                : 'text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2'
            }`}
          >
            <Receipt size={14} weight="bold" />
            <span>Ventas</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('RETURNS');
              refetchReturns();
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              activeTab === 'RETURNS'
                ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                : 'text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2'
            }`}
          >
            <ArrowUUpLeft size={14} weight="bold" />
            <span>Devoluciones</span>
            {returnsList.length > 0 && (
              <span className="text-xs bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 px-1.5 py-0.2 rounded-full font-bold">
                {returnsList.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Barra de Filtros (Fechas + Vendedor + Método de pago + Excluir anuladas) */}
      <div className="bg-nx-surface p-4 rounded-2xl border border-nx-border shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Selector de Fechas Rápido */}
          <PosDateFilterPills
            preset={preset}
            setPreset={(p) => {
              setPreset(p);
              setPage(1);
            }}
            from={from}
            to={to}
            customFrom={customFrom}
            customTo={customTo}
            setCustomRange={(f, t) => {
              setCustomRange(f, t);
              setPage(1);
            }}
          />

          {/* Filtros complementarios para ventas */}
          {activeTab === 'SALES' && (
            <div className="flex items-center gap-2 flex-wrap">
              {/* Personal (staffId — sin cambios) */}
              {staffOptions.length > 0 && (
                <select
                  value={staffFilter}
                  onChange={(e) => {
                    setStaffFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filtrar por personal"
                  className="h-8 px-2.5 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink shadow-2xs"
                >
                  <option value="ALL">Todos los vendedores / cajeros</option>
                  {staffOptions.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
              )}

              {/* Vendedor (371c — filtro aparte con Sin vendedor -> sellerId=none) */}
              <select
                value={sellerFilter}
                onChange={(e) => {
                  setSellerFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filtrar por vendedor"
                data-testid="sales-seller-filter"
                className="h-8 px-2.5 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink shadow-2xs"
              >
                <option value="ALL">Vendedor: todos</option>
                <option value="none">Sin vendedor</option>
                {sellerOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name} ({opt.roleLabel})
                  </option>
                ))}
              </select>

              {/* Método de pago */}
              <select
                value={paymentMethod}
                onChange={(e) => {
                  setPaymentMethod(e.target.value);
                  setPage(1);
                }}
                className="h-8 px-2.5 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink shadow-2xs"
              >
                <option value="ALL">Todos los métodos</option>
                <option value="EFECTIVO">Efectivo</option>
                <option value="TARJETA">Tarjeta</option>
                <option value="TRANSFERENCIA">Transferencia</option>
                <option value="CREDITO">Crédito</option>
                <option value="OTROS">Otros</option>
              </select>

              {/* Canal de venta (solo si el negocio tiene el canal a domicilio activo) */}
              {deliveryChannelEnabled && (
                <select
                  aria-label="Filtrar por canal"
                  data-testid="sales-channel-filter"
                  value={channelFilter}
                  onChange={(e) => {
                    setChannelFilter(e.target.value as 'ALL' | 'MOSTRADOR' | 'DOMICILIO');
                    setPage(1);
                  }}
                  className="h-8 px-2.5 rounded-lg border border-nx-border-strong text-xs text-nx-ink bg-nx-surface focus:outline-none focus:border-nx-ink shadow-2xs"
                >
                  <option value="ALL">Todos los canales</option>
                  <option value="MOSTRADOR">Mostrador</option>
                  <option value="DOMICILIO">A domicilio</option>
                </select>
              )}

              {/* Checkbox Excluir Anuladas */}
              <label className="flex items-center gap-1.5 text-xs text-nx-ink-2 cursor-pointer select-none px-2 py-1 rounded-lg border border-nx-border hover:bg-nx-surface-2">
                <input
                  type="checkbox"
                  checked={excludeVoided}
                  onChange={(e) => {
                    setExcludeVoided(e.target.checked);
                    setPage(1);
                  }}
                  className="rounded border-nx-border-strong text-purple-600 dark:text-purple-300 focus:ring-purple-500 w-3.5 h-3.5"
                />
                <span className="text-xs font-medium text-nx-ink-2">Sin anuladas</span>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Contenido: Si está en Pestaña Devoluciones */}
      {activeTab === 'RETURNS' ? (
        isLoadingReturns ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 text-center space-y-3 shadow-2xs">
            <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-nx-ink-3 text-xs">Cargando devoluciones...</p>
          </div>
        ) : returnsList.length === 0 ? (
          <div className="bg-nx-surface rounded-2xl border border-nx-border p-12 text-center shadow-2xs space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink-3 mx-auto">
              <ArrowUUpLeft size={24} weight="duotone" />
            </div>
            <h4 className="font-semibold text-sm text-nx-ink">Sin devoluciones en este período</h4>
            <p className="text-xs text-nx-ink-2 max-w-sm mx-auto">
              No se registraron devoluciones ni reembolsos entre el {formatManaguaDate(from)} y el{' '}
              {formatManaguaDate(to)}.
            </p>
          </div>
        ) : (
          <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-nx-ink-2">
                <thead className="bg-nx-surface-2/80 border-b border-nx-border text-xs font-semibold text-nx-ink-2 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Comp. original</th>
                    <th className="px-4 py-3">Fecha y Hora</th>
                    <th className="px-4 py-3">Productos devueltos</th>
                    <th className="px-4 py-3">Motivo</th>
                    <th className="px-4 py-3">Reintegro</th>
                    <th className="px-4 py-3 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nx-border">
                  {returnsList.map((ret: any) => {
                    const origInvoice = ret.sale?.invoiceNumber ? `#${ret.sale.invoiceNumber}` : '—';
                    const itemsDesc = Array.isArray(ret.items) && ret.items.length > 0
                      ? ret.items
                          .map((i: any) => `${i.quantity ?? 1} × ${i.productName || 'Producto'}`)
                          .join(', ')
                      : 'Productos varios';

                    return (
                      <tr key={ret.id} className="hover:bg-nx-surface-2/70 transition-colors">
                        <td className="px-4 py-3 font-semibold text-nx-ink">{origInvoice}</td>
                        <td className="px-4 py-3 text-nx-ink-2 whitespace-nowrap">
                          {formatDateTime(ret.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-nx-ink-2 max-w-[220px] truncate" title={itemsDesc}>
                          {itemsDesc}
                        </td>
                        <td className="px-4 py-3 text-nx-ink-2">{ret.reason || 'Sin motivo'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                            {formatPaymentMethodDisplay(ret.refundMethod)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                          {formatCurrency(ret.totalAmount ?? ret.refundAmount ?? 0, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        /* Contenido: Pestaña Ventas (Desktop Table + Mobile Cards) */
        <>
          {isLoading ? (
            <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 text-center space-y-3 shadow-2xs">
              <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-nx-ink-3 text-xs">Cargando ventas...</p>
            </div>
          ) : isError ? (
            <div className="bg-nx-surface rounded-2xl border border-red-200 dark:border-red-800/60 p-8 text-center shadow-2xs space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-800/60 flex items-center justify-center text-red-500 mx-auto">
                <WarningCircle size={26} weight="duotone" />
              </div>
              <div className="space-y-1">
                <h4 className="font-semibold text-sm text-nx-ink">Error al cargar las ventas</h4>
                <p className="text-xs text-red-600 dark:text-red-300 max-w-sm mx-auto">
                  {(error as any)?.response?.data?.message ||
                    'No se pudieron consultar los comprobantes. Por favor intente nuevamente.'}
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                >
                  <ArrowsClockwise size={14} weight="bold" />
                  <span>Reintentar</span>
                </button>
              </div>
            </div>
          ) : sales.length === 0 ? (
            <div className="bg-nx-surface rounded-2xl border border-nx-border p-12 text-center shadow-2xs space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-nx-surface-2 border border-nx-border flex items-center justify-center text-nx-ink-3 mx-auto">
                <Receipt size={24} weight="duotone" />
              </div>
              <h4 className="font-semibold text-sm text-nx-ink">Sin ventas en este período</h4>
              <p className="text-xs text-nx-ink-2 max-w-sm mx-auto">
                {from === to
                  ? `No se registraron comprobantes el ${formatManaguaDate(from)}.`
                  : `No se registraron comprobantes entre el ${formatManaguaDate(from)} y el ${formatManaguaDate(to)}.`}
              </p>
            </div>
          ) : (
            <>
              {/* Vista Escritorio: Tabla */}
              <div className="hidden md:block bg-nx-surface rounded-2xl border border-nx-border shadow-2xs overflow-visible">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-nx-ink-2">
                    <thead className="bg-nx-surface-2/80 border-b border-nx-border text-xs font-semibold text-nx-ink-2 uppercase tracking-wider">
                      <tr>
                        <th className="px-3 py-3">Comprobante</th>
                        <th className="px-3 py-3">Fecha y Hora</th>
                        <th className="px-3 py-3">
                          {isTallerProfile ? 'Cliente / Vehículo' : 'Cliente'}
                        </th>
                        <th className="px-3 py-3">Método</th>
                        <th className="px-3 py-3">Cajero</th>
                        <th className="px-3 py-3">Vendedor</th>
                        <th className="px-3 py-3 text-right">Total</th>
                        <th className="px-3 py-3 text-center">Estado</th>
                        <th className="px-3 py-3 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nx-border">
                      {sales.map((sale) => {
                        const isDelivery = sale.channel === 'DOMICILIO';
                        const badgeKey = `desktop-${sale.id}`;
                        const isBadgeOpen = openDeliveryBadgeKey === badgeKey;
                        const tooltipSummary = isDelivery
                          ? `A domicilio · Dirección: ${sale.deliveryAddress || 'Sin dirección'}${
                              sale.deliveryReference ? ` · Ref: ${sale.deliveryReference}` : ''
                            }${sale.deliveryDriverName ? ` · Repartidor: ${sale.deliveryDriverName}` : ''}`
                          : '';

                        return (
                          <tr
                            key={sale.id}
                            onClick={() => setSelectedSaleId(sale.id)}
                            className="hover:bg-nx-surface-2/70 transition-colors cursor-pointer group"
                          >
                            <td className="px-3 py-3 font-semibold text-nx-ink whitespace-nowrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>#{sale.invoiceNumber}</span>
                                {isDelivery && (
                                  <div
                                    className="relative inline-flex"
                                    onMouseEnter={() => setOpenDeliveryBadgeKey(badgeKey)}
                                    onMouseLeave={() =>
                                      setOpenDeliveryBadgeKey((prev) => (prev === badgeKey ? null : prev))
                                    }
                                  >
                                    <button
                                      type="button"
                                      data-testid="sale-delivery-badge"
                                      title={tooltipSummary}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenDeliveryBadgeKey((prev) =>
                                          prev === badgeKey ? null : badgeKey,
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
                                    >
                                      <Motorcycle size={13} weight="bold" className="shrink-0" />
                                      <span>A domicilio</span>
                                    </button>
                                    {isBadgeOpen && (
                                      <div
                                        role="tooltip"
                                        data-testid="sale-delivery-tooltip"
                                        onClick={(e) => e.stopPropagation()}
                                        className="absolute left-0 top-full mt-1.5 z-40 w-64 p-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-normal shadow-xl space-y-1.5"
                                      >
                                        <div className="font-bold text-blue-300 flex items-center gap-1.5">
                                          <Motorcycle size={14} weight="bold" />
                                          <span>Detalle de entrega</span>
                                        </div>
                                        <div>
                                          <span className="font-semibold text-nx-ink-3">Dirección: </span>
                                          <span>{sale.deliveryAddress || 'Sin dirección'}</span>
                                        </div>
                                        <div>
                                          <span className="font-semibold text-nx-ink-3">Referencia: </span>
                                          <span>{sale.deliveryReference || 'Sin referencia'}</span>
                                        </div>
                                        <div>
                                          <span className="font-semibold text-nx-ink-3">Repartidor: </span>
                                          <span>{sale.deliveryDriverName || 'Sin repartidor'}</span>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>

                            <td className="px-3 py-3 text-nx-ink-2 whitespace-nowrap">
                              {formatDateTime(sale.createdAt)}
                            </td>

                            <td className="px-3 py-3 max-w-[175px]">
                              {isTallerProfile && (sale.taller?.placa || sale.taller?.vehiculo) ? (
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1.5 font-semibold text-nx-ink truncate">
                                    <Car size={13} className="text-amber-700 dark:text-amber-300 shrink-0" />
                                    <span>{sale.taller.placa || 'Sin placa'}</span>
                                    {sale.taller.vehiculo && (
                                      <span className="text-nx-ink-2 font-normal truncate">
                                        · {sale.taller.vehiculo}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-nx-ink-2 truncate">
                                    {sale.customer?.name || 'Cliente general'}
                                    {sale.taller.tecnico && ` · Tec: ${sale.taller.tecnico}`}
                                  </p>
                                </div>
                              ) : (
                                <div className="truncate">
                                  <p className="font-medium text-nx-ink truncate">
                                    {sale.customer?.name || 'Cliente general'}
                                  </p>
                                  {sale.customer?.phone && (
                                    <p className="text-xs text-nx-ink-3">{sale.customer.phone}</p>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="px-3 py-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                                {sale.paymentMethod || 'Efectivo'}
                              </span>
                            </td>

                            <td className="px-3 py-3 text-nx-ink-2 max-w-[130px]">
                              <div className="truncate font-medium text-nx-ink">
                                {sale.cashier?.name || 'Cajero'}
                              </div>
                            </td>

                            <td className="px-3 py-3 text-nx-ink-2 max-w-[140px]">
                              {sale.sellerName ? (
                                <div className="truncate font-medium text-nx-ink">
                                  {sale.sellerName}
                                </div>
                              ) : (
                                <span className="text-xs text-nx-ink-3 whitespace-nowrap">
                                  Sin vendedor
                                </span>
                              )}
                            </td>

                            <td className="px-3 py-3 text-right font-bold text-nx-ink whitespace-nowrap">
                              {formatCurrency(sale.netTotal, currency)}
                            </td>

                            <td className="px-3 py-3 text-center whitespace-nowrap">
                              {sale.isVoided ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                                  Anulada
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                  Pagada
                                </span>
                              )}
                            </td>

                            <td className="px-3 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {isAllowedRole && !sale.isVoided && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setAssignSellerSale({
                                        id: sale.id,
                                        invoiceNumber: sale.invoiceNumber,
                                        sellerId: sale.sellerId,
                                        sellerName: sale.sellerName,
                                      });
                                    }}
                                    title={sale.sellerName ? 'Cambiar vendedor' : 'Asignar vendedor'}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-nx-ink-2 bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <UserCheck size={13} weight="bold" />
                                    <span>{sale.sellerName ? 'Cambiar' : 'Asignar'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedSaleId(sale.id);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-nx-ink-2 bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border-strong transition-colors cursor-pointer"
                                >
                                  <span>Ver</span>
                                  <ArrowRight size={11} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Vista Celular: Tarjetas legibles y optimizadas */}
              <div className="md:hidden space-y-2.5">
                {sales.map((sale) => {
                  const isDelivery = sale.channel === 'DOMICILIO';
                  const badgeKey = `mobile-${sale.id}`;
                  const isBadgeOpen = openDeliveryBadgeKey === badgeKey;
                  const tooltipSummary = isDelivery
                    ? `A domicilio · Dirección: ${sale.deliveryAddress || 'Sin dirección'}${
                        sale.deliveryReference ? ` · Ref: ${sale.deliveryReference}` : ''
                      }${sale.deliveryDriverName ? ` · Repartidor: ${sale.deliveryDriverName}` : ''}`
                    : '';

                  return (
                    <div
                      key={sale.id}
                      onClick={() => setSelectedSaleId(sale.id)}
                      className="bg-nx-surface border border-nx-border rounded-2xl p-4 shadow-2xs space-y-2.5 active:bg-nx-surface-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-nx-ink">
                              #{sale.invoiceNumber}
                            </span>
                            {sale.isVoided ? (
                              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                                Anulada
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                Pagada
                              </span>
                            )}
                            {isDelivery && (
                              <div className="relative inline-flex">
                                <button
                                  type="button"
                                  data-testid="sale-delivery-badge-mobile"
                                  title={tooltipSummary}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenDeliveryBadgeKey((prev) =>
                                      prev === badgeKey ? null : badgeKey,
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800/60"
                                >
                                  <Motorcycle size={13} weight="bold" className="shrink-0" />
                                  <span>A domicilio</span>
                                </button>
                              </div>
                            )}
                          </div>
                          <p className="text-xs text-nx-ink-2 mt-0.5">
                            {formatDateTime(sale.createdAt)}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-sm font-bold text-nx-ink block whitespace-nowrap tabular-nums">
                            {formatCurrency(sale.netTotal, currency)}
                          </span>
                          <span className="text-xs text-nx-ink-2">
                            {sale.itemsCount} {sale.itemsCount === 1 ? 'ítem' : 'ítems'}
                          </span>
                        </div>
                      </div>

                      {isDelivery && isBadgeOpen && (
                        <div
                          role="tooltip"
                          data-testid="sale-delivery-tooltip-mobile"
                          onClick={(e) => e.stopPropagation()}
                          className="p-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs space-y-1"
                        >
                          <div className="font-bold text-blue-300 flex items-center gap-1.5">
                            <Motorcycle size={14} weight="bold" />
                            <span>Detalle de entrega</span>
                          </div>
                          <div>
                            <span className="font-semibold text-nx-ink-3">Dirección: </span>
                            <span>{sale.deliveryAddress || 'Sin dirección'}</span>
                          </div>
                          <div>
                            <span className="font-semibold text-nx-ink-3">Referencia: </span>
                            <span>{sale.deliveryReference || 'Sin referencia'}</span>
                          </div>
                          <div>
                            <span className="font-semibold text-nx-ink-3">Repartidor: </span>
                            <span>{sale.deliveryDriverName || 'Sin repartidor'}</span>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-nx-border text-xs text-nx-ink-2">
                        <div className="min-w-0">
                          <span className="block leading-snug break-words">
                            {sale.customer?.name || 'Cliente general'}
                          </span>
                          <span className="inline-block mt-0.5 text-xs font-medium text-nx-ink-2">
                            Vendedor:{' '}
                            <span
                              className={
                                sale.sellerName
                                  ? 'text-nx-ink font-semibold'
                                  : 'text-nx-ink-3'
                              }
                            >
                              {sale.sellerName || 'Sin vendedor'}
                            </span>
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isAllowedRole && !sale.isVoided && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAssignSellerSale({
                                  id: sale.id,
                                  invoiceNumber: sale.invoiceNumber,
                                  sellerId: sale.sellerId,
                                  sellerName: sale.sellerName,
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink"
                            >
                              <UserCheck size={13} weight="bold" />
                              <span>{sale.sellerName ? 'Cambiar' : 'Asignar'}</span>
                            </button>
                          )}
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-nx-surface-2 text-nx-ink-2 border border-nx-border">
                            {sale.paymentMethod || 'Efectivo'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Paginación */}
              {pagination && pagination.total > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-nx-surface px-4 py-3.5 rounded-2xl border border-nx-border shadow-2xs text-xs">
                  <div className="text-nx-ink-2 text-center sm:text-left">
                    Mostrando{' '}
                    <span className="font-semibold text-nx-ink">
                      {Math.min((pagination.page - 1) * pagination.limit + 1, pagination.total)}
                    </span>{' '}
                    a{' '}
                    <span className="font-semibold text-nx-ink">
                      {Math.min(pagination.page * pagination.limit, pagination.total)}
                    </span>{' '}
                    de <span className="font-semibold text-nx-ink">{pagination.total}</span> ventas totales
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={pagination.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-medium shadow-2xs"
                      title="Página anterior"
                    >
                      <CaretLeft size={14} weight="bold" />
                      <span className="hidden sm:inline">Anterior</span>
                    </button>

                    {/* Números de página */}
                    <div className="flex items-center gap-1 px-1">
                      {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
                        .filter((p) => {
                          return (
                            p === 1 ||
                            p === pagination.totalPages ||
                            Math.abs(p - pagination.page) <= 1
                          );
                        })
                        .map((p, idx, arr) => {
                          const prev = arr[idx - 1];
                          const showEllipsis = prev && p - prev > 1;
                          return (
                            <React.Fragment key={p}>
                              {showEllipsis && <span className="text-nx-ink-3 px-1">…</span>}
                              <button
                                type="button"
                                onClick={() => setPage(p)}
                                className={`w-7 h-7 rounded-xl text-xs font-semibold transition-colors ${
                                  pagination.page === p
                                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
                                    : 'text-nx-ink-2 hover:bg-nx-surface-2'
                                }`}
                              >
                                {p}
                              </button>
                            </React.Fragment>
                          );
                        })}
                    </div>

                    <button
                      type="button"
                      disabled={pagination.page >= pagination.totalPages}
                      onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-medium shadow-2xs"
                      title="Página siguiente"
                    >
                      <span className="hidden sm:inline">Siguiente</span>
                      <CaretRight size={14} weight="bold" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Modal de Detalle de Venta */}
      <SaleDetailModal
        saleId={selectedSaleId}
        onClose={() => setSelectedSaleId(null)}
        currency={currency}
        isTallerProfile={isTallerProfile}
        sellerOptions={sellerOptions}
      />

      {/* Modal de Asignar Vendedor (371c) */}
      <AssignSaleSellerModal
        isOpen={Boolean(assignSellerSale)}
        sale={assignSellerSale}
        sellerOptions={sellerOptions}
        onClose={() => setAssignSellerSale(null)}
      />

      {/* Modal de Impresión de Reporte */}
      <ReportPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        document={reportDocument}
        isPreparing={isPreparingReport}
        headerContent={
          activeTab === 'SALES' && distributorFeaturesEnabled ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5 bg-nx-surface-2 p-1 rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => setReportPrintMode('detailed')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    reportPrintMode === 'detailed'
                      ? 'bg-nx-surface text-nx-ink shadow-2xs'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  Reporte detallado
                </button>
                <button
                  type="button"
                  onClick={() => setReportPrintMode('routeSheet')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    reportPrintMode === 'routeSheet'
                      ? 'bg-nx-surface text-nx-ink shadow-2xs'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  Listado de clientes (Hoja de ruta)
                </button>
              </div>

              {reportPrintMode === 'routeSheet' && (
                <div className="space-y-1">
                  <label
                    htmlFor="web-route-sheet-title"
                    className="block text-xs font-semibold text-nx-ink-2"
                  >
                    Título del listado
                  </label>
                  <input
                    id="web-route-sheet-title"
                    type="text"
                    value={routeSheetTitle}
                    onChange={(e) => setRouteSheetTitle(e.target.value)}
                    placeholder="Ej. RUTA CHINANDEGA 16/11/26"
                    className="w-full max-w-md px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:ring-2 focus:ring-nx-ink/15"
                  />
                  <p className="text-xs text-nx-ink-2">
                    Podés editar el encabezado que aparecerá arriba del listado compacto en hoja carta.
                  </p>
                </div>
              )}
            </div>
          ) : undefined
        }
        options={
          activeTab === 'SALES'
            ? distributorFeaturesEnabled && reportPrintMode === 'routeSheet'
              ? [
                  {
                    id: 'routeDeductReturns',
                    label: 'Descontar devoluciones (monto neto)',
                    checked: routeDeductReturns,
                    onChange: setRouteDeductReturns,
                  },
                  {
                    id: 'routeShowComprobante',
                    label: 'Incluir número de comprobante',
                    checked: routeShowComprobante,
                    onChange: setRouteShowComprobante,
                  },
                  {
                    id: 'routeShowAddress',
                    label: 'Incluir dirección y referencia del cliente',
                    checked: routeShowAddress,
                    onChange: setRouteShowAddress,
                  },
                ]
              : [
                  {
                    id: 'includeItems',
                    label: 'Incluir productos de cada venta',
                    checked: includeItems,
                    onChange: setIncludeItems,
                  },
                ]
            : []
        }
      />
    </div>
  );
};
