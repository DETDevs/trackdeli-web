import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarBlank,
  CheckCircle,
  CircleNotch,
  FileText,
  Funnel,
  ListChecks,
  Package,
  Printer,
  Prohibit,
  SlidersHorizontal,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import toast from "react-hot-toast";
import {
  cancelPreventaOrder,
  getMyBusiness,
  getPreventaLoadingList,
  getPreventaOrderById,
  getPreventaOrders,
  getPreventaPickSheet,
  getPreventaRoutes,
  getPreventaSellers,
  markPreventaOrdersReady,
  preparePreventaOrders,
  reportPreventaOrderShortage,
  type PreventaOrder,
} from "api-client";
import { useAuthStore } from "../../store/auth.store";
import { useMyProducts } from "../../hooks/useMyProducts";
import { PreventaSubNav } from "../../components/preventa/PreventaSubNav";
import { ReportPrintModal } from "../../components/reports/ReportPrintModal";
import type { ReportDocument } from "../../types/report";
import {
  buildLoadingListReportDocument,
  buildPickSheetsReportDocument,
} from "../../utils/preventaWarehousePdf";
import {
  addDaysToYmd,
  extractPreventaApiError,
  formatCordobas,
  formatHumanDateYmd,
  formatNotDeliveredReason,
  formatPaymentCondition,
  formatPreorderStatus,
  formatVisitTime,
  getManaguaTodayYmd,
  getPreorderStatusTone,
} from "../../utils/preventaFormatters";

const STATUS_FILTER_OPTIONS = [
  { value: "", label: "Todos los estados" },
  { value: "RAISED", label: "Levantado" },
  { value: "PREPARING", label: "En preparación" },
  { value: "READY", label: "Listo" },
  { value: "DELIVERED", label: "Entregado" },
  { value: "PARTIALLY_DELIVERED", label: "Entregado parcial" },
  { value: "NOT_DELIVERED", label: "No entregado" },
  { value: "CANCELLED", label: "Cancelado" },
];

function fmtQty(n: number | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return "0";
  return Number.isInteger(num)
    ? String(num)
    : String(Math.round(num * 1000) / 1000);
}

function formatManaguaNow(): string {
  return new Intl.DateTimeFormat("es-NI", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Managua",
  }).format(new Date());
}

interface ShortageDraftLine {
  itemId: string;
  productName: string;
  unitName: string;
  orderedQty: number;
  currentPreparedQty: number;
  preparedQtyStr: string;
  unitPrice: number;
  reason: string;
}

