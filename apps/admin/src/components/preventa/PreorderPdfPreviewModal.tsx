import React, { useMemo, useState } from 'react';
import { X, ShareNetwork, DownloadSimple, CircleNotch } from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import type { PreventaOrder } from 'api-client';
import { generateReceiptHtml } from '../../utils/receiptHtml';
import {
  generatePreorderPdfBlob,
  sharePreorderPdfFile,
  type PreorderReceiptBusinessInfo,
} from '../../utils/preorderReceiptHtml';

interface PreorderPdfPreviewModalProps {
  isOpen: boolean;
  order: PreventaOrder | null;
  business?: PreorderReceiptBusinessInfo | null;
  customerRuc?: string | null;
  onClose: () => void;
}

export const PreorderPdfPreviewModal: React.FC<PreorderPdfPreviewModalProps> = ({
  isOpen,
  order,
  business,
  customerRuc,
  onClose,
}) => {
  const [isSharing, setIsSharing] = useState(false);

  const htmlDoc = useMemo(() => {
    if (!order) return '';
    return generateReceiptHtml(order, business, undefined, null, {
      mode: 'preorder',
      preorder: order,
      preorderCustomerRuc: customerRuc,
    });
  }, [order, business, customerRuc]);

  if (!isOpen || !order) return null;

  const handleSharePdf = async () => {
    setIsSharing(true);
    try {
      const res = await sharePreorderPdfFile(order, business, { customerRuc });
      if (res.downloaded) {
        toast.success('PDF descargado');
      }
    } catch {
      toast.error('No se pudo generar el PDF.');
    } finally {
      setIsSharing(false);
    }
  };

  const handleDownloadPdf = () => {
    try {
      const { blob, fileName } = generatePreorderPdfBlob(order, business, { customerRuc });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('PDF descargado');
    } catch {
      toast.error('No se pudo descargar el PDF.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`PDF del pedido ${order.orderNumber}`}
    >
      <div className="bg-nx-surface w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 border-b border-nx-border flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-nx-ink truncate">
              Pedido {order.orderNumber}
            </h2>
            <p className="text-xs text-nx-ink-2">Vista del documento PDF</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista PDF"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 bg-nx-surface-2 overflow-hidden p-3 flex justify-center">
          <div
            data-print-light="true"
            className="paper-surface w-full h-full bg-white rounded-lg overflow-hidden border border-gray-200"
          >
            <iframe
              title={`Pedido ${order.orderNumber}`}
              srcDoc={htmlDoc}
              className="w-full h-full border-0 bg-white"
            />
          </div>
        </div>

        <div className="p-3.5 border-t border-nx-border bg-nx-surface grid grid-cols-2 gap-2 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="min-h-[44px] px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <DownloadSimple size={16} weight="bold" />
            <span>Descargar PDF</span>
          </button>
          <button
            type="button"
            disabled={isSharing}
            onClick={handleSharePdf}
            className="min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-50 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {isSharing ? (
              <CircleNotch size={15} className="animate-spin" />
            ) : (
              <ShareNetwork size={16} weight="bold" />
            )}
            <span>Compartir PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
