import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowCounterClockwise,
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
  Trash,
  WarningCircle,
  WifiSlash,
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
  getPreventaSettings,
  markPreventaOrdersReady,
  preparePreventaOrders,
  reportPreventaOrderShortage,
  type PreventaOrder,
} from "api-client";
import { useAuthStore } from "../../store/auth.store";
import { useMyProducts } from "../../hooks/useMyProducts";
import { hasModuleAccess } from "../../utils/userPermissions";
import { PreventaSubNav } from "../../components/preventa/PreventaSubNav";
import {
  OverDispatchConfirmModal,
  type OverDispatchConfirmItem,
} from "../../components/preventa/OverDispatchConfirmModal";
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

function formatShortageDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("es-NI", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Managua",
  }).format(d);
}

function normalizeWarnings(
  warnings?: Array<{ code?: string; message: string } | string> | null,
): string[] {
  if (!Array.isArray(warnings)) return [];
  return warnings
    .map((w) => (typeof w === "string" ? w : w?.message || ""))
    .map((s) => s.trim())
    .filter(Boolean);
}

interface ShortageDraftLine {
  itemId: string;
  productName: string;
  unitName: string;
  unitsPerPresentation: number;
  orderedQty: number;
  currentPreparedQty: number;
  currentBonusQty: number;
  preparedQtyStr: string;
  unitPrice: number;
  originalReason: string;
  reason: string;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Calcula cómo se reparte la cantidad total que sale de bodega en cobradas (preparedQty) y regalía (bonusQty),
 * preservando la clasificación ya guardada en guardados anteriores (#462c OK #3).
 */
function resolveBodegaLineSplit(
  line: ShortageDraftLine,
  parsedTotal: number,
  excessMode: "BONUS" | "CHARGED",
): { preparedQty: number; bonusQty: number; newExcess: number } {
  const currentTotal = round3(line.currentPreparedQty + line.currentBonusQty);
  if (Math.abs(parsedTotal - currentTotal) <= 0.0001) {
    return {
      preparedQty: line.currentPreparedQty,
      bonusQty: line.currentBonusQty,
      newExcess: 0,
    };
  }
  if (parsedTotal < currentTotal) {
    const reduction = round3(currentTotal - parsedTotal);
    const cutBonus = Math.min(line.currentBonusQty, reduction);
    const nextBonus = round3(line.currentBonusQty - cutBonus);
    const nextPrepared = round3(Math.max(0, parsedTotal - nextBonus));
    return {
      preparedQty: nextPrepared,
      bonusQty: nextBonus,
      newExcess: 0,
    };
  }
  const baseline = Math.max(line.orderedQty, currentTotal);
  const newExcess =
    parsedTotal > baseline + 0.0001 ? round3(parsedTotal - baseline) : 0;
  const restoredCharged = round3(
    Math.max(0, Math.min(parsedTotal, baseline) - currentTotal),
  );
  const basePrepared = round3(line.currentPreparedQty + restoredCharged);
  const baseBonus = line.currentBonusQty;
  if (newExcess <= 0) {
    return {
      preparedQty: basePrepared,
      bonusQty: baseBonus,
      newExcess: 0,
    };
  }
  if (excessMode === "BONUS") {
    return {
      preparedQty: basePrepared,
      bonusQty: round3(baseBonus + newExcess),
      newExcess,
    };
  }
  return {
    preparedQty: round3(basePrepared + newExcess),
    bonusQty: baseBonus,
    newExcess,
  };
}

export const PreventaBodegaPage: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { isPreventaReadOnly } = useMyProducts(user?.role !== "SUPERADMIN");

  const legacyManager =
    user?.role === "ENCARGADO" || user?.role === "SUPERADMIN";
  const hasEditPermission =
    hasModuleAccess(user, "pos", "EDIT", legacyManager) && !isPreventaReadOnly;

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine !== false : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const todayYmd = getManaguaTodayYmd();
  const [deliveryDate, setDeliveryDate] = useState<string>(todayYmd);
  const [routeId, setRouteId] = useState<string>("");
  const [sellerId, setSellerId] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [overdueOnly, setOverdueOnly] = useState<boolean>(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);

  // Modo ajustar pedido dentro del detalle (RAISED, PREPARING, READY)
  const [isAdjustingShortage, setIsAdjustingShortage] = useState(false);
  const [shortageLines, setShortageLines] = useState<ShortageDraftLine[]>([]);
  const [shortageError, setShortageError] = useState<string | null>(null);
  const [shortageSuccess, setShortageSuccess] = useState<string | null>(null);
  const [postAdjustNotices, setPostAdjustNotices] = useState<string[]>([]);
  const [creditWarnings, setCreditWarnings] = useState<string[]>([]);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [pendingOverDispatch, setPendingOverDispatch] = useState<{
    items: OverDispatchConfirmItem[];
    totalBefore: number;
    totalIfBonus: number;
    totalIfCharged: number;
  } | null>(null);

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

  const { data: preventaSettings } = useQuery({
    queryKey: ["preventa", "settings"],
    queryFn: () => getPreventaSettings(),
    staleTime: 30000,
    retry: false,
  });
  const allowOverDispatch = Boolean(preventaSettings?.allowOverDispatch);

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
    setShortageError(null);
    setShortageSuccess(null);
    setPostAdjustNotices([]);
    setCreditWarnings([]);
    setShowDiscardConfirm(false);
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
      expectedUpdatedAt,
    }: {
      orderId: string;
      items: Array<{
        itemId: string;
        preparedQty: number;
        bonusQty?: number;
        reason?: string;
      }>;
      expectedUpdatedAt?: string;
      wasReady: boolean;
    }) =>
      reportPreventaOrderShortage(orderId, {
        items,
        ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}),
      }),
    onSuccess: (updated, variables) => {
      queryClient.setQueryData(["preventa", "order", updated.id], updated);
      setPendingOverDispatch(null);
      setIsAdjustingShortage(false);
      setShortageLines([]);
      setShowDiscardConfirm(false);
      setShortageError(null);
      setShortageSuccess("Pedido ajustado y total actualizado correctamente.");

      const notices: string[] = [];
      if (variables.wasReady) {
        notices.push(
          "Este pedido ya estaba listo para entregar: reimprimí la hoja de pedido para que el repartidor lleve las cantidades actualizadas.",
        );
      }
      if (updated.shareLinkInvalidated) {
        notices.push(
          "El enlace compartido anteriormente dejó de abrir. Si ya lo enviaste al cliente, compartilo de nuevo.",
        );
      }
      setPostAdjustNotices(notices);
      setCreditWarnings(normalizeWarnings(updated.warnings));
      toast.success(`Pedido ${updated.orderNumber} ajustado.`);
      invalidateAllBodega();
    },
    onError: async (err: any) => {
      setPendingOverDispatch(null);
      const errCode = err?.response?.data?.code;
      const msg = extractPreventaApiError(
        err,
        "No se pudo guardar el ajuste del pedido.",
      );
      if (errCode === "PREORDER_CONCURRENT_MODIFICATION") {
        setShortageError(
          msg ||
            "Este pedido cambió mientras lo editabas. Se recargaron los datos actuales para que revisés antes de guardar.",
        );
        setIsAdjustingShortage(false);
        setShowDiscardConfirm(false);
        await refetchDetail();
        refetchOrders();
      } else {
        // Mostrar el mensaje exacto del API sin perder lo que el usuario escribió
        setShortageError(msg);
      }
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
    setShortageError(null);
    setShortageSuccess(null);
    setPostAdjustNotices([]);
    setCreditWarnings([]);
    setShowDiscardConfirm(false);
    setPendingOverDispatch(null);
    setShortageLines(
      detailOrder.items.map((it) => {
        const curPrep = Number(it.preparedQty);
        const curBonus = Number(it.bonusQty || 0);
        return {
          itemId: it.id,
          productName: it.productName,
          unitName: it.unitName,
          unitsPerPresentation: it.unitsPerPresentation,
          orderedQty: Number(it.orderedQty),
          currentPreparedQty: curPrep,
          currentBonusQty: curBonus,
          preparedQtyStr: fmtQty(round3(curPrep + curBonus)),
          unitPrice: Number(it.unitPrice),
          originalReason: (it.shortageReason || "").trim(),
          reason: it.shortageReason || "",
        };
      }),
    );
    setIsAdjustingShortage(true);
    setIsCancelOpen(false);
  };

  const shortagePreview = useMemo(() => {
    let totalIfBonusCents = 0;
    let totalIfChargedCents = 0;
    let changedCount = 0;
    let hasInvalid = false;
    const excessItems: OverDispatchConfirmItem[] = [];

    for (const line of shortageLines) {
      const parsed = Number(line.preparedQtyStr);
      const currentTotal = round3(
        line.currentPreparedQty + line.currentBonusQty,
      );
      const maxAllowedWhenOff = Math.max(line.orderedQty, currentTotal);
      if (
        line.preparedQtyStr.trim() === "" ||
        !Number.isFinite(parsed) ||
        parsed < 0 ||
        (!allowOverDispatch && parsed > maxAllowedWhenOff + 0.0001)
      ) {
        hasInvalid = true;
      } else {
        const asBonus = resolveBodegaLineSplit(line, parsed, "BONUS");
        const asCharged = resolveBodegaLineSplit(line, parsed, "CHARGED");
        totalIfBonusCents += Math.round(
          asBonus.preparedQty * line.unitPrice * 100,
        );
        totalIfChargedCents += Math.round(
          asCharged.preparedQty * line.unitPrice * 100,
        );
        if (asBonus.newExcess > 0.0001) {
          excessItems.push({
            itemId: line.itemId,
            productName: line.productName,
            unitName: line.unitName,
            extraQty: asBonus.newExcess,
            unitPrice: line.unitPrice,
          });
        }
        const qtyChanged = Math.abs(parsed - currentTotal) > 0.0001;
        const reasonChanged = line.reason.trim() !== line.originalReason;
        if (qtyChanged || reasonChanged) {
          changedCount += 1;
        }
      }
    }

    return {
      newTotal: totalIfChargedCents / 100,
      totalIfBonus: totalIfBonusCents / 100,
      totalIfCharged: totalIfChargedCents / 100,
      changedCount,
      hasInvalid,
      excessItems,
    };
  }, [shortageLines, allowOverDispatch]);

  const requestCloseDetailModal = () => {
    if (shortageMutation.isPending || cancelMutation.isPending) return;
    if (isAdjustingShortage && shortagePreview.changedCount > 0) {
      setShowDiscardConfirm(true);
      return;
    }
    setDetailOrderId(null);
  };

  useEffect(() => {
    if (!detailOrderId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else if (isAdjustingShortage && shortagePreview.changedCount > 0) {
          setShowDiscardConfirm(true);
        } else if (!shortageMutation.isPending && !cancelMutation.isPending) {
          setDetailOrderId(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    detailOrderId,
    showDiscardConfirm,
    isAdjustingShortage,
    shortagePreview.changedCount,
    shortageMutation.isPending,
    cancelMutation.isPending,
  ]);

  const submitShortageWithMode = (excessMode: "BONUS" | "CHARGED") => {
    if (!detailOrder || shortageMutation.isPending) return;
    const changedItems: Array<{
      itemId: string;
      preparedQty: number;
      bonusQty?: number;
      reason?: string;
    }> = [];

    for (const line of shortageLines) {
      const parsed = Number(line.preparedQtyStr);
      const currentTotal = round3(
        line.currentPreparedQty + line.currentBonusQty,
      );
      const qtyChanged = Math.abs(parsed - currentTotal) > 0.0001;
      const cleanReason = line.reason.trim();
      const reasonChanged = cleanReason !== line.originalReason;

      if (qtyChanged || reasonChanged) {
        const split = resolveBodegaLineSplit(line, parsed, excessMode);
        changedItems.push({
          itemId: line.itemId,
          preparedQty: split.preparedQty,
          bonusQty: split.bonusQty,
          ...(cleanReason ? { reason: cleanReason } : {}),
        });
      }
    }

    if (changedItems.length === 0) {
      setPendingOverDispatch(null);
      setIsAdjustingShortage(false);
      return;
    }

    shortageMutation.mutate({
      orderId: detailOrder.id,
      items: changedItems,
      expectedUpdatedAt: detailOrder.updatedAt,
      wasReady: detailOrder.status === "READY",
    });
  };

  const handleSaveShortage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailOrder || shortageMutation.isPending) return;
    if (!isOnline) {
      setShortageError("Para ajustar un pedido necesitás conexión a internet.");
      return;
    }

    setShortageError(null);
    setShortageSuccess(null);

    const excessItems: OverDispatchConfirmItem[] = [];
    let hasAnyChange = false;

    for (const line of shortageLines) {
      const parsed = Number(line.preparedQtyStr);
      const currentTotal = round3(
        line.currentPreparedQty + line.currentBonusQty,
      );
      const maxAllowedWhenOff = Math.max(line.orderedQty, currentTotal);
      if (
        line.preparedQtyStr.trim() === "" ||
        !Number.isFinite(parsed) ||
        parsed < 0
      ) {
        setShortageError(
          `Revisá la cantidad que sale de “${line.productName}”.`,
        );
        return;
      }
      if (!allowOverDispatch && parsed > maxAllowedWhenOff + 0.0001) {
        setShortageError(
          `En “${line.productName}” no podés preparar más de lo pedido (${fmtQty(line.orderedQty)}).`,
        );
        return;
      }

      const qtyChanged = Math.abs(parsed - currentTotal) > 0.0001;
      const cleanReason = line.reason.trim();
      const reasonChanged = cleanReason !== line.originalReason;

      if (qtyChanged || reasonChanged) {
        hasAnyChange = true;
      }
      const split = resolveBodegaLineSplit(line, parsed, "BONUS");
      if (split.newExcess > 0.0001) {
        excessItems.push({
          itemId: line.itemId,
          productName: line.productName,
          unitName: line.unitName,
          extraQty: split.newExcess,
          unitPrice: line.unitPrice,
        });
      }
    }

    if (!hasAnyChange) {
      setIsAdjustingShortage(false);
      return;
    }

    if (excessItems.length > 0) {
      setPendingOverDispatch({
        items: excessItems,
        totalBefore: Number(detailOrder.total),
        totalIfBonus: shortagePreview.totalIfBonus,
        totalIfCharged: shortagePreview.totalIfCharged,
      });
      return;
    }

    submitShortageWithMode("CHARGED");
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

  const isAdjustableStatus = Boolean(
    detailOrder && ["RAISED", "PREPARING", "READY"].includes(detailOrder.status),
  );
  const canAdjustOrder = Boolean(isAdjustableStatus && hasEditPermission);
  const canCancelOrder = Boolean(isAdjustableStatus && hasEditPermission);
  const detailHasAdjustments = Boolean(
    detailOrder &&
      (detailOrder.hasAdjustments ||
        detailOrder.items.some(
          (it) => Number(it.preparedQty) < Number(it.orderedQty),
        )),
  );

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
                  const hasShortage = Boolean(
                    order.hasAdjustments ||
                      order.items.some(
                        (it) => Number(it.preparedQty) < Number(it.orderedQty),
                      ),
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
                          <div className="mt-1 space-y-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                              Ajustado por bodega
                            </span>
                            {(order.shortageByName || order.shortageAt) && (
                              <div className="text-xs text-nx-ink-2">
                                {order.shortageByName || ""}
                                {order.shortageByName && order.shortageAt
                                  ? " · "
                                  : ""}
                                {formatShortageDateTime(order.shortageAt)}
                              </div>
                            )}
                          </div>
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

      {/* Modal de detalle del pedido + Ajustar pedido + Cancelar */}
      {detailOrderId && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Detalle de pedido en bodega"
          onClick={requestCloseDetailModal}
        >
          <div
            className="bg-nx-surface w-full max-w-3xl max-h-[92vh] rounded-2xl border border-nx-border-strong shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-nx-border flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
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
                  {detailHasAdjustments && (
                    <span
                      data-testid="bodega-adjusted-badge"
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/60"
                    >
                      Ajustado por bodega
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
                {detailOrder &&
                  detailHasAdjustments &&
                  (detailOrder.shortageByName || detailOrder.shortageAt) && (
                    <p className="text-xs text-amber-800 dark:text-amber-200 mt-0.5 font-medium">
                      Ajustado
                      {detailOrder.shortageByName
                        ? ` por ${detailOrder.shortageByName}`
                        : ""}
                      {detailOrder.shortageAt
                        ? ` · ${formatShortageDateTime(detailOrder.shortageAt)}`
                        : ""}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={requestCloseDetailModal}
                aria-label="Cerrar detalle"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 cursor-pointer shrink-0"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {!isOnline && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <WifiSlash size={16} weight="bold" className="shrink-0" />
                  <span>
                    Sin conexión a internet. Para ajustar o cancelar este pedido
                    necesitás conexión.
                  </span>
                </div>
              )}

              {shortageError && (
                <div
                  role="alert"
                  data-testid="bodega-shortage-error"
                  className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200 flex items-start gap-2"
                >
                  <WarningCircle
                    size={16}
                    weight="fill"
                    className="shrink-0 mt-0.5 text-red-600 dark:text-red-300"
                  />
                  <span className="font-medium leading-snug">
                    {shortageError}
                  </span>
                </div>
              )}

              {shortageSuccess && (
                <div
                  role="status"
                  data-testid="bodega-shortage-success"
                  className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2"
                >
                  <CheckCircle
                    size={16}
                    weight="fill"
                    className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-300"
                  />
                  <span className="font-medium">{shortageSuccess}</span>
                </div>
              )}

              {postAdjustNotices.map((msg, i) => (
                <div
                  key={`notice-${i}`}
                  data-testid={`bodega-post-notice-${i}`}
                  className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
                >
                  <WarningCircle
                    size={16}
                    weight="fill"
                    className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-300"
                  />
                  <span className="font-medium leading-snug">{msg}</span>
                </div>
              ))}

              {creditWarnings.map((w, i) => (
                <div
                  key={`warn-${i}`}
                  data-testid={`bodega-credit-warning-${i}`}
                  className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
                >
                  <WarningCircle
                    size={16}
                    weight="fill"
                    className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-300"
                  />
                  <span className="font-medium leading-snug">
                    Aviso de crédito: {w}
                  </span>
                </div>
              ))}

              {showDiscardConfirm && (
                <div
                  role="alertdialog"
                  data-testid="bodega-discard-confirm"
                  className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <span className="font-semibold">
                    Tenés {shortagePreview.changedCount}{" "}
                    {shortagePreview.changedCount === 1
                      ? "línea modificada"
                      : "líneas modificadas"}{" "}
                    sin guardar. ¿Querés descartar los cambios?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowDiscardConfirm(false)}
                      className="min-h-[38px] px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-nx-ink text-xs font-semibold cursor-pointer"
                    >
                      Seguir editando
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDiscardConfirm(false);
                        setIsAdjustingShortage(false);
                        setShortageLines([]);
                        setShortageError(null);
                        setDetailOrderId(null);
                      }}
                      className="min-h-[38px] px-3 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
                    >
                      Descartar y cerrar
                    </button>
                  </div>
                </div>
              )}

              {isLoadingDetail || !detailOrder ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
                  <CircleNotch size={18} className="animate-spin" />
                  <span>Cargando detalle del pedido…</span>
                </div>
              ) : isAdjustingShortage ? (
                /* Formulario de ajuste de pedido (RAISED, PREPARING, READY) */
                <form onSubmit={handleSaveShortage} className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                    <SlidersHorizontal
                      size={18}
                      className="text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
                    />
                    <div>
                      <p className="font-semibold">Ajustar pedido</p>
                      <p className="mt-0.5">
                        {allowOverDispatch
                          ? "Indicá cuánto sale realmente de bodega por cada producto. Podés reducir, quitar (dejar en 0) o despachar más de lo pedido (al guardar elegís si es regalía o se cobra)."
                          : "Indicá cuánto sale realmente de bodega por cada producto. Podés reducir, quitar (dejar en 0) o restaurar hasta la cantidad pedida originalmente."}
                      </p>
                    </div>
                  </div>

                  {/* Vista móvil en tarjetas (< md) sin scroll horizontal */}
                  <div className="md:hidden space-y-2.5">
                    {shortageLines.map((line, idx) => {
                      const parsed = Number(line.preparedQtyStr);
                      const currentTotal = round3(
                        line.currentPreparedQty + line.currentBonusQty,
                      );
                      const maxWhenOff = Math.max(
                        line.orderedQty,
                        currentTotal,
                      );
                      const valid =
                        line.preparedQtyStr.trim() !== "" &&
                        Number.isFinite(parsed) &&
                        parsed >= 0 &&
                        (allowOverDispatch || parsed <= maxWhenOff + 0.0001);
                      const previewTotal = valid ? parsed : currentTotal;
                      const isReduced = previewTotal < line.orderedQty;
                      const isOver = previewTotal > line.orderedQty + 0.0001;
                      const isZero = previewTotal === 0;
                      const splitPreview = valid
                        ? resolveBodegaLineSplit(line, parsed, "CHARGED")
                        : {
                            preparedQty: line.currentPreparedQty,
                            bonusQty: line.currentBonusQty,
                            newExcess: 0,
                          };
                      const sub = valid
                        ? Math.round(
                            splitPreview.preparedQty * line.unitPrice * 100,
                          ) / 100
                        : 0;

                      return (
                        <div
                          key={line.itemId}
                          className={`p-3 rounded-xl border space-y-2.5 text-xs ${
                            isZero
                              ? "border-red-200 dark:border-red-800/60 bg-nx-surface-2/70"
                              : "border-nx-border-strong bg-nx-surface"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p
                                className={`font-semibold leading-snug ${
                                  isZero
                                    ? "line-through text-nx-ink-2"
                                    : "text-nx-ink"
                                }`}
                              >
                                {line.productName}
                              </p>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-nx-ink-2">
                                <span>
                                  {line.unitName} ·{" "}
                                  {formatCordobas(line.unitPrice)}
                                </span>
                                {isZero && (
                                  <span className="px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 font-semibold">
                                    No sale
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="font-mono font-bold text-nx-ink shrink-0">
                              {formatCordobas(sub)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-nx-ink-2">
                              Pedido:{" "}
                              <strong className="font-mono text-nx-ink">
                                {fmtQty(line.orderedQty)}
                              </strong>
                            </span>
                            <div className="flex items-center gap-1.5">
                              <label
                                htmlFor={`mob-qty-${line.itemId}`}
                                className="text-nx-ink-2 font-medium"
                              >
                                Sale:
                              </label>
                              <input
                                id={`mob-qty-${line.itemId}`}
                                type="number"
                                step={
                                  line.unitsPerPresentation > 1 ? "1" : "any"
                                }
                                min={0}
                                max={
                                  allowOverDispatch
                                    ? undefined
                                    : Math.max(
                                        line.orderedQty,
                                        round3(
                                          line.currentPreparedQty +
                                            line.currentBonusQty,
                                        ),
                                      )
                                }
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
                                className={`w-20 min-h-[40px] px-2 rounded-lg border text-center font-mono text-xs font-semibold focus:outline-none ${
                                  valid
                                    ? "border-nx-border-strong bg-nx-surface text-nx-ink focus:border-nx-ink"
                                    : "border-red-400 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200"
                                }`}
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {!isZero && (
                              <button
                                type="button"
                                onClick={() =>
                                  setShortageLines((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, preparedQtyStr: "0" }
                                        : item,
                                    ),
                                  )
                                }
                                className="min-h-[38px] px-2.5 rounded-lg border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash size={13} />
                                <span>Quitar</span>
                              </button>
                            )}
                            {isReduced && (
                              <button
                                type="button"
                                onClick={() =>
                                  setShortageLines((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            preparedQtyStr: fmtQty(
                                              item.orderedQty,
                                            ),
                                          }
                                        : item,
                                    ),
                                  )
                                }
                                className="min-h-[38px] px-2.5 rounded-lg border border-nx-border-strong text-nx-ink hover:bg-nx-surface-2 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ArrowCounterClockwise size={13} />
                                <span>Restaurar</span>
                              </button>
                            )}
                          </div>

                          {(isReduced || isOver) && (
                            <input
                              type="text"
                              maxLength={300}
                              aria-label={`Motivo para ${line.productName}`}
                              value={line.reason}
                              onChange={(e) => {
                                const val = e.target.value;
                                setShortageLines((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, reason: val } : item,
                                  ),
                                );
                              }}
                              placeholder="Motivo del ajuste (opcional)"
                              className="w-full min-h-[40px] px-2.5 rounded-lg border border-amber-300 dark:border-amber-800/60 bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Vista escritorio en tabla (>= md) */}
                  <div className="hidden md:block border border-nx-border-strong rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                          <th className="py-2.5 px-3">Producto</th>
                          <th className="py-2.5 px-3 text-center">Pedido</th>
                          <th className="py-2.5 px-3 text-center w-40">Sale</th>
                          <th className="py-2.5 px-3 text-right">Precio</th>
                          <th className="py-2.5 px-3 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-nx-border">
                        {shortageLines.map((line, idx) => {
                          const qty = Number(line.preparedQtyStr);
                          const currentTotal = round3(
                            line.currentPreparedQty + line.currentBonusQty,
                          );
                          const maxWhenOff = Math.max(
                            line.orderedQty,
                            currentTotal,
                          );
                          const valid =
                            line.preparedQtyStr.trim() !== "" &&
                            Number.isFinite(qty) &&
                            qty >= 0 &&
                            (allowOverDispatch || qty <= maxWhenOff + 0.0001);
                          const previewTotal = valid ? qty : currentTotal;
                          const isReduced = previewTotal < line.orderedQty;
                          const isOver = previewTotal > line.orderedQty + 0.0001;
                          const isZero = previewTotal === 0;
                          const splitPreview = valid
                            ? resolveBodegaLineSplit(line, qty, "CHARGED")
                            : {
                                preparedQty: line.currentPreparedQty,
                                bonusQty: line.currentBonusQty,
                                newExcess: 0,
                              };
                          const sub = valid
                            ? Math.round(
                                splitPreview.preparedQty * line.unitPrice * 100,
                              ) / 100
                            : 0;
                          return (
                            <tr
                              key={line.itemId}
                              className={`align-top ${isZero ? "bg-nx-surface-2/60" : ""}`}
                            >
                              <td className="py-2.5 px-3">
                                <p
                                  className={`font-semibold ${
                                    isZero
                                      ? "line-through text-nx-ink-2"
                                      : "text-nx-ink"
                                  }`}
                                >
                                  {line.productName}
                                </p>
                                <div className="text-xs text-nx-ink-2 flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span>
                                    {line.unitName}
                                    {line.unitsPerPresentation > 1
                                      ? ` (×${line.unitsPerPresentation})`
                                      : ""}
                                  </span>
                                  {line.currentBonusQty > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold">
                                      Regalía actual: {fmtQty(line.currentBonusQty)}
                                    </span>
                                  )}
                                  {isZero && (
                                    <span className="px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 font-semibold">
                                      No sale
                                    </span>
                                  )}
                                </div>
                                {(isReduced || isOver) && (
                                  <input
                                    type="text"
                                    maxLength={300}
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
                                    placeholder="Motivo del ajuste (opcional)"
                                    className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800/60 bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
                                  />
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono text-nx-ink-2">
                                {fmtQty(line.orderedQty)}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex flex-col items-center gap-1.5">
                                  <input
                                    type="number"
                                    step={
                                      line.unitsPerPresentation > 1
                                        ? "1"
                                        : "any"
                                    }
                                    min={0}
                                    max={
                                      allowOverDispatch ? undefined : maxWhenOff
                                    }
                                    data-testid={`shortage-qty-input-${line.itemId}`}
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
                                    className={`w-20 px-2 py-1 rounded-lg border text-center font-mono text-xs font-semibold focus:outline-none ${
                                      valid
                                        ? "border-nx-border-strong bg-nx-surface text-nx-ink focus:border-nx-ink"
                                        : "border-red-400 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200"
                                    }`}
                                  />
                                  <div className="flex items-center gap-1">
                                    {!isZero && (
                                      <button
                                        type="button"
                                        data-testid={`shortage-remove-${line.itemId}`}
                                        onClick={() =>
                                          setShortageLines((prev) =>
                                            prev.map((item, i) =>
                                              i === idx
                                                ? {
                                                    ...item,
                                                    preparedQtyStr: "0",
                                                  }
                                                : item,
                                            ),
                                          )
                                        }
                                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/50 text-xs font-medium cursor-pointer"
                                        title="Dejar en 0 (no sale)"
                                      >
                                        <Trash size={12} />
                                        <span>Quitar</span>
                                      </button>
                                    )}
                                    {isReduced && (
                                      <button
                                        type="button"
                                        data-testid={`shortage-restore-${line.itemId}`}
                                        onClick={() =>
                                          setShortageLines((prev) =>
                                            prev.map((item, i) =>
                                              i === idx
                                                ? {
                                                    ...item,
                                                    preparedQtyStr: fmtQty(
                                                      item.orderedQty,
                                                    ),
                                                  }
                                                : item,
                                            ),
                                          )
                                        }
                                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-nx-border-strong text-nx-ink hover:bg-nx-surface-2 text-xs font-medium cursor-pointer"
                                        title="Volver a la cantidad pedida"
                                      >
                                        <ArrowCounterClockwise size={12} />
                                        <span>Restaurar</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono text-nx-ink-2">
                                {formatCordobas(line.unitPrice)}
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

                  {/* Resumen antes de guardar: líneas cambiadas, total anterior y nuevo */}
                  <div className="rounded-xl bg-nx-surface-2 border border-nx-border-strong p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="text-nx-ink-2">
                        Líneas cambiadas:{" "}
                        <strong
                          data-testid="shortage-changed-count"
                          className="font-mono text-nx-ink"
                        >
                          {shortagePreview.changedCount}
                        </strong>{" "}
                        · Total anterior:{" "}
                        <span className="font-mono font-semibold text-nx-ink">
                          {formatCordobas(detailOrder.total)}
                        </span>
                      </p>
                      <p className="text-nx-ink font-semibold text-sm">
                        Total nuevo:{" "}
                        <span
                          data-testid="shortage-new-total"
                          className="font-mono font-bold text-amber-800 dark:text-amber-200"
                        >
                          {formatCordobas(shortagePreview.newTotal)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          if (shortagePreview.changedCount > 0) {
                            setShowDiscardConfirm(true);
                          } else {
                            setIsAdjustingShortage(false);
                            setShortageError(null);
                          }
                        }}
                        disabled={shortageMutation.isPending}
                        className="min-h-[42px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        data-testid="save-shortage-btn"
                        disabled={
                          shortagePreview.hasInvalid ||
                          shortagePreview.changedCount === 0 ||
                          !isOnline ||
                          shortageMutation.isPending
                        }
                        className="min-h-[42px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-45 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-nx-ink-2">
                        Líneas del pedido ({detailOrder.items.length})
                      </h3>
                      {canAdjustOrder && !isCancelOpen && (
                        <button
                          type="button"
                          data-testid="adjust-preorder-btn"
                          disabled={!isOnline}
                          title={
                            !isOnline
                              ? "Necesitás conexión a internet para ajustar el pedido."
                              : "Ajustar cantidades o quitar líneas antes de despachar"
                          }
                          onClick={openAdjustShortage}
                          className="min-h-[38px] px-3 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 disabled:opacity-40 disabled:cursor-not-allowed text-amber-900 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <SlidersHorizontal size={15} weight="bold" />
                          <span>Ajustar pedido</span>
                        </button>
                      )}
                    </div>
                    <div className="border border-nx-border-strong rounded-xl overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                            <th className="py-2.5 px-3">Producto</th>
                            <th className="py-2.5 px-3 text-right">Pedido</th>
                            <th className="py-2.5 px-3 text-right">Despachado</th>
                            <th className="py-2.5 px-3 text-right">Regalía</th>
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
                            const prepQty = Number(it.preparedQty);
                            const bonusQty = Number(it.bonusQty || 0);
                            const totalOut = round3(prepQty + bonusQty);
                            const delBonusQty = Number(
                              it.deliveredBonusQty ?? 0,
                            );
                            const isZero = totalOut <= 0;
                            const hasShortage =
                              !isZero && totalOut < Number(it.orderedQty);
                            const isOverDispatched =
                              totalOut > Number(it.orderedQty) + 0.0001;
                            return (
                              <tr
                                key={it.id}
                                className={isZero ? "bg-nx-surface-2/50" : ""}
                              >
                                <td className="py-2.5 px-3">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p
                                      className={`font-semibold ${
                                        isZero
                                          ? "line-through text-nx-ink-2"
                                          : "text-nx-ink"
                                      }`}
                                    >
                                      {it.productName}
                                    </p>
                                    {isZero && (
                                      <span className="px-1.5 py-0.5 rounded bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-semibold">
                                        No sale
                                      </span>
                                    )}
                                    {bonusQty > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                                        +{fmtQty(bonusQty)} regalía (C$ 0.00)
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-nx-ink-2">
                                    {it.unitName}
                                  </p>
                                  {(hasShortage ||
                                    isOverDispatched ||
                                    it.shortageReason) && (
                                    <p
                                      className={`text-xs font-medium mt-0.5 ${
                                        isOverDispatched && !hasShortage
                                          ? "text-emerald-700 dark:text-emerald-300"
                                          : "text-amber-700 dark:text-amber-300"
                                      }`}
                                    >
                                      {isZero
                                        ? `No sale (pedido ${fmtQty(it.orderedQty)})`
                                        : isOverDispatched
                                          ? `Pedido ${fmtQty(it.orderedQty)}, despachado ${fmtQty(totalOut)}${
                                              bonusQty > 0
                                                ? ` (${fmtQty(prepQty)} cobradas + ${fmtQty(bonusQty)} regalía)`
                                                : " (cobradas)"
                                            }`
                                          : `Pedido ${fmtQty(it.orderedQty)}, sale ${fmtQty(prepQty)}`}
                                      {it.shortageReason
                                        ? ` · ${it.shortageReason}`
                                        : ""}
                                      {it.shortageByName
                                        ? ` · Por ${it.shortageByName}`
                                        : ""}
                                    </p>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono text-nx-ink-2">
                                  {fmtQty(it.orderedQty)}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right font-mono font-semibold ${
                                    isZero
                                      ? "text-red-600 dark:text-red-300"
                                      : hasShortage
                                        ? "text-amber-700 dark:text-amber-300"
                                        : isOverDispatched
                                          ? "text-emerald-700 dark:text-emerald-300"
                                          : "text-nx-ink"
                                  }`}
                                >
                                  {fmtQty(totalOut)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono">
                                  {bonusQty > 0 ? (
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                                      {fmtQty(bonusQty)}
                                    </span>
                                  ) : (
                                    <span className="text-nx-ink-3">—</span>
                                  )}
                                </td>
                                {detailOrder.deliveredTotal !== null && (
                                  <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-300 font-semibold">
                                    {it.deliveredQty !== null ? (
                                      <>
                                        {fmtQty(
                                          round3(
                                            Number(it.deliveredQty) +
                                              delBonusQty,
                                          ),
                                        )}
                                        {delBonusQty > 0 && (
                                          <span className="block text-xs font-normal text-emerald-700 dark:text-emerald-300">
                                            ({fmtQty(delBonusQty)} reg.)
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                )}
                                <td className="py-2.5 px-3 text-right font-mono text-nx-ink-2">
                                  {formatCordobas(it.unitPrice)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold text-nx-ink">
                                  {formatCordobas(isZero ? 0 : it.lineTotal)}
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

                  {hasEditPermission &&
                    detailOrder.status === "PREPARING" && (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <span className="text-xs text-nx-ink-2">
                          Marcá listo el pedido cuando ya esté cargado en el
                          camión.
                        </span>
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

      {/* Modal de confirmación: Regalía o Se cobran al despachar más de lo pedido (#462c) */}
      <OverDispatchConfirmModal
        isOpen={Boolean(pendingOverDispatch)}
        items={pendingOverDispatch?.items || []}
        totalBefore={pendingOverDispatch?.totalBefore ?? 0}
        totalIfBonus={pendingOverDispatch?.totalIfBonus ?? 0}
        totalIfCharged={pendingOverDispatch?.totalIfCharged ?? 0}
        isSubmitting={shortageMutation.isPending}
        onChooseBonus={() => submitShortageWithMode("BONUS")}
        onChooseCharged={() => submitShortageWithMode("CHARGED")}
        onCancel={() => setPendingOverDispatch(null)}
      />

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
