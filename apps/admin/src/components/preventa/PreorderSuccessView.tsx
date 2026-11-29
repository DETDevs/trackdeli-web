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
    <div className="min-h-[100dvh] bg-[#FAFAFA] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-gray-200 p-5 space-y-5 shadow-xs">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle size={32} weight="fill" />
          </div>
          <p className="text-xs font-semibold text-emerald-700">
            {wasEdited ? 'Pedido actualizado' : 'Pedido levantado'}
          </p>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">{order.orderNumber}</h1>
          {order.customer?.name && (
            <p className="text-sm font-medium text-gray-700">{order.customer.name}</p>
          )}
        </div>

        {/* Resumen del pedido */}
        <div className="bg-gray-50 rounded-2xl border border-gray-200/80 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-500">Total estimado</span>
            <span className="text-base font-bold text-gray-900">
              {formatCordobas(order.total)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-500">Fecha de entrega</span>
            <span className="font-semibold text-gray-900">
              {formatHumanDateYmd(order.deliveryDate)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-500">Condición</span>
            <span className="font-semibold text-gray-900">
              {formatPaymentCondition(order.paymentCondition)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-500">Productos</span>
            <span className="font-semibold text-gray-900">
              {order.items.length} {order.items.length === 1 ? 'línea' : 'líneas'}
            </span>
          </div>
        </div>

        {/* Advertencias de crédito (WARN) */}
        {warnings.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5">
            {warnings.map((w, idx) => (
              <div key={`${w.code}-${idx}`} className="flex items-start gap-2 text-xs text-amber-900">
                <WarningCircle size={16} weight="fill" className="text-amber-600 shrink-0 mt-0.5" />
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
            className="w-full min-h-[48px] px-4 rounded-xl border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-900 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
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
            className="w-full min-h-[44px] px-4 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-800 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <FilePdf size={16} />
            <span>Ver documento del pedido</span>
          </button>

          <button
            type="button"
            onClick={onBackToRoute}
            className="w-full min-h-[48px] px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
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
