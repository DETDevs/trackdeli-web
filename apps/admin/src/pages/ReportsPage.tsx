import React, { useState, useMemo, useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  ChartBar,
  TrendUp,
  ShieldCheck,
  Wrench,
  WarningCircle,
  ArrowsClockwise,
  Users,
  Motorcycle,
  Printer,
  HandCoins,
  HourglassMedium,
  Package,
  ShoppingBag,
} from "@phosphor-icons/react";
import { BatchesReportsTab, type BatchesSubTabKey } from "../components/reports/BatchesReportsTab";
import {
  InventoryValueReportTab,
  type InventoryValuePrintPayload,
} from "../components/reports/InventoryValueReportTab";
import { ProductsSoldReportTab } from "../components/reports/ProductsSoldReportTab";
import { useAuthStore } from "../store/auth.store";
import { useUserPermissions } from "../utils/userPermissions";
import {
  PeriodType,
  ReportsSummary,
  SalesByTimeReport,
  SalesByCategoryReport,
  SalesByCashierReport,
} from "../types/reports";
import { PeriodSelector } from "../components/reports/PeriodSelector";
import { SalesOperationsTab } from "../components/reports/SalesOperationsTab";
import { ProfitReportTab } from "../components/reports/ProfitReportTab";
import { ControlReportTab } from "../components/reports/ControlReportTab";
import { WorkshopReportTab } from "../components/reports/WorkshopReportTab";
import { SellerReportTab } from "../components/reports/SellerReportTab";
import { ChannelsReportTab } from "../components/reports/ChannelsReportTab";
import { TipsReportTab } from "../components/reports/TipsReportTab";
import { ReportPrintModal } from "../components/reports/ReportPrintModal";
import { ReportDocument } from "../types/report";
import {
  buildSalesOperationsReportDocument,
  buildChannelsReportDocument,
  buildProfitReportDocument,
  buildTipsReportDocument,
  buildInventoryValueReportDocument,
  ProfitSummaryReport,
  ProfitProductsResponse,
} from "../utils/reportsTabsPrintBuilders";
import {
  useReportsOverview,
  useSalesByTime,
  useSalesByCategory,
  useSalesByCashier,
  useProfitSummary,
  useControlReport,
  useWorkshopReport,
  useSalesBySeller,
  useSalesByChannel,
  useTipsReport,
  buildReportQueryString,
} from "../hooks/useBackofficeReports";
import { usePosPolicies } from "../hooks/usePosPolicies";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  apiClient,
  getMyBusiness,
  getChannelConfig,
  getPosWaiters,
  getPosStaffOptions,
  getPosUsers,
  type PosTipsReportResponse,
} from "api-client";
import { buildSortedSellerOptions } from "../utils/sellerOptions";
import { getVisibleChannels } from "../utils/visibleChannels";
import { getManaguaTodayYMD } from "../utils/dateManagua";
import { toast } from "react-hot-toast";

export type ReportTabKey =
  | "sales"
  | "products_sold"
  | "channels"
  | "profit"
  | "inventory_value"
  | "control"
  | "batches"
  | "workshop"
  | "sellers"
  | "tips";