export const PreventaBodegaPage: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { isPreventaReadOnly } = useMyProducts(user?.role !== "SUPERADMIN");

  const todayYmd = getManaguaTodayYmd();
  const [deliveryDate, setDeliveryDate] = useState<string>(todayYmd);
  const [routeId, setRouteId] = useState<string>("");
  const [sellerId, setSellerId] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [overdueOnly, setOverdueOnly] = useState<boolean>(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);

  // Modo ajustar faltantes dentro del detalle
  const [isAdjustingShortage, setIsAdjustingShortage] = useState(false);
  const [shortageLines, setShortageLines] = useState<ShortageDraftLine[]>([]);

  // Cancelar pedido dentro del detalle
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  // Modal de impresión (reutiliza ReportPrintModal sin modificarlo)
  const [printDoc, setPrintDoc] = useState<ReportDocument | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);

  const { data: business } = useQuery({
    queryKey: ["business", "me"],
    queryFn: getMyBusiness,
    staleTime: 60000,
    retry: false,
  });

  const { data: routesData } = useQuery({
    queryKey: ["preventa", "routes"],
    queryFn: () => getPreventaRoutes(),
    staleTime: 30000,
  });

  const { data: sellersData } = useQuery({
    queryKey: ["preventa", "sellers"],
    queryFn: () => getPreventaSellers(),
    staleTime: 30000,
  });

  // Pedidos del filtro principal
  const {
    data: ordersData,
    isLoading: isLoadingOrders,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: [
      "preventa",
      "bodega",
      "orders",
      overdueOnly ? "overdue" : deliveryDate,
      sellerId,
      statusFilter,
    ],
    queryFn: () =>
      getPreventaOrders({
        deliveryDate: overdueOnly ? undefined : deliveryDate || undefined,
        overdue: overdueOnly ? true : undefined,
        sellerId: sellerId || undefined,
        status: statusFilter || undefined,
        limit: 100,
      }),
    staleTime: 10000,
  });

  // Conteo independiente de pedidos atrasados que retienen existencias
  const { data: overdueData, refetch: refetchOverdue } = useQuery({
    queryKey: ["preventa", "bodega", "overdue-count"],
    queryFn: () => getPreventaOrders({ overdue: true, limit: 100 }),
    staleTime: 15000,
  });

  // Detalle del pedido seleccionado
  const {
    data: detailOrder,
    isLoading: isLoadingDetail,
    refetch: refetchDetail,
  } = useQuery<PreventaOrder>({
    queryKey: ["preventa", "order", detailOrderId],
    queryFn: () => getPreventaOrderById(detailOrderId!),
    enabled: Boolean(detailOrderId),
    staleTime: 0,
  });

  const routes = routesData?.routes || [];
  const sellers = sellersData?.sellers || [];

  // Filtrar por ruta en cliente (GET /pos/preventa/orders no acepta routeId directo)
  const filteredOrders = useMemo(() => {
    const raw = ordersData?.items || [];
    if (!routeId) return raw;
    return raw.filter((o) => o.routeId === routeId);
  }, [ordersData?.items, routeId]);

  // Limpiar selección cuando cambian los filtros
  useEffect(() => {
    setSelectedIds((prev) =>
      prev.filter((id) => filteredOrders.some((o) => o.id === id)),
    );
  }, [filteredOrders]);

  // Resetear sub-estados al cambiar de pedido en detalle
  useEffect(() => {
    setIsAdjustingShortage(false);
    setShortageLines([]);
    setIsCancelOpen(false);
    setCancelReason("");
  }, [detailOrderId]);

  const summary = useMemo(() => {
    const customerIds = new Set<string>();
    let total = 0;
    for (const o of filteredOrders) {
      customerIds.add(o.customerId);
      total += Number(o.total || 0);
    }
    return {
      ordersCount: filteredOrders.length,
      customersCount: customerIds.size,
      total: Math.round(total * 100) / 100,
    };
  }, [filteredOrders]);

  const overdueCount = overdueData?.total || 0;

  const selectedOrders = useMemo(
    () => filteredOrders.filter((o) => selectedIds.includes(o.id)),
    [filteredOrders, selectedIds],
  );
  const selectedRaisedIds = useMemo(
    () => selectedOrders.filter((o) => o.status === "RAISED").map((o) => o.id),
    [selectedOrders],
  );
  const selectedPreparingIds = useMemo(
    () =>
      selectedOrders.filter((o) => o.status === "PREPARING").map((o) => o.id),
    [selectedOrders],
  );

  const allSelected =
    filteredOrders.length > 0 && selectedIds.length === filteredOrders.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredOrders.map((o) => o.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const invalidateAllBodega = () => {
    queryClient.invalidateQueries({ queryKey: ["preventa", "bodega"] });
    queryClient.invalidateQueries({ queryKey: ["preventa", "orders"] });
    queryClient.invalidateQueries({ queryKey: ["preventa", "entregas"] });
    refetchOrders();
    refetchOverdue();
    if (detailOrderId) refetchDetail();
  };

  const prepareMutation = useMutation({
    mutationFn: (orderIds: string[]) => preparePreventaOrders(orderIds),
    onSuccess: (res) => {
      if (res.updatedCount > 0) {
        toast.success(
          res.updatedCount === 1
            ? "1 pedido pasó a preparación."
            : `${res.updatedCount} pedidos pasaron a preparación.`,
        );
      } else {
        toast(
          "Ninguno de los pedidos seleccionados estaba en estado Levantado.",
        );
      }
      setSelectedIds([]);
      invalidateAllBodega();
    },
    onError: (err: any) => {
      toast.error(
        extractPreventaApiError(
          err,
          "No se pudieron pasar los pedidos a preparación.",
        ),
      );
    },
  });

  const readyMutation = useMutation({
    mutationFn: (orderIds: string[]) => markPreventaOrdersReady(orderIds),
    onSuccess: (res) => {
      if (res.updatedCount > 0) {
        toast.success(
          res.updatedCount === 1
            ? "1 pedido quedó listo para entregar."
            : `${res.updatedCount} pedidos quedaron listos para entregar.`,
        );
      } else {
        toast("Ninguno de los pedidos seleccionados estaba en preparación.");
      }
      setSelectedIds([]);
      invalidateAllBodega();
    },
    onError: (err: any) => {
      toast.error(
        extractPreventaApiError(
          err,
          "No se pudieron marcar los pedidos como listos.",
        ),
      );
    },
  });

  const shortageMutation = useMutation({
    mutationFn: ({
      orderId,
      items,
    }: {
      orderId: string;
      items: Array<{ itemId: string; preparedQty: number; reason?: string }>;
    }) => reportPreventaOrderShortage(orderId, { items }),
    onSuccess: (updated) => {
      toast.success(`Faltantes guardados en ${updated.orderNumber}.`);
      setIsAdjustingShortage(false);
      setShortageLines([]);
      invalidateAllBodega();
    },
    onError: (err: any) => {
      toast.error(
        extractPreventaApiError(
          err,
          "No se pudo guardar el ajuste de faltantes.",
        ),
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ orderId, reason }: { orderId: string; reason?: string }) =>
      cancelPreventaOrder(orderId, reason),
    onSuccess: (cancelled) => {
      toast.success(`Pedido ${cancelled.orderNumber} cancelado.`);
      setIsCancelOpen(false);
      setCancelReason("");
      invalidateAllBodega();
    },
    onError: (err: any) => {
      toast.error(
        extractPreventaApiError(err, "No se pudo cancelar el pedido."),
      );
    },
  });

  const openAdjustShortage = () => {
    if (!detailOrder) return;
    setShortageLines(
      detailOrder.items.map((it) => ({
        itemId: it.id,
        productName: it.productName,
        unitName: it.unitName,
        orderedQty: it.orderedQty,
        currentPreparedQty: it.preparedQty,
        preparedQtyStr: fmtQty(it.preparedQty),
        unitPrice: it.unitPrice,
        reason: it.shortageReason || "Sin stock",
      })),
    );
    setIsAdjustingShortage(true);
    setIsCancelOpen(false);
  };

  const shortagePreview = useMemo(() => {
    let newTotal = 0;
    let changedCount = 0;
    let hasInvalid = false;

    for (const line of shortageLines) {
      const parsed = Number(line.preparedQtyStr);
      if (
        line.preparedQtyStr.trim() === "" ||
        !Number.isFinite(parsed) ||
        parsed < 0 ||
        parsed > line.currentPreparedQty
      ) {
        hasInvalid = true;
      } else {
        newTotal += Math.round(parsed * line.unitPrice * 100) / 100;
        if (Math.abs(parsed - line.currentPreparedQty) > 0.0001) {
          changedCount += 1;
        }
      }
    }

    return {
      newTotal: Math.round(newTotal * 100) / 100,
      changedCount,
      hasInvalid,
    };
  }, [shortageLines]);

  const handleSaveShortage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailOrder) return;
    if (shortagePreview.hasInvalid) {
      toast.error(
        "Revisá las cantidades: cada línea debe estar entre 0 y lo preparado actual.",
      );
      return;
    }

    const changedItems = shortageLines
      .filter((line) => {
        const parsed = Number(line.preparedQtyStr);
        return Math.abs(parsed - line.currentPreparedQty) > 0.0001;
      })
      .map((line) => ({
        itemId: line.itemId,
        preparedQty: Math.round(Number(line.preparedQtyStr) * 1000) / 1000,
        reason: line.reason.trim() || "Sin stock",
      }));

    if (changedItems.length === 0) {
      toast("No modificaste ninguna cantidad.");
      return;
    }

    shortageMutation.mutate({ orderId: detailOrder.id, items: changedItems });
  };

  const handleConfirmCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailOrder) return;
    if (!cancelReason.trim()) {
      toast.error("Escribí el motivo de la cancelación.");
      return;
    }
    cancelMutation.mutate({
      orderId: detailOrder.id,
      reason: cancelReason.trim(),
    });
  };

  const activeRouteName = useMemo(() => {
    if (!routeId) return "Todas las rutas";
    return routes.find((r) => r.id === routeId)?.name || "Ruta seleccionada";
  }, [routeId, routes]);

  const handlePrintLoadingList = async () => {
    setIsPrintModalOpen(true);
    setIsPreparingPrint(true);
    setPrintDoc(null);

    try {
      const targetDate = overdueOnly
        ? filteredOrders[0]?.deliveryDate || todayYmd
        : deliveryDate;
      const statusesParam =
        statusFilter && ["RAISED", "PREPARING", "READY"].includes(statusFilter)
          ? statusFilter
          : "RAISED,PREPARING,READY";
      const loadingList = await getPreventaLoadingList({
        deliveryDate: targetDate,
        routeId: routeId || undefined,
        statuses: statusesParam,
      });

      const doc = buildLoadingListReportDocument({
        businessName:
          business?.name || (user as any)?.business?.name || "Tu negocio",
        businessAddress: (business as any)?.address || null,
        businessPhone: (business as any)?.phone || null,
        businessTaxId:
          (business as any)?.ruc || (business as any)?.taxId || null,
        deliveryDate: loadingList.filters.deliveryDate || targetDate,
        routeName: activeRouteName,
        loadingList,
        printedBy: user?.name || "Encargado",
        printedAt: formatManaguaNow(),
      });
      setPrintDoc(doc);
    } catch (err: any) {
      toast.error(
        extractPreventaApiError(err, "No se pudo cargar la lista de carga."),
      );
      setIsPrintModalOpen(false);
    } finally {
      setIsPreparingPrint(false);
    }
  };

  const handlePrintPickSheets = async () => {
    const targetOrders =
      selectedOrders.length > 0
        ? selectedOrders.filter((o) => o.status !== "CANCELLED")
        : filteredOrders.filter((o) => o.status !== "CANCELLED");

    if (targetOrders.length === 0) {
      toast.error("No hay pedidos activos en el filtro para imprimir hojas.");
      return;
    }

    setIsPrintModalOpen(true);
    setIsPreparingPrint(true);
    setPrintDoc(null);

    try {
      const sheets = await Promise.all(
        targetOrders.map((o) => getPreventaPickSheet(o.id)),
      );
      const doc = buildPickSheetsReportDocument({
        businessName:
          business?.name || (user as any)?.business?.name || "Tu negocio",
        businessAddress: (business as any)?.address || null,
        businessPhone: (business as any)?.phone || null,
        businessTaxId:
          (business as any)?.ruc || (business as any)?.taxId || null,
        deliveryDate: overdueOnly
          ? targetOrders[0]?.deliveryDate || todayYmd
          : deliveryDate,
        routeName: activeRouteName,
        sheets,
        printedBy: user?.name || "Encargado",
        printedAt: formatManaguaNow(),
      });
      setPrintDoc(doc);
    } catch (err: any) {
      toast.error(
        extractPreventaApiError(
          err,
          "No se pudieron preparar las hojas de pedido.",
        ),
      );
      setIsPrintModalOpen(false);
    } finally {
      setIsPreparingPrint(false);
    }
  };

  const canCancelOrder =
    detailOrder &&
    !isPreventaReadOnly &&
    ["RAISED", "PREPARING", "READY"].includes(detailOrder.status);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <PreventaSubNav
        subtitle="Prepará pedidos, ajustá faltantes e imprimí listas de carga y hojas de pedido."
        isReadOnly={isPreventaReadOnly}
      />

      {/* Aviso de pedidos atrasados */}
      {overdueCount > 0 && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <WarningCircle
              size={18}
              weight="fill"
              className="text-amber-600 dark:text-amber-300 shrink-0"
            />
            <span className="font-semibold">
              {overdueCount === 1
                ? "1 pedido atrasado retiene existencias."
                : `${overdueCount} pedidos atrasados retienen existencias.`}
            </span>
          </div>
          {overdueOnly ? (
            <button
              type="button"
              onClick={() => setOverdueOnly(false)}
              className="px-3.5 py-2 rounded-lg bg-nx-surface border border-amber-300 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-950 dark:text-amber-200 font-semibold text-xs cursor-pointer"
            >
              Volver a fecha seleccionada
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setOverdueOnly(true);
                setStatusFilter("");
              }}
              className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs cursor-pointer"
            >
              Ver
            </button>
          )}
        </div>
      )}

      {/* Barra superior de filtros y botones de impresión */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            {/* Fecha de entrega */}
            <div className="space-y-1">
              <label
                htmlFor="bodega-delivery-date"
                className="block text-xs font-semibold text-nx-ink-2"
              >
                Fecha de entrega
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative">
                  <CalendarBlank
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3 pointer-events-none"
                  />
                  <input
                    id="bodega-delivery-date"
                    type="date"
                    value={deliveryDate}
                    disabled={overdueOnly}
                    onChange={(e) => {
                      setOverdueOnly(false);
                      setDeliveryDate(e.target.value);
                    }}
                    className="pl-9 pr-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink disabled:bg-nx-surface-2 disabled:text-nx-ink-3"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOverdueOnly(false);
                    setDeliveryDate(todayYmd);
                  }}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    !overdueOnly && deliveryDate === todayYmd
                      ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink"
                      : "bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2"
                  }`}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOverdueOnly(false);
                    setDeliveryDate(addDaysToYmd(todayYmd, 1));
                  }}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    !overdueOnly && deliveryDate === addDaysToYmd(todayYmd, 1)
                      ? "bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink"
                      : "bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2"
                  }`}
                >
                  Mañana
                </button>
              </div>
            </div>

            {/* Ruta */}
            <div className="space-y-1">
              <label
                htmlFor="bodega-route-filter"
                className="block text-xs font-semibold text-nx-ink-2"
              >
                Ruta
              </label>
              <select
                id="bodega-route-filter"
                value={routeId}
                onChange={(e) => setRouteId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink min-w-[160px]"
              >
                <option value="">Todas las rutas</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Vendedor */}
            <div className="space-y-1">
              <label
                htmlFor="bodega-seller-filter"
                className="block text-xs font-semibold text-nx-ink-2"
              >
                Vendedor
              </label>
              <select
                id="bodega-seller-filter"
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink min-w-[160px]"
              >
                <option value="">Todos los vendedores</option>
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Estado */}
            <div className="space-y-1">
              <label
                htmlFor="bodega-status-filter"
                className="block text-xs font-semibold text-nx-ink-2"
              >
                Estado
              </label>
              <select
                id="bodega-status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink min-w-[165px]"
              >
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Botones de impresión */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintLoadingList}
              className="px-3.5 py-2.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ListChecks size={16} weight="bold" />
              <span>Imprimir lista de carga</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPickSheets}
              className="px-3.5 py-2.5 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={16} weight="bold" />
              <span>
                {selectedOrders.length > 0
                  ? `Imprimir hojas (${selectedOrders.length})`
                  : "Imprimir hojas de pedido"}
              </span>
            </button>
          </div>
        </div>

        {/* Tarjetas de resumen */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-nx-border">
          <div className="rounded-xl bg-nx-surface-2 border border-nx-border p-3.5">
            <p className="text-xs font-medium text-nx-ink-2">Pedidos</p>
            <p className="text-xl font-bold text-nx-ink mt-1">
              {summary.ordersCount}
            </p>
            <p className="text-xs text-nx-ink-2 mt-0.5">
              {overdueOnly
                ? "Pedidos atrasados"
                : formatHumanDateYmd(deliveryDate)}
            </p>
          </div>
          <div className="rounded-xl bg-nx-surface-2 border border-nx-border p-3.5">
            <p className="text-xs font-medium text-nx-ink-2">Clientes</p>
            <p className="text-xl font-bold text-nx-ink mt-1">
              {summary.customersCount}
            </p>
            <p className="text-xs text-nx-ink-2 mt-0.5">{activeRouteName}</p>
          </div>
          <div className="rounded-xl bg-nx-surface-2 border border-nx-border p-3.5">
            <p className="text-xs font-medium text-nx-ink-2">
              Total en córdobas
            </p>
            <p className="text-xl font-bold text-nx-ink mt-1 font-mono">
              {formatCordobas(summary.total)}
            </p>
            <p className="text-xs text-nx-ink-2 mt-0.5">Según lo preparado</p>
          </div>
        </div>
      </div>

      {/* Barra de acciones en lote */}
      {selectedIds.length > 0 && !isPreventaReadOnly && (
        <div className="bg-nx-btn-primary-bg text-nx-btn-primary-ink rounded-2xl px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold">
              {selectedIds.length === 1
                ? "1 pedido seleccionado"
                : `${selectedIds.length} pedidos seleccionados`}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={
                  selectedRaisedIds.length === 0 || prepareMutation.isPending
                }
                onClick={() => prepareMutation.mutate(selectedRaisedIds)}
                className="px-3.5 py-2 rounded-xl bg-nx-surface text-nx-ink hover:bg-nx-surface-2 disabled:opacity-45 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {prepareMutation.isPending ? (
                  <CircleNotch size={14} className="animate-spin" />
                ) : (
                  <Package size={15} weight="bold" />
                )}
                <span>Pasar a preparación ({selectedRaisedIds.length})</span>
              </button>
              <button
                type="button"
                disabled={
                  selectedPreparingIds.length === 0 || readyMutation.isPending
                }
                onClick={() => readyMutation.mutate(selectedPreparingIds)}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {readyMutation.isPending ? (
                  <CircleNotch size={14} className="animate-spin" />
                ) : (
                  <CheckCircle size={15} weight="bold" />
                )}
                <span>Marcar listos ({selectedPreparingIds.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-3 py-2 rounded-xl bg-nx-surface/10 hover:bg-nx-surface/20 text-white text-xs font-medium cursor-pointer"
              >
                Limpiar
              </button>
            </div>
          </div>
          <p className="text-xs text-nx-ink-3">
            Marcá listo el pedido cuando ya esté cargado en el camión.
          </p>
        </div>
      )}

      {/* Tabla de pedidos */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border-strong overflow-hidden">
        {isLoadingOrders ? (
          <div className="p-12 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
            <CircleNotch size={18} className="animate-spin" />
            <span>Cargando pedidos de bodega…</span>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Funnel size={28} className="text-nx-ink-3 mx-auto" />
            <p className="text-sm font-semibold text-nx-ink">
              No hay pedidos para este filtro
            </p>
            <p className="text-xs text-nx-ink-2">
              Probá cambiar la fecha de entrega, la ruta, el vendedor o el
              estado.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-nx-border-strong bg-nx-surface-2/80 text-xs font-semibold text-nx-ink-2">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      aria-label="Seleccionar todos los pedidos"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-3">Pedido</th>
                  <th className="py-3 px-3">Cliente</th>
                  <th className="py-3 px-3">Ruta</th>
                  <th className="py-3 px-3">Vendedor</th>
                  <th className="py-3 px-3 text-right">Líneas</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3">Condición</th>
                  <th className="py-3 px-4">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nx-border text-xs">
                {filteredOrders.map((order) => {
                  const isChecked = selectedIds.includes(order.id);
                  const hasShortage = order.items.some(
                    (it) => it.preparedQty < it.orderedQty,
                  );
                  return (
                    <tr
                      key={order.id}
                      onClick={() => setDetailOrderId(order.id)}
                      className={`hover:bg-nx-surface-2/90 transition-colors cursor-pointer ${
                        isChecked ? "bg-nx-surface-2" : ""
                      }`}
                    >
                      <td
                        className="py-3 px-4"
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${order.orderNumber}`}
                          checked={isChecked}
                          onChange={() => toggleSelectOne(order.id)}
                          className="w-4 h-4 rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-nx-ink font-mono">
                          {order.orderNumber}
                        </div>
                        <div className="text-xs text-nx-ink-2">
                          {order.deliveryDate}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-nx-ink">
                          {order.customer?.name || "Cliente"}
                        </div>
                        {hasShortage && (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                            Con ajuste de faltantes
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-nx-ink-2">
                        {order.routeName || "Sin ruta"}
                      </td>
                      <td className="py-3 px-3 text-nx-ink-2">
                        {order.sellerName}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-nx-ink-2">
                        {order.items.length}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-nx-ink">
                        {formatCordobas(order.total)}
                      </td>
                      <td className="py-3 px-3 text-nx-ink-2">
                        {formatPaymentCondition(order.paymentCondition)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${getPreorderStatusTone(
                            order.status,
                          )}`}
                        >
                          {formatPreorderStatus(order.status)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de detalle del pedido + Ajustar faltantes + Cancelar */}
      {detailOrderId && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Detalle de pedido en bodega"
        >
          <div className="bg-nx-surface w-full max-w-3xl max-h-[92vh] rounded-2xl border border-nx-border-strong shadow-2xl flex flex-col overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-nx-border flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-bold text-nx-ink font-mono">
                    {detailOrder?.orderNumber || "Pedido"}
                  </h2>
                  {detailOrder && (
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getPreorderStatusTone(
                        detailOrder.status,
                      )}`}
                    >
                      {formatPreorderStatus(detailOrder.status)}
                    </span>
                  )}
                </div>
                {detailOrder && (
                  <p className="text-xs text-nx-ink-2 mt-1">
                    {detailOrder.customer?.name || "Cliente"} · Ruta:{" "}
                    {detailOrder.routeName || "Sin ruta"} · Vendedor:{" "}
                    {detailOrder.sellerName}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailOrderId(null)}
                aria-label="Cerrar detalle"
                className="p-2 rounded-xl text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 cursor-pointer"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {isLoadingDetail || !detailOrder ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
                  <CircleNotch size={18} className="animate-spin" />
                  <span>Cargando detalle del pedido…</span>
                </div>
              ) : isAdjustingShortage ? (
                /* Formulario de ajuste de faltantes */
                <form onSubmit={handleSaveShortage} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                    <SlidersHorizontal
                      size={18}
                      className="text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
                    />
                    <div>
                      <p className="font-semibold">Ajustar faltantes</p>
                      <p className="mt-0.5">
                        Indicá cuánto sale realmente de bodega por cada
                        producto. Las unidades que no salgan se liberan del
                        inventario al guardar.
                      </p>
                    </div>
                  </div>

                  <div className="border border-nx-border-strong rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                          <th className="py-2.5 px-3">Producto</th>
                          <th className="py-2.5 px-3 text-right">Pedido</th>
                          <th className="py-2.5 px-3 text-right w-28">Sale</th>
                          <th className="py-2.5 px-3 w-48">Motivo</th>
                          <th className="py-2.5 px-3 text-right">
                            Nuevo subtotal
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nx-border">
                        {shortageLines.map((line, idx) => {
                          const qty = Number(line.preparedQtyStr);
                          const valid =
                            line.preparedQtyStr.trim() !== "" &&
                            Number.isFinite(qty) &&
                            qty >= 0 &&
                            qty <= line.currentPreparedQty;
                          const sub = valid
                            ? Math.round(qty * line.unitPrice * 100) / 100
                            : 0;
                          return (
                            <tr key={line.itemId}>
                              <td className="py-2.5 px-3">
                                <p className="font-semibold text-nx-ink">
                                  {line.productName}
                                </p>
                                <p className="text-xs text-nx-ink-2">
                                  {line.unitName} ·{" "}
                                  {formatCordobas(line.unitPrice)}
                                </p>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-nx-ink-2">
                                {fmtQty(line.orderedQty)}
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="number"
                                  step="any"
                                  min={0}
                                  max={line.currentPreparedQty}
                                  aria-label={`Cantidad que sale de ${line.productName}`}
                                  value={line.preparedQtyStr}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setShortageLines((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, preparedQtyStr: val }
                                          : item,
                                      ),
                                    );
                                  }}
                                  className={`w-full px-2.5 py-1.5 rounded-lg border text-right font-mono text-xs font-semibold focus:outline-none ${
                                    valid
                                      ? "border-nx-border-strong focus:border-nx-ink"
                                      : "border-red-400 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200"
                                  }`}
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="text"
                                  maxLength={200}
                                  aria-label={`Motivo para ${line.productName}`}
                                  value={line.reason}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setShortageLines((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, reason: val }
                                          : item,
                                      ),
                                    );
                                  }}
                                  placeholder="Sin stock"
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-nx-border-strong text-xs focus:outline-none focus:border-nx-ink"
                                />
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-nx-ink">
                                {formatCordobas(sub)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Vista previa del nuevo total */}
                  <div className="rounded-xl bg-nx-surface-2 border border-nx-border-strong p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="text-nx-ink-2">
                        Total actual:{" "}
                        <span className="font-mono font-semibold text-nx-ink">
                          {formatCordobas(detailOrder.total)}
                        </span>
                      </p>
                      <p className="text-nx-ink font-semibold text-sm">
                        Nuevo total:{" "}
                        <span className="font-mono font-bold">
                          {formatCordobas(shortagePreview.newTotal)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsAdjustingShortage(false)}
                        className="px-4 py-2.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={
                          shortagePreview.hasInvalid ||
                          shortagePreview.changedCount === 0 ||
                          shortageMutation.isPending
                        }
                        className="px-4 py-2.5 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-45 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {shortageMutation.isPending && (
                          <CircleNotch size={14} className="animate-spin" />
                        )}
                        <span>Guardar ajuste</span>
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                /* Vista de detalle normal */
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded-xl bg-nx-surface-2 border border-nx-border p-3">
                      <p className="text-nx-ink-2">Fecha de entrega</p>
                      <p className="font-semibold text-nx-ink mt-0.5">
                        {formatHumanDateYmd(detailOrder.deliveryDate)} (
                        {detailOrder.deliveryDate})
                      </p>
                    </div>
                    <div className="rounded-xl bg-nx-surface-2 border border-nx-border p-3">
                      <p className="text-nx-ink-2">Condición de pago</p>
                      <p className="font-semibold text-nx-ink mt-0.5">
                        {formatPaymentCondition(detailOrder.paymentCondition)}
                        {detailOrder.paymentCondition === "CREDITO" &&
                        detailOrder.creditTermDays
                          ? ` (${detailOrder.creditTermDays} días)`
                          : ""}
                      </p>
                    </div>
                    <div className="rounded-xl bg-nx-surface-2 border border-nx-border p-3">
                      <p className="text-nx-ink-2">Total del pedido</p>
                      <p className="font-bold text-sm text-nx-ink font-mono mt-0.5">
                        {formatCordobas(detailOrder.total)}
                      </p>
                      {detailOrder.deliveredTotal !== null && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium mt-0.5">
                          Entregado:{" "}
                          {formatCordobas(detailOrder.deliveredTotal)}
                        </p>
                      )}
                    </div>
                  </div>

                  {detailOrder.notes && (
                    <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-xs text-nx-ink-2">
                      <span className="font-semibold">Notas: </span>
                      {detailOrder.notes}
                    </div>
                  )}

                  {detailOrder.cancelReason && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200">
                      <span className="font-semibold">
                        Motivo de cancelación:{" "}
                      </span>
                      {detailOrder.cancelReason}
                    </div>
                  )}

                  {detailOrder.notDeliveredReason && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200">
                      <span className="font-semibold">No entregado: </span>
                      {formatNotDeliveredReason(detailOrder.notDeliveredReason)}
                    </div>
                  )}

                  {/* Líneas del pedido */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-nx-ink-2">
                      Líneas del pedido ({detailOrder.items.length})
                    </h3>
                    <div className="border border-nx-border-strong rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                            <th className="py-2.5 px-3">Producto</th>
                            <th className="py-2.5 px-3 text-right">Pedido</th>
                            <th className="py-2.5 px-3 text-right">Sale</th>
                            {detailOrder.deliveredTotal !== null && (
                              <th className="py-2.5 px-3 text-right">
                                Entregado
                              </th>
                            )}
                            <th className="py-2.5 px-3 text-right">Precio</th>
                            <th className="py-2.5 px-3 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-nx-border">
                          {detailOrder.items.map((it) => {
                            const hasShortage = it.preparedQty < it.orderedQty;
                            return (
                              <tr key={it.id}>
                                <td className="py-2.5 px-3">
                                  <p className="font-semibold text-nx-ink">
                                    {it.productName}
                                  </p>
                                  <p className="text-xs text-nx-ink-2">
                                    {it.unitName}
                                  </p>
                                  {hasShortage && (
                                    <p className="text-xs font-medium text-amber-700 dark:text-amber-300 mt-0.5">
                                      Ajuste: pedido {fmtQty(it.orderedQty)},
                                      salen {fmtQty(it.preparedQty)}
                                      {it.shortageReason
                                        ? ` · ${it.shortageReason}`
                                        : ""}
                                    </p>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono text-nx-ink-2">
                                  {fmtQty(it.orderedQty)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-semibold text-nx-ink">
                                  {fmtQty(it.preparedQty)}
                                </td>
                                {detailOrder.deliveredTotal !== null && (
                                  <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-300 font-semibold">
                                    {it.deliveredQty !== null
                                      ? fmtQty(it.deliveredQty)
                                      : "—"}
                                  </td>
                                )}
                                <td className="py-2.5 px-3 text-right font-mono text-nx-ink-2">
                                  {formatCordobas(it.unitPrice)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-nx-ink">
                                  {formatCordobas(it.lineTotal)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Historial de eventos */}
                  {detailOrder.events && detailOrder.events.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-nx-ink-2">
                        Historial de eventos
                      </h3>
                      <div className="rounded-xl bg-nx-surface-2 border border-nx-border divide-y divide-nx-border">
                        {detailOrder.events.map((ev) => (
                          <div
                            key={ev.id}
                            className="p-3 text-xs flex items-start justify-between gap-3"
                          >
                            <div>
                              <span className="font-semibold text-nx-ink">
                                {formatPreorderStatus(ev.toStatus)}
                              </span>
                              <p className="text-nx-ink-2 mt-0.5">
                                {ev.note || "Actualización"} · {ev.actorName}
                              </p>
                            </div>
                            <span className="text-xs text-nx-ink-2 shrink-0">
                              {formatVisitTime(ev.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Confirmación de cancelación */}
                  {isCancelOpen && canCancelOrder && (
                    <form
                      onSubmit={handleConfirmCancel}
                      className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 space-y-3"
                    >
                      <p className="text-xs font-semibold text-red-900 dark:text-red-200">
                        Cancelar pedido {detailOrder.orderNumber}
                      </p>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Escribí el motivo de la cancelación…"
                        className="w-full px-3 py-2 rounded-xl border border-red-200 dark:border-red-800/60 bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-red-600 resize-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsCancelOpen(false)}
                          className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-semibold text-nx-ink-2 cursor-pointer"
                        >
                          Volver
                        </button>
                        <button
                          type="submit"
                          disabled={cancelMutation.isPending}
                          className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {cancelMutation.isPending && (
                            <CircleNotch size={14} className="animate-spin" />
                          )}
                          <span>Confirmar cancelación</span>
                        </button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>

            {/* Footer de acciones del detalle */}
            {detailOrder && !isAdjustingShortage && (
              <div className="px-5 py-3.5 border-t border-nx-border bg-nx-surface-2/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {canCancelOrder && !isCancelOpen && (
                    <button
                      type="button"
                      onClick={() => setIsCancelOpen(true)}
                      className="px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-800/60 bg-nx-surface hover:bg-red-50 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Prohibit size={15} weight="bold" />
                      <span>Cancelar pedido</span>
                    </button>
                  )}
                  {detailOrder.status !== "CANCELLED" && (
                    <button
                      type="button"
                      onClick={async () => {
                        setIsPrintModalOpen(true);
                        setIsPreparingPrint(true);
                        setPrintDoc(null);
                        try {
                          const sheet = await getPreventaPickSheet(
                            detailOrder.id,
                          );
                          setPrintDoc(
                            buildPickSheetsReportDocument({
                              businessName:
                                business?.name ||
                                (user as any)?.business?.name ||
                                "Tu negocio",
                              businessAddress:
                                (business as any)?.address || null,
                              businessPhone: (business as any)?.phone || null,
                              businessTaxId:
                                (business as any)?.ruc ||
                                (business as any)?.taxId ||
                                null,
                              deliveryDate: sheet.deliveryDate,
                              routeName: sheet.route?.name || "Sin ruta",
                              sheets: [sheet],
                              printedBy: user?.name || "Encargado",
                              printedAt: formatManaguaNow(),
                            }),
                          );
                        } catch (err: any) {
                          toast.error(
                            extractPreventaApiError(
                              err,
                              "No se pudo cargar la hoja de pedido.",
                            ),
                          );
                          setIsPrintModalOpen(false);
                        } finally {
                          setIsPreparingPrint(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText size={15} weight="bold" />
                      <span>Hoja de pedido</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isPreventaReadOnly && detailOrder.status === "RAISED" && (
                    <button
                      type="button"
                      disabled={prepareMutation.isPending}
                      onClick={() => prepareMutation.mutate([detailOrder.id])}
                      className="px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Package size={15} weight="bold" />
                      <span>Pasar a preparación</span>
                    </button>
                  )}

                  {!isPreventaReadOnly &&
                    detailOrder.status === "PREPARING" && (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <span className="text-xs text-nx-ink-2">
                          Marcá listo el pedido cuando ya esté cargado en el
                          camión.
                        </span>
                        <button
                          type="button"
                          onClick={openAdjustShortage}
                          className="px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <SlidersHorizontal size={15} weight="bold" />
                          <span>Ajustar faltantes</span>
                        </button>
                        <button
                          type="button"
                          disabled={readyMutation.isPending}
                          onClick={() => readyMutation.mutate([detailOrder.id])}
                          className="px-4 py-2 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle size={15} weight="bold" />
                          <span>Marcar listo</span>
                        </button>
                      </div>
                    )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de impresión (Carta y Rollo 80 mm para preventa) */}
      <ReportPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => {
          setIsPrintModalOpen(false);
          setPrintDoc(null);
        }}
        document={printDoc}
        isPreparing={isPreparingPrint}
        allowThermal80
      />
    </div>
  );
};
