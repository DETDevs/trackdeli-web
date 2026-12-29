import React, { useState, useMemo } from "react";
import {
  X,
  Receipt,
  Wrench,
  WarningCircle,
  ArrowCounterClockwise,
  ArrowUUpLeft,
  DownloadSimple,
  ShareNetwork,
  WhatsappLogo,
  LinkSimple,
  Check,
  CircleNotch,
  Printer,
  UserCheck,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  getMyBusiness,
  getPosSaleById,
  getPosSaleReceipt,
  getPosUsers,
  type SaleResponse,
} from "api-client";
import { useAuthStore } from "../../store/auth.store";
import { useBackofficeSaleDetail } from "../../hooks/useBackoffice";
import { formatCurrency, formatQuantity } from "../../utils/formatters";
import { formatReceiptPresentationLine } from "../../utils/presentationHelpers";
import { formatDateTime } from "../../utils/formatDate";
import {
  buildSortedSellerOptions,
  type SellerSelectOption,
} from "../../utils/sellerOptions";
import { CancelSaleModal } from "./sales/CancelSaleModal";
import { ReturnSaleModal } from "./sales/ReturnSaleModal";
import { useUserPermissions } from "../../utils/userPermissions";
import { ReturnReceiptModal } from "./sales/ReturnReceiptModal";
import { AssignSaleSellerModal } from "./sales/AssignSaleSellerModal";
import { ReceiptModal } from "./ReceiptModal";
import {
  downloadReceiptPdf,
  shareOrFallbackReceipt,
  ensureReceiptLink,
  buildWhatsAppReceiptMessage,
  buildWhatsAppUrl,
  type SaleReturnPrintData,
  type ReceiptBusinessInfo,
} from "../../utils/receiptPdf";

interface SaleDetailModalProps {
  saleId: string | null;
  onClose: () => void;
  currency?: string;
  isTallerProfile?: boolean;
  sellerOptions?: SellerSelectOption[];
}

