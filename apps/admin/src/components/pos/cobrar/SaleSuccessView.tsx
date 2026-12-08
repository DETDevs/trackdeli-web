import React, { useState } from 'react';
import {
  CheckCircle,
  Plus,
  ShareNetwork,
  DownloadSimple,
  WhatsappLogo,
  CircleNotch,
  LinkSimple,
  Check,
  Printer,
} from '@phosphor-icons/react';
import { type SaleResponse } from 'api-client';
import { formatCurrency } from '../../../utils/formatters';
import { formatManaguaDateTime } from '../../../utils/dateManagua';
import {
  shareOrFallbackReceipt,
  downloadReceiptPdf,
  ensureReceiptLink,
  buildWhatsAppReceiptMessage,
  buildWhatsAppUrl,
  type ReceiptBusinessInfo,
} from '../../../utils/receiptPdf';
import { ReceiptModal } from '../ReceiptModal';

interface SaleSuccessViewProps {
  sale: SaleResponse;
  businessInfo?: ReceiptBusinessInfo;
  cashierName?: string;
  onNewSale: () => void;
  primaryActionLabel?: string;
}

export const SaleSuccessView: React.FC<SaleSuccessViewProps> = ({
  sale,
  businessInfo,
  cashierName,
  onNewSale,
  primaryActionLabel,
}) => {
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  // whatsapp fallback handled directly
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isPreparingLink, setIsPreparingLink] = useState(false);

  const methodLabel: Record<string, string> = {
    EFECTIVO: 'Efectivo',
    TARJETA: 'Tarjeta',
    TRANSFERENCIA: 'Transferencia',
    CREDITO: 'Crédito',
    MIXTO: 'Pago mixto',
  };

  const isDelivery = sale.channel === 'DOMICILIO';
  const deliveryFee = isDelivery ? Number(sale.deliveryFee ?? 0) : 0;
  const isPerLine =
    sale.taxModel === 'PER_LINE' ||
    (sale.items || []).some((it: any) => it.taxable !== undefined && it.taxable !== null);
  const rawListPriceTotal = Number((sale as any).listPriceTotal || 0);
  const listPriceTotal =
    isDelivery && deliveryFee > 0 && rawListPriceTotal >= deliveryFee
      ? Math.round((rawListPriceTotal - deliveryFee) * 100) / 100
      : rawListPriceTotal;
  const listDiscountTotal = Number((sale as any).listDiscountTotal || 0);
  const promoDiscountTotal = Number((sale as any).promoDiscountTotal || 0);
  const discountManual = Number(sale.discountAmount || 0);
  const taxAmount = Number(sale.taxAmount || 0);
  const total = Number(sale.total || 0);
  const productsSubtotal =
    isDelivery && deliveryFee > 0
      ? Math.max(0, Math.round((Number(sale.subtotal || 0) - deliveryFee) * 100) / 100)
      : Number(sale.subtotal || 0);
  const rawSubtotalBeforeTax =
    (sale as any).subtotalBeforeTax != null
      ? Number((sale as any).subtotalBeforeTax)
      : Math.max(0, Number(sale.subtotal || 0) - discountManual);
  const subtotalBeforeTax =
    isDelivery && deliveryFee > 0
      ? Math.max(0, Math.round((rawSubtotalBeforeTax - deliveryFee) * 100) / 100)
      : rawSubtotalBeforeTax;
  const hasTaxable = taxAmount > 0 || (sale.items || []).some((it: any) => Boolean(it.taxable));
  const hasListDiscount = listDiscountTotal > 0 && listPriceTotal > 0;
  const listDiscountPct = hasListDiscount ? Math.round((listDiscountTotal / listPriceTotal) * 100) : 0;

  const creditAccount = (sale as any).creditAccount;
  const isCredit = sale.paymentMethod === 'CREDITO' || Boolean(creditAccount);
  const installments = creditAccount?.installments || [];

  const handleShareReceipt = async () => {
    setIsSharing(true);
    setStatusMessage(null);
    try {
      const result = await shareOrFallbackReceipt(sale, businessInfo, cashierName);
      if (result.shared) {
        setStatusMessage('¡Recibo compartido exitosamente!');
      } else if (result.downloaded) {
        setStatusMessage('Recibo descargado en tu dispositivo.');
        // whatsapp option available
      }
    } catch {
      setStatusMessage('Ocurrió un error al procesar el recibo.');
    } finally {
      setIsSharing(false);
    }
  };

  const handleDownloadReceipt = async () => {
    setIsDownloading(true);
    setStatusMessage(null);
    try {
      await downloadReceiptPdf(sale, businessInfo, cashierName);
      setStatusMessage('Recibo descargado (recibo-' + (sale.invoiceNumber || sale.id.slice(-6).toUpperCase()) + '.pdf)');
      // whatsapp option available
    } catch {
      setStatusMessage('Ocurrió un error al descargar el PDF.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleSendWhatsApp = async () => {
    if (isPreparingLink || isSharing || isDownloading) return;
    setIsPreparingLink(true);
    setStatusMessage('Preparando enlace para WhatsApp...');
    try {
      const publicUrl = await ensureReceiptLink(sale, businessInfo, cashierName);
      const message = buildWhatsAppReceiptMessage(sale, businessInfo?.name || 'NEXOL POS', publicUrl);
      const waUrl = buildWhatsAppUrl(sale.customerPhone, message);
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      setStatusMessage('WhatsApp abierto con el enlace al comprobante digital.');
    } catch (err: any) {
      setStatusMessage(err.message || 'No se pudo generar el comprobante para WhatsApp.');
    } finally {
      setIsPreparingLink(false);
    }
  };

  const handleCopyPublicLink = async () => {
    if (isPreparingLink || isSharing || isDownloading) return;
    setIsPreparingLink(true);
    setStatusMessage('Preparando enlace digital...');
    try {
      const publicUrl = await ensureReceiptLink(sale, businessInfo, cashierName);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(publicUrl);
        setCopiedLink(true);
        setStatusMessage('Enlace copiado al portapapeles. Funciona por 90 días.');
        setTimeout(() => setCopiedLink(false), 3500);
      } else {
        setStatusMessage(`Enlace público: ${publicUrl} (funciona por 90 días)`);
      }
    } catch (err: any) {
      setStatusMessage(err.message || 'No se pudo generar el enlace del comprobante.');
    } finally {
      setIsPreparingLink(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-6 px-4 select-none animate-in zoom-in-95 duration-200">
      <div className="bg-nx-surface rounded-3xl border border-nx-border p-6 sm:p-8 text-center shadow-xl shadow-gray-200/40 space-y-5">
        {/* Success Icon */}
        <div className="relative inline-flex items-center justify-center mx-auto">
          <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-3xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-300 shadow-sm">
            <CheckCircle size={44} weight="fill" />
          </div>
        </div>

        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100/70 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 uppercase tracking-wider mb-2">
            Venta Registrada
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-nx-ink tracking-tight">
            ¡Cobro completado!
          </h2>
          <p className="text-xs text-nx-ink-2 mt-1">
            Comprobante:{' '}
            <span className="font-mono font-bold text-nx-ink">
              {sale.invoiceNumber || sale.id.slice(-6).toUpperCase()}
            </span>
          </p>
        </div>

        {/* Resumen de cobro */}
        <div className="bg-nx-surface-2/90 border border-nx-border rounded-2xl p-4 text-left space-y-2.5 text-xs">
          <div className="flex justify-between items-center text-nx-ink-2">
            <span>Fecha y hora</span>
            <span className="font-medium text-nx-ink">
              {formatManaguaDateTime(sale.createdAt || new Date())}
            </span>
          </div>

          <div className="flex justify-between items-center text-nx-ink-2">
            <span>Cliente</span>
            <span className="font-semibold text-nx-ink">
              {sale.customerName || 'Consumidor final'}
            </span>
          </div>

          {isDelivery && (
            <>
              <div className="flex justify-between items-center text-nx-ink-2">
                <span>Canal</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-bold text-xs">
                  A domicilio
                </span>
              </div>
              {sale.deliveryAddress && (
                <div className="flex justify-between items-start gap-3 text-nx-ink-2">
                  <span className="shrink-0">Dirección</span>
                  <div className="text-right">
                    <span className="font-semibold text-nx-ink block">{sale.deliveryAddress}</span>
                    {sale.deliveryReference && (
                      <span className="text-xs text-nx-ink-2 block">
                        Ref: {sale.deliveryReference}
                      </span>
                    )}
                  </div>
                </div>
              )}
              {sale.deliveryDriverName && (
                <div className="flex justify-between items-center text-nx-ink-2">
                  <span>Repartidor</span>
                  <span className="font-semibold text-nx-ink">{sale.deliveryDriverName}</span>
                </div>
              )}
            </>
          )}

          <div className="flex justify-between items-center text-nx-ink-2">
            <span>Forma de cobro</span>
            <span className="font-bold text-nx-ink">
              {methodLabel[sale.paymentMethod] || sale.paymentMethod || 'Efectivo'}
            </span>
          </div>

          {/* Desglose de pagos si existen líneas detalladas */}
          {sale.payments && sale.payments.length > 0 && (
            <div className="pt-2 border-t border-nx-border space-y-1.5">
              <span className="text-xs font-bold text-nx-ink-2 uppercase block">
                Detalle de pagos recibidos:
              </span>
              {sale.payments.map((p, idx) => (
                <div key={idx} className="flex justify-between items-center bg-nx-surface p-2 rounded-lg border border-nx-border">
                  <div className="min-w-0">
                    <span className="font-bold text-nx-ink block">
                      {methodLabel[p.method] || p.method}
                      {p.currency === 'USD' ? ' (US$)' : ''}
                    </span>
                    {p.reference && (
                      <span className="text-xs text-nx-ink-2 block truncate">
                        Ref: {p.reference}
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-nx-ink block">
                      {p.currency === 'USD' ? `US$ ${Number(p.amount).toFixed(2)}` : formatCurrency(p.amount)}
                    </span>
                    {p.currency === 'USD' && p.exchangeRate && (
                      <span className="text-xs text-nx-ink-2 block">
                        Tasa: C$ {Number(p.exchangeRate).toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Vuelto / Cambio */}
          {sale.change != null && Number(sale.change) > 0 && (
            <div className="flex justify-between items-center text-emerald-800 dark:text-emerald-200 font-bold bg-emerald-100/60 dark:bg-emerald-950/60 p-2 rounded-xl">
              <span>Cambio / Vuelto entregado</span>
              <span className="text-sm font-black">{formatCurrency(sale.change)}</span>
            </div>
          )}

          {/* Información del plan de crédito */}
          {isCredit && (
            <div className="pt-2 border-t border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/40 p-3 rounded-xl space-y-2">
              <div className="flex justify-between items-center text-emerald-950 dark:text-emerald-200 font-bold">
                <span>Saldo adeudado:</span>
                <span className="text-sm font-black text-emerald-900 dark:text-emerald-200">
                  {creditAccount?.balance != null ? formatCurrency(creditAccount.balance) : formatCurrency(total)}
                </span>
              </div>

              {installments.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-emerald-200/60 dark:border-emerald-800/60">
                  <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 uppercase block">
                    Plan de pagos ({installments.length} cuotas):
                  </span>
                  <div className="max-h-28 overflow-y-auto space-y-1 divide-y divide-emerald-100 dark:divide-emerald-900/50 text-xs">
                    {installments.map((inst: any) => {
                      const dueDateStr = inst.dueDate ? String(inst.dueDate).substring(0, 10) : '';
                      return (
                        <div key={inst.installmentNumber} className="flex justify-between items-center py-1">
                          <span className="text-emerald-950 dark:text-emerald-200">
                            Cuota {inst.installmentNumber} ({dueDateStr})
                          </span>
                          <span className="font-bold text-emerald-900 dark:text-emerald-200">
                            {formatCurrency(inst.amount)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Desglose financiero */}
          <div className="pt-2 border-t border-nx-border space-y-1.5">
            {hasListDiscount ? (
              <>
                <div className="flex justify-between text-nx-ink-2">
                  <span>Precio</span>
                  <span className="font-semibold text-nx-ink">{formatCurrency(listPriceTotal)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-medium">
                  <span>Descuento ({listDiscountPct}%)</span>
                  <span>-{formatCurrency(listDiscountTotal)}</span>
                </div>
                {discountManual > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-medium">
                    <span>Descuento adicional</span>
                    <span>-{formatCurrency(discountManual)}</span>
                  </div>
                )}
                {promoDiscountTotal > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-300 font-medium">
                    <span>Ahorro en promociones</span>
                    <span>-{formatCurrency(promoDiscountTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-nx-ink-2 font-medium pt-1 border-t border-nx-border">
                  <span>Subtotal antes de IVA</span>
                  <span className="whitespace-nowrap tabular-nums shrink-0">{formatCurrency(subtotalBeforeTax)}</span>
                </div>
                {hasTaxable && (
                  <div className="flex justify-between gap-2 text-nx-ink-2">
                    <span>IVA 15 %</span>
                    <span className="whitespace-nowrap tabular-nums shrink-0">{formatCurrency(taxAmount)}</span>
                  </div>
                )}
                {isDelivery && (
                  <div className="flex justify-between gap-2 text-nx-ink-2 font-medium">
                    <span>Envío</span>
                    <span className="font-semibold text-nx-ink whitespace-nowrap tabular-nums shrink-0">
                      {formatCurrency(deliveryFee)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-nx-border-strong flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                  <span className="text-xs sm:text-sm font-bold text-nx-ink">
                    {hasTaxable ? 'TOTAL A PAGAR (con IVA)' : 'Total cobrado'}
                  </span>
                  <span className="text-xl font-black text-emerald-800 dark:text-emerald-200 whitespace-nowrap tabular-nums shrink-0">
                    {formatCurrency(total)}
                  </span>
                </div>
              </>
            ) : isPerLine || hasTaxable ? (
              <>
                <div className="flex justify-between gap-2 text-nx-ink-2">
                  <span>Subtotal</span>
                  <span className="font-semibold text-nx-ink whitespace-nowrap tabular-nums shrink-0">{formatCurrency(productsSubtotal)}</span>
                </div>
                {discountManual > 0 && (
                  <div className="flex justify-between gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
                    <span>Descuento</span>
                    <span className="whitespace-nowrap tabular-nums shrink-0">-{formatCurrency(discountManual)}</span>
                  </div>
                )}
                {promoDiscountTotal > 0 && (
                  <div className="flex justify-between gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
                    <span>Ahorro en promociones</span>
                    <span className="whitespace-nowrap tabular-nums shrink-0">-{formatCurrency(promoDiscountTotal)}</span>
                  </div>
                )}
                {hasTaxable && (
                  <>
                    <div className="flex justify-between gap-2 text-nx-ink-2 font-medium pt-1 border-t border-nx-border">
                      <span>Subtotal antes de IVA</span>
                      <span className="whitespace-nowrap tabular-nums shrink-0">{formatCurrency(subtotalBeforeTax)}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-nx-ink-2">
                      <span>IVA 15 %</span>
                      <span className="whitespace-nowrap tabular-nums shrink-0">{formatCurrency(taxAmount)}</span>
                    </div>
                  </>
                )}
                {isDelivery && (
                  <div className="flex justify-between gap-2 text-nx-ink-2 font-medium">
                    <span>Envío</span>
                    <span className="font-semibold text-nx-ink whitespace-nowrap tabular-nums shrink-0">
                      {formatCurrency(deliveryFee)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-nx-border-strong flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                  <span className="text-xs sm:text-sm font-bold text-nx-ink">
                    {hasTaxable ? 'TOTAL A PAGAR (con IVA)' : 'Total cobrado'}
                  </span>
                  <span className="text-xl font-black text-emerald-800 dark:text-emerald-200 whitespace-nowrap tabular-nums shrink-0">
                    {formatCurrency(total)}
                  </span>
                </div>
              </>
            ) : (
              <>
                {isDelivery && (
                  <div className="flex justify-between gap-2 text-nx-ink-2">
                    <span>Subtotal</span>
                    <span className="font-semibold text-nx-ink whitespace-nowrap tabular-nums shrink-0">
                      {formatCurrency(productsSubtotal)}
                    </span>
                  </div>
                )}
                {discountManual > 0 && (
                  <div className="flex justify-between gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
                    <span>Descuento</span>
                    <span className="whitespace-nowrap tabular-nums shrink-0">-{formatCurrency(discountManual)}</span>
                  </div>
                )}
                {promoDiscountTotal > 0 && (
                  <div className="flex justify-between gap-2 text-emerald-700 dark:text-emerald-300 font-medium">
                    <span>Ahorro en promociones</span>
                    <span className="whitespace-nowrap tabular-nums shrink-0">-{formatCurrency(promoDiscountTotal)}</span>
                  </div>
                )}
                {isDelivery && (
                  <div className="flex justify-between gap-2 text-nx-ink-2 font-medium">
                    <span>Envío</span>
                    <span className="font-semibold text-nx-ink whitespace-nowrap tabular-nums shrink-0">
                      {formatCurrency(deliveryFee)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-nx-border-strong flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                  <span className="text-xs sm:text-sm font-bold text-nx-ink">Total cobrado</span>
                  <span className="text-xl font-black text-emerald-800 dark:text-emerald-200 whitespace-nowrap tabular-nums shrink-0">
                    {formatCurrency(total)}
                  </span>
                </div>
              </>
            )}
            {sale.tip &&
              sale.tip.status !== 'VOIDED' &&
              Number(sale.tip.amountBase ?? sale.tip.amount ?? 0) > 0 && (() => {
                const tipBase = Number(sale.tip!.amountBase ?? sale.tip!.amount ?? 0);
                const tipMethodLabel =
                  sale.tip!.paymentMethod === 'TARJETA'
                    ? 'Tarjeta'
                    : sale.tip!.paymentMethod === 'TRANSFERENCIA'
                      ? 'Transferencia'
                      : 'Efectivo';
                return (
                  <div className="pt-2 border-t border-nx-border-strong space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-amber-800 dark:text-amber-200 font-semibold">
                      <span>
                        Propina (voluntaria) · {tipMethodLabel}
                        {sale.tip!.currency === 'USD'
                          ? ` (US$ ${Number(sale.tip!.amount || 0).toFixed(2)})`
                          : ''}
                      </span>
                      <span className="whitespace-nowrap tabular-nums shrink-0">
                        {formatCurrency(tipBase)}
                      </span>
                    </div>
                    <div className="pt-1.5 border-t border-nx-border-strong flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                      <span className="text-xs sm:text-sm font-black text-nx-ink">
                        TOTAL PAGADO
                      </span>
                      <span className="text-xl font-black text-nx-ink whitespace-nowrap tabular-nums shrink-0">
                        {formatCurrency(total + tipBase)}
                      </span>
                    </div>
                  </div>
                );
              })()}
          </div>
        </div>

        {/* Notificación de estado */}
        {statusMessage && (
          <div className="p-2.5 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-xs font-semibold text-nx-ink-2 animate-in fade-in duration-150">
            {statusMessage}
          </div>
        )}

        {/* Acciones de Recibo y Comprobante */}
        <div className="space-y-2.5 pt-1">
          {/* Botón principal: Ver e imprimir comprobante (Modal fiel con Ticket y Carta) */}
          <button
            type="button"
            onClick={() => setIsReceiptModalOpen(true)}
            className="w-full py-3.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs sm:text-sm rounded-2xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-98 min-h-[48px]"
          >
            <Printer size={18} weight="bold" />
            <span>Ver e imprimir comprobante (Ticket / Carta)</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleShareReceipt}
              disabled={isSharing || isDownloading}
              className="w-full h-full py-2.5 px-2.5 bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong text-nx-ink font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-98 disabled:opacity-50 min-h-[44px] text-center leading-tight"
              title="Compartir recibo PDF vía WhatsApp o el selector del sistema"
            >
              {isSharing ? (
                <CircleNotch size={16} className="animate-spin shrink-0" />
              ) : (
                <ShareNetwork size={16} weight="bold" className="shrink-0" />
              )}
              <span>Compartir</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadReceipt}
              disabled={isSharing || isDownloading}
              className="w-full h-full py-2.5 px-2.5 bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong text-nx-ink font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs active:scale-98 disabled:opacity-50 min-h-[44px] text-center leading-tight"
              title="Descargar archivo PDF"
            >
              {isDownloading ? (
                <CircleNotch size={16} className="animate-spin shrink-0" />
              ) : (
                <DownloadSimple size={16} weight="bold" className="shrink-0" />
              )}
              <span>Descargar PDF</span>
            </button>

            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={isPreparingLink || isSharing || isDownloading}
              className="w-full h-full py-2.5 px-2.5 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs min-h-[44px] disabled:opacity-50 text-center leading-tight"
            >
              {isPreparingLink ? (
                <CircleNotch size={17} className="animate-spin text-emerald-600 dark:text-emerald-300 shrink-0" />
              ) : (
                <WhatsappLogo size={17} weight="bold" className="text-emerald-600 dark:text-emerald-300 shrink-0" />
              )}
              <span>{isPreparingLink ? 'Preparando...' : 'WhatsApp'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyPublicLink}
              disabled={isPreparingLink || isSharing || isDownloading}
              className="w-full h-full py-2.5 px-2.5 bg-nx-surface-2 hover:bg-nx-surface-2 border border-nx-border-strong text-nx-ink-2 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs min-h-[44px] disabled:opacity-50 text-center leading-tight"
            >
              {isPreparingLink ? (
                <CircleNotch size={16} className="animate-spin text-nx-ink-2 shrink-0" />
              ) : copiedLink ? (
                <Check size={16} weight="bold" className="text-emerald-600 dark:text-emerald-300 shrink-0" />
              ) : (
                <LinkSimple size={16} weight="bold" className="text-nx-ink-2 shrink-0" />
              )}
              <span>{isPreparingLink ? 'Preparando...' : copiedLink ? '¡Copiado!' : 'Copiar enlace'}</span>
            </button>
          </div>

          {/* Acción principal */}
          <button
            type="button"
            onClick={onNewSale}
            className="w-full py-3.5 px-4 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink font-bold text-xs sm:text-sm rounded-2xl transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-98 min-h-[48px] mt-2"
          >
            <Plus size={18} weight="bold" />
            <span>{primaryActionLabel || 'Nueva venta'}</span>
          </button>
        </div>
      </div>

      {/* Modal de Comprobante (Ticket térmico y Hoja Carta con vista previa y diálogo de impresión) */}
      <ReceiptModal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        sale={sale}
        businessInfo={businessInfo}
        cashierName={cashierName}
        isReprint={false}
      />
    </div>
  );
};
