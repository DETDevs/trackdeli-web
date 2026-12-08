import React, { useState } from 'react';
import {
  CheckCircle,
  WhatsappLogo,
  ShareNetwork,
  ArrowLeft,
  WarningCircle,
  CircleNotch,
  FilePdf,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import type { PreventaOrder } from 'api-client';
import {
  formatCordobas,
  formatHumanDateYmd,
  formatPaymentCondition,
} from '../../utils/preventaFormatters';
import {
  buildPreorderWhatsAppUrl,
  ensurePreorderShareLink,
  sharePreorderPdfFile,
  type PreorderReceiptBusinessInfo,
} from '../../utils/preorderReceiptHtml';
import { PreorderPdfPreviewModal } from './PreorderPdfPreviewModal';

interface PreorderSuccessViewProps {
  order: PreventaOrder;
  business?: PreorderReceiptBusinessInfo | null;
  customerRuc?: string | null;
  wasEdited?: boolean;
  onBackToRoute: () => void;
}

export const PreorderSuccessView: React.FC<PreorderSuccessViewProps> = ({
  order,
  business,
  customerRuc,
  wasEdited = false,
  onBackToRoute,
}) => {
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState(false);
  const [isSharingPdf, setIsSharingPdf] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  const warnings = Array.isArray(order.warnings)
    ? order.warnings
    : Array.isArray(order.creditWarningSnapshot)
      ? order.creditWarningSnapshot
      : [];

  const handleSendWhatsApp = async () => {
    setIsSendingWhatsApp(true);
    let urlToAttach = shareUrl;
    if (!urlToAttach) {
      try {
        const res = await ensurePreorderShareLink(order, business, { customerRuc });
        urlToAttach = res.url;
        setShareUrl(res.url);
      } catch {
        // Si el almacenamiento de enlaces no está disponible en local, enviamos el resumen completo sin bloquear
      }
    }
    setIsSendingWhatsApp(false);
    const waUrl = buildPreorderWhatsAppUrl(order, business?.name, urlToAttach);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSharePdf = async () => {
    setIsSharingPdf(true);
    try {
      const res = await sharePreorderPdfFile(order, business, { customerRuc });
      if (res.downloaded) {
        toast.success('PDF descargado');
      }
    } catch {
      toast.error('No se pudo preparar el PDF.');
    } finally {
      setIsSharingPdf(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-nx-bg flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-nx-surface rounded-3xl border border-nx-border-strong p-5 space-y-5 shadow-xs">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
            <CheckCircle size={32} weight="fill" />
          </div>
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {wasEdited ? 'Pedido actualizado' : 'Pedido levantado'}
          </p>
          <h1 className="text-2xl font-bold text-nx-ink tracking-tight">{order.orderNumber}</h1>
          {order.customer?.name && (
            <p className="text-sm font-medium text-nx-ink-2">{order.customer.name}</p>
          )}
        </div>

        {/* Resumen del pedido */}
        <div className="bg-nx-surface-2 rounded-2xl border border-nx-border p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-nx-ink-2">Total estimado</span>
            <span className="text-base font-bold text-nx-ink">
              {formatCordobas(order.total)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-nx-ink-2">Fecha de entrega</span>
            <span className="font-semibold text-nx-ink">
              {formatHumanDateYmd(order.deliveryDate)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-nx-ink-2">Condición</span>
            <span className="font-semibold text-nx-ink">
              {formatPaymentCondition(order.paymentCondition)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-nx-ink-2">Productos</span>
            <span className="font-semibold text-nx-ink">
              {order.items.length} {order.items.length === 1 ? 'línea' : 'líneas'}
            </span>
          </div>
        </div>

        {/* Advertencias de crédito (WARN) */}
        {warnings.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-1.5">
            {warnings.map((w, idx) => (
              <div key={`${w.code}-${idx}`} className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                <WarningCircle size={16} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <span className="font-medium leading-snug">
                  Ojo: {w.message.charAt(0).toLowerCase() + w.message.slice(1)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Botones de compartir y volver (>= 44 px táctiles) */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isSendingWhatsApp}
            onClick={handleSendWhatsApp}
            className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSendingWhatsApp ? (
              <CircleNotch size={18} className="animate-spin" />
            ) : (
              <WhatsappLogo size={20} weight="fill" />
            )}
            <span>Enviar por WhatsApp</span>
          </button>

          <button
            type="button"
            disabled={isSharingPdf}
            onClick={handleSharePdf}
            className="w-full min-h-[48px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 disabled:opacity-50 text-nx-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSharingPdf ? (
              <CircleNotch size={16} className="animate-spin" />
            ) : (
              <ShareNetwork size={18} weight="bold" />
            )}
            <span>Compartir PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setIsPreviewOpen(true)}
            className="w-full min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface-2 hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <FilePdf size={16} />
            <span>Ver documento del pedido</span>
          </button>

          <button
            type="button"
            onClick={onBackToRoute}
            className="w-full min-h-[48px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft size={16} weight="bold" />
            <span>Volver a mi ruta</span>
          </button>
        </div>
      </div>

      <PreorderPdfPreviewModal
        isOpen={isPreviewOpen}
        order={order}
        business={business}
        customerRuc={customerRuc}
        onClose={() => setIsPreviewOpen(false)}
      />
    </div>
  );
};
