import React, { useState } from 'react';
import {
  X,
  ShareNetwork,
  DownloadSimple,
  WhatsappLogo,
  CheckCircle,
} from '@phosphor-icons/react';
import {
  type CreditAbonoPrintData,
  downloadAbonoReceiptPdf,
  shareOrFallbackAbonoReceipt,
  getWhatsAppAbonoSummaryUrl,
  type ReceiptBusinessInfo,
} from '../../utils/receiptPdf';
import { formatCurrency } from '../../utils/formatters';

interface CreditPaymentReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  abonoData: CreditAbonoPrintData | null;
  businessInfo?: ReceiptBusinessInfo;
  currency?: string;
}

export const CreditPaymentReceiptModal: React.FC<CreditPaymentReceiptModalProps> = ({
  isOpen,
  onClose,
  abonoData,
  businessInfo,
  currency = 'NIO',
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen || !abonoData) return null;

  const handleShare = async () => {
    setIsProcessing(true);
    setSuccessMsg(null);
    try {
      const res = await shareOrFallbackAbonoReceipt(abonoData, businessInfo);
      if (res.shared) {
        setSuccessMsg('Recibo compartido');
      } else if (res.downloaded) {
        setSuccessMsg('Recibo descargado');
      }
      setTimeout(() => setSuccessMsg(null), 3000);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = async () => {
    setIsProcessing(true);
    setSuccessMsg(null);
    try {
      await downloadAbonoReceiptPdf(abonoData, businessInfo);
      setSuccessMsg('Recibo descargado en PDF');
      setTimeout(() => setSuccessMsg(null), 3000);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWhatsApp = () => {
    const url = getWhatsAppAbonoSummaryUrl(abonoData, businessInfo?.name, abonoData.customerPhone);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 select-none animate-in fade-in duration-200">
      <div className="bg-nx-surface rounded-t-3xl sm:rounded-3xl border border-nx-border-strong w-full max-w-md max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-nx-border flex items-center justify-between bg-emerald-50/60 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
              <CheckCircle size={22} weight="bold" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-nx-ink">
                Abono Registrado
              </h3>
              <p className="text-xs text-emerald-700 dark:text-emerald-300">Comprobante de pago a cuenta</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-xl hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-nx-ink-2 hover:text-nx-ink flex items-center justify-center transition-colors cursor-pointer"
          >
            <X size={20} weight="bold" />
          </button>
        </div>

        {/* Feedback message */}
        {successMsg && (
          <div className="mx-4 mt-3 p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
            <CheckCircle size={16} weight="fill" className="text-emerald-600 dark:text-emerald-300 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Content (hoja de recibo de abono siempre en blanco) */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          <div
            data-print-light="true"
            className="paper-surface p-4 rounded-2xl bg-white border border-gray-200 space-y-2 text-gray-900 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500">Monto abonado</span>
              <span className="text-xl font-bold text-emerald-700 font-mono">
                {formatCurrency(abonoData.amount, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-gray-700 pt-1 border-t border-gray-200">
              <span>Cliente: <strong>{abonoData.customerName}</strong></span>
              <span>Método: <strong>{abonoData.paymentMethod}</strong></span>
            </div>
            {abonoData.invoiceNumber && (
              <div className="text-xs text-gray-600">
                Comprobante origen: #{abonoData.invoiceNumber}
              </div>
            )}
            {abonoData.newBalance !== undefined && (
              <div className="flex items-center justify-between text-xs font-bold text-gray-900 pt-1 border-t border-gray-200">
                <span>Nuevo saldo pendiente:</span>
                <span className="font-mono">{formatCurrency(abonoData.newBalance, currency)}</span>
              </div>
            )}
            {abonoData.installmentsSummary && (
              <p className="text-xs text-gray-600 pt-0.5">
                {abonoData.installmentsSummary}
              </p>
            )}
          </div>
        </div>

        {/* Actions Footer */}
        <div className="p-4 bg-nx-surface-2/80 border-t border-nx-border space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleShare}
              disabled={isProcessing}
              className="h-11 px-3 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ShareNetwork size={16} weight="bold" />
              <span>Compartir</span>
            </button>
            <button
              type="button"
              onClick={handleWhatsApp}
              className="h-11 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <WhatsappLogo size={16} weight="bold" />
              <span>WhatsApp</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={isProcessing}
              className="h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <DownloadSimple size={16} weight="bold" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 font-semibold text-xs transition-colors cursor-pointer"
            >
              Listo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