export const ReportsPage: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const queryClient = useQueryClient();

  const perms = useUserPermissions();
  const isLegacyManager =
    user?.role === "ENCARGADO" || user?.role === "SUPERADMIN";
  const isAllowedRole = perms.canView("reports", isLegacyManager);
  const canViewCosts = perms.canViewCosts;
  const canFetchPosUsers = perms.canView("users", isLegacyManager);
  const canFetchChannelConfig = perms.canView("settings", isLegacyManager);

  // Perfil del negocio para saber si es Taller
  const { data: business } = useQuery({
    queryKey: ["business", "me"],
    queryFn: getMyBusiness,
    staleTime: 60000,
  });

  // Personal activo para filtrar ganancias por vendedor / ruta
  const { data: staffOptions = [] } = useQuery({
    queryKey: ["pos", "staff-options"],
    queryFn: () => getPosStaffOptions(),
    enabled: isAllowedRole,
    staleTime: 60000,
  });

  // Usuarios del negocio para selector de vendedores (371c) y visibilidad de pestaña Vendedores
  const { data: posUsers = [] } = useQuery({
    queryKey: ["pos", "users", user?.businessId],
    queryFn: () => getPosUsers(),
    enabled: isAllowedRole && canFetchPosUsers,
    staleTime: 60000,
  });

  const sellerOptions = useMemo(
    () => buildSortedSellerOptions(posUsers),
    [posUsers],
  );
  const hasActiveVendedor = useMemo(
    () =>
      posUsers.some(
        (u) => u.isActive !== false && u.role === "VENDEDOR",
      ),
    [posUsers],
  );

  // Configuración de canales de venta (221c)
  const { data: channelConfig } = useQuery({
    queryKey: ["pos", "channels-config"],
    queryFn: () => getChannelConfig(),
    enabled: isAllowedRole && canFetchChannelConfig,
    staleTime: 60000,
  });

  // Estado del período (se preserva al alternar entre pestañas)
  const [period, setPeriod] = useState<PeriodType>("today");
  const [customFrom, setCustomFrom] = useState<string | undefined>();
  const [customTo, setCustomTo] = useState<string | undefined>();
  const [selectedChannel, setSelectedChannel] = useState<string>("");
  const [profitStaffId, setProfitStaffId] = useState<string>("");
  const [selectedTipWaiterId, setSelectedTipWaiterId] = useState<string>("");
  const [selectedTipMethod, setSelectedTipMethod] = useState<string>("");
  const [activeTab, setActiveTab] = useState<ReportTabKey>("sales");

  useEffect(() => {
    if (!canViewCosts && (activeTab === "profit" || activeTab === "inventory_value")) {
      setActiveTab("sales");
    }
  }, [canViewCosts, activeTab]);
  const [batchesDeepLink, setBatchesDeepLink] = useState<{
    subTab: BatchesSubTabKey;
    statusFilter?: string;
    ts: number;
  }>({ subTab: "expirations", ts: 0 });

  useEffect(() => {
    const queryTab = new URLSearchParams(location.search).get("tab");
    const st = (location.state as any) || null;
    const requestedTab = st?.tab || queryTab;
    if (!requestedTab) return;
    if (requestedTab === "batches") {
      setActiveTab("batches");
      setBatchesDeepLink({
        subTab:
          st?.subTab === "losses" || st?.subTab === "traceability"
            ? st.subTab
            : "expirations",
        statusFilter: st?.statusFilter,
        ts: st?._notifTs || Date.now(),
      });
    } else if (
      [
        "sales",
        "products_sold",
        "channels",
        "profit",
        "inventory_value",
        "control",
        "workshop",
        "sellers",
        "tips",
      ].includes(requestedTab)
    ) {
      setActiveTab(requestedTab as ReportTabKey);
    }
  }, [location.state, location.search]);

  const { tipEnabled } = usePosPolicies(isAllowedRole);

  const queryParams = useMemo(
    () => ({
      period,
      from: customFrom,
      to: customTo,
      channel: selectedChannel || undefined,
    }),
    [period, customFrom, customTo, selectedChannel],
  );

  // Hooks para cada pestaña
  const {
    data: reportsData,
    isLoading: isLoadingOverview,
    isError: isErrorOverview,
    error: errorOverview,
    refetch: refetchOverview,
    isFetching: isFetchingOverview,
  } = useReportsOverview(queryParams, isAllowedRole);

  const {
    data: timeData,
    isLoading: isLoadingTime,
    refetch: refetchTime,
  } = useSalesByTime(queryParams, isAllowedRole && activeTab === "sales");

  const {
    data: categoryData,
    isLoading: isLoadingCategory,
    refetch: refetchCategory,
  } = useSalesByCategory(queryParams, isAllowedRole && activeTab === "sales");

  const {
    data: cashierData,
    isLoading: isLoadingCashier,
    refetch: refetchCashier,
  } = useSalesByCashier(queryParams, isAllowedRole && activeTab === "sales");

  const {
    data: profitSummaryData,
    isLoading: isLoadingProfit,
    isError: isErrorProfit,
    error: errorProfit,
    refetch: refetchProfit,
    isFetching: isFetchingProfit,
  } = useProfitSummary(
    {
      period,
      from: period === "custom" ? customFrom : undefined,
      to: period === "custom" ? customTo : undefined,
      staffId: profitStaffId || undefined,
    },
    isAllowedRole && (activeTab === "profit" || !reportsData),
  );

  const {
    data: controlData,
    isLoading: isLoadingControl,
    isError: isErrorControl,
    error: errorControl,
    refetch: refetchControl,
    isFetching: isFetchingControl,
  } = useControlReport(
    queryParams,
    isAllowedRole && (activeTab === "control" || !reportsData),
  );

  const {
    data: workshopData,
    isLoading: isLoadingWorkshop,
    isError: isErrorWorkshop,
    error: errorWorkshop,
    refetch: refetchWorkshop,
    isFetching: isFetchingWorkshop,
  } = useWorkshopReport(queryParams, isAllowedRole);

  // Modo Venta en dos pasos o al menos un usuario activo con rol VENDEDOR (371c)
  const hasTwoStepSale = Boolean(business?.twoStepSaleEnabled);
  const showSellersTab = hasTwoStepSale || hasActiveVendedor;

  const {
    data: sellerData,
    isLoading: isLoadingSeller,
    isError: isErrorSeller,
    error: errorSeller,
    refetch: refetchSeller,
    isFetching: isFetchingSeller,
  } = useSalesBySeller(
    queryParams,
    Boolean(
      isAllowedRole &&
      showSellersTab &&
      (activeTab === "sellers" || !reportsData),
    ),
  );

  // Consulta de resumen por canal para evaluar la regla de visibilidad
  const { data: channelReportData } = useSalesByChannel(
    queryParams,
    isAllowedRole,
  );

  // Sonda de historial de propinas (dentro del máximo de 366 días permitido por el API)
  const tipHistoryProbeParams = useMemo(() => {
    const to = getManaguaTodayYMD();
    const [y, m, d] = to.split("-").map(Number);
    const past = new Date(Date.UTC(y, m - 1, d - 364));
    const from = past.toISOString().split("T")[0];
    return { period: "custom" as PeriodType, from, to };
  }, []);

  const { data: tipHistoryProbe } = useTipsReport(
    tipHistoryProbeParams,
    isAllowedRole && !tipEnabled,
  );

  const hasTipHistory = Number(tipHistoryProbe?.totals?.count || 0) > 0;
  const showTipsTab = Boolean(tipEnabled || hasTipHistory);

  const tipsQueryParams = useMemo(
    () => ({
      period,
      from: customFrom,
      to: customTo,
      waiterId: selectedTipWaiterId || undefined,
      paymentMethod: selectedTipMethod || undefined,
    }),
    [period, customFrom, customTo, selectedTipWaiterId, selectedTipMethod],
  );

  const {
    data: tipsReportData,
    isLoading: isLoadingTips,
    isError: isErrorTips,
    error: errorTips,
    refetch: refetchTips,
    isFetching: isFetchingTips,
  } = useTipsReport(
    tipsQueryParams,
    isAllowedRole && showTipsTab && activeTab === "tips",
  );

  const { data: waitersList = [] } = useQuery({
    queryKey: ["pos", "waiters"],
    queryFn: () => getPosWaiters(),
    enabled: isAllowedRole && showTipsTab,
    staleTime: 5 * 60 * 1000,
  });

  const waiterUsers = useMemo(
    () =>
      [...waitersList].sort((a, b) => {
        const aActive = a.active !== false ? 0 : 1;
        const bActive = b.active !== false ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        return a.name.localeCompare(b.name, "es");
      }),
    [waitersList],
  );

  const salesByChannelMap = useMemo(() => {
    const map: Record<string, { count: number; total: number }> = {};
    if (channelReportData?.summary) {
      for (const item of channelReportData.summary) {
        map[item.channel] = { count: item.count, total: item.gross };
      }
    }
    return map;
  }, [channelReportData]);

  // Regla de visibilidad Ticket 232c: activo en config O con ventas en el período
  const channelsVisibility = useMemo(() => {
    return getVisibleChannels(channelConfig, salesByChannelMap);
  }, [channelConfig, salesByChannelMap]);

  // Determinar si el negocio es taller o usa lotes
  const isWorkshop = Boolean(
    workshopData?.isWorkshop || (business as any)?.salonProfile === "TALLER",
  );
  const tracksBatches = Boolean(
    (business as any)?.tracksBatches || (user as any)?.business?.tracksBatches,
  );

  // Si no es taller y estaba en la pestaña de taller, regresar a ventas
  React.useEffect(() => {
    if (!isWorkshop && activeTab === "workshop") {
      setActiveTab("sales");
    }
    if (!showSellersTab && activeTab === "sellers") {
      setActiveTab("sales");
    }
    if (
      !channelsVisibility.hasAnyNonMostradorChannel &&
      activeTab === "channels"
    ) {
      setActiveTab("sales");
    }
    if (!showTipsTab && activeTab === "tips") {
      setActiveTab("sales");
    }
    if (business && !tracksBatches && activeTab === "batches") {
      setActiveTab("sales");
    }
  }, [
    isWorkshop,
    showSellersTab,
    channelsVisibility.hasAnyNonMostradorChannel,
    showTipsTab,
    tracksBatches,
    business,
    activeTab,
  ]);

  // Si el canal seleccionado ya no es visible en el período actual, resetear a Todos
  React.useEffect(() => {
    if (
      selectedChannel === "DOMICILIO" &&
      !channelsVisibility.isDeliveryVisible
    ) {
      setSelectedChannel("");
    } else if (
      selectedChannel === "PEDIDOSYA" &&
      !channelsVisibility.isPedidosYaVisible
    ) {
      setSelectedChannel("");
    }
  }, [selectedChannel, channelsVisibility]);

  const handlePeriodChange = (p: PeriodType, f?: string, t?: string) => {
    setPeriod(p);
    setCustomFrom(f);
    setCustomTo(t);
  };

  const handleRefresh = () => {
    refetchOverview();
    refetchTime();
    refetchCategory();
    refetchCashier();
    refetchProfit();
    refetchControl();
    refetchWorkshop();
    refetchSeller();
    if (showTipsTab) refetchTips();
    queryClient.invalidateQueries({ queryKey: ["pos-reports", "products-sold"] });
  };

  const isRefreshing =
    isFetchingOverview ||
    isFetchingProfit ||
    isFetchingControl ||
    isFetchingWorkshop ||
    isFetchingSeller ||
    isFetchingTips;

  // Estados para impresión de reportes (Ticket 257d)
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPreparingReport, setIsPreparingReport] = useState(false);
  const [reportDocument, setReportDocument] = useState<ReportDocument | null>(null);

  const handlePrintInventoryValue = (payload: InventoryValuePrintPayload) => {
    try {
      const doc = buildInventoryValueReportDocument({
        report: payload.report,
        categoryLabel: payload.categoryLabel,
        search: payload.search,
        business,
        branchName: null,
        user,
      });
      setReportDocument(doc);
      setIsPreparingReport(false);
      setIsPrintModalOpen(true);
    } catch (err) {
      console.error("[ReportsPage] Error preparando PDF de Valor del inventario:", err);
      toast.error("No se pudo preparar la vista previa para imprimir.");
    }
  };

  const handleTriggerPrint = async () => {
    setIsPrintModalOpen(true);
    setIsPreparingReport(true);
    setReportDocument(null);

    const qs = buildReportQueryString(queryParams);

    try {
      if (activeTab === "sales") {
        const [repRes, tRes, catRes, cashRes] = await Promise.all([
          reportsData
            ? Promise.resolve({ data: reportsData })
            : apiClient.get<ReportsSummary>(`/pos/reports?${qs}`),
          timeData
            ? Promise.resolve({ data: timeData })
            : apiClient.get<SalesByTimeReport>(`/pos/reports/sales-by-time?${qs}`),
          categoryData
            ? Promise.resolve({ data: categoryData })
            : apiClient.get<SalesByCategoryReport>(`/pos/reports/sales-by-category?${qs}`),
          cashierData
            ? Promise.resolve({ data: cashierData })
            : apiClient.get<SalesByCashierReport>(`/pos/reports/sales-by-cashier?${qs}`),
        ]);

        const doc = buildSalesOperationsReportDocument({
          reportsData: repRes.data,
          timeData: tRes.data,
          categoryData: catRes.data,
          cashierData: cashRes.data,
          period,
          from: customFrom,
          to: customTo,
          channel: selectedChannel || undefined,
          business,
          branchName: null,
          user,
        });
        setReportDocument(doc);
      } else if (activeTab === "channels") {
        const [chRes, domRes, pyRes, settRes] = await Promise.all([
          channelReportData
            ? Promise.resolve({ data: channelReportData })
            : apiClient.get<any>(`/pos/reports/sales-by-channel?${qs}`),
          apiClient.get<any>(`/pos/reports/domicilio?${qs}`).catch(() => ({ data: null })),
          apiClient.get<any>(`/pos/reports/pedidosya?${qs}`).catch(() => ({ data: null })),
          apiClient
            .get<any>(`/pos/reports/pedidosya/settlements/pending?status=PENDIENTE`)
            .catch(() => ({ data: null })),
        ]);

        const doc = buildChannelsReportDocument({
          channelSummary: chRes.data,
          domicilioData: domRes.data,
          pedidosYaData: pyRes.data,
          settlementData: settRes.data,
          period,
          from: customFrom,
          to: customTo,
          business,
          branchName: null,
          user,
        });
        setReportDocument(doc);
      } else if (activeTab === "profit") {
        const profitQs = buildReportQueryString({
          period,
          from: period === "custom" ? customFrom : undefined,
          to: period === "custom" ? customTo : undefined,
          staffId: profitStaffId || undefined,
        });
        const selectedStaffName =
          staffOptions.find((st) => st.id === profitStaffId)?.name || null;
        const [sumRes, prodRes] = await Promise.all([
          profitSummaryData
            ? Promise.resolve({ data: profitSummaryData })
            : apiClient
                .get<ProfitSummaryReport>(`/pos/reports/profit/summary?${profitQs}`)
                .catch(() => ({ data: null })),
          apiClient
            .get<ProfitProductsResponse>(
              `/pos/reports/profit/products?${profitQs}&pageSize=5000`,
            )
            .catch(() => ({ data: null })),
        ]);

        const doc = buildProfitReportDocument({
          summary: sumRes.data,
          allProductsResponse: prodRes.data,
          period,
          from: customFrom,
          to: customTo,
          hasActiveDelivery: channelsVisibility.isDeliveryVisible,
          selectedStaffName,
          business,
          branchName: null,
          user,
        });
        setReportDocument(doc);
      } else if (activeTab === "tips") {
        const tipsQs = buildReportQueryString(tipsQueryParams);
        const tData =
          tipsReportData ||
          (await apiClient.get<PosTipsReportResponse>(`/pos/reports/tips?${tipsQs}`)).data;

        const selectedWaiterObj = waiterUsers.find((w) => w.id === selectedTipWaiterId);
        const doc = buildTipsReportDocument({
          tipsData: tData,
          period,
          from: customFrom,
          to: customTo,
          waiterName: selectedWaiterObj?.name || null,
          paymentMethod: selectedTipMethod || null,
          business,
          branchName: null,
          user,
        });
        setReportDocument(doc);
      }
    } catch (err: any) {
      console.error("[ReportsPage] Error al generar documento de impresión:", err);
      toast.error("Error al preparar la impresión del reporte.");
      setIsPrintModalOpen(false);
    } finally {
      setIsPreparingReport(false);
    }
  };

  // Validación de permiso de usuario
  if (!isAllowedRole) {
    return (
      <div className="bg-nx-surface rounded-2xl border border-nx-border p-8 max-w-lg mx-auto text-center space-y-3 mt-12 shadow-2xs">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
          <ShieldCheck size={26} weight="duotone" />
        </div>
        <h3 className="text-base font-bold text-nx-ink">
          Acceso restringido
        </h3>
        <p className="text-xs text-nx-ink-2 leading-relaxed">
          No tienes permisos para consultar los reportes del negocio. Esta
          sección es exclusiva para el Encargado o Administrador.
        </p>
      </div>
    );
  }

  // Captura de errores de API (ej: exceder 366 días)
  const currentError =
    (activeTab === "sales" && isErrorOverview ? errorOverview : null) ||
    (activeTab === "profit" && isErrorProfit ? errorProfit : null) ||
    (activeTab === "control" && isErrorControl ? errorControl : null) ||
    (activeTab === "workshop" && isErrorWorkshop ? errorWorkshop : null) ||
    (activeTab === "sellers" && isErrorSeller ? errorSeller : null) ||
    (activeTab === "tips" && isErrorTips ? errorTips : null);

  const getErrorMessage = (err: any) => {
    if (!err) return "Ocurrió un error al cargar el reporte.";
    return (
      err?.response?.data?.message ||
      err?.response?.data?.error ||
      err?.message ||
      "Error de comunicación con el servidor."
    );
  };

  return (
    <div className="space-y-4 pb-12 max-w-7xl mx-auto">
      {/* Header y Controladores Globales: Selector de Período y Refrescar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-nx-surface p-4 sm:p-5 rounded-2xl border border-nx-border shadow-2xs">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-nx-ink tracking-tight">
            Reportes y Analítica
          </h1>
          <p className="text-xs text-nx-ink-2 mt-0.5">
            {activeTab === "sales"
              ? "Rendimiento de ventas, cobros, horas pico, categorías y cajeros"
              : activeTab === "products_sold"
                ? "Detalle de productos vendidos, presentaciones, costos, ganancias y exportación a Excel"
                : activeTab === "channels"
                ? "Resumen por canal, pedidos a domicilio, ventas por PedidosYa y conciliación de liquidaciones"
                : activeTab === "profit"
                  ? "Margen operativo, costo de lo vendido y rentabilidad de ventas"
                  : activeTab === "inventory_value"
                    ? "Valor actual de tu inventario en bodega a costo, precio de venta y por categoría"
                    : activeTab === "control"
                      ? "Auditoría de anulaciones, devoluciones, descuentos y arqueos"
                      : activeTab === "batches"
                        ? "Alertas de vencimiento, trazabilidad financiera e inventario vencido"
                        : activeTab === "workshop"
                          ? "Rendimiento de órdenes de taller, servicios y mecánicos"
                          : activeTab === "tips"
                            ? "Propinas voluntarias por método de pago y mesero (aparte de las ventas)"
                            : "Rendimiento por vendedor, tickets enviados vs. cobrados y productos más vendidos"}
          </p>
        </div>

        {activeTab !== "batches" && activeTab !== "inventory_value" && (
        <div className="flex flex-wrap items-center gap-3">
          {/* Filtro de Canal (solo visible si el negocio tiene canales activos o con ventas en el período y está en Ventas o Vendedores) */}
          {channelsVisibility.hasAnyNonMostradorChannel &&
            (activeTab === "sales" || activeTab === "sellers") && (
              <div className="flex items-center gap-1 bg-nx-surface-2 p-1 rounded-xl border border-nx-border-strong">
                <span className="text-xs font-semibold text-nx-ink-2 pl-2 pr-1">
                  Canal:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedChannel("")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    selectedChannel === ""
                      ? "bg-nx-surface text-nx-ink shadow-2xs"
                      : "text-nx-ink-2 hover:text-nx-ink"
                  }`}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedChannel("MOSTRADOR")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    selectedChannel === "MOSTRADOR"
                      ? "bg-nx-surface text-nx-ink shadow-2xs"
                      : "text-nx-ink-2 hover:text-nx-ink"
                  }`}
                >
                  Mostrador
                </button>
                {channelsVisibility.isDeliveryVisible && (
                  <button
                    type="button"
                    onClick={() => setSelectedChannel("DOMICILIO")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      selectedChannel === "DOMICILIO"
                        ? "bg-nx-surface text-blue-600 dark:text-blue-300 shadow-2xs"
                        : "text-nx-ink-2 hover:text-blue-600"
                    }`}
                  >
                    Domicilio
                  </button>
                )}
                {channelsVisibility.isPedidosYaVisible && (
                  <button
                    type="button"
                    onClick={() => setSelectedChannel("PEDIDOSYA")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      selectedChannel === "PEDIDOSYA"
                        ? "bg-nx-surface text-red-600 dark:text-red-300 shadow-2xs"
                        : "text-nx-ink-2 hover:text-red-600"
                    }`}
                  >
                    PedidosYa
                  </button>
                )}
              </div>
            )}

          {/* Selector de Período Global */}
          <PeriodSelector
            period={period}
            from={customFrom}
            to={customTo}
            onChange={handlePeriodChange}
            onRefresh={handleRefresh}
            isRefreshing={isRefreshing}
          />

          {/* Botón Imprimir (sales, channels, profit, tips; Control, Vendedores y Taller NO) */}
          {(activeTab === "sales" ||
            activeTab === "channels" ||
            activeTab === "profit" ||
            activeTab === "tips") && (
            <button
              type="button"
              onClick={handleTriggerPrint}
              disabled={isPreparingReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold rounded-xl border border-nx-border-strong shadow-2xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              title="Imprimir reporte con el período y filtros activos"
            >
              <Printer size={15} weight="bold" />
              <span>{isPreparingReport ? "Preparando..." : "Imprimir"}</span>
            </button>
          )}
        </div>
        )}
      </div>

      {/* Pestañas de Navegación */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border shadow-2xs p-2">
        <div className="flex flex-wrap items-center gap-1 border-b border-nx-border pb-1.5">
          {/* Pestaña 1: Ventas y Operaciones */}
          <button
            type="button"
            onClick={() => setActiveTab("sales")}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "sales"
                ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
            }`}
          >
            <ChartBar
              size={16}
              weight={activeTab === "sales" ? "bold" : "regular"}
            />
            <span>Ventas y Operaciones</span>
          </button>

          {/* Pestaña: Productos vendidos (371c — solo ENCARGADO y SUPERADMIN) */}
          {isAllowedRole && (
            <button
              type="button"
              onClick={() => setActiveTab("products_sold")}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "products_sold"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                  : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
              }`}
            >
              <ShoppingBag
                size={16}
                weight={activeTab === "products_sold" ? "bold" : "regular"}
              />
              <span>Productos vendidos</span>
            </button>
          )}

          {/* Pestaña: Canales (solo si hay canales activos o con ventas en el período) */}
          {channelsVisibility.hasAnyNonMostradorChannel && (
            <button
              type="button"
              onClick={() => setActiveTab("channels")}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "channels"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                  : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
              }`}
            >
              <Motorcycle
                size={16}
                weight={activeTab === "channels" ? "bold" : "regular"}
              />
              <span>Canales</span>
            </button>
          )}

          {/* Pestaña 2: Ganancias (requiere viewCosts) */}
          {canViewCosts && (
            <button
              type="button"
              onClick={() => setActiveTab("profit")}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "profit"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                  : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
              }`}
            >
              <TrendUp
                size={16}
                weight={activeTab === "profit" ? "bold" : "regular"}
              />
              <span>Ganancias</span>
            </button>
          )}

          {/* Pestaña: Valor del inventario (333b — requiere viewCosts) */}
          {canViewCosts && (
            <button
              type="button"
              onClick={() => setActiveTab("inventory_value")}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "inventory_value"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                  : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
              }`}
            >
              <Package
                size={16}
                weight={activeTab === "inventory_value" ? "bold" : "regular"}
              />
              <span>Valor del inventario</span>
            </button>
          )}

          {/* Pestaña 3: Control */}
          <button
            type="button"
            onClick={() => setActiveTab("control")}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "control"
                ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
            }`}
          >
            <ShieldCheck
              size={16}
              weight={activeTab === "control" ? "bold" : "regular"}
            />
            <span>Control</span>
          </button>

          {/* Pestaña: Lotes y vencimientos (solo si tracksBatches está activo) */}
          {tracksBatches && (
            <button
              type="button"
              onClick={() => setActiveTab("batches")}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "batches"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                  : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
              }`}
            >
              <HourglassMedium
                size={16}
                weight={activeTab === "batches" ? "bold" : "regular"}
              />
              <span>Lotes y vencimientos</span>
            </button>
          )}

          {/* Pestaña 4: Taller (solo aparece si isWorkshop es true) */}
          {isWorkshop && (
            <button
              type="button"
              onClick={() => setActiveTab("workshop")}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "workshop"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                  : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
              }`}
            >
              <Wrench
                size={16}
                weight={activeTab === "workshop" ? "bold" : "regular"}
              />
              <span>Taller</span>
            </button>
          )}

          {/* Pestaña 5: Vendedores (venta en dos pasos o al menos un VENDEDOR activo) */}
          {showSellersTab && (
            <button
              type="button"
              onClick={() => setActiveTab("sellers")}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "sellers"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                  : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
              }`}
            >
              <Users
                size={16}
                weight={activeTab === "sellers" ? "bold" : "regular"}
              />
              <span>Vendedores</span>
            </button>
          )}

          {/* Pestaña 6: Propinas (visible si tipEnabled está activo o si hay historial de propinas) */}
          {showTipsTab && (
            <button
              type="button"
              onClick={() => setActiveTab("tips")}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "tips"
                  ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-2xs"
                  : "text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2"
              }`}
            >
              <HandCoins
                size={16}
                weight={activeTab === "tips" ? "bold" : "regular"}
              />
              <span>Propinas</span>
            </button>
          )}
        </div>
      </div>

      {/* Manejo de Error Global con botón de reintentar */}
      {currentError ? (
        <div className="bg-nx-surface rounded-2xl border border-red-200 dark:border-red-800/60 p-8 shadow-2xs text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300 flex items-center justify-center mx-auto">
            <WarningCircle size={26} weight="fill" />
          </div>
          <h3 className="text-base font-bold text-nx-ink">
            No se pudieron cargar los datos
          </h3>
          <p className="text-xs text-red-600 dark:text-red-300 max-w-md mx-auto">
            {getErrorMessage(currentError)}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-2 px-4 py-2 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold rounded-xl transition-colors shadow-2xs cursor-pointer"
            >
              <ArrowsClockwise size={14} weight="bold" />
              <span>Reintentar</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Pestaña 1: Ventas y Operaciones */}
          {activeTab === "sales" && (
            <SalesOperationsTab
              reportsData={reportsData}
              timeData={timeData}
              categoryData={categoryData}
              cashierData={cashierData}
              period={period}
              queryParams={queryParams}
              isLoading={
                isLoadingOverview ||
                isLoadingTime ||
                isLoadingCategory ||
                isLoadingCashier
              }
              onPrint={handleTriggerPrint}
              isPreparingPrint={isPreparingReport}
            />
          )}

          {/* Pestaña: Productos vendidos (371c) */}
          {activeTab === "products_sold" && isAllowedRole && (
            <ProductsSoldReportTab
              period={period}
              from={period === "custom" ? customFrom : undefined}
              to={period === "custom" ? customTo : undefined}
              sellerOptions={sellerOptions}
              isAllowedRole={isAllowedRole}
            />
          )}

          {/* Pestaña: Canales (221c) */}
          {activeTab === "channels" &&
            channelsVisibility.hasAnyNonMostradorChannel &&
            channelConfig && (
              <ChannelsReportTab
                queryParams={queryParams}
                period={period}
                channelConfig={channelConfig}
                onPrint={handleTriggerPrint}
                isPreparingPrint={isPreparingReport}
              />
            )}

          {/* Pestaña 2: Ganancias */}
          {activeTab === "profit" && (
            <ProfitReportTab
              summaryData={profitSummaryData}
              period={period}
              from={period === "custom" ? customFrom : undefined}
              to={period === "custom" ? customTo : undefined}
              isLoading={isLoadingProfit}
              isError={isErrorProfit}
              onRetry={refetchProfit}
              hasActiveDelivery={channelsVisibility.isDeliveryVisible}
              hasActivePedidosYa={channelsVisibility.isPedidosYaVisible}
              staffOptions={staffOptions}
              selectedStaffId={profitStaffId}
              onSelectStaffId={setProfitStaffId}
              onPrint={handleTriggerPrint}
              isPreparingPrint={isPreparingReport}
            />
          )}

          {/* Pestaña: Valor del inventario (333b) */}
          {activeTab === "inventory_value" && (
            <InventoryValueReportTab
              onPrint={handlePrintInventoryValue}
              isPreparingPrint={isPreparingReport}
            />
          )}

          {/* Pestaña 3: Control */}
          {activeTab === "control" && (
            <ControlReportTab
              controlData={controlData}
              period={period}
              isLoading={isLoadingControl}
            />
          )}

          {/* Pestaña: Lotes y vencimientos */}
          {activeTab === "batches" && tracksBatches && (
            <BatchesReportsTab
              currency={(business as any)?.currency || "NIO"}
              initialSubTab={batchesDeepLink.subTab}
              initialStatusFilter={batchesDeepLink.statusFilter}
              navTrigger={batchesDeepLink.ts}
            />
          )}

          {/* Pestaña 4: Taller */}
          {activeTab === "workshop" && isWorkshop && (
            <WorkshopReportTab
              workshopData={workshopData}
              period={period}
              isLoading={isLoadingWorkshop}
            />
          )}

          {/* Pestaña 5: Vendedores */}
          {activeTab === "sellers" && showSellersTab && (
            <SellerReportTab
              sellerData={sellerData}
              period={period}
              isLoading={isLoadingSeller}
            />
          )}

          {/* Pestaña 6: Propinas */}
          {activeTab === "tips" && showTipsTab && (
            <TipsReportTab
              tipsData={tipsReportData}
              isLoading={isLoadingTips}
              waiterId={selectedTipWaiterId}
              paymentMethod={selectedTipMethod}
              waiters={waiterUsers}
              onChangeWaiterId={setSelectedTipWaiterId}
              onChangePaymentMethod={setSelectedTipMethod}
              onPrint={handleTriggerPrint}
              isPreparingPrint={isPreparingReport}
            />
          )}
        </>
      )}

      {/* Modal de Impresión de Reporte */}
      <ReportPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        document={reportDocument}
        isPreparing={isPreparingReport}
      />
    </div>
  );
};
export default ReportsPage;