export const SaleDetailModal: React.FC<SaleDetailModalProps> = ({
  saleId,
  onClose,
  currency = "NIO",
  isTallerProfile = false,
  sellerOptions: externalSellerOptions,
}) => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canAssignSellerRole =
    user?.role === "ENCARGADO" || user?.role === "SUPERADMIN";
  const {
    data: sale,
    isLoading,
    isError,
    error,
  } = useBackofficeSaleDetail(saleId);

  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const { canVoidOrReturn } = useUserPermissions();
  const [isAssignSellerModalOpen, setIsAssignSellerModalOpen] = useState(false);
  const [returnReceiptData, setReturnReceiptData] =
    useState<SaleReturnPrintData | null>(null);

  const { data: fetchedUsers = [] } = useQuery({
    queryKey: ["pos", "users", user?.businessId],
    queryFn: () => getPosUsers(),
    enabled: Boolean(
      saleId && canAssignSellerRole && !externalSellerOptions,
    ),
    staleTime: 60 * 1000,
  });

  const resolvedSellerOptions = useMemo(
    () =>
      externalSellerOptions ?? buildSortedSellerOptions(fetchedUsers),
    [externalSellerOptions, fetchedUsers],
  );

  // Consulta de datos del negocio para comprobante
  const { data: businessData } = useQuery({
    queryKey: ["business", "me"],
    queryFn: getMyBusiness,
    staleTime: 5 * 60 * 1000,
  });

  // Consulta complementaria de venta POS para obtener propina (el endpoint de backoffice la omite)
  const { data: posSaleData } = useQuery({
    queryKey: ["pos", "sale", saleId],
    queryFn: () => getPosSaleById(saleId!),
    enabled: Boolean(saleId),
    retry: false,
    staleTime: 60 * 1000,
  });

  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isSharingPdf, setIsSharingPdf] = useState(false);
  const [isPreparingLink, setIsPreparingLink] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [receiptStatusMessage, setReceiptStatusMessage] = useState<
    string | null
  >(null);

  const businessInfo: ReceiptBusinessInfo | undefined = useMemo(() => {
    if (!businessData) return undefined;
    const b = businessData as any;
    return {
      name: b.name || "",
      address: b.posAddress || b.address || null,
      phone: b.posPhone || b.whatsappNumber || b.phone || null,
      taxId: b.taxId || null,
      logoUrl: b.logoUrl || null,
    };
  }, [businessData]);

  // Adaptar el detalle de backoffice a la forma requerida por el generador de comprobantes
  const adaptedSale: SaleResponse | null = useMemo(() => {
    if (!sale) return null;
    const s = sale as any;
    const pos = posSaleData as any;
    const customerObj = pos?.customer || s.customer || null;
    const resolvedAddress =
      pos?.deliveryAddress ||
      s.deliveryAddress ||
      pos?.customerAddress ||
      s.customerAddress ||
      customerObj?.lastAddressText ||
      customerObj?.address ||
      null;
    const resolvedReference =
      pos?.deliveryReference ||
      s.deliveryReference ||
      pos?.customerReference ||
      s.customerReference ||
      customerObj?.deliveryReference ||
      null;

    return {
      id: sale.id,
      invoiceNumber: sale.invoiceNumber,
      total: Number(sale.netTotal ?? sale.total ?? 0),
      subtotal: Number(sale.subtotal ?? 0),
      discountAmount: Number(sale.discountAmount ?? 0),
      taxAmount: Number(sale.taxAmount ?? 0),
      taxModel: pos?.taxModel ?? s.taxModel,
      taxRate: pos?.taxRate ?? s.taxRate,
      taxName: pos?.taxName ?? s.taxName,
      amountPaid: Number(sale.amountPaid ?? 0),
      change: Number(sale.change ?? 0),
      paymentMethod: sale.paymentMethod || "EFECTIVO",
      status: sale.status || (sale.isVoided ? "CANCELLED" : "COMPLETED"),
      createdAt: sale.createdAt,
      customerId: pos?.customerId || s.customerId || customerObj?.id || null,
      customerName: customerObj?.name || pos?.customerName || s.customerName || null,
      customerPhone: customerObj?.phone || pos?.customerPhone || s.customerPhone || null,
      customerTaxId: customerObj?.ruc || pos?.customerTaxId || s.customerTaxId || null,
      customerAddress: resolvedAddress,
      customerReference: resolvedReference,
      customer: customerObj,
      channel: pos?.channel || s.channel || "MOSTRADOR",
      deliveryFee: pos?.deliveryFee ?? s.deliveryFee,
      deliveryAddress: resolvedAddress,
      deliveryPhone: pos?.deliveryPhone ?? s.deliveryPhone,
      deliveryReference: resolvedReference,
      creditAccount: pos?.creditAccount ?? s.creditAccount,
      cashier: sale.cashier,
      sellerId: pos?.sellerId ?? s.sellerId ?? null,
      sellerName: pos?.sellerName ?? s.sellerName ?? s.seller?.name ?? null,
      items: (sale.items || []).map((it: any, idx: number) => {
        const posIt = Array.isArray(pos?.items)
          ? (pos.items.find((pi: any) => pi?.id && pi.id === it.id) ?? pos.items[idx])
          : null;
        return {
          productName: it.productName || it.product?.name || "Producto",
          quantity: Number(it.quantity || 1),
          unitPrice: Number(it.unitPrice || 0),
          subtotal: Number(it.subtotal || 0),
          discount: Number(it.discount || 0),
          taxable: Boolean(it.taxable),
          listPrice: it.listPrice,
          presentationName: it.presentationName || it.presentation?.name || null,
          isBonus: Boolean(it.isBonus || posIt?.isBonus),
        };
      }),
      payments: sale.payments || [],
      tip: posSaleData?.tip ?? s.tip ?? null,
      isVoided: Boolean(sale.isVoided || sale.status === "CANCELLED"),
    } as SaleResponse;
  }, [sale, posSaleData]);

  const isReceiptWorking = isDownloadingPdf || isSharingPdf || isPreparingLink;
  const isVoided = Boolean(
    sale?.isVoided ||
      sale?.status === "CANCELLED" ||
      sale?.status === "VOIDED" ||
      sale?.status === "REFUNDED",
  );
  const resolvedSellerId =
    posSaleData?.sellerId ?? sale?.sellerId ?? sale?.seller?.id ?? null;
  const resolvedSellerName =
    posSaleData?.sellerName ?? sale?.sellerName ?? sale?.seller?.name ?? null;
  const resolvedSellerChangedAt =
    posSaleData?.sellerChangedAt ?? sale?.sellerChangedAt ?? null;
  const isFromPresale = Boolean(
    (sale as any)?.preorderId ||
      (sale as any)?.preventaOrderId ||
      (sale as any)?.fromPresale ||
      (posSaleData as any)?.preorderId ||
      (posSaleData as any)?.preventaOrderId ||
      (posSaleData as any)?.fromPresale,
  );
  const canShowAssignSeller = Boolean(
    sale && canAssignSellerRole && !isVoided && !isFromPresale,
  );

  const handleDownloadPdf = async () => {
    if (!adaptedSale || isReceiptWorking) return;
    setIsDownloadingPdf(true);
    setReceiptStatusMessage(null);
    try {
      getPosSaleReceipt(adaptedSale.id).catch(() => {});
      await downloadReceiptPdf(adaptedSale, businessInfo, sale?.cashier?.name, {
        isReprint: !isVoided,
        isVoided,
      });
      setReceiptStatusMessage("Comprobante descargado en tu dispositivo.");
      setTimeout(() => setReceiptStatusMessage(null), 3000);
    } catch {
      setReceiptStatusMessage("Error al generar o descargar el comprobante.");
      setTimeout(() => setReceiptStatusMessage(null), 3500);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleSharePdf = async () => {
    if (!adaptedSale || isReceiptWorking) return;
    setIsSharingPdf(true);
    setReceiptStatusMessage(null);
    try {
      getPosSaleReceipt(adaptedSale.id).catch(() => {});
      const result = await shareOrFallbackReceipt(
        adaptedSale,
        businessInfo,
        sale?.cashier?.name,
        {
          isReprint: !isVoided,
          isVoided,
        },
      );
      if (result.shared) {
        setReceiptStatusMessage("Comprobante compartido exitosamente.");
      } else if (result.downloaded) {
        setReceiptStatusMessage("Comprobante descargado.");
      }
      setTimeout(() => setReceiptStatusMessage(null), 3000);
    } catch {
      setReceiptStatusMessage("Error al procesar el comprobante.");
      setTimeout(() => setReceiptStatusMessage(null), 3500);
    } finally {
      setIsSharingPdf(false);
    }
  };

  const handleSendWhatsApp = async () => {
    if (!adaptedSale || isReceiptWorking) return;
    setIsPreparingLink(true);
    setReceiptStatusMessage("Preparando enlace digital...");
    try {
      if (isVoided) {
        setReceiptStatusMessage(
          "No se puede generar un enlace público para un comprobante anulado.",
        );
        setTimeout(() => setReceiptStatusMessage(null), 3500);
        return;
      }
      getPosSaleReceipt(adaptedSale.id).catch(() => {});
      const publicUrl = await ensureReceiptLink(
        adaptedSale,
        businessInfo,
        sale?.cashier?.name,
        {
          isReprint: true,
        },
      );
      const message = buildWhatsAppReceiptMessage(
        adaptedSale,
        businessInfo?.name || "NEXOL POS",
        publicUrl,
      );
      const waUrl = buildWhatsAppUrl(adaptedSale.customerPhone, message);
      window.open(waUrl, "_blank", "noopener,noreferrer");
      setReceiptStatusMessage("WhatsApp abierto con el enlace al comprobante.");
      setTimeout(() => setReceiptStatusMessage(null), 3000);
    } catch (err: any) {
      setReceiptStatusMessage(
        err.message || "Error al preparar el comprobante para WhatsApp.",
      );
      setTimeout(() => setReceiptStatusMessage(null), 4000);
    } finally {
      setIsPreparingLink(false);
    }
  };

  const handleCopyLink = async () => {
    if (!adaptedSale || isReceiptWorking) return;
    setIsPreparingLink(true);
    setReceiptStatusMessage("Preparando enlace digital...");
    try {
      if (isVoided) {
        setReceiptStatusMessage(
          "No se puede generar un enlace público para un comprobante anulado.",
        );
        setTimeout(() => setReceiptStatusMessage(null), 3500);
        return;
      }
      getPosSaleReceipt(adaptedSale.id).catch(() => {});
      const publicUrl = await ensureReceiptLink(
        adaptedSale,
        businessInfo,
        sale?.cashier?.name,
        {
          isReprint: true,
        },
      );
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(publicUrl);
        setCopiedLink(true);
        setReceiptStatusMessage(
          "Enlace copiado al portapapeles. Funciona por 90 días.",
        );
        setTimeout(() => setCopiedLink(false), 3500);
      } else {
        setReceiptStatusMessage(
          `Enlace público: ${publicUrl} (funciona por 90 días)`,
        );
      }
    } catch (err: any) {
      setReceiptStatusMessage(
        err.message || "Error al obtener el enlace del comprobante.",
      );
      setTimeout(() => setReceiptStatusMessage(null), 4000);
    } finally {
      setIsPreparingLink(false);
    }
  };

  if (!saleId) return null;

  const handleVoidSuccess = () => {
    setIsCancelModalOpen(false);
    queryClient.invalidateQueries({ queryKey: ["backoffice", "sales"] });
    queryClient.invalidateQueries({
      queryKey: ["backoffice", "sale-detail", saleId],
    });
    queryClient.invalidateQueries({ queryKey: ["pos"] });
    toast.success("Comprobante anulado exitosamente");
  };

  const handleReturnSuccess = (res: any) => {
    setIsReturnModalOpen(false);
    queryClient.invalidateQueries({ queryKey: ["backoffice", "sales"] });
    queryClient.invalidateQueries({
      queryKey: ["backoffice", "sale-detail", saleId],
    });
    queryClient.invalidateQueries({ queryKey: ["pos"] });
    toast.success("Devolución registrada exitosamente");

    if (res) {
      const items = (res.items || []).map((it: any) => ({
        productName: it.productName || it.product?.name || "Producto",
        quantity: Number(it.quantity || 1),
        unitPrice: Number(it.unitPrice || 0),
        refundAmount: Number(it.refundAmount || 0),
      }));

      setReturnReceiptData({
        returnNumber:
          res.returnNumber || `DEV-${res.id?.slice(-6) || Date.now()}`,
        invoiceNumber: sale?.invoiceNumber || "",
        createdAt: res.createdAt || new Date().toISOString(),
        reason: res.reason || "Devolución de productos",
        refundMethod: res.refundMethod || "EFECTIVO",
        refundAmount: Number(res.refundAmount || 0),
        taxRefunded: Number(res.taxRefunded || 0),
        cashierName: res.createdBy?.name || undefined,
        approvedByName: res.approvedBy?.name || undefined,
        items,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="flex min-h-full items-end sm:items-center justify-center p-0 sm:p-4 text-center">
        <div className="relative w-full max-w-2xl bg-nx-surface rounded-t-2xl sm:rounded-2xl text-left shadow-2xl overflow-hidden transform transition-all flex flex-col max-h-[92vh] sm:max-h-[88vh]">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-nx-border bg-nx-surface-2/50 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center">
                <Receipt size={18} weight="duotone" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-sm text-nx-ink">
                    Comprobante #{sale?.invoiceNumber || "—"}
                  </h3>
                  {sale?.isVoided && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                      Anulada
                    </span>
                  )}
                  {sale && !sale.isVoided && sale.totalRefunded > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                      Con Devolución
                    </span>
                  )}
                  {sale && !sale.isVoided && sale.totalRefunded === 0 && (
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                      Completada
                    </span>
                  )}
                </div>
                {sale?.createdAt && (
                  <p className="text-xs text-nx-ink-2">
                    {formatDateTime(sale.createdAt)}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
            {isLoading && (
              <div className="py-12 text-center space-y-3">
                <div className="w-7 h-7 border-2 border-nx-ink border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-nx-ink-3 text-xs">
                  Cargando detalle de la venta...
                </p>
              </div>
            )}

            {isError && (
              <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 text-center">
                <WarningCircle
                  size={20}
                  className="mx-auto mb-1 text-red-500"
                />
                <p className="font-medium">Error al cargar la venta</p>
                <p className="text-xs text-red-500 mt-0.5">
                  {(error as any)?.response?.data?.message ||
                    "No se pudo obtener el detalle."}
                </p>
              </div>
            )}

            {sale && (
              <>
                {/* Alerta de anulación si aplica */}
                {sale.isVoided && (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/60 text-red-800 dark:text-red-200 space-y-1">
                    <p className="font-semibold text-xs flex items-center gap-1.5">
                      <WarningCircle size={15} />
                      Venta Anulada
                    </p>
                    {sale.voidReason && (
                      <p className="text-xs text-red-700 dark:text-red-300">
                        Motivo: {sale.voidReason}
                      </p>
                    )}
                    {sale.voidedAt && (
                      <p className="text-xs text-red-600 dark:text-red-300">
                        Fecha de anulación: {formatDateTime(sale.voidedAt)}
                      </p>
                    )}
                  </div>
                )}

                {/* Sección TALLER (Placa, Vehículo, Técnico, Área) */}
                {(isTallerProfile ||
                  sale.taller?.vehiculo ||
                  sale.taller?.placa) && (
                  <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                      <Wrench size={15} className="text-amber-700 dark:text-amber-300" />
                      <span>Información de Taller / Servicio</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                      <div>
                        <span className="text-xs font-medium text-amber-800/80 dark:text-amber-200 uppercase tracking-wider block">
                          Placa
                        </span>
                        <span className="font-bold text-nx-ink font-mono">
                          {sale.taller?.placa || "—"}
                        </span>
                      </div>

                      <div>
                        <span className="text-xs font-medium text-amber-800/80 dark:text-amber-200 uppercase tracking-wider block">
                          Vehículo
                        </span>
                        <span className="font-semibold text-nx-ink truncate block">
                          {sale.taller?.vehiculo || "—"}
                        </span>
                      </div>

                      <div>
                        <span className="text-xs font-medium text-amber-800/80 dark:text-amber-200 uppercase tracking-wider block">
                          Técnico / Mecánico
                        </span>
                        <span className="font-semibold text-nx-ink truncate block">
                          {sale.taller?.tecnico || "—"}
                        </span>
                      </div>

                      <div>
                        <span className="text-xs font-medium text-amber-800/80 dark:text-amber-200 uppercase tracking-wider block">
                          Bahía / Área
                        </span>
                        <span className="font-semibold text-nx-ink truncate block">
                          {sale.taller?.area || "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Cliente & Cajero */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border space-y-1">
                    <span className="text-xs font-medium text-nx-ink-3 uppercase tracking-wider block">
                      Cliente
                    </span>
                    <p className="font-semibold text-nx-ink text-xs">
                      {sale.customer?.name || "Cliente general"}
                    </p>
                    {sale.customer?.phone && (
                      <p className="text-nx-ink-2 text-xs">
                        Tel: {sale.customer.phone}
                      </p>
                    )}
                    {sale.customer?.ruc && (
                      <p className="text-nx-ink-2 text-xs">
                        RUC / Cédula: {sale.customer.ruc}
                      </p>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border space-y-1.5">
                    <span className="text-xs font-medium text-nx-ink-3 uppercase tracking-wider block">
                      Atendido por
                    </span>
                    <p className="font-semibold text-nx-ink text-xs">
                      Cajero: {sale.cashier?.name || "Cajero del sistema"}
                    </p>
                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-nx-border/70">
                      <div className="min-w-0">
                        <span className="text-xs text-nx-ink-2">Vendedor: </span>
                        <span
                          className={`text-xs font-semibold ${
                            resolvedSellerName ? "text-nx-ink" : "text-nx-ink-3"
                          }`}
                        >
                          {resolvedSellerName || "Sin vendedor"}
                        </span>
                        {resolvedSellerChangedAt && (
                          <p className="text-xs text-nx-ink-3 mt-0.5">
                            Actualizado: {formatDateTime(resolvedSellerChangedAt)}
                          </p>
                        )}
                      </div>
                      {canShowAssignSeller && (
                        <button
                          type="button"
                          data-testid="detail-assign-seller-btn"
                          onClick={() => setIsAssignSellerModalOpen(true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink transition-colors cursor-pointer shrink-0"
                        >
                          <UserCheck size={14} weight="bold" />
                          <span>
                            {resolvedSellerName
                              ? "Cambiar vendedor"
                              : "Asignar vendedor"}
                          </span>
                        </button>
                      )}
                    </div>
                    {sale.cashRegister && (
                      <p className="text-nx-ink-2 text-xs">
                        Caja #{sale.cashRegister.id.slice(0, 8)}
                      </p>
                    )}
                    <p className="text-nx-ink-2 text-xs">
                      Método principal: {sale.paymentMethod || "Efectivo"}
                    </p>
                  </div>
                </div>

                {/* Ítems de la Venta */}
                <div className="border border-nx-border rounded-xl overflow-hidden">
                  <div className="bg-nx-surface-2 px-3.5 py-2 border-b border-nx-border font-semibold text-nx-ink-2 text-xs flex justify-between">
                    <span>
                      Productos y Servicios ({sale.items?.length || 0})
                    </span>
                    <span>Subtotal</span>
                  </div>

                  <div className="divide-y divide-nx-border max-h-56 overflow-y-auto">
                    {sale.items?.map((item, idx) => {
                      const posIt = Array.isArray((posSaleData as any)?.items)
                        ? ((posSaleData as any).items.find((pi: any) => pi?.id && pi.id === item.id) ??
                          (posSaleData as any).items[idx])
                        : null;
                      const isBonusItem = Boolean((item as any).isBonus || posIt?.isBonus);
                      return (
                      <div
                        key={item.id}
                        className="p-3 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-medium text-nx-ink text-xs truncate">
                              {formatReceiptPresentationLine(
                                item.quantity,
                                item.productName,
                                (item as any).presentationName || (item as any).presentation?.name,
                              ) || item.productName}
                            </p>
                            {isBonusItem && (
                              <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                                Regalía
                              </span>
                            )}
                            {!isBonusItem && sale.taxModel === "PER_LINE" && (
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                                  item.taxable
                                    ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/60"
                                    : "bg-nx-surface-2 text-nx-ink-2"
                                }`}
                              >
                                {item.taxable ? "15% IVA" : "Exento"}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-nx-ink-2 mt-0.5 flex-wrap">
                            <span>
                              {formatQuantity(item.quantity, item.unit)} ×{" "}
                              {formatCurrency(isBonusItem ? 0 : item.unitPrice, currency)}
                            </span>
                            {!isBonusItem &&
                            item.listPrice &&
                            item.listPriceDiscount &&
                            item.listPriceDiscount > 0 ? (
                              <span className="text-nx-ink-3 line-through text-xs">
                                Etiqueta:{" "}
                                {formatCurrency(item.listPrice, currency)}
                              </span>
                            ) : null}
                            {item.returnedQty > 0 && (
                              <span className="text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.2 rounded text-xs">
                                Devuelto:{" "}
                                {formatQuantity(item.returnedQty, item.unit)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className={`font-semibold text-xs ${isBonusItem ? "text-emerald-700 dark:text-emerald-300" : "text-nx-ink"}`}>
                            {formatCurrency(isBonusItem ? 0 : item.total, currency)}
                          </span>
                        </div>
                      </div>
                    );
                    })}
                  </div>
                </div>

                {/* Resumen Financiero */}
                <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border space-y-1.5">
                  {sale.taxModel === "PER_LINE" ? (
                    <>
                      <div className="flex justify-between text-nx-ink-2">
                        <span>Precio:</span>
                        <span>
                          {formatCurrency(
                            sale.listPriceTotal && sale.listPriceTotal > 0
                              ? sale.listPriceTotal
                              : sale.subtotal,
                            currency,
                          )}
                        </span>
                      </div>

                      {sale.listDiscountTotal && sale.listDiscountTotal > 0 ? (
                        <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-medium">
                          <span>Descuento:</span>
                          <span>
                            -{formatCurrency(sale.listDiscountTotal, currency)}
                          </span>
                        </div>
                      ) : null}

                      {sale.discountAmount > 0 && (
                        <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-medium">
                          <span>Descuento adicional:</span>
                          <span>
                            -{formatCurrency(sale.discountAmount, currency)}
                          </span>
                        </div>
                      )}

                      <div className="flex justify-between text-nx-ink-2 font-medium pt-1 border-t border-nx-border">
                        <span>Subtotal antes de IVA:</span>
                        <span>
                          {formatCurrency(
                            (sale.listPriceTotal && sale.listPriceTotal > 0
                              ? sale.listPriceTotal -
                                (sale.listDiscountTotal || 0)
                              : sale.subtotal) - (sale.discountAmount || 0),
                            currency,
                          )}
                        </span>
                      </div>

                      <div className="flex justify-between text-nx-ink-2">
                        <span>IVA:</span>
                        <span>{formatCurrency(sale.taxAmount, currency)}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between text-nx-ink-2">
                        <span>Subtotal:</span>
                        <span>{formatCurrency(sale.subtotal, currency)}</span>
                      </div>

                      {sale.discountAmount > 0 && (
                        <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-medium">
                          <span>Descuento aplicado:</span>
                          <span>
                            -{formatCurrency(sale.discountAmount, currency)}
                          </span>
                        </div>
                      )}

                      {sale.taxAmount > 0 && (
                        <div className="flex justify-between text-nx-ink-2">
                          <span>Impuestos (IVA):</span>
                          <span>
                            {formatCurrency(sale.taxAmount, currency)}
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  {sale.totalRefunded > 0 && (
                    <div className="flex justify-between text-amber-700 dark:text-amber-300 font-medium">
                      <span>Total reembolsado / devuelto:</span>
                      <span>
                        -{formatCurrency(sale.totalRefunded, currency)}
                      </span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-nx-border-strong flex justify-between items-center text-sm font-bold text-nx-ink">
                    <span>Total:</span>
                    <span className="text-base text-nx-ink whitespace-nowrap tabular-nums">
                      {formatCurrency(sale.netTotal, currency)}
                    </span>
                  </div>

                  {adaptedSale?.tip &&
                    adaptedSale.tip.status !== "VOIDED" &&
                    Number(adaptedSale.tip.amountBase ?? adaptedSale.tip.amount ?? 0) > 0 && (() => {
                      const tipBase = Number(
                        adaptedSale.tip!.amountBase ?? adaptedSale.tip!.amount ?? 0,
                      );
                      const tipMethodLabel =
                        adaptedSale.tip!.paymentMethod === "TARJETA"
                          ? "Tarjeta"
                          : adaptedSale.tip!.paymentMethod === "TRANSFERENCIA"
                            ? "Transferencia"
                            : "Efectivo";
                      return (
                        <div className="pt-2 border-t border-nx-border-strong space-y-1.5">
                          <div className="flex flex-wrap justify-between items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                            <span>
                              Propina (voluntaria) · {tipMethodLabel}
                              {adaptedSale.tip!.currency === "USD"
                                ? ` (US$ ${Number(adaptedSale.tip!.amount || 0).toFixed(2)})`
                                : ""}
                            </span>
                            <span className="whitespace-nowrap tabular-nums">
                              {formatCurrency(tipBase, currency)}
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-sm font-black text-nx-ink">
                            <span>TOTAL PAGADO:</span>
                            <span className="whitespace-nowrap tabular-nums">
                              {formatCurrency(Number(sale.netTotal || 0) + tipBase, currency)}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                  <div className="flex justify-between text-xs text-nx-ink-2 pt-1">
                    <span>
                      Monto Recibido:{" "}
                      {formatCurrency(sale.amountPaid, currency)}
                    </span>
                    <span>Cambio: {formatCurrency(sale.change, currency)}</span>
                  </div>
                </div>

                {/* Notas si existen */}
                {sale.notes && (
                  <div className="p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-800/60 text-blue-900 dark:text-blue-200 text-xs">
                    <span className="font-semibold text-xs block text-blue-800 dark:text-blue-200">
                      Notas:
                    </span>
                    <p className="mt-0.5">{sale.notes}</p>
                  </div>
                )}

                {/* Acciones de Comprobante de venta */}
                <div className="p-4 bg-nx-surface-2/90 rounded-2xl border border-nx-border space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Receipt
                        size={17}
                        weight="duotone"
                        className="text-nx-ink-2"
                      />
                      <span className="text-xs font-bold text-nx-ink uppercase tracking-wide">
                        Comprobante de venta
                      </span>
                    </div>
                    {isVoided ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800/60">
                        Anulado
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                        Reimpresión
                      </span>
                    )}
                  </div>

                  {/* Botón para abrir vista previa fiel de comprobante (Ticket y Hoja Carta) */}
                  <button
                    type="button"
                    onClick={() => setIsReceiptModalOpen(true)}
                    className="w-full py-2.5 px-3 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer mb-2.5"
                  >
                    <Printer size={16} weight="bold" />
                    <span>
                      Ver e imprimir comprobante (Ticket / Hoja carta)
                    </span>
                  </button>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      disabled={isReceiptWorking}
                      className="py-2.5 px-3 rounded-xl bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong text-nx-ink font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 min-h-[44px]"
                      title="Descargar comprobante en PDF"
                    >
                      {isDownloadingPdf ? (
                        <CircleNotch
                          size={15}
                          className="animate-spin text-nx-ink-2"
                        />
                      ) : (
                        <DownloadSimple size={15} weight="bold" />
                      )}
                      <span>Descargar</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSharePdf}
                      disabled={isReceiptWorking}
                      className="py-2.5 px-3 rounded-xl bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong text-nx-ink font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 min-h-[44px]"
                      title="Compartir comprobante vía selector del dispositivo"
                    >
                      {isSharingPdf ? (
                        <CircleNotch
                          size={15}
                          className="animate-spin text-nx-ink-2"
                        />
                      ) : (
                        <ShareNetwork size={15} weight="bold" />
                      )}
                      <span>Compartir</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSendWhatsApp}
                      disabled={isReceiptWorking}
                      className="py-2.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 min-h-[44px]"
                      title="Enviar comprobante por WhatsApp"
                    >
                      {isPreparingLink ? (
                        <CircleNotch
                          size={15}
                          className="animate-spin text-emerald-600 dark:text-emerald-300"
                        />
                      ) : (
                        <WhatsappLogo
                          size={16}
                          weight="bold"
                          className="text-emerald-600 dark:text-emerald-300"
                        />
                      )}
                      <span>WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyLink}
                      disabled={isReceiptWorking}
                      className="py-2.5 px-3 rounded-xl bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border-strong text-nx-ink-2 font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 min-h-[44px]"
                      title="Copiar enlace público de 90 días"
                    >
                      {isPreparingLink ? (
                        <CircleNotch
                          size={15}
                          className="animate-spin text-nx-ink-2"
                        />
                      ) : copiedLink ? (
                        <Check
                          size={15}
                          weight="bold"
                          className="text-emerald-600 dark:text-emerald-300"
                        />
                      ) : (
                        <LinkSimple
                          size={15}
                          weight="bold"
                          className="text-nx-ink-2"
                        />
                      )}
                      <span>{copiedLink ? "Copiado" : "Copiar link"}</span>
                    </button>
                  </div>

                  {receiptStatusMessage && (
                    <div className="p-2 rounded-xl bg-nx-surface border border-nx-border-strong text-xs font-medium text-nx-ink-2 animate-in fade-in duration-150">
                      {receiptStatusMessage}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Footer con acciones */}
          <div className="px-5 py-3 border-t border-nx-border bg-nx-surface-2/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              {sale && !sale.isVoided && canVoidOrReturn && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsCancelModalOpen(true)}
                    className="h-11 px-4 rounded-xl text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/60 border border-rose-200/60 dark:border-rose-800/60 font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowCounterClockwise size={16} weight="bold" />
                    <span>Anular comprobante</span>
                  </button>

                  {(!sale.totalRefunded ||
                    sale.totalRefunded < sale.netTotal) && (
                    <button
                      type="button"
                      onClick={() => setIsReturnModalOpen(true)}
                      className="h-11 px-4 rounded-xl text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 border border-amber-200/60 dark:border-amber-800/60 font-semibold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowUUpLeft size={16} weight="bold" />
                      <span>Devolver venta</span>
                    </button>
                  )}
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="h-11 px-5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-xl text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>

      {/* Modal de Anulación */}
      <CancelSaleModal
        isOpen={isCancelModalOpen}
        sale={
          sale
            ? {
                id: sale.id,
                invoiceNumber: sale.invoiceNumber,
                netTotal: sale.netTotal,
                amountPaid: sale.amountPaid,
                customer: sale.customer
                  ? { name: sale.customer.name || undefined }
                  : null,
                customerName: sale.customer?.name || undefined,
              }
            : null
        }
        onClose={() => setIsCancelModalOpen(false)}
        onSuccess={handleVoidSuccess}
        currency={currency}
      />

      {/* Modal de Devolución */}
      <ReturnSaleModal
        isOpen={isReturnModalOpen}
        sale={
          sale
            ? {
                id: sale.id,
                invoiceNumber: sale.invoiceNumber,
                createdAt: sale.createdAt,
                paymentMethod: sale.paymentMethod || undefined,
                payments: sale.payments,
                customer: sale.customer
                  ? {
                      name: sale.customer.name || undefined,
                      phone: sale.customer.phone || undefined,
                    }
                  : null,
                customerName: sale.customer?.name || undefined,
                customerPhone: sale.customer?.phone || undefined,
                items: sale.items?.map((it: any) => ({
                  id: it.id,
                  productId: it.productId,
                  productName: it.productName,
                  quantity: it.quantity,
                  returnedQty: it.returnedQty,
                  unitPrice: it.unitPrice,
                  total: it.total,
                })),
              }
            : null
        }
        onClose={() => setIsReturnModalOpen(false)}
        onSuccess={handleReturnSuccess}
        currency={currency}
      />

      {/* Modal de Comprobante de Devolución */}
      <ReturnReceiptModal
        isOpen={Boolean(returnReceiptData)}
        onClose={() => setReturnReceiptData(null)}
        returnData={returnReceiptData}
        customerPhone={sale?.customer?.phone}
      />

      {/* Modal de Asignar Vendedor (371c) */}
      <AssignSaleSellerModal
        isOpen={isAssignSellerModalOpen}
        sale={
          sale
            ? {
                id: sale.id,
                invoiceNumber: sale.invoiceNumber,
                sellerId: resolvedSellerId,
                sellerName: resolvedSellerName,
              }
            : null
        }
        sellerOptions={resolvedSellerOptions}
        onClose={() => setIsAssignSellerModalOpen(false)}
      />

      {/* Modal de Comprobante de Venta (Ticket y Hoja Carta) */}
      {adaptedSale && (
        <ReceiptModal
          isOpen={isReceiptModalOpen}
          onClose={() => setIsReceiptModalOpen(false)}
          sale={adaptedSale}
          businessInfo={businessInfo}
          cashierName={sale?.cashier?.name}
          isReprint={!isVoided}
          onPrintRecorded={() =>
            queryClient.invalidateQueries({
              queryKey: ["backofficeSaleDetail", saleId],
            })
          }
        />
      )}
    </div>
  );
};
